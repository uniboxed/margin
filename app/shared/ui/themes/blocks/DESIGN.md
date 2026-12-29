# Mondrian (`blocks`)

What it's drawn from: De Stijl, the paintings, houses, chairs and lettering of 1917 to 1931. Every plane, sign and letter
here is drawn anew; no painting is copied, whole or in part. What's marked *seen* is how the things look, not something the
linked pages say.

## The idea

The window is one composition. Black lines cut it into upright fields; nearly all of them are white, because that's where
things are read, and a few small ones carry red, blue or yellow. The colors aren't decoration: each says one thing. No two
fields next to each other are the same size, and the line of the page's strip never meets a line of the sidebar.

## Facts it keeps to

- **Line and color** ([neo-plasticism](https://www.tate.org.uk/art/art-terms/n/neo-plasticism)): only squares and
  rectangles, only upright and level lines, the three primary colors on a white ground with a black grid. Gray belongs to it
  too, and the lines aren't of one weight
  ([geometric abstraction](https://www.metmuseum.org/essays/geometric-abstraction)).
- **Balance without symmetry** ([MoMA's catalogue of 1952](https://assets.moma.org/documents/moma_catalogue_1798_300159061.pdf)):
  a big quiet field against a small loud one. Never a slope: that's what Mondrian left the group over
  ([Tate](https://www.tate.org.uk/art/artists/piet-mondrian-1651)).
- **The house** ([Rietveld Schröder House](https://whc.unesco.org/en/list/965/)): walls are free planes, and a room is made
  by moving one. So a panel here is a plane set on the page, its lines running on past its corner (*seen*).
- **The chair** ([Rietveld's armchair](https://collections.vam.ac.uk/item/O58654/armchair-rietveld-gerrit/)): the frame is
  a grid, the seat and the back are planes, and the sawn ends are yellow (*seen*).
- **Letters**: capitals built of upright and level bars in a square (*seen* on the group's posters). Ours are the font
  "Margin Planes", drawn for this theme.

## Its values

| | |
| --- | --- |
| Headings | Margin Planes, capitals: 12 small · 14 a group · 18–22 a panel · 28 · 36–44 a page's name |
| Words | Familjen Grotesk (free): 12–13 small · 14 rows, 600 · 15 longer text · 18–22 fields to type in · 28 a Settings page's name |
| Lines | 2 between rows, 4 between groups and round a panel, 6 between the window's fields |
| Grid | rows 36; the icon's cell 36 wide; the page's strip 52; favorites 44 high |
| Corners | 0, everywhere |
| Shadow | none: a panel stands off the page by its 4 px line, and in the dark by a thin light one round that (`--rim`) |
| Paper | `#ffffff` / `#26272c`; lines `#0c0c0e` / `#000000` |
| Gray | `#e4e7ec` / `#383a42` |
| Red `#e0201b` | what's in front, chosen, on; and what can't be undone |
| Blue `#1746a8` | what opens or does something: the main button, a folder, a command |
| Yellow `#ffd20a` | what sounds, waits, asks or is pressed; searches |
| The space's color | the plane beside the space's name, its cells at the foot of the column, and the canvas of Create a Space. Nowhere else, so any color fits. What stands on it is black, or white on a deep one. Colors or a picture chosen for a space show in the same plane, in the empty field at the far end of the strip over the page, and in the field left open under the last tab. (The strip's field is there however long the list is.) |

White is read on red and blue, black on yellow (4.5 : 1 or more). Red and blue as *words* are darker on white (`#b3120e`,
`#1746a8`) and lighter on the dark paper (`#ff8f88`, `#8fb0ff`).

**States.** Under the pointer: the lightest gray, or in a menu blue. Pressed: yellow. In front: the name's plane is red, the
icon stays in its white cell so a site's own colors keep. Playing: the speaker's cell is yellow. Asleep: gray. With the keys:
a 3 px blue frame, inside the cell. Off: half as strong.

**Little room.** Whole cells or none. In a narrow window the page's strip gives up Reload first, then Forward, then Back; the
address and the three planes stay. A name takes two lines in a small tile, three in the big one, and is cut after that.

**Motion.** A plane drops 14 px into its field or grows along one side, `cubic-bezier(.2,.8,.2,1)`, 90 to 240 ms,
`transform` and `opacity` alone, never a turn and never a scale both ways. What's under the pointer changes at once. With
Reduce Motion nothing moves.

**The newest tabs.** Five tiles in six columns: 4 × 4, two of 2 × 2 beside it, then 2 and 4. With fewer, or up to a split's
row, the last takes what's left, and after a split the composition begins anew: no field is ever left open. A tile's size
goes by its place in the list, never by which tab is in front, so nothing moves when another comes forward.

## What each part is modelled on

| Part | From |
| --- | --- |
| Window | a painting: a narrow column of small fields, a large white one that runs off the canvas at the right and the foot |
| Window's buttons | three planes in the far corner of the strip, no two alike: red closes, yellow over blue beside it |
| Address | the strip's one long white field |
| Space's name | a small plane of the space's color against a heading in capitals, 78 high; 40 in a narrow sidebar, one out over the page, and a low window |
| Favorites | a wall of cells between lines, the one in front red |
| Tabs and pins | ruled rows: an icon's cell, a name's plane; the newest tabs are tiles above the ruled ones |
| Bottom | small planes for the spaces, the one in front the widest |
| Player | a yellow plane, its line a black bar that fills |
| Command bar | a wide white field with a narrow upright plane at its side; plane and chosen row are one shape, red for a page, yellow for a search, blue for a command |
| New tab | a wall of the house: four planes round a white field |
| Menus | a stack of ruled cells |
| + menu | the same with a colored sign in each cell |
| Question | one yellow plane with the words, red when it can't be undone; the answers a column beside it |
| Toast | a yellow block that hangs from the strip's line |
| Notice | a white field built onto the page's corner |
| Opening, minimized, elsewhere | a composition set plane by plane; waiting, a red block steps through three fields |
| Settings | a grid of planes, a category in each; the page's groups named at the left, their rows at the right; a switch is two cells |
| Library | a rail of planes, the lists ruled tables, the spaces upright columns |
| Create a Space | the canvas in the space's color beside its cells |
| Edit Theme Color | the paint box: the field, the bars, a wall of swatches |
| Split | panes parted by an 8 px line, a red line round the one in front (its toolbar in it) |
| Folder | its blue plane goes down beside its pins, 12 px a step, with a line between |
| Tab opened from a tab | the black at its edge gets thicker, 12 px a step (6 in the five tiles) |
| Link's preview, Quick Tab | a page on the page, its buttons a column of planes |
| Media, Downloads, Easels, Boosts, Link Routing, theme store | the Library's table, with the same capitals and square fields |
| Icons | built of upright and level bars and filled planes on a 16 grid; an arrow is a stair, never a slope |
