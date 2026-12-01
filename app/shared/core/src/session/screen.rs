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
//! - **Nothing** (`PickHold::None`): the same layout (a pane of the split shown, the item shown), one item for another
//!   (its own switch, as before), or nothing hosted there.
//! - **A Safari tab under the hold** (`TAB_UNDER_HOLD`): its copy's `hostShow` is asked before the windows move, so
//!   the wanted tab is what's revealed in the new layout. A copy that doesn't answer within it (Safari's background
//!   stalls: 27 s on 2026-12-01) never holds the screen: the page area's loader ("Opening …") at once, the hold let go,
//!   the tab still waited for; never the tab before, never the layout before.

use std::collections::{BTreeMap, BTreeSet};
use std::future::Future;
use std::pin::Pin;
use std::task::Poll;

use serde_json::json;

use super::hosting::HostTarget;
use super::target::Target;
use super::{Core, SAFARI_BUNDLE};
use crate::hosted_browser::Role;
use crate::page::Pace;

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
}

/// The pick's hold (module docs).
pub fn pick_hold(f: &PickFacts) -> PickHold {
    if !f.hosting || f.same || f.same_split || !(f.several_before || f.several_after) {
        return PickHold::None;
    }
    if f.all_hosted && f.held_for.is_none_or(|t| t < HOLD_CHAIN_MAX) { PickHold::Hold } else { PickHold::Cover }
}

/// The pick holds still held (each with its window, its item and the engine's token for it), when the oldest was
/// taken, and the Margin windows whose page area a pick or a slow tab covered with its loader.
#[derive(Default)]
pub(crate) struct Holds {
    held: Vec<(i64, String, i64)>,
    since: Option<f64>,
    covered: BTreeSet<i64>,
}

impl Core {
    /// What `pick_hold` reads for a pick of `item` in Margin window `w`, before its row is drawn in front.
    pub(crate) fn pick_facts(&self, w: i64, item: &str) -> PickFacts {
        let split = self.split_of_item(item);
        let layout = self.layout_of(w);
        let asked = self.requested_in(w);
        let all_hosted =
            self.pick_hosts(item, split.as_ref()).is_some_and(|hosts| hosts.iter().all(|h| self.ports.is_hosted(h)));
        let since = self.holds.borrow().since;
        PickFacts {
            hosting: self.hosting() == Some(w) && self.ports.engine_shows(),
            same: self.shown_in(w).as_deref() == Some(item) || asked.as_deref() == Some(item),
            several_before: layout.is_some() || asked.is_some_and(|a| self.split_of_item(&a).is_some()),
            several_after: split.is_some(),
            same_split: split
                .as_ref()
                .is_some_and(|s| layout.as_ref().and_then(|l| l.split.as_deref()) == Some(s.id.as_str())),
            all_hosted,
            held_for: since.map(|t| self.ports.now() - t),
        }
    }

    /// The hosts a pick lays out (its split's panes', or its own), as the layout names them; None: one that isn't
    /// hosted beside others (not known, Margin's own page, another browser's).
    fn pick_hosts(&self, item: &str, split: Option<&super::Split>) -> Option<Vec<String>> {
        let items = split.map_or_else(|| vec![item.to_string()], |s| s.panes.clone());
        let (mut out, mut mains, mut panes) = (Vec::new(), BTreeSet::new(), BTreeMap::<String, u8>::new());
        for i in &items {
            match self.target_of(i)? {
                Target::App { bundle, .. } => out.push(HostTarget::App(bundle).id()),
                Target::Web { browser, profile } if browser == "safari" => {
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
            _ => (self.title_of(item).unwrap_or_else(|| "Safari".into()), Some(SAFARI_BUNDLE.into())),
        }
    }

    /// At a pick (`library_request`), before its row is drawn in front: the screen held, or the page area covered, or
    /// nothing (`pick_hold`). True: a hold was taken, let go by `after_pick`.
    pub(crate) fn screen_at_pick(&self, w: i64, item: &str) -> bool {
        let facts = self.pick_facts(w, item);
        match pick_hold(&facts) {
            PickHold::None => false,
            PickHold::Hold => {
                let Some(token) = self.ports.hold_screen(w) else { return false };
                let now = self.ports.now();
                let mut h = self.holds.borrow_mut();
                h.held.push((w, item.to_string(), token));
                h.since.get_or_insert(now);
                true
            }
            PickHold::Cover => {
                let (label, app) = self.pick_label(item);
                self.cover(w, &label, app.as_deref());
                self.note(format!("{item}: picked in Margin's window {w}: a window to open first: its loader at once"));
                false
            }
        }
    }

    /// The page area's loader at once (no grace), kept until a show in that window that's still the pick ends.
    fn cover(&self, w: i64, label: &str, app: Option<&str>) {
        self.holds.borrow_mut().covered.insert(w);
        self.ports.set_showing(w, Some(label), app, Pace::Slow);
    }

    /// Whether a pick's hold of the screen is held for Margin window `w`.
    pub(crate) fn holding(&self, w: i64) -> bool {
        self.holds.borrow().held.iter().any(|(hw, _, _)| *hw == w)
    }

    /// A pick's show is over: its hold let go (once its page has drawn the new holes: the engine's), and its cover too
    /// when it's still the pick.
    pub(crate) async fn after_pick(&self, w: i64, item: &str) {
        let tokens = self.take_holds(|hw, hi| hw == w && hi == item);
        for t in tokens {
            self.engine("releaseScreen", json!({ "token": t })).await;
        }
        let covered = self.holds.borrow().covered.contains(&w);
        if covered && !self.superseded(w, item) {
            self.holds.borrow_mut().covered.remove(&w);
            self.ports.set_showing(w, None, None, Pace::Usual);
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
    /// for under the hold at most `TAB_UNDER_HOLD`; not answered by then, the page area's loader at once (its `label`),
    /// every hold of that window let go, the tab still waited for. No hold: as it is.
    pub(crate) async fn tab_under_hold<T>(&self, w: i64, label: &str, fut: impl Future<Output = T>) -> T {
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
            "{label}: its tab not shown within {secs:.0} ms under the pick's hold: the page area's loader, the screen let go"
        ));
        self.cover(w, label, Some(SAFARI_BUNDLE));
        for t in self.take_holds(|hw, _| hw == w) {
            self.engine("releaseScreen", json!({ "token": t })).await;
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
    fn the_same_layout_one_item_for_another_or_nothing_hosted_leave_it() {
        assert_eq!(pick_hold(&PickFacts { same: true, ..facts() }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { several_after: true, same_split: true, ..facts() }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { several_before: false, ..facts() }), PickHold::None, "single → single");
        assert_eq!(pick_hold(&PickFacts { hosting: false, ..facts() }), PickHold::None);
        assert_eq!(pick_hold(&PickFacts { hosting: false, all_hosted: false, ..facts() }), PickHold::None);
    }
}
