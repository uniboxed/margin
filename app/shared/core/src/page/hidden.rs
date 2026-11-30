//! A Margin window's page while its window is hidden (DECISIONS.md "Hidden Margin windows let go of their drawing"):
//! not visible on any display for `PAGE_OUT_AFTER` (another Space or desktop in front, the display asleep or locked,
//! a window over all of it), its page is taken out of its window, kept and still running (pushes reach it, its state
//! stays current), and the OS's web engine lets go of what it drew. Put back as soon as the window is visible again,
//! and before anything that needs it in its window. The Mac: its WKWebView out of the panel; Windows: its WebView2's
//! own suspension (the mechanism the shell's own).

/// Hidden this long, a Margin window's page is taken out (the person's setting may turn it off: never).
pub const PAGE_OUT_AFTER: f64 = 30.0;

/// What a change of its window's visibility (or its page drawn) does.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum HiddenStep {
    /// Visible: its page back in at once (nothing if it's in).
    PageIn,
    /// Hidden: taken out `after` seconds later, if `may_take_out` still says so then.
    OutLater(f64),
    /// Nothing: already out, its window closed, or never taken out (`after` none).
    Nothing,
}

/// Its window's visibility changed: `visible` the window server's word; `out` whether its page is out now.
pub fn visibility_changed(visible: bool, out: bool, closed: bool, after: Option<f64>) -> HiddenStep {
    if visible {
        return HiddenStep::PageIn;
    }
    match after {
        Some(a) if !closed && !out => HiddenStep::OutLater(a),
        _ => HiddenStep::Nothing,
    }
}

/// What's true of the window when its wait is over.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct OutFacts {
    pub closed: bool,
    pub out: bool,
    /// Its page drawn once (never taken out before).
    pub ready: bool,
    pub visible: bool,
    /// A field of Margin's has the keys, or the page asked for the keyboard.
    pub has_keys: bool,
    pub wants_keyboard: bool,
    /// The sidebar's edge being dragged.
    pub resizing: bool,
}

/// Whether its page is taken out now (its wait over).
pub fn may_take_out(f: OutFacts) -> bool {
    !f.closed && !f.out && f.ready && !f.visible && !f.has_keys && !f.wants_keyboard && !f.resizing
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn visible_back_in_hidden_out_later_unless_out_closed_or_never() {
        assert_eq!(visibility_changed(true, true, false, Some(30.0)), HiddenStep::PageIn);
        assert_eq!(visibility_changed(true, false, true, None), HiddenStep::PageIn);
        assert_eq!(visibility_changed(false, false, false, Some(30.0)), HiddenStep::OutLater(30.0));
        assert_eq!(visibility_changed(false, true, false, Some(30.0)), HiddenStep::Nothing);
        assert_eq!(visibility_changed(false, false, true, Some(30.0)), HiddenStep::Nothing);
        assert_eq!(visibility_changed(false, false, false, None), HiddenStep::Nothing);
    }

    #[test]
    fn taken_out_only_drawn_hidden_and_with_nothing_needing_it() {
        let hidden = OutFacts { ready: true, ..OutFacts::default() };
        assert!(may_take_out(hidden));
        for f in [
            OutFacts { closed: true, ..hidden },
            OutFacts { out: true, ..hidden },
            OutFacts { ready: false, ..hidden },
            OutFacts { visible: true, ..hidden },
            OutFacts { has_keys: true, ..hidden },
            OutFacts { wants_keyboard: true, ..hidden },
            OutFacts { resizing: true, ..hidden },
        ] {
            assert!(!may_take_out(f), "{f:?}");
        }
    }
}
