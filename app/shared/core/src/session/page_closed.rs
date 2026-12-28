//! A page that closes itself (a sign-in, a payment, "Connect" opened in a new tab: `window.close()`), or is closed in its
//! browser, never by Margin: its row goes as ⌘W closes it, into the archive (a pin's or a favourite's page is only no longer
//! open), and the page it was opened from comes back, as in Arc. Left, its row named a page that was gone.
//!
//! In Safari a page is a tab of a window all share: its copy says so (`hostTabClosed`). In the others each has a window of its
//! own, which goes with it: the engine's word (events.rs `windowClosed`). A browser about to quit closes its windows one by one
//! before it does, by the same word, and its pages' rows stay: so its copy is asked first whether only that window went.

use serde_json::{Value, json};

use super::hosting::HostTarget;
use super::{Core, object, swift_int};
use crate::browsers;
use crate::json::{self, Object};

/// How long after an item's window went its copy is asked which are left (seconds): soon, where others are; once more when it
/// was the last one, as a browser quitting is gone by then. And how long it may take to answer.
const LOOKS: [f64; 2] = [0.15, 1.0];
const ANSWERS: f64 = 2.0;

/// An item's own window that went: whose, the page it was opened from while that's open, and the Margin windows that showed it,
/// alone or in a split.
pub(super) struct WindowGone {
    item: String,
    opener: Option<String>,
    profile: String,
    window: i64,
    alone: Vec<i64>,
    splits: Vec<i64>,
}

impl Core {
    /// A Safari copy's `hostTabClosed { itemId, tabId }`: only the tab that item was shown in, in a window Margin hosts.
    pub(crate) fn tab_closed(&self, browser: &str, profile: &str, window: Option<i64>, msg: &Object) {
        let (Some(item), Some(tab)) = (json::string(msg.get("itemId")), swift_int(msg.get("tabId"))) else { return };
        let its = self.open_item(item).is_some_and(|o| o.profile.as_deref() == Some(profile))
            && self.read(|s| s.safari_tabs.get(item) == Some(&tab));
        if browsers::tabbed(browser) && its && window.is_some_and(|w| self.hosts_copy_window(profile, w)) {
            self.close_gone(item);
        }
    }

    /// The item whose own window `host` is, as it goes (None: another kind of host), before it's forgotten.
    pub(super) fn item_window_going(&self, host: &str) -> Option<WindowGone> {
        let own: Vec<(String, (String, i64))> =
            self.read(|s| s.item_windows.iter().map(|(i, w)| (i.clone(), w.clone())).collect());
        let (item, (profile, window)) = own
            .into_iter()
            .find(|(item, (p, _))| HostTarget::BrowserItem(self.browser_of(p), p.clone(), item.clone()).id() == host)?;
        let splits = self.layouts_with(&item);
        let alone = self
            .read(|s| s.shown.iter().filter(|(w, i)| **i == item && !splits.contains(w)).map(|(w, _)| *w).collect());
        Some(WindowGone { opener: self.open_opener(&item), item, profile, window, alone, splits })
    }

    /// Its row closed, once its copy says only that window went.
    pub(super) fn item_window_gone(&self, gone: WindowGone) {
        let Some(c) = self.rc() else { return };
        // (The page it came from asked for at once: never the launcher for the moment its copy is asked.)
        if let Some(opener) = gone.opener.as_deref() {
            for w in gone.alone.iter().filter(|w| self.requested_in(**w).is_none()) {
                self.set_requested(*w, Some(opener));
            }
        }
        self.exec.spawn(async move {
            let alone_gone = c.only_window_gone(&gone).await && c.open_item(&gone.item).is_none();
            // (Those nothing else was picked in since.)
            let still = |w: &i64| {
                c.ports.window(Some(*w)).is_some()
                    && c.shown_in(*w).is_none()
                    && c.margin_page(*w).is_none()
                    && c.requested_in(*w) == gone.opener
            };
            let left: Vec<i64> = gone.alone.iter().copied().filter(still).collect();
            for w in &left {
                c.set_requested(*w, None);
            }
            if !alone_gone {
                c.ports.changed();
                let c2 = c.clone();
                return c.exec.enqueue(async move { c2.settle_hosting() });
            }
            // (Shown nowhere by now: what comes next is for the window it left empty.)
            c.closing_apps.borrow_mut().insert(gone.item.clone(), left);
            c.close_gone(&gone.item);
            for w in gone.splits {
                let Some(focus) = c.shown_in(w).filter(|_| c.requested_in(w).is_none()) else { continue };
                let c2 = c.clone();
                c.exec.enqueue(async move { c2.show(&focus, None, c2.target_of(&focus), Some(w)).await });
            }
        });
    }

    async fn only_window_gone(&self, gone: &WindowGone) -> bool {
        for (look, wait) in LOOKS.iter().enumerate() {
            self.sleep(*wait).await;
            let until = self.ports.now() + ANSWERS;
            let wanted = || {
                self.ports.now() < until
                    && self.ports.link_epoch(&gone.profile).is_some()
                    && self.open_item(&gone.item).is_none()
            };
            if !wanted() {
                return false;
            }
            let answer = self.ask_held(&gone.profile, "hostWindows", object(json!({})), wanted).await;
            let Some(list) = answer.result.as_ref().and_then(|r| r.get("windows")).and_then(Value::as_array) else {
                return false;
            };
            let left: Vec<i64> = list.iter().filter_map(|w| swift_int(w.get("windowId"))).collect();
            if left.contains(&gone.window) {
                self.note(format!("{}: its window {} is there still by its copy: left", gone.item, gone.window));
                return false;
            }
            if !left.is_empty() || look + 1 == LOOKS.len() {
                return true;
            }
        }
        false
    }

    /// The page an item's was opened from, while it's open.
    fn open_opener(&self, item: &str) -> Option<String> {
        let opener = self.item_value(item)?.get("openerId")?.as_str().map(str::to_string)?;
        self.open_item(&opener).is_some().then_some(opener)
    }

    /// An item whose page is gone, closed as its row's own close: next the page it came from while that's open, else as after
    /// any close.
    fn close_gone(&self, item: &str) {
        let mut close = object(json!({ "tabId": item }));
        if let Some(opener) = self.open_opener(item) {
            close.insert("next".into(), json!(opener));
        }
        self.note(format!("{item}: its page closed itself, or was closed in its browser: its row with it"));
        let closed = self.perform("closeTab", close);
        if !closed.ok {
            self.closing_apps.borrow_mut().remove(item);
            self.note(format!("{item}: its row not closed ({})", closed.error.as_deref().unwrap_or("?")));
        }
    }
}
