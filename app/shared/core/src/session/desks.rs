//! Margin's windows on Desktops of their own (macOS: a new window opens on one, decisions/2026-12-30-a-desktop-per-window.md).
//!
//! What a window shows stays in view there as the person goes to another one's Desktop, so nothing of it is put away or
//! covered. The session works on one Desktop at a time, the one of the window in use: its `hosting`, and what the engine
//! says is shown, are that Desktop's. Gone to another, the engine turns to it (`EngineOp::Turn`), and the window that hosts
//! there is the one hosting again (`turns_to`). A page or an app is in one place only: shown in a window on another
//! Desktop, the window that had it has its card, as with two windows on one (`takes`).
//!
//! Safari's pages are tabs of one window for each of its profiles, and that one is on one Desktop. So a second window
//! that shows pages of it meanwhile has another Safari window for them (`page_role`: `#pane4`, `#pane8` …; those of a split
//! there follow it, `#pane5` …), and a page asked for there goes over with its tab.

use serde_json::json;
use std::collections::{BTreeMap, BTreeSet};

use super::engine_op::EngineOp;
use super::hosting::HostTarget;
use super::{Core, Field, host_id};
use crate::hosted_browser::Role;
use crate::page::Pace;

/// The windows of a profile's one Margin window can use: its pages' own, and a split's three beside it.
const STEP: u8 = 4;

impl Core {
    /// Two of Margin's windows on different Desktops of its.
    pub(crate) fn apart(&self, a: i64, b: i64) -> bool {
        self.ports.desk(a) != self.ports.desk(b)
    }

    /// The window in use is on another of Margin's Desktops than `w`.
    pub(crate) fn away(&self, w: i64) -> bool {
        self.ports.window(None).is_some_and(|front| front != w && self.apart(front, w))
    }

    /// The Margin windows that show something on the other Desktops.
    pub(crate) fn live(&self) -> Vec<i64> {
        self.desks.borrow().values().copied().collect()
    }

    /// To `w`'s Desktop, in the session's turn: what's shown there is what the engine shows from here on, and the window that
    /// hosts there hosts. What the one left shows stays as it is.
    pub(crate) async fn turns_to(&self, w: i64) {
        if self.ports.window(Some(w)).is_none() || self.ports.desk(w) == self.desk.get() {
            return;
        }
        self.engine(EngineOp::Turn, json!({ "window": w })).await;
        if self.ports.window(Some(w)).is_none() {
            return; // (closed meanwhile: the next one in use turns the engine to its own)
        }
        let (was, now) = (self.desk.get(), self.ports.desk(w));
        if let Some(o) = self.left.take() {
            self.card_left(o);
        }
        let its = {
            let mut desks = self.desks.borrow_mut();
            match self.hosting() {
                Some(h) => desks.insert(was, h),
                None => desks.remove(&was),
            };
            desks.remove(&now)
        };
        self.desk.set(now);
        self.set_hosting(its.filter(|h| self.ports.window(Some(*h)).is_some()));
        self.gone_desks().await;
        self.note(format!("Margin's window {w}: on another of its Desktops, what it shows there as it was"));
        self.settle_hosting();
        self.refresh_loading();
        self.ports.changed();
        // (Its page area can have changed meanwhile: a display's size.)
        if let Some(h) = self.hosting() {
            self.place_again(h).await;
        }
    }

    /// `items` are about to be shown in `w`, in `hosts`: a window on another Desktop that shows one of them has its card from
    /// here on, and shows it again once it's in front, as `w` has then.
    pub(crate) async fn takes(&self, w: i64, items: &[String], hosts: &[String]) {
        for o in self.live() {
            let Some(shown) = self.shown_in(o).filter(|_| o != w) else { continue };
            let its = self.items_in(o);
            if !its.iter().any(|i| items.contains(i) || self.host_of(i).is_some_and(|h| hosts.contains(&h))) {
                continue;
            }
            self.out_of_view(o, Some(shown)).await;
        }
    }

    /// What `o` shows on another Desktop isn't in view there any more: its card, and shown again once it's in front.
    async fn out_of_view(&self, o: i64, shown: Option<String>) {
        self.leaves_desk(o).await;
        self.edit(Field::Shown, |s| s.shown.remove(&o));
        // (Asked for something else as it was left: that.)
        if let Some(item) = self.elsewhere_in(o).or(shown) {
            self.waits_for_front(o, &item);
        }
    }

