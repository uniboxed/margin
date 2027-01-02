# Liquid Glass: what the system's glass needs

For the theme Liquid Glass (`app/shared/ui/themes/liquid-glass`) and for any theme with `systemMaterials` in its `theme.json`.
Measured 2026-12-28 on macOS 27.3.1 unless it says otherwise. Figures without a source are read off pictures: Apple publishes
none for blur, bend, rim or timing.

## In one line

Glass is seen by what it bends. Over white, or over one soft colour, the system's glass is a white film, however real it is.

## What is ours, what is the system's

| | Whose | Where |
| --- | --- | --- |
| The glass: blur, bend, rim | macOS's, through WebKit's `-apple-visual-effect` | the last block of `look.css`; the values allowed: `VISUAL_EFFECTS` in `ui/sanitize.ts` |
| What lies under it | Margin's drawing, "silk" | `ui/ground-art.ts`; which theme has it: `ui/theme-grounds.ts` |
| The plain drawing for every other browser | the theme's | the rest of `look.css` |

WebKit knows the property only while the app has switched it on for that web view (`docs/PRIVATE-APIS.md`,
`_setUseSystemAppearance:`). Without it `@supports (-apple-visual-effect: …)` is false and the plain drawing stays.

## What must be true

1. **Something with edges is under the glass.** Only the outer 16 pt of a pane bend what's under them, so edges have to cross
   that band. A pane of the regular kind wipes out all that is finer than about 32 pt: large folds, no pattern, no words. Ours
   are seven, 140 to 150 pt apart, slanting across the sidebar.
2. **It is neither light nor pale.** Average grey under the glass: 70 to 170 by day, 15 to 65 by night. Above 170 a clear
   capsule turns solid white and its rim is lost; above 65 at night the second line of a capsule falls below 4.5:1. So a
   fold's lightness is set (OKLCH), never mixed from the space's colour, and only hue and amount of colour are the space's.
3. **The kind fits the place.**

   | Place | Kind | With it |
   | --- | --- | --- |
   | The sidebar's pane, a page's own sidebar | `glass-material` | nothing |
   | Capsules on the pane | `glass-material-clear` | at night 20% black under it |
   | What floats over a page | `glass-material` | a tone of its own under it (45% of a near white, a near black): the page is often white |
   | The pane, as "Clear Glass" | `glass-material-clear` | a thin wash: 38% white by day, 34% black by night |
   | Rows, what's chosen, what's under the pointer | none | a flat tone: 10% black, 12% white for what's chosen, less under the pointer |

4. **Words stand 4.5:1 on all of it,** measured on pictures with the real glass (below), in light and dark, in spaces of
   several colours. The palette for the ground (`--m-fg` and the rest) can't tell: it knows the silk, not the glass over it.
5. **A list slides under the capsules and is gone before their letters.** 26 pt; deeper, clear glass shows the letters twice.
6. **Few panes.** One for the sidebar, one for each capsule, one or two for what floats: seven at most.

## What doesn't work

- White film as a fill: colour belongs in the drawing under the glass.
- `glass-material-subdued` in the window in front: it's how macOS draws a window that isn't.
- An outer shadow, an outline or a child reaching out of a glass element: the glass grows to cover it. A shadow goes on a box
  behind it. `mask` and `clip-path` on the element itself are ignored: they go on its parent.
- Clear glass right over a page: invisible on white, and the page's words show through.
- Glass on every row, and anything that moves by itself.
- A lens of our own by an SVG filter in `backdrop-filter`: WebKit draws nothing.
- Apple's symbols, wallpapers and pictures: not ours to use.

## What can't be had here

| Not possible | Instead |
| --- | --- |
| The page running on under the sidebar: it is another app's window | The silk under the pane and round the page |
| Panes that melt together, light spreading from the pointer | One capsule for each group |
| Following the system's own clear-to-tinted slider: WebKit doesn't | The theme's own choice: Glass, Clear Glass, Solid |
| `prefers-reduced-transparency`, which this WebKit doesn't know: neither value matches, nor does its `not` | Its block stands by itself after the glass, never joined to another condition |

## Seeing it without a screen

`tools/glass-shots` draws a page with the real glass in a web view of the system's, outside every display, no screen
recording: `run.sh` builds it, `pages.mts` writes the theme's states as pages. The store's pictures of a theme made of the
system's glass are drawn the same way (`scripts/theme-pictures.ts`; on a machine without that glass it says so and draws them
plain). Playwright's WebKit has no such glass: the tests see the plain drawing, and the silk.

## What it costs

A frame in which one row is painted again: 5.8 ms of the web view's own time, against 5.5 in Arcadia and over a plain ground.
The whole window: 5.9 against 5.2. A slide between spaces: the longest gaps between frames as in Arcadia (18 to 24 ms at the
95th of 100). The graphics chip's part wasn't measured in Margin.

## Read for it

Apple: [Materials](https://developer.apple.com/design/human-interface-guidelines/materials),
[Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass),
[Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), and WWDC25 session 219.
Where Margin leaves it: Apple says not to mix clear and regular glass. The capsules here are clear on a regular pane, since
that rim is the crisper one, and it is the look that was chosen in November (`DECISIONS.md` "Liquid Glass").
