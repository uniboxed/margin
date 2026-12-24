//! Margin's window in front of what it hosts (MarginWindowController's `keepFront`, docs/CORE-REFACTOR.md step 3 part 11):
//! how it's kept there (a raised level, or ordered right above the hosted window) and what it lets in front (another
//! app's window in its Space).
//!
//! The decisions only: the window's level and order are the OS's (the Mac's `setLevel`, `orderAbove`), carried out from
//! the answers in their order; the window levels are the OS's numbers (`raised`, `normal`), given at the start.

/// How it's kept in front (`FrontMechanism`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Mechanism {
    /// A window level one above normal, which the window server holds whatever app is active or clicked.
    #[default]
    Level,
    /// At the normal level, ordered right above the hosted window whenever something could have raised that window.
    Order,
}

/// What `keep_front` asks of the window, in this order: its level set (`Some(true)` raised, `Some(false)` normal),
/// ordered right above a window, ordered right below another app's window let in front.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct KeepFront {
    pub level: Option<bool>,
    pub above: Option<i64>,
    pub below: Option<i64>,
}

/// The front watch of one Margin window.
#[derive(Clone, Debug)]
pub struct Front {
    pub mechanism: Mechanism,
    /// The window levels, the OS's numbers.
    pub raised: i64,
    pub normal: i64,
    /// Another app's window it lets in front (a hosted app's Settings), and a window of the engine's not shown yet.
    pub yielding: Option<i64>,
    pub covering: Option<i64>,
    reorder: bool,
}

impl Default for Front {
    fn default() -> Self {
        Front { mechanism: Mechanism::Level, raised: 1, normal: 0, yielding: None, covering: None, reorder: false }
    }
}

impl Front {
    /// Started with the mechanism asked for and the OS's two levels.
    pub fn new(asked: Mechanism, raised: i64, normal: i64) -> Front {
        Front { mechanism: asked, raised, normal, ..Front::default() }
    }

    /// Another app's window let in front (`yield`), None: none any more (ordered above the hosted window again with its
    /// level). False: the same as before, nothing to do.
    pub fn set_yielding(&mut self, number: Option<i64>) -> bool {
        if number == self.yielding {
            return false;
        }
        self.yielding = number;
        if number.is_none() {
            self.reorder = true;
        }
        true
    }

    /// A window of the engine's not shown yet (`cover`). False: the same as before.
    pub fn set_covering(&mut self, number: Option<i64>) -> bool {
        if number == self.covering {
            return false;
        }
        self.covering = number;
        true
    }

    /// `keepFront`, once the caller has checked its window is open and on the current Space: in full screen and not
    /// yielding, its level raised (the level's way) or normal, ordered right above `target` (the frontmost
    /// visible host, else the hosted window, else the window it covers) by the order's way or after a yield; yielding,
    /// ordered right below the window let in front. `level` the window's level now.
    pub fn keep(&mut self, full_screen: bool, level: i64, target: Option<i64>) -> KeepFront {
        let mut out = KeepFront::default();
        let up = full_screen && self.yielding.is_none();
        let raised = up && self.mechanism == Mechanism::Level;
        let want = if raised { self.raised } else { self.normal };
        if level != want {
            out.level = Some(raised);
        }
        if up && (self.mechanism == Mechanism::Order || self.reorder) {
            out.above = target.or(self.covering);
        }
        if up {
            self.reorder = false;
        }
        out.below = self.yielding;
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kept_in_front_by_its_level_and_below_what_it_lets_in_front() {
        let mut f = Front::new(Mechanism::Level, 1, 0);
        let k = f.keep(true, 0, Some(7));
        assert_eq!(k, KeepFront { level: Some(true), above: None, below: None }, "the level's way: raised, no order");
        assert_eq!(f.keep(true, 1, Some(7)), KeepFront::default(), "raised already: nothing");
        assert!(f.set_yielding(Some(9)) && !f.set_yielding(Some(9)));
        let k = f.keep(true, 1, Some(7));
        assert_eq!(k, KeepFront { level: Some(false), above: None, below: Some(9) }, "yielding: normal, below it");
        assert!(f.set_yielding(None));
        let k = f.keep(true, 0, Some(7));
        assert_eq!(k, KeepFront { level: Some(true), above: Some(7), below: None }, "a yield over: raised, above it");
        assert_eq!(f.keep(false, 1, Some(7)).level, Some(false), "windowed: normal");
    }

    #[test]
    fn kept_in_front_by_its_order() {
        let mut f = Front::new(Mechanism::Order, 1, 0);
        assert_eq!(f.keep(true, 0, Some(7)), KeepFront { level: None, above: Some(7), below: None });
        assert!(f.set_covering(Some(8)));
        assert_eq!(f.keep(true, 0, None).above, Some(8), "nothing hosted: the window it covers");
    }
}
