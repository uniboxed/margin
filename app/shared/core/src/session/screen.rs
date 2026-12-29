//! The screen held still from the person's pick until Margin's page has drawn what it picked (`fix/split-smooth`,
//! 2026-12-01). A pick draws its row in front at once (`library_request`), and the page lays out what it picked (a
//! split's panes, one item's page area) from that moment; the windows only move when its show reaches the engine,
//! after the queue, the copy's tab and the page's own layout. Between the two, the new layout was drawn over the old
//! windows and holes (Tirth's recording, 2026-12-01: the sidebar on split C, the page area still split B). So:
//!
//! - **Held** (`PickHold::Hold`): a pick that changes the page area's layout (into, out of, or between splits), every
//!   window it needs there already, takes a hold of the screen before its row is drawn in front (the engine's
//!   freeze, HostEngine `holdPick`); its show runs under it and lets it go once it's over and the page has drawn the
//!   new holes (`releaseScreen`, HostEngine `releasePick`: its drawn word, page/drawn.rs). A pick while one is held
//!   chains onto it, only while the first was taken less than `HOLD_CHAIN_MAX` ago (the freezer lets go by itself at
//!   1.7 s).
//! - **Covered** (`PickHold::Cover`): one that changes it but needs a window opened or launched (or would chain past
//!   the cap) never holds the screen: its loader at once over the page area (no grace), so the old windows are never
//!   seen in the new layout; gone once a show in that window ends that's still the pick.
//! - **Its panes covered** (`PickHold::Panes`, fix/split-first-open-panes, 2026-12-01): a pick of a split (two panes or
//!   more it can host) with a window to open or launch, hosting or not (the launcher, Margin's own page: a first open
//!   after launch), never the page area's one loader over it (Tirth: "it shows one loader with no split view and then
//!   loads the split view"): the split drawn at once, each pane its own loader (its name and icon, the theme's look),
//!   each pane's window let through once it's in place (core page/cover.rs: the windows of the layout before never, the
//!   loader gone only after its hole is open). A Safari pane whose window is made now keeps its loader until the show's
//!   end (its tab is shown after its layout). Where something is hosted, the screen is held a moment
//!   first (`hold_screen`) and let go once the page has drawn the covered split (`releaseScreen`'s drawn wait), so the
//!   first frame after the pick is the new split with its loaders or the frozen frame before: the hold never waits for
//!   a window (the engine lets go of every pick's hold before it opens one). Over when the pick's show is (`after_pick`).
//!   The page area's one loader is kept for a split only when it can't be laid out as one (fewer than two panes it can
//!   host: shown alone), or a chain of picks of a split whose windows are all open passes the cap (nothing to open: no
//!   pane would say anything).
//! - **Nothing** (`PickHold::None`): the same layout (a pane of the split shown, the item shown), one item for another
//!   (its own switch, as before), or nothing hosted there.
//! - **A Safari tab under the hold** (`TAB_UNDER_HOLD`): its copy's `hostShow` is asked before the windows move, so
//!   the wanted tab is what's revealed in the new layout. A copy that doesn't answer within it (Safari's background
//!   stalls: 27 s on 2026-12-01) never holds the screen: the page area's loader ("Opening …") at once, the hold let go,
//!   the tab still waited for; never the tab before, never the layout before.
//! - **The same split, another layout** (`PickFacts::relaid`, fix/close-next-hold, 2026-12-01): a split's arrangement
//!   edited (its panes swapped, its axis turned, a preset: a `showSplit` with no item), a pane added or taken out (the
//!   split's panes not the ones laid out), or one item picked while a split is laid out (taken out of it) changes the
//!   page area's layout though it's the same split or the item shown: held or covered as any other change.
//! - **A row's close** (`close_hold`, fix/close-next-hold): the item shown after it in the window that showed it (the
//!   library's `next`), and a split shown again without it where it was a pane not focused, take the same decision as a
//!   pick, before its row goes: a close that takes a window out of the page area (an app's host it closes, its `Hide`;
//!   a pane of the split laid out) is a change of the page area by itself, so held when every window the next item
//!   needs is hosted (the hide and the next show come out as one change), covered by the page area's loader at once
//!   otherwise; nothing when the next is no hosted item (Margin's own page, none: the hole closed at the hide is what's
//!   seen, then the page's own). A Safari page closed alone keeps its window: one item for another, as a pick's. Tirth's screen, 2026-12-01
//!   01:49:35: Calculator closed, the next a split of hosted windows, its boxes drawn see-through over Calculator for
//!   100 ms, then the loader, then the split.

use super::engine_op::EngineOp;
use std::collections::{BTreeMap, BTreeSet};
use std::future::Future;
use std::pin::Pin;
use std::task::Poll;

use serde_json::json;

use super::hosting::HostTarget;
use super::loading::web_icon;
use super::target::Target;
use super::{Core, SAFARI_BUNDLE};
use crate::browsers;
use crate::hosted_browser::Role;
use crate::page::Pace;
use crate::page::cover::CoverPane;

