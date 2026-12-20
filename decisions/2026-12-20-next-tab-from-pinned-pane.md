# Next/previous tab from a split whose pane is also a pin

**Date:** 2026-12-20

⌘⌥↓/↑ (next/previous tab) did nothing visible when the split shown had a pinned tab as one of its panes. `cycleTab` found the pin's row first, went on to the split's row, and the split's row lands on its last-used pane: the same tab, so the split was laid out again and stayed. Going up wrapped onto it the same way.

Now, when the tab in front is a pane of a split, the split's row is the one stepped from (it's what's shown), and any row that would land back in it (a pin of one of its panes, or the split itself) is passed over. A split alone still stays put. Coming to the split from another row, the pin's row is the step that shows it, as before.
