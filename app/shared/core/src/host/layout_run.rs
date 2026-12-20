//! A layout applied (HostEngine `applyLayout`: a split's panes, a card over the one shown), the order of its steps, the
//! same on every OS. The layout's own decisions are already the model's (`layout_refuse`, `layout_begin`,
//! `layout_relay_held`, `layout_end_alone`, `layout_focus`); this is the order the shell carries them out in.
//!
//! 1. A switch between two layouts whose windows all exist already (none opened for it) is done under one freeze, so no
//!    frame shows one layout's window in the other's holes (`switching`).
//! 2. Main first, then each other host back to front beside it: one shown already and staying is placed again (or,
//!    held by `layout_begin`, left for step 3); any other is opened (or shown from parked). Main failing fails the rest
//!    ("main wasn't shown"), each taken out of the layout; any failure takes that one out of it.
//! 3. The held ones laid out again together (`layout_relay_held`): before the first one opened, so the panes shown take
//!    their new rects at once and the newcomer comes in beside them under its own loader, nothing of the ones shown
//!    moving after it (Tirth, 2026-12-20: a split grown showed its panes cropped at their old rects for ~2.5 s, then
//!    each jumped to its new one as the screen's cover let go: "the other 2 should've just resized"). Once the hosts
//!    are through when none was opened.
//! 4. What's no longer in the layout parked.
//! 5. One left alone of a layout of several: at the page area (`layout_end_alone`); the focus (`layout_focus`).
//! 6. The visible ones fronted, back to front, the focused one last: only when the layout has several or had several.
//! 7. Margin's window told the new holes; the arriving one's loader off last.
//! 8. A switch's freeze (step 1) let go only once Margin's window's page says it drew those holes (page/drawn.rs), at
//!    most `LAYOUT_DRAWN_WAIT` (`hold_for_drawn`): told is not drawn, and the frame between showed the layout before
//!    around the new windows (Tirth, 2026-11-30: "the space of the last split tab for a brief time"). The same for a
//!    window-mode app's switch (its hole is its window's bounds).

use std::collections::BTreeSet;

/// Whether a change of layout is a switch between two whose windows all exist already: the layout before had some, it
/// isn't the same set, and none of the new one's is opened for it.
pub fn switching(was: &BTreeSet<String>, order: &[String], existing: &BTreeSet<String>) -> bool {
    let now: BTreeSet<String> = order.iter().cloned().collect();
    !was.is_empty() && order.iter().all(|id| existing.contains(id)) && *was != now
}

/// The longest a switch's freeze waits, once its windows are in place and Margin's window told, for that window's page
/// to say it drew the new holes (its frame on the way: two animation frames, about 17 ms at 120 Hz). Its page never
/// answering (its frames not run under the freeze, a page loading again) costs this once, then the screen is let go.
pub const LAYOUT_DRAWN_WAIT: f64 = 0.25;
/// How often the page's word is looked for meanwhile: half a 120 Hz frame at most added to the switch.
pub const LAYOUT_DRAWN_EVERY: f64 = 0.004;
/// The longest a person's pick may hold the screen (margin-core session/screen.rs) before the engine lets go of it
/// itself, its show not over (the freezer's own watchdog is 1.7 s; a chain of picks stops taking holds at
/// `HOLD_CHAIN_MAX`, 0.8 s).
pub const PICK_HOLD_MAX: f64 = 1.5;

/// Whether a switch's freeze, about to be let go, waits for its page's word first: only the switch's own freeze
/// (`mine`: taken, not refused), only when letting it go shows the screen (`holds`: the freeze's holders now, 1; held
/// inside another's, the outer one's end decides), only with a page to wait for (`mark`: the last layout push its
/// Margin window was given; None: no page drawing there, none hosting, its page not up or not on screen, whose frames
/// never come) that hasn't said it drew it (`drawn`). The wait itself is the shell's, on that word, at most
/// `LAYOUT_DRAWN_WAIT`: never a fixed delay.
pub fn hold_for_drawn(mine: bool, holds: u32, mark: Option<u64>, drawn: bool) -> bool {
    mine && holds == 1 && mark.is_some_and(|m| m > 0) && !drawn
}

/// What the shell does now.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum LayoutStep {
    /// Place this host again where the layout says (shown already, staying); answer whether it's shown.
    Place(String),
    /// Open it (or show it from parked); answer whether it's shown.
    Open(String),
    /// Held by `layout_begin`: shown, laid out again with the rest (step 3). Nothing to do now.
    Held(String),
    /// Main wasn't shown: this one fails too and leaves the layout.
    MainFailed(String),
    /// Lay the held ones out again together (`layout_relay_held`): before the first one opened (`relayed_early`), else
    /// once the hosts are through.
    RelayHeld,
    /// Park what's no longer in the layout (each one shown before, not in it now).
    ParkDropped,
    /// One left alone at the page area (`layout_end_alone`), then the focus (`layout_focus`); answer the layout's count
    /// after them.
    EndAndFocus,
    /// Front the visible ones (back to front, the focused one last).
    Front,
    /// Tell Margin's window the holes, the loader off. The run is over.
    Announce,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Hosts,
    Relay,
    Park,
    End,
    Front,
    Announce,
    Done,
}