/// How long after a pick's hold was taken another pick may still chain onto it (the freezer's own watchdog lets go at
/// 1.7 s: a chain stops well before, so the last show's own switch and drawing fit).
pub const HOLD_CHAIN_MAX: f64 = 0.8;
/// How long a Safari tab's show is waited for under a pick's hold before the page area's loader covers it.
pub const TAB_UNDER_HOLD: f64 = 0.12;

/// What a pick does to the screen before its row is drawn in front.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PickHold {
    None,
    Hold,
    Cover,
    /// A split's panes each covered by its own loader (module docs).
    Panes,
    /// A split whose windows are all open picked where nothing is hosted, past the chain's cap: each pane quiet in its
    /// page's colour until every one is in (module docs).
    Quiet,
}

/// What `pick_hold` decides with, read at the pick.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PickFacts {
    /// The Margin window it's picked in hosts, and the engine shows something there.
    pub hosting: bool,
    /// It's what the window shows or was asked for already.
    pub same: bool,
    /// The window shows a layout of several (a split) now, and the pick shows one (its split).
    pub several_before: bool,
    pub several_after: bool,
    /// Both are the same split (a pane of the split shown focused).
    pub same_split: bool,
    /// Every window the pick needs is hosted already (none to open or launch); false also when one isn't known.
    pub all_hosted: bool,
    /// How long ago the screen's oldest pick hold still held was taken; None: none held.
    pub held_for: Option<f64>,
    /// The page area's layout changes though it's the same split or the item shown (module docs: an edit of the split,
    /// its panes not the ones laid out, one item while a split is laid out, a row's close).
    pub relaid: bool,
    /// The pick's split is laid out as a split (two panes or more it can host; fewer: its item shown alone).
    pub split_shows: bool,
}

/// The pick's hold (module docs).
pub fn pick_hold(f: &PickFacts) -> PickHold {
    if !f.relaid && (f.same || f.same_split || !(f.several_before || f.several_after)) {
        return PickHold::None;
    }
    // (A split with a window to open: its panes' own loaders, hosting or not: never the page area's one loader.)
    if f.several_after && f.split_shows && !f.all_hosted {
        return PickHold::Panes;
    }
    if !f.hosting {
        // (Its windows all open, Margin's own page in front: held as a split's switch is, the page before kept until the
        // whole split is in, never the page area's loader a moment later nor its panes coming in one by one; past the
        // cap, quiet.)
        if f.several_after && f.split_shows && f.all_hosted {
            return if f.held_for.is_none_or(|t| t < HOLD_CHAIN_MAX) { PickHold::Hold } else { PickHold::Quiet };
        }
        return PickHold::None;
    }
    if f.all_hosted && f.held_for.is_none_or(|t| t < HOLD_CHAIN_MAX) { PickHold::Hold } else { PickHold::Cover }
}

/// What a row's close does to the screen, before its row goes, in a Margin window it changes (module docs): `next_hosted`,
/// the item shown there after it is hosted in the page area (an app, a Safari page; not Margin's own page, another
/// browser's, none); `f`, `pick_hold`'s facts for that item (its split, every window hosted and none the close's own),
/// `relaid` when the close takes a window out of the page area (an app's host it closes, a pane of the split laid out).
/// A Safari page closed alone keeps its window there: one item for another as a pick's.
pub fn close_hold(next_hosted: bool, f: &PickFacts) -> PickHold {
    if !next_hosted {
        return PickHold::None;
    }
    pick_hold(f)
}

/// The pick holds still held (each with its window, its item and the engine's token for it), when the oldest was
/// taken, and the Margin windows whose page area a pick or a slow tab covered with its loader.
#[derive(Default)]
pub(crate) struct Holds {
    held: Vec<(i64, String, i64)>,
    since: Option<f64>,
    covered: BTreeSet<i64>,
    /// The Margin windows whose split's panes are covered by their own loaders (`PickHold::Panes`).
    panes: BTreeSet<i64>,
    /// The Margin windows told they host from the pick on, before anything is (`screen_at_pick`).
    told: BTreeSet<i64>,
}

