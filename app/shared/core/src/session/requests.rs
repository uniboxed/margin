//! The library's requests to hosting (docs/CORE-REFACTOR.md step 3, part 1; HostedSession `library(_:wants:)`,
//! `handle`, `show`, `close`, `openApp`), transliterated: each decision at the same point between the same awaits,
//! Swift's `defer`s as an inner flow whose every return goes through the outer one's after-steps, in reverse order of
//! declaration.
//!
//! - A show request's item is drawn in front in its window at once (`requested`), its handling queued; a show
//!   overtaken before it started by a newer one for its window is skipped, said.
//! - A pin's and a favourite's open and reset are one flow (`open_by`), the differences as `reset`: a reset navigates
//!   an open item's tab back to its address first, and returns silently when no item could be made. Overtaken, both
//!   are skipped; a reset's tab is navigated back still (Tirth, 2026-11-23: no flash of it before the item picked after).
//! - `show`: the split first, then an app (the cycle's hold, the engine's open or show), a web item (its profile's
//!   window, the copy's `hostShow`) or Margin's own page; the item shown before drawn in front again when it fails.

use super::engine_op::EngineOp;
use super::failed::why;
use std::cell::Cell;
use std::pin::Pin;
use std::task::Poll;

use serde_json::{Value, json};

use super::hosting::{BrowserCopy, Ended, HostTarget};
use super::target::Target;
use super::{Core, Field, OpenItem, Until, object, swift_int};
use crate::browsers;
use crate::data::profiles::DEFAULT_PROFILE;
use crate::hosted_browser::Role;
use crate::json::{self, Object};
use crate::page::Pace;

/// The requests whose item is drawn in front at once (HostedSession `showRequests`).
pub const SHOW_REQUESTS: &[&str] =
    &["activateTab", "newTab", "restoreArchive", "setSpace", "openPin", "openFavorite", "showSplit"];

/// Margin's own bundle id (AppCatalog `ownApp`): never hosted in itself.
pub const OWN_APP: &str = "com.unibox.margin";
/// Margin picked in its own palette: the official upload, played in Safari.
pub const OWN_APP_SURPRISE: &str = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

/// A request's error that says its copy's link went down (the core's `Down`, Swift's `LinkError.down`) or wasn't
/// there (`not linked`): a show still wanted is asked again once the profile links again.
pub fn link_went_down(error: &str) -> bool {
    error == "down" || error == "not linked"
}

/// How a web show's ask of its copy ended (`ask_show`): its tab shown (the answer); not shown, said; its tab shown,
/// but another window's show took the engine while it waited (a later pick: it keeps it).
enum Asked {
    Tab(Object),
    Not,
    Moved(Object),
}

/// Whose item a pin's or a favourite's open makes (the four near-copies made one).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum By {
    Pin,
    Favorite,
}

impl By {
    /// The request's key naming it, the new item's key binding it, the request's name for the log.
    fn keys(self) -> (&'static str, &'static str, &'static str) {
        match self {
            By::Pin => ("pin", "pinnedBy", "openPin"),
            By::Favorite => ("favorite", "favoriteId", "openFavorite"),
        }
    }
}

/// A library request (Library.swift `LibraryRequest`, library.ts `Request`): its type and all it said.
#[derive(Clone, Debug, PartialEq)]
pub struct Request {
    pub kind: String,
    pub body: Object,
}

impl Request {
    /// One with a type (Library.swift drops the others).
    pub fn read(body: &Object) -> Option<Request> {
        Some(Request { kind: body.get("type")?.as_str()?.to_string(), body: body.clone() })
    }
    fn string(&self, k: &str) -> Option<&str> {
        self.body.get(k).and_then(Value::as_str)
    }
    pub fn window(&self) -> Option<i64> {
        swift_int(self.body.get("windowId"))
    }
    pub fn item(&self) -> Option<&str> {
        self.string("item")
    }
    pub fn url(&self) -> Option<&str> {
        self.string("url")
    }
    pub fn space(&self) -> Option<&str> {
        self.string("spaceId")
    }
    pub fn target(&self) -> Option<Target> {
        self.body.get("target").and_then(Target::read)
    }
    /// Its item drawn in front at once.
    pub fn shows(&self) -> bool {
        SHOW_REQUESTS.contains(&self.kind.as_str())
    }
}

/// The row asked for last in a Margin window (`asks`).
#[derive(Clone, Copy, Debug)]
pub(crate) struct Ask {
    /// Which of the window's asks it is.
    n: u64,
    at: f64,
    /// A pin's or favourite's with no item yet: nothing to name in `requested` until its turn in the queue makes one.
    unmade: bool,
}

/// An early return of a flow with after-steps (Swift's `return` inside a `defer`'s scope).
#[derive(Clone, Copy, PartialEq, Eq)]
enum Go {
    On,
    Stop,
}

impl Core {
    // ---- the state the flows share ----

    pub(crate) fn requested_in(&self, w: i64) -> Option<String> {
        self.read(|s| s.requested.get(&w).cloned())
    }

    pub(crate) fn set_requested(&self, w: i64, item: Option<&str>) {
        self.edit(Field::Requested, |s| match item {
            Some(i) => s.requested.insert(w, i.to_string()),
            None => s.requested.remove(&w),
        });
    }

    pub(crate) fn hosting(&self) -> Option<i64> {
        self.read(|s| s.hosting_window)
    }

    pub(crate) fn set_hosting(&self, w: Option<i64>) {
        self.edit(Field::HostingWindow, |s| s.hosting_window = w);
    }

    fn set_shown(&self, w: i64, item: Option<&str>) {
        self.edit(Field::Shown, |s| match item {
            Some(i) => s.shown.insert(w, i.to_string()),
            None => s.shown.remove(&w),
        });
    }

    pub(crate) fn set_open(&self, item: &str, o: Option<OpenItem>) {
        self.edit(Field::Open, |s| match o {
            Some(o) => s.open.insert(item.to_string(), o),
            None => s.open.remove(item),
        });
    }

    fn set_label(&self, host: &str, label: &str) {
        self.edit(Field::Labels, |s| s.labels.insert(host.to_string(), label.to_string()));
    }

    pub(crate) fn label(&self, host: &str) -> Option<String> {
        self.read(|s| s.labels.get(host).cloned())
    }

    fn set_showing_item(&self, host: &str, item: Option<&str>) {
        self.edit(Field::Showing, |s| match item {
            Some(i) => s.showing.insert(host.to_string(), i.to_string()),
            None => s.showing.remove(host),
        });
    }

    pub(crate) fn margin_page(&self, w: i64) -> Option<String> {
        self.read(|s| s.margin_pages.get(&w).cloned())
    }

    fn set_margin_page_of(&self, w: i64, page: Option<&str>) {
        self.edit(Field::MarginPages, |s| match page {
            Some(p) => s.margin_pages.insert(w, p.to_string()),
            None => s.margin_pages.remove(&w),
        });
    }

    pub(super) fn set_safari_tab(&self, item: &str, tab: Option<i64>) {
        match tab {
            Some(t) => self.tab_known(item, t),
            None => {
                self.edit(Field::SafariTabs, |s| s.safari_tabs.remove(item));
                self.early_words.borrow_mut().retain(|e| e.item != item);
            }
        }
    }

    fn forget_audio(&self, item: &str) {
        self.edit(Field::SafariAudio, |s| s.safari_audio.remove(item));
    }

    // ---- the library's requests ----

