//! Margin's window's page saying it has drawn what it was told (`fix/split-smooth`, 2026-11-30): a switch between
//! layouts runs under one freeze of the screen, and the freeze must outlast the page's own drawing of the new holes, or
//! the frame after it still shows the layout before (Tirth, 2026-11-30: "it shows me the space of the last split tab
//! for a brief time"). The window's pushes that change what the page area shows (its card's state, the hosted windows'
//! frames, the page hosted or sliding, the panes' minimums, a pane's loader or failure) each carry a number, one more
//! than the last (`tag`); the page, once the frame with the highest number it applied is on its way (two animation
//! frames, host-app.ts `drawnAfter`), says that number (`said`), at most once a frame and only after such a push. A
//! switch waits until the page's word reaches the last number given when it ends (`mark`, `through`), at most the
//! host's `LAYOUT_DRAWN_WAIT` (host/layout_run.rs).

/// The numbers given to a window's layout pushes, and the last one its page said it drew.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Drawn {
    sent: u64,
    drawn: u64,
}

impl Drawn {
    /// A layout push's number: one more than the last.
    pub fn tag(&mut self) -> u64 {
        self.sent += 1;
        self.sent
    }

    /// The last number given (0: none yet): what a switch that ends now waits for.
    pub fn mark(&self) -> u64 {
        self.sent
    }

    /// The last number the page said it drew.
    pub fn drawn(&self) -> u64 {
        self.drawn
    }

    /// The page's word that it drew everything up to `seq`: taken only for a number given (never ahead of the pushes,
    /// never below 1) and never back; the number drawn after it, None if it wasn't one.
    pub fn said(&mut self, seq: i64) -> Option<u64> {
        let seq = u64::try_from(seq).ok().filter(|s| *s >= 1 && *s <= self.sent)?;
        self.drawn = self.drawn.max(seq);
        Some(self.drawn)
    }

    /// Whether the page has drawn everything up to `mark`.
    pub fn through(&self, mark: u64) -> bool {
        self.drawn >= mark
    }

    /// A push's JSON with its number (`{"seq":n,…}`), the number taken; None, nothing taken: not a JSON object with a
    /// field (sent as it is, untagged).
    pub fn tagged(&mut self, json: &str) -> Option<String> {
        let rest = json.strip_prefix('{')?;
        if rest.trim_start().starts_with('}') || !json.ends_with('}') {
            return None;
        }
        let seq = self.tag();
        Some(format!("{{\"seq\":{seq},{rest}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_push_numbered_one_more_than_the_last() {
        let mut d = Drawn::default();
        assert_eq!(d.mark(), 0, "none given yet");
        assert_eq!(
            d.tagged(r#"{"type":"hostedFrames","frames":[]}"#).as_deref(),
            Some(r#"{"seq":1,"type":"hostedFrames","frames":[]}"#)
        );
        assert_eq!(
            d.tagged(r#"{"type":"pageMin","width":null}"#).as_deref(),
            Some(r#"{"seq":2,"type":"pageMin","width":null}"#)
        );
        assert_eq!(d.mark(), 2);
        let seq = serde_json::from_str::<serde_json::Value>(&d.tagged(r#"{"type":"x"}"#).unwrap()).unwrap();
        assert_eq!(seq["seq"], 3, "still JSON: {seq}");
        assert_eq!(seq["type"], "x");
    }

    #[test]
    fn not_an_object_with_a_field_sent_as_it_is_nothing_taken() {
        let mut d = Drawn::default();
        for bad in ["{}", "{ }", "[1]", "null", "", "{\"a\":1"] {
            assert_eq!(d.tagged(bad), None, "{bad:?}");
        }
        assert_eq!(d.mark(), 0);
    }

    #[test]
    fn the_pages_word_taken_only_for_a_number_given_and_never_back() {
        let mut d = Drawn::default();
        assert_eq!(d.said(1), None, "nothing given yet");
        d.tag();
        d.tag();
        d.tag();
        assert!(!d.through(3));
        assert_eq!(d.said(2), Some(2));
        assert!(d.through(2) && !d.through(3), "drawn up to 2");
        assert_eq!(d.said(1), Some(2), "an older word never takes it back");
        assert_eq!(d.said(4), None, "ahead of the pushes: not taken");
        assert_eq!(d.said(0), None);
        assert_eq!(d.said(-3), None);
        assert_eq!(d.drawn(), 2);
        assert_eq!(d.said(3), Some(3));
        assert!(d.through(d.mark()), "everything given drawn");
        assert!(d.through(0), "nothing to wait for before the first push");
    }
}