impl Core {
    /// What `pick_hold` reads for a pick of `item` in Margin window `w`, before its row is drawn in front. `edit`: a
    /// split shown again for an edit of its arrangement (a `showSplit` with no item: its panes swapped, its axis, a
    /// preset).
    pub(crate) fn pick_facts(&self, w: i64, item: &str, edit: bool) -> PickFacts {
        let split = self.split_of_item(item);
        let layout = self.layout_of(w);
        let asked = self.requested_in(w);
        let all_hosted =
            self.pick_hosts(w, item, split.as_ref()).is_some_and(|hosts| hosts.iter().all(|h| self.ports.is_hosted(h)));
        let since = self.holds.borrow().since;
        let relaid = match (&layout, &split) {
            (Some(l), Some(s)) if l.split.as_deref() == Some(s.id.as_str()) => edit || !self.same_panes(w, l, s),
            (Some(l), None) => l.split.is_some(),
            _ => false,
        };
        PickFacts {
            relaid,
            hosting: self.hosting() == Some(w) && self.ports.engine_shows(),
            same: self.shown_in(w).as_deref() == Some(item) || asked.as_deref() == Some(item),
            several_before: layout.is_some() || asked.is_some_and(|a| self.split_of_item(&a).is_some()),
            several_after: split.is_some(),
            same_split: split
                .as_ref()
                .is_some_and(|s| layout.as_ref().and_then(|l| l.split.as_deref()) == Some(s.id.as_str())),
            all_hosted,
            held_for: since.map(|t| self.ports.now() - t),
            split_shows: split.is_some() && self.cover_list(w, item).is_some(),
        }
    }

    /// A Chrome or Edge item's own window's host (`<browser>:<profile>@<item>`), where its browser is hosted with a window
    /// per item (`Options::item_windows`): how it's laid out beside others. Its profile not known until its browser is
    /// linked (`Options::any_browser_profile`): one with none, which nothing is hosted by: a window to open, its loader
    /// at once. None: not one, or not hosted so.
    pub(crate) fn own_window_host(&self, item: &str) -> Option<String> {
        let Some(Target::Web { browser, profile }) = self.target_of(item) else { return None };
        let own = !browsers::tabbed(&browser)
            && self.hosts_browser(&browser)
            && self.options.borrow().item_windows.contains(&browser);
        let any = self.options.borrow().any_browser_profile;
        let p = self.browser_profile_now(item, &browser, profile).or(any.then(String::new)).filter(|_| own)?;
        Some(HostTarget::BrowserItem(browser, p, item.to_string()).id())
    }

    /// A split's panes in the order `show_split` lays them out in `w`: its main first (`split_main`), the rest in the
    /// split's order: the order a profile's Safari windows are given in (its main window to the first, `#pane1`… to the
    /// rest).
    fn laid_order(&self, w: i64, split: &super::Split) -> Vec<String> {
        let (mut panes, mut apps, mut webs) = (Vec::new(), BTreeSet::new(), Vec::new());
        for id in &split.panes {
            match self.target_of(id) {
                Some(Target::App { bundle, .. }) => {
                    if apps.insert(bundle) {
                        panes.push(id.clone());
                    }
                }
                Some(Target::Web { browser, .. })
                    if browsers::tabbed(&browser)
                        || (self.hosts_browser(&browser) && self.options.borrow().item_windows.contains(&browser)) =>
                {
                    panes.push(id.clone());
                    webs.push(id.clone());
                }
                _ => {}
            }
        }
        let Some(main) = self.split_main(w, &split.id, &panes, &webs) else { return split.panes.clone() };
        let mut order = self.split_laid_order(w, &split.id, &panes, &main);
        // (The split's other panes, not laid out (an app's second item, a browser not hosted so), after them as before.)
        order.extend(split.panes.iter().filter(|p| !order.contains(p)).cloned().collect::<Vec<_>>());
        order
    }

    /// A split's panes as its cover lists them (`PickHold::Panes`) in `w`: the ones it can host, as `show_split` takes
    /// them (an app once, a Safari page), each with its loader's words and icon, a Safari pane whose window isn't there
    /// yet held until the show's end, the page seen there now kept in its window marked (`stays`: its window's hole
    /// stays open in its pane, page/cover.rs); None: `item` isn't a split's pane, or fewer than two (shown alone), or
    /// Margin's windows here don't draw a split's panes (`draws_panes`: the page area's one loader then). Its Safari
    /// windows named in the order `show_split` gives them (`laid_order`), listed in the split's order.
    pub(crate) fn cover_list(&self, w: i64, item: &str) -> Option<Vec<CoverPane>> {
        if !self.ports.draws_panes() {
            return None;
        }
        let split = self.split_of_item(item)?;
        let order = self.laid_order(w, &split);
        let shown = self.shown_in(w);
        // (This split laid out there now: the panes it grows from, each kept in the window it's in: `laid_order` keeps
        // each its profile's window.)
        let laid = self.layout_of(w).filter(|l| l.split.as_deref() == Some(split.id.as_str()));
        let (mut apps, mut mains, mut panes) = (BTreeSet::new(), BTreeSet::new(), BTreeMap::<String, u8>::new());
        let mut out = Vec::new();
        for i in &order {
            let (host, hold) = match self.target_of(i) {
                Some(Target::App { bundle, .. }) => {
                    if !apps.insert(bundle.clone()) {
                        continue;
                    }
                    (HostTarget::App(bundle).id(), false)
                }
                Some(Target::Web { browser, profile }) if browsers::tabbed(&browser) => {
                    let p = self.resolve(profile.as_deref());
                    let role = if mains.insert(p.clone()) {
                        Role::Main
                    } else {
                        let n = panes.entry(p.clone()).or_insert(0);
                        *n = n.saturating_add(1);
                        Role::Pane(*n)
                    };
                    let id = HostTarget::Safari(p, role).id();
                    let hold = !self.ports.is_hosted(&id);
                    (id, hold)
                }
                // (Chrome's or Edge's: its item's own window, held until it's there.)
                Some(Target::Web { .. }) => match self.own_window_host(i) {
                    Some(id) => {
                        let hold = !self.ports.is_hosted(&id);
                        (id, hold)
                    }
                    None => continue,
                },
                _ => continue,
            };
            let (label, app) = self.pick_label(i);
            // (Kept in its window, seen in its pane while the rest come: a pane the split laid out there has already, or
            // the page seen there now, its window kept as its pane's: the main window of its profile, an app's, its own.)
            let had = laid
                .as_ref()
                .is_some_and(|l| l.main == *i || l.extras.iter().any(|e| e.item == *i && e.role != "card"));
            let seen = shown.as_deref() == Some(i.as_str())
                && match self.target_of(i) {
                    Some(Target::Web { browser, .. }) if browsers::tabbed(&browser) => order.first() == Some(i),
                    _ => true,
                };
            let stays = !hold && (had || seen);
            out.push(CoverPane { item: i.clone(), label, app, hold, stays, host: stays.then_some(host), window: None });
        }
        out.sort_by_key(|c| split.panes.iter().position(|p| *p == c.item));
        (out.len() >= 2).then_some(out)
    }

