# A theme switch's card edge: no line of the new theme over the old, whole points, the window sized before the card moves (`fix/theme-card-edge`, 2026-12-11)

Tirth (2026-12-11): going from a space of one theme to a space of another, the new space's border and corner showed on
top of the old space's before the page had taken its new size ("I noticed it on the right top border but it might be
happening on each side"), and a pixel or two at the top right shifted in another colour. He asked for it fixed for
every side and every theme.

**What the screen showed (full-resolution captures of both directions, liquid-glass ↔ Arcadia, the hosted Safari
window's bounds polled alongside):**
- **A white hairline with the new corner radius.** `readCard` reads a border that isn't drawn (width 0) as its
  `currentColor`: Arcadia's text colour, near white. `mixLook` blended liquid-glass's edge toward it, and WebKit draws a
  border thinner than a pixel as one device pixel. The result was a 1 px near-white line with Arcadia's radius on every
  side, fading in over ~0.3 s and gone with the frame (right edge: 9a9ba3 → f1f0ff, then 232238).
- **A dark strip inside the new card's edge, for a frame.** As the card's motion began, Safari was resized to the size
  it keeps while the card moves (the larger of the two page areas, margin-core page_area.rs `kept`) with the first moved
  frame, 12 ms before it moved. WebKit draws its page a frame or two after its window takes a new size, so for a frame
  Safari's window background (1e1e1e) showed inside the card, then the page laid out again (a ~10 pt content jump).
  The page's own report of the first frame couldn't start it: its page area hadn't changed (MarginWindow `setPageRect`
  ignores a rect it already has).
- **The page stepping against the card edge.** Windows are placed at whole points; the card moved by fractions, so in
  the spring's tail the page jumped 1-2 pt against the card's edge.
- **A late resize when the card shrinks.** The window kept the larger size until ~200 ms after the card had stopped (the
  follow ended only after the circle), then was resized under the new card and its content laid out again there.

**Decided:**
- A side's colour mixes only between borders that are drawn. A side only the old theme draws fades out in its own
  colour, one only the new theme draws fades in in its own, one neither draws is transparent. No undrawn colour is ever
  read (space-switch-motion.ts `mixLook`).
- The card's in-between edges are whole points (`mixLook`'s box; `mixLayout`'s insets rounded so its hole is exactly the
  card's box), its two ends exact. The window, placed at whole points, then moves with the card edge.
- A follow with a kept size takes it as it begins (margin-core `sidebar_resizing`: the page area where it is, at the size
  kept, no frame of the page's needed). The card holds its first frame until the window has had it, four display frames
  when the window grows (overlay.ts movingSwap `settle`, 2 × two animation frames, each capped at 100 ms), before the
  circle and the motion. Not under Windows' covered route's band, whose strip off the size kept isn't known there: its
  first frame comes as before.
- The follow ends, and the window is placed at its own page area, as soon as the card stands at its final place
  (`placeNow`), not after the circle.

The settle is a bounded count of frames, not an event: during a follow the app sends no "drawn at its new size" (WebKit's
commit can't be seen from outside Safari). Measured with it: the window resized 48 ms before the card moved, and no
dark frame in either direction. No hairline on any side. No content shift after the card stopped. On a shrink, the
window resized 35 ms after the card reached its place.

Tests: tests/space-switch-motion.test.ts (the colours, whole points, the hole equal to the card),
tests/theme/space-switch-motion.test.ts (the card held at its first frame while it settles, no circle; a failing settle
holds nothing), margin-core `a_follow_with_a_size_kept_takes_it_as_it_begins_before_any_frame_moves`.
