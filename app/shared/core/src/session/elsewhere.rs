//! An item shown in another Margin window (docs/CORE-REFACTOR.md step 3, part 5; HostedSession `showElsewhere`,
//! `pagePicture`, `focused`, `windowClosing`, `windowClosed`, `forgetElsewhere`), transliterated as requests.rs is.
//!
//! One Margin window hosts at a time. Another one's item stays on it as a card, faded (with its page's picture for a
//! web item, asked of its copy as its window leaves, never waited for longer than `pictureWait`); the window brought in
//! front takes the item back. A window closing while it hosts has what it shows parked first; one closed forgets what
//! the session kept for it.

use super::engine_op::EngineOp;
use serde_json::{Value, json};

use super::exec::{Either, first_of};
use super::hosting::{Ended, HostTarget};
use super::target::Target;
use super::{Command, Core, Field, object};
use crate::browsers;
use crate::hosted_browser::Role;
use crate::page::Pace;

/// A picture a card takes (the Swift's rule: a JPEG or PNG data address, no cap on its size: Tirth, 2026-11-23).
pub fn picture(data: Option<&str>) -> Option<&str> {
    data.filter(|d| d.starts_with("data:image/jpeg;base64,") || d.starts_with("data:image/png;base64,"))
}

impl Core {
    pub(crate) fn elsewhere_in(&self, w: i64) -> Option<String> {
        self.read(|s| s.elsewhere.get(&w).cloned())
    }

    /// The Margin windows that have `item` on their card, shown in another one.
    pub(crate) fn elsewhere_windows(&self, item: &str) -> Vec<i64> {
        self.read(|s| s.elsewhere.iter().filter(|(_, i)| i.as_str() == item).map(|(w, _)| *w).collect())
    }

    fn set_elsewhere_item(&self, w: i64, item: Option<&str>) {
        self.edit(Field::Elsewhere, |s| match item {
            Some(i) => s.elsewhere.insert(w, i.to_string()),
            None => s.elsewhere.remove(&w),
        });
    }

    /// Another window's item kept on `w` as its card: the app's name, else the page's title, else its address (120
    /// characters at most: counted as Unicode scalars, as step 1's caps).
    pub(crate) fn show_elsewhere(&self, item: &str, w: i64, picture: Option<&str>) {
        let Some((name, app)) = self.card_name(item) else { return };
        self.set_elsewhere_item(w, Some(item));
        self.ports.set_elsewhere(w, Some(&name), Some(&app), picture);
        let with = if picture.is_some() { " with its page's picture" } else { "" };
        self.note(format!(
            "Margin's window {w}: its item {item} shown in another window now: its card{with}, until it's in front again"
        ));
    }

    /// Whether what `w` waits for a browser's copy for has ended. `over`: for good, as far as its show can tell (or Margin
    /// quits). Else another Margin window has asked for its item (`left_since`), or hosts, asked since (`hosts`:
    /// `hosts_asked` as the wait began), and `w` isn't the one in front: it would take the page area from the window in use.
    pub(crate) fn wait_ended(&self, w: i64, hosts: u64, over: bool) -> Option<Ended> {
        if over || self.quit_at.get().is_some() {
            return Some(Ended::Overtaken);
        }
        let hosted = self.hosts_asked.get() != hosts
            && self.hosting().is_some_and(|h| h != w && self.ports.window(Some(h)).is_some())
            && self.ports.window(None) != Some(w);
        (hosted || self.left_since(w)).then_some(Ended::Elsewhere)
    }

    /// `item`, asked for in `w`, given up for the window that hosts since: `w` has its card, and shows it once it's in
    /// front again (`focused`), as a window left does.
    pub(crate) fn waits_for_front(&self, w: i64, item: &str) {
        let Some(was) = self.ports.window(Some(w)) else { return };
        self.ports.set_hosted(was, None);
        self.showing(was, None, None, Pace::Usual);
        self.ports.window_set_hosting(was, false);
        self.show_elsewhere(item, was, None);
        self.failing(w, item, None); // (that card says it: it didn't fail)
    }