    /// The split laid out in `w` (`l`) has the panes `s` has: those that can be hosted (an app, a Safari page), its
    /// panes kept unopened counted as laid out where their boxes say so, a preview card over it not one of them.
    fn same_panes(&self, w: i64, l: &super::Layout, s: &super::Split) -> bool {
        let unopened = if self.ports.draws_unopened() { self.unopened_in(w, &s.id) } else { Vec::new() };
        let laid: BTreeSet<&str> = std::iter::once(l.main.as_str())
            .chain(l.extras.iter().filter(|e| e.role != "card").map(|e| e.item.as_str()))
            .chain(unopened.iter().map(String::as_str))
            .collect();
        let hostable = |p: &str| match self.target_of(p) {
            Some(Target::App { .. }) => true,
            Some(Target::Web { browser, .. }) => browsers::tabbed(&browser) || self.own_window_host(p).is_some(),
            _ => false,
        };
        let wanted: BTreeSet<&str> = s.panes.iter().map(String::as_str).filter(|p| hostable(p)).collect();
        laid == wanted
    }

    /// The hosts a pick lays out in `w` (its split's panes', in `show_split`'s order: `laid_order`, or its own), as the
    /// layout names them; None: one that isn't hosted beside others (not known, Margin's own page, another browser's).
    fn pick_hosts(&self, w: i64, item: &str, split: Option<&super::Split>) -> Option<Vec<String>> {
        let items = split.map_or_else(|| vec![item.to_string()], |s| self.laid_order(w, s));
        let (mut out, mut mains, mut panes) = (Vec::new(), BTreeSet::new(), BTreeMap::<String, u8>::new());
        for i in &items {
            match self.target_of(i)? {
                Target::App { bundle, .. } => out.push(HostTarget::App(bundle).id()),
                Target::Web { browser, profile } if browsers::tabbed(&browser) => {
                    let p = self.resolve(profile.as_deref());
                    let role = if mains.insert(p.clone()) {
                        Role::Main
                    } else {
                        let n = panes.entry(p.clone()).or_insert(0);
                        *n = n.saturating_add(1);
                        Role::Pane(*n)
                    };
                    out.push(HostTarget::Safari(p, role).id());
                }
                Target::Web { .. } => out.push(self.own_window_host(i)?),
                Target::Private { .. } => out.push(self.private(i)?.host().id()),
                _ => return None,
            }
        }
        Some(out)
    }

    /// The loader's words for a pick (its name, its app's icon).
    fn pick_label(&self, item: &str) -> (String, Option<String>) {
        match self.target_of(item) {
            Some(Target::App { bundle, name }) => (
                self.ports.app_name(&bundle).or((!name.is_empty()).then_some(name)).unwrap_or(bundle.clone()),
                Some(bundle),
            ),
            Some(Target::Web { browser, .. }) => (
                self.title_of(item).unwrap_or_else(|| browsers::name(&browser).into()),
                Some(web_icon(&browser).into()),
            ),
            Some(Target::Private { browser }) => (
                self.title_of(item).unwrap_or_else(|| browsers::name(&browser).into()),
                browsers::mac_bundle(&browser).map(str::to_string),
            ),
            _ => (self.title_of(item).unwrap_or_else(|| "Safari".into()), Some(SAFARI_BUNDLE.into())),
        }
    }