/// One layout's run.
#[derive(Clone, Debug)]
pub struct LayoutRun {
    order: Vec<String>,
    main: String,
    staying: BTreeSet<String>,
    held: BTreeSet<String>,
    was_count: usize,
    /// The keys with an app neither Margin's nor one of the layout's as it began (`keys_away`).
    keys_away: bool,
    at: usize,
    asked: Option<String>,
    main_failed: bool,
    failed: BTreeSet<String>,
    phase: Phase,
    /// The held ones laid out again already; `early`: before a host was opened.
    relayed: bool,
    early: bool,
}

impl LayoutRun {
    /// `order`: main first, then the others back to front; `staying`: the ones shown already that were in the layout
    /// before; `held`: the ones `layout_begin` held; `was_count`: how many the layout before had.
    pub fn new(order: Vec<String>, staying: BTreeSet<String>, held: BTreeSet<String>, was_count: usize) -> Self {
        let main = order.first().cloned().unwrap_or_default();
        LayoutRun {
            order,
            main,
            staying,
            held,
            was_count,
            keys_away: false,
            at: 0,
            asked: None,
            main_failed: false,
            failed: BTreeSet::new(),
            phase: Phase::Hosts,
            relayed: false,
            early: false,
        }
    }

    /// The keys with an app neither Margin's nor one of the layout's as it began (a pane's app closed in front, its row's
    /// close hiding it first: the split already down to one before this layout, Tirth's ⌘W beep, 2026-12-06): fronted
    /// as a split down to one is, so the keys come back to the one shown.
    pub fn keys_away(mut self, away: bool) -> Self {
        self.keys_away = away;
        self
    }

    pub fn is_done(&self) -> bool {
        self.phase == Phase::Done
    }

    /// Whether the held ones were laid out again before a host was opened (the shell then tells Margin's window their
    /// new places at once, the newcomer still to come).
    pub fn relayed_early(&self) -> bool {
        self.early
    }

    /// The hosts that failed (each taken out of the layout by the shell as it's said).
    pub fn failed(&self) -> &BTreeSet<String> {
        &self.failed
    }

