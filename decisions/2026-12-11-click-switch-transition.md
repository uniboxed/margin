# A click's or a key's switch between spaces takes the transition chosen, never a swipe's fade (`fix/arcadia-switch-effect`, 2026-12-11)

Seen 2026-12-11, after the swipe work (decisions/2026-12-11-swipe-ends-at-once.md): switching between spaces only faded; the
transition chosen in Settings (cloth) no longer played.

**Found (from the log, then a line added for each reveal the page asks of the app, ThemeCover `reveal asked`):** a switch by
a click or a key slides the sidebar (ui/behaviors/swipe.ts `slideTo`, every built-in theme). That slide
runs the swipe's settle, which told the page "a swipe switched to this space" (`m-swipe-switch`). The page then took the
switch for a swipe's whenever the slide had landed before the new theme came: its 0.2 s fade instead of the
transition chosen. It's a race, so it hit some themes every time: every switch to an Arcadia space (its package the
largest) faded, while switches to Neubrutalism or Pixel played cloth.

**Decided:** only a swipe tells its switch (`switched` says nothing for a slide of `slideTo`'s). A click's slide the
fingers catch mid-way becomes a swipe's from there (`catchSettle`), and is told. Swipes keep their 0.2 s fade, as decided
before. ThemeCover now logs each reveal the page asks for (its style and time), so the next such question is answered
from the log alone.

Checked on a real Mac: switches to Arcadia by `space.switch` (a click's path) now ask for cloth like the rest; swipes still
ask for the fade. Tests: tests/theme/arcadia.test.ts (a click's slide never told as a swipe's switch; a swipe's told).