    /// At a pick (`library_request`), before its row is drawn in front: the screen held, or the page area covered, or
    /// nothing (`pick_hold`). True: a hold was taken, let go by `after_pick`.
    pub(crate) fn screen_at_pick(&self, w: i64, item: &str, edit: bool) -> bool {
        let facts = self.pick_facts(w, item, edit);
        let mut hold = pick_hold(&facts);
        // (Nothing hosted there, an engine that never freezes the screen: Margin's own page goes with the pick, so the
        // page area is covered at once, in the page's colour when its window is there already, else by its loader: the
        // bare frame was seen for 40 to 100 ms before either, on the real Mac, 2026-12-23.)
        if hold == PickHold::None
            && self.options.borrow().ready_ahead
            && !facts.hosting
            && !facts.same
            && self.pick_hosts(w, item, self.split_of_item(item).as_ref()).is_some()
        {
            hold = if facts.all_hosted { PickHold::Quiet } else { PickHold::Cover };
        }
        let done = self.screen_as(w, item, hold);
        // (A page draws a loader only while it hosts: told so now, as a prepared item's show does; taken back by
        // `after_pick` if nothing came.)
        if !facts.hosting
            && self.options.borrow().ready_ahead
            && matches!(done, Some(PickHold::Quiet | PickHold::Cover | PickHold::Panes))
            && self.hosting() != Some(w)
        {
            self.holds.borrow_mut().told.insert(w);
            self.ports.window_set_hosting(w, true);
        }
        match done {
            Some(PickHold::Cover) => {
                self.note(format!("{item}: picked in Margin's window {w}: a window to open first: its loader at once"))
            }
            Some(PickHold::Panes) => self.note(format!(
                "{item}: picked in Margin's window {w}: its split drawn at once, each pane its own loader until its window is in"
            )),
            Some(PickHold::Quiet) => self.note(format!(
                "{item}: picked in Margin's window {w}: its windows all open: the page's own colour until every one is in"
            )),
            _ => {}
        }
        done == Some(PickHold::Hold)
    }

    /// A row's close of `closed` (the library's `closeTab` or `unloadTab`, `next` the item it names), before its row
    /// goes: in the window showing it, the next item's decision; in each window whose split has it as a pane not
    /// focused, its focus's (the split shown again without it); each `close_hold`. The windows and items held or
    /// covered, each let go by `after_pick` once the close's shows are over.
    pub(crate) fn screen_at_close(&self, closed: &str, next: Option<&str>) -> Vec<(i64, String)> {
        // (As the close's own handling picks them: of several windows showing it, the lowest.)
        let showing: Vec<i64> = self.read(|s| s.shown.iter().filter(|(_, i)| *i == closed).map(|(w, _)| *w).collect());
        let mut around = self.layouts_with(closed);
        around.retain(|w| self.shown_in(*w).as_deref() != Some(closed));
        around.sort_unstable();
        let mut shows: Vec<(i64, String)> = Vec::new();
        if let (Some(next), Some(&w)) = (next, showing.first()) {
            shows.push((w, next.to_string()));
        }
        shows.extend(around.into_iter().filter_map(|w| self.shown_in(w).map(|f| (w, f))));
        // (The app the close takes away, when no other item has it open: never a window the next one can count on.)
        let gone = match self.target_of(closed) {
            Some(Target::App { bundle, .. }) => {
                let id = HostTarget::App(bundle).id();
                let shared = self.read(|s| s.open.iter().any(|(i, o)| i != closed && o.host == id));
                (!shared).then_some(id)
            }
            _ => None,
        };
        shows.retain(|(w, item)| {
            let split = self.split_of_item(item);
            let hosts = self.pick_hosts(*w, item, split.as_ref());
            let laid_out = self.layout_of(*w).is_some();
            let facts = PickFacts {
                hosting: self.hosting() == Some(*w) && self.ports.engine_shows(),
                several_before: laid_out,
                several_after: split.is_some(),
                relaid: gone.is_some() || laid_out,
                all_hosted: hosts
                    .as_ref()
                    .is_some_and(|hs| hs.iter().all(|h| self.ports.is_hosted(h) && Some(h) != gone.as_ref())),
                held_for: self.holds.borrow().since.map(|t| self.ports.now() - t),
                split_shows: split.is_some() && self.cover_list(*w, item).is_some(),
                ..PickFacts::default()
            };
            let held = self.screen_as(*w, item, close_hold(hosts.is_some(), &facts));
            match held {
                Some(PickHold::Hold) => {
                    self.note(format!("{closed}: closed in Margin's window {w}: the screen held until {item}'s show"))
                }
                Some(PickHold::Cover) => self.note(format!(
                    "{closed}: closed in Margin's window {w}: {item} needs a window opened first: its loader at once"
                )),
                Some(PickHold::Panes) => self.note(format!(
                    "{closed}: closed in Margin's window {w}: {item}'s split drawn at once, each pane its own loader"
                )),
                _ => {}
            }
            held.is_some()
        });
        shows
    }