    /// The Library's delegate (inside its `perform`): a show request's item in front in its window at once (its preview
    /// card hidden with its opener), then handled in the session's queue.
    pub(crate) fn library_request(&self, body: &Object) {
        let Some(mut r) = Request::read(body) else { return self.refused("library", "a request with no type") };
        // (Nothing of the library is shown in a private Margin window: in the normal one used last, or not at all.)
        if self.ports.window(r.window()).is_some_and(|w| self.is_private_window(w)) {
            match self.normal_window(None) {
                Some(w) => _ = r.body.insert("windowId".into(), json!(w)),
                None if r.shows() => {
                    return self.note(format!("{}: no Margin window but private ones: not shown", r.kind));
                }
                None => {}
            }
        }
        // (A window opening: its space set quietly, nothing shown in it: window_space.rs.)
        if self.quiet_request(&r.kind, r.window()) {
            return;
        }
        // (The screen held, or the page area covered, before its row is drawn in front: screen.rs. Its show's end lets
        // go of either.)
        let mut picked: Vec<(i64, String)> = Vec::new();
        if r.shows()
            && let Some(w) = self.ports.window(r.window())
            && let Some(item) = r.item().map(str::to_string).or_else(|| self.split_edit_focus(&r, w))
        {
            // (A split shown again with no item: an edit of its arrangement, its focus the one it keeps.)
            self.screen_at_pick(w, &item, r.item().is_none());
            picked.push((w, item));
        }
        // Cancel a loading item now. The queued close runs behind its open, possibly still waiting
        // for a window. Preserve the destination even if that open never became the shown item.
        if matches!(r.kind.as_str(), "closeTab" | "unloadTab")
            && let Some(item) = r.item()
        {
            let pending: Vec<_> =
                self.read(|s| s.requested.iter().filter_map(|(&w, i)| (i == item).then_some(w)).collect());
            if !pending.is_empty() {
                self.closing_apps.borrow_mut().insert(item.to_string(), pending);
            }
        }
        // (A row's close: the item shown after it, and a split shown again without it, decided as a pick's.)
        // (A pane closed along with its split's pane in front (`along`: library `close_split`): that close holds.)
        if matches!(r.kind.as_str(), "closeTab" | "unloadTab")
            && r.string("along").is_none()
            && let Some(item) = r.item()
        {
            picked.extend(self.screen_at_close(item, r.string("next")));
        }
        // (An edit of a split's arrangement picks nothing: a card open over one of its pages is back once it's laid out.)
        let edits = if r.kind == "showSplit" && r.item().is_none() { self.ports.window(r.window()) } else { None };
        let mut aside = edits.and_then(|w| self.card_aside(w));
        if r.shows()
            && let Some(w) = self.ports.window(r.window())
        {
            self.card_leaving(w, r.item());
        }
        let unmade = self.asked(&r);
        // (A switch's time: this request's arrival to its item shown in its window, on the session's clock, said in the
        // log as `switch: N ms` (docs/HOSTED-WINDOWS-CHROMIUM.md §5), both platforms'. A show that failed or was
        // overtaken says none.)
        let switch = r.shows().then(|| (self.ports.window(r.window()), r.item().map(str::to_string), self.ports.now()));
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            // (Back over an edit asked for before this one: aside again.)
            aside = aside.or_else(|| edits.and_then(|w| c.card_aside(w)));
            if let Some((w, n)) = unmade
                && !c.unmade_now(w, n)
            {
                return c.note(format!("{}: not opened, another row asked for since", r.kind));
            }
            c.handle(r).await;
            // (What a pick it overtook had covered was left to it.)
            if let Some((w, _)) = unmade {
                picked.push((w, c.shown_in(w).unwrap_or_default()));
            }
            if let (Some(w), Some(opener)) = (edits, aside) {
                c.card_back(w, &opener);
            }
            if let Some((Some(w), Some(item), asked)) = switch
                && c.shown_in(w).as_deref() == Some(item.as_str())
            {
                let ms = ((c.ports.now() - asked) * 1000.0).max(0.0).round();
                c.ports.log(false, &format!("hosted: switch: {ms} ms ({item} in Margin's window {w})"));
            }
            for (w, item) in picked {
                c.after_pick(w, &item).await;
            }
        });
    }

    /// A row asked for (any show request; an edit of a split's arrangement asks for none): the newest in its window, its item
    /// in front there at once. A pin's or favourite's with no item yet: its window and number, for its turn (`unmade_now`).
    fn asked(&self, r: &Request) -> Option<(i64, u64)> {
        let opens = matches!(r.kind.as_str(), "openPin" | "openFavorite");
        if !r.shows() || (r.item().is_none() && !opens) {
            return None;
        }
        let w = self.ports.window(r.window())?;
        let at = self.ports.now();
        let n = self.asks.borrow().get(&w).map_or(0, |a| a.n) + 1;
        self.asks.borrow_mut().insert(w, Ask { n, at, unmade: r.item().is_none() });
        let Some(item) = r.item() else { return Some((w, n)) };
        if self.requested_in(w).as_deref() != Some(item) {
            self.set_requested(w, Some(item));
            self.ports.changed();
        }
        None
    }

    /// The turn of ask `n` in `w`, a pin's or favourite's with no item yet: whether it's still the newest there. What was
    /// asked for before it no longer is: its own item is, once made (`open_by`).
    fn unmade_now(&self, w: i64, n: u64) -> bool {
        {
            let mut asks = self.asks.borrow_mut();
            let Some(ask) = asks.get_mut(&w).filter(|a| a.n == n) else { return false };
            ask.unmade = false;
        }
        self.set_requested(w, None);
        true
    }

    /// The newest ask in `w` is a pin's or favourite's with no item yet, its turn still to come.
    fn unmade_in(&self, w: i64) -> bool {
        self.asks.borrow().get(&w).is_some_and(|a| a.unmade)
    }

    /// What's in `w` is laid out again with nothing picked there (its split arranged anew, a pane of it closed): a card
    /// open over one of its pages goes as they do, and is back once they're there (`card_back`). Its opener; None: no card.
    fn card_aside(&self, w: i64) -> Option<String> {
        let opener = self.open_card_in(w)?.opener;
        self.card_leaving(w, None);
        Some(opener)
    }

    fn card_back(&self, w: i64, opener: &str) {
        if self.requested_in(w).is_none()
            && let Some(split) = self.split_of_item(opener)
            && self.shown_in(w).is_some_and(|s| split.panes.contains(&s))
        {
            self.card_returning(w, opener);
        }
    }

    /// The pane a `showSplit` focuses in `w` (its `item` when it's a pane, else the pane the window has focused, else
    /// the split's first); None: no such split.
    fn split_focus(&self, r: &Request, w: i64) -> Option<String> {
        let split = r.string("splitId").and_then(|id| self.split(id))?;
        let has = |i: &String| split.panes.contains(i);
        Some(
            r.item()
                .map(str::to_string)
                .filter(has)
                .or_else(|| self.shown_in(w).filter(has))
                .unwrap_or_else(|| split.panes[0].clone()),
        )
    }

    /// A `showSplit` with no item (an edit of the split's arrangement): the pane it keeps focused, for its hold.
    fn split_edit_focus(&self, r: &Request, w: i64) -> Option<String> {
        if r.kind != "showSplit" || r.item().is_some() {
            return None;
        }
        self.split_focus(r, w)
    }

    /// A show overtaken before it started by a newer one for its window (fast clicks): skipped, said.
    pub(crate) fn overtaken(&self, item: &str, window: Option<i64>) -> bool {
        let Some(w) = self.ports.window(window) else { return false };
        if self.unmade_in(w) {
            self.note(format!("{item}: not shown, a pin or favourite with no item yet asked for since"));
            return true;
        }
        match self.requested_in(w) {
            Some(newest) if newest != item => {
                self.note(format!("{item}: not shown, {newest} asked for since"));
                true
            }
            _ => false,
        }
    }

    /// Another item asked for in `w` since `item`'s show began (a pick while it was on its way), or `w` left for another
    /// Margin window that waits for its own (`left_since`).
    pub(crate) fn superseded(&self, w: i64, item: &str) -> bool {
        self.unmade_in(w) || self.read(|s| s.requested.get(&w).is_some_and(|next| next != item)) || self.left_since(w)
    }

    /// Another Margin window is in use now and has asked for its item: what `w` still waits for is given up, on its card until
    /// `w` is in front again (`ready_ahead`, where the window left keeps what it shows until then). (An app that never
    /// started held the window gone back to for the 10 s its start is waited for, 2026-12-25.) Or the one in use is on another
    /// Desktop, and `w` isn't seen: the same.
    pub(crate) fn left_since(&self, w: i64) -> bool {
        self.options.borrow().ready_ahead
            && self.ports.window(None).is_some_and(|o| o != w && (self.requested_in(o).is_some() || self.apart(o, w)))
    }

    async fn handle(&self, r: Request) {
        self.handle_in(&r).await;
        self.settle_hosting();
    }

    async fn handle_in(&self, r: &Request) {
        match r.kind.as_str() {
            "activateTab" | "newTab" | "restoreArchive" | "setSpace" => {
                let Some(item) = r.item() else {
                    // (A space with no items: nothing to show. Margin's own page of the space left goes: the launcher.)
                    if r.kind == "setSpace"
                        && let Some(w) = self.ports.window(r.window())
                    {
                        self.leave_margin_page(w);
                    }
                    return;
                };
                if self.overtaken(item, r.window()) {
                    return;
                }
                self.show(item, r.url(), r.target(), r.window()).await;
            }
            // (The page's address edited, ⌘L: its own tab goes there, then it's shown, as a reset's.)
            "navigateTab" => {
                let (Some(item), Some(url)) = (r.item(), r.url()) else { return };
                self.go_to(item, url).await;
                if !self.overtaken(item, r.window()) {
                    self.show(item, Some(url), r.target(), r.window()).await;
                }
            }
            "openPin" => self.open_by(r, By::Pin, false).await,
            "resetPin" => self.open_by(r, By::Pin, true).await,
            "openFavorite" => self.open_by(r, By::Favorite, false).await,
            "resetFavorite" => self.open_by(r, By::Favorite, true).await,
            "showSplit" => {
                // (Shown with `item` focused, else the pane the window has focused, else its first.)
                let Some(w) = self.ports.window(r.window()) else {
                    return self.note("showSplit: no such split".into());
                };
                let Some(focus) = self.split_focus(r, w) else {
                    return self.note("showSplit: no such split".into());
                };
                if self.overtaken(&focus, Some(w)) {
                    return;
                }
                self.panes.borrow_mut().adding = true;
                self.show(&focus, None, self.target_of(&focus), Some(w)).await;
                self.panes.borrow_mut().adding = false;
            }
            "closeTab" | "unloadTab" => {
                let Some(item) = r.item() else { return };
                let next = r.string("next");
                // (Rust's maps are in key order: of several windows showing it, the lowest; one does in practice.)
                let mut windows: Vec<i64> =
                    self.read(|s| s.shown.iter().filter(|(_, i)| *i == item).map(|(w, _)| *w).collect());
                // (A window whose card is its (its app open outside Margin, or only minimized: outside.rs): nothing
                // shown there, but the item's in front, so what comes next is shown there; nothing next: the card goes.)
                // (Still the one asked for there: a page's show leaves the queue while its copy is asked.)
                let left = |w: i64| self.requested_in(w).is_none_or(|i| i == item);
                for w in self.closing_apps.borrow_mut().remove(item).unwrap_or_default() {
                    if !windows.contains(&w) && self.ports.window(Some(w)).is_some() && left(w) {
                        windows.push(w);
                    }
                }
                let carded = self.card_windows(item);
                for &w in &carded {
                    if !windows.contains(&w) {
                        windows.push(w);
                    }
                }
                windows.sort_unstable();
                if next.is_none() {
                    for &w in &carded {
                        self.clear_cards(w);
                    }
                }
                // (A split's pane not focused: the window showing the split shows it again without it, its focus kept;
                // none for a pane closed with its whole split, `along` the pane in front's close.)
                let mut around: Vec<i64> = self.layouts_with(item);
                around.retain(|w| self.shown_in(*w).as_deref() != Some(item));
                if r.string("along").is_some() {
                    around.clear();
                }
                around.sort_unstable();
                if let (Some(next), Some(&window)) = (next, windows.first())
                    && left(window)
                {
                    self.set_requested(window, Some(next)); // (in front at once)
                }
                self.edit(Field::SafariMuted, |s| s.safari_muted.remove(item));
                self.forget_audio(item);
                // (A web item's tab closed by its copy only once what comes next is shown: closed first, Safari made
                // its neighbour the window's tab for a moment, and the copy's close went ahead of the next tab's show.)
                let host = self.host_of(item);
                let tab = self.close_but_its_tab(item, r.target()).await;
                // (Nothing next, and its page is what's shown: put away first. Its copy leaves the window a blank tab, and
                // that one stayed over Margin's own page, with the keys.)
                // (Only where it was the one in front and nothing's been picked there since: a tab closed out of sight can
                // be in the very window that shows another.)
                if next.is_none()
                    && tab.is_some()
                    && host.is_some()
                    && self.ports.engine_shown() == host
                    && !windows.is_empty()
                    && windows.iter().all(|w| self.requested_in(*w).is_none())
                {
                    self.engine(EngineOp::ParkShown, json!({ "why": "the last page closed" })).await;
                }
                if let (Some(next), Some(&window)) = (next, windows.first())
                    && (!self.superseded(window, next) || self.away(window))
                {
                    self.show(next, None, self.target_of(next), Some(window)).await;
                } else if r.body.get("whole").and_then(Value::as_bool) == Some(true) {
                    // (A whole split closed with nothing next: its windows' layout goes with it, so their page draws
                    // the empty page, not its other panes, which close next (`along`) out of sight.)
                    for &w in &windows {
                        self.set_layout_of(w, None);
                    }
                    self.ports.changed();
                }
                for window in around {
                    let Some(focus) = self.shown_in(window) else { continue };
                    let aside = self.card_aside(window);
                    self.show(&focus, None, self.target_of(&focus), Some(window)).await;
                    if let Some(opener) = aside {
                        self.card_back(window, &opener);
                    }
                }
                if let Some(p) = tab {
                    self.tell(&p, "hostClose", object(json!({ "itemId": item }))).await;
                }
            }
            "muteTab" => {
                let Some(item) = r.item() else { return };
                let Some(p) = self.open_item(item).and_then(|o| o.profile) else { return };
                let answer = self.ask_aside(&p, "hostMute", object(json!({ "itemId": item }))).await;
                if let Some(muted) = answer.result.as_ref().and_then(|r| json::flag(r.get("muted"))) {
                    self.edit(Field::SafariMuted, |s| {
                        if muted { s.safari_muted.insert(item.to_string()) } else { s.safari_muted.remove(item) }
                    });
                    if let Some((audible, _)) = self.read(|s| s.safari_audio.get(item).copied()) {
                        self.edit(Field::SafariAudio, |s| s.safari_audio.insert(item.to_string(), (audible, muted)));
                    }
                    self.ports.changed();
                }
            }
            "mediaControl" => {
                // (The mini player's play or pause, previous or next for a web item's page: its copy's `hostMedia`,
                // with the tab its `media` push named and the item's address: a copy started again since has new tab
                // ids, and the one named may be another tab's now (background/hosted.ts `itemTab`). The tab it was done
                // in kept as the item's.)
                let Some(item) = r.item() else { return };
                let Some(p) = self.open_item(item).and_then(|o| o.profile) else { return };
                let Some(command) = r.string("command") else { return };
                let mut payload = object(json!({ "itemId": item, "command": command }));
                if let Some(tab) = self.read(|s| s.safari_tabs.get(item).copied()) {
                    payload.insert("tabId".into(), json!(tab));
                }
                if let Some(url) = self.item_url(item).filter(|u| u.len() <= 8192) {
                    payload.insert("url".into(), json!(url));
                }
                let answer = self.ask_aside(&p, "hostMedia", payload).await;
                let done = answer.result.as_ref().and_then(|r| json::flag(r.get("ok"))) == Some(true);
                if done
                    && let Some(tab) = answer.result.as_ref().and_then(|r| swift_int(r.get("tabId")))
                    && self.open_item(item).is_some()
                {
                    self.set_safari_tab(item, Some(tab));
                }
                let how = if done {
                    "done".to_string()
                } else {
                    format!("not done ({})", answer.error.as_deref().unwrap_or("its page didn't"))
                };
                self.note(format!("{item}: the mini player's {command}: {how}"));
            }
            other => self.note(format!("{other}: nothing to host")),
        }
    }

    /// An open item's own tab to `url` (not open: nothing, its show opens it there).
    async fn go_to(&self, item: &str, url: &str) {
        if let Some(p) = self.open_item(item).and_then(|o| o.profile) {
            self.tell(&p, "hostNavigate", object(json!({ "itemId": item, "url": url }))).await;
        }
    }

    /// A pin's or a favourite's item opened (`reset`: its address shown again): its item when it has one, else one
    /// made for it (`addItem`, in front), then shown.
    async fn open_by(&self, r: &Request, by: By, reset: bool) {
        let url = r.url();
        if reset && url.is_none() {
            return;
        }
        if let Some(item) = r.item() {
            // (A reset's tab back at its address whatever comes next; then, as an open, not shown when another item was
            // asked for in its window since: Tirth, 2026-11-23.)
            if reset && let Some(url) = url {
                self.go_to(item, url).await;
            }
            if self.overtaken(item, r.window()) {
                return;
            }
            return self.show(item, url, r.target(), r.window()).await;
        }
        let (asked, binds, name) = by.keys();
        let mut payload = object(json!({ "url": url.unwrap_or(""), "front": true }));
        if let Some(space) = r.space() {
            payload.insert("spaceId".into(), json!(space));
        }
        if let Some(w) = r.window() {
            payload.insert("windowId".into(), json!(w));
        }
        if let Some(target) = r.target() {
            payload.insert("target".into(), target.json());
        }
        if let Some(id) = r.string(asked) {
            payload.insert(binds.into(), json!(id));
        }
        let out = self.perform("addItem", payload);
        let made = if out.ok { out.result.get("tabId").and_then(Value::as_str).map(str::to_string) } else { None };
        let Some(item) = made else {
            if !reset {
                self.note(format!("{name}: no item made ({})", out.error.as_deref().unwrap_or("?")));
            }
            return;
        };
        // (Asked for, as an item there already is by its request: else its show had no card if nothing came of it.)
        if let Some(w) = self.ports.window(r.window()).filter(|w| self.requested_in(*w).is_none()) {
            self.set_requested(w, Some(&item));
        }
        self.show(&item, url, r.target(), r.window()).await;
    }

    // ---- showing ----

    /// An item in a Margin window's page area (None: the front window): its app or its Safari profile's window shown,
    /// and for a web item its tab in front there.
    pub(crate) async fn show(&self, item: &str, url: Option<&str>, target: Option<Target>, window: Option<i64>) {
        let Some(w) = self.ports.window(window) else {
            return self.note(format!("{item}: no Margin window to show it in"));
        };
        // (A private Margin window shows its own pages alone.)
        if self.is_private_window(w) && self.private(item).is_none() {
            return self.note(format!("{item}: not shown in Margin's window {w}, a private one"));
        }
        // (Not seen, the person on another of Margin's Desktops by now.)
        if self.away(w) {
            if self.requested_in(w).as_deref() == Some(item) {
                self.set_requested(w, None);
            }
            self.shows_later(w, item);
            return self.ports.changed();
        }
        self.turns_to(w).await;
        // (The preview card there hides with its opener: this show lays the item out alone.)
        self.card_leaving(w, Some(item));
        // (Shown or not, it's no longer one asked for: a failure has its card, failed.rs.)
        let drawn = Cell::new(false);
        let its = (w, item.to_string());
        self.failing.borrow_mut().remove(&its);
        self.show_in(w, item, url, target, &drawn).await;
        self.arrived(w, item).await;
        let failing = self.failing.borrow_mut().remove(&its);
        // (A pin or favourite with no item yet asked for since: its turn is next and settles it.)
        if self.requested_in(w).as_deref() == Some(item) && !self.unmade_in(w) {
            self.set_requested(w, None);
            // (Not shown: the window settled now it's no longer asked for (`settle_hosting` waits while an item asked
            // for isn't shown yet): the one before shown again keeps it hosting; nothing shown (its app with only
            // minimized windows: minimized.rs) takes it off hosting, its page drawing the card. The Windows session,
            // 2026-12-03: picked from the palette, it kept hosting and the card was never drawn.)
            if self.shown_in(w).as_deref() != Some(item) {
                if !self.left_since(w) {
                    self.show_ended(w, item, failing).await;
                }
                self.settle_hosting();
                // (In use with nothing of its own there after all: a window that still hosts under it is left, as at its turn.)
                self.nothing_here(w);
                // (Given up for the window in use now: asked for again once this one is in front.)
                if self.left_since(w) && self.card_item(w).is_none() && self.ports.window(Some(w)).is_some() {
                    if self.away(w) {
                        self.shows_later(w, item);
                    } else {
                        self.showing(w, None, None, Pace::Usual);
                        self.show_elsewhere(item, w, None);
                    }
                }
            }
            if !drawn.get() {
                self.ports.changed();
            }
        }
    }

    async fn show_in(&self, w: i64, item: &str, url: Option<&str>, target: Option<Target>, drawn: &Cell<bool>) {
        let Some(target) = target.or_else(|| self.target_of(item)) else {
            return self.note(format!("{item}: no target"));
        };
        // (A split's pane: the whole split, this pane focused; one that can't be: it alone. One whose split was laid out
        // and not shown is never shown alone instead while it's still in that split: the page draws the split's boxes
        // for any of its panes in front, so one window would lie across them, and the session would say one item where
        // the page says a split. One taken out of it meanwhile (no room for it) is an item of its own: shown alone.)
        if let Some(split) = self.split_of_item(item) {
            let there = self.shown_in(w).is_some_and(|s| split.panes.contains(&s));
            match self.show_split(&split, item, w).await {
                super::layouts::SplitShown::Shown => {
                    drawn.set(true);
                    self.failing(w, item, None); // (its own pane not there: its box says why, no card over the others)
                    // (A preview left open over one of its pages: over it again, as the split comes in front or that page is
                    // picked. Another pane picked in the split in front puts it away, as any other item does.)
                    let its = |o: &String| split.panes.contains(o) && (!there || o == item);
                    if let Some(opener) = self.card_in(w).map(|c| c.opener).filter(its) {
                        self.card_returning(w, &opener);
                    }
                    return;
                }
                super::layouts::SplitShown::Ended if self.split_of_item(item).is_some() => {
                    return self.note(format!("{item}: its split {} not shown: not shown alone either", split.id));
                }
                // (Alone from here on: how its split ended says nothing of that.)
                _ => drop(self.failing.borrow_mut().remove(&(w, item.to_string()))),
            }
        }
        let address = url.map(str::to_string).or_else(|| self.item_url(item)).unwrap_or_default();
        let margin = matches!(target, Target::Margin { .. });
        match target {
            Target::App { bundle, name } => {
                let id = HostTarget::App(bundle.clone()).id();
                let label =
                    self.ports.app_name(&bundle).or((!name.is_empty()).then_some(name)).unwrap_or(bundle.clone());
                self.set_label(&id, &label);
                self.set_showing_item(&id, Some(item));
                let go = self.show_app(w, item, &bundle, &id).await;
                self.set_showing_item(&id, None);
                self.refresh_loading();
                if go == Go::Stop {
                    return;
                }
            }
            Target::Web { browser, profile } => {
                if !self.hosts_browser(&browser) {
                    self.failing(w, item, Some(why::NONE)); // (never "Margin in it didn't answer")
                    return self.note(format!("{item}: {browser} isn't hosted yet"));
                }
                // (Safari's profile chosen, or woken; Chrome's and Edge's is its space's, the profile its copy linked as,
                // its browser kept for its windows.)
                let mut p = if browsers::tabbed(&browser) {
                    self.profile_opened(&self.resolve(profile.as_deref()), self.space_of_item(item).as_deref()).await
                } else {
                    let named = profile.unwrap_or_default();
                    let its = |p: &str| {
                        self.edit(Field::SafariWindows, |s| s.web_browsers.insert(p.to_string(), browser.clone()));
                    };
                    if !named.is_empty() {
                        its(&named);
                    } else if !self.options.borrow().any_browser_profile {
                        return self.note(format!("{item}: no {browser} profile"));
                    }
                    let hosts = self.hosts_asked.get();
                    let ended = || self.wait_ended(w, hosts, self.show_gone(w, item).is_some());
                    let linked = self.ports.profiles(&browser);
                    if linked.is_empty() || !(named.is_empty() || linked.contains(&named)) {
                        self.starts_for(w, item, &browser).await;
                    }
                    let copy = self.browser_copy(&browser, &named, &ended).await;
                    if !matches!(copy, BrowserCopy::Linked(_)) && !self.superseded(w, item) {
                        self.showing(w, None, None, Pace::Usual); // (its start's loader)
                    }
                    match copy {
                        BrowserCopy::Linked(p) => {
                            its(&p);
                            p
                        }
                        BrowserCopy::Outside => return self.browser_outside(w, item).await,
                        BrowserCopy::Ended(Ended::Elsewhere) => return self.shows_later(w, item),
                        BrowserCopy::Unlinked(why) => return self.failing(w, item, Some(why)),
                        BrowserCopy::Ended(Ended::Overtaken) => return self.failing(w, item, None),
                    }
                };
                // (A browser whose items each have a window of their own: this item's.)
                let own = self.item_windowed(&p);
                self.takes(w, &[item.to_string()], &[]).await;
                let mut role = if browsers::tabbed(&browser) { self.page_role(w, &p, item) } else { Role::Main };
                let mut id = if own {
                    HostTarget::BrowserItem(browser.clone(), p.clone(), item.to_string()).id()
                } else {
                    self.web_target(&p, role).id()
                };
                self.set_label(&id, browsers::name(&browser));
                self.set_showing_item(&id, Some(item));
                let mut go = if own {
                    // (Its own popup is made at this address when the library has none for it yet: `request_window`.)
                    if !address.is_empty() {
                        self.showing_at.borrow_mut().insert(item.to_string(), address.clone());
                    }
                    self.show_item_window(w, item, &browser, &p, &id, &address).await
                } else {
                    self.show_web(w, item, &p, role, &address).await
                };
                // (Its profile not waited for before its loader, and found out only now to be one Margin can't open: the
                // default one instead, `profile_fallback`.)
                if go == Go::Stop
                    && browsers::tabbed(&browser)
                    && self.options.borrow().ready_ahead
                    && !self.superseded(w, item)
                    && p != DEFAULT_PROFILE
                    && self.ports.unopenable(&p)
                {
                    p = self.profile_fallback(&p, self.space_of_item(item).as_deref()).await;
                    if self.read(|s| s.showing.get(&id).map(String::as_str) == Some(item)) {
                        self.set_showing_item(&id, None);
                    }
                    role = self.page_role(w, &p, item);
                    id = self.web_target(&p, role).id();
                    self.set_label(&id, browsers::name(&browser));
                    self.set_showing_item(&id, Some(item));
                    go = self.show_web(w, item, &p, role, &address).await;
                }
                // (Its window not the one shown: Margin's window told the item is being shown until it is. Another item
                // asked for meanwhile, whose show may be under way while this one waited outside the queue: its loader
                // and its host's marker are that show's, left as they are.)
                if !self.superseded(w, item) {
                    self.showing(w, None, None, Pace::Usual);
                }
                if self.read(|s| s.showing.get(&id).map(String::as_str) == Some(item)) {
                    self.set_showing_item(&id, None);
                }
                self.refresh_loading();
                if go == Go::Stop {
                    return;
                }
            }
            Target::Private { .. } => {
                let shown = self.show_private(w, item).await;
                self.refresh_loading();
                if !shown {
                    return;
                }
            }
            Target::Margin { page } => {
                // One of Margin's own pages (Settings): drawn by Margin's window itself in its page area, nothing
                // hosted for it. What this window hosted is parked (its row shows it again).
                self.set_margin_page_of(w, Some(&page));
                self.edit(Field::MarginOpen, |s| s.margin_open.insert(item.to_string()));
                self.ports.set_margin_page(w, Some(&page));
                self.clear_elsewhere(w);
                if self.ports.engine_shown().is_some() && self.hosting() == Some(w) {
                    // The page now knows what to draw. Close its hole and return input to Margin before
                    // parking, so Settings can paint while the engine puts the old window away.
                    self.end_hosting(w);
                    let why = format!("Margin's {page} page shown in Margin's window");
                    self.engine(EngineOp::ParkShown, json!({ "why": why })).await;
                }
                self.note(format!("{item}: Margin's {page} page shown in Margin's window {w}"));
            }
        }
        // (Shown: a card the window drew goes (an app's show took it off as it began, `host`; Margin's own page's here).)
        self.clear_cards(w);
        // (Another item shown: Margin's own page this window showed goes. Only now: a show that failed leaves it.)
        if !margin && self.margin_page(w).is_some() {
            self.set_margin_page_of(w, None);
            self.ports.set_margin_page(w, None);
        }
        self.set_shown(w, Some(item));
        if !margin && !self.is_private_window(w) && self.start(|s| s.startup == super::start::Startup::Done) {
            self.ask_default_browser(Some(w));
        }
        self.set_layout_of(w, None); // (one item shown: the engine laid it out alone)
        if self.requested_in(w).as_deref() == Some(item) {
            self.set_requested(w, None);
        }
        drawn.set(true);
        self.ports.changed();
        self.card_returning(w, item);
    }

    /// An app item's show, between its loader's words and their clearing: a switch to an app hosted already (parked)
    /// quick (the page's switch grace), a first open as usual.
    async fn show_app(&self, w: i64, item: &str, bundle: &str, id: &str) -> Go {
        if self.ports.engine_shown().as_deref() != Some(id) || self.hosting() != Some(w) {
            let pace = if self.ports.is_hosted(id) { Pace::Quick } else { Pace::Usual };
            let label = self.label(id);
            // (Covered quiet at its pick, its window open: quiet still. Its loader's words were seen for two frames at each
            // switch to a space with an app on its page, 2026-12-28.)
            if pace == Pace::Quick && self.quiet_in(w) {
                self.showing_quiet(w, label.as_deref(), Some(bundle), pace, &[item.to_string()]);
            } else {
                self.showing(w, label.as_deref(), Some(bundle), pace);
            }
        }
        let go = self.show_app_in(w, item, bundle, id).await;
        // (Another item asked for meanwhile: the loader stays for it, never a frame without it in between.)
        if !self.superseded(w, item) {
            self.showing(w, None, None, Pace::Usual);
        }
        go
    }

    async fn show_app_in(&self, w: i64, item: &str, bundle: &str, id: &str) -> Go {
        // (Picked by the next/previous-tab key, its app not running yet: held a moment first.)
        if !self.ports.is_hosted(id) && self.ports.app_runs(bundle) == Some(false) && self.passed_over(w, item).await {
            self.note(format!("{item}: passed over by the tab keys ({bundle} not started)"));
            return Go::Stop;
        }
        if self.closing_apps.borrow().contains_key(item)
            || !self.host(&HostTarget::App(bundle.to_string()), w, item).await
        {
            return Go::Stop;
        }
        self.set_open(item, Some(OpenItem { host: id.to_string(), profile: None }));
        Go::On
    }

    /// Whether the next/previous-tab keys only went past `item`, whose app isn't running: such a one is never started. Asked
    /// for by a press, it's held `cycle_hold` from that press. Pressed again since, the keys are in a run, and the page asks
    /// for nothing they only go past (ui/behaviors/tab-keys.ts): held on until it asks for the row they rest on, another or
    /// this one again; none asked for `cycle_window` after the last press, the run was left, and this one is still what
    /// was asked for. A click is never held.
    async fn passed_over(&self, w: i64, item: &str) -> bool {
        let (window, hold) = {
            let o = self.options.borrow();
            (o.cycle_window, o.cycle_hold)
        };
        let pressed = || self.read(|s| s.cycled_at.get(&w).copied());
        if pressed().is_none_or(|at| self.ports.now() - at >= window) {
            return false;
        }
        let held = || {
            let Some(at) = pressed() else { return false };
            let run = self.asks.borrow().get(&w).is_some_and(|a| at > a.at);
            self.ports.now() < at + if run { window } else { hold }
        };
        // (By the clock: each press of a run holds it on.)
        self.wait(f64::INFINITY, || self.superseded(w, item) || !held()).await;
        self.superseded(w, item)
    }

    /// A web item's show: its profile's window for `w` (`page_role`) shown (made the first time), its tab in front there by the
    /// copy.
    async fn show_web(&self, w: i64, item: &str, p: &str, role: Role, address: &str) -> Go {
        let target = self.web_target(p, role);
        let id = target.id();
        let id = id.as_str();
        // (Its window in a layout of several (a split's main pane, a card's opener): never a tab switch only.)
        let laid_out = self.has_layout(w) || !self.ports.shows_alone(id);
        let comes = self.ports.engine_shown().as_deref() != Some(id) || self.hosting() != Some(w) || laid_out;
        let there = self.safari_window(p, role).is_some() && self.ports.is_hosted(id);
        let browser = browsers::name(&self.browser_of(p));
        let app = self.browser_app_of(p);
        let label = self.title_of(item).unwrap_or_else(|| browser.into());
        // (Its window there already: a switch, quick (the page's switch grace); made first: as usual.)
        let pace = if !comes || there { Pace::Quick } else { Pace::Usual };
        // (Its window there already, prepared out of sight, and this Margin window hosting nothing yet: its tab is asked
        // for before the window comes, and the page draws a loader only while it hosts, so it's told it does now (as a
        // resumed item is); let go again if nothing comes. 2026-11-28: Safari's background paused, its first hostShow
        // 4.2 s, the page area left blank meanwhile.)
        let early = comes && there && self.hosting() != Some(w);
        if early {
            self.ports.window_set_hosting(w, true);
        }
        let let_go = || {
            if early && self.hosting() != Some(w) && self.ports.window(Some(w)).is_some() {
                self.ports.window_set_hosting(w, false);
            }
        };
        // (Its window there already: a quiet loader, the wait only its copy bringing the tab in front: quiet_loader.rs.)
        let quiet = [item.to_string()];
        if !there {
            self.window_for_page(p, role, item, address);
        }
        if comes {
            if pace == Pace::Quick {
                self.showing_quiet(w, Some(&label), app, pace, &quiet);
            } else {
                self.showing(w, Some(&label), app, pace);
            }
            if !there && !self.host(&target, w, item).await {
                return Go::Stop;
            }
        }
        let url = if address.is_empty() { "about:blank" } else { address };
        let pinned = self.pinned_or_favorite(item);
        // (Its window made again once at most: its old one's id gone and not found again, below.)
        let mut remade = false;
        let (window_id, result) = loop {
            let Some(window_id) = self.safari_window(p, role) else {
                self.note(format!("{item}: no {browser} window of its profile"));
                let_go();
                return Go::Stop;
            };
            let payload = object(json!({ "windowId": window_id, "itemId": item, "url": url, "pinned": pinned }));
            // (A tab switch alone: its loader from the ask too, the page's switch grace keeping a quick one unseen.)
            if !comes && !remade {
                self.showing_quiet(w, Some(&label), app, pace, &quiet);
            }
            // (A pick holding the screen: its tab shown before the windows move, or its loader once it's slow: screen.rs.)
            match self.tab_under_hold(w, &label, &quiet, self.ask_show(w, item, p, payload, &label, pace)).await {
                Asked::Tab(result) => break (window_id, result),
                Asked::Not => {
                    // (Its window's id gone with its copy's background and not found again among its copy's windows
                    // (relearn.rs): every show there would be refused, nothing shown for good. That window of its profile's
                    // given up as a closed one is (events.rs `host_gone`) and a new one made for this show, once.)
                    if !remade
                        && self.window_lost(p, window_id)
                        && self.safari_window(p, role) == Some(window_id)
                        && self.show_overtaken(w, item).is_none()
                    {
                        remade = true;
                        if self.window_again(p, role, window_id, &target, w, item).await {
                            continue;
                        }
                    }
                    let_go();
                    return Go::Stop;
                }
                Asked::Moved(result) => {
                    let_go();
                    // (Its tab in front in its window, but another window's show took the engine while it waited: the
                    // later pick keeps it. This window keeps the item as its card, as when another window hosts.)
                    self.set_open(item, Some(OpenItem { host: id.to_string(), profile: Some(p.to_string()) }));
                    if let Some(tab) = swift_int(result.get("tabId")) {
                        self.set_safari_tab(item, Some(tab));
                    }
                    self.show_elsewhere(item, w, None);
                    self.failing(w, item, None); // (that card says it: it didn't fail)
                    self.note(format!(
                        "{item}: its tab in front in {browser} window {window_id}, another Margin window hosting since: its card here"
                    ));
                    return Go::Stop;
                }
            }
        };
        self.set_open(item, Some(OpenItem { host: id.to_string(), profile: Some(p.to_string()) }));
        if let Some(tab) = swift_int(result.get("tabId")) {
            self.set_safari_tab(item, Some(tab));
        }
        if comes && there && !remade && !self.host(&target, w, item).await {
            let_go();
            return Go::Stop;
        }
        self.note(format!("{item}: shown in {browser} window {window_id}"));
        Go::On
    }

    /// What its copy makes that window with when it isn't there yet: `item`'s own page, wherever it's open, else its address.
    /// (The profile's main one's: `request_window_in`.)
    fn window_for_page(&self, p: &str, role: Role, item: &str, address: &str) {
        if let Role::Pane(_) = role {
            let mut o = self.panes.borrow_mut();
            o.address_for.insert((p.to_string(), role), address.to_string());
            o.item_for.insert((p.to_string(), role), item.to_string());
        }
    }

    /// Profile `p`'s window for `item`'s show in `w` (its main one, or `w`'s own) made again: its old one's id (`old`) gone with its copy's
    /// background and not found again among its copy's windows (relearn.rs `window_lost`), so no show there can ever be
    /// answered. The old one given up as a closed one is: the engine's close (out of sight, its copy asked to close it,
    /// which can't by that id: asked a few times, then left, HostEngine `closeLeaving`), its items with no page, its
    /// split's panes let go (events.rs `host_gone`). Then hosted again, which asks its copy for a new window (`newWindow`,
    /// at the item's address: `request_window`). True: a main window of `p`'s is hosted again, by another id.
    async fn window_again(&self, p: &str, role: Role, old: i64, target: &HostTarget, w: i64, item: &str) -> bool {
        self.give_up_window(p, role, old, target, item).await;
        if self.show_overtaken(w, item).is_some() || !self.host(target, w, item).await {
            return false;
        }
        self.safari_window(p, role).is_some_and(|n| n != old)
    }

    /// `p`'s window of that role, its id gone for good, given up as a closed one is.
    pub(crate) async fn give_up_window(&self, p: &str, role: Role, old: i64, target: &HostTarget, item: &str) {
        let host = target.id();
        self.note(format!(
            "Safari window of {p}'s {}: its id {old} gone and not found again among its copy's windows: given up, a new one made for {item}",
            super::state::role_name(role)
        ));
        self.windows_lost.borrow_mut().remove(&(p.to_string(), old));
        if self.ports.is_hosted(&host) {
            self.engine(EngineOp::Close, json!({ "host": host })).await;
        }
        // (As the engine's word of its close would: said or not, it's gone for Margin now.)
        self.host_gone(&host);
    }

    /// A web item's show in a window of its own (a browser with a window per item, `Options::item_windows`): its window
    /// made the first time (its copy's, as the engine opens it) and its page shown there once; shown again later, the
    /// window alone is moved in, nothing switched in it (issue #43's loader). Then its profile's windows kept within
    /// `ITEM_WINDOWS`.
    async fn show_item_window(&self, w: i64, item: &str, browser: &str, p: &str, id: &str, address: &str) -> Go {
        let target = HostTarget::BrowserItem(browser.to_string(), p.to_string(), item.to_string());
        let (name, app) = (browsers::name(browser), self.browser_app_of(p));
        let label = self.title_of(item).unwrap_or_else(|| name.into());
        let mut there = self.read(|s| s.item_windows.contains_key(item)) && self.ports.is_hosted(id);
        let emptied = if there { self.made_again_here(w, item, id).await } else { None };
        there &= emptied.is_none();
        // (`shows_alone`: not while its page is in a full screen of its own. Its row goes back to that.)
        let comes = self.ports.engine_shown().as_deref() != Some(id)
            || self.hosting() != Some(w)
            || self.has_layout(w)
            || !self.ports.shows_alone(id);
        let pace = if there { Pace::Quick } else { Pace::Usual };
        if comes {
            // (Its own window there already: moved in alone, a quiet loader meanwhile: quiet_loader.rs.)
            if there {
                self.showing_quiet(w, Some(&label), app, pace, &[item.to_string()]);
            } else {
                self.showing(w, Some(&label), app, pace);
            }
            let shown = self.host(&target, w, item).await;
            self.window_emptied(item, emptied);
            if !shown {
                return Go::Stop;
            }
        }
        if !there {
            let Some((_, window_id)) = self.read(|s| s.item_windows.get(item).cloned()) else {
                self.note(format!("{item}: no {name} window of its own"));
                return Go::Stop;
            };
            let url = if address.is_empty() { "about:blank" } else { address };
            let pinned = self.pinned_or_favorite(item);
            let payload = object(json!({ "windowId": window_id, "itemId": item, "url": url, "pinned": pinned }));
            match self.ask_show(w, item, p, payload, &label, pace).await {
                Asked::Tab(result) | Asked::Moved(result) => {
                    self.set_open(item, Some(OpenItem { host: id.to_string(), profile: Some(p.to_string()) }));
                    if let Some(tab) = swift_int(result.get("tabId")) {
                        self.set_safari_tab(item, Some(tab));
                    }
                }
                Asked::Not => return Go::Stop,
            }
            self.note(format!("{item}: shown in its own {name} window {window_id}"));
        }
        self.set_open(item, Some(OpenItem { host: id.to_string(), profile: Some(p.to_string()) }));
        self.edit(Field::SafariWindows, |s| {
            s.item_used.retain(|i| i != item);
            s.item_used.push(item.to_string());
        });
        self.keep_item_windows(p).await;
        Go::On
    }

    /// A profile's own windows of items kept within `ITEM_WINDOWS`: past it, the least recently shown one not shown now
    /// whose page its copy says may go as sleep would let it go (`hostMayClose`: never-sleep sites, nothing playing,
    /// nothing typed and not sent) is closed by its copy, the next oldest when one may not; none may: over the cap, said.
    pub(crate) async fn keep_item_windows(&self, p: &str) {
        let sites = self.ports.settings().get("neverSleepSites").cloned().unwrap_or(Value::Null);
        loop {
            let (mine, shown): (Vec<String>, Vec<String>) = self.read(|s| {
                let mine = s
                    .item_used
                    .iter()
                    .filter(|i| s.item_windows.get(*i).is_some_and(|(q, _)| q == p))
                    .cloned()
                    .collect();
                (mine, s.shown.values().cloned().collect())
            });
            if mine.len() <= super::ITEM_WINDOWS {
                return;
            }
            let mut closed = false;
            for candidate in mine.iter().filter(|i| !shown.contains(i)) {
                let ask = object(json!({ "itemId": candidate, "neverSleepSites": sites }));
                let answer = self.ask_held(p, "hostMayClose", ask, || true).await;
                let ok = answer.result.as_ref().and_then(|r| r.get("ok")).and_then(Value::as_bool) == Some(true);
                if ok {
                    self.close_item_window(candidate).await;
                    closed = true;
                    break;
                }
                let why = answer
                    .result
                    .as_ref()
                    .and_then(|r| r.get("why"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .or(answer.error)
                    .unwrap_or_else(|| "refused".into());
                self.note(format!("{candidate}: its window kept past the cap ({why})"));
            }
            if !closed {
                let n = mine.len();
                self.note(format!(
                    "{n} windows of a profile's items, over the cap of {}: none could be closed",
                    super::ITEM_WINDOWS
                ));
                return;
            }
        }
    }

    /// An item's own window closed (its row's close, or past the cap): given back by the engine, closed by its copy; the
    /// item no longer open (its page gone: opened again in a window of its own when it's shown).
    pub(crate) async fn close_item_window(&self, item: &str) {
        let Some((p, window_id)) = self.read(|s| s.item_windows.get(item).cloned()) else { return };
        let id = HostTarget::BrowserItem(self.browser_of(&p), p.clone(), item.to_string()).id();
        self.edit(Field::SafariWindows, |s| {
            s.item_windows.remove(item);
            s.item_used.retain(|i| i != item);
        });
        if self.ports.is_hosted(&id) {
            self.engine(EngineOp::Close, json!({ "host": id })).await;
        }
        self.close_window(Some(&p), window_id).await;
        self.set_open(item, None);
        self.set_safari_tab(item, None);
        self.copy_window_gone(&p, window_id);
        self.showing_at.borrow_mut().remove(item);
    }

    /// The copy's `hostShow` (docs/LINK-RESILIENCE.md §1 rules 7–10), outside the session's queue while it waits for
    /// the copy: the queue's turn given up once it's asked, so a pick in another window goes on at once, and taken
    /// again (behind what was queued meanwhile) for what comes after the answer, which looks again that it's still
    /// wanted. In order because: nothing of the engine's is under way while it's out (it's asked only from in turn,
    /// and nothing after the answer runs until it's back in turn); a pick in its own window cancels it first (its
    /// `cancel` goes before the newer `hostShow` on the same socket); and a show of another window that took the engine
    /// meanwhile, a later pick, keeps it (`Moved`).
    async fn ask_show(&self, w: i64, item: &str, p: &str, payload: Object, label: &str, pace: Pace) -> Asked {
        let hosts = self.hosts_asked.get();
        let left = self.exec.leave_turn();
        let shown = self.ask_show_out(w, item, p, payload, label, pace).await;
        if left {
            self.exec.rejoin().await;
        }
        // (Its row closed meanwhile, which found no tab of its to close: the one its copy may have made for it goes now, its
        // window put away first with nothing else to show there, as the last page's close does.)
        if self.library.item("tabs", item).is_none() {
            if self.hosting() == Some(w)
                && self.shown_in(w).is_none()
                && self.requested_in(w).is_none_or(|i| i == item)
                && self.ports.engine_shown().is_some()
            {
                self.engine(EngineOp::ParkShown, json!({ "why": "its page closed as it loaded" })).await;
            }
            self.tell(p, "hostClose", object(json!({ "itemId": item }))).await;
        }
        let Some(result) = shown else { return Asked::Not };
        // (Its page's colour, for its next quiet loader: quiet_loader.rs.)
        self.page_color_said(item, &result);
        if let Some(why) = self.show_gone(w, item) {
            self.note(format!("{item}: its copy showed its tab, but it's overtaken ({why}): nothing more"));
            return Asked::Not;
        }
        if (self.hosts_asked.get() != hosts || self.ports.desk(w) != self.desk.get()) && self.hosting() != Some(w) {
            return Asked::Moved(result);
        }
        Asked::Tab(result)
    }

    /// The ask itself: until it's answered or the pick overtaken (cancelled: a late answer does nothing), the window's
    /// loader `slow` while the copy's link says so, and no longer than its ask: the words go with it, whatever ends it
    /// (a next item with the same name and app, whose loader is drawn the same, never finds them there). Its link down
    /// meanwhile while it's still the pick: asked again on the profile's next link (only a show is: showing a tab that
    /// may be shown already is safe to repeat). None: not shown, said.
    async fn ask_show_out(
        &self,
        w: i64,
        item: &str,
        p: &str,
        payload: Object,
        label: &str,
        pace: Pace,
    ) -> Option<Object> {
        let slowed = Cell::new(false);
        let shown = self.ask_show_tries(w, item, p, payload, label, pace, &slowed).await;
        // (Left to its copy and overtaken, it ends after the newer pick's loader may say the copy is slow: those words
        // are the newer pick's, left as they are.)
        if slowed.get() && (self.show_overtaken(w, item).is_none() || !self.paced_by_copy(w, item, p)) {
            // (Only the words: the loader's name and app are a newer pick's by now, if one overtook this.)
            self.ports.set_copy_slow(w, false);
        }
        shown
    }

    #[allow(clippy::too_many_arguments)]
    async fn ask_show_tries(
        &self,
        w: i64,
        item: &str,
        p: &str,
        mut payload: Object,
        label: &str,
        pace: Pace,
        slowed: &Cell<bool>,
    ) -> Option<Object> {
        let mut epoch = self.ports.link_epoch(p);
        let mut relearned = false;
        loop {
            let asked = self
                .ask_until(
                    p,
                    "hostShow",
                    payload.clone(),
                    || self.show_overtaken(w, item).is_some() && !self.paced_by_copy(w, item, p),
                    |slow| {
                        // (Overtaken, its copy's answer waited for: the loader is the newer pick's, left as it is.)
                        if self.show_overtaken(w, item).is_some() {
                            return;
                        }
                        // (Slow: its loader at once, no grace, saying the copy is slow; no longer: its own pace.)
                        self.showing(w, Some(label), self.browser_app_of(p), if slow { Pace::Slow } else { pace });
                        self.ports.set_copy_slow(w, slow);
                        slowed.set(slow);
                    },
                    || None,
                )
                .await;
            let shown = match asked {
                Until::Answered(a) => a,
                Until::Limit => return None, // (a show has no limit: it's raced against its pick)
                Until::Overtaken { asked } => {
                    let why = self.show_overtaken(w, item).unwrap_or_default();
                    self.note(if asked {
                        format!("{item}: overtaken while its copy was asked for its tab ({why}): the request cancelled")
                    } else {
                        format!("{item}: overtaken before its copy was asked for its tab ({why}): not asked")
                    });
                    return None;
                }
            };
            if let Some(result) = shown.result {
                return Some(result);
            }
            let error = shown.error.unwrap_or_else(|| "no answer".into());
            if error == "overtaken"
                && let Some(why) = self.show_overtaken(w, item)
            {
                self.note(format!(
                    "{item}: overtaken while its copy was asked for its tab ({why}): its copy showed the newer"
                ));
                return None;
            }
            // (Its window's id gone, its copy's background started again: its windows found again by their pages and
            // the show asked once more in the one found, relearn.rs.)
            if super::relearn::window_not_found(&error) && !relearned {
                relearned = true;
                let was = swift_int(payload.get("windowId"));
                self.relearn_safari_windows(p).await;
                // (Found now, or by a look done meanwhile: the copy's link coming back asks it too.)
                if let Some(new) = was.map(|w| self.window_now(p, w)).filter(|n| Some(*n) != was) {
                    self.note(format!("{item}: its window's id gone, found again: its tab asked for there"));
                    payload.insert("windowId".into(), json!(new));
                    continue;
                }
            }
            if !link_went_down(&error) {
                self.note(format!("{item}: its tab wasn't shown ({error})"));
                return None;
            }
            if let Some(why) = self.show_overtaken(w, item) {
                self.note(format!(
                    "{item}: its copy's link went down ({error}), and it's overtaken ({why}): not asked again"
                ));
                return None;
            }
            self.note(format!(
                "{item}: its copy's link went down while it was asked for its tab ({error}): asked again once its profile links again"
            ));
            if !self.relinked(w, item, p, epoch.as_deref(), label, slowed).await {
                return None;
            }
            // (Asked again only on a new link: one said linked on the same one isn't evidence it came back.)
            let now = self.ports.link_epoch(p);
            if now.is_none() || now == epoch {
                self.note(format!("{item}: its tab wasn't shown ({error}: its profile's link not back)"));
                return None;
            }
            epoch = now;
        }
    }

    /// A show's profile linked again after its link went down, while it's still the pick (false: not, said). Its
    /// window still there (Margin hosts it): its copy is only reconnecting, so its next link is waited for on the
    /// links' own events (`Linked`), Safari's menu never pressed for it. With no window left: the waker's (it opens
    /// one through Safari's menu, by its own rules). The loader says the copy is slow once the wait has lasted
    /// `slowSay` (feedback only, as a slow ask's: nothing is decided by it; `slowed` set, its show's words cleared at
    /// its end).
    async fn relinked(&self, w: i64, item: &str, p: &str, was: Option<&str>, label: &str, slowed: &Cell<bool>) -> bool {
        let role = self.page_role(w, p, item);
        let window = self.web_target(p, role).id();
        let has_window = || self.safari_window(p, role).is_some() && self.ports.is_hosted(&window);
        let back = || self.ports.link_epoch(p).is_some_and(|e| Some(e.as_str()) != was);
        let say = self.options.borrow().slow_say;
        let mut look = (say.is_finite() && say > 0.0 && !slowed.get()).then(|| self.sleep(say));
        while has_window() && !back() {
            if let Some(why) = self.show_overtaken(w, item) {
                self.note(format!("{item}: overtaken while its copy's link was waited for ({why}): not asked again"));
                return false;
            }
            let mut changed = self.exec.changed();
            let looked = std::future::poll_fn(|cx| {
                if Pin::new(&mut changed).poll(cx).is_ready() {
                    return Poll::Ready(false);
                }
                if let Some(l) = look.as_mut()
                    && Pin::new(l).poll(cx).is_ready()
                {
                    return Poll::Ready(true);
                }
                Poll::Pending
            })
            .await;
            if looked {
                look = None;
                self.showing(w, Some(label), self.browser_app_of(p), Pace::Slow);
                self.ports.set_copy_slow(w, true);
                slowed.set(true);
            }
        }
        if !back() {
            // (The waker's own wait: as long as a show waiting on the profile is wanted, `link_wanted`.)
            let linked = self.ensure_linked_for(p, false).await;
            if !linked && self.show_overtaken(w, item).is_none() {
                self.note(format!("{item}: its tab wasn't shown (its profile's copy not linked again)"));
                return false;
            }
        }
        if let Some(why) = self.show_overtaken(w, item) {
            self.note(format!("{item}: overtaken while its copy's link was waited for ({why}): not asked again"));
            return false;
        }
        true
    }

    /// Whether a tab show of `item` (profile `p`) overtaken in Margin window `w` is left to its copy rather than
    /// cancelled: the item asked for since is a web item of the same profile, not a split's, and the window is still
    /// there. Its show goes to the same copy for the same Safari window, where shows run one at a time (link.ts: a newer
    /// one waits for the running one, one overtaken while it waits is answered `overtaken` with no Safari call), so the
    /// tab under way is drawn as Safari can and none overlaps another (2026-11-25: cancelled every 110 ms of a held key,
    /// none was drawn until the run ended). Its answer, when it comes, changes nothing of the newer pick's.
    fn paced_by_copy(&self, w: i64, item: &str, p: &str) -> bool {
        let Some(next) = self.requested_in(w).filter(|n| n != item) else { return false };
        if self.ports.window(Some(w)).is_none() || self.split_of_item(&next).is_some() {
            return false;
        }
        match self.target_of(&next) {
            Some(Target::Web { browser, profile }) if browsers::tabbed(&browser) => {
                self.resolve(profile.as_deref()) == p
            }
            Some(Target::Web { browser, profile }) => {
                self.hosts_browser(&browser) && self.browser_profile_now(&next, &browser, profile).as_deref() == Some(p)
            }
            _ => false,
        }
    }

    /// Why a show of `item` in Margin window `w` is overtaken: another item asked for there since, or the window gone
    /// (nothing can be picked in it any more). None: still wanted.
    fn show_overtaken(&self, w: i64, item: &str) -> Option<String> {
        if let Some(next) = self.requested_in(w).filter(|next| next != item) {
            return Some(format!("{next} asked for since"));
        }
        if self.ports.window(Some(w)).is_none() {
            return Some(format!("Margin's window {w} closed"));
        }
        None
    }

    /// As `show_overtaken`, or its item gone from the library meanwhile (closed while its copy was asked).
    fn show_gone(&self, w: i64, item: &str) -> Option<String> {
        self.show_overtaken(w, item)
            .or_else(|| self.library.item("tabs", item).is_none().then(|| "its item closed since".to_string()))
    }

    // ---- closing ----

    pub(crate) async fn close(&self, item: &str, target: Option<Target>) {
        if let Some(p) = self.close_but_its_tab(item, target).await {
            self.tell(&p, "hostClose", object(json!({ "itemId": item }))).await;
        }
    }

    /// `close`, all but a web item's tab: the profile whose copy is to close it (`hostClose`), the caller's to tell
    /// when it suits (a row's close: once the next item is shown).
    async fn close_but_its_tab(&self, item: &str, target: Option<Target>) -> Option<String> {
        self.forget_elsewhere(None, Some(item));
        let target = target.or_else(|| self.target_of(item));
        let had = self.open_item(item);
        self.set_open(item, None);
        self.set_safari_tab(item, None);
        self.forget_audio(item);
        let showing: Vec<i64> = self.read(|s| s.shown.iter().filter(|(_, i)| *i == item).map(|(w, _)| *w).collect());
        for w in &showing {
            self.set_shown(*w, None);
        }
        let mut tab = None;
        match target {
            Some(Target::App { bundle, .. }) => {
                let id = HostTarget::App(bundle).id();
                // (Hosted or not, the engine knows: one still starting, or one whose window had closed, ran on with no
                // row and no Dock icon until Margin quit.)
                if !self.read(|s| s.open.values().any(|o| o.host == id)) {
                    self.engine(EngineOp::Close, json!({ "host": id })).await;
                }
            }
            // (An item with a window of its own: that window closed by its copy; else its tab.)
            Some(Target::Web { .. }) if self.read(|s| s.item_windows.contains_key(item)) => {
                self.close_item_window(item).await;
            }
            Some(Target::Web { profile, .. }) => {
                let p =
                    had.as_ref().and_then(|o| o.profile.clone()).unwrap_or_else(|| self.resolve(profile.as_deref()));
                if had.is_some() {
                    tab = Some(p);
                }
            }
            Some(Target::Margin { .. }) => {
                // (Its windows' page goes with it: the next item shown there, else the launcher.)
                for w in showing {
                    if self.margin_page(w).is_some() {
                        self.set_margin_page_of(w, None);
                        if self.ports.window(Some(w)).is_some() {
                            self.ports.set_margin_page(w, None);
                        }
                    }
                }
            }
            // (Closed by its window's own close, never as an item of the library's: private.rs.)
            Some(Target::Private { .. }) | None => {}
        }
        self.edit(Field::MarginOpen, |s| s.margin_open.remove(item));
        self.note(format!("{item}: closed"));
        self.ports.changed();
        self.refresh_loading();
        tab
    }

    // ---- the palette ----

    /// Whether the page in `window` (None: the front one) is still the empty one `bundle`'s row left as its window went:
    /// nothing shown there since, Margin's own page neither, no other item asked for, and the space the one with that row.
    pub(crate) fn page_left_by(&self, bundle: &str, window: Option<i64>) -> bool {
        let Some(w) = self.ports.window(window).filter(|w| !self.is_private_window(*w)) else { return false };
        let app = format!("app://{bundle}");
        let row = self
            .items_of_space(self.space_of_window(w).as_deref())
            .into_iter()
            .find(|(_, v)| v.get("url").and_then(Value::as_str) == Some(app.as_str()))
            .map(|(id, _)| id);
        row.is_some_and(|row| {
            self.read(|s| {
                !s.shown.contains_key(&w)
                    && !s.margin_pages.contains_key(&w)
                    && s.requested.get(&w).is_none_or(|asked| *asked == row)
            })
        })
    }

    /// An installed app picked (`app.open`) in a Margin window (None: the front one): an item of the window's space
    /// (the one it has for that app, else a new one), then shown. A browser Margin opens pages in: a new page there.
    pub(crate) async fn open_app(&self, bundle: &str, window: Option<i64>) {
        let Some(w) = self.normal_window(window) else { return self.note(format!("{bundle}: no Margin window")) };
        if bundle.to_lowercase() == OWN_APP {
            // Margin picked inside Margin: never hosted in itself. A surprise instead, as a new web item.
            self.perform("newTab", object(json!({ "windowId": w, "url": OWN_APP_SURPRISE, "title": "Margin" })));
            return self.note("Margin picked in its own palette: the surprise".into());
        }
        let safari = || self.options.borrow().safari_bundles.iter().any(|b| b == bundle).then_some(browsers::DEFAULT);
        if let Some(browser) = browsers::of_mac_bundle(bundle).map(|b| b.id).or_else(safari) {
            // A new page in that browser, whichever the space's own is: in the space's profile when it's the same one,
            // else in the browser's default.
            let mut payload = object(json!({ "windowId": w, "url": "about:blank", "title": "New Tab" }));
            let space = self.space_of_window(w).and_then(|id| self.library.item("spaces", &id)).unwrap_or(Value::Null);
            let its = space.get("browser").and_then(Value::as_str).unwrap_or(browsers::DEFAULT);
            if its != browser {
                payload.insert("target".into(), Target::Web { browser: browser.into(), profile: None }.json());
            }
            self.perform("newTab", payload);
            return;
        }
        let space = self.space_of_window(w).or_else(|| self.spaces().into_iter().next().map(|(id, _)| id));
        let app = format!("app://{bundle}");
        let existing = self
            .items_of_space(space.as_deref())
            .into_iter()
            .find(|(_, v)| v.get("url").and_then(Value::as_str) == Some(app.as_str()));
        if let Some((existing, _)) = existing {
            self.perform("activateTab", object(json!({ "windowId": w, "tabId": existing })));
            return;
        }
        let name = self.ports.app_name(bundle).unwrap_or_else(|| bundle.to_string());
        let target = Target::App { bundle: bundle.to_string(), name };
        let mut payload = object(json!({ "windowId": w, "target": target.json(), "front": true }));
        if let Some(space) = &space {
            payload.insert("spaceId".into(), json!(space));
        }
        // A palette choice belongs to the Space. Only links opened by an app have it as their opener.
        let out = self.perform("addItem", payload);
        let made = if out.ok { out.result.get("tabId").and_then(Value::as_str).map(str::to_string) } else { None };
        let Some(item) = made else {
            return self.note(format!("{bundle}: no item made ({})", out.error.as_deref().unwrap_or("?")));
        };
        self.note(format!("{bundle}: item {item} added"));
        // (In front at once, as a sidebar pick: its row lit and the loading bar its own while it opens.)
        self.set_requested(w, Some(&item));
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move { c.show(&item, None, Some(target), Some(w)).await });
    }
}

/// The library's requests reach the session inside the library's perform (step 4 part 7, the point Library.swift's
/// delegate had them, L:225): as the `library` input, with the session counted as in a call, so what it starts waits
/// for the caller's next answer and tick (as a request from a port's callback does) and no borrow of the library is
/// held while it reads the library again.
impl crate::library::RequestSink for Core {
    fn request(&self, request: &Object) {
        self.depth.set(self.depth.get() + 1);
        self.library_request(request);
        self.depth.set(self.depth.get() - 1);
    }

    /// A split or a page changed (closed, broken up, moved): a pane window may be needed by no split now, checked soon
    /// (events.rs `pane_check_soon`, after the edit's own requests).
    fn changed(&self, collections: &std::collections::BTreeSet<String>) {
        if collections.contains("splits") || collections.contains("tabs") {
            self.pane_check_soon();
        }
        if collections.contains("spaces") {
            self.private_spaces_changed();
        }
    }
}
