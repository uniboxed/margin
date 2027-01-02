//! The hosting engine's events and what they mean for the session (moved from the Mac's HostedSession.swift
//! `hostEvent` and `closePaneWindow`, 2026-11-30, so Windows' margin.exe reacts by the same rules): a host parked with
//! nothing in its place, a host's window in place mid-way through its show, a host gone (its app quit by the person, its
//! window closed, or closed by Margin), and a profile's split-pane window given back.
//!
//! The engine tells its events (the Mac: HostEngine `onEvent`, the `hostEvent` input); every choice of what's
//! forgotten, closed or drawn again is here.

use super::engine_op::EngineOp;
use super::failed::why;
use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use super::hosting::HostTarget;
use super::state::role_name;
use super::target::Target;
use super::{Core, Field};
use crate::browsers;
use crate::data::profiles::DEFAULT_PROFILE;
use crate::hosted_browser::Role;
use crate::page::Pace;

/// How long (s) a Margin window's own Safari window on another Desktop stays with no page in it.
const OWN_EMPTY: f64 = 60.0;

/// The engine's events the session acts on, by the names the platform gives them; the others (opened, shown, failed,
/// promoted…) are the engine's own business.
pub const KINDS: &[&str] =
    &["unshown", "revealed", "quitByUser", "windowClosed", "closed", "broughtForward", "dissolved"];