    /// `item`, asked for in `w`, which isn't seen any more, the person on another of Margin's Desktops: shown as they're back
    /// (`focused`). What `w` shows stays in view there until then; with nothing shown, its card.
    pub(crate) fn shows_later(&self, w: i64, item: &str) {
        if !self.away(w) || self.shown_in(w).is_none() {
            return self.waits_for_front(w, item);
        }
        self.set_elsewhere_item(w, Some(item));
        self.showing(w, None, None, Pace::Usual);
        self.failing(w, item, None);
        self.note(format!(
            "Margin's window {w}: on another Desktop than the one in use: {item} shown as it's in front again"
        ));
    }

    /// A card's words for `item` (elsewhere's, minimized's, failed's): the app's name, else the page's title, else its address
    /// (120 characters at most: counted as Unicode scalars, as step 1's caps), and the app it's shown with. None: no
    /// such item.
    pub(crate) fn card_name(&self, item: &str) -> Option<(String, String)> {
        // (Said by its browser's name: a private window has no other word of its own.)
        if let Some(p) = self.private(item) {
            return Some((browsers::name(&p.browser).into(), browsers::mac_bundle(&p.browser).unwrap_or("").into()));
        }
        let value = self.item_value(item)?;
        let (name, app) = match self.target_of(item) {
            Some(Target::App { bundle, name }) => (self.ports.app_name(&bundle).unwrap_or(name), bundle),
            _ => {
                let title = value.get("title").and_then(Value::as_str).filter(|t| !t.is_empty());
                let name = title.or_else(|| value.get("url").and_then(Value::as_str)).unwrap_or("the page");
                (name.to_string(), self.web_icon_of(item).to_string())
            }
        };
        Some((name.chars().take(120).collect(), app))
    }

    /// Its card off `w` (the window hosts again: straight to the loader).
    pub(crate) fn clear_elsewhere(&self, w: i64) {
        if self.elsewhere_in(w).is_some() {
            self.set_elsewhere_item(w, None);
            self.ports.set_elsewhere(w, None, None, None);
        }
    }

    /// An item's window as it shows now: the OS's own picture of its host's window first (`Ports::host_picture`,
    /// Windows': any hosted window, an app's too), else for a web item its copy's (`hostPicture`: Safari's, Chrome's or
    /// Edge's profile's main window, or the item's own window); or None: none taken, its copy not linked, no picture
    /// (one it couldn't take: a browser's own page), or none within `pictureWait` (the move isn't held longer: the card
    /// alone).
    pub(crate) async fn page_picture(&self, item: &str) -> Option<String> {
        let wait = self.options.borrow().picture_wait;
        // (Never one of a private page.)
        if wait <= 0.0 || self.private(item).is_some() {
            return None;
        }
        let open = self.open_item(item)?;
        if let Some(own) = self.ports.host_picture(&open.host, wait).filter(|d| picture(Some(d)).is_some()) {
            return Some(own);
        }
        let p = open.profile?;
        let window_id = if open.host == self.web_target(&p, Role::Main).id() {
            self.safari_window(&p, Role::Main)?
        } else if open.host == HostTarget::BrowserItem(self.browser_of(&p), p.clone(), item.to_string()).id() {
            self.read(|s| s.item_windows.get(item).map(|(_, w)| *w))?
        } else {
            return None;
        };
        let payload = object(json!({ "windowId": window_id, "itemId": item }));
        let command = Command::Ask { profile: p, kind: "hostPicture".into(), payload };
        match first_of(self.exec.command(command), self.sleep(wait)).await {
            Either::A(answer) => {
                let data = answer.get("result").and_then(|r| r.get("data")).and_then(Value::as_str);
                picture(data).map(str::to_string)
            }
            Either::B(()) => None,
        }
    }

