//! A print or save key in a hosted Safari window (⌘P, ⌘S: shortcuts.rs `AppKey::Print`, `AppKey::Save`, held by
//! Margin's key guard while a hosted Safari window is in front), the same on every OS that hosts Safari (Tirth,
//! 2026-11-30: Safari's toolbar must never show for its print or save panel, nor a bar of Margin's; in a split the
//! panel opens centred on its pane). Safari does the printing and saving: Margin only passes the key on and covers.
//!
//! The order of a run:
//! 1. The screen frozen (nothing in between is seen). Not frozen (the OS refused): the rest all the same.
//! 2. Its window moved sideways so its middle is its pane's (`centre_for_sheet`: a split's pane, whose window may be
//!    wider than it; a sheet hangs from its window's top edge at its middle). Not needed for a window on its pane's
//!    middle; not moved (refused): the rest all the same, the panel where Safari puts it.
//! 3. The key passed to Safari exactly as it was pressed (its process, the same key and flags, down then up): a page
//!    that handles the key itself (Google Docs, an editor) still gets it.
//! 4. Its sheet waited for: the window server's word (Safari's toolbar down over the window, its window raised, or the
//!    sheet listed), read again `every`, at most `SHEET_WAIT` after the key (a cap tied to the evidence, never a sleep).
//! 5. Seen: Margin's backdrop over the page area, its window lifted (chrome.rs, with `SheetKey::Up`), then the screen
//!    released once its page says the backdrop's drawn, at most `DRAWN_WAIT`. The window stays where it was moved
//!    until its sheet is gone (chrome.rs `put_back`: the engine's own placing then, not a remembered frame).
//! 6. None by the cap (the page took the key, or nothing came): its window put back, then the screen released. Nothing
//!    else. The key not passed (refused): the same.

use crate::geometry::Rect;

/// The longest a print or save key's sheet is waited for after the key's passed, the screen frozen meanwhile.
pub const SHEET_WAIT: f64 = 1.0;

/// The longest the screen stays frozen after the backdrop's been told, waiting for its page to say it's drawn.
pub const DRAWN_WAIT: f64 = 0.25;

/// Its sheet seen, its box waited for under the freeze at most this long (the panel's window listed a moment after its
/// toolbar came down: 100 ms on the real screen, 2026-11-30): the backdrop goes up with its hole, never without.
pub const HOLE_WAIT: f64 = 1.5;

/// Its sheet's box (screen, top left) kept inside Margin's page area: how far its window is slid sideways so the sheet
/// isn't cut by Margin's sidebar or the page area's edge (a split's pane narrower than the sheet: the real screen,
/// 2026-11-30 22:38, Print 780 wide over a 613-wide pane, 84 pt under the sidebar). Wider than the page area: centred on
/// it. None: inside already (within `tolerance`).
pub fn sheet_shift(hole: [f64; 4], area: [f64; 4], tolerance: f64) -> Option<f64> {
    if !hole.iter().chain(area.iter()).all(|v| v.is_finite()) || area[2] <= 0.0 {
        return None;
    }
    let (left, right) = (hole[0] - area[0], (area[0] + area[2]) - (hole[0] + hole[2]));
    let dx = if hole[2] > area[2] {
        (area[0] + area[2] / 2.0) - (hole[0] + hole[2] / 2.0)
    } else if left < 0.0 {
        -left
    } else if right < 0.0 {
        right
    } else {
        0.0
    };
    (dx.abs() > tolerance).then_some(dx)
}

/// Where a window goes sideways so a sheet hanging from its top edge's middle opens on its pane's middle: the window's
/// left edge (its own coordinates' x), or none when its middle is within `tolerance` of the pane's already. The window
/// keeps its width (wider than its pane: what passes its pane's edges is under Margin's backdrop).
pub fn centre_for_sheet(pane: Rect, window: Rect, tolerance: f64) -> Option<f64> {
    if !(pane.width > 0.0 && window.width > 0.0) {
        return None;
    }
    let x = pane.x + pane.width / 2.0 - window.width / 2.0;
    ((x - window.x).abs() > tolerance.max(0.0)).then_some(x)
}

