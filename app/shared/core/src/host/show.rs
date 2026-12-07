//! A host shown in window mode (HostEngine `bringInWindow`), and what a failed show or open does (`openNow`, `giveUp`,
//! `fallBack`), the same on every OS. Every Windows host is in window mode; the Mac's full-screen show stays its own
//! (its Spaces), and falls back to this one.
//!
//! The order of a window-mode show:
//! 1. The one shown before parked (its window out of the page area). Not: the show fails (`park`), nothing shown again.
//! 2. Its window brought where Margin shows windows (the Mac: into Margin's Space; an OS with nothing to do answers
//!    yes at once). Not: the show fails (`windowMode`), the one before shown again unless this is a retry.
//! 3. Marked shown (Margin's window in front of it from now), then placed at the page area.
//! 4. Not fitted and covering at least `sidebar_cover` of Margin's sidebar: never shown so. Kept out of sight (its
//!    frame given back, parked), the show fails (`place`) and the item is kept: its next show tries again. The one
//!    before shown again unless this is a retry.
//! 5. Shown (said), its app brought in front.
//!
//! A failed show (`give_up`): its host closed when this was its first open, else parked; the one shown before shown
//! again when the failure allows it (`show_previous`).

/// What failed (the engine's `HostStep`s this run can end with).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ShowFail {
    Park,
    WindowMode,
    Place,
}

impl ShowFail {
    pub fn name(self) -> &'static str {
        match self {
            ShowFail::Park => "park",
            ShowFail::WindowMode => "windowMode",
            ShowFail::Place => "place",
        }
    }
}

/// What the shell read or did (each answer given once its step was done).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ShowFacts {
    /// The one shown before (if any) parked.
    pub retired: Option<bool>,
    /// Its window where Margin shows windows.
    pub moved_in: Option<bool>,
    /// Placed at the page area (`placed`), and, not placed, whether it covers the sidebar.
    pub placed: Option<(bool, bool)>,
    /// The one shown before can be shown again now: parked, nothing shown, still hosted.
    pub previous_ready: bool,
}

/// What the shell does now.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ShowStep {
    /// Park the one shown before; give `retired`.
    Retire,
    /// Bring its window where Margin shows windows; give `moved_in`.
    MoveIn,
    /// Mark it shown (Margin's window in front of it), then place it at the page area; give `placed`.
    Place,
    /// Keep it out of sight (its frame given back, parked), unmarked shown; the show failed (`Place`).
    KeepOut { show_previous: bool },
    /// It's shown: say so and bring its app in front. The run is over.
    Shown { placed: bool },
    /// The show failed: back it out of whatever it reached, close it (`close`: its first open) or park it, and show
    /// the one before again if `show_previous`. The run is over.
    GiveUp { step: ShowFail, close: bool, show_previous: bool },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Retire,
    MoveIn,
    Place,
    Done,
}

/// One window-mode show.
#[derive(Clone, Copy, Debug)]
pub struct ShowRun {
    is_new: bool,
    retrying: bool,
    has_previous: bool,
    phase: Phase,
}

impl ShowRun {
    /// `is_new`: its first open; `retrying`: a show again after a failure (never shows another again); `has_previous`:
    /// another is shown now.
    pub fn new(is_new: bool, retrying: bool, has_previous: bool) -> Self {
        let phase = if has_previous { Phase::Retire } else { Phase::MoveIn };
        ShowRun { is_new, retrying, has_previous, phase }
    }

    pub fn is_done(&self) -> bool {
        self.phase == Phase::Done
    }

    fn end(&mut self, s: ShowStep) -> ShowStep {
        self.phase = Phase::Done;
        s
    }

    pub fn next(&mut self, f: &ShowFacts) -> ShowStep {
        // (The one before shown again: there was one, this isn't a retry, and it can be now.)
        let previous = self.has_previous && !self.retrying && f.previous_ready;
        match self.phase {
            Phase::Retire => match f.retired {
                None => ShowStep::Retire,
                Some(false) => {
                    let close = self.is_new;
                    self.end(ShowStep::GiveUp { step: ShowFail::Park, close, show_previous: false })
                }
                Some(true) => {
                    self.phase = Phase::MoveIn;
                    self.next(f)
                }
            },
            Phase::MoveIn => match f.moved_in {
                None => ShowStep::MoveIn,
                Some(false) => {
                    let close = self.is_new;
                    self.end(ShowStep::GiveUp { step: ShowFail::WindowMode, close, show_previous: previous })
                }
                Some(true) => {
                    self.phase = Phase::Place;
                    self.next(f)
                }
            },
            Phase::Place => match f.placed {
                None => ShowStep::Place,
                Some((false, true)) => self.end(ShowStep::KeepOut { show_previous: previous }),
                Some((placed, _)) => self.end(ShowStep::Shown { placed }),
            },
            Phase::Done => ShowStep::Shown { placed: false },
        }
    }
}

