# A click's or a key's switch between spaces takes the transition chosen, never a swipe's fade (`fix/arcadia-switch-effect`, 2026-12-11)

Tirth (2026-12-11): after the Dia swipe work (decisions/2026-12-11-swipe-like-dia.md), switching between spaces
"just fades now"; his transition (cloth, chosen in Settings) no longer played.

**Found (his log, then a line added for each reveal the page asks of the app, ThemeCover `reveal asked`):** a switch by
a click or a key slides the sidebar as Arc does (ui/behaviors/swipe.ts `slideTo`, every built-in theme). That slide
runs the swipe's settle, which told the page "a swipe switched to this space" (`m-swipe-switch`). The page then took the
switch for a swipe's whenever the slide had landed before the new theme came: Dia's 0.2 s fade instead of the
transition chosen. It's a race, so it hit some themes every time: every switch to an Arcadia space (its package the
largest) faded, while switches to Neubrutalism or Pixel played cloth.

**Decided:** only a swipe tells its switch (`switched` says nothing for a slide of `slideTo`'s). A click's slide the
fingers catch mid-way becomes a swipe's from there (`catchSettle`), and is told. Swipes keep Dia's fade, as decided
before. ThemeCover now logs each reveal the page asks for (its style and time), so the next such question is answered
from the log alone.

Checked on his Mac: switches to Arcadia by `space.switch` (a click's path) now ask for cloth like the rest; swipes still
ask for the fade. Tests: tests/theme/arcadia.test.ts (a click's slide never told as a swipe's switch; a swipe's told).
