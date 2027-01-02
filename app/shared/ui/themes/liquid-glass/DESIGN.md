# Liquid Glass

The Mac of macOS 26 and 27. Everything floats: folds of silk in the space's colour lie under the whole window, the sidebar
is one pane of glass over them, and on the pane stand a few clear capsules. Every shape, icon and picture here is our own.
What the glass needs, with the measurements: [docs/LIQUID-GLASS.md](../../../../../docs/LIQUID-GLASS.md).

## The one idea

**Something to bend, one pane, a few drops.** Glass is seen by what it bends, so something with edges lies under it: long
folds of silk, each lit along its upper edge and darker toward its foot. The pane bends them at its rim and blurs them where
the words are. What you press is a drop of clear glass on the pane, and the list goes out under the drops at both ends.
Nothing is painted into pages: the page is a rounded card 8 from the window's edge, the silk going on around it.

It is not Mac OS X (gel and stripes, nothing seen through), and not Arcadia (one colour, one card, no layers).

## The silk

- Margin draws it (`ui/ground-art.ts`), not the theme's sheet: under the sidebar, round the page, in the gap of a split and in
  the strip above the window it's one drawing. Seven folds, 140 to 150 apart, slanting across the sidebar.
- In the space's colour and two neighbours of it. A space whose colours were picked in Edit Theme Color has them on the folds,
  their texture over them. A picture stays the picture.
- How light it is is the same in every space; only its hue and how much colour it has change. So words read everywhere, and
  clear glass stays clear. It never moves by itself.
- Settings, Brief, the wide Library and a new tab stand on the same silk, their cards a thin tone over it.

## Glass, and how little of it

- Two drawings from one sheet. Plain first: clear fills, bright rims, soft shadows, with no blur at all. Then, in Margin's own
  window on macOS 26 and later, one block at the end of `look.css` puts the system's glass in their place.
- Three uses, a class each:

  | Class | What | Kind |
  | --- | --- | --- |
  | `.glass-pane` | The sidebar's pane, the Library's and Settings' sidebar | regular, nothing over it |
  | `.glass-drop` | The few capsules on the pane, a new tab's field | clear; by night a fifth of black under it |
  | `.glass-float` | What floats over a page: command bar, menus, toasts, notices, questions | regular, a tone of its own under it, since a page is often white |

- A sidebar out over the page brings its silk along, or it would be white glass on a white page.
- At most seven panes at once: the sidebar's, its four or five capsules, and one thing that floats (the command bar has two).
  Never one to a row, never glass on glass that moves.
- A glass element is cut to its box and has no shadow past it, since the system's glass grows to cover all it paints. What
  floats has its shadow on a box behind it.
- Increase Contrast: solid panes with a dark line round them, no glass. Reduce Transparency: solid fills, no glass.
- On its page in the store: panels in Glass, Clear Glass (the folds stay sharp, a thin wash over them) or Solid; behind them
  Silk or Plain color.

## Type

The system's font. Weight says what a word is; size changes little.

| Where | Size/line, weight |
| --- | --- |
| A page's title (Settings, Brief, a new tab's settings) | 26/32, 700 |
| The space's name, the fields of the command bar and a new tab | 20/26, 700 and 450 |
| A section of the Library, a new tab's headings | 17/22, 700 |
| A panel's title, a question | 15/20, 700 |
| The command bar's rows, a page on its way | 14/20, 450 and 500 |
| Rows, menus, buttons, settings | 13/18, 450 to 590 |
| What explains, times, tips, small buttons | 12/16, 450 to 600 |
| A second line under a name, keys | 11/14 |

## Spacing and corners

Corners go in steps, each one its own distance inside the next, so that curves run side by side.

| What | Corner |
| --- | --- |
| The pane, a card over the page, a dialog | 22 to 26 |
| The page | 18 |
| Fields, buttons, the foot, the player | half their height |
| Menus | 15, their rows 9, their margin 6 |
| Rows of the list | 9 |

The pane stands 8 from the window's edge, what's in it 10 from the pane's, capsules 8 from each other. A row is 32 high and
2 from the next, its icon 17, 9 from its words. The list goes 26 under the drops and fades there.

## Colours

| Token | Light | Dark |
| --- | --- | --- |
| `--panel-fill` | white 52% | `#24252b` 58% |
| `--glass` | white 68% to 46% | white 15% to 9% |
| `--k-active`, what's in front | black 10% | white 12% |
| `--sheet`, what floats | `#f8f8fb` | `#2b2b31` |
| `--k-page`, `--k-page-card` | `#f5f5f8`, `#ffffff` | `#18191c`, `#27282d` |
| `--k-fg`, `--k-muted` | black 87%, 64% | white 94%, 75% |
| `--k-active-muted` | black 66% | white 82% |
| `--blue` | the Mac's accent, dark enough for white words | the same |
| `--danger` | `#c4162a` | `#ff7b74` |

The fills of the first two rows are the plain drawing's; with the system's glass they're clear. The space's colour is the
silk. The accent is for what's chosen and for the one main button.

## States

| | |
| --- | --- |
| Under the pointer | A little darker (lighter by night), the same shape |
| Pressed | Twice that; a picture in a round button shrinks a little and springs back |
| In front | A flat tone, half bold: nothing raised, no rim |
| Chosen in a menu, the command bar, Settings | The accent, white words |
| Focus | A soft ring of the accent, 3 wide; inside its box in the sidebar |
| Off | A third as strong, or not there where its room is needed (the player) |
| Edited in place | The same words at the same place, nothing round them |

## Motion

Only `transform` and `opacity`. One spring, `--spring`, which goes under 2% past its end and settles.

- A menu fades in, 90 ms, and out, 130. The one from + grows from its button, 240.
- A card over the page grows from 96%, 200 ms. A dialog grows from 94%, 300. A toast and a notice move into place, 320.
- A switch's drop runs across, 320. The + turns to a ×.
- A page on its way: a ring turns round its icon, once a second.
- With Reduce Motion nothing moves; what comes is there.

## What each part is modelled on

| Part | Model |
| --- | --- |
| Sidebar, page | A [sidebar](https://developer.apple.com/design/human-interface-guidelines/sidebars) of macOS 26: inset, the window's light going on behind it |
| Glass | Apple's [materials](https://developer.apple.com/design/human-interface-guidelines/materials) and [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass): glass for controls and navigation, never for content |
| Back, forward, reload | A [toolbar](https://developer.apple.com/design/human-interface-guidelines/toolbars)'s group: three in one capsule |
| Window buttons | The Mac's three lights as small discs of coloured glass, 14 wide and 23 apart, lit at top and foot; their signs with the pointer near |
| Spaces, Library, + | A floating tab bar, the one in front on a round tone |
| Player | Music's capsule: picture, words, controls in one line |
| Command bar | Spotlight in macOS 26: one large capsule, its results on a pane under it |
| Menus | [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) with their icons at the left |
| Settings | System Settings: a floating sidebar, coloured square icons, inset cards, capsule pop-ups, wide switches |
| Questions | An [alert](https://developer.apple.com/design/human-interface-guidelines/alerts): words at the left, buttons stacked, full width |
| Notice | A notification with its buttons under it |
| The site's card | Control Center: tiles, and discs filled while a thing is on |
| Library | The Finder's and Photos' sidebar with its sections, the content on cards |
| New tab | Safari's start page: a field, tiles, an inset list |