    /// The decision carried out for `item` in `w`, as it was (a hold the engine didn't take: None; a split's panes
    /// that can't be listed: covered whole). A decision other than its panes' ends a split's panes cover there first.
    fn screen_as(&self, w: i64, item: &str, decision: PickHold) -> Option<PickHold> {
        if matches!(decision, PickHold::Hold | PickHold::Cover | PickHold::Quiet) {
            self.uncover_panes(w);
        }
        match decision {
            PickHold::None => None,
            PickHold::Hold => {
                let Some(token) = self.ports.hold_screen(w) else {
                    // (No hold to take (an engine that never freezes the screen) and nothing hosted there: the page
                    // before is gone with the pick, so its split's panes in their pages' colours until they're in, never
                    // the bare frame between: 100 ms of it on the real Mac, 2026-12-23.)
                    let bare = !(self.hosting() == Some(w) && self.ports.engine_shows());
                    let quiet = bare && self.options.borrow().ready_ahead;
                    return if quiet { self.screen_as(w, item, PickHold::Quiet) } else { None };
                };
                let now = self.ports.now();
                let mut h = self.holds.borrow_mut();
                h.held.push((w, item.to_string(), token));
                h.since.get_or_insert(now);
                Some(PickHold::Hold)
            }
            PickHold::Cover => {
                let (label, app) = self.pick_label(item);
                self.cover(w, &label, app.as_deref(), &[]);
                Some(PickHold::Cover)
            }
            PickHold::Quiet => {
                // (Its loader quiet: the wait is only its windows coming in, each pane's box its page's colour (the
                // page's own, its last said); the loader's words only past `QUIET_FOR`. Kept until the pick's show is
                // over (`after_pick`): its panes' holes open together, never one window and then the rest.)
                let (label, app) = self.pick_label(item);
                let panes = self.split_of_item(item).map_or_else(|| vec![item.to_string()], |s| s.panes);
                self.cover(w, &label, app.as_deref(), &panes);
                Some(PickHold::Quiet)
            }
            PickHold::Panes => {
                let Some(list) = self.cover_list(w, item) else { return self.screen_as(w, item, PickHold::Cover) };
                // (Something hosted there: the screen held a moment, let go once its page drew the covered split.)
                let token = (self.hosting() == Some(w) && self.ports.engine_shows())
                    .then(|| self.ports.hold_screen(w))
                    .flatten();
                self.cover_panes(w, &list);
                if let (Some(t), Some(c)) = (token, self.rc()) {
                    self.exec.spawn(async move {
                        c.engine(EngineOp::ReleaseScreen, json!({ "token": t })).await;
                    });
                }
                Some(PickHold::Panes)
            }
        }
    }

    /// A split's panes covered in `w` by their own loaders (`PickHold::Panes`; Margin's launch showing the split it
    /// showed last: start.rs).
    pub(crate) fn cover_panes(&self, w: i64, list: &[CoverPane]) {
        self.holds.borrow_mut().panes.insert(w);
        self.ports.set_panes_cover(w, list);
    }

    /// A split's panes cover in `w` over (none: nothing).
    pub(crate) fn uncover_panes(&self, w: i64) {
        if self.holds.borrow_mut().panes.remove(&w) {
            self.ports.set_panes_cover(w, &[]);
        }
    }

    /// At Margin's launch, the item it showed last shown again (start.rs): a split's with a window to open, its panes
    /// covered instead of the page area's loader. True: covered so.
    pub(crate) fn resume_cover(&self, w: i64, item: &str) -> bool {
        let Some(list) = self.cover_list(w, item) else { return false };
        let split = self.split_of_item(item);
        let all = self.pick_hosts(w, item, split.as_ref()).is_some_and(|h| h.iter().all(|h| self.ports.is_hosted(h)));
        if all {
            return false;
        }
        self.cover_panes(w, &list);
        self.note(format!(
            "Margin's window {w}: the split it showed last ({item}) drawn at once, each pane its own loader"
        ));
        true
    }

    /// The page area's loader at once (no grace), kept until a show in that window that's still the pick ends. `quiet`:
    /// the items whose open tabs it waits for, its loader quiet (quiet_loader.rs); none: the loader as it is.
    fn cover(&self, w: i64, label: &str, app: Option<&str>, quiet: &[String]) {
        self.holds.borrow_mut().covered.insert(w);
        if quiet.is_empty() {
            self.showing(w, Some(label), app, Pace::Slow);
        } else {
            self.showing_quiet(w, Some(label), app, Pace::Slow, quiet);
        }
    }

    /// Whether a pick's hold of the screen is held for Margin window `w`.
    pub(crate) fn holding(&self, w: i64) -> bool {
        self.holds.borrow().held.iter().any(|(hw, _, _)| *hw == w)
    }

