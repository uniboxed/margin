# A mouse's wheel scrolls a web page: the no-bounce rule stands aside for a mouse, seen by what the page does (`feat/arcadia-library`, 2026-12-24)

**The fault** (macOS 27.3, Safari 27.3, in earlier builds too): a mouse's wheel didn't scroll a web page in Margin; a
trackpad did. WebKit drops every wheel event without a phase, which is every mouse's, for a page whose root has
`overscroll-behavior-y: none` or `contain` **and** which has a wheel listener that may cancel. The page's scripts hear the
events, the page stays where it is; a box that scrolls inside it does scroll. Margin's guard (`shared/gestures.ts`) puts both
on every page: the rule against the bounce and Safari's pull to refresh, the listener against Safari's own swipe.

**Measured in a plain web view** with a mouse's events (lines, and pixels with no phase, as a smooth mouse sends) and a
trackpad's:

| The page | Mouse | Trackpad |
|---|---|---|
| rule `none`, no listener or a passive one | scrolls | scrolls, no bounce |
| rule `none`, Margin's listener or the site's own | **dead** | scrolls, no bounce |
| the site's own `none`, Margin's listener | **dead**, also once that listener is taken off again | scrolls, no bounce |
| rule `auto !important`, either listener, either site | scrolls | scrolls, bounces |

**Decided:** with a mouse the rule is `auto` instead of `none`; nothing else changes (the listener, Margin's swipe and its
pull to refresh stay). A mouse makes no bounce, so nothing is lost.

- **Which of the two it is** no page is told, and a smooth mouse's steps can't be told from a trackpad's by their numbers. So
  it's seen by what happens (`shared/mouse-wheel.ts`): the rule on and the page stays where it is for 120 ms though the
  wheel should have moved it: a mouse. The rule off and the page is past its top or bottom, where a mouse never takes it
  (measured: exactly at the end, always): a trackpad.
- **Remembered** for every page (`storage.local` `mouseWheel`, by the background, once the page has moved): open pages
  change over as it's stored, new ones start with it. Going from one device to the other costs a turn of the wheel of
  about a tenth of a second, or a few pixels of bounce, once; not once per page.
- **Never taken for a mouse:** a page that cancels the wheel, is at its end, locked behind a dialog, magnified or in full
  screen, a box under the pointer that scrolls or keeps the wheel to itself, and a page too busy to have heard where it is
  (40 swipes over pages blocked for 90 to 900 ms at a time: none). Wrong all the same, a page bounces once and is right again.
- **What it costs:** one look at the page per turn of the wheel, none per event after it with a trackpad; with a mouse,
  where the page is, at most every 40 ms while it turns.

**Not taken:** starting Margin's Safari with its own swipe off (`-AppleEnableSwipeNavigateWithScrolls NO`), so that no
listener is needed: a site with a listener of its own stays dead. A word from Margin.app, which could read the phases: it
sees no wheel over a page without an event tap for each one.

**Left:** back from a mouse to a trackpad, WebKit takes `none` up in full only once the page next scrolls: pulled at its
top again before that, it stretches again (scrolling it by a pixel and back in one go doesn't help). A page too busy to be
asked is dead for a mouse until any other page has found it. A frame of another site can't be seen into: over it, a mouse is
found only from the page around it.