    /// The engine lets go of what `o` has in view on a Desktop other than the one in use.
    pub(crate) async fn leaves_desk(&self, o: i64) {
        let on = self.desks.borrow().iter().find(|(_, h)| **h == o).map(|(n, _)| *n);
        let Some(n) = on else { return };
        self.desks.borrow_mut().remove(&n);
        self.engine(EngineOp::Leave, json!({ "desk": n })).await;
    }

    /// Whether a window's Desktop was taken away by the person, what it shows still counted as in view there.
    pub(crate) fn lost_desk(&self) -> bool {
        self.desks.borrow().iter().any(|(n, o)| self.ports.window(Some(*o)).is_some() && self.ports.desk(*o) != *n)
    }

    /// Those windows are on another of Margin's Desktops by now, with the one there: as two on one Desktop, one shows at a time.
    pub(crate) async fn gone_desks(&self) {
        while self.lost_desk() {
            let gone = self.desks.borrow().iter().find(|(n, o)| self.ports.desk(**o) != **n).map(|(_, o)| *o);
            let Some(o) = gone else { return };
            self.note(format!("Margin's window {o}: its Desktop is gone"));
            self.out_of_view(o, self.shown_in(o)).await;
        }
    }

    /// What `w` shows: an item, or a split's.
    fn items_in(&self, w: i64) -> Vec<String> {
        match self.layout_of(w) {
            Some(l) => l.items().map(str::to_string).collect(),
            None => self.shown_in(w).into_iter().collect(),
        }
    }

    /// A page or an app gone: a window on another Desktop left with nothing shown has its launcher.
    pub(crate) fn live_ended(&self) {
        for o in self.live() {
            if self.shown_in(o).is_none() {
                self.desks.borrow_mut().retain(|_, h| *h != o);
                self.shows_launcher(o);
            }
        }
    }

    /// The hosts in view in the windows on Desktops other than `w`'s.
    fn hosts_apart(&self, w: i64) -> BTreeSet<String> {
        self.live()
            .into_iter()
            .chain(self.hosting())
            .filter(|o| *o != w && self.apart(*o, w))
            .flat_map(|o| self.items_in(o))
            .filter_map(|i| self.host_of(&i))
            .collect()
    }

    /// Whether `w` can have that window: not in view in another one, and one that can come to its Desktop.
    fn free(&self, w: i64, host: &str, apart: &BTreeSet<String>) -> bool {
        !apart.contains(host) && (!self.ports.is_hosted(host) || self.ports.comes_along(host, w))
    }

    /// The window of profile `p`'s that `w` shows `item` in: the one its page is in already; else the one `w` shows its pages
    /// in now; else the profile's main one, or, with that in view on another Desktop, one of `w`'s own.
    pub(crate) fn page_role(&self, w: i64, p: &str, item: &str) -> Role {
        let apart = self.hosts_apart(w);
        let id = |r: Role| HostTarget::Safari(p.to_string(), r).id();
        let whole = |host: Option<String>| {
            let host = host?;
            let role = host_id::safari_role(&host);
            (role != Role::Card && !beside_only(role) && host == id(role) && !apart.contains(&host)).then_some(role)
        };
        let now = || self.shown_in(w).filter(|_| !apart.is_empty()).and_then(|i| self.host_of(&i));
        whole(self.host_of(item))
            .filter(|r| self.free(w, &id(*r), &apart))
            .or_else(|| whole(now()))
            .or_else(|| {
                let more = (1..=u8::MAX / STEP).map(|k| Role::Pane(k * STEP)).filter(|_| !apart.is_empty());
                std::iter::once(Role::Main).chain(more).find(|r| self.free(w, &id(*r), &apart))
            })
            .unwrap_or(Role::Main)
    }

