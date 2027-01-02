# Vercel

After Vercel's dashboard and its design system, which is called Geist. Not made by Vercel and not connected with it: nothing here is
its logo, its triangle, its icons, its pictures or its words. Where its dashboard has its mark, the space's own sign stands.

What makes it itself is not black and white (so are others): it's **the grid you can see**. Lines 1 px thick run through the whole
window, a small cross stands where two meet, and everything sits in the cells between them, flush, with no rounded page and no
shadow at rest. Over it a bar says where you are, a slash between each two places. Tabs are underlined. A dot says what state a
thing is in. What a machine wrote (an address, a number, a time) is in mono.

## The numbers, and where they are from

Studied on 2026-12-29: [Colors](https://vercel.com/geist/colors), [Typography](https://vercel.com/geist/typography),
[Grid](https://vercel.com/geist/grid), [Tabs](https://vercel.com/geist/tabs), [Command menu](https://vercel.com/geist/command-menu),
[Menu](https://vercel.com/geist/menu), [Button](https://vercel.com/geist/button), [Switch](https://vercel.com/geist/switch),
[Toggle](https://vercel.com/geist/toggle), [Input](https://vercel.com/geist/input), [Modal](https://vercel.com/geist/modal),
[Toast](https://vercel.com/geist/toast), [Fieldset](https://vercel.com/geist/fieldset), [Table](https://vercel.com/geist/table),
[Status dot](https://vercel.com/geist/status-dot), [Badge](https://vercel.com/geist/badge), [Note](https://vercel.com/geist/note) and
their style sheets; the dashboard in Vercel's own words
([new navigation](https://vercel.com/changelog/new-dashboard-navigation-available),
[its rollout](https://vercel.com/changelog/dashboard-navigation-redesign-rollout): the tabs went into a sidebar that can be resized
and hidden, with the same links in the same order everywhere).

- **Type**: [Geist and Geist Mono](https://github.com/vercel/geist-font) 1.10.0 (OFL). 14/20 at 400 for all that's read, 500 for
  what's in front, headings of a group and buttons, 13/20 for help, 12 for a key, a badge and what's in mono beside a title. A
  card's title is 20/26 at 600 set 0.4 px tighter, a page's 32/40 at 600 set 1.28 px tighter. No capitals.
- **Grid**: 4 px. The bar is 48 (its cells: the sidebar's width, then the rest), the spaces' tabs 40, a favorite's cell 44, a row 32
  (34 with its gap), the foot 48, a link's card's bar 52 (its page is a window, whose own toolbar rests that
  far over it). A button is 32, a sign alone 28, a menu's row 36, a field 40 (32 in a row).
- **Corners**: 4 a key, 6 a row, a button, a field and a card in Settings, 12 what floats. The page and every cell of the grid: none.
- **Lines**: 1 px, `#ebebeb` and `#2e2e2e` (gray 400); the window's own `#e6e6e6` in light. A line parts things; a shadow only lifts what floats.

## Colors

| | light | dark | Geist's name |
|---|---|---|---|
| window, sidebar, pages of Margin's | `#fafafa` | `#000000` | background 200 |
| cards, fields, what floats | `#ffffff` | `#0a0a0a` | background 100 |
| words, second words | `#171717`, `#4d4d4d` | `#ededed`, `#a1a1a1` | gray 1000, 900 |
| lines | `#ebebeb` | `#2e2e2e` | gray 400 |
| under the pointer, in front | 5 %, 8 % black | 9 %, 13 % white | gray alpha 100 to 300 |
| the filled button | `#171717` | `#ededed` | gray 1000 |
| what has the keys, links | `#0072f5`, `#0068d6` | `#52a8ff` | blue 700, 900 |
| destructive | `#cb2a2f` | `#ff6166` | red 900 |
| state: ready, busy, failed, waiting | `#50e3c2`, `#f5a623`, `#ee0000`, gray | the same, failed `#ff3333` | status dot |

There is **no accent**: what's in front is ink. Blue is only for links and for what has the keys. The space's own color is in one
place, the disc before its name (and wherever you choose the space itself). Its background, if it has one, is the ground of the bar
and the sidebar, with the lines drawn over it.

## States

- Under the pointer: a gray fill of 6, at once. Pressed: a step darker. In front in the list: gray and 500; in tabs, favorites and
  splits: ink and a 2 px line under it.
- The keys: 2 px of blue round it, 2 px off a filled button. A name edited in place has nothing round it: it's marked in that blue.
- The dot: teal open and ready, amber loading (it breathes only while it loads), gray asleep or not open.
- Off: gray 700 on gray 100. Destructive words are red; red fills only the button that does it.
- A row says its site in mono at its end when the title leaves room; otherwise the title has the line. Never half of each.

## Motion

Quick and small. What pops up comes from 96 % in 200 ms on Geist's own curve, `cubic-bezier(.175, .885, .32, 1.1)`, a dialog in 300
(a link's card in 200); a switch in 150 with `cubic-bezier(.4, 0, .2, 1)`; what goes only fades. Behind a dialog and the command menu
the window goes **pale** (white in the light, black in the dark), never gray. Transform and opacity only; with Reduce Motion nothing moves.

## What each part is after

| Part | After |
|---|---|
| the window: lines, a cross, no page card | Grid, and the site's own guide lines |
| the window's buttons | rings, as the dashboard draws a browser; each fills with a dot of a deployment's color under the pointer |
| the bar: sign, name, two chevrons, slash | the dashboard's breadcrumb of team, project and deployment |
| the spaces | Tabs, their signs alone: the name is in the breadcrumb |
| favorites | Grid: cells that share their lines |
| the list | the dashboard's sidebar and its list of deployments: title, address, dot |
| New | the dashboard's "Add New…", the one filled button in sight |
| the command bar | Command menu: 640 wide, 18 px words, an Esc cap, rows of 36 |
| the player | a cell over the foot; pointed at, a stack of cells, one for each that plays |
| Margin starting, a page opening | a cell of the grid with its two crosses, and the dot of a deployment: amber while it builds, red when it failed |
| menus, the card of a closed folder, tips | Menu: 12 round, rows of 36, a line between groups; Tooltip: ink, its key in a cap |
| questions, notices, toasts | Modal with its foot on the page's gray, what to do at its right; Toast |
| the New Tab page | the site's guide lines: a field, then cells of sites and rows of what was archived, crosses where they meet |
| the Library | tabs of signs, the one in front with its name; under it a table: rows between lines, its times in mono |
| what's empty | Empty state: a cell in the middle with two crosses, a title, one line, its button |
| Settings, the themes' own page | the dashboard's settings: a title 32 high, a column of links, Fieldsets with a gray foot for what's only said |
| Edit Theme Color | a grid of cells of color, the space's own on it as a ring; Slider, and Buttons in one frame |
| the site's card, its extensions | Menu, its first actions as cells that share their lines |
| a split | its panes flush, one line between, up between their toolbars too; the one in front has 2 px of ink over it; a stacked one its name in mono |
| easels, boosts | the same head, foot and frames; the paper is a grid |

## Its own options

In its page in the theme store: **Grid lines** (with crosses, lines alone, none), **Dots beside tabs** (on every tab, on open ones,
none), **Addresses and numbers** (in Geist Mono, as the rest). The shadow around the page starts at none, as the page has no card.

## Where it gives way

- On a space's own background the ground is the space's: lines, dots and second words are mixed from the ink that's read there, an
  address in the row in front is plain ink, and the small player has no ground of its own.
- Increase Contrast: the lines are gray 700, the crosses ink, and the row in front has an outline.
- Under 640 px of window the button New goes and + is in the foot; under 208 of sidebar the bar's first cell stays 208 wide, so the
  line down the window starts under the bar.
- With Margin's toolbar over the page the bar stays, without the address and Back, Forward and Reload, which are the toolbar's then.
- The dots are many when many tabs are open. That's the deployments' list, and what the option is for.
