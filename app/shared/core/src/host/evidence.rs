//! The counting of reads that say a hosted window isn't where it should be (off screen, or seen while it's parked), the
//! same on every OS. The shell reads; these say what its reads mean.
//!
//! A read can miss mid-transition on the Mac (a Space's change, a window ordered in late), so a window is taken for off
//! screen only at the second read in a row (`reconciler::OFF_SCREEN_AFTER`). A shell whose reads are final (Windows: no
//! transitions to wait out) says so (`reads_final`): one read counts as all of them.

use super::reconciler::{OFF_SCREEN_AFTER, STRAY_AFTER};

/// What a read says of the shown window in Margin's place at rest (`noteOffScreen`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct OffScreenRead {
    /// Margin's place read at rest (the Mac: its Space current, the screen list steady; the screen not away, Margin
    /// not hidden), with the window in it. False: nothing counted.
    pub at_rest: bool,
    /// The window is in the OS's on-screen list.
    pub listed: bool,
    /// Its own read says it's on screen and drawn.
    pub own_on_screen: bool,
    /// Minimized by the person (left as it is, never counted).
    pub minimized: bool,
}

/// The off-screen count after a read (the reconciler brings it forward once it's `OFF_SCREEN_AFTER`).
pub fn off_screen_count(prev: u32, r: OffScreenRead, reads_final: bool) -> u32 {
    if !r.at_rest || r.listed || r.own_on_screen || r.minimized {
        return 0;
    }
    if reads_final { OFF_SCREEN_AFTER.max(prev) } else { prev + 1 }
}

/// The stray count after a read: a parked window seen on screen (`stray`, as the shell reads it: shown, not
/// minimized, while it should be parked) counts toward the reconciler parking it again at `STRAY_AFTER`; not seen so,
/// none.
pub fn stray_count(prev: u32, stray: bool, reads_final: bool) -> u32 {
    if !stray {
        return 0;
    }
    if reads_final { STRAY_AFTER.max(prev) } else { prev + 1 }
}

/// A window asked to move or resize, its bounds read until they're `want` (within the tolerance), or until they've
/// changed from where they were and held still for `place_settle` (the size it took: an app's own limits), at most
/// `window_place` (no change at all) (`settled`).
#[derive(Clone, Copy, Debug)]
pub struct SettleRun {
    want: crate::geometry::Rect,
    from: crate::geometry::Rect,
    last: crate::geometry::Rect,
    still: f64,
    until: f64,
    tolerance: f64,
    place_settle: f64,
    every: f64,
}

/// What the shell does now.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Settle {
    /// Read its bounds again `every` (or at its next move event), `until` at the latest.
    Wait { until: f64, every: f64 },
    /// Settled at these bounds (`want`, the size it took, or where it was at the cap).
    Done(crate::geometry::Rect),
}

impl SettleRun {
    pub fn new(
        want: crate::geometry::Rect,
        from: crate::geometry::Rect,
        now: f64,
        waits: &super::waits::Waits,
    ) -> Self {
        SettleRun {
            want,
            from,
            last: from,
            still: now,
            until: now + waits.window_place,
            tolerance: waits.tolerance,
            place_settle: waits.place_settle,
            every: waits.every,
        }
    }

    /// Its bounds read now (None: unread, the last read kept).
    pub fn next(&mut self, now: f64, bounds: Option<crate::geometry::Rect>) -> Settle {
        use super::layout::near;
        let got = bounds.unwrap_or(self.last);
        if near(&got, &self.want, self.tolerance) {
            return Settle::Done(got);
        }
        if !near(&got, &self.last, 0.5) {
            self.last = got;
            self.still = now;
        }
        if !near(&got, &self.from, 0.5) && now - self.still >= self.place_settle {
            return Settle::Done(got);
        }
        if now >= self.until {
            return Settle::Done(got);
        }
        // (The next moment it could be settled: held still `place_settle` from its last move, else the cap.)
        let held =
            if near(&got, &self.from, 0.5) { self.until } else { (self.still + self.place_settle).min(self.until) };
        Settle::Wait { until: held, every: self.every }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::Rect;

    #[test]
    fn off_screen_at_the_second_read_or_the_first_final_one() {
        let off = OffScreenRead { at_rest: true, ..OffScreenRead::default() };
        assert_eq!(off_screen_count(0, off, false), 1);
        assert_eq!(off_screen_count(1, off, false), 2);
        assert_eq!(off_screen_count(0, off, true), OFF_SCREEN_AFTER, "a final read counts as all of them");
        for r in [
            OffScreenRead { at_rest: false, ..off },
            OffScreenRead { listed: true, ..off },
            OffScreenRead { own_on_screen: true, ..off },
            OffScreenRead { minimized: true, ..off },
        ] {
            assert_eq!(off_screen_count(1, r, false), 0, "{r:?}");
            assert_eq!(off_screen_count(1, r, true), 0, "{r:?}");
        }
    }

    #[test]
    fn a_stray_at_the_second_read_or_the_first_final_one() {
        assert_eq!(stray_count(0, true, false), 1);
        assert_eq!(stray_count(1, true, false), STRAY_AFTER);
        assert_eq!(stray_count(0, true, true), STRAY_AFTER, "a final read counts as all of them");
        assert_eq!(stray_count(5, true, true), 5, "never less than it was");
        assert_eq!(stray_count(1, false, false), 0, "parked again: none");
        assert_eq!(stray_count(STRAY_AFTER, false, true), 0);
    }

    #[test]
    fn settled_at_its_frame_at_the_size_it_took_once_still_or_at_the_cap() {
        let w = super::super::waits::Waits::default();
        let from = Rect::new(0.0, 0.0, 400.0, 300.0);
        let want = Rect::new(100.0, 50.0, 800.0, 600.0);
        let mut r = SettleRun::new(want, from, 0.0, &w);
        assert_eq!(r.next(0.0, Some(from)), Settle::Wait { until: 0.6, every: 0.02 }, "not moved: the cap");
        assert_eq!(r.next(0.05, Some(want)), Settle::Done(want));
        // (Its own limits: it moved to 700×500 and held still 0.1 s.)
        let limit = Rect::new(150.0, 100.0, 700.0, 500.0);
        let mut r = SettleRun::new(want, from, 0.0, &w);
        assert_eq!(r.next(0.05, Some(limit)), Settle::Wait { until: 0.15000000000000002, every: 0.02 });
        assert_eq!(r.next(0.1, Some(limit)), Settle::Wait { until: 0.15000000000000002, every: 0.02 });
        assert_eq!(r.next(0.15000000000000002, Some(limit)), Settle::Done(limit));
        // (Never moved: where it is at the cap; unread reads keep the last.)
        let mut r = SettleRun::new(want, from, 0.0, &w);
        assert_eq!(r.next(0.3, None), Settle::Wait { until: 0.6, every: 0.02 });
        assert_eq!(r.next(0.6, Some(from)), Settle::Done(from));
    }
}