    /// The next step: `shown`, the answer of a `Place` or `Open` (whether it's shown now); `count`, the layout's count
    /// after `EndAndFocus`.
    pub fn next(&mut self, shown: Option<bool>, count: Option<usize>) -> LayoutStep {
        loop {
            match self.phase {
                Phase::Hosts => {
                    if let Some(id) = self.asked.take() {
                        match shown {
                            Some(true) => {}
                            _ => {
                                if id == self.main {
                                    self.main_failed = true;
                                }
                                self.failed.insert(id);
                            }
                        }
                        self.at += 1;
                    }
                    let Some(id) = self.order.get(self.at).cloned() else {
                        self.phase = Phase::Relay;
                        continue;
                    };
                    if self.main_failed {
                        self.failed.insert(id.clone());
                        self.at += 1;
                        return LayoutStep::MainFailed(id);
                    }
                    if self.staying.contains(&id) {
                        if self.held.contains(&id) {
                            self.at += 1;
                            return LayoutStep::Held(id);
                        }
                        self.asked = Some(id.clone());
                        return LayoutStep::Place(id);
                    }
                    // (The ones held laid out again first: the newcomer opens beside them at their new rects.)
                    if !self.held.is_empty() && !self.relayed {
                        self.relayed = true;
                        self.early = true;
                        return LayoutStep::RelayHeld;
                    }
                    self.asked = Some(id.clone());
                    return LayoutStep::Open(id);
                }
                Phase::Relay => {
                    self.phase = Phase::Park;
                    if !self.held.is_empty() && !self.relayed {
                        self.relayed = true;
                        return LayoutStep::RelayHeld;
                    }
                }
                Phase::Park => {
                    self.phase = Phase::End;
                    return LayoutStep::ParkDropped;
                }
                Phase::End => {
                    self.phase = Phase::Front;
                    return LayoutStep::EndAndFocus;
                }
                Phase::Front => {
                    self.phase = Phase::Announce;
                    if count.unwrap_or(0) > 1 || self.was_count > 1 || self.keys_away {
                        return LayoutStep::Front;
                    }
                }
                Phase::Announce => {
                    self.phase = Phase::Done;
                    return LayoutStep::Announce;
                }
                Phase::Done => return LayoutStep::Announce,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }
    fn set(v: &[&str]) -> BTreeSet<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn a_switch_under_one_freeze_only_when_every_window_exists_and_the_set_changes() {
        assert!(switching(&set(&["a", "b"]), &ids(&["c", "d"]), &set(&["a", "b", "c", "d"])));
        assert!(!switching(&set(&["a", "b"]), &ids(&["c", "x"]), &set(&["a", "b", "c"])), "one opened for it");
        assert!(!switching(&set(&["a", "b"]), &ids(&["b", "a"]), &set(&["a", "b"])), "the same set");
        assert!(!switching(&set(&[]), &ids(&["a"]), &set(&["a"])), "nothing before");
    }

    #[test]
    fn a_switchs_freeze_waits_for_its_page_only_when_its_end_shows_the_screen_and_there_is_something_to_draw() {
        assert!(
            hold_for_drawn(true, 1, Some(7), false),
            "its own freeze, the last holder, a page with pushes not drawn"
        );
        assert!(!hold_for_drawn(false, 1, Some(7), false), "the freeze refused: nothing to hold");
        assert!(!hold_for_drawn(true, 2, Some(7), false), "inside another's freeze: the outer one's end decides");
        assert!(!hold_for_drawn(true, 0, Some(7), false), "already let go");
        assert!(!hold_for_drawn(true, 1, None, false), "no page to wait for (none hosting, not up, not on screen)");
        assert!(!hold_for_drawn(true, 1, Some(0), false), "no push numbered yet");
        assert!(!hold_for_drawn(true, 1, Some(7), true), "drawn already");
        const { assert!(LAYOUT_DRAWN_WAIT > 0.0 && LAYOUT_DRAWN_WAIT <= 0.25 && LAYOUT_DRAWN_EVERY <= 1.0 / 240.0) };
        const { assert!(PICK_HOLD_MAX < 1.7 && PICK_HOLD_MAX > crate::session::screen::HOLD_CHAIN_MAX + LAYOUT_DRAWN_WAIT) };
    }

    #[test]
    fn main_first_the_staying_placed_the_held_laid_out_again_before_the_new_one_opens_then_the_rest_in_order() {
        // (a stays, b is held, c is new: a split of three, two shown before.)
        let mut r = LayoutRun::new(ids(&["a", "b", "c"]), set(&["a", "b"]), set(&["b"]), 2);
        assert_eq!(r.next(None, None), LayoutStep::Place("a".into()));
        assert_eq!(r.next(Some(true), None), LayoutStep::Held("b".into()));
        assert!(!r.relayed_early());
        assert_eq!(r.next(None, None), LayoutStep::RelayHeld, "the ones shown at their new rects first");
        assert!(r.relayed_early());
        assert_eq!(r.next(None, None), LayoutStep::Open("c".into()));
        assert_eq!(r.next(Some(true), None), LayoutStep::ParkDropped, "laid out again once only");
        assert_eq!(r.next(None, None), LayoutStep::EndAndFocus);
        assert_eq!(r.next(None, Some(3)), LayoutStep::Front);
        assert_eq!(r.next(None, None), LayoutStep::Announce);
        assert!(r.is_done() && r.failed().is_empty());
    }

    #[test]
    fn main_failing_fails_the_rest_any_failure_leaves_the_layout() {
        let mut r = LayoutRun::new(ids(&["a", "b", "c"]), set(&[]), set(&[]), 0);
        assert_eq!(r.next(None, None), LayoutStep::Open("a".into()));
        assert_eq!(r.next(Some(false), None), LayoutStep::MainFailed("b".into()));
        assert_eq!(r.next(None, None), LayoutStep::MainFailed("c".into()));
        assert_eq!(r.next(None, None), LayoutStep::ParkDropped, "nothing held: no relay");
        assert_eq!(r.failed(), &set(&["a", "b", "c"]));
        // (An extra failing: only it.)
        let mut r = LayoutRun::new(ids(&["a", "b", "c"]), set(&[]), set(&[]), 0);
        r.next(None, None);
        assert_eq!(r.next(Some(true), None), LayoutStep::Open("b".into()));
        assert_eq!(r.next(Some(false), None), LayoutStep::Open("c".into()));
        assert_eq!(r.next(Some(true), None), LayoutStep::ParkDropped);
        assert_eq!(r.failed(), &set(&["b"]));
    }

    #[test]
    fn fronted_only_when_the_layout_has_or_had_several() {
        let mut r = LayoutRun::new(ids(&["a"]), set(&["a"]), set(&[]), 1);
        r.next(None, None);
        r.next(Some(true), None);
        r.next(None, None);
        assert_eq!(r.next(None, Some(1)), LayoutStep::Announce, "one, and one before: no fronting");
        let mut r = LayoutRun::new(ids(&["a"]), set(&["a"]), set(&[]), 2);
        r.next(None, None);
        r.next(Some(true), None);
        r.next(None, None);
        assert_eq!(r.next(None, Some(1)), LayoutStep::Front, "a split down to one: fronted");
        let mut r = LayoutRun::new(ids(&["a"]), set(&["a"]), set(&[]), 1).keys_away(true);
        r.next(None, None);
        r.next(Some(true), None);
        r.next(None, None);
        assert_eq!(r.next(None, Some(1)), LayoutStep::Front, "one, and one before, the keys with another app: fronted");
    }
}
