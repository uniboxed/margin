# The preview card grows out of the clicked link and closes back into it, as Arc's Peek (`feat/peek-grow`, 2026-12-05)

- **Asked** (Tirth, 2026-12-05): "the same animation in peek as Arc has: when you click on a link it slowly opens the
  peek card from that link's position". Builds on the 2026-11-05 design (a placeholder grows from the link's rect, the
  real tab laid out at card size, then a crossfade; close the reverse; Reduce Motion a fade; compositor motion).
- **Arc, measured** (docs/ARC-MOTION.md "The preview card (Arc's Peek)"): static reading of Arc 1.174.3's
  `WindowExpansionAnimator` (one scale from the widths, the centre carried, a spring's progress) and three opens and
  closes recorded on the real screen and read frame by frame: a spring of response 0.245 s, damping 0.87 (0.0016 RMS),
  the card cropped from the bottom while the link is wider than its shape, the link's picture crossfading into the page
  by p ≈ 0.7, the close the same back, gone at p ≈ 0.12.
- **What Margin does:** the page's click sends the link's box in its visible viewport (content/peek.ts `linkBox`); the
  copy passes on only numbers in bounds (background/peek.ts `peekFrom`); margin-core places it in the window that showed
  the page and gives it in the page area's points (card.rs `link_box`: one copy of the rule, every number checked again)
  with the card's `peek` push (`from`, and `growing` while it waits). The shared UI plays the theme's card box
  (`m-preview-card`) as one Web Animation of sampled keyframes (ui/card-motion.ts: Arc's spring, scale, crop; an opacity
  of 1 − (1 − p)³ for the link's picture Margin can't take), the page area dimmed whole meanwhile (`preview.morphing`),
  then says `peek.grown` once the card is within 0.2% of its place for good (about 200 ms in). The core shows the card's
  tab in its parked window at once (its page loads during the grow) and puts the window in place only after that word
  (CARD_GROW_WAIT 1.2 s at most, a safety net); the card's cover then fades out over it in 100 ms. A person's close (the
  app's `peek: null` with `into`) covers the page at once, holds the card (a running animation: on the real screen
  WebKit played the theme's own close on the compositor over a finished animation's fill, and the held card faded) until
  the app says its window is gone (`{ type: peek, gone: true }`, after the layout without the card; 400 ms at most), then
  plays back into the link. (Margin.app's `hostedFrames` was tried first for that: it drops the card when the layout is
  asked, about 40 ms before the window is out of sight.)
- **Why the window waits:** a native window can't be scaled per frame; placed at once it would show beside a card still
  on its way (the card's final box is uncovered while it's small). Waiting costs the warm open the window's placing
  after the grow (tens of ms) under the full-size placeholder; the page itself loads during the grow.
- **Checked on the real screen** (docs/PEEK-SPLIT.md §2): the grow's frames as Arc's, the page shown whole in one frame
  once the window is in place, the close held with the page never seen, then into the link.
- **Kept as before:** Quick Tab, a card shown again with its opener, hidden with its opener, Expand, a theme without
  `m-preview-card`, and Reduce Motion use the 150 ms fade and scale. A click inside the card replaces its page in place
  (no grow) and it still closes into the first link. The card's state row keeps its 11 cells (the Mac reads exactly those); `from` and `growing` live
  in the core only.
- **Themes:** all five built-ins and Margin's default card have `m-preview-card`, the `morphing` full-cover dim and the
  `ready` crossfade (themes/README.md "Out of the clicked link"). Arcadia's theme.css is now 12 bytes under the
  sanitizer's 256 KB limit for a theme's CSS: its next addition needs room made first.