    /// A split's windows, `w`'s: a profile's first page in its pages' window, the next three each in one of its own.
    pub(crate) fn split_roles(&self, w: i64) -> SplitRoles<'_> {
        SplitRoles { core: self, w, apart: self.hosts_apart(w), used: BTreeMap::new() }
    }

    /// The window `item` has to itself (Chrome's, Edge's, Brave's, Firefox's) is on another Desktop, and one there shows another
    /// page of that browser: it can't be brought to `w` alone. Its page can: a window is made around it here (`host`), and this
    /// one, no window of the item's any more, closed after that (`window_emptied`). None: it comes as it is.
    pub(crate) async fn made_again_here(&self, w: i64, item: &str, host: &str) -> Option<(String, i64)> {
        if !self.ports.is_hosted(host) || self.ports.comes_along(host, w) {
            return None;
        }
        let was = self.edit(Field::SafariWindows, |s| s.item_windows.remove(item))?;
        self.engine(EngineOp::Forget, json!({ "host": host })).await;
        self.note(format!("{item}: its window is on another of Margin's Desktops: one made around its page here"));
        Some(was)
    }

    /// The window its page came out of, closed. (None made after all: the page is in it still.)
    pub(crate) fn window_emptied(&self, item: &str, was: Option<(String, i64)>) {
        let Some((p, old)) = was else { return };
        if self.read(|s| s.item_windows.contains_key(item)) {
            self.closes_soon(p, old);
        } else {
            self.edit(Field::SafariWindows, |s| s.item_windows.insert(item.to_string(), (p, old)));
        }
    }

    /// The same of a profile's preview card's window: another one is made for the card in `w`, at its page.
    pub(crate) async fn card_here(&self, w: i64, p: &str) {
        let host = self.web_target(p, Role::Card).id();
        if !self.ports.is_hosted(&host) || self.ports.comes_along(&host, w) {
            return;
        }
        self.engine(EngineOp::Forget, json!({ "host": host })).await;
        self.forget_in_layouts(&host, false);
        if let Some(old) = self.edit(Field::SafariWindows, |s| s.safari_windows.remove(&(p.to_string(), Role::Card))) {
            self.closes_soon(p.to_string(), old);
        }
    }

    /// Closed by its copy, waited for by nobody.
    fn closes_soon(&self, p: String, window: i64) {
        let Some(c) = self.rc() else { return };
        self.exec.spawn(async move {
            c.close_window(Some(&p), window).await;
        });
    }

    /// `w` shows nothing: its launcher in the page area.
    pub(super) fn shows_launcher(&self, w: i64) {
        let there = || self.ports.window(Some(w)).is_some();
        if there() {
            self.ports.set_hosted(w, None);
        }
        if there() {
            self.ports.clear_cover(w);
        }
        // (Hosting off before the loader's words go: words cleared on a card still loading draw "Opening…" for a frame.)
        if there() {
            self.ports.window_set_hosting(w, false);
        }
        if there() {
            self.ports.set_loading(w, None, None);
        }
        if there() {
            self.showing(w, None, None, Pace::Usual);
        }
    }
}

/// The windows given to a split's pages so far, by profile (`Core::split_roles`).
pub(crate) struct SplitRoles<'a> {
    core: &'a Core,
    w: i64,
    apart: BTreeSet<String>,
    used: BTreeMap<String, Vec<Role>>,
}

impl SplitRoles<'_> {
    /// `item`'s, a page of profile `p`; None: that has its four.
    pub(crate) fn next(&mut self, p: &str, item: &str) -> Option<Role> {
        let used = self.used.entry(p.to_string()).or_default();
        let role = match used.as_slice() {
            [] => self.core.page_role(self.w, p, item),
            all if all.len() < usize::from(STEP) => {
                let first = match all[0] {
                    Role::Pane(n) => n,
                    _ => 0,
                };
                let near = first + 1..first + STEP;
                let far = (1..=u8::MAX).filter(|n| n % STEP != 0 && !near.contains(n) && !self.apart.is_empty());
                let role = near.clone().chain(far).map(Role::Pane).find(|r| {
                    let id = HostTarget::Safari(p.to_string(), *r).id();
                    !all.contains(r) && self.core.free(self.w, &id, &self.apart)
                });
                role.unwrap_or(Role::Pane(first + all.len() as u8))
            }
            _ => return None,
        };
        used.push(role);
        Some(role)
    }
}

/// A window only ever used for a split's page beside its first one (never one a whole page is shown in).
pub(crate) fn beside_only(role: Role) -> bool {
    matches!(role, Role::Pane(n) if n % STEP != 0)
}

/// A window made for a Margin window beside another one on another Desktop.
pub(crate) fn of_another_desk(role: Role) -> bool {
    matches!(role, Role::Pane(n) if n >= STEP)
}