    /// A pick's show is over: its hold let go (once its page has drawn the new holes: the engine's), and its cover too
    /// when it's still the pick.
    pub(crate) async fn after_pick(&self, w: i64, item: &str) {
        // (A placing its layout queued (its page laid out again as it ended): under the hold, before it's let go.)
        if self.holds.borrow().held.iter().any(|(hw, hi, _)| *hw == w && hi == item) {
            self.place_queued(w).await;
        }
        let tokens = self.take_holds(|hw, hi| hw == w && hi == item);
        for t in tokens {
            self.engine(EngineOp::ReleaseScreen, json!({ "token": t })).await;
        }
        let covered = self.holds.borrow().covered.contains(&w);
        if covered && !self.superseded(w, item) {
            self.holds.borrow_mut().covered.remove(&w);
            self.showing(w, None, None, Pace::Usual);
        }
        if !self.superseded(w, item) {
            self.uncover_panes(w);
            if self.holds.borrow_mut().told.remove(&w)
                && self.hosting() != Some(w)
                && self.ports.window(Some(w)).is_some()
            {
                self.ports.window_set_hosting(w, false);
            }
        }
    }

    fn take_holds(&self, which: impl Fn(i64, &str) -> bool) -> Vec<i64> {
        let mut h = self.holds.borrow_mut();
        let (out, kept): (Vec<_>, Vec<_>) = h.held.drain(..).partition(|(w, i, _)| which(*w, i));
        h.held = kept;
        if h.held.is_empty() {
            h.since = None;
        }
        out.into_iter().map(|(_, _, t)| t).collect()
    }