    /// A Margin window brought in front, on the Desktop the session works on or another one: to that first, once what's under
    /// way is over.
    pub(crate) fn focused(&self, window: i64) {
        if self.ports.desk(window) == self.desk.get() && !self.lost_desk() {
            return self.focused_here(window);
        }
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            if c.ports.window(None) == Some(window) {
                c.turns_to(window).await;
                c.gone_desks().await;
                c.focused_here(window);
            }
        });
    }

    /// Its item from another window shown here again.
    fn focused_here(&self, window: i64) {
        let Some(item) = self.elsewhere_in(window) else { return self.nothing_here(window) };
        let waits = |c: &Core| c.hosting() != Some(window) || c.shown_in(window).is_some_and(|s| s != item);
        if !waits(self) {
            return;
        }
        // (A private one brought in front for a page just asked for in it, its getting there said late: that page, not the one
        // it showed last.)
        if self.is_private_window(window) && self.requested_in(window).is_some_and(|r| r != item) {
            return;
        }
        let Some(w) = self.ports.window(Some(window)) else { return };
        // (In front by Margin's own doing: another window's show of this very item, under way, took its app out of this
        // window's Space, made current for its exit. Taken back then, the app moved back at once, the real Mac 2026-12-18
        // 17:39:44. The person's own return here, once that show is over, takes it back.)
        if let Some(other) = self
            .ports
            .window_ids()
            .into_iter()
            .find(|o| *o != window && self.requested_in(*o).as_deref() == Some(item.as_str()))
        {
            return self.note(format!(
                "Margin's window {window} in front while window {other} is being shown its item {item}: left there"
            ));
        }
        if !self.item_there(&item) {
            self.set_elsewhere_item(window, None);
            return self.ports.set_elsewhere(w, None, None, None);
        }
        self.set_requested(window, Some(&item));
        self.ports.changed();
        // (Its app or page there already, and an engine that puts one window in another's place in one step: what this
        // window draws stays from now on until that's in its place, as at a switch (page/mod.rs `SWITCH_GRACE`). Said at
        // once, not at the show's turn: the window left stays in view as long, MarginWindows `uses`.)
        let quick = self.options.borrow().ready_ahead && self.pick_facts(window, &item, false).all_hosted;
        if quick && let Some((name, app)) = self.card_name(&item) {
            self.showing(w, Some(&name), Some(&app), Pace::Quick);
            self.ports.window_set_hosting(w, true);
        }
        let target = self.target_of(&item);
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            if c.requested_in(window).as_deref() == Some(item.as_str())
                && (c.hosting() != Some(window) || c.shown_in(window).is_some_and(|s| s != item))
            {
                c.show(&item, None, target, Some(window)).await;
                if c.requested_in(window).as_deref() == Some(item.as_str()) {
                    c.set_requested(window, None);
                }
            }
            // (Nothing came of it: its card again.)
            if quick && !c.superseded(window, &item) && c.ports.window(Some(window)).is_some() {
                if c.hosting() != Some(window) {
                    c.ports.window_set_hosting(window, false);
                }
                c.showing(window, None, None, Pace::Usual);
            }
        });
    }

    /// A Margin window brought in front with nothing of its own to show (a new one, the start page, Settings): the one that
    /// hosts is left for it, its item on its card, and nothing is shown. (Still the one shown to the engine, its apps lay under
    /// this window and were put back over it at each look, and one of them that came in front had the keys unseen, 2026-12-25.)
    pub(crate) fn nothing_here(&self, window: i64) {
        let left = move |c: &Core| {
            c.hosting().filter(|o| {
                *o != window
                    && !c.apart(*o, window)
                    && c.ports.window(Some(*o)).is_some()
                    && c.ports.window(None) == Some(window)
                    && c.requested_in(window).is_none()
                    && c.elsewhere_in(window).is_none()
            })
        };
        if !self.options.borrow().ready_ahead || left(self).is_none() {
            return;
        }
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            let Some(other) = left(&c) else { return };
            c.leaves(other);
            c.set_hosting(None);
            c.left_parked("the Margin window in use shows nothing").await;
            c.ports.changed();
        });
    }

    /// What the window just left (`leaves`) shows, put away at once: the one in use shows nothing, or has a while to wait first.
    async fn left_parked(&self, why: &str) {
        self.engine(EngineOp::ParkShown, json!({ "why": why })).await;
        if let Some(o) = self.left.take() {
            self.card_left(o);
        }
    }

    /// `w` hosts from here on, its loader (`its`) up at once, for something that takes a while to be there: a browser to start.
    /// Another window that hosts is left for it if `w` is the one in use (a new one's first pick: the other was in view behind it
    /// until now). False: it isn't, and nothing's changed.
    pub(crate) async fn hosts_waiting(&self, w: i64, its: impl Fn()) -> bool {
        if self.away(w) {
            return false;
        }
        self.turns_to(w).await;
        let other = self.hosting().filter(|h| *h != w);
        if let Some(o) = other {
            if !self.options.borrow().ready_ahead || self.ports.window(None) != Some(w) {
                return false;
            }
            self.leaves(o);
        }
        if self.hosting() != Some(w) {
            self.set_hosting(Some(w));
            self.ports.window_set_hosting(w, true);
        }
        its();
        if other.is_some() {
            self.left_parked("the Margin window in use waits for a browser").await;
        }
        true
    }

    /// An engine that puts one window in another's place in one step (`ready_ahead`): Margin's window `other` left for the
    /// one about to host. Nothing parked, no picture asked. Its item is its card's from here on (taken back when it's in use
    /// again: `focused`); its page stays as it is, its app in view, until the show is over (`arrived`).
    pub(crate) fn leaves(&self, other: i64) {
        if let Some(item) = self.shown_in(other) {
            self.edit(Field::Shown, |s| s.shown.remove(&other));
            // (One picked there since, its show given up for the window in use: that one, `left_since`.)
            if self.elsewhere_in(other).is_none() {
                self.set_elsewhere_item(other, Some(&item));
            }
        }
        if let Some(before) = self.left.replace(Some(other)).filter(|b| *b != other) {
            self.card_left(before);
        }
    }

    /// A show in `w` over (`ready_ahead`): its own card gone, and the window left for it has its card. Not shown after
    /// all: nothing is, as where the one before is parked first.
    pub(crate) async fn arrived(&self, w: i64, item: &str) {
        if !self.options.borrow().ready_ahead || self.superseded(w, item) {
            return; // (the newer pick's show sees to it)
        }
        let none = self.shown_in(w).is_none() || self.margin_page(w).is_some();
        if self.hosting() == Some(w) && self.elsewhere_in(w).is_some() {
            // (The words first: a split's show has none of its own to take off, and its card gone with them still said
            // would be its loader.)
            self.showing(w, None, None, Pace::Usual);
            if !none {
                self.clear_elsewhere(w);
            }
        }
        let Some(other) = self.left.take() else { return };
        if none && self.hosting() == Some(w) {
            self.engine(EngineOp::ParkShown, json!({ "why": "not shown in the Margin window in use" })).await;
        }
        self.card_left(other);
    }

    pub(super) fn card_left(&self, other: i64) {
        // (In use again meanwhile: its own show is next.)
        if self.hosting() == Some(other) || self.requested_in(other).is_some() {
            return;
        }
        let Some(was) = self.ports.window(Some(other)) else { return };
        let card = self.elsewhere_in(other).and_then(|i| self.card_name(&i));
        let (name, app) = card.map_or((None, None), |(n, a)| (Some(n), Some(a)));
        self.ports.leave_window(was, name.as_deref(), app.as_deref());
        self.note(format!("Margin's window {other}: left, its item shown there again once it's in front"));
    }

    /// A Margin window closing while it hosts (its close button): what it shows parked first, while its Space is still
    /// there, then Swift's `then` called (the window closes). Not queued behind the session's own work. False: it
    /// doesn't host, close it now.
    pub(crate) fn window_closing(&self, window: i64, then: u64) -> bool {
        // (On another Desktop than the one in use: what it shows there isn't shown any more.)
        if self.live().contains(&window) {
            let Some(c) = self.rc() else { return false };
            self.exec.spawn(async move {
                c.leaves_desk(window).await;
                c.exec.command(Command::Done { then }).await;
            });
            return true;
        }
        if self.hosting() != Some(window) || self.ports.engine_shown().is_none() {
            return false;
        }
        self.note(format!("Margin's window {window} closing while it hosts: the one shown parked first"));
        let Some(c) = self.rc() else { return false };
        self.exec.spawn(async move {
            c.engine(EngineOp::ParkShown, json!({ "why": "its Margin window closed" })).await;
            c.exec.command(Command::Done { then }).await;
        });
        true
    }

    /// A Margin window closed: what the session kept for it goes (its card, its item shown, asked for or to resume, its
    /// Margin page). It hosted: nothing hosts until another window shows something (parked already by its closing;
    /// now if that didn't get there in time).
    pub(crate) fn window_closed(&self, window: i64) {
        let card = self.elsewhere_in(window).map(|i| format!(", its card for {i} gone")).unwrap_or_default();
        self.note(format!("Margin's window {window} closed: its items stay open (parked){card}"));
        self.forget_elsewhere(Some(window), None);
        // (On another Desktop, and not let go of there by its closing.)
        let desk = self.desks.borrow().iter().find(|(_, h)| **h == window).map(|(n, _)| *n);
        if let (Some(n), Some(c)) = (desk, self.rc()) {
            self.desks.borrow_mut().remove(&n);
            self.exec.spawn(async move {
                c.engine(EngineOp::Leave, json!({ "desk": n })).await;
            });
        }
        self.minimized.borrow_mut().remove(&window);
        self.outside.borrow_mut().remove(&window);
        self.failed.borrow_mut().remove(&window);
        self.outside_taken.borrow_mut().retain(|(w, _)| *w != window);
        self.set_requested(window, None);
        self.edit(Field::Shown, |s| s.shown.remove(&window));
        self.edit(Field::MarginPages, |s| s.margin_pages.remove(&window));
        self.edit(Field::Resume, |s| s.resume.remove(&window));
        self.edit(Field::CycledAt, |s| s.cycled_at.remove(&window));
        self.loading_forget(Some(window), true, false, None); // (its standing pushes' window)
        if self.hosting() == Some(window) {
            self.set_hosting(None);
            if self.ports.engine_shown().is_some()
                && let Some(c) = self.rc()
            {
                self.exec.spawn(async move {
                    c.engine(EngineOp::ParkShown, json!({ "why": "its Margin window closed" })).await;
                });
            }
        }
        self.refresh_loading();
        self.loading_forget(Some(window), false, true, None); // (what its loading bar was told)
        self.ports.changed();
    }

    /// A window gone, or its item closed: its card goes. (Rust's maps are in key order: of several windows with a card
    /// for the item, the lowest first; Swift's dictionary had none.)
    pub(crate) fn forget_elsewhere(&self, window: Option<i64>, item: Option<&str>) {
        let gone: Vec<i64> = self.read(|s| {
            s.elsewhere
                .iter()
                .filter(|(w, i)| Some(**w) == window || Some(i.as_str()) == item)
                .map(|(w, _)| *w)
                .collect()
        });
        for w in gone {
            self.set_elsewhere_item(w, None);
            if self.ports.window(Some(w)).is_some() {
                self.ports.set_elsewhere(w, None, None, None);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::picture;

    #[test]
    fn a_picture_is_a_jpeg_or_png_data_address_of_any_size() {
        assert_eq!(picture(Some("data:image/jpeg;base64,QUJD")), Some("data:image/jpeg;base64,QUJD"));
        assert_eq!(picture(Some("data:image/png;base64,")), Some("data:image/png;base64,"));
        let big = format!("data:image/png;base64,{}", "A".repeat(9 << 20));
        assert_eq!(picture(Some(&big)).map(str::len), Some(big.len()), "no 8 MiB cap");
        for no in ["data:image/gif;base64,R0", "DATA:image/png;base64,", " data:image/png;base64,", "", "https://x/"] {
            assert_eq!(picture(Some(no)), None, "{no:?}");
        }
        assert_eq!(picture(None), None);
    }
}