impl Core {
    /// An event of the hosting engine's about `host` (its id).
    pub(crate) fn host_event(&self, kind: &str, host: &str) {
        match kind {
            // Parked with nothing in its place (Margin's window left full screen, its window strayed): its items keep their
            // page, none is shown.
            "unshown" => {
                let items: Vec<String> =
                    self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
                self.edit(Field::Shown, |s| s.shown.retain(|_, i| !items.contains(i)));
                self.forget_in_layouts(host, false);
                self.exec.notify();
            }
            // Its window in place mid-way through its show: the item's name off the page card now, not when the show
            // returns (the engine has told the window which window to open onto).
            "revealed" => {
                if self.read(|s| s.showing.contains_key(host))
                    && let Some(w) = self.hosting()
                {
                    self.showing(w, None, None, Pace::Usual);
                }
                return;
            }
            "quitByUser" | "windowClosed" | "closed" => {
                let its: Vec<String> =
                    self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
                for item in &its {
                    self.pane_why(item, if kind == "quitByUser" { why::QUIT } else { why::CLOSED });
                }
                // (A page's browser gone from under it: its window's card says so.)
                let page = |i: &String| self.open_item(i).is_some_and(|o| o.profile.is_some());
                let lost: Vec<(i64, String)> = if kind == "quitByUser" {
                    let shown = self.read(|s| s.shown.clone());
                    shown.into_iter().filter(|(_, i)| its.contains(i) && page(i)).collect()
                } else {
                    Vec::new()
                };
                // (Its own window closed by the person: its row goes too.)
                let own = if kind == "windowClosed" { self.item_window_going(host) } else { None };
                let private: Vec<i64> =
                    self.read(|s| s.shown.iter().filter(|(_, i)| its.contains(i)).map(|(w, _)| *w).collect());
                self.host_gone(host);
                self.private_gone(host, private);
                self.browser_quit(lost);
                if let Some(gone) = own {
                    self.item_window_gone(gone);
                }
            }
            // The person's own open of an app it hosts, its window parked (host/gone.rs `to_margin`): Margin in front,
            // showing its item (outside.rs).
            "broughtForward" => return self.bring_forward(host),
            // Shown, taken apart from the single Space by macOS into a full-screen Space of its own (the Mac's, until its
            // windows were ordinary ones, 2026-12-23): the item its hosting window shows, shown again, so its windows are taken back in
            // at once rather than at the next switch back.
            "dissolved" => return self.shown_again(host),
            _ => return,
        }
        self.ports.changed();
        // (Whether Margin's window still hosts is settled once the engine is done: these come mid-operation.)
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move { c.settle_hosting() });
    }

    /// A host gone: a profile's main window's pane windows go with it (docs/PEEK-SPLIT.md §4); it's out of every layout
    /// (a layout whose main went is gone with it); its items have no page; a profile's window by that id forgotten, its
    /// copy's loading with it for a main one; the preview card told; the loading drawn again.
    pub(crate) fn host_gone(&self, host: &str) {
        let panes: Vec<(String, Role)> = self.read(|s| {
            s.safari_windows
                .keys()
                .filter(|(p, r)| {
                    matches!(r, Role::Pane(_))
                        && !super::desks::of_another_desk(*r)
                        && HostTarget::Safari(p.clone(), Role::Main).id() == host
                })
                .cloned()
                .collect()
        });
        // (Each closed in the queue, after what's under way: a split being laid out again around a new main window keeps
        // its pane's window, said then; 2026-12-01 00:12:09.380 said it closed while the split's show was under way.)
        for (p, role) in panes {
            self.give_back_pane_window(&p, role, true);
        }
        self.forget_in_layouts(host, true);
        self.exec.notify();
        let items: Vec<String> =
            self.read(|s| s.open.iter().filter(|(_, o)| o.host == host).map(|(i, _)| i.clone()).collect());
        self.edit(Field::Open, |s| s.open.retain(|i, _| !items.contains(i)));
        self.edit(Field::SafariTabs, |s| s.safari_tabs.retain(|i, _| !items.contains(i)));
        self.edit(Field::SafariAudio, |s| s.safari_audio.retain(|i, _| !items.contains(i)));
        let lost: Vec<i64> =
            self.read(|s| s.shown.iter().filter(|(_, i)| items.contains(i)).map(|(w, _)| *w).collect());
        self.edit(Field::Shown, |s| s.shown.retain(|_, i| !items.contains(i)));
        // (The pane in front of a split gone, the others stay, and the engine gave one of them the keys: that one's in front.
        // With none, no row was lit, and the page drew no split round the panes still there.)
        let now = self.ports.engine_shown();
        for w in lost {
            let Some(mut l) = self.layout_of(w).filter(|l| l.split.is_some()) else { continue };
            let next = l.items().find(|i| now.is_some() && self.host_of(i) == now).map(str::to_string);
            l.focused = next.unwrap_or_else(|| l.main.clone());
            let item = l.focused.clone();
            self.set_layout_of(w, Some(l));
            self.edit(Field::Shown, |s| s.shown.insert(w, item));
        }
        let windows: Vec<(String, Role)> = self.read(|s| {
            s.safari_windows.keys().filter(|(p, r)| HostTarget::Safari(p.clone(), *r).id() == host).cloned().collect()
        });
        for (p, role) in windows {
            let window = self.edit(Field::SafariWindows, |s| s.safari_windows.remove(&(p.clone(), role)));
            if role == Role::Main {
                self.loading_forget(None, false, false, Some(&p));
            }
            if let Some(window) = window {
                self.copy_window_gone(&p, window);
            }
        }
        // (A page's own window: its id may be another's in the browser's next run.)
        let own: Vec<(String, i64)> =
            self.read(|s| items.iter().filter_map(|i| s.item_windows.get(i).cloned()).collect());
        for (p, window) in own {
            self.edit(Field::SafariWindows, |s| {
                s.item_windows.retain(|i, _| !items.contains(i));
                s.item_used.retain(|i| !items.contains(i));
            });
            self.copy_window_gone(&p, window);
        }
        self.made_pages_gone(|i| items.iter().any(|g| g == i));
        self.card_host_gone(host);
        self.live_ended();
        self.refresh_loading();
    }

    /// Which Margin window an engine notice goes to (None: none, dropped): what it shows and whether it's in front
    /// (`hosted`, `hostedTile`, `hostedWindows`, `minimum`, `front`, `drawn`, `coverDrawn`) to the window hosting; a window not shown yet to
    /// cover (`cover`) to the window hosting or being prepared; another app's window let in front (`others`) to that
    /// window, else the one in front.
    pub(crate) fn notice_window(&self, kind: &str) -> Option<i64> {
        let hosting = self.hosting();
        let preparing = self.read(|s| s.preparing_window);
        match kind {
            // (`drawn`: whose page a switch's freeze waits for, HostEngine `layoutDrawn`: the window told the holes;
            // `coverDrawn`: whose cover a first open waits to be on the screen, HostEngine `coverDrawn`.)
            "hosted" | "hostedTile" | "hostedWindows" | "minimum" | "front" | "drawn" | "coverDrawn" => hosting,
            // (Margin's keys while hosting, and the rows its numbered keys count: app_keys.rs `key_window`.)
            "keys" => self.key_window(),
            "cover" => hosting.or(preparing),
            "others" => hosting.or(preparing).or_else(|| self.ports.window(None)),
            _ => None,
        }
    }

    /// The engine's notice of `kind`: the Margin window it goes to, and (its `minimum`) whether that window's split
    /// panes' minimums are told again after it.
    pub(crate) fn notice(&self, kind: &str) -> Value {
        let window = self.notice_window(kind);
        let panes = kind == "minimum"
            && window.is_some_and(|w| self.read(|s| s.layouts.get(&w).is_some_and(|l| l.split.is_some())));
        json!({ "window": window, "refreshPanes": panes })
    }

    /// Margin's window `w` about to lose its page area while it hosts (the Mac: leaving full screen): the one shown
    /// parked at once, before the queue.
    pub(crate) fn page_area_leaving(&self, w: i64) {
        if self.hosting() != Some(w) || !self.ports.engine_shows() {
            return;
        }
        self.note(format!("Margin's window {w} leaving full screen while hosting: the one shown parked"));
        self.park_shown("Margin's window left full screen");
    }

    /// Margin's window `w` lost its page area while it hosts (the Mac: it left full screen; it goes back by itself): the
    /// one shown parked (if leaving didn't already), nothing shown or hosted in it, and the item it showed (or was
    /// asked for) hosted again once its page area is back (`page_area_back`).
    pub(crate) fn page_area_gone(&self, w: i64) {
        if self.hosting() != Some(w) {
            return;
        }
        self.note(format!(
            "Margin's window {w} left full screen while hosting: nothing shown in it until it's back in full screen"
        ));
        if self.ports.engine_shows() {
            self.park_shown("Margin's window left full screen");
        }
        if let Some(item) = self.read(|s| s.requested.get(&w).or_else(|| s.shown.get(&w)).cloned()) {
            self.edit(Field::Resume, |s| s.resume.insert(w, item));
        }
        self.set_hosting(None);
        self.ports.set_hosted(w, None);
        self.ports.clear_cover(w);
        self.ports.set_loading(w, None, None);
        self.showing(w, None, None, Pace::Usual);
        self.ports.window_set_hosting(w, false);
        self.edit(Field::Shown, |s| s.shown.remove(&w));
        self.refresh_loading();
        self.ports.changed();
    }

    /// Margin's window `w` has its page area again (the Mac: back in full screen): the item it showed hosted again, in
    /// the queue, unless another was picked meanwhile.
    pub(crate) fn page_area_back(&self, w: i64) {
        let Some(item) = self.edit(Field::Resume, |s| s.resume.remove(&w)) else { return };
        self.note(format!("Margin's window {w} back in full screen: {item} hosted again"));
        self.set_requested(w, Some(&item));
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            if c.overtaken(&item, Some(w)) {
                return;
            }
            let target = c.target_of(&item);
            c.show(&item, None, target, Some(w)).await;
            c.settle_hosting();
        });
    }

    /// The item shown in the hosting window shown again (an engine's `dissolved` about `host`, a host of an open item),
    /// as Margin's window back in full screen shows it (`page_area_back`). Nothing when that window shows nothing or
    /// another item has been picked since.
    pub(crate) fn shown_again(&self, host: &str) {
        let Some(w) = self.hosting() else { return };
        let Some(item) = self.shown_in(w) else { return };
        if !self.read(|s| s.open.values().any(|o| o.host == host)) {
            return;
        }
        self.note(format!("Margin's window {w}: {host} taken apart from its Space by macOS: {item} shown again"));
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            if c.overtaken(&item, Some(w)) {
                return;
            }
            let target = c.target_of(&item);
            c.show(&item, None, target, Some(w)).await;
            c.settle_hosting();
        });
    }

    /// The engine's one shown parked, not waited for.
    fn park_shown(&self, why: &str) {
        let Some(c) = self.rc() else { return };
        let why = why.to_string();
        self.exec.spawn(async move {
            c.engine(EngineOp::ParkShown, json!({ "why": why })).await;
        });
    }

    /// The keys an app reads as it starts still held as the engine is to start it (host/keys.rs; `keys` its symbols,
    /// None: let go, or given up): the Margin window whose loader says so (the one the open or layout under way is for,
    /// else the one hosting, else the one told last, else the one in front), the window told before to clear (another
    /// now, or let go), and the app's name as Margin's list has it.
    pub(crate) fn keys_held(&self, host: Option<&str>, bundle: &str, keys: Option<Vec<String>>) -> Value {
        let told = self.keys_told.get();
        let opening = host.and_then(|h| self.opening_in.borrow().get(h).copied());
        let window = opening.or_else(|| self.hosting()).or(told).or_else(|| self.ports.window(None));
        let clear = told.filter(|was| Some(*was) != window || keys.is_none());
        self.keys_told.set(if keys.is_some() { window } else { None });
        let app = self.ports.app_name(bundle);
        json!({ "window": keys.as_ref().and(window), "clear": clear, "keys": keys, "app": app })
    }

    /// An open or layout of `hosts` under way for Margin's window `w` (None: over): what `keys_held` names.
    pub(crate) fn opening(&self, hosts: &[String], w: Option<i64>) {
        let mut o = self.opening_in.borrow_mut();
        for h in hosts {
            match w {
                Some(w) => {
                    o.insert(h.clone(), w);
                }
                None => {
                    o.remove(h);
                }
            }
        }
    }

    /// A profile's split-pane window given back, in the session's queue (in use again since: kept): its host closed, the
    /// window closed by its copy, its items left with no page.
    pub(crate) fn close_pane_window(&self, profile: &str, role: Role) {
        self.give_back_pane_window(profile, role, false);
    }

    /// The same; `with_main`: its profile's main window went (said as it's closed, or kept).
    fn give_back_pane_window(&self, profile: &str, role: Role, with_main: bool) {
        let Some(c) = self.rc() else { return };
        let profile = profile.to_string();
        self.exec.enqueue(async move {
            let id = HostTarget::Safari(profile.clone(), role).id();
            let in_use =
                c.read(|s| {
                    let its = |i: &str| s.open.get(i).is_some_and(|o| o.host == id);
                    s.shown.values().any(|i| its(i)) || s.layouts.values().any(|l| l.items().any(its))
                });
            let role_name = role_name(role);
            if in_use {
                if with_main {
                    c.note(format!(
                        "Safari window of {profile}'s {role_name}: kept, its profile's main window gone (its split shown again)"
                    ));
                }
                return;
            }
            if with_main {
                c.note(format!("Safari window of {profile}'s {role_name}: closed with its profile's main window"));
            }
            if c.ports.is_hosted(&id) {
                c.engine(EngineOp::Close, json!({ "host": id })).await;
            }
            if let Some(n) = c.read(|s| s.safari_windows.get(&(profile.clone(), role)).copied()) {
                c.edit(Field::SafariWindows, |s| s.safari_windows.remove(&(profile.clone(), role)));
                c.close_window(Some(&profile), n).await;
            }
            let items: Vec<String> =
                c.read(|s| s.open.iter().filter(|(_, o)| o.host == id).map(|(i, _)| i.clone()).collect());
            c.edit(Field::Open, |s| s.open.retain(|i, _| !items.contains(i)));
            c.edit(Field::SafariTabs, |s| s.safari_tabs.retain(|i, _| !items.contains(i)));
        });
    }

    /// The pane windows a split of the library needs: a split with k Safari pages of one profile shows them in that
    /// profile's main window and its `#pane1`…`#pane(k-1)` (at most three: layouts.rs `apply_layout_in`, whichever of
    /// them is shown first), so each of those is needed while the split is there. Each page counts for every profile it
    /// could be laid out in, so a window is never thought unneeded that a split could still use: its own profile (as a
    /// layout reads it, `resolve`), and the default one too when Margin can't open it (`profile_fallback`); a page with
    /// no profile of its own (the linked copies decide, which a copy's relink changes) for the default profile and each
    /// profile Margin has a Safari window of as well.
    pub(crate) fn panes_needed(&self) -> BTreeSet<(String, Role)> {
        let mut counts: BTreeMap<String, u8> = BTreeMap::new();
        let windowed: BTreeSet<String> = self.read(|s| s.safari_windows.keys().map(|(p, _)| p.clone()).collect());
        let mut ids: Vec<String> = self.library.collection("splits").keys().cloned().collect();
        ids.sort();
        for id in ids {
            let Some(split) = self.split(&id) else { continue };
            let mut here: BTreeMap<String, u8> = BTreeMap::new();
            for item in &split.panes {
                let Some(Target::Web { browser, profile }) = self.target_of(item) else { continue };
                if !browsers::tabbed(&browser) {
                    continue;
                }
                let p = self.resolve(profile.as_deref());
                let mut could: BTreeSet<String> = BTreeSet::from([p.clone()]);
                if p != DEFAULT_PROFILE && self.ports.unopenable(&p) {
                    could.insert(DEFAULT_PROFILE.to_string());
                }
                if profile.is_none() {
                    could.insert(DEFAULT_PROFILE.to_string());
                    could.extend(windowed.iter().cloned());
                }
                for p in could {
                    *here.entry(p).or_default() += 1;
                }
            }
            for (p, k) in here {
                let most = counts.entry(p).or_default();
                *most = (*most).max(k);
            }
        }
        counts.into_iter().flat_map(|(p, k)| (1..k.min(4)).map(move |n| (p.clone(), Role::Pane(n)))).collect()
    }

    /// A change that can leave a pane window needed by nothing (a split closed or broken up, a page of one closed or
    /// moved, a window's layout changed): its check (`sweep_pane_windows`) soon, once however many come before it. With
    /// no pane window there's nothing to check: nothing queued (a library edit leaves the session idle, as before).
    pub(crate) fn pane_check_soon(&self) {
        if !self.read(|s| s.safari_windows.keys().any(|(_, r)| matches!(r, Role::Pane(_)))) {
            return;
        }
        if self.pane_check_due.replace(true) {
            return;
        }
        let Some(c) = self.rc() else { return self.pane_check_due.set(false) };
        self.exec.spawn(async move {
            c.pane_check_due.set(false);
            c.sweep_pane_windows();
        });
    }

    /// Safari's pane windows (`#pane1`…`#pane3`), at the shell's poll and after a change that can leave one needed by
    /// nothing (`pane_check_soon`). One in no Margin window's layout:
    /// - that no split of the library needs (`panes_needed`: its split closed or broken up, or its pages closed): given
    ///   back at once (`close_pane_window`: its copy closes it, its tabs with it);
    /// - that a split still needs: timed from the first check that finds it so, and given back once unused for
    ///   `pane_idle` (15 minutes), so going back to that split soon finds it as it was;
    /// - of a Margin window's own on another Desktop (desks.rs), with no page in it: after `OWN_EMPTY`.
    ///
    /// An item of one given back, shown again, opens its page in the window it's shown in. One in a layout again starts
    /// over; one gone is forgotten. Margin's own windows are never counted.
    pub(crate) fn sweep_pane_windows(&self) {
        let now = self.ports.now();
        let (idle, ahead) = {
            let o = self.options.borrow();
            (o.pane_idle, o.ready_ahead)
        };
        let needed = self.panes_needed();
        let (panes, used) = self.read(|s| {
            let used: std::collections::BTreeSet<String> = s
                .layouts
                .values()
                .flat_map(|l| l.items())
                .chain(s.shown.values().map(String::as_str))
                .filter_map(|i| s.open.get(i).map(|o| o.host.clone()))
                .collect();
            let panes: Vec<(String, Role)> =
                s.safari_windows.keys().filter(|(_, r)| matches!(r, Role::Pane(_))).cloned().collect();
            (panes, used)
        });
        let (mut closing, mut unneeded) = (Vec::new(), Vec::new());
        {
            let mut since = self.pane_idle_since.borrow_mut();
            for k in &panes {
                let id = HostTarget::Safari(k.0.clone(), k.1).id();
                // (The one kept ready for the next page put beside another: with nothing open in it, always; with a page a
                // split broken up left in it, as long as one a split needs, that page as it was meanwhile.)
                let spare = ahead && k.1 == Role::Pane(1);
                let ready = spare && !self.read(|s| s.open.values().any(|o| o.host == id));
                // (A Margin window's own, desks.rs: as long as a page is open in it. Shown in the main one, each goes there.)
                let own = super::desks::of_another_desk(k.1);
                let holds = own && self.read(|s| s.open.values().any(|o| o.host == id));
                if ready || used.contains(&id) || holds && !super::desks::beside_only(k.1) {
                    since.remove(k);
                    continue;
                }
                if !needed.contains(k) && !spare && !own {
                    since.remove(k);
                    unneeded.push(k.clone());
                    continue;
                }
                let Some(&t) = since.get(k) else {
                    since.insert(k.clone(), now);
                    continue;
                };
                // (With nothing in it: its page can still be on the way to it.)
                if now - t < if own && !holds { idle.min(OWN_EMPTY) } else { idle } {
                    continue;
                }
                since.remove(k);
                closing.push(k.clone());
            }
            since.retain(|k, _| panes.contains(k));
        }
        for (profile, role) in unneeded {
            self.note(format!("Safari window of {profile}'s {}: no split needs it any more: closed", role_name(role)));
            self.close_pane_window(&profile, role);
        }
        for (profile, role) in closing {
            let own = super::desks::of_another_desk(role);
            let how = if own {
                "no page in it any more".into()
            } else {
                format!("unused for {} minutes", (idle / 60.0) as i64)
            };
            self.note(format!("Safari window of {profile}'s {} {how}: closed", role_name(role)));
            self.close_pane_window(&profile, role);
        }
    }
}