    /// A Safari tab's show (`fut`: its copy's `hostShow`) while a pick holds the screen for Margin window `w`: waited
    /// for under the hold at most `TAB_UNDER_HOLD`; not answered by then, the page area's loader at once (its `label`;
    /// quiet, filled with the colours of `quiet`'s items' pages: quiet_loader.rs), every hold of that window let go, the
    /// tab still waited for. No hold: as it is.
    pub(crate) async fn tab_under_hold<T>(
        &self,
        w: i64,
        label: &str,
        quiet: &[String],
        fut: impl Future<Output = T>,
    ) -> T {
        if !self.holding(w) {
            return fut.await;
        }
        let mut fut = std::pin::pin!(fut);
        let mut timer = Some(self.sleep(TAB_UNDER_HOLD));
        let first = std::future::poll_fn(|cx| {
            if let Poll::Ready(v) = fut.as_mut().poll(cx) {
                return Poll::Ready(Some(v));
            }
            if let Some(t) = timer.as_mut()
                && Pin::new(t).poll(cx).is_ready()
            {
                return Poll::Ready(None);
            }
            Poll::Pending
        })
        .await;
        drop(timer);
        if let Some(v) = first {
            return v;
        }
        let secs = TAB_UNDER_HOLD * 1000.0;
        self.note(format!(
            "{label}: its tab not shown within {secs:.0} ms under the pick's hold: the page area covered{}, the screen let go",
            if quiet.is_empty() { " by its loader" } else { " by its pages' colours (quiet)" }
        ));
        // (Its loader quiet: the wait is only its copy bringing an open tab in front, quiet_loader.rs.)
        let app = quiet.first().map_or(SAFARI_BUNDLE, |item| self.web_icon_of(item));
        self.cover(w, label, Some(app), quiet);
        for t in self.take_holds(|hw, _| hw == w) {
            self.engine(EngineOp::ReleaseScreen, json!({ "token": t })).await;
        }
        fut.await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts() -> PickFacts {
        PickFacts { hosting: true, several_before: true, all_hosted: true, ..PickFacts::default() }
    }

    #[test]
    fn a_pick_that_changes_the_layout_with_every_window_there_holds_the_screen() {
        assert_eq!(pick_hold(&facts()), PickHold::Hold, "split → single");
        assert_eq!(
            pick_hold(&PickFacts { several_before: false, several_after: true, ..facts() }),
            PickHold::Hold,
            "single → split"
        );
        assert_eq!(pick_hold(&PickFacts { several_after: true, ..facts() }), PickHold::Hold, "split → another split");
    }

    #[test]
    fn one_that_needs_a_window_opened_never_holds_it_its_loader_at_once() {
        assert_eq!(pick_hold(&PickFacts { all_hosted: false, ..facts() }), PickHold::Cover);
    }

    #[test]
    fn a_chain_of_picks_holds_only_while_the_first_hold_is_young() {
        assert_eq!(pick_hold(&PickFacts { held_for: Some(0.3), ..facts() }), PickHold::Hold);
        assert_eq!(pick_hold(&PickFacts { held_for: Some(HOLD_CHAIN_MAX), ..facts() }), PickHold::Cover);
        const { assert!(HOLD_CHAIN_MAX + TAB_UNDER_HOLD < 1.7) };
    }

    #[test]
    fn the_same_split_relaid_or_a_close_holds_or_covers_like_any_change() {
        let relaid = PickFacts { several_after: true, same_split: true, relaid: true, ..facts() };
        assert_eq!(pick_hold(&relaid), PickHold::Hold, "an edit of the split shown");
        assert_eq!(pick_hold(&PickFacts { same: true, relaid: true, ..facts() }), PickHold::Hold, "taken out of it");
        assert_eq!(pick_hold(&PickFacts { all_hosted: false, ..relaid }), PickHold::Cover);
        assert_eq!(pick_hold(&PickFacts { hosting: false, ..relaid }), PickHold::None, "nothing hosted");
        // A close that takes a window out of the page area: single → single too (its hide is a change by itself),
        // covered when a window has to open, nothing with no hosted item next; a Safari page closed alone (its window
        // stays) one item for another, as a pick.
        let single = PickFacts { hosting: true, all_hosted: true, relaid: true, ..PickFacts::default() };
        assert_eq!(close_hold(true, &single), PickHold::Hold);
        assert_eq!(close_hold(true, &PickFacts { relaid: false, ..single }), PickHold::None, "a page for a page");
        assert_eq!(close_hold(true, &PickFacts { relaid: false, several_after: true, ..single }), PickHold::Hold);
        assert_eq!(close_hold(true, &PickFacts { all_hosted: false, ..single }), PickHold::Cover);
        assert_eq!(close_hold(true, &PickFacts { held_for: Some(HOLD_CHAIN_MAX), ..single }), PickHold::Cover);
        assert_eq!(close_hold(false, &single), PickHold::None);
        assert_eq!(close_hold(true, &PickFacts { hosting: false, ..single }), PickHold::None);
    }

    #[test]
    fn a_split_with_a_window_to_open_covers_its_panes_hosting_or_not() {
        // (Tirth, 2026-12-01: "it shows one loader with no split view and then loads the split view".)
        let split = PickFacts { several_after: true, split_shows: true, all_hosted: false, ..facts() };
        assert_eq!(pick_hold(&split), PickHold::Panes, "split → split");
        assert_eq!(pick_hold(&PickFacts { several_before: false, ..split }), PickHold::Panes, "single → split");
        assert_eq!(pick_hold(&PickFacts { hosting: false, ..split }), PickHold::Panes, "from the launcher");
        assert_eq!(pick_hold(&PickFacts { held_for: Some(HOLD_CHAIN_MAX), ..split }), PickHold::Panes, "chained");
        assert_eq!(pick_hold(&PickFacts { same_split: true, relaid: true, ..split }), PickHold::Panes, "a pane added");
        assert_eq!(pick_hold(&PickFacts { split_shows: false, ..split }), PickHold::Cover, "shown alone: one item's");
        assert_eq!(
            pick_hold(&PickFacts { several_after: false, ..split }),
            PickHold::Cover,
            "one item keeps its loader"
        );
        assert_eq!(pick_hold(&PickFacts { all_hosted: true, ..split }), PickHold::Hold, "nothing to open: held");
        let past = PickFacts { all_hosted: true, held_for: Some(HOLD_CHAIN_MAX), ..split };
        assert_eq!(pick_hold(&past), PickHold::Cover, "nothing to open, past the cap: no pane would say anything");
        assert_eq!(pick_hold(&PickFacts { same: true, ..split }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { same_split: true, ..split }), PickHold::None, "a pane of the split shown");
        // (Its windows all open, Margin's Settings in front (the real Mac 2026-12-20: the page area's loader at 120 ms,
        // then its panes one by one; quiet, a white page area 220 ms with no page's colour known): held.)
        let back = PickFacts { hosting: false, several_before: false, all_hosted: true, ..split };
        assert_eq!(pick_hold(&back), PickHold::Hold, "a split back from Margin's own page: held");
        let back_past = PickFacts { held_for: Some(HOLD_CHAIN_MAX), ..back };
        assert_eq!(pick_hold(&back_past), PickHold::Quiet, "past the cap: quiet");
        assert_eq!(pick_hold(&PickFacts { split_shows: false, ..back }), PickHold::None, "shown alone: its own switch");
        assert_eq!(pick_hold(&PickFacts { several_after: false, ..back }), PickHold::None, "one item: its own switch");
        assert_eq!(pick_hold(&PickFacts { same: true, ..back }), PickHold::None);
        assert_eq!(close_hold(true, &back), PickHold::Hold, "Margin's own page closed, the split next");
        assert_eq!(close_hold(true, &split), PickHold::Panes);
        assert_eq!(close_hold(false, &split), PickHold::None);
    }

    #[test]
    fn the_same_layout_one_item_for_another_or_nothing_hosted_leave_it() {
        assert_eq!(pick_hold(&PickFacts { same: true, ..facts() }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { several_after: true, same_split: true, ..facts() }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { several_before: false, ..facts() }), PickHold::None, "single → single");
        assert_eq!(pick_hold(&PickFacts { hosting: false, ..facts() }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { hosting: false, all_hosted: false, ..facts() }), PickHold::None);
    }
}