/// What the shell read or did (each answer given once its step was done, kept from then).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SheetFacts {
    /// Now, on the shell's clock (seconds).
    pub now: f64,
    /// The screen frozen.
    pub frozen: Option<bool>,
    /// Its window moved for its sheet.
    pub moved: Option<bool>,
    /// The key passed to its app.
    pub passed: Option<bool>,
    /// Its sheet's evidence seen (the window server's word).
    pub sheet: bool,
    /// Its sheet's box read (chrome.rs `sheet_rect`).
    pub hole: bool,
    /// How far its window is to slide so its sheet stays inside the page area (`sheet_shift`, the shell's read of its
    /// box); None: inside, or not read.
    pub shift: Option<f64>,
    /// The slide done.
    pub shifted: Option<bool>,
    /// The backdrop told and Margin's window lifted.
    pub covered: bool,
    /// Its page said the backdrop's drawn.
    pub drawn: bool,
    /// Its window put back where the layout says.
    pub put_back: bool,
    /// The screen released.
    pub unfrozen: bool,
}

/// What the shell does now.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum SheetStep {
    /// Freeze the screen; give `frozen`.
    Freeze,
    /// Move its window sideways, its left edge to `x`; give `moved`.
    Move { x: f64 },
    /// Pass the key to its app exactly as pressed; give `passed`.
    PassKey,
    /// Read again `every` (or at the next event), `until` at the latest.
    Wait { until: f64, every: f64 },
    /// Its sheet's box read past the page area: slide its window sideways by `dx` (its sheet with it); give `shifted`.
    Shift { dx: f64 },
    /// Its sheet up: tell the backdrop (`SheetKey::Up`, the window moved or not) and lift Margin's window; give
    /// `covered`.
    Cover,
    /// Put its window back where the layout says (the engine's own placing); give `put_back`.
    PutBack,
    /// Release the screen; give `unfrozen`.
    Unfreeze,
    /// The run is over: `sheet` its sheet up (its window `moved` for it, put back once it's gone), else nothing left.
    Done { sheet: bool, moved: bool },
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Phase {
    Freeze,
    Move,
    Pass,
    Await,
    Hole,
    Shift,
    Cover,
    Drawn,
    PutBack,
    Unfreeze,
    Done,
}

/// One print or save key in one hosted Safari window.
#[derive(Clone, Copy, Debug)]
pub struct SheetRun {
    move_to: Option<f64>,
    every: f64,
    phase: Phase,
    until: Option<f64>,
    seen: bool,
}

impl SheetRun {
    /// `move_to`: `centre_for_sheet`'s answer for its pane and window (none: left where it is); `every`: how often the
    /// shell reads again while it waits.
    pub fn new(move_to: Option<f64>, every: f64) -> Self {
        SheetRun { move_to, every, phase: Phase::Freeze, until: None, seen: false }
    }

    pub fn is_done(&self) -> bool {
        self.phase == Phase::Done
    }