/// A first open that failed: the one shown before (parked for it) shown again, unless it was given up for another
/// item (that one's open is next), a card takes the page area in its place (`minimized`: its app has only minimized
/// windows, Tirth, 2026-12-03, session/minimized.rs, or is open outside Margin, 2026-12-07, session/outside.rs), or
/// the one before can't be now.
pub fn show_previous_after_open(superseded: bool, previous_ready: bool, minimized: bool) -> bool {
    !superseded && !minimized && previous_ready
}

/// A full screen that failed (or its window didn't take the page area's size that way): shown in window mode instead
/// for an app's window; never while made ready out of sight, never a browser's window (its full screen is Margin's
/// own): those give up.
pub fn falls_back_to_window(is_app: bool, preparing: bool) -> bool {
    is_app && !preparing
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(f: &mut ShowRun, answers: &[ShowFacts]) -> Vec<ShowStep> {
        answers.iter().map(|a| f.next(a)).collect()
    }

    #[test]
    fn the_one_before_parked_then_moved_in_placed_and_shown() {
        let mut r = ShowRun::new(false, false, true);
        let steps = run(
            &mut r,
            &[
                ShowFacts::default(),
                ShowFacts { retired: Some(true), ..ShowFacts::default() },
                ShowFacts { retired: Some(true), moved_in: Some(true), ..ShowFacts::default() },
                ShowFacts {
                    retired: Some(true),
                    moved_in: Some(true),
                    placed: Some((true, false)),
                    ..ShowFacts::default()
                },
            ],
        );
        assert_eq!(steps, [ShowStep::Retire, ShowStep::MoveIn, ShowStep::Place, ShowStep::Shown { placed: true }]);
        assert!(r.is_done());
        // (Nothing shown before: no park step.)
        let mut r = ShowRun::new(true, false, false);
        assert_eq!(r.next(&ShowFacts::default()), ShowStep::MoveIn);
    }

    #[test]
    fn not_fitted_shown_unless_it_covers_the_sidebar() {
        let mut r = ShowRun::new(false, false, false);
        let f = ShowFacts { moved_in: Some(true), placed: Some((false, false)), ..ShowFacts::default() };
        assert_eq!(r.next(&f), ShowStep::Shown { placed: false }, "not fitted, beside the sidebar: shown");
        let mut r = ShowRun::new(false, false, true);
        let f =
            ShowFacts { retired: Some(true), moved_in: Some(true), placed: Some((false, true)), previous_ready: true };
        assert_eq!(
            r.next(&f),
            ShowStep::KeepOut { show_previous: true },
            "over the sidebar: kept out, the one before again"
        );
        let mut r = ShowRun::new(false, true, true);
        assert_eq!(r.next(&f), ShowStep::KeepOut { show_previous: false }, "a retry never shows another again");
    }

    #[test]
    fn a_failed_show_closes_a_first_open_parks_another_and_shows_the_one_before_when_it_may() {
        let mut r = ShowRun::new(true, false, true);
        let f = ShowFacts { retired: Some(false), previous_ready: true, ..ShowFacts::default() };
        assert_eq!(
            r.next(&f),
            ShowStep::GiveUp { step: ShowFail::Park, close: true, show_previous: false },
            "the one before couldn't leave: never shown again"
        );
        let mut r = ShowRun::new(false, false, true);
        let f = ShowFacts { retired: Some(true), moved_in: Some(false), previous_ready: true, ..ShowFacts::default() };
        assert_eq!(r.next(&f), ShowStep::GiveUp { step: ShowFail::WindowMode, close: false, show_previous: true });
        let mut r = ShowRun::new(false, false, true);
        let f = ShowFacts { retired: Some(true), moved_in: Some(false), previous_ready: false, ..ShowFacts::default() };
        assert_eq!(
            r.next(&f),
            ShowStep::GiveUp { step: ShowFail::WindowMode, close: false, show_previous: false },
            "the one before can't be now"
        );
    }

    #[test]
    fn after_a_failed_open_and_who_falls_back_to_a_window() {
        assert!(show_previous_after_open(false, true, false));
        assert!(!show_previous_after_open(true, true, false), "given up for another item: that one's next");
        assert!(!show_previous_after_open(false, false, false));
        assert!(!show_previous_after_open(false, true, true), "its app has only minimized windows: its card instead");
        assert!(falls_back_to_window(true, false));
        assert!(!falls_back_to_window(true, true), "made ready out of sight: never shown as a window");
        assert!(!falls_back_to_window(false, false), "a browser's window: its full screen is Margin's");
    }
}
