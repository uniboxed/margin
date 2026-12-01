//! The evidence that a host is shown where it should be, and the counting of reads that say it isn't (HostEngine
//! `revealNow`, `settled`, `noteOffScreen`, `noteOffPage`, `lookOnScreen`, `pollPending`), the same on every OS. The
//! shell reads; these say what its reads mean.
//!
//! A read can miss mid-transition on the Mac (a Space's change, a window ordered in late), so a window is taken for off
//! screen or off its page only at the second read in a row (`reconciler::OFF_SCREEN_AFTER`, `OFF_PAGE_AFTER`). A shell
//! whose reads are final (Windows: no transitions to wait out) says so (`reads_final`): one read counts as all of them.

use super::reconciler::{OFF_PAGE_AFTER, OFF_SCREEN_AFTER, STRAY_AFTER};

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

/// What a read says of a shown window's place against its page area (`noteOffPage`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct OffPageRead {
    /// Read where it should be (its place current and at rest, the late watch after its show over, placed for the page
    /// area it's at now, its bounds read). False: nothing counted.
    pub readable: bool,
    /// Its bounds are at the frame it was placed at (within the tolerance).
    pub at_frame: bool,
}

/// The off-page count after a read (the reconciler places it again once it's `OFF_PAGE_AFTER`).
pub fn off_page_count(prev: u32, r: OffPageRead, reads_final: bool) -> u32 {
    if !r.readable || r.at_frame {
        return 0;
    }
    if reads_final { OFF_PAGE_AFTER.max(prev) } else { prev + 1 }
}

/// What a look says of a visible host's window against Margin's window (`lookOnScreen`, and each other visible host's).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ScreenLook {
    /// A window-mode window in Margin's place at rest with Margin's window on screen: nothing to count.
    pub window_mode_at_rest: bool,
    /// Something to look at: the host is there, not gone, read (its unread count zero), the screen list read.
    pub readable: bool,
    /// Margin's window, and the host's, are on screen by that list.
    pub margin_on: bool,
    pub host_on: bool,
    /// The host's own read says it's on screen and drawn.
    pub own_on_screen: bool,
    /// Within the late watch after it was shown (or made visible).
    pub fresh: bool,
}

/// The look's count after it, and whether to bring the window back on screen now (the count starts over then). Off at
/// two looks in a row; while Margin's window is on screen, only within the late watch (after it, the reconciler's).
pub fn back_on_screen(prev: u32, l: ScreenLook, reads_final: bool) -> (u32, bool) {
    if l.window_mode_at_rest || !l.readable || (l.margin_on && l.host_on) || (l.margin_on && l.own_on_screen) {
        return (0, false);
    }
    let n = if reads_final { OFF_SCREEN_AFTER.max(prev + 1) } else { prev + 1 };
    if n >= OFF_SCREEN_AFTER && (!l.margin_on || l.fresh) { (0, true) } else { (n, false) }
}

/// What's read of a window being shown (`revealNow`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct RevealRead {
    /// Revealing as soon as it's in place is on (the Mac's `revealEarly`).
    pub early: bool,
    /// Made ready out of sight (never revealed: covered, then parked).
    pub preparing: bool,
    /// A browser's window that's revealed only once its own sidebar is settled.
    pub later: bool,
    /// Already revealed.
    pub revealed: bool,
    /// In Margin's place, Margin's place current, its bounds at its frame.
    pub in_place: bool,
}

/// Whether Margin's window opens onto it now (the loader off, the hosted window told).
pub fn reveal_now(r: RevealRead) -> bool {
    r.early && !r.preparing && !r.later && !r.revealed && r.in_place
}

/// Something not settled the poll should come back for soon (`pollPending`: every 0.25 s until it is).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Pending {
    /// An operation running or queued, a drag, a reconcile queued, a window being made ready, Margin quitting.
    pub busy: bool,
    /// Something finishing outside: an exit asked for, a window woken, windows or desktops left to tidy.
    pub finishing: bool,
    /// Within the late watch after a show.
    pub late_watch: bool,
    /// A host with a read to confirm: unread, strayed, off screen, off page, gone, or being prepared.
    pub to_confirm: bool,
}

pub fn pending(p: Pending) -> bool {
    p.busy || p.finishing || p.late_watch || p.to_confirm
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
    fn off_page_at_the_second_read_or_the_first_final_one() {
        let off = OffPageRead { readable: true, at_frame: false };
        assert_eq!(off_page_count(0, off, false), 1);
        assert_eq!(off_page_count(1, off, false), 2);
        assert_eq!(off_page_count(0, off, true), OFF_PAGE_AFTER);
        assert_eq!(off_page_count(1, OffPageRead { at_frame: true, ..off }, false), 0);
        assert_eq!(off_page_count(1, OffPageRead { readable: false, ..off }, false), 0);
    }

    #[test]
    fn brought_back_on_screen_at_two_looks_with_margin_on_screen_only_while_fresh() {
        let off = ScreenLook { readable: true, ..ScreenLook::default() };
        assert_eq!(back_on_screen(0, off, false), (1, false));
        assert_eq!(back_on_screen(1, off, false), (0, true), "Margin's window off too: at the second look");
        let margin_on = ScreenLook { margin_on: true, ..off };
        assert_eq!(
            back_on_screen(1, margin_on, false),
            (2, false),
            "Margin on screen, after the late watch: the reconciler's"
        );
        assert_eq!(back_on_screen(1, ScreenLook { fresh: true, ..margin_on }, false), (0, true));
        assert_eq!(back_on_screen(0, off, true), (0, true), "a final look acts at once");
        for l in [
            ScreenLook { window_mode_at_rest: true, ..off },
            ScreenLook { readable: false, ..off },
            ScreenLook { margin_on: true, host_on: true, ..off },
            ScreenLook { margin_on: true, own_on_screen: true, ..off },
        ] {
            assert_eq!(back_on_screen(1, l, false), (0, false), "{l:?}");
        }
        assert_eq!(
            back_on_screen(1, ScreenLook { own_on_screen: true, ..off }, false),
            (0, true),
            "its own read without Margin's window: still off"
        );
    }

    #[test]
    fn revealed_once_in_place_never_out_of_sight_or_twice() {
        let ready = RevealRead { early: true, in_place: true, ..RevealRead::default() };
        assert!(reveal_now(ready));
        for r in [
            RevealRead { early: false, ..ready },
            RevealRead { preparing: true, ..ready },
            RevealRead { later: true, ..ready },
            RevealRead { revealed: true, ..ready },
            RevealRead { in_place: false, ..ready },
        ] {
            assert!(!reveal_now(r), "{r:?}");
        }
    }

    #[test]
    fn the_poll_comes_back_soon_while_anything_is_unsettled() {
        assert!(!pending(Pending::default()));
        for p in [
            Pending { busy: true, ..Pending::default() },
            Pending { finishing: true, ..Pending::default() },
            Pending { late_watch: true, ..Pending::default() },
            Pending { to_confirm: true, ..Pending::default() },
        ] {
            assert!(pending(p), "{p:?}");
        }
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