    pub fn next(&mut self, f: &SheetFacts) -> SheetStep {
        let moved = f.moved == Some(true);
        loop {
            match self.phase {
                Phase::Freeze => {
                    if f.frozen.is_none() {
                        return SheetStep::Freeze;
                    }
                    self.phase = Phase::Move;
                }
                Phase::Move => match (self.move_to, f.moved) {
                    (Some(x), None) => return SheetStep::Move { x },
                    _ => self.phase = Phase::Pass,
                },
                Phase::Pass => match f.passed {
                    None => return SheetStep::PassKey,
                    Some(false) => self.phase = Phase::PutBack,
                    Some(true) => {
                        self.until = Some(f.now + SHEET_WAIT);
                        self.phase = Phase::Await;
                    }
                },
                Phase::Await => {
                    let until = self.until.unwrap_or(f.now);
                    if f.sheet {
                        self.seen = true;
                        self.until = Some(f.now + HOLE_WAIT);
                        self.phase = Phase::Hole;
                    } else if f.now >= until {
                        self.phase = Phase::PutBack;
                    } else {
                        return SheetStep::Wait { until, every: self.every };
                    }
                }
                Phase::Hole => {
                    let until = self.until.unwrap_or(f.now);
                    if f.hole {
                        self.phase = Phase::Shift;
                    } else if f.now >= until {
                        self.phase = Phase::Cover;
                    } else {
                        return SheetStep::Wait { until, every: self.every };
                    }
                }
                Phase::Shift => match (f.shift, f.shifted) {
                    (Some(dx), None) => return SheetStep::Shift { dx },
                    _ => self.phase = Phase::Cover,
                },
                Phase::Cover => {
                    if !f.covered {
                        return SheetStep::Cover;
                    }
                    self.until = Some(f.now + DRAWN_WAIT);
                    self.phase = Phase::Drawn;
                }
                Phase::Drawn => {
                    let until = self.until.unwrap_or(f.now);
                    if f.drawn || f.now >= until {
                        self.phase = Phase::Unfreeze;
                    } else {
                        return SheetStep::Wait { until, every: self.every };
                    }
                }
                Phase::PutBack => {
                    if moved && !f.put_back {
                        return SheetStep::PutBack;
                    }
                    self.phase = Phase::Unfreeze;
                }
                Phase::Unfreeze => {
                    if f.frozen == Some(true) && !f.unfrozen {
                        return SheetStep::Unfreeze;
                    }
                    self.phase = Phase::Done;
                }
                Phase::Done => {
                    let shifted = f.shifted == Some(true);
                    return SheetStep::Done { sheet: self.seen, moved: self.seen && (moved || shifted) };
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EVERY: f64 = 0.02;

    fn pane() -> Rect {
        Rect::new(800.0, 33.0, 400.0, 900.0)
    }

    #[test]
    fn a_window_is_centred_on_its_pane_only_when_it_isnt_already() {
        // (A split's pane whose window is cut wider than it, away from the other panes: moved so their middles meet.)
        assert_eq!(centre_for_sheet(pane(), Rect::new(800.0, 33.0, 700.0, 900.0), 1.0), Some(650.0));
        // (A window the pane's own size, at it: left.)
        assert_eq!(centre_for_sheet(pane(), Rect::new(800.0, 33.0, 400.0, 900.0), 1.0), None);
        // (Within the tolerance: left; past it: moved, either way.)
        assert_eq!(centre_for_sheet(pane(), Rect::new(800.5, 33.0, 400.0, 900.0), 1.0), None);
        assert_eq!(centre_for_sheet(pane(), Rect::new(780.0, 33.0, 400.0, 900.0), 1.0), Some(800.0));
        assert_eq!(centre_for_sheet(pane(), Rect::new(300.0, 33.0, 900.0, 900.0), 1.0), Some(550.0));
        // (Nothing read: nothing moved.)
        assert_eq!(centre_for_sheet(Rect::ZERO, Rect::new(0.0, 0.0, 400.0, 900.0), 1.0), None);
        assert_eq!(centre_for_sheet(pane(), Rect::ZERO, 1.0), None);
    }

    /// The run driven to its end: each step's answer given as `answer` says, the clock moved by `wait` at each wait.
    fn drive(run: &mut SheetRun, answer: impl Fn(&SheetStep, &mut SheetFacts)) -> Vec<SheetStep> {
        let mut f = SheetFacts::default();
        let mut steps = Vec::new();
        for _ in 0..500 {
            let s = run.next(&f);
            steps.push(s);
            match s {
                SheetStep::Done { .. } => break,
                SheetStep::Wait { until, every } => {
                    assert!(every > 0.0 && until >= f.now, "a wait is a cap ahead: {s:?} at {}", f.now);
                    f.now += every;
                }
                _ => {}
            }
            answer(&s, &mut f);
        }
        steps
    }

    fn kinds(steps: &[SheetStep]) -> Vec<&'static str> {
        let mut out: Vec<&'static str> = Vec::new();
        for s in steps {
            let k = match s {
                SheetStep::Freeze => "freeze",
                SheetStep::Move { .. } => "move",
                SheetStep::PassKey => "pass",
                SheetStep::Wait { .. } => "wait",
                SheetStep::Shift { .. } => "shift",
                SheetStep::Cover => "cover",
                SheetStep::PutBack => "putBack",
                SheetStep::Unfreeze => "unfreeze",
                SheetStep::Done { .. } => "done",
            };
            if out.last() != Some(&k) || k != "wait" {
                out.push(k);
            }
        }
        out
    }

    fn yes(s: &SheetStep, f: &mut SheetFacts) {
        match s {
            SheetStep::Freeze => f.frozen = Some(true),
            SheetStep::Move { .. } => f.moved = Some(true),
            SheetStep::PassKey => f.passed = Some(true),
            SheetStep::Cover => f.covered = true,
            SheetStep::PutBack => f.put_back = true,
            SheetStep::Unfreeze => f.unfrozen = true,
            _ => {}
        }
    }

    #[test]
    fn a_sheet_freeze_move_pass_wait_cover_then_unfreeze_once_drawn() {
        let mut run = SheetRun::new(Some(650.0), EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            // (Its sheet seen 0.1 s after the key; its backdrop drawn a frame after it's told.)
            if f.passed == Some(true) && f.now >= 0.1 {
                f.sheet = true;
                f.hole = true;
            }
            if f.covered && matches!(s, SheetStep::Wait { .. }) {
                f.drawn = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "move", "pass", "wait", "cover", "wait", "unfreeze", "done"]);
        assert_eq!(steps[1], SheetStep::Move { x: 650.0 });
        assert_eq!(*steps.last().unwrap(), SheetStep::Done { sheet: true, moved: true });
        assert!(run.is_done());
    }

    #[test]
    fn its_sheet_seen_at_once_is_covered_without_waiting_and_a_window_on_its_pane_isnt_moved() {
        let mut run = SheetRun::new(None, EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if f.passed == Some(true) {
                f.sheet = true;
                f.hole = true;
            }
            if f.covered {
                f.drawn = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "pass", "cover", "unfreeze", "done"]);
        assert_eq!(*steps.last().unwrap(), SheetStep::Done { sheet: true, moved: false });
    }

    #[test]
    fn no_sheet_by_the_cap_puts_the_window_back_then_unfreezes_nothing_else() {
        let mut run = SheetRun::new(Some(650.0), EVERY);
        let steps = drive(&mut run, yes);
        assert_eq!(kinds(&steps), ["freeze", "move", "pass", "wait", "putBack", "unfreeze", "done"]);
        assert_eq!(*steps.last().unwrap(), SheetStep::Done { sheet: false, moved: false });
        // (The cap is SHEET_WAIT after the key: every wait's `until` the cap.)
        let caps: Vec<f64> = steps
            .iter()
            .filter_map(|s| if let SheetStep::Wait { until, .. } = s { Some(*until) } else { None })
            .collect();
        assert!(caps.iter().all(|u| (*u - SHEET_WAIT).abs() < 1e-9), "{caps:?}");
        // (Not moved: nothing to put back.)
        let mut run = SheetRun::new(None, EVERY);
        assert_eq!(kinds(&drive(&mut run, yes)), ["freeze", "pass", "wait", "unfreeze", "done"]);
    }

    #[test]
    fn a_backdrop_never_said_drawn_is_released_at_its_cap() {
        let mut run = SheetRun::new(None, EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if f.passed == Some(true) {
                f.sheet = true;
                f.hole = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "pass", "cover", "wait", "unfreeze", "done"]);
        let until = steps.iter().find_map(|s| if let SheetStep::Wait { until, .. } = s { Some(*until) } else { None });
        assert!(until.is_some_and(|u| (u - DRAWN_WAIT).abs() < 1e-9), "{until:?}");
    }

    #[test]
    fn refusals_neither_stop_the_key_nor_leave_the_screen_frozen() {
        // (Not frozen: the rest all the same, nothing released.)
        let mut run = SheetRun::new(Some(650.0), EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if matches!(s, SheetStep::Freeze) {
                f.frozen = Some(false);
            }
            if f.passed == Some(true) {
                f.sheet = true;
                f.hole = true;
            }
            if f.covered {
                f.drawn = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "move", "pass", "cover", "done"]);
        // (Not moved: the key passed all the same, nothing to put back.)
        let mut run = SheetRun::new(Some(650.0), EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if matches!(s, SheetStep::Move { .. }) {
                f.moved = Some(false);
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "move", "pass", "wait", "unfreeze", "done"]);
        // (The key not passed: put back and released at once, never waited for.)
        let mut run = SheetRun::new(Some(650.0), EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if matches!(s, SheetStep::PassKey) {
                f.passed = Some(false);
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "move", "pass", "putBack", "unfreeze", "done"]);
        assert_eq!(*steps.last().unwrap(), SheetStep::Done { sheet: false, moved: false });
    }

    #[test]
    fn a_run_asked_again_after_its_end_stays_done() {
        let mut run = SheetRun::new(None, EVERY);
        let _ = drive(&mut run, yes);
        assert!(run.is_done());
        assert!(matches!(run.next(&SheetFacts::default()), SheetStep::Done { .. }));
    }

    #[test]
    fn its_sheet_seen_its_box_waited_for_under_the_freeze_then_covered_or_at_the_cap() {
        // (Its sheet seen at once, its box read 0.1 s later: one wait, then the cover, the screen frozen all along.)
        let mut run = SheetRun::new(None, EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if f.passed == Some(true) {
                f.sheet = true;
            }
            if f.sheet && f.now >= 0.1 {
                f.hole = true;
            }
            if f.covered {
                f.drawn = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "pass", "wait", "cover", "unfreeze", "done"]);
        let until = steps.iter().find_map(|s| if let SheetStep::Wait { until, .. } = s { Some(*until) } else { None });
        assert!(until.is_some_and(|u| (u - HOLE_WAIT).abs() < 1e-9), "the box's wait capped at HOLE_WAIT: {until:?}");
        // (Its box never read: covered at the cap all the same; the chrome rules then draw the bar, never a blind backdrop.)
        let mut run = SheetRun::new(None, EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if f.passed == Some(true) {
                f.sheet = true;
            }
            if f.covered {
                f.drawn = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "pass", "wait", "cover", "unfreeze", "done"]);
        assert_eq!(*steps.last().unwrap(), SheetStep::Done { sheet: true, moved: false });
    }

    #[test]
    fn a_sheet_kept_inside_the_page_area_slid_just_enough_or_centred_when_wider() {
        let area = [270.0, 41.0, 1234.0, 933.0];
        // (The real screen: Print 780 wide centred on a 613-wide pane at the page area's left, 84 pt under the sidebar.)
        assert_eq!(sheet_shift([186.0, 197.0, 780.0, 623.0], area, 1.0), Some(84.0));
        // (Past the right edge: slid left.)
        assert_eq!(sheet_shift([900.0, 197.0, 780.0, 623.0], area, 1.0), Some(-176.0));
        // (Inside, or within the tolerance: none.)
        assert_eq!(sheet_shift([400.0, 197.0, 780.0, 623.0], area, 1.0), None);
        assert_eq!(sheet_shift([269.5, 197.0, 780.0, 623.0], area, 1.0), None);
        // (Wider than the page area: centred on it.)
        assert_eq!(sheet_shift([0.0, 197.0, 1300.0, 623.0], area, 1.0), Some(237.0));
        assert_eq!(sheet_shift([f64::NAN, 0.0, 1.0, 1.0], area, 1.0), None);
    }

    #[test]
    fn its_sheet_past_the_page_area_slid_under_the_freeze_before_its_cover() {
        let mut run = SheetRun::new(None, EVERY);
        let steps = drive(&mut run, |s, f| {
            yes(s, f);
            if f.passed == Some(true) {
                f.sheet = true;
                f.hole = true;
                if f.shifted.is_none() {
                    f.shift = Some(84.0);
                }
            }
            if let SheetStep::Shift { .. } = s {
                f.shifted = Some(true);
                f.shift = None;
            }
            if f.covered {
                f.drawn = true;
            }
        });
        assert_eq!(kinds(&steps), ["freeze", "pass", "shift", "cover", "unfreeze", "done"]);
        assert_eq!(steps[2], SheetStep::Shift { dx: 84.0 });
        assert_eq!(
            *steps.last().unwrap(),
            SheetStep::Done { sheet: true, moved: true },
            "slid: put back once it's gone"
        );
    }
}
