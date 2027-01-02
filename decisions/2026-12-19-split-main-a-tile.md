# A split laid out before its main is open opens its main alone first, as a tile; main in window mode tucks its toolbar (`feat/arcadia-library`, 2026-12-19)

**What was seen (the real Mac, macOS 27.3, 02:53).** A split restored at launch showed its first item's Safari window
in window mode, Safari's toolbar in sight. Its open failed once and was retried, and the retry laid the split's second
item out as main at the right half, also in window mode. The log: main was never offered to the full-screen group.
The group takes a host only on a lone show (`tryDirect` declines while a layout of several hosts runs), and a split
restored at launch is laid out with its main not open yet. Main's process placement then failed: that Safari was
started with Margin, a regular app with a Dock icon, and the hosting lab found that a regular app's assignment
reports success but doesn't move its window (tools/hosting-lab/README.md). Margin quit that Safari and relaunched it
before the layout went on.

**Decided.**
- **Main first.** `applyLayout` with the group, a pane among its extras and its main not open yet (and at most one
  host visible, as a lone show) opens main alone first (`openNow`, outside any layout). Main is admitted into the group
  as any first show is: a tile, no toolbar. The split is then laid out around it, as a split added to a main already
  shown is. Its result is the split's.
- **Main in window mode** (a fallback, its admission declined) tucks its toolbar under Margin's window as a pane does
  (`tucksToolbar`; decisions/2026-12-19-pane-toolbar-covered.md). The band is said for it too (`sayBand`'s `main`), and
  each layout and each lone show or open says the band before and after placing, so a strip that came or went with the
  placing is followed at once.
- **Never above the content area's top.** A tucked window's frame starts no higher than Margin's content area's top
  (`HostLayout.underBar`'s `top`). macOS keeps a window's top at or below it: a pane asked at y 22 went to 34, and a
  frame it won't take is a failed place. The toolbar's rest lies under the strip.

**Checked.** host-tests "split laid out before its main is open…" (main a tile, the pane in window mode, no ordinary
result for main, the note said once), "main in window mode (a fallback)…" (band 52 said, the window under the bar from
the content area's top), and the split-pane test with the new `top`.

**Left open.** A Safari started by Margin itself with a Dock icon still can't be placed by process placement; the
relaunch covers it.
