# Mac OS X

The first ones, 10.0 to 10.2: Aqua. White light on gel, thin stripes, one clear blue. Everything drawn here is our own; no
picture, icon, sound or font of Apple's is in it. The measures are those of Apple's guide of 2002,
[Aqua Human Interface Guidelines](https://daringfireball.net/misc/2026/07/2002%20Aqua%20Human%20Interface%20Guidelines.pdf).

## The one idea

The page is a **window on a coloured desktop**. The space's colour is the desktop, not the buttons: gel is blue, or Graphite,
as it was. The sidebar is the window's **drawer**. The spaces stand in the **Dock**.

It is not Platinum (gray, square, no gel), not Macintosh (black and white), and not Liquid Glass (nothing here bends or blurs
what's behind it; a surface is striped and solid).

## Type

[Go](https://go.dev/blog/go-fonts) by Bigelow & Holmes, who drew the system's own face of those years; its licence is in
`fonts/`. Regular and bold only.

| Where | Size/line |
| --- | --- |
| Titles, words of panels | 13/18 |
| Rows, buttons, fields | 12.5/16 |
| Small buttons, tabs | 12/22 |
| Names under pictures, second lines, help tags | 11/14 |
| Headings of a group | 12.5/16 bold, a line after them |

## Spacing and corners

- Title bar 22, toolbar 42, Dock 50. The window stands 6 from the top and 8 from the side.
- A row is 28 high (20 in the original: too small to hit here), 16 for its icon, 6 between.
- Buttons 24 high and at least 69 wide, 12 apart, the default one right-most. A dialog keeps 20 round its content.
- From a label to its control 8. In Settings the labels end where the controls begin.
- A window's top corners are 8, its bottom ones square. Fields and lists are square. A button's ends are round.
- Lights are 14 across and 21 apart, as they were; 21 by 24 to press.

## Colours

| Token | Light | Dark |
| --- | --- | --- |
| `--body` with `--stripes` (2 and 2) | `#f0f0f2` | `#393a3f` |
| `--list`, `--band` (every second row) | `#ffffff`, `#edf3fe` | `#1e1f22`, `#25282e` |
| `--k-fg`, `--k-muted` | `#111214`, `#55565c` | `#f1f1f3`, `#b4b5bc` |
| `--selected` (white words) | `#4a86dc` to `#3064bf` | the same |
| `--blue-gel` (words `#06182f`) | `#a9cdf4` … `#97d3fb` | the same |
| `--tag` | `#fdfcc4` | the same |

Dark is Graphite at night: the same shapes in gray plastic, stripes barely seen, gel smoky, blue as bright as by day.
Words are at least 4.5:1 on what they stand on, the darkest stripe counted.

Gel is one recipe, `--gel` and `--blue-gel`: light at the top, a turn just above the middle, light again at the foot, a dark
line round it, a bright one under its upper edge.

## States

| | |
| --- | --- |
| Under the pointer | Rows and menus only. A push button does nothing: Aqua's didn't. Lights show their signs, all three at once |
| Pressed | Darker gel; nothing moves or grows |
| Chosen | Blue: a list's row edge to edge, a tab, a check box, a tool |
| The default button | Blue, breathing; still with Reduce Motion |
| Focus | A soft blue ring, 3 wide |
| Off | Half as strong |
| Edited in place | The same words at the same place, nothing round them |

## Motion

Only moves and fades. What came quickly then comes quickly here.

- A sheet drops from under the title bar, 180 ms. A menu is there at once and goes in 110.
- The default button breathes, 850 ms each way. The barber pole turns, 900 ms.
- A page that loads: its icon hops, as in the Dock. With no icon, spokes.
- A chosen section of the Library nods. The Dock's drop under the pointer grows in 110.
- A space slides with all of its desktop, so half of one and half of the next look right.

## What each part is modelled on

| Part | Model |
| --- | --- |
| Page | A document window: striped title bar, three lights, the page's icon and name in the middle |
| The sidebar's button, under Margin's toolbar | The white lozenge at the title bar's right end that hid a window's tools; 28 by 24 to press |
| Address, back, reload | The toolbar under it: round gel tools with their words, a square Address field |
| Sidebar | A drawer: a white list with a blue header, gel scroll bar |
| Favorites | A toolbar's pictures with their names |
| Spaces, Library, Ask, + | The Dock: gel drops, a black triangle under the one in front, names on a dark pill |
| Player | A music player's small window: round buttons, a pale green display |
| Command bar | A [Sherlock](https://en.wikipedia.org/wiki/Sherlock_(software))-like Find window: channels on top, round field, Name and Where |
| New tab | The inside of a Finder window |
| Menus | Striped, the blue bar edge to edge; pictures only for places (folders, spaces), as the Go menu had |
| Question | A sheet from the title bar, a yellow triangle |
| Notice | A small window with an (i), its buttons at the foot |
| Toast | The gray bezel of the volume keys, a check in it |
| Help tag | Yellow, 11 |
| Settings | System Preferences: a toolbar of pictures, Show All with its groups, a search field, right-aligned labels, pop-ups with a blue end, check boxes |
| Library | The drawer drawn wider, over the page's window; Archived Tabs a list, Media a folder's icon view |
| Spaces in the Library | Small desktops side by side in a window of their own |
| Create a Space, space editor | A setup assistant's pane; colours as gel drops |
| Colour | The Colors panel with its wheel |
| Site panel, extensions, icon picker, boosts | Small panels with a title bar and one light |
| Theme store | Tabs on the edge of a white pane |
| Easels | A window with a toolbar, notes like the day's yellow ones |
| Preview, Quick Tab, quick bar | Small windows of the same kind |
| A split | A lower window's title bar between two panes, a dimple in the divider |
| Loading, failed, slow | The hopping icon with a barber pole; a warning triangle, words, buttons |

## Options

Sidebar's pattern (stripes or plain), gel blue or in the space's colour, Graphite, rows, text size, shadow, the desktop's
strength, favorites small or large, the font.
