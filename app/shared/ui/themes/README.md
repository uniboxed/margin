# Writing a Margin theme

A theme is HTML and CSS, no JavaScript. Margin's runtime (`app/shared/ui/`)
renders it from a view model, runs its buttons as checked actions, and
gives it behaviors (drag and drop, resizing, menus…) through attributes.
The built-in themes are packages like any other: `arcadia/` (Margin's
default: the window in the space's colour) and thirty looks on Arcadia's own window, each
with parts of its own ("Margin's looks" below), among them `liquid-glass/` (macOS's
own glass where Margin.app has it, plain fills elsewhere: "The system's
materials" below) and `material/` (Material 3: every colour role worked out from
the space's colour, at Material's tones with relative `oklch()` colours).
The themes are Margin's own drawings, in the style of the things they're named after.
Those names belong to their owners, and Margin isn't connected with them.
The kit's example, `skills/margin-theme/template/` ("the example" below), is a theme with a
window of its own: an 8-bit game, light and dark, with most bindings, behaviors and parts
(no Library and no folder card: Arcadia has those).
Read it next to this guide. The plan behind it is `PLAN.md` §3 and §4.

## The files

```text
my-theme/
  theme.json   the manifest
  theme.html   the template: one root element, exactly one <m-page>
  theme.css    the styles
  fonts/*.woff2, images/*   bundled files (only what theme.json names)
  *.txt, *.md               licences and notes (kept, never loaded)
```

`theme.json` (format 2, schema in `ui/theme-schema.ts`):

```json
{
  "format": 2, "id": "my-theme", "name": "My theme", "version": "1.0.0", "author": "Me",
  "tagline": "Paper, ink and one red line", "description": "Rows like a ruled page, the one in front underlined in red.",
  "modes": ["fullscreen", "windowed", "inpage"],
  "fonts": [{ "family": "Archivo", "file": "fonts/archivo.woff2", "weight": "300 700" }],
  "images": ["images/grain.png"],
  "settings": { "sidebarWidth": { "type": "number", "default": 260, "min": 160, "max": 500, "step": 10, "label": "Sidebar width" } },
  "layout": { "reveal": "left", "sides": ["left", "right"], "sidebarMin": 160, "sidebarMax": 500, "sidebarDefault": 260 },
  "systemMaterials": false
}
```

- A field above with a value it can't have refuses the theme; a bad font,
  image or setting, or an unknown field, is removed and reported.
- `tagline` (up to 60 characters) is the line under its name in the theme store, `description` (up to 280) what its
  card says on its back. Both, like every word of a theme's own, are drawn as plain text.
- Fonts are loaded from their bytes (no `@font-face`, no URL); use the
  family name in CSS.
- Settings (`color`, `length`, `number`, `choice`, `toggle`) become CSS
  variables `--m-<kebab-name>` (`sidebarWidth` → `var(--m-sidebar-width)`,
  a toggle is 1 or 0) and `settings.<name>` in the view model.
  `sidebarWidth` is the one `m-resize` drags.
- `layout` is what Margin needs before rendering: the edge a hidden sidebar
  comes from and its widths.
- `systemMaterials` (true or absent): the theme draws with macOS's own
  materials ("The system's materials" below).

## Margin's looks (built-ins on Arcadia's window)

Every built-in but Arcadia is a look: Liquid Glass, Material, 8-Bit (`pixel`), Mondrian (`blocks`), Transit Map (`crowd`),
Windows 11 (`fluent`), GNOME (`adwaita`), IBM Carbon, shadcn, One UI, Nothing OS (`dots`), Windows Phone (`metro`), Mac OS X (`aqua`),
Mac OS 9 (`platinum`), Macintosh, NeXTSTEP, BeOS, MS-DOS (`dos`), Windows 95 (`gray`), Windows XP (`luna`), Windows 7 (`aero`),
Ubuntu, KDE Plasma (`plasma`), Omarchy, Linear, Vercel, Airbnb, Duolingo, Teenage Engineering and Raycast. A look has Arcadia's functions and its own design: it gives Arcadia's window its
colours, type, corners and icons, and **owns the parts** it draws its own way. The build puts each one's package together
(`scripts/build.ts` `builtinThemeHtml`, `builtinThemeCss`), so what a look doesn't own it has from Arcadia, with every later
fix, and it ships as any other package: the same checks, the same caps. An imported theme is always a whole package.

```text
<id>/theme.json     its manifest, as any theme's
<id>/look.css       its tokens, and its rules for what it doesn't own
<id>/parts/         the parts it owns: <part>.html, <part>.css; left-out.json (below)
<id>/icons/         icons.svg (its whole set), SOURCES.txt, the licences
<id>/look.html      only to replace or add one of looks/parts.html's small pieces
<id>/fonts/         its fonts and their licences
looks/base.css      every look's rules: the --k-* tokens handed to Arcadia's own
looks/icons.css     the looks' icons, their sizes and strokes
looks/bar.css       the bar across the window (only for the ones with `bar`)
looks/across.css    a bar across its bottom or top, a dock at its side, a strip on the page (only with `foot`, `strip`, `side` or `lid`)
looks/shapes/       other shapes of window to start from ("Another shape of window")
looks/parts.html    small pieces added to Arcadia's template, hidden unless a look shows them
```

### Owning a part

`node scripts/look-part.ts` lists the parts: `window`, `sidebar`, `top`, `address`, `favorites`, `create-space`, `title`,
`rows`, `player`, `update`, `bottom`, `library`, `progress`, `palette`, `menu`, `folder-card`, `space-editor`, `notice`, `prompt`,
`loader`, `launcher`, `settings`, `settings-form`, `toast`, `preview`, `picker`, `quick-bar`; and what Margin draws itself, so rules
only: `page-toolbar`, `site-panel`, `split`, `tooltips`, and the panels whose rules are a block each (`page-cards`, `icon-picker`, `app-icon`,
`library-panels`, `activity`, `add-ons`, `downloads`, `easels`, `boosts`, `theme-store`, `try-bar`, `start`, `ask`: "What Margin draws itself",
below). Then, for one:

1. `node scripts/look-part.ts menu` prints Arcadia's HTML for it, **everything it does**, every rule it has now, the tokens
   that stay, and the states its rules know.
2. `node scripts/look-part.ts --own luna menu` makes it Luna's: `luna/parts/menu.html` (Arcadia's, to change) and
   `luna/parts/menu.css` (what look.css said of it, moved). From now on Arcadia's and the looks' shared rules for the part
   are **gone from Luna's sheet**: nothing to undo, and nothing drawn until you write it.
3. Design it. Delete the `.html` if Arcadia's structure suits you: a part can be its rules alone (or its HTML alone, made by
   hand, with Arcadia's rules still on it).
4. `node scripts/look-part.ts --check luna` says what got lost, and how much of the size cap is left.

**Its HTML** is any elements, classes and order you like (the template language is below), as long as it does what Arcadia's
does: the same actions with the same arguments, lists, fields, `m-rename`, `m-drag`, `m-drop`, `data-*`, roles and `aria-*`, and
each control named for VoiceOver.

- `<!-- part: rows -->` on a line of its own is where another part goes. `sidebar` and `window` hold most of the others: put them
  in the order you like, each once. A thing may move from one part to another if you own both.
- `<!-- icon: close --><svg class="line-icon"></svg>` draws your icon of that name (`icons/icons.svg`).
- `<!-- look: name -->` is where a small piece of `looks/parts.html` goes. Leave it out and write your own if you like.
- Keep Arcadia's class on what is still that thing, with yours beside it (`class="tab luna-task"`): `margin-sidebar`, `space-pane`,
  `page`, `card-edge`, `top`, `keep-open`, `nav`, `address`, `address-bar`, `favorite-tile`, `avatar`, `space-title`, `tab`, `pin`,
  `folder`, `close`, `chip`, `palette`, `result`, `tab-menu`, `menu-item`. Margin, the options and the browser tests find them so.
- Can something not be there on purpose? Say so in `parts/left-out.json`, in the words the check used:
  `{ "menu": { "shows {{menu.panels[].items[].keys}}": "Luna's menus never had their keys" } }`. Only how a
  thing looks may be left out, never what it does.

**Its CSS** starts from nothing: place, size, colour, type and motion are yours to write.

- Every rule under your class (`.luna .tab-menu`), as in look.css. Names of `@keyframes` start with your id.
- Which rules are a part's is told by its classes: a rule goes when its selector names one only that part has, and from
  `:is(.tab, .chip)` only that branch goes. A class several parts share (`line-icon`, `title`, `icon`, `letter`) stays
  everyone's, and so does a rule that only sets variables.
- Draw every state Arcadia's rules know (step 1 lists them): `:hover`, `:active`, `:focus-visible`, `[m-closing]`, the sidebar
  hidden or out over the page (`[data-sidebar]`), on the right (`[data-side="right"]`), full screen or in a window
  (`[data-mode]`), a space sliding in (`.m-swipe-ghost`, `[m-space-blend…]`), and `prefers-contrast`,
  `prefers-reduced-motion`, `prefers-reduced-transparency`.
- `looks/bar.css` and `looks/across.css` are shapes of the window, not a part's design: with `bar`, `strip`, `foot`, `side` or `lid` in
  `packages.ts` they lay parts across the window whoever owns them ("Another shape of window", next).
- The colour picker has no HTML in Arcadia: own `picker` to have one ("Edit Theme Color drawn by your theme").

### Another shape of window

A look needn't have Arcadia's sidebar beside a page. Start from one of the shapes in `looks/shapes/`, each drawn and tried in both
engines by `tests/theme/look-shapes.test.ts`, then make it yours:

```sh
node scripts/look-part.ts --shape                  # what there is
node scripts/look-part.ts --shape luna title-bar   # its parts in luna/parts/, its rules at the end of look.css; says which flag to give it
```

| Shape | In `packages.ts` | What it is |
|---|---|---|
| `taskbar` | `foot: true` | the `bottom` part across the window's bottom: the Library, the spaces, the open page, + |
| `title-bar` | `strip: true` | a bar across its top with the space's name, the window's buttons at either end |
| `menu-strip` | `strip: true` | a row of menus across its top, the address at the end |
| `address-low` | | the sidebar in another order: the spaces at the top, the address at the bottom |
| `rail` | | the favorites in a rail at the window's edge |
| `dock` | `side: true` | a dock down the window's edge across from the sidebar, beyond the page |
| `dock-near` | | the same dock at the window's near edge, beside the list |
| `panel` | `foot: true` | a panel across the bottom: the favorites, the spaces, what plays, a clock |
| `lid` | `lid: true` | a strip on the page's own box: Back, Forward, its title, the address, the window's buttons |
| `boxes` | `lid: true` | the sidebar as separate boxes, the page a box of its own with its title on it |

They go together (`strip` with `foot` is a title bar and a taskbar, with `side` a panel and a dock); `bar` is Arcadia's own top row
and address across the top, so it's that or `strip` and `lid`, and `foot` and `side` go with either.

**A bar across the bottom**: `foot: true`, and how tall it is. Nothing else is needed: Arcadia's bottom row is laid there. Own
`bottom` to put more in it; keep the class `bar`, right in the sidebar.

```css
.arcadia.luna { --k-foot: 40px; }
```

**A bar across the top**: `strip: true`, and a `<div class="strip">` right in your `parts/sidebar.html` with what goes in it, in any
order. `--k-strip` is its height, `--k-page-top` the room between it and the page, `--k-inset` the page's room at the other edges.

```html
<div class="strip">
  <!-- part: top -->
  <span class="luna-name docked-only" aria-hidden="true">{{space.name}}</span>
  <!-- part: address -->
</div>
```

Everything in `top` is laid out by the strip itself (a flex row), so `order` puts each where you like: the window's buttons at
the right end are one rule.

```css
.arcadia.luna:not([data-sidebar="hidden"], [data-sidebar="peek"]) .margin-sidebar .strip .window-controls { order: 9; }
```

**A column down the far edge** (a dock past the page): `side: true`, and a `<div class="side">` right in your `parts/sidebar.html`.
`--k-side` is its width; it runs between the bars across the top and the bottom.

```html
<div class="side"><!-- part: favorites --><!-- part: bottom --></div>
```

At the *near* edge there's no flag: it's the sidebar's own first column (`dock-near`; the window's edge, dock, list, page), and its
width is part of the sidebar's, so give `layout.sidebarMin` in theme.json that much more. A dock's favorites and spaces are Arcadia's
parts, laid out in a column: `m-fit` marks a column of spaces `m-crowded` when it's too tall, as it does a row that's too wide.

**A strip on the page's box** (its title bar): `lid: true`, and a `<div class="lid" m-resize-box="inset">` right in `parts/sidebar.html`.
`--k-lid` is its height; it's as wide as the page and moves with it, and `top` in it is laid out as in a strip.

```html
<div class="lid" m-resize-box="inset"><span class="docked-only" aria-hidden="true">{{tab.title}}</span><!-- part: address --></div>
```

Its top corners are rounded, the page's under it not. With the window's buttons in it (`top` is), the Library needs none of its own:
`--row-buttons: visible; --library-buttons: none; --buttons-top: -36px`, as in `lid/rules.css`. In a split it's over both pages; a page's own strip is `split`'s (rules only).
`side` and `lid` need the list in a box of its own (`<div class="list" data-swipe-box>`), or a sliding space would be drawn over
them; the build says so.

**Boxes with the ground between them**: the sidebar has no ground of its own while it's docked, so wrap its parts in boxes in
`parts/sidebar.html` and give each one a surface; `gap` on `.margin-sidebar` is what shows between them. `--k-inset` (with `strip`)
is the ground round the page. `boxes` is one to start from.

**Words that open menus** (a menu bar, or a column of them): any button, with an action Margin has. `docked-only` if it's a bar's.

```html
<button class="luna-word" aria-haspopup="menu" m-action="menu.open" m-arg="tab">Tab</button>
```

`menu.open` opens Margin's own menus under the word: `add` (new folder, space, Easel), `space` (the space in front's), `tab` (the
open tab's, pin's or favorite's). Others open what they name: `library.open`, `settings.open`, `palette.open`, `tab.new`,
`sidebar.toggle`, `tab.copyUrl`. A row of function keys is the same buttons across the bottom.

**A clock**: `<time m-clock="time"></time>`, empty. `time` (10:24), `date` (Mon 28 Dec), `weekday` (Monday), `weekday-short` (Mon),
`day` (28), each as the Mac writes it, so leave room for `10:24 AM`. Once a minute, and nothing runs while the window isn't shown.

**The sidebar in another order**: `parts/sidebar.html` with its parts in the order you like, each once.

- Something of the space's own outside `.space-pane` (its name over the favorites) goes in a `<div class="swipes">`, which slides
  with it: `address-low/rules.css` has the three rules it needs.
- Something beside the list that stays while a space slides (a rail) goes outside a `<div data-swipe-box>` around what does:
  the list is then cut at that box's edges, never drawn over the rail.
- "+" opens its menu under it in the window's upper half (`m-menu[m-below]`: turn the arrow, as `address-low` does) and over it
  in the lower; the site's card does the same by the address; tooltips always did.
- Favorites in one column are dropped over or under a tile, side by side ones left or right of it.

What holds in all of them, and what your rules must leave so:

- The bars, the dock and the page's strip are there while the sidebar is docked: write their rules under `:not([data-sidebar="hidden"], [data-sidebar="peek"])`
  (with `[m-bar-away]` there too for what's at the top: Hide Toolbar, below).
  Hidden, the page has the whole window (none of them stay, a panel or a menu bar neither); out over it, the same parts are rows of the sidebar, so each must look right as one too.
  What only a bar shows (a title, a menu's word) has the class `docked-only`.
- **Out over the page** the sidebar lies exactly on the page card: its top, its bottom, its edge at the window's side and its corners there, as
  wide as docked. Arcadia works that out for every look: place the panel with `--panel-x`, `--panel-top` and `--panel-bottom` (its height is
  `calc(100% - var(--panel-top) - var(--panel-bottom))`), turn it with `--panel-radius`, on the right with `right: var(--panel-x)`, and hide it with
  `translateX(calc(-100% - var(--panel-x) - <how far its shadow reaches>))`. With no card round the page (the frame off, "Space around the
  page" at 0, or a look whose page fills the window) the root isn't `.framed` and the same names are your own floating panel: `--float-inset` in on
  all three sides, `--float-radius` round. On a card (`.framed`):
  - its shadow is `--panel-shade`, which falls on the page alone (`box-shadow: var(--panel-shade, <your floating panel's>)`): any on the frame is a second shape round the card (Blocks alone
    fills its narrow frame with its black line, which is what its frame is);
  - the card's own line goes round them both, so the panel has none but at the page (`calc(1px * var(--m-toward-page, 1)) 0 0 <line>`);
  - it comes in without going past its place (`--peek-spring` doesn't, there), or the card shows beside it for a moment.

  A sidebar that is part of how the window is built (a dock at the side, a desktop's strip, an overlay pane) may stay flush with the window instead, and is
  whole then: 0 on all three sides, square, nothing of the page over or under it (today Adwaita, BeOS, DOS, Ubuntu). It sets `--panel-x`, `--panel-top` and
  `--panel-bottom` to `0px` for itself: the command bar's layer begins at `--panel-x` plus the width, so a wrong one leaves a strip of the page undimmed.
  Give a hidden window's rules `.framed` or not by what they need (a card, or none), never by the setting. `tests/theme/panel-shape.test.ts` measures every theme.
- **Hide Toolbar takes the whole bar at the top** ("The toolbar" below): the strip, the lid, the title bar with them and what's in
  them go, their parts are drawn in the sidebar as while it's out over the page, and the page has the room. The foot (a taskbar, a
  status bar) and the side (a dock) stay. Your root has `m-bar-away` meanwhile: write the bar's own rules under
  `:not([data-sidebar="hidden"], [data-sidebar="peek"], [m-bar-away])`, and the parts' own look in the sidebar under
  `:is([data-sidebar="hidden"], [data-sidebar="peek"], [m-bar-away])`. A look whose bar has
  the address, Back, Forward and Reload is in `OWN_TOOLBAR` (`packages.ts`).
- Margin's own toolbar over the page (`[m-page-toolbar]`) is there with the sidebar hidden, and for a developer site. Never both bars.
- The page, the Library, the resize edge, a space sliding in and the place a browser's window is put all follow `--k-strip`,
  `--k-foot`, `--k-side` and `--k-lid`. Never move `.page` yourself.
- With the Library open the page moves aside, in Margin's own window past the window's edge: the dock goes with it, and the strip
  on the page is as wide as what still shows, so the window's buttons at its end stay in reach.
- The sidebar's button stays in the window's corner on the sidebar's side (or on the page's strip): it's there with the sidebar
  hidden too.
- With the sidebar on the right the bars are still the whole window's. `--k-x` is the window's left edge from the sidebar's.
- Leave a place that moves the window (`m-drag-region`, the `spacer` in `top`), with no button on it.

### What there is to work with

- **The classes on the window** come from `packages.ts` `ARCADIA_LOOKS` (`look-bar`): `bar`, `strip`, `foot`, `side`, `lid` (above), `title` (the space's name over the
  favorites), `rows` (favorites as rows), `names` (the spaces' names at the bottom, in a bar with the room for them), `cards` (rows on
  cards of its own, whatever the space's background), `sites` (a tab marked by its site: `sameSite`), `lozenge` (with Margin's toolbar
  over the page, the sidebar's button is a lozenge at the far end of its title bar).
- **Tokens**, set on `.arcadia.<id>`, light and dark in one place (`light-dark()`). base.css hands them on wherever Arcadia sets its
  own (a space sliding in, a background, more contrast, menus, Settings), so use them in an owned part too and every setting
  works in it:

  | For | Yours to set | In a rule, use |
  |---|---|---|
  | the ground | `--k-base-light`, `--k-base-dark`, `--k-tint`, `--k-tint-dark` | `--ground`, `--frame`, `--space-color` |
  | words | `--k-fg`, `--k-muted`, `--k-font`, `--k-size`, `--k-weight` | `--fg`, `--muted`, `--icon` |
  | the accent | `--k-accent`, `--k-own` (how much of the space's color) | `--accent`, `--on-accent` |
  | rows | `--k-hover`, `--k-press`, `--k-active(-fg, -shadow, -weight)`, `--k-behind`, `--k-line` | `--hover`, `--press`, `--active`, `--behind`, `--rule` |
  | fields | `--k-field(-hover, -fg)` | `--field`, `--field-hover` |
  | what floats | `--k-surface(-fg, -muted, -line)`, `--k-select(-fg)`, `--k-shadow` | the same |
  | Margin's pages | `--k-page`, `--k-page-card` | the same |
  | sizes | `--k-row`, `--k-gap`, `--k-row-pad`, `--k-tile`, `--k-r`, `--k-r-field`, `--k-r-card` | the same |
  | icons | `--k-icon`, `--k-icon-gap`, `--k-mark`, `--k-mark-menu`, `--k-folder` | the same |
  | controls | `--k-switch(-h, -r)`, `--k-knob…`, `--k-on`, `--k-off`, `--k-check` | the same |
  | a bar | `--k-bar`, `--k-caption` (a title bar), `--k-address…`; `--k-strip`; `--k-foot` (a taskbar) | the same |

  Over a space's background the sidebar's `--fg` and the rest are Margin's, to be read on it: `--k-fg` isn't. Use the short names.
  For your own colours use `color: var(--k-over, <yours>)` (`--k-over-2` for quieter words) and
  `background: var(--k-clear, <yours>)`. They pick up the background's ink and let the ground show through.
  A rule under `[m-background]` follows the window and would change colour at landing when only one space has a background.
- **What each part can show** ("The view model" has the fields): `top` `window`, `tab`; `address` `address`; `favorites` `favorites`;
  `title`, `rows` `space` (draw `space.pinnedFlat` and `space.rows`; its count is `space.tabCount`); `player` `mediaDeck`; `bottom` `spaces`;
  `library` `library`; `palette` `palette`; `menu` `menu.panels`; `loader` `pageLoader`; `launcher` `launcher`; `settings` `settingsTab`;
  `settings-form` `settingsForm`; `preview` `preview`; `quick-bar` `quickBar`; `folder-card` `folderCard`; `space-editor` `editor`; `create-space`
  `newSpace`; `notice`, `prompt`, `toast` theirs. The window's (`window`, `space`, `spaces`, `tab`, `address`) can be shown anywhere in it, so a title bar
  can have the space's name and the page's. In a guarded part (`menu`, `notice`, `prompt`, `space-editor`, `loader`, `toast`, `preview`,
  `quick-bar`, `picker`, Settings' fields) words you write yourself are taken out: only bound ones show ("Security rules").
- **What Margin draws itself** (Edit Theme Color, the site panel, the store, the quit question …): its `--own-*` tokens, then
  `@layer margin-<name>` blocks, in look.css or in `parts/<name>.css` by the same name (`node scripts/look-part.ts` lists them),
  and `own-<name>` arrangements in look.html's `own` part ("What Margin draws itself", below).
- **Icons**: one `<g id="name">` a line in `icons.svg`, the same names in every look. The build puts them where the template says
  `<!-- icon: name -->`, and Margin draws them in its menus, panels and command bar (`ui/look-marks.ts`). Never Arcadia's,
  another look's, or a system's own symbols.
- **The window's buttons** are a small piece, `controls`: Arcadia's own stand between `<!-- look: controls -->` and
  `<!-- /look: controls -->` in its template, and a look has parts.html's there, three plain dots in its ink (`--dot` and
  `--sign` on `.window-controls`, base.css, recolour them), until its `look.html` has `<!-- part: controls -->` (or it owns `top` and `library` and draws them there): its own
  markup, signs and order. Elsewhere than the start of the top row: move the box with CSS (it's an item of
  `.top`, which is the bar across the window where there's one), and take back the room kept for it, `--k-lead` in bar.css.
  The part comes twice: the second is the Library's, which covers the sidebar, so they stay where they were as it comes in
  (`.library > .window-controls`: `--pad` from the left, `--buttons-top` from the top, the row's own top in your look; a look
  with a bar or a strip across the window keeps that one's and hides this).
  `tests/theme/window-buttons.test.ts` holds each look to all three, there and pressable at every width on both sides.
- **The ground** is told in `ui/theme-grounds.ts` too, within a step of what the CSS gives.

### How much room the spaces take

The tab list gets at least 70% of a 1073 px window's height in a 264 px sidebar with nothing playing. At 200 px and out over
the page it gets at least 66%. Take that room from gaps, decoration and repeated words. Keep the controls, even when folded.

- **Use one row up to 40 px high or a rail up to 44 px wide.** Leave at least 20 px to press each space. Seven fit at 200 px.
  For more than fit, let the row scroll (`overflow: auto hidden` and `m-fit="items"` bring the current space into view), or
  show the other spaces as dots as Arcadia does. Keep New in reach.
- **Give each space a clear mark.** Aim for at least 3:1 against its ground. On a pale gradient even a full-strength ✨ can be hard
  to see. Two or three layers of `text-shadow: 0 0 1px` in the foreground color outline it. Without an icon, use the space's first
  letter on its color, a folder, a drive or a number.
- **Say the current space's name once**, on a single line up to 32 px high where the person renames it (`m-rename="space"`).
  A theme with a large headline can keep it when docked at 240 px or wider in a window at least 820 px high.
  Show other spaces' names only in a bar across the window or a docked sidebar at least 300 px wide. Their tooltips
  (`.chip-tip`) and VoiceOver labels (`s.label`) give the names everywhere else.
- **Keep tooltips clear of the scroller.** Position them from the bar, leaving the button unpositioned, or use `fixed` with
  an explicit edge or anchor. A static position can point back to where the button was before the row scrolled. Leave room
  for a long name to wrap inside the window.
- **Playing costs at most 56 px**, margins included. Show the title and pause button at rest. Other tracks and controls can
  appear over the list on hover and keyboard focus (`.mini-player:is(:hover, :has(:focus-visible))`). Keep the button
  under the pointer still. Clip a folded menu's cells so focus can open it and VoiceOver can reach them.

`tests/theme/spaces-room.test.ts` checks the room, targets and player with seven spaces, and tries one, fifteen and 25 at
the ends of the width range. `tests/theme/every-theme.test.ts` checks the tooltip over the player both docked and out over the page.

### As quick as Arcadia

`tests/theme/bench-motion.ts` measures it, Safari's engine first. On the sidebar's lists no `letter-spacing`, no `:has()` that
counts rows (counts come from the view model: `space.crowd`) and no variable of its own on every row: each made a space's
switch about twice as long. No `filter: drop-shadow()`, no mask over the whole window. Animate only `transform` and `opacity`. A
highlight comes and goes at once, never in a transition. A space sliding in from another theme is a still copy, so nothing
seen at rest may wait for an animation or the pointer ("Motion").

### Checking a look

```sh
node scripts/look-part.ts --check <id>                                   # what's lost, the size
node --test tests/looks.test.ts tests/looks-parts.test.ts tests/look-options.test.ts   # its package, icons, ground, parts, shape, options' names
MARGIN_TEST_LOOK=<id> node --test tests/theme/looks.test.ts              # its window in both engines, every button pressable
MARGIN_TEST_THEMES=<id> node --test tests/theme/theme-options.test.ts    # its options; so for any test with themesInScope(
```

`node --test --test-name-pattern` runs nothing here, and says it passed: these tests are made as they run.

The size cap is 256 KB of CSS and of HTML as built, with 5% kept free. An owned part's shared rules make room for yours (the
Library's are 76 KB). What isn't owned is Arcadia's: a class or a part changed in `arcadia/` or `looks/` reaches every look that
doesn't own it, and a new function in Arcadia's part fails the check of each look that does until it has it too.

## Seeing all of a theme

`node scripts/theme-sheet.ts luna` draws every surface of a theme, light and dark, with no app and no screen: the window in
each of its forms, every row's states, the Library, the command bar, the menus, Settings, the store, notices, splits, a
space sliding in from another theme. A PNG each at 2x and sheets of them with their names, in `dist/theme-sheet/luna/`, in
about twenty seconds (under a minute on a busy Mac).

- `--only palette,settings`: some of them (a name, a group, or how a name begins); `--mode dark`; `--out <folder>`.
- `--across settings`: those in all the built-in themes, side by side (`--themes luna,aqua`: in these).
- `--list`: every surface, and what can't be drawn this way and why.

What it draws is in `scripts/theme-surfaces.ts`: a new surface is one entry there. `tests/theme/theme-sheet.test.ts` fails when
one no longer draws.

`node scripts/theme-audit.ts luna` goes over the same surfaces and lists what can be measured: words too weak for their
ground (under 4.5 to 1, or 3 for large ones), words cut off with nothing to say so or lying over each other, things past the
window's edge, buttons covered, small to hit or without a name for a screen reader. `--only`, `--mode` as above; `--color
'#e84393'` with the space in another color; `--json <file>`. A finding is a place to look, not a verdict. Two minutes for all of it.

## A built-in's pictures

The theme store shows each built-in theme in pictures of it (`ui/theme-store/pictures/`), drawn from the theme itself over
one invented library. After a change to a built-in's template, styles, fonts or settings, draw its pictures again:
`node scripts/theme-pictures.ts --only <id>` (all of them, with no `--only`, takes about ten seconds). It writes the
pictures and what they were drawn from; `tests/theme-pictures.test.ts` fails while they're older than the theme. A new
built-in also needs its tagline and description in its `theme.json` and a place in `ui/theme-store/catalogue.ts`.

## A built-in's options

What a person can change on a theme's page in the store (`ui/theme-options.ts`) changes the numbers in the theme's own
styles, found by the name of what they're for: `--row-h` and `--tile-h` (a look's `--k-row`, `--k-tile`), `--frame-inset`,
`font`, `border-radius` and the like. So a built-in keeps those in one place each and sizes a row's parts from them
(`calc((var(--row-h) - 24px) / 2)`). `tests/theme/theme-options.test.ts` draws every option in every theme and fails when
one does nothing, cuts words off or makes them hard to read. A new built-in says there what doesn't suit it.

So a part a look owns keeps the names. One that lost one is told which, in which file and rule, and for which option:

```sh
node scripts/look-part.ts --check <id>                                  # at once (also in tests/look-options.test.ts)
MARGIN_TEST_THEMES=<id> node --test tests/theme/theme-options.test.ts   # drawn: that what's found is enough
```

| Option | What it finds |
|---|---|
| Text size | `font-size` and `font` in px under 24, `--k-size`. Not `rem`, a word, or px kept in a variable of your own; `em` follows its parent |
| Font | text in `var(--k-font)`, or inherited. Another face (a title's, code's) stays |
| Row height | heights made of `var(--k-row)`: the rows, and favorites that are rows |
| Favorites | tiles as high as `var(--k-tile)`, with an `.avatar` or `.fav` in the `.favorite-tile` |
| Corners | `border-radius` in px, or `var(--k-r)`, `var(--k-r-field)`, `var(--k-r-card)` |
| Space around the page | `--frame-inset` in px, on `.arcadia.<id>`; the theme's own number is also in `GAPS` (`ui/theme-options.ts`) |
| Shadow around the page | `.page` and, after it, `.card-edge` |
| Accent color | `var(--accent)`; what the look starts it with is `--k-accent` |
| Space's color in the window | `--k-tint` and `--k-tint-dark` in %, used as `var(--space-color) var(--k-tint)` |

A variable worked out from one of these is as good (`--rh: round(var(--k-row), 2px)`). An option a new design has no use for is taken off
the theme's list in `ui/theme-options.ts` (`SQUARE`, `LINED`, `FLAT`, `TILED`, `GAPS`), and one it now has is put on it.

What one theme alone has (its color schemes, its pattern, its glass) is in `ui/theme-own-options.ts`. A color scheme is one
function from color to color, used on every color of the theme's styles, on the ground Margin draws for it
(`ui/theme-grounds.ts`) and on Margin's own panels in it: so a built-in writes its colors out (`#rrggbb`, `rgb()`), not as
words. Every built-in has at least one option of its own; what each finds is in `scripts/look-options.ts` `OPTION_FINDS`.

## Making and importing a theme

1. **Start from a copy** of `skills/margin-theme/template/` (it uses most
   bindings, behaviors and parts) or `arcadia/`.
2. **Give it your own `id`** in `theme.json`: lower-case letters, digits
   and dashes, not a built-in's. Bump `version` each time you change it.
3. **Keep the folder's layout:** `theme.json`, `theme.html` and
   `theme.css` at the top, fonts in `fonts/`, images in `images/`,
   licences and notes as `.txt` or `.md`. Two folders deep at most, 64
   files at most. Nothing else goes in: no scripts, no other kinds of file.
4. **Fonts:** woff2 only, each with its licence text beside it (the SIL OFL
   for Google Fonts). No font services, no addresses anywhere.
5. **Keep the ways back out:** the `launcher`, `settings`, `prompt` and
   `notice` parts, with `<m-launcher>`, `<m-prompt>` and `<m-notice>` in
   the window's tree and `<m-settings>` in the launcher part. An import
   without them is refused: Settings has the way to another theme.
6. **Check it** as Margin will: `npm run theme:check ~/my-theme` (Margin's own
   import check: what's wrong, what it would remove, motion that may not be
   smooth), and before you share it `MARGIN_THEMES=~/my-theme npm run test:security`.
7. **Work on it live:** in Margin, Themes (in the command bar) › Load Unpacked…, pick the
   folder, look at the preview and choose Use Theme. Margin then follows the
   folder: each save is checked and drawn at once when it passes. When it
   doesn't, Themes says why under Load Unpacked and the last version
   that passed stays drawn. Keep the same `id` while it's linked. Unlink it
   on its page there (it stays as it was last drawn).
   **With Claude:** `npm run skill:build` makes the margin-theme skill in
   `dist/skills/margin-theme` (this guide, a template theme, and Margin's
   checker for Node alone). Put that folder in `~/.claude/skills/` and ask
   Claude Code for a Margin theme; it checks each change as Margin will.
8. **Share it** as one file: zip the folder and name it
   `my-theme.margintheme`. Finder's Compress works (rename the `.zip`), and
   so does `npm run theme:pack ~/my-theme` (it also checks it, and says what
   it left out). It packs `theme.css` minified (comments and spaces no rule
   needs left out; your folder keeps its copy as written), so comments don't
   count against the 256 KB a style sheet may be. A zip you make yourself, or
   a folder imported as it is, is measured as written.
9. **Import it:** in Margin, Themes (in the command bar) › Import Theme…, pick the
   folder or the `.margintheme` file, look at the preview, and choose Use
   Theme. Importing the same `id` again replaces it. Remove it on its page
   there.

What Margin does with it:

- It checks the theme when it's imported and every time it loads, with the
  rules under "Security rules" below. What it removed is listed in the
  preview, by count and kind.
- A `.margintheme` file must be a plain zip: stored or deflated entries, no
  links, no encryption, no zip64, at most 4 MB and 70 entries, nothing
  before the first entry. If everything is in one top folder
  (`my-theme/theme.json`), that folder is the theme. Finder's `__MACOSX/`
  and `.DS_Store` are skipped.
- Imported themes belong to the Mac: Margin.app keeps them (in
  `~/Library/Application Support/Margin/themes/`), and every profile and
  browser can use them. Each space has its own theme.
- If Margin can't draw your theme (it's refused, or its page is too small
  to use), it draws Arcadia and says so. Settings › Appearance says why,
  and so does Margin's log (`npm run log:app`).

## The template

| Write | What it does |
|---|---|
| `{{space.name}}` | text from the view model; dotted paths only, never expressions |
| `<m-for each="space.today" as="t" key="id">…</m-for>` | a keyed list (`key` defaults to `id`) |
| `<m-for each="library.items" as="r" window>…</m-for>` | a long list drawn windowed: only the rows near the view (below, "Long lists") |
| `<m-if test="space.hasToday">…<m-else>…</m-else></m-if>` | a condition; `test="!path"` negates |
| `title="{{t.title}}"` | a bound attribute: `aria-*`, `data-*`, `title`, `alt`, `hidden`, `disabled`, `lang`, `dir`, an input's `placeholder` |
| `m-attr:aria-pressed="{{s.active}}"` | the same, one value (`false`/null removes it) |
| `m-class:active="{{t.active}}"` | a class while the value is true |
| `data-motion-class="active"` | with the class binding above, the element gains `[m-changed]` after the first change to `active` and keeps it for its lifetime. Use `.item.active[m-changed]` for an animation that skips the initial draw and inert swipe previews. Respect reduced motion. |
| `m-style:--chip="{{s.color}}"` | a CSS variable (checked: no `url()`, strings, escapes) |
| `<img m-icon="{{t.icon}}">` | a stored `data:` icon, nothing else |
| `m-action="tab.activate" m-arg="{{t.id}}"` | on a `button` or `a`: a click runs one of Margin's actions |

Margin's slots:

| Slot | Shows | While |
|---|---|---|
| `<m-page>` (one, required) | the browser's page: its box is the page's place, where Margin.app puts the hosted window (its insets and corner radius reported to the host); never paints, never takes the pointer | always |
| `<m-menu>` | the `menu` part; placed by Margin at `--m-menu-x`, `--m-menu-y` | `menu` |
| `<m-folder-card>` | the `folder-card` part (a closed folder's tabs, the pointer resting on its row, below); placed by Margin at `--m-folder-card-x`, `--m-folder-card-y`, `m-left` on it where the sidebar is on the right | `folderCard` |
| `<m-editor>` | the `space-editor` part | `editor` |
| `<m-palette>` | the `palette` part (or draw it yourself inside `<m-if test="palette.open">`) | `palette.open` |
| `<m-notice>` | the `notice` part (while the command bar is open, `m-bar-open` on the theme's outermost element, its first element is lifted over the bar, and lowered to the window's foot where it would cover the field) | `notice` |
| `<m-prompt>` | the `prompt` part | `prompt` |
| `<m-toast>` | the `toast` part (guarded: Margin's transient toast pill, e.g. `Copied URL`) | `toast` |
| `<m-preview>` | the `preview` part (guarded: the preview card and Quick Tab, below) | `preview` |
| `<m-preview-page>` (only in the `preview` part, one, empty) | where the card's page goes: Margin.app puts the card's Safari window exactly over it (measured as laid out, like `<m-page>`); never paint it while the card is `ready` | inside the part |
| `<m-launcher>` | the `launcher` part (Margin's new-tab page) | `launcher` |
| `<m-page-loader>` | the `page-loader` part (Margin.app: the page card while an item opens) | `pageLoader` (the page card is `loading`) |
| `<m-settings>` | the `settings` part (put it in your launcher) | `settingsForm` (Settings open) |
| `<m-quick-bar>` | the `quick-bar` part (guarded: Margin's own bar over a quick window, below); Margin's own when a theme has none | `quickBar` |
| `<m-picker>` | the `background-picker` part (guarded: Edit Theme Color drawn by your theme, below); placed by Margin at `--m-picker-x`, `--m-picker-y` | `picker` |
| `<m-window-controls>` | the window's three buttons, yours to draw ("The window's buttons" below); Margin's plain ones when it's empty and there's no `window-controls` part | `window.buttons` |
| `<m-drag-region>` | where a drag moves the window and a double-click zooms it: never over a button | always |

Parts are `<template m-part="name">` anywhere in the template: `menu`, `folder-card`,
`menu-item`, `space-editor`, `palette`, `palette-row`, `notice`, `prompt`,
`toast`, `preview`, `quick-bar`, `launcher`, `settings`, `window-controls`, `page-loader`, `background-picker`. What a theme puts
inside a slot is used when it has no part for it.

A slot's way out: when its "While" stops holding, Margin marks the slot `m-closing` (inert, taking no pointer). A
theme that gives it a way out says so on the slot, `--m-exit: 1` while it's closing, and starts CSS animations
(keyframes) with the mark; Margin takes the part away once those have ended (at most 400 ms; no animation named on
the slot or in its part once it's marked, as with Reduce Motion's `animation: none`: at once). Without `--m-exit`, it goes at once, as before. Arcadia's menus fade out
so: `m-menu[m-closing] { --m-exit: 1 }` and `m-menu[m-closing] .tab-menu { animation: … }`. Shown again before then,
the slot drops the mark and keeps the part.

### The window's buttons

Close, minimize and full screen are your theme's, in its own style, order and place, in Margin's own window whatever its
mode. macOS's and Windows' own aren't shown. Put them in `<m-window-controls>` (or a `window-controls` part), as ordinary
buttons:

```html
<m-window-controls class="controls" m-attr:data-front="{{window.focused}}" m-attr:data-full="{{window.full}}">
  <button m-attr:aria-label="{{window.closeLabel}}" m-action="window.close">…</button>
  <button m-attr:aria-label="{{window.minimizeLabel}}" m-action="window.minimize">…</button>
  <button m-attr:aria-label="{{window.fullLabel}}" m-action="window.fullscreen">…</button>
</m-window-controls>
```

- `window.close` closes this Margin window; its tabs stay in their spaces. `window.minimize` puts Margin away, a click in
  the Dock or the taskbar away (over the whole display on the Mac: all of Margin, as Hide Margin). `window.fullscreen` goes
  between a window and full screen where the app has both; on the Mac, where Margin always covers the display, between
  Margin around the page and the page alone, to the display's edges. `window.fullLabel` says what a press does now and
  `window.full` which way it is: draw the third sign by it.
- `window.focused` is false while another app is in front: make them quieter, still there to press. The pointer on any of
  them is `:hover` on their box (`.controls:hover .sign`), so every sign can show at once, as on the Mac.
- Give each a name (the three labels), a focus ring and at least 20 × 20 points to press, and keep them off a
  `<m-drag-region>`. They're in your sidebar's top as a rule: check the narrowest width, both sides, and the sidebar out over the page.
- An empty `<m-window-controls>` gets three plain dots in your text colour, in the middle of its box, signs on hover. A
  theme that shows the box only in a window (`[data-mode="windowed"]`) shows them only there.
- `window.minimise`, the action's name until 2026-12-28, still works.

### Long lists (`window`)

A list of hundreds of rows (the Library's archived tabs) costs memory for every row drawn, seen or not. Mark its
`<m-for>` `window` and Margin draws only the rows near the view: those in it and two of its heights before and after,
drawn again as it scrolls (before the frame is painted), its size changes or its items do. The rows not drawn are stood
for by two empty `<m-spacer>` elements, one before the rows and one after, as tall as those rows would be, so the
list's height, its scrollbar and every drawn row's place are what they'd be with all of it drawn. For that:

- The list's parent element is the one that scrolls (`overflow-y: auto`), and holds nothing else; its rows go down it
  in one column (block, or a flex column), never a grid or side by side.
- A drawn row is measured: from its first element's top to the next row's. A row never drawn is taken as tall as the
  drawn rows of its kind (its item's `kind`: the Library's `day` headings and `archived` rows), so rows of one kind
  should be one height (a fixed `height`), as Arcadia's are; no vertical margins on them.
- Never style a row by its place among its siblings (`:nth-child`, `:first-child`, `+`): the spacers and the rows not
  drawn change those.

### A quick window's bar (the `quick-bar` part)

A link from another app while you're elsewhere opens in a quick window: a Safari window with Margin's own
bar laid over its toolbar, in a panel of its own (docs/LINK-ROUTING.md). The theme draws that bar in its guarded
`quick-bar` part, alone in the panel's page: give the part's root your theme's root class (its variables), and draw the
bar as tall as `--qb-height` (the toolbar it covers) with its top corners at `--qb-radius`. `quickBar` has `field` (the
profile and the host, or "Copied"; the two apart as `profile` and `where`), `openIn` ("Open in ⟨space⟩"; the space alone
`spaceName`), `color` (that space's, for `--space-color`), `key` (⌘O), `spaces` (the other spaces: `id`, `name`, `emoji`,
`color`), `hasSpaces`, `menuOpen`, `blurred` (its window hasn't the keys) and `labels`. Its buttons:
`quickBar.close`, `quickBar.minimize`, `quickBar.zoom` (the window's own buttons; give them the class `quick-light` and
`quick-close`, `quick-minimize`, `quick-zoom` for macOS's look), `quickBar.copy` (the field), `quickBar.open`,
`quickBar.menu` and `quickBar.openIn` (a space's id). Hover is `[m-hover]`, never `:hover` (its panel is hardly ever key).
- **The space's background**: an element marked `m-ground="space"` (the bar) has it drawn on it, as the Library's cards, and
  your part's root gets `m-background`, `m-appearance` and `--m-fg` and the rest, as your theme's root does in the window.
- **A menu to type in**: with `<input m-input="quick-space">` in it the menu has the keys while it's open. Draw
  `quickBar.choices` then, not `spaces`: every space that matches, the one it opens in first (`id`, `name`, `emoji`,
  `iconless`, `color`, `chosen`: the one Return takes), `hasChoices`, and `labels.search` and `labels.none`.
- **The menu's room**: 12 rows of 30 pt and 8 more, or as your root says: `--quick-rows`, `--quick-row`, `--quick-menu`.

Every built-in draws its own (a look's `parts/quick-bar.html`).

### A closed folder's card (the `folder-card` part)

The pointer resting on a closed folder's row (`folder.toggle`) shows the folder's tabs beside the sidebar. A theme with
no `<m-folder-card>` has no card. `folderCard` has `id`, `name`, `rows` (the folder's pins, as in `space.pinned`, those its
field's text finds, each with a `note`: "9 months ago" since its tab was last in front, else its site), `hasRows` and
`labels` (`search`, `none`). Give each row `m-action="pin.open"`: the one Return opens, the pointer's or the arrows', has
`m-chosen`. Its field is `<input m-input="folder-search">`.

### The preview card and Quick Tab (the `preview` part)

Margin.app shows a link in a preview card over the page (Shift+click, or a click to another site from a pinned tab or a
favorite) and Quick Tab (⌥⌘N: an address field first) in the theme's guarded `preview` part, in `<m-preview>`. The card's
page is a Safari window of its own that Margin.app places exactly at your `<m-preview-page>`, so lay the part out with
it in mind:

- **Where.** While a card is up the root has `--m-page-left`, `--m-page-top`, `--m-page-right`, `--m-page-bottom`
  (px from the window's edges: the page's place) and `--m-page-radius`. Put `<m-preview>` over the page area with them
  (`position: fixed`, those four as its edges, `overflow: hidden`) and the card inside it. The built-in themes centre
  the card with 8% of the page area beside it and 7% above and below, at least 420×320 for its page, under a 52 pt bar
  (`left: clamp(0px, 8%, calc(50% - 210px))` and so on: no transform in its place, which the card's motion owns).
  **The bar must be opaque and cover at least the 52 pt above `<m-preview-page>` across its width:** the card's Safari
  window keeps its full-screen toolbar window resting just above its page, and anything of it not under an opaque part
  of yours shows through the dim (and takes hovers).
- **The page.** `<m-preview-page>` is measured as laid out (offsets, not the box as drawn: a scale on the card never moves
  the window). While `preview.loading` (its window isn't in place yet) paint it opaque (your panel's colour, a spinner):
  the window is under it. Once `preview.ready`, it must be clear and take no pointer (`pointer-events: none`): the card's
  window shows through and takes the clicks. As it goes (`preview.closing`) paint it again, in its page's own colour when
  that's known: `background: var(--m-peek-color, <your ground>)`, or a dark page turns light for that moment.
- **The dim.** Dim the page area around the card only, never over `<m-preview-page>`: Margin's window is above the hosted
  windows, so a dim drawn over the card's page darkens it. The built-ins use an element at the card's place with
  `box-shadow: 0 0 0 100vmax <dim>` (`<m-preview>`'s `overflow: hidden` keeps it in the page area); light and dark each
  their own strength. Once the card's window is in place the dimmed area takes no pointer (Margin.app catches a press
  there and closes the card); while it loads, and for Quick Tab's field alone, a full-size button with
  `m-action="preview.close"` under the card takes it.
- **The bar.** `preview.back`, `preview.forward`, `preview.copyUrl`, `preview.expand` (into the space, also ⌘↩), `preview.close`
  (also Esc and ⌘W), the address (`preview.host`); Quick Tab: `<input m-input="preview">` (Return takes it as the palette
  does: an address, else a search; Escape closes) in `<m-if test="preview.isQuickTab">`, with `<m-preview-page>` hidden.
  Its words are Margin's (`preview.labels`).
- **No bar, where the app hides the window's own** (`preview.bare`: Margin.app on the Mac): the card may be its page alone,
  `<m-preview-page>` flush with the card's top, with your buttons beside it (Arcadia's three round ones). The card's window
  keeps its title bar under what Margin draws right above the card, else at the card's top, and there Margin paints it over in
  the page's own colour with the card's corners (`border-radius` on the card, `overflow: hidden`). It may also lie over the
  page's toolbar: start `<m-preview>` `--m-bar-height` higher, dim that part too and put a button with `preview.close` over
  it. Where `bare` is false (Windows, another browser's card) draw the bar.
- **Motion.** Open: the dim fades in and the card comes from `scale(0.96)` and `opacity: 0` in about 150 ms; close
  (`preview.closing`, then the part is gone 150 ms later): the reverse. Transform and opacity only; with
  `prefers-reduced-motion`, opacity only.
- **Out of the clicked link.** Put `m-preview-card` (no value) on the card's box, the element holding the bar and
  `<m-preview-page>`. A card a page's click opens then grows out of that link and closes back into it: Margin plays that
  box itself (one scale and a move from the link's box to its own, its bottom cropped while the link is wider than the
  card's shape, a fade in; your own open and close are overridden meanwhile), and the card's window is put in place only
  once it's there. While it's on its way `preview.morphing` is true: its window isn't there, so dim the **whole** page
  area then (no hole: the built-ins turn their dim element into a full cover with `inset: 0`, no `box-shadow`, the dim
  as its background), and keep `<m-preview-page>` painted (`preview.ready` stays false). Closing back into the link,
  `preview.closing` and `preview.morphing` are both true while Margin holds the card over its window, then plays it. Once it's `ready`, a short
  `transition` of `<m-preview-page>`'s background makes its cover fade out over the window (never when it goes: put the
  `transition` on the `ready` state only). Without `m-preview-card`, or with `prefers-reduced-motion`, your own motion
  plays as before.

A theme with no `preview` part (or no `<m-preview>` with anything in it) gets Margin's default card (`m-preview[m-default]`,
drawn in `Canvas` and `CanvasText`, restyled with rules on `m-preview[m-default]`; its own pieces are `[m-preview-card]`, `[m-preview-bar]`,
`[m-preview-host]`, `[m-preview-field]`, `[m-preview-button="preview.…"]` and `m-preview-page`, `[m-quick-tab]` on it for
Quick Tab): the same place, bar and motion. A
`preview` part with no `<m-preview-page>`: Margin.app puts the card's window at that default place, under whatever you draw.

**Never paint under `<m-page>`.** The browser's page shows through it: in a
page, Margin's UI lies over the page, and in Margin.app the page slot is a
hole in Margin's window. Draw a ground around the page as the page card's
spread `box-shadow` (Arcadia's frame), or mask it out (the example's dots).
Margin lets the pointer through to the page over the slot, past your root's
own background; what you draw over the page (a sidebar out over it, a
dialog) still takes it. Two of Margin's slots are the exception, and paint
over the page's place on purpose: `<m-launcher>` (Margin's new-tab page) and
`<m-page-loader>` (below).

**Switching to a space with another theme** needs nothing from your theme. While the page card moves from the old
theme's place to yours, Margin keeps your theme out of the card wherever it is on its way: the card's own fill and
corners, everything beside it, and the `::before` and `::after` of every element it's in, at any depth (`<m-page>` may
sit in a wrapper of your own). Margin's own pages in the card (the launcher, Settings, the loader) move with it. What it
can't take out is a wrapper's own background or shadow drawn over the card's way, since that wrapper also holds the
card. Draw your ground as the card's spread shadow, a pseudo-element or a sibling layer, as the built-in themes do.

**The page card's state (Margin.app).** In Margin.app, Margin's window is
*in front of* the app or browser window it hosts: that window sits under it,
in the page's place, and everything you draw around and over the page (your
frame, the card's rounded corners, the palette, a menu) is drawn over that
app. The runtime tells you what the page's place holds with an attribute on
your root element, `m-page-state`:

| `m-page-state` | The page's place | What to draw there |
|---|---|---|
| `shown` | a hosted window is in place and ready, seen through the hole | **nothing**: no background, shadow or pseudo-element inside `<m-page>`'s content box; your frame and the corners outside the card's curve are yours, over the app. The pointer goes through to the app there. |
| `loading` | an item is being opened, made ready or fitted again | an opaque card with a loader: whatever happens to the app behind it isn't seen. The pointer is Margin's. |
| `empty` | nothing to show | your launcher, as before. |
| `elsewhere` | its item is shown in another Margin window | your card, still (no loader running), with Margin's words ("Notes is in another window. Click to show it here."); the pointer goes through to the window. |
| `minimized` | its item's app has only minimized windows | your card, still, with Margin's words ("TextEdit is minimized.", or "… and can’t be shown here."); Margin draws its own **Show It Here** over it when the window can be brought back (below). |
| `outside` | its item can't be shown as it is: its app or browser is open outside Margin, or it couldn't be opened | your card, still, with Margin's words ("Chrome is open outside Margin.", "Couldn’t open “Notes”"); Margin draws what to do about it and one button over it (below). |
| `outside` | its item's app is open outside Margin, in a window of the person's own | your card, still, with Margin's words ("TextEdit is open outside Margin."); Margin draws its own **Open in Margin** over it (below). |

```css
.root[m-page-state="loading"] .page { box-shadow: 0 0 0 1px var(--line), var(--frame); }
```

The loader is the `page-loader` part, shown in `<m-page-loader>` while the
state is `loading` (place the slot yourself: a sibling of `<m-page>` laid
over it). It's one of Margin's guarded parts: only Margin's words show in it,
`{{pageLoader.label}}` ("Opening Safari…") and `{{pageLoader.name}}` (the
app's or the item's name); shapes and icons are yours. While an app waits for
the keys it reads as it starts to be let go (⌥ ⌘ held open Music in safe
mode), the label says so instead ("Let go of ⌥ ⌘ to open Music"): keep it
on one line or let it wrap, it can be longer than "Opening …". On the start
screen the same words are Margin's own `<m-startup> [m-startup-keys]` under
your marks.

`{{pageLoader.icon}}` is the icon of what's opening: the app's own for an
app, the hosted browser's (Safari's) for a web page, a 64 px PNG `data:`
image (sharp up to 32 px on a 2x display), or null when Margin has none (an
app that isn't installed, before the list of apps is read). It binds the way
a row's icon does, and only in the loader: an `<img m-icon>` in the
`page-loader` part or its `<m-page-loader>` slot, or a test (`m-if`,
`m-class:`); anywhere else, as text or as another attribute's value, the
sanitizer removes it. Wrap it in `<m-if test="pageLoader.icon">` so a loader
with no icon draws as it did. (Why the browser's icon for a web page and not
the page's own: it's the browser that's being opened and brought in behind
the card, its icon is always there and sharp, and a site's icon is often a
16 px one, blurred at a loader's size.)

```html
<m-page class="page"></m-page>
<m-page-loader class="page-loader"></m-page-loader>
<template m-part="page-loader">
  <div class="loading-card">
    <m-if test="pageLoader.icon"><img class="app-icon" alt="" m-icon="{{pageLoader.icon}}"></m-if>
    <span class="spinner"></span><p>{{pageLoader.label}}</p>
  </div>
</template>
```

While the state is `minimized` and the app's window can be brought back,
Margin lays its own `<m-page-restore>` over the page's place (as it does
`<m-page-slow>`, "Safari is taking a while…"), holding one button, `[m-restore-action]`
("Show It Here"), its middle 100 px below the page's centre: under your
card's words when they sit within about 60 px under the centre, as every
built-in theme's do. Its click asks Margin.app to bring the window back and
show it. Restyle it with a rule on `m-page-restore > [m-restore-action]` if you
want, or move it with `m-page-restore`'s `padding-top` (twice the offset)
if your words sit lower; the theme tests check it's at least 8 px under them.
While the state is `outside`, the same `<m-page-restore>` holds what to do
about it, `[m-restore-detail]` (a line or three, 13 px, from about 66 px under
the page's centre), and its one button under that: **Open in Margin**, **Quit
Chrome**, **Try Again**, **Open System Settings**… (`ui/page-card.ts` has them
all). The words are drawn in `CanvasText`; give them your card's colour with a
rule on `m-page-restore > [m-restore-detail]`. Show your card in these states as you do for
`elsewhere` (`:is([m-page-state="elsewhere"], [m-page-state="minimized"],
[m-page-state="outside"])`), so the words above the button are seen; the
launcher is never drawn in any of them.

Those are where they start with a line or two of words. Margin measures your card and keeps the two one stack: more words
push what's under them down (10 px under their last line), and in a page too short for it all, your part's children go
up with it (a `transform`; one as high as the page gets padding at its foot instead). Let your words wrap in these
states. To have it all in one box of yours (MS-DOS's dialog, Gray's window), set `--m-card-gap` on `m-page-restore`, the space
under your words, and make the box higher by `--m-card-note`, which Margin sets on `m-page-loader`: the height of what it
says and its button.

A theme with no `page-loader` part gets Margin's default: the opening app's
icon (32 px, when there is one), a quiet spinner and the label, centred on an opaque card laid exactly over the page's place
with its corner radii (`m-page-loader[m-default]`, drawn in `Canvas` and
`CanvasText`: restyle it with a rule on `m-page-loader` if you only want
your card's colour). Margin fades its default out over the hosted window as
the state turns `shown` (120 ms; at once with `prefers-reduced-motion`); a
part of your own is taken out as the state changes, so a fade of yours
belongs on the card around it (`[m-page-state]` transitions), at most 150 ms.
A switch between two items that are already open never passes through
`loading` (it only comes if the item isn't in place within about 120 ms).
Outside Margin's own window (a page's own Margin) the root has no
`m-page-state`: the browser's page is always there.

An app opens in the system's light or dark, which can differ from its space's.
Margin marks what opens it then (`m-page-loader[m-loader-scheme="dark"]`, or
`"light"`; a pane's `m-pane-loader` too) and sets its `color-scheme`, so a
loader drawn with `light-dark()` or the system's colours follows by itself; one
with colours in `@media (prefers-color-scheme: dark)` needs a rule for the
attribute.

`m-starting` is on your root from its first frame until the frame after
the state's data was first drawn: draw a skeleton there if you like
(`.root[m-starting] .tabs { … }`). It's never set when the data is there at
the first draw, which is the usual case in Margin.app (its window is shown
only once its page is drawn).

Two to copy: Arcadia's, a soft tile in the space's colour with a thin ring turning in it (every look's too, in its own
colours), and the example's, an hourglass and a meter that fills
cell by cell (`steps()`). How they're built: the `<m-page-loader>` itself
is the opaque card (the page's place exactly, the card's inner radius),
see-through with `pointer-events: none` outside `loading` so that it fades
over the window that's shown (120 ms; the part in it goes at once); only
`transform` and `opacity` move, nothing while it isn't drawn, nothing at all
with `prefers-reduced-motion` (a still mark stays); sizes follow the card
(`100% - …`), so a long name is cut with an ellipsis in the smallest window.
Under `m-starting` with nothing hosted yet (`[m-starting][m-page-state="empty"]`)
the same card is drawn without words by the slot's own `::before` and
`::after`, and the sidebar draws a few placeholder rows on what's already
there (backgrounds and pseudo-elements, one soft `opacity` pulse).

### Moving the page past the window's edge (`m-page-slides`, Margin.app)

Margin sets `m-page-slides` on your root while the page area may be placed
past the window's edge: Margin's own page (nothing hosted), or a hosted
window Margin can place there (a tile of its full-screen Space, which macOS
keeps past the display's edge). It's off for a hosted window placed another
way, and never there over a browser's own page.

When something of yours pushes the page aside (Arcadia's Library), key how it moves on this:

- With `m-page-slides`: slide the page, its width kept (move its right edge
  with its left), the rest past the window's edge. A hosted window then only
  moves with it, which is cheap: it's never laid out again.
- Without it: make room (the page narrower), or keep the page where it is.
  A window that can't pass the edge would stay put while your card moved.

Move it in whole points (`round(…, 1px)`), so its width never changes by a
rounding point: a point narrower is a real resize of the hosted app. When
Margin's own slide moves the page (the Library's swipe and the box button:
`m-swipe`), it reports the page's place at each frame, so the hosted
window, a space's background cut out of the page's place and your card's
layers all move together.

### The toolbar (Margin.app on Mac)

Show Toolbar and Hide Toolbar (the View menu, the command bar, the site's controls, Settings, ⇧⌘D) mean the same in every theme.
Shown, the address, Back, Forward and Reload are above the page. Hidden, they're in the sidebar and the page has the
full height. Each theme starts as it was drawn and keeps the user's choice (`toolbar.toggle`, `ui/toolbar-shown.ts`).
`{{window.toolbar}}` says where they are: `theme` (your own bar over the page), `page` (Margin's) or `sidebar`.

A theme with a bar of its own over the page (a built-in look in `OWN_TOOLBAR`, or one made from nothing with a framed window) is
the toolbar while its sidebar is docked: Margin adds none, a split has the one bar, which follows the pane with the
keys, and your root has `m-bar-away` while it's hidden. Every other theme has Margin's bar over the page, below.

Developer Mode turns Margin's bar on for a selected site. Margin gives your root the attribute `m-page-toolbar` and puts a `<m-page-toolbar>`
inside `<m-page>`. Keep the page positioned and leave its top padding to Margin. The bar takes 40 px (32 px for the compact built-in layout)
within the card, above the hosted page and any split panes. Use the root attribute to hide your own
navigation group while keeping window controls and drag regions available.

When enabled, the toolbar also appears above hosted apps, Settings and New Tab.
Clicking a local address such as `app://notes` or `margin://settings` selects it in the
command bar. Website tools appear only on web pages.
Keep `m-launcher` and `m-page-loader` aligned with the page as usual. Margin reserves the toolbar
height above these slots and keeps their top edges square against the bar.

To keep your sidebar toggle in its usual place, give the `m-action="sidebar.toggle"` button the
class `m-toolbar-toggle`. Keep it in the sidebar header when the toolbar is on, including in Developer
Mode. Margin provides a page toolbar toggle when the theme has no recognized sidebar control.

For site controls in the sidebar, put the class `m-toolbar-address` on your `m-action="palette.open"`
address button. Margin groups that button with its site controls when displaying a website.
Use `--m-toolbar-background`, `--m-toolbar-color` and `--m-toolbar-radius` to style the bar, menu and
buttons. Keep the address readable, including long URLs. Margin handles presses and the Safari requests.
Style the address with `m-page-toolbar .m-tool-url` and check the full URL in `[m-developer]`.
On a normal page toolbar, `--m-tab-color` and `--m-tab-ink` give the active page's solid color and contrasting text when available.
Use a fallback for each, such as `--m-toolbar-background: var(--m-tab-color, Canvas)` and
`--m-toolbar-color: var(--m-tab-ink, CanvasText)`. Developer Mode leaves both unset.
Keep the bar opaque in light and dark appearances. Leave its position, height and motion to Margin
so its sides and lower edge stay attached to the page as the layout changes.

### Split View's panes (Margin.app)

While the item in front is a pane of a split and a window is hosted in the page
area, Margin puts the split's boxes inside your `<m-page>` (docs/PEEK-SPLIT.md
§4). They're Margin's own elements: a template can't write them (the sanitizer
drops any `m-pane` or `m-divider` of yours), and you never place them; you
style them.

```
<m-page m-split="row" m-split-id="…">        (or m-split="column": stacked)
  <m-pane m-pane-id="…" m-index="0" m-focused></m-pane>
  <m-divider m-index="0" role="separator" tabindex="0" aria-orientation="vertical"></m-divider>
  <m-pane m-pane-id="…" m-index="1"></m-pane>
</m-page>
```

| What | Yours to style | Margin's |
|---|---|---|
| `m-page[m-split]` | nothing new | `display: flex` (row or column) |
| `m-split-group` | nothing (a node of the split's tree, docs/FLEX-SPLIT.md step 3: rows inside columns inside rows; `m-split="row\|column"`, `m-path`) | `display: flex`, its size; panes and dividers are inside it as inside `m-page`, so style `m-pane` and `m-divider` without `m-page >` |
| `m-pane` | each pane as a card of its own (2026-11-27): its edge and shadow as your page card's (a `box-shadow` outside the box, on every side, the gap's too: panes paint above the gap), its corners (`border-radius`: your card's inside its border), the colour its inner corners are masked in over its window (`--m-pane-ground`: your gap's colour); the focused pane's ring (`m-pane[m-focused]`, the same way; or inside it: `m-pane[m-focused]::after`, `inset: 0`, `border-radius: inherit`, an inset `box-shadow` a few pixels wide, `pointer-events: none`). Nothing else inside it, no background or border: the pane's window shows there | its size: `flex-grow` by the split's ratios, `min-width` / `min-height` 220 (the least; a window that needs more is shown cut, its arrows below); painting above the gap (`z-index: 1`, `<m-page>` isolated), the grip and band title above it (`z-index: 2`); the inner corners' mask (`m-pane::before`: `--m-pane-ground` outside its corners, only where it meets another pane; its outer corners are your page card's) |
| `m-pane[m-tools]` | nothing more: with the toolbar on, each pane has its own bar above it, and Margin draws your `m-pane`'s `box-shadow` (edge, ring, shadow) and corners round bar and page together, on an `<m-pane-card>` of its own, your pane's own taken off meanwhile (`[m-tools-card]`); a `::before` or `::after` of yours reaches up over the bar too | the card, its place and size, the bar's place |
| `m-pane>m-pane-open` | a pane's arrow (docs/FLEX-SPLIT.md step 1): on a pane narrower or lower than its app, on the edge it's cut at (`[m-edge]`: `left`, `right`, `top`, `bottom`), its chevron (`::before`) pointing out; `[m-opened]` on the pane opened to fit its app, pointing back. Its background, colour, size, place along the edge, hover | when it's shown, what a press does (opens the pane to fit its app, or puts the split back), that it takes the pointer, the label |
| `m-drop-zone` | where a tab dragged from your sidebar would drop on the page (docs/FLEX-SPLIT.md step 2), on your root while it's dragged: `[m-kind="side"]` the half of the page it would take beside the page shown, `[m-kind="beside"]` the half of a pane it would take beside it (any side: docs/FLEX-SPLIT.md step 3), `[m-kind="replace"]` the pane it would take the place of (colour, border, radius, transition; a blue tint by default) | its place and size (`position: fixed`, its box), when it's shown, the drop (`split.drop`, Margin's own action), the pointer (none) |
| `m-divider` | the gap's colour (paint it as your frame around the page card: the ground Margin draws under the gap is that), a grip (`::after`), its hover, `:focus-visible` and drag (`[m-dragging]`; the root has `m-split-resizing` meanwhile); `[m-axis="row\|column"]` says which way its node runs (a column's divider is a horizontal bar: use `m-divider[m-axis="column"]`, not `m-page[m-split="column"] > m-divider`, which misses a nested node's) | the gap's size: `--m-split-gap` (8 px if you set none: set it on your root), the cursor, the pointer, the drag |
| `m-divider[m-band]` | stacked, above a pane hosted in a Safari window (on Windows a Chrome or Edge window): the band its full-screen toolbar window (its own top band) rests in; style it as the gap, and its `<m-band-title>` (the pane's name and host, Margin's text: colour, font, opacity) | its height (52 pt at least, your gap if that's more; on Windows the Chrome or Edge window's own top band instead of 52), its title's text and place |
| `m-pane[m-loading]` | that pane's loader while its window opens, as your page card's loader (its `<m-pane-loader>`: the app's icon `<img m-pane-icon>` when it's known (the loader has `[m-with-icon]` then), Margin's spinner `<m-pane-spinner>` and "Opening …" in `<m-pane-label>`; its ground (opaque: nothing behind it may show through), colours, font, the spinner's look, the places of the three and its `::before`/`::after` for a tile, a capsule or a bar; a split picked whose windows aren't open yet has every pane still opening loading at once, the split drawn) | when it's shown and when it goes (each pane once its window is in), its words, the icon's image, its box (the pane's, its corners); the other panes stay shown and usable |
| `m-pane[m-unopened]` | that pane's word when it's kept in the split but its window didn't open (its `<m-pane-unopened>`: Margin's "Couldn’t open …" in `<m-pane-label>`, what to do in `<m-pane-detail>` and its one button, `<m-pane-retry>`; background, colour, font, the button's look) | when it's shown, its words, what its button does (Try Again shows the split again, its window asked again), that it takes the pointer; the other panes stay shown and usable |
| `m-chrome` | Margin's bar over the top band of a hosted Chrome or Edge window on Windows (behaviors/chrome.ts), in its item's box (the page area's, or its split pane's): `<m-chrome-bar>` with `<m-chrome-title>` and `<m-chrome-host>`; its height `--m-chrome-bar`: background, colours, fonts, radii | when it's shown, its size and place, its words, that it takes the pointer |

The divider is dragged by Margin (the two panes beside it follow the pointer,
each stopping at its window's minimum; the hosted windows follow live where
they can), a double-click makes the panes equal, and ←/→ (↑/↓ stacked) move it
when it has the keys. Margin measures each `m-pane` with the page and places
each pane's window there: a border, padding or margin on `m-pane` moves the
window with it, so leave the box alone. While a split shows, a card edge drawn
on the page card (its border, a shadow around it) would run across the gaps:
let it stand down (a border in the gap's colour, its width kept so nothing
moves; a shadow off) and draw it on each pane instead. Keep any transition on the grip (≤
150 ms, none with `prefers-reduced-motion`): nothing about the boxes animates.
While a space's background shows (`m-background` on your root), Margin turns
the divider's colour and `--m-pane-ground` off and rounds each pane's window
in the background's own cut, so the gaps and inner corners show the background
(its colour, grain and picture) as the frame does; your colours come back
without one, and while a slide brings your own ground in over it.
The built-in themes show how (Arcadia's theme.css, "Split View"; a look's `parts/split.css`).

**Settings.** The `settings` part lays out Margin's form: `settingsForm.groups[]`,
a card for each heading, in the order people change things (Margin's
words only: it's guarded like a menu). A group has `label` (`hasLabel`: the
first of a page has none, the page's title is it), `fields[]` and `hasFields`.
A field has one of `isNumber`, `isToggle`, `isChoice`, `isList`, `isShortcut`,
`isColor`, `isButton`, `isInfo`, and:

| | |
|---|---|
| `label` | its name; on a button, what the button says |
| `title` (`hasTitle`) | a button's row: what the button is about, at its left |
| `note` (`hasNote`) | the line under it: what just happened, else what the setting does; `error` when it's a problem |
| `state` | a toggle's word, "On" or "Off", to write beside its switch |
| `joined` | a button that belongs to the row above it (draw no line between the two) |
| `isReady` | an information row that says something works (a check mark) |
| `disabled`, `recording`, `fromTheme` | can't be used now; a shortcut waiting for its keys; one of the theme's own |

Draw Margin's inputs for them, inside the field's `<m-for>`; Margin sets their
value, type, options and bounds, names them for VoiceOver, and saves them by
its own rules. (`help` and `status`, the two that `note` is made of, and the
flat `settingsForm.fields[]`, its headings among the fields as `isGroup`,
are there as before.)

In Margin.app, Import Theme…, Load Unpacked… and Remove are in Themes, and
the active theme's own settings from its `theme.json` are among the options on
its page there (a number or a length needs its `min` and `max`: it's a slider).
Outside Margin's own window they are fields of this form, under "Settings of
“Name”": number, length (a number input, saved with its default's unit),
toggle, choice and color (`isColor`, a colour well:
`<input m-input="setting-color">`). Those fields have
`fromTheme` true: their label is the theme's own text (capped
at 40 characters, with no characters that reorder or hide text), so mark
them (`m-class:theme-own="{{f.fromTheme}}"`). They only ever save that
theme's settings.

**Settings as its own page.** In Margin.app, Settings is a tab of its own
(`margin://settings`: the palette's Settings, a `settings.open` button, its
row in the sidebar), drawn in your `launcher` part with `settingsTab` set;
the new-tab page's `#settings` is the same page. Draw it as macOS's System
Settings: `settingsTab.title`, its `categories[]` in a sidebar (`id`,
`label`, `help`, `selected`, and `isAppearance`, `isTabs`, `isBrowsing`,
`isKeyboard`, and where the app has something for them `isApps` and
`isBrief`, for an icon of your own, and `isBeta` for one that's still new:
say “Beta” beside its name), each a button with
`m-action="settings.category"` and `m-arg="{{c.id}}"`, and beside them
`settingsTab.current` (`label`, `help`) over your `<m-settings>`. While
`settingsTab.canSearch`, give it a search field over the categories
(`<input m-input="settings-search">`, named by `settingsTab.searchLabel`):
what's typed finds settings in every category, and meanwhile no category is
`selected`, `current` says how many were found, and `settingsForm` has them
under where they are. In Margin.app it opens with none `selected` either:
`current` is “Find a Setting”, over what's changed most often. A theme
that reads `settingsTab` gets only the chosen category's fields in
`settingsForm`; one that doesn't gets the whole form with
`launcher.settingsPage` (a heading of its own and the form, as before).
Under the search field, show Settings only while `launcher.hasSettings`
(false in Margin.app's window, where it's its own tab).

```html
<template m-part="launcher">
  <m-if test="settingsTab">
    <main class="settings-page">
      <nav>
        <h1>{{settingsTab.title}}</h1>
        <m-if test="settingsTab.canSearch"><input type="text" m-input="settings-search" m-attr:aria-label="{{settingsTab.searchLabel}}" m-attr:placeholder="{{settingsTab.searchLabel}}"></m-if>
        <m-for each="settingsTab.categories" as="c">
          <button m-class:selected="{{c.selected}}" m-action="settings.category" m-arg="{{c.id}}">{{c.label}}<m-if test="c.isBeta"> <span class="beta">Beta</span></m-if></button>
        </m-for>
      </nav>
      <section><h2>{{settingsTab.current.label}}</h2><m-settings></m-settings></section>
    </main>
    <m-else><main class="launcher">…<m-if test="launcher.hasSettings">…<m-settings></m-settings></m-if></main></m-else>
  </m-if>
</template>
```

```html
<m-for each="settingsForm.groups" as="g">
  <section>
    <m-if test="g.hasLabel"><h3>{{g.label}}</h3></m-if>
    <m-for each="g.fields" as="f">
      <m-if test="f.isInfo">
        <p>{{f.label}}</p>
        <m-else>
          <m-if test="f.isButton">
            <div class="setting">
              <span><m-if test="f.hasTitle">{{f.title}}</m-if><m-if test="f.hasNote"><small role="status" m-class:error="{{f.error}}">{{f.note}}</small></m-if></span>
              <button m-attr:disabled="{{f.disabled}}" m-action="settings.run" m-arg="{{f.id}}">{{f.label}}</button>
            </div>
            <m-else>
              <label class="setting">
                <span>{{f.label}}<m-if test="f.hasNote"><small role="status" m-class:error="{{f.error}}">{{f.note}}</small></m-if></span>
                <m-if test="f.isToggle"><input m-input="setting-toggle"></m-if>
                <m-if test="f.isNumber"><input m-input="setting-number"></m-if>
                <m-if test="f.isChoice"><select m-input="setting-choice"></select></m-if>
                <m-if test="f.isList"><textarea m-input="setting-list"></textarea></m-if>
                <m-if test="f.isShortcut"><input m-input="setting-shortcut" m-class:recording="{{f.recording}}"></m-if>
                <m-if test="f.isColor"><input m-input="setting-color"></m-if>
              </label>
            </m-else>
          </m-if>
        </m-else>
      </m-if>
    </m-for>
  </section>
</m-for>
```

Draw the `note` of every field, not only of buttons: it's where a setting
says what it does, a shortcut why its keys can't be used, and the theme
choice why Margin fell back to Arcadia.

Modes: style `[data-mode="fullscreen|windowed|inpage"]` by binding
`m-attr:data-mode="{{window.mode}}"` on your root.

## The view model

One versioned object (`ui/view-model.ts`, `VM_VERSION`), the same in every
host. Immutable: rows that didn't change are the same objects.

- `window`: `id`, `mode`, `focused` (in front, or an app Margin shows is), `buttons`, `full`, `closeLabel`, `minimizeLabel`,
  `fullLabel` ("The window's buttons" above), `sidebar` (`open`, `hidden`, `peek`),
  `sidebarOpen`, `peek`, `pinnedOpen` (Keep open), `frameWhenHidden` (there is a card round the page then: the setting, and never where the
  theme leaves no room round it, `ui/theme-options.ts` `roomRoundPage`). Every page follows Keep open, Margin's own
  too (the launcher, Settings: give them your sidebar's button and lay them out hidden as any page); only before the
  first data does the launcher keep the sidebar `open` (your start skeleton). `isPrivate`: a private window
  ("A private window" below).
- `space`: `id`, `name`, `emoji` (`''` with its icon removed: `iconless`), `color` (for your window's ground: `''` where the space's was
  picked in Edit Theme Color for a background it isn't shown with any more; have a default), `chipColor` (what the space is known by, its
  `color` in `spaces`: for a picture of the space), `abbr`, `index` (from 0),
  `number` (its place counted from 1: the example's "2-1"), `tabCount`,
  `pinned` (top-level folders and loose pins in order; `isFolder` tells them apart),
  `pinnedFlat` (pre-order flattened list of all visible folders up to 16 levels deep and pins, each with `depth`),
  `pinsExpanded` (whether the pinned group is unfolded in this window), `pinsShown` (whether its list has rows to draw: folded,
  `pinnedFlat` is the pin in front alone, so your list is open while this is true), `folders[]` (`name`, optional `emoji`, `open`, `parentFolderId`, `depth`, `count`, `pins`, `shown`, `shownFlat`, `hasShown`), `pins`,
  `splits[]` (`id`, `axis`, `active`, `panes[]` (each with `audible`, `muted`, `sound` and `asleep` as a tab's row), `ratios`,
  `count`, `title`) and `hasSplits`,
  `today` (the other tabs, newest first), `hasToday`, `canClear` (`today.clear` closes something, a split's tabs too:
  what shows your Clear), `hasPinned`,
  `rows` and `hasRows` (the tab list as it's drawn: `today` with each of `splits` one row in its newest pane's place,
  so a tab opened after a split is above it; `isSplit` tells them apart. Draw this list, not `splits` then `today`),
  `privates[]` and `hasPrivates` (the space's private windows, drawn above `rows`: `id`, `title` ("Private Window"),
  `browser`, `active`, `isPrivate` (draw your own mark for one; false: a window a browser opened by itself, with that
  browser's `icon` or `letter` and `color`), `hint` (its tooltip), `close` (what its × is called). Nothing else is known
  of one, and none of it is kept. In a private window of Margin's own its pages are `rows` as any tabs are, and only a
  browser's whole window is one of these),
  `newTab.active`, `background` (the space's background as stored, null for none: Margin draws it, "A space's
  background" below).
- `favorites`: `items[]` (web tabs & hosted apps, up to 12, sticky
  `open`/`active`/`drifted`/`rootUrl`/`audible`/`muted`/`sound`), `hasItems`, `columns` (1–4: how many tiles side by
  side, balanced over the rows), `few` (in a sidebar too narrow for that many: at most 3, four of them two by two).
- `media` (the background mini player: null unless a tab not in front of this window is playing, or paused within the last 30 s; hosted Mac apps later): `title`, `subtitle`, `artwork` (a data URL, or null), `icon`, `letter`, `color`, `playing`, `paused`, `muted`, `sound` (its speaker's name and tooltip: "Mute Tab", "Unmute Tab"), `canPrev`, `canNext`.
- `toast` (null unless showing; guarded): `id`, `text`, `action` (its one button's label, Margin's: `Undo`), `hasAction`. Draw
  that button with `m-action="toast.run"` and give it `pointer-events: auto`; without one, Margin draws its own toast
  whenever there's something to press.
- `preview` (null unless open; guarded): `url`, `host`, `title`, `isQuickTab` (and `quickTab`), `loading` (its window not in place yet), `ready` (in place: `<m-preview-page>` clear), `closing`, `morphing` (on its way out of the clicked link or back into it: no window in place, the whole page area dimmed), `bare` (it needs no bar), `query` (Quick Tab's field), `canGoBack`, `canGoForward` (true unless the page said otherwise), `spaceId`, `spaceName`, `spaceEmoji`, `labels` (`expand`, `split`, `copyUrl`, `close`, `back`, `forward`, `search`).
- `address`: `url`, `host`, `preview`: what an address button shows, the tab's in front or, while a preview's card is up, that card's
  (`preview` true); `crumbs[]`: the same as a path of parts, the site first (each `label`, `last` on the page itself; a long path's
  middle is `…`). Your `nav.back`, `nav.forward`, `nav.reload`, `nav.reloadOrStop` and `tab.copyUrl` with no argument act on the same page.
- `split` (null unless the active tab is inside a Split View): `id`, `axis`, `isHorizontal`, `isVertical`, `panes[]`, `dividers[]`, `canAddPane`, `labels`.
- Each tab or pin row: `id`, `title`, `url`, `host`, `icon` (or `letter` on
  `color`; an app item's, in Margin.app: the installed app's icon, its name's
  letter when it has none), `active`, `behind`, `away`, `audible`, `muted`, `sound`, `asleep`, `loading`, `hasCustomTitle`; pins also
  `open`, `tabId`, `folderId`, `nested`, `depth`, `drifted`, `rootUrl`.
- `sound` (a row's): what its speaker does, `"Mute Tab"` or `"Unmute Tab"`, its button's name and tooltip; `''` with no speaker to
  draw. A muted tab keeps its speaker when it falls silent. Draw a crossed one for `muted` (`<!-- icon: sound+mute -->`).
- `sameSite` (a tab row's): the tab row above it is of the same site (Transit draws a site's colour once, down the run).
- `space.crowd`: how full the space's list is, 0 to 3 (past 16, 23 and 30 rows, or 13, 19 and 27 pins), for a theme that
  draws a long list's rows thinner (Transit).
- `away` (with `active`): the row is this window's chosen tab, shown live in another window of the profile (two
  windows on one space list the same tabs, and the tab follows the window in front: docs/BROWSER-WINDOWS.md §9). Keep it
  highlighted, faded: Arcadia fades the row. Margin draws the
  tab's picture, faded, where its page was.
- `loading` (a row's, and `tab.loading` for the tab in front): the tab's
  page is loading, its page is being left (a link, ⌘R: before the next page
  arrives), or the site is running a navigation of its own. Draw it where it
  shows without a hover, the sidebar hidden too: Arcadia has a pill in the
  frame's top strip, and its loading rows keep their icons; the example runs a tiny
  sprite back and forth on the card's top edge.
- Tab rows also have `open` and `notOpen`. Margin's sidebar is the real list
  of tabs: a tab whose browser tab is gone (its window closed, the browser
  didn't bring it back after a relaunch, or Margin put it to sleep in Safari)
  stays in its space, in every window that shows the space, with `notOpen`
  true (its `id` is then Margin's own, a string). The built-in themes draw it
  as any tab; yours may mark it (`m-class:not-open="{{t.notOpen}}"`). Its row takes the same
  actions as any tab's: `tab.activate` opens it in the window it was clicked
  in, `tab.close` sends it to the archive, and its menu, drags and drops work
  as an open tab's. It's never `audible`, `asleep` or `loading`, and `active` only while it's being opened.
- `space.tabCount` counts the space's tabs, open in any window or not open.
- `spaces[]` (chips: `active` and `number` too; `label`, the name; `iconless`, its icon removed: best a dot; for its
  tooltip, in Margin.app: `keys` (its key, a cap each: `⌃`, `2`) and `hasKeys`, `profile` (its profile's
  name) and `hasProfile`), and `spaceAt`, which of them is `active`, from 0 (a knob or a hand that turns to it: `space.index`
  is the other one's only as it lands).
- `tab` (the one in front), `archive[]`
  (`ago` too), `palette` (`open`, `query`, `rows[]`: `title`, `subtitle`,
  `badge`, `spaceColor` (the badge's space's color, `''` for Archived,
  Search…), `emoji`, `isSearch` and `isOpen` (the typed text as a search or
  an address, including a suggested homepage with the badge “Website”), `completion`
  (the suffix the field shows when this row is selected), `isApp` (an installed app, in
  Margin.app: its `icon` is the app's own shape, best drawn without a
  tile), `icon`, `letter`, `color`, `selected`, `goes`; a command of Margin's (the core's: `isCommand`): `icon` its line
  drawing (black lines: tint it, `iconLight` the same in white for a dark ground
  without a filter, `glyph` its name for one of your own), `parts[]` its title (`text`; `isText` words, else a
  capsule: `isSpace` with `emoji` and `color`, or `isFolder`), `keys` and `keyCaps[]` (`label`, a cap each;
  `hasKeys`), `disabled` (it can't run now: draw it greyed; `palette.run` on it does nothing); a page of Margin's own
  history (`isHistory`, its `badge` "History"): `deletable`, draw a ✕ in the row with `palette.forget` and the row's
  `id` ("Delete Suggestion", best shown only on the hovered or selected row; in a `<button>` row an
  `<a role="button">`, never a button in a button); `hasRows`,
  `noMatches` (nothing found, not a site search waiting), `site` and `siteHint` (site search; `site` is also the
  Actions scope's pill, "Actions", while only commands are searched: Tab with nothing typed). `siteHint` says what Tab
  would do: "Search YouTube" (`verb`, `name`) while what's typed names a site, "Actions" (its `verb` empty) with nothing
  typed. Draw it as a button with `palette.scope`, which does it),
  `menu` (`label`, `items[]`: `id`, `label`, `separator`, `danger`,
  `confirming`, `mark`: a folder's or a space's own icon, `''` for one with none, null for any other item. Where Margin draws the
  items' icons (Arcadia and its looks) it's drawn as theirs, the theme's own folder for none; elsewhere it's in `label`), `settingsForm` (`groups[]` and `fields[]`, above), `editor` (`name`, `emoji`, `color`, `colors[]`
  (`id`, `color`, `label`: its name, `selected`), `hasProfiles`, `profileLabel`,
  `themes[]` (`id`, `name`, `selected`: each theme the space can have, its own
  chosen; each space has its own theme) and `theme` (the chosen one's id),
  `deleteLabel`, `deleteTitle`, `cannotDelete`, `confirmDelete` (always false: deleting asks nothing), `labels`:
  `title`, `name`, `emoji`, `addIcon` (a "+" for its icon's field while empty), `colors`, `theme`, `profile`, `save`, `cancel`), `notice` and
  `prompt` (`text`, `title`, `actions[]`: `id`, `label`, `primary`,
  `danger`), `launcher` (`pins`, `archive`, `hasPins`, `hasArchive`, `more`,
  `moreLabel`, `settingsOpen`, `settingsPage`, `hasSettings`), `settingsTab`
  (`title`, `categories[]`, `current`, `canSearch`, `searchLabel`, `query`, `searching`: Settings as its own page, above),
  `settings`, `platform`, `library` and `newSpace` (the ends, below).
- `library` (the Library, behind the box button and before the first space): `open`, `shown` (open, or a swipe
  toward it shows it: its rows only then), `section` and `sections[]` (`id`, `label`, `active`: Media, Downloads,
  Spaces, Boosts, Archived Tabs). Arcadia also lists Link Rules (first) and Easels (`extra` true).
  Each section also has a boolean for each section id. For example, inside a loop over `library.sections` as `sec`,
  `<m-if test="sec.media">` draws the media icon only for that button, so other buttons skip its SVG and animations.
  The app draws their private contents and the Media, Downloads and Boosts lists inside the open Library. The theme
  gets no history results, file names or Easel contents. `search` means the theme draws the field: one, at the same place
  in every section but Spaces, whose list Margin draws under it (`.lib-main`'s last child, after your name and field; what
  you give `.lib-list`, its room and its rows', say again in `parts/activity.css` and `parts/library-panels.css`), with
  `searchLabel` (its placeholder, "Search Archive…") and `query`, `filter` (archive date ranges), `archive` (Archived Tabs shown) with `groups[]` (`label`: "Today", "Yesterday",
  "3 days ago"…; `rows[]`: an archived tab's face, `id`, `address`: its URL written short),
  `items[]` (the same as one list, for a windowed `<m-for>`: a day's heading, `day` true, `kind` 'day', `label`, before
  its rows, `day` false, `kind` 'archived', each as in `rows[]`) and `hasGroups`, `empty` (the words for a section with
  nothing to list: `title` ('' for none), `text`, and `x` with `after`: the archive button drawn between them, "press
  the ✕ to archive it"; `search`: a search found nothing, draw a
  button for `library.searchHistory`), else null, `label` (the section's name), `note` (a line for the end of a full
  archive, or ''), `editing` (a space is being edited on its card: draw no `<m-editor>` in the sidebar then), and `wide` with `spaces[]`
  (Spaces: the space manager across the window, a card per space: `id`, `name`, `emoji`, `iconless`, `color`,
  `active`, `profile`, `hasProfile`, `ground` (a gradient of its background's colours, or ''), `pinned` (its folders
  and pins as its sidebar shows them, folders' pins after them), `today`, `hasPinned`, `hasToday`, `editing` (draw an
  `<m-editor>` on this card); only while shown) and `count` (how many cards there are, shown or not). Spaces is as wide
  as its cards need, up to the window: Arcadia's root has `m-style:--lib-cards="{{library.count}}"`, and `--lib-full` is
  the room without a card (`--lib-rest`: rail, edges, the last column's "+") and `--lib-step` (a card and its gap) for
  each, at most the window but `--lib-edge`; a look with other cards sets those three. Past that the row scrolls, the
  space on screen in sight. A card is as high as its own rows, up to the row's height, and its list scrolls then. While
  a card comes or goes the root has `m-library-wide-slide="cards"` and `--m-library-cards` (the count, moving in
  fractions: read it before `--lib-cards`), and Margin moves the cards itself. After the last card a "+"
  (`.lc-new` > `.lc-add`, `space.new`). A card marked `m-ground="space"` has its space's own background drawn on it:
  its colours and grain, its picture, or the ground of its own theme (with what that theme paints on its desktop), and
  it has `m-grounded`, the space's own light or dark (`color-scheme`) and `--m-fg` and the rest. It has to be
  `position: relative`, or the background covers the section; let it be seen (at least the card's head or a frame),
  and draw what stands on it in `--m-fg` and `--m-fg-2`.
- `newSpace` (Create a Space while it's open, else null): `name`, `emoji`, `color` (the colour the space will
  get; `space.color` is it meanwhile, so the sidebar is drawn in it), `colors[]` (as the editor's), `hasProfiles`, `profile` (its name) and
  `profileId` (Margin.app's profiles of the space's browser, for its Profile menu) and `profileLabel` ("Profile: Work"), `canCreate` (a name typed) and
  `cannotCreate`.
- `notice`: Margin's notices come from Margin's code only, never a theme or
  a message's words: a switch that didn't happen ("That tab is no longer
  open."), a page Margin isn't responding on (Reload, Not Now), Margin
  updated while Safari was open (OK), Safari's "New tabs open with" setting
  (OK, Don't show again). Draw `notice.text` and its `actions` in the
  `notice` part; one is up at a time, and goes by itself.
- `gesture` (null unless one is under way): Margin's trackpad gestures on
  the page in front, pull to refresh (`pull`) and swipe back and forward
  (`swipe`, with `back` or `forward`), `armed` once letting go would do it,
  `done` for a moment once it did, `leaving` for a moment once it was let
  go of before it would (animate it back out), `progress` how far along (0
  to 1, in steps of 0.05, as of its last change of state; `percent` the same
  out of 100, for `m-style`). Margin.app eases the live progress into the
  CSS custom property `--gesture-live` every display frame (on the root,
  inherited: nothing is drawn again), so read that first, with `progress` as
  the fallback: `m-style:--gesture="{{gesture.progress}}"` and
  `--g: var(--gesture-live, var(--gesture))`. `--gesture-left`, `-top`,
  `-right` and `-bottom` (on the root too) say how far in from the page
  card's edges the page it's for lies: under its toolbar, or a split's pane.
  Draw a badge over the page (icons only: it's outside the guarded parts but
  has no words of its own), `pointer-events: none`, and let it come in with
  the progress; keep the per-frame part to `transform`, `opacity` and the
  like, which don't lay anything out.
- Show a palette app row's `{{r.subtitle}}` when present. It carries the local address,
  including the bundle id when multiple apps share a name. An ambiguous address
  has no selected row until the person chooses one.
- `palette.rows[]` also have `section` and `sectionStart`: rows from one
  place come as a run with a heading, after Margin's own rows. Draw
  `{{r.section}}` before a row whose `sectionStart` is true, inside the
  rows' `<m-for>`; Margin's own rows have `''` and false (no rows have a
  section today: iCloud Tabs, which had, were removed 2026-11-17).

## Actions

A theme's button runs one of these; each argument is checked against the
state first (an open tab, an existing space, a row on screen), and anything
else is ignored and logged.

- Tabs and pins: `tab.activate` (tab), `tab.close` (tab), `tab.new` (none:
  the palette for a new tab; or a space), `tab.pin` (tab), `tab.unpin` (pin),
  `tab.copyUrl`, `tab.mute`, `tab.duplicate`, `tab.unload`, `archive.restoreLast` (the last closed tab back; none),
  `tab.rename`, `pin.open` (pin), `pin.reset` (drifted sticky pin), `pin.separate` (a drifted pin's page out as a tab of today's, the pin closed),
  `pin.rename`. A private window's row: `private.show`, `private.close` (its `id`), `private.new` (none).
  A ⌘-click on a `pin.reset` control separates instead, and while ⌘ is held your root has `m-command`,
  so the control can say so (Arcadia: "Back to Pinned URL", with ⌘ "Separate From Pinned Tab").
  A control's `data-help-kind` (a short lowercase word) is put on its tooltip as `m-kind`, for your CSS to draw it.
- Favorites: `favorite.open`, `favorite.add`, `favorite.remove`, `favorite.rename`, `favorite.reset`.
- `undo` takes the person's last change of the library back (a Clear, an unpin, a folder deleted, a row moved…), as ⌘Z does while
  Margin has the keys. `toast.run` presses the toast's button.
- `pins.toggle` folds the pinned group for this space in this window. Use `space.pinsExpanded` to show which way
  its arrow points, `space.pinsShown` whether its list is open: folded, the pin in front stays in sight.
- `folder.icon` takes a folder ID and opens the icon picker. No Icon there restores the theme's default folder icon.
- `folder.copyLinks` and `folder.easel` take a folder ID. They use the saved web addresses of its pins and descendants.
- `tab.markdown`, `tab.preview` and `tab.easel` take a tab ID.
- `boost.open` opens the site editor. The choice of site and its rules belong to Margin.
- `site.controls` takes the tab ID of a split's pane and opens its site controls (Margin's own menu runs it).
- `library.filter` takes `toggle`, `all`, `today`, `week` or `month`. The archive exposes `library.ranges`,
  `library.filtered` and `library.filtering` for drawing the choices.
- `preview.split` opens the preview address alongside its opener. Quick Tab exposes `preview.suggestions` while
  typing. Pass a row's string ID to `quickTab.pick`. Enter alone takes the field until an arrow key selects a row.
- `easel.new` and `easel.open` open the editor and the list of boards. Both panels belong to Margin.
- Folders: `folder.toggle`, `folder.new`, `folder.newIn` (parent folder), `folder.newWithTab` (tab),
  `folder.newWithPin` (pin), `folder.rename`, `folder.delete` (its pins stay).
- Media Mini Player: `media.toggle`, `media.prev`, `media.next`, `media.mute`, `media.focus`, `media.dismiss`.
  A control inside `data-media-id="{{track.id}}"` targets that item in `mediaDeck`. Dismiss hides this track locally and leaves playback running.
- The preview card and Quick Tab: `preview.close`, `preview.expand`, `preview.openIn` (space), `menu.open` with `preview` for the chooser, `preview.back`, `preview.forward`, `preview.reload`, `preview.copyUrl`, `preview.setSpace` (space), `quickTab.open`. A right-click on `preview.expand` opens the chooser too.
- Picture in picture for the page in front (Margin.app, docs/PICTURE-IN-PICTURE.md): `pip.open`. The floating video itself is Margin's own element, `<m-pip>`, over everything in the window (never in a theme's tree); a theme may restyle it with rules on `m-pip` and its pieces (`[m-pip-controls]`, `[m-pip-top]`, `[m-pip-middle]`, `[m-pip-bottom]`, `[m-pip-poster]`, `[m-pip-tab]`; `m-pip[m-paused]`, `[m-tucked]`, `[m-dragging]`, `[m-size="small"]`, `[m-unavailable]`).
- Link Rules: `linkRules.addHost` (a tab: always open its site in this space), `linkRules.remove` (rule), `linkRules.toggle` (rule).
- Split View: `split.focus` (a pane's tab: the split shown with it focused), `split.add` (also `split.addPane`: a tab into the
  split of the item in front, or split with it), `split.open` (a split's id: shown), `split.remove` (a pane out, the rest
  shown), `split.breakOut` (a pane out, shown alone), `split.separate` (a pane's tab: every pane a tab of its own again,
  that one shown), `split.closePane` (its tab closed: the split goes on), `split.swap` and `split.toggleAxis` (a split's id).
  An ⌥-click on a `split.focus` control separates them all instead, and while ⌥ is held your root has `m-option` (Arcadia:
  a part's × becomes `split.remove`). `split.resize`, `split.drop`, `split.dropPin`, `split.dropFavorite`, `split.swapPanes` and `split.arrange` are Margin's own (its dividers, a row dropped on the page, its split keys and its menus' layouts: docs/FLEX-SPLIT.md), never a button's. `split.new` (a new Split View as Margin.app's ⌃⇧= makes one: only where the host can).
- Spaces: `space.switch`, `space.new`, `space.edit`, `space.rename`, `space.editBackground` (Edit Theme Color,
  Margin's own panel for the space's background, opened beside the button; the space's menu has it too), `space.icon`
  and `folder.icon` (Margin's icon picker, beside the button: emoji, symbols, a search, No Icon), `space.askDelete`
  (deleted at once, its tabs and pins to another space, the toast with Undo), `today.clear`.
- The palette: `palette.open` (on your address, with the class `address` or `m-toolbar-address`, it opens at the page's
  address to edit it, and Return goes there in the same tab), `palette.close`, `palette.run` (a row), `palette.scope`
  (what Tab does: `palette.siteHint`), `palette.forget` (a `deletable` row: its page gone from Margin's history; any
  other row: nothing).
- Ask's panel over the page: `ask.toggle`; the controls of the theme shown and the list of its changes, in it: `theme.edit`,
  `theme.changes`. Each only where the app has it; elsewhere they do nothing.
- Margin's own lists: `activity.history` (the pages visited), `activity.media`, `activity.downloads`.
- Menus: `menu.open` (`add`: New Folder, New Space, New Easel, View Easels, Site Boosts…, New Quick Tab, New Private Window
  where the app has it, Settings…; `space`: the space in front's menu, as its name's right-click
  opens it; `tab`: the open tab's, pin's or favorite's, as its row's), `menu.run` (an item), `menu.close`. Set
  `--m-add-menu: arc` on your root for "+" with a glyph a row instead: New
  Space, New Folder, New Easel, New Boost, New Split (where the host can make one), New Tab, New Private Window,
  Settings…; each row's `keys` (`⌘T`) and `icon` (a glyph's name), and the menu's
  `arc`. An item that can't run now has `inert`, its `hint` saying why.
- Edit Theme Color drawn by your theme: `picker.run` (one of `picker`'s items, by its `id`: below).
- The space editor: `editor.save`, `editor.cancel`, `editor.delete` (at
  once, the toast with Undo), `editor.color` (a swatch), and `themes.open` with `editor.id`
  while `editor.hasThemes`: a button saying `editor.themeLabel` that saves
  what's typed and opens the theme store for the space. While
  `editor.hasProfiles` (Margin.app, a browser with several), a button saying
  `editor.profileLabel` with `menu.open` and `profile`. (A theme can still
  list `editor.themes` itself, each `editor.theme` with its id. A space's
  menu and the command bar open the store too, so a theme without the button
  still lets a space have its own.)
- Notices and prompts: `notice.run`, `prompt.run` (one of their buttons),
  `notice.close`, `prompt.close` (a notice that asks something once, closed this
  way, is answered "Not Now"). Draw a close on a notice, named
  `{{notice.closeLabel}}`: Escape closes it too.
- The Library: `library.open` (slid in where your swipe has the ends, else at once), `library.close`,
  `library.section` (one of `library.sections[].id`). The search is `<input m-input="library-search">`, over every section (Escape clears it,
  then closes the Library; Enter opens the first row, ↓ goes to the first in sight; in Link Rules it finds a rule and adds one); a row restores its tab with `archive.restore` and deletes it with `archive.remove`.
  Opened by a press it focuses that field, else your `.lib-main` (give it `tabindex="-1"`). On a space's card:
  `space.menu` (that space's menu, at your button), `today.clear` with the space's id, and `m-drag="space"` on what a
  card is moved by: Margin moves the cards (`m-drag-space` on your root, `m-dragging` on the card) and asks for the order.
- Downloads: put an empty `<div class="downloads-slot">` in your `.margin-sidebar` (a look that owns `sidebar`: right over `bottom`) and Margin draws its cards there, in your
  `--fg`, `--muted`, `--field`, `--hover` and `--accent`; without one, a toast. `downloading` is null, or `part` (0 to 1) and
  `unsure` (not known yet), for a mark on your Library button. You never get a file's name.
- Create a Space: `newSpace.open`, `newSpace.cancel`, `newSpace.create` (the space made with what's typed: its
  name, icon, colour and profile, and shown), `newSpace.color` (one of `newSpace.colors`, by its `id`), `newSpace.theme`
  (made, then Edit Theme Color for it), `menu.open` with `profile` (its profiles' menu); its fields are
  `<input m-input="new-space-name">` and `<input m-input="new-space-emoji">` (Enter creates, Escape cancels). Nothing is
  made until `newSpace.create` or `newSpace.theme`, and then only with a name. A theme that reads `newSpace` has it
  opened by every New Space; in one that doesn't, the space is made at once and its editor opens.
- An icon's field (`space-emoji`, `new-space-emoji`) opens Margin's icon picker when it's pressed, and holds one whole
  character, whatever is typed: give it no `maxlength` (it cuts an emoji of many parts in two), and draw it as a button.
- The rest: `sidebar.toggle`, `nav.back`, `nav.forward`, `nav.reload`, `nav.stop`, `nav.reloadOrStop` (one button for
  both: Stop while `tab.loading`, else Reload; `window.reloadLabel` names it),
  `archive.open`, `archive.restore` (an archived entry), `settings.open`
  (opens or closes the launcher's Settings; on a web page, Margin's start
  page with them open; in Margin.app, its Settings tab), `settings.run` (a
  button of Settings), `settings.category` (one of the Settings page's
  categories, `settingsTab.categories[].id`),
  `launcher.more`, `window.close`, `window.minimize`, `window.fullscreen` ("The window's buttons"), `window.new` (a Margin window of its own, as
  ⌘N: the command bar's New Window).
- Only Margin's behaviors and menus run `tab.move`, `tab.pinAt`,
  `tab.moveToSpace`, `tab.setTitle`, `pin.move`, `pin.setTitle`, `favorite.move`, `folder.move`, `folder.setName`,
  `folder.setIcon`, `space.setName`, `space.update`, `space.setTheme`, `space.setBackground`, `space.delete`, `space.setProfile`,
  `editor.profile` and `newSpace.profile` (the Profile menus' items).

## Behaviors

Opt in with attributes; they stay on the element, so CSS can select them.

| Attribute | Values | What Margin does |
|---|---|---|
| `m-input` | `palette`, `space-name`, `space-emoji`, `new-space-name`, `new-space-emoji`, `library-search`, `settings-search`, `folder-search`, `quick-space`, `launcher`, `preview` (Quick Tab's field, in the `preview` part), `setting-number`, `setting-toggle`, `setting-choice` (a `<select>`), `setting-list` (a `<textarea>`), `setting-shortcut`, `setting-color` (a colour well) | Margin's own fields (the only inputs allowed): typing, keys, focus |
| `m-peek` | `left`, `right`, `top`, `bottom` | the hover zone that brings a hidden sidebar out (`--m-reveal-zone` is its size). It goes again once the pointer is off the sidebar: the part marked `m-swipe="spaces"` and what you draw round it, short of what holds `<m-page>` too |
| `m-resize` | `sidebar` | drags the `sidebarWidth` setting; double-click resets it |
| `m-resize-box` | `width`, `inset` | optional shortcut for a docked sidebar and page aligned exactly at `sidebarWidth` |
| `m-drag` | `tab`, `split`, `pin`, `folder`, `favorite`, `space` | the row can be dragged (`split`: a split's row, by any of its `split.focus` parts; it goes among the tabs and to another space, as one) |
| `m-drop` | `tabs`, `pins`, `favorites`, `folder`, `space` | where a drag can land |
| `m-rename` | `space`, `folder`, `tab` (a split's part too), `pin`, `favorite` | double-click edits the name in place: the element itself, where it stands, in its own letters, with nothing round it (`m-renaming` below) |
| `m-scroll` | `tabs`, `palette`, `archive` | the list's scroll is remembered per window; what your theme has lying over the tab list's ends (a player, a title) is its `scroll-padding`: a tab opened by a key is scrolled clear of it |
| `m-scroller` | `tabs` | your own scroller for the tab list: Margin sets `--m-scroller-top` and `--m-scroller-size` (px, in the list's box) for its knob and marks it `m-scrolling` while the list scrolls (0.9 s after the last scroll, or until the pointer comes onto `m-resize`) |
| `m-swipe` | `spaces` | a sideways swipe moves between spaces |
| `m-fit` | `items` | Margin sets `m-crowded` on the bar while its items, laid out by your rules without it, would overflow its width, or its height where they're in a column (read again whenever the bar's size or its items change, before anything is painted): draw the crowded bar another way (Arcadia: the space in front's icon, the others as dots) |
| `m-clock` | `time`, `date`, `weekday`, `weekday-short`, `day` | on an empty `<time>`: Margin writes the time there as the system writes it, once a minute as it changes (nothing runs while the window isn't shown) |
| `m-ground` | `float`, `space` | `space`: a card or a quick window's bar that has its space's own background drawn on it. `float`: your sidebar's panel: while Margin's sidebar is hidden or out over the page (where the background is cut out for the page card), Margin draws the space's background inside it too, lined up with the window's, under its content and clipped to its corners (see "A space's background") |
| `m-empty` | `never` | a double-click here never opens the palette (see below) |

Right-clicking a row with `m-drag` (or an action's row, or the space's
name) opens its menu. A mouse press on a tab, an open pin or a chip
switches at once.

In a desktop window, use `tab.activate` and `pin.open` on the corresponding
rows in the Space. Margin handles ⌘-click (Ctrl-click on Windows), Shift-click
for a range, and both together for an extra range. The first element of each
selected row gets `m-selected` and `aria-selected="true"`. Style that state
separately from the active tab so the page in front stays identifiable. With
`m-drag`, dragging a selection uses one copy of the row with an `[m-drag-count]`
badge. Keep the usual drop zones and menu actions. The menu and command bar
automatically offer operations that apply to the whole selection.

For a layout like Arcadia's, mark the sidebar with `m-resize-box="width"` and the page, its edge, loader and
launcher with `m-resize-box="inset"`. During a hosted drag Margin writes the width in pixels to those elements
directly, using `left` or `right` for the inset. This avoids updating the styles of every tab. Keep your usual
`--m-sidebar-width` CSS for the initial width, other modes and release. Leave these markers out if a gutter, a mask
or another element needs that variable during the drag. A template binding `settings` always gets a full update.

A double-click on an empty part of your sidebar opens the command palette,
as the palette's key does. You have nothing to
opt into. The empty part is your sidebar's own background: your `m-swipe`
column and the room in your lists (`m-scroll`, `m-drop`) below their rows.
Nothing you draw that does something is ever empty: Margin's slots
(`<m-page>`, `<m-palette>`, `<m-menu>`, `<m-window-controls>`,
`<m-drag-region>`…), anything with an action or one of the behaviours
above (`m-drag`, `m-resize`, `m-rename`, `m-input`, `m-peek`), links,
buttons, fields, anything focusable (`tabindex`), draggable or with an
interactive `role`, every row of an `<m-for>` (all of what it draws), a
bar (an element two or more of whose children are controls or rows side by
side, as your space switcher, a header of buttons or a favourites grid
are: the gaps between its controls are the bar's), and a widget's
background (anything else that holds a control: a mini player, the space's
title beside its name). Both clicks must be on empty points, with nothing
of Margin's open (the palette, a menu, the space editor, a rename, a
prompt, the preview card). Mark a decoration you want left alone
`m-empty="never"` (a heading drawn as a button would be); it's the
attribute's only value: nothing can be made empty.

Classes and variables Margin sets for you to style:

- `m-pressed` (a row while pressed);
- `m-renaming` (a name being edited: your own element, now with a caret in it and its name selected). Margin draws no
  line or field round it, and yours should stay as it is too: the same place, letters and box, so nothing on the row
  moves. Only the marking is yours to choose, `::selection` (by default the text's own colour at a quarter): on a row
  of a solid colour, one that shows on it;
- `m-menu-row` (the row whose right-click menu is open, or the button that opened a menu, the Library, its filter or Ask, and what
  the button stands in; each has your `:hover` look until it closes, wherever the pointer is, and the button says `aria-expanded`);
- `m-dragging` (the row, and the root), `m-drag-tab|split|pin|folder|space` (the
  root), `m-drag-ghost` (the copy under the pointer), `m-drop-before`,
  `m-drop-after` (with `m-drop-beside` on a favorite's tile that has others at its sides: the line stands), `m-drop-into`,
  `m-drop-end` (where it lands), `m-landing`
  (the original stays in the hit test at zero opacity as its copy
  glides in, so keep the row and its pointer events enabled);
- `m-resizing` (the handle, and the root);
- `--m-own-top: 1` (yours to set, on your root): something of your own runs along the window's top while the sidebar is there, a
  title bar or a panel say. Margin.app, whose window starts under the display's camera, then paints none of your ground over its first points.
  `--m-own-top-hidden: 1` says the same of the window with the sidebar hidden (the page's title in its frame, say);
- `m-list-more` (the root: tab rows go on under the bottom bar. Arcadia draws the bar's edge then);
- `m-crowded` (an `m-fit` bar while its items don't fit at their roomy size);
- `m-row-ghost` (with `--m-rows-feel: arc`: a closed row's copy fading where it was, inert, none of its ids; a
  test that counts your rows skips it);
- `m-swiping`, `m-settling` and `--m-swipe-offset` (the `m-swipe` element). By default
  the offset jumps to its end under `m-settling`, for your own transition. Set `--m-swipe-feel: arc` or `dia` on the
  `m-swipe` element for a page that follows the fingers instead (the sidebar at half the fingers' distance, their choice
  of space at the lift, their rubber band). The 0.25 s spring supports trackpad feedback in the Mac app.
  Settings → Appearance → Trackpad ticks turns its cues on and off: one tick at
  halfway or earlier on a quick flick, and a light one at the edge. Under `m-settling` Margin gives the settle's time and
  curve as `--m-swipe-settle` (e.g. `250ms cubic-bezier(…)`: the one nearest to the spring, which the system plays by
  itself; a `linear()` of several points stands still while the page is busy; unset: at once) and where it starts as `--m-swipe-from` (px). Play it on the
  moving part as a CSS animation that holds its end, never a transition (WebKit puts a
  transition that just ends back near its start for its last frame):
  `@keyframes my-settle { from { transform: translateX(var(--m-swipe-from, 0px)); } }` and
  `animation: my-settle var(--m-swipe-settle, 0s) forwards` (Arcadia does this).
  A click's or a key's switch goes at its own pace, more than half of the way in its first frame; `--m-swipe-click: soft`
  there has it start from rest, for a theme whose whole window changes with the space's color (Liquid Glass does this);
- what changes with every frame is one inherited variable on one element (`--m-swipe-offset` and `--m-pull` on the `m-swipe`
  element, `--m-library-progress` on the root), so by itself it has everything in that element styled anew each time, a long list too.
  Say it again as a constant on what's inside the parts you move (`.my-list { --m-swipe-offset: 0px; }` in the part that
  slides) and nothing further in is touched. Arcadia's sheet does, under "What a slide changes with each frame". And no 3D
  transform on anything in the rows: in WebKit it's a layer of its own, and in the copy beside the list every row after it is one too;
- `--m-swipe-bleed: <left> <right>` (px; one value for both) on the `m-swipe` element: how far past its edges a space's
  slide shows (by default it's cut at them). For a sidebar drawn straight on the window's ground, its slot wider than
  the swiping part: out to the window's edge and the page card, so the rows aren't cut short of them, an empty strip
  each side (Arcadia's own list does). Leave it unset where the part is its own panel. The space
  beside it is drawn one whole slot on (the part and its bleed), each space its own page, and never closer than 16 px
  to this one's moving parts;
- `data-swipe-box` on an element inside the `m-swipe` one, around everything a swipe moves: the slide is cut at its edges, and
  the space beside it is a slot of its width away. For a part that stays beside the list while spaces slide (a rail);
- `data-swipe-cut` around one of those moving parts: that part alone is cut at its edges (a name running across a display, one
  beside buttons that stay), the rest as before;
- `data-swipe-swap` on what the window says of its space where nothing slides (a name in a title bar, a count, the crumb in the
  address): from half way on the coming space's own is there in its place (`m-swapped`), the one fading into the other (Margin's own
  motion, the same in every theme), back again if the swipe turns round. On the words alone, not on what's pressed, and with all they're
  drawn by: a class for a space with no icon goes on the sign itself, not on what's round it, which changes only as it lands.
  Give a swap a name (`data-swipe-swap="crumb"`) if the first classes of the part and its parent don't tell it apart from the others;
- `m-space-coming`, from half way on, on every part of the `m-swipe` element that doesn't slide: name it beside `.m-swipe-ghost`
  wherever you give the copy its colours (`:is(.m-swipe-ghost, .m-space-coming)`), and your bar and favorites turn to the space
  with the slide, softly, not all at once as it lands. Never in a rule about the copy's place or size. What's on your root or the
  sidebar itself (an edge, a wash) goes by `m-space-blend-past` or `--space-shown`;
- the space shown is `active` in `spaces` (and `spaceAt` its place there) from half way on too, from the press on with a click or a key,
  and the copy has its front row marked: give neither a rule that waits for the landing;
- The ends: set `--m-swipe-ends: arc` on your `m-swipe` element (with either feel) and Margin's swipe reaches
  past the first space to `library` and past the last to Create a Space (docs/SIDEBAR.md "The ends of the
  spaces"). Toward the Library nothing moves with the fingers: your root has `m-library-swipe` and
  `--m-library-progress` (0 to 1, how far it's come, every frame as it settles too; the box button's `library.open`
  and the back arrow's `library.close` slide it the same way), and you draw it (Arcadia: the Library sliding in, the
  space shrinking and fading, the page card beside it). Give the Library itself `m-swipe="spaces"` too: a swipe toward
  the next space over it takes it back. From a hidden sidebar (or one brought out over the page) and back to one,
  the root has `m-library-over` meanwhile (`hidden`; `peek`, opening out of a sidebar brought out over the page; `back`,
  closing onto one: it stands in its place from the first frame, the Library over it, and `--m-library-x` and `--m-library-y`
  are how far the page has to go), `--m-library-home` (px from the page's place beside the
  sidebar to where it is without one), `--m-library-y` (px down from there to clear any bars the Library brings),
  `--m-library-more` and `--m-library-tall` (px wider and taller there). Move the page from there, at that size all the way
  (Arcadia's `--card-shift`; a look has it by itself, its bars over the page come and go by `--bars`, and what it draws of the
  sidebar outside the sidebar's own box goes by `--side-seen`, 0 then). Past the last space the rubber band as before, and the `m-swipe` element has
  `m-pull`, `--m-pull` (px drawn) and `--m-pull-progress` (0 to 1 of 24 px), `m-pull-armed` past 24 px; let go armed,
  Create a Space opens at once; `m-pull-leaving` for 160 ms after (let your "+" go). While Create a Space is open, mark
  its part `data-swipe-pane`: a swipe toward the previous space moves it, the space beside it, and takes it away;
  with the sidebar on the right (`window.side`), the ends swap so the Library comes in from its side with the fingers:
  the Library past the last space, the pull and Create a Space past the first (draw the pull at the sidebar's left
  edge, `--m-pull` growing as the fingers move right);
- `--m-space-blend` and `--m-space-blend-color` (the root, while another space slides in: a swipe, or a click's or key's
  slide): how far it has come as drawn (0 to 1, on the slide's own curve, in fortieths) and its
  colour, for a ground that changes with the slide; `--m-space-blend-color` is unset for a space with no
  colour of its own (use your default then). Mix your ground toward the one coming in, e.g.
  `color-mix(in oklab, var(--space-color), var(--m-space-blend-color, <your default>) calc(var(--m-space-blend, 0) * 100%))`.
  With them, `m-space-blend-appearance` (`light` or `dark`): the one coming in's light or dark (its own, or the
  system's), which can be other than the window's while it slides: draw its ground, and its copy (`.m-swipe-ghost`),
  in that (Arcadia's `--frame-to` and its copy's rules), and `m-space-blend-past` once it's past halfway (the moment
  for what doesn't slide to take its light or dark). And while its background is drawn (a space with one, below),
  `m-space-blend-background` and its palette as `--m-space-blend-bg`, `--m-space-blend-fg`, `--m-space-blend-fg-2`,
  `--m-space-blend-accent`, `--m-space-blend-hover`, `--m-space-blend-selected` (the `--m-bg` and the rest it will
  have). In Margin.app's own window, where each space has its own theme, a space of another theme slides in just the same,
  drawn by yours, and its own theme comes in over the window as it lands (`ui/next-space.ts`). (Margin for Windows, which has no
  such drawing of it ready, draws a built-in theme's own ground, `ui/theme-grounds.ts`, under yours meanwhile: the root has
  `m-space-blend-background` with a palette for it, kept until that theme is drawn.) Otherwise all are gone as the space lands (its own colour, light or dark and background are then yours). Only a theme
  whose style sheet names `--m-space-blend` is given them; only `--m-space-blend` changes frame by frame. The built-in themes
  mostly don't mix theirs: Margin draws both grounds, one over the other (`m-space-blend-drawn` on the root, their `--ground`
  clear), so that what's styled in a slide doesn't grow with the tabs. The copy of
  the space coming in carries the custom properties its own root is drawn with (its `--space-color`, when it has
  one). It lies in your document, under your root: what you mix from the space's colour at the root is resolved
  there, with this space's, and inherited so; declare it again on `.m-swipe-ghost` (under `m-space-blend-appearance`)
  for it to take the one coming in's, with its light or dark set (a set kept in `@media (prefers-color-scheme: dark)`
  needs a copy outside it: the copy's dark isn't the page's), its `color-scheme` (for your `light-dark()`s) and its
  `color` (inherited as your root resolved it). Every built-in theme does (Arcadia's copy rules); nothing of
  it applies at rest;
  When a space of your theme is switched to from one of another, your whole window fades in over that one: your template and
  style sheet drawn once more in a still copy, ahead of time, and then for real under it. The copy must look as your theme does
  at rest: don't let what's seen at rest wait for an animation or for the pointer. Draw the card's shadow on an element of its
  own exactly on `<m-page>` (Arcadia's `.card-edge`): it's faded out and in while the card goes from one theme's place to the other's;
- `--m-menu-x`, `--m-menu-y` (`<m-menu>`), `--m-reveal-zone` (`m-peek`), `--m-page-left`, `--m-page-top`,
  `--m-page-right`, `--m-page-bottom`, `--m-page-radius` (on the root while the preview card is up: the page's place),
  `--m-<setting>` (your settings);
- `m-background` and `m-appearance`, and `--m-bg`, `--m-fg`, `--m-fg-2`, `--m-accent`, `--m-hover`, `--m-selected`:
  a space's background, below.

## The sidebar on the left or the right

People choose which side of the window the sidebar is on (Settings › Appearance › Sidebar, for every theme;
the left by default), and can give your theme its own side over that one (its Sidebar position, which Margin adds to
your theme's options in Themes when you draw both sides). Write your template for one side, the one `layout.reveal` names (left, unless it's `right`), and list the
sides you draw in `layout.sides`. With one side only, the choice is greyed out while your theme is on screen, with a
note that it draws that side only; your theme is never asked for a side it doesn't draw.

Margin puts `m-sidebar-side="left"` or `m-sidebar-side="right"` on the theme root. It reflects the side actually
drawn, including the theme's override. You can also bind `window.side` anywhere in the template. The built-ins use
`m-attr:data-side="{{window.side}}"` on the root, which works with earlier versions too.

Two inherited CSS variables let you aim individual effects in either direction. Multiply a horizontal distance by
the variable in `calc()`. Positive values point right. Vertical offsets stay the same.

| Variable | Sidebar on left | Sidebar on right |
| --- | ---: | ---: |
| `--m-toward-page` | 1 | −1 |
| `--m-toward-sidebar` | −1 | 1 |

For example, this moves the sidebar and its reveal zone, and casts the page's shadow away from the sidebar.
The fallback of `1` keeps the original shadow in versions without the variables.

```css
.my-theme[data-side="right"] .sidebar { left: auto; right: 0; }
.my-theme[data-side="right"] .peek-zone { left: auto; right: 0; }
.my-theme m-page { box-shadow: calc(4px * var(--m-toward-page, 1)) 4px 0 #222; }
```

- Choose which details change sides. In the built-ins, Back, Forward and Reload stay together in that order by the
  page, and the toggle sits at the outer edge. Rows keep their reading order. Move the frame and its cut-outs with
  the page card, including room for any shadow. Check the direction a hidden sidebar slides and the resize handle's edge.
- Margin turns your edges round itself: `m-peek="left"` is written for your side and is the right edge on the other
  (where the pointer brings a hidden sidebar out), and a drag of `m-resize="sidebar"` grows the sidebar toward the page.
  Move the element that marks the zone yourself.
- Everything else follows `<m-page>`'s box: where Margin.app puts the page, and its holes, slides and switches.
- An icon that points at the sidebar (a sidebar toggle with its divider on one side) can be turned round with
  `transform: scaleX(-1)` under the other side.

## A space's background

A space can have a background (Edit Theme Color: colours, intensity, a texture, light or dark). Margin draws it, not
the theme: one layer under everything the theme draws, over the whole window except the page card, which it is cut
out of exactly as `<m-page>` is drawn (its border box, its rounded corners). Your theme decides where it shows, by
letting it through.

When another space with one slides in (a swipe, or a click's or key's slide), Margin draws its background over this
one as far as it has come, and it's the one shown as it lands: nothing for your theme to do. Between a space with one
and a space without, for a theme that mixes the space coming in (`--m-space-blend`, above): from a space without, its
background is drawn whole under your ground (the root has `m-space-blend-background`), and your ground gives way to it
as far as it has come; toward a space without, your ground (the one coming in's) comes in over the background as far
as it has come. Every built-in theme does both (Arcadia's `--ground`, the others' `--ground-now`). For a theme that
doesn't, it changes as the space lands.

While the space shown has one, Margin sets:

- `m-background` on your root, and `m-appearance` (`light` or `dark`): the appearance the background is drawn in, its
  own or the system's;
- on the container (`:host`, or `:root` in a document), plain colours worked out for it:
  - `--m-bg`, the background as one colour (its average), for anything solid that stands for the ground (a card over
    the page, a divider, a patch behind a label);
  - `--m-fg`, text on it: at least 4.5:1 against every part of it, 7:1 where it can (7:1 always with Increase
    contrast);
  - `--m-fg-2`, secondary text (4.5:1; 7:1 with Increase contrast);
  - `--m-accent`, the key colour as an accent (3:1, for non-text);
  - `--m-hover` and `--m-selected`, translucent fills for a row under the pointer and the row shown.

None of these are set while the space has no background, so `var(--m-fg, <yours>)` falls back to your own. A space
can also have its own light or dark with no colour or picture (Light or Dark picked before a colour): nothing is drawn
and none of these are set; in Margin.app's window your theme gets it as `prefers-color-scheme`, as with a background. (Don't
name a setting `bg`, `fg`, `accent`, `hover` or `selected`: its variable would have the same name.)

To take part, under `[m-background]`:

1. Stop painting your ground where the background should show: a spread `box-shadow` around the page card
   (`0 0 0 100vmax …`), the sidebar's own background, a layer of dots or lights. Keep what's drawn on the card itself
   (a border, an offset shadow).
2. Give what lies on the background Margin's text colours, or fills that suit it (translucent white over it, as the
   built-in themes do). Set them on the surfaces that lie on it, not on your root: menus and panels are drawn in the
   page's appearance, `prefers-color-scheme`. In Margin.app's window that is the background's (the window's web view
   takes the space's light or dark); in the extension's overlay over a browser's page, and on Windows for now, it is
   the system's, which can differ.
3. Anything solid that stands in for the ground (a split's divider, a patch behind a label) takes `--m-bg`.
4. Your sidebar out over the page floats where the background is cut out for the page card. Mark its panel
   `m-ground="float"` and leave it clear under `[m-background]` (as docked): while Margin's sidebar is hidden or out,
   Margin draws the same background in the panel (its colours, picture and texture, lined up with the window's), as
   its first layer under the content (the panel is isolated for it), clipped to the panel's corners and hidden with
   it. It moves with the panel as it slides. Draw a rim over it with `outline` (an inset `box-shadow` lies under it).
   Without the mark, give the floating panel `--m-bg` (a card of the background's one colour).

In Margin.app a space's background can be a picture (its colours a tint over it). Nothing changes for your theme:
Margin draws it in the same layer, and the variables are worked out against the picture as it's drawn (where text
wouldn't read, Margin washes it with the background's light or dark until it does). Your CSS can't name it, and
doesn't need to. In a browser's extension the space's colours are drawn without the picture.

A theme that does nothing keeps its own look: its ground covers the background, all but the smoothing of the page
card's rounded corners, where a pixel's worth of the edge shows a little of it. Every built-in and the example
take part; the `[m-background]` rules of Arcadia (its sidebar marked `m-ground="float"`) and of the example are a short
example each. Where a theme's colours are all `light-dark()` (the looks), it sets `color-scheme` from `m-appearance` and
its whole look follows.

### Edit Theme Color drawn by your theme (the `background-picker` part)

Edit Theme Color (the space's menu, or your `space.editBackground` button) is Margin's own glass panel unless your
theme draws it: give it a `background-picker` part and put `<m-picker>` where it goes (beside `<m-menu>`). Without
either, Margin's panel. The part is guarded, as a menu is: only Margin's words show in it (bound from `picker`), and
text you write there is removed. Margin places `<m-picker>` where it was asked from, kept inside the window (as it
places `<m-menu>`: `--m-picker-x`, `--m-picker-y`), gives it the keys (Escape puts back what the space had, ⌘Z a step back, Tab stays inside), and
closes it at a press outside, another space shown, or the space gone. Each change is saved as Margin's panel saves it.
Your picker is your look: Margin asks for no glass for it.

Lay out any of these, in any order (leave out what you don't want):

- Margin's controls, which Margin fills and works (the pointer, the keys, a drag drawn as it goes and saved once):
  - `<m-picker-field m-variant="dots|wheel|cells">`: the colours' field. Its knobs are `[m-knob]` (the key
    `[m-knob="key"]`, its colour `--m-knob-color`, an `<i>` inside); `[m-picker-empty]` says what to do while there's no
    colour. `dots` draws nothing else (draw your own ground, e.g. a dot grid); `wheel` shows the hidden wheel
    (`--m-field-wheel`, Margin's own colours); `cells` fills it with a 16 × 10 grid of `[m-cell]`s in those colours and
    puts the knobs on the cells' centres. Give it a size.
  - `<m-picker-slider m-value="intensity|amount" m-variant="wave|bar">`: a slider for the intensity or the texture's
    amount: `wave` a wave (`[m-wave]`, its `[m-lit]` and `[m-dim]` paths), `bar` a track (`[m-track]`, `[m-fill]`);
    then `[m-thumb]`; the value as `--m-value` (0–1).
  - `<m-picker-dial>`: the dial (turn its ring, drag its centre or scroll for the amount; click it for the next
    texture): `[m-dot]`s round it (lit: `[m-on]`), the face `[m-face]` (the texture: `--m-face`), `[m-shade]`,
    `[m-pointer]`, the words `[m-dial-label]`.

  An unknown `m-variant` or `m-value` is removed (and reported) and Margin draws the first one listed. Margin's base
  rules give each a plain working look; yours win.
- Your own buttons for the rest, each `m-action="picker.run" m-arg="{{…id}}"`, from `picker`:
  - `title`; `appearances` (each `id`, `label`, `short`, `selected`: automatic, light, dark);
  - `empty`, `emptyLabel`; `colors.count`, `colors.countLabel`, `colors.add` and `colors.remove` (`id`, `label`,
    `disabled`), `colors.hasRule`, `colors.rule` (`id`, `label`, `text`: Analogous or Complementary);
  - `presets` (each `id`, `color`, `label`, `selected`: nine a page), `prev` and `next` (another page);
  - `intensity` (`label`, `value`, `text`, and `steps`: ten, each `id`, `label`, `on` up to the value, `selected`);
  - `texture` (`label`, `name`, `amount`, `amountText`, `text`, `showing`, and `prev`, `next`: the texture before or
    after), `textures` (each `id`, `label`, `selected` while it shows), `amounts` (off, 25 %, 50 %, 75 %, 100 %: each
    `id`, `label`, `selected`);
  - `picture` (Margin.app only, null elsewhere, so put it in `<m-if test="picker.picture">`): `label`, `has`, `fit`,
    `choose` (Add Picture… or Change Picture…: Margin.app's file picker), `remove` (with `has`), `fits` (Fill, Fit, Tile:
    each `id`, `label`, `selected`; with `has`), `note` and `hasNote` (adding one, or why one was refused: show it, it's
    the only word of what went wrong), `dropping` (a file is being dragged over your picker: Margin takes it when it's
    dropped there; e.g. `m-class:dropping="{{picker.picture.dropping}}"`);
  - `own` (`id`, `label`, `hint`, `disabled`: back to your theme's own ground and appearance. Disabled only while
    the space has no colors, picture or light or dark of its own);
  - `all` (Use for All Spaces: its `label` says when it's done, and that pressing it again takes it back) and `done`.

  A colour is a value for your CSS: `m-style:--swatch="{{p.color}}"`. `picker.run` runs only an item the picker shows
  right now.
- Margin ticks at each detent, your buttons' too: a haptic on a trackpad in Margin.app, else a soft click, as the
  person's setting says. Nothing for your theme to do.

The example has its own (cells, blocks and a stepper), and so have most built-ins (`parts/picker.html`).

## A private window

⇧⌘N opens a window of Margin's own over private pages alone (Margin.app). It's your theme in its dark look, with less in it:
nothing to write for it, and `node scripts/theme-sheet.ts luna --only private-window` draws it.

- **Its pages are rows.** They come as `space.rows`, the newest first, with all a tab's row has: icon, title, sound, ×. A page asked
  for is a row at once, `loading` until its window is there. `spaces`, `favorites`, `space.pins`, `space.folders` and `media` are
  empty, `canClear` is false, and `window.isPrivate` is true.
- **The space is called "Private"** (`space.name`): show the name somewhere, it's what says which window this is. The window opens
  with the command bar up, so keep it readable then too: a veil no darker than half, or the name again on a bar that covers it.
- **What it doesn't do isn't there.** Pins, folders, spaces, the Library, Ask, themes, splits: every element whose `m-action` such a
  window has no use for is left out as your template is read, and so is what held nothing else, up to the whole bar, with its
  heading and its lines. What stays beside it closes up, so lay your bars out with flex or grid, not by counted places.
  A button around `{{space.name}}` stays as words (`m-words`: it can't be pressed). `ui/private-window.ts` `privateMay` is the list.
- **What needs a page in front is off while there's none**, or none Margin can steer: Back, Forward, Reload, a `menu.open` of the
  page, Copy URL, Close Tab. Such a button is disabled and has `m-nowhere` (faded to 38%), as Back is with nowhere to go. A button
  of yours that has a look of its own for it sets `opacity: 1` on `[m-nowhere]`.
- **It's dark whatever the Mac is.** Your `prefers-color-scheme: dark` rules and the second half of each `light-dark()` are used, and
  `m-appearance="dark"` is on your root. A theme with one look has it here too.
- **`m-private-window`** is on your root there, for what it needs of its own: a foot that's lower with one button in it, a
  heading that said "Today". Keep such a rule with the part it's about.
- **The New Tab page's line**, "Margin keeps nothing you open here. Files you download stay.", is Margin's: `<m-private-note>` over
  the page's place, a `p` at its foot in your `--own-ink` on your `--own-paper`. Move it with a `padding` on `m-private-note`
  if something of yours stands there. While the command bar is open with an empty list drawn, the words are in that list
  instead (`m-in-bar`), in its colour; where they'd lie under the bar they go up over it, or aren't shown.
- `notice` can say that the browser doesn't let Margin into its private windows, with two buttons: your notice, as ever.

## What Margin draws itself

Your template draws the window. Some things over it Margin makes and works itself: panels whose fields, lists and file names
no theme may read, what stands in a page's place, windows of the app's own. A theme says how they look, never what they do.
The one table is `ui/own-surfaces.ts`, and `tests/own-surfaces.test.ts` holds this section to it.

| Name | What it is | How a theme reaches it |
| --- | --- | --- |
| `page-toolbar` | the bar over the page (each split pane's too) and the buttons it leaves in your address | block |
| `site-panel` | site controls, and the extensions list | block, arrangement |
| `tooltips` | the words under a control pointed at | block |
| `page-cards` | what stands in the page's place: Margin starting, a window to bring back, a slow browser, a pane that didn't open | block |
| `picker` | Edit Theme Color, unless you draw it (`background-picker`, above) | block, arrangement |
| `icon-picker` | the icons a space or a folder can have (Change Icon…) | block |
| `app-icon` | Margin's own icon in the Dock (Settings › Appearance › App icon) | block |
| `library-panels` | Easels, Link Rules and Boosts in the Library | block, arrangement |
| `activity` | Media, Downloads and the pages visited (View History) | block |
| `add-ons` | the person’s add-ons, in the sidebar’s `.downloads-slot` beside the files coming in | block |
| `downloads` | the files coming in, at the foot of the sidebar (your `.downloads-slot`) | block |
| `easels` | an Easel, and their gallery | block |
| `boosts` | the Boost editor and gallery | block |
| `theme-store` | the theme store, and a theme's own page with its options | block, arrangement |
| `try-bar` | the bar while a theme is tried | block |
| `start` | Set Up and bringing things from another browser | block |
| `ask` | Ask, the theme's controls and its list of changes, over the page on the side away from the sidebar | block |
| `pip` | picture in picture | tokens |
| `quit` | the question at ⌘Q | tokens |
| `chat` | Ask, beside the page | tokens |

What's in your page beside your own elements needs no block: write it in your sheet as anything else. A drop's place
(`m-drop-zone`), the picture under the pointer in a drag (`.m-drag-ghost`, its number `[m-drag-count]`), the sidebar's edge
while it's pulled, `m-pane-open`. The caret, what's selected, scroll bars, lists and check boxes are in the `controls` block.

**Tokens** come first: on your root (`.arcadia.<id>` in a look), light and dark in one place. Every panel, and every window of
the app's own, is drawn from them. One left out is Margin's.

| Token | What it is |
| --- | --- |
| `--own-paper` | its ground: say this one, or the windows outside the page keep Margin's look |
| `--own-ink` | its words |
| `--own-line` | lines between things |
| `--own-surface` | fields, cards: what lies on the ground |
| `--own-key`, `--own-on-key` | the accent (what's chosen, what has the keys), and words on it |
| `--own-lift` | a card's shadow |
| `--own-r` | its corners |
| `--own-edge` | the line round it, a `border` |
| `--own-font` | its type, a `font-family` |
| `--own-button`, `--own-on-button` | a button's ground and words |
| `--own-main`, `--own-on-main` | the main button's |
| `--own-button-r`, `--own-button-edge` | a button's corners, and the line round it (a `border`; none: `0`) |
| `--own-bar`, `--own-on-bar` | a title bar's ground (a gradient is fine) and words |
| `--own-hi`, `--own-lo` | for edges that stand up, their light and dark side: the app's own windows draw them (in the page, your shadows do). Only with square corners (`--own-r` 3px at the most) and two different colors: else they have `--own-edge` |

**A block** is for what tokens don't say, in your sheet:

```css
@layer margin-panels {              /* every surface that has parts */
  .ui-button { box-shadow: var(--up); }
  .ui-button:active { box-shadow: var(--down); }
  .ui-tab.ui-on { background: var(--dither); }
}
@layer margin-picker {              /* one surface */
  :host { gap: 7px; }               /* the surface itself */
  .ui-foot { padding-top: 10px; }   /* one of its parts */
  .swatches button { height: 22px; }  /* its own classes, for what only it has */
}
```

- `:host` is the surface; `.ui-…` a part by what it is, the same word in each. `.ui-on`: chosen, pressed or checked.
  `.ui-window` the surface's own box, `.ui-bar` its top, `.ui-title` its name, `.ui-close` what closes it, `.ui-heading` a
  group's name, `.ui-button` a button with words, `.ui-main` the one that does what the surface is for, `.ui-danger` one that
  takes something away, `.ui-tool` an icon alone, `.ui-link` a button that reads as a link, `.ui-tabs` and `.ui-tab` a few to
  choose one of, `.ui-field` where words are typed, `.ui-select` a list to choose from, `.ui-check` a check box, `.ui-switch` a
  switch, `.ui-range` a slider, `.ui-list` what scrolls or lies sunken, `.ui-row` a line in it, `.ui-card` a raised card in it,
  `.ui-note` small words, `.ui-foot` where the last buttons are. A part a surface hasn't got matches nothing in `panels`; in
  that surface's own block the build says so.
- `panels` is every surface with parts, `controls` the browser's own controls, on the page and in every panel, by their
  elements: `select`, `option`, `input[type="checkbox"]`, `input[type="range"]`, `::selection`, `caret-color`,
  `::-webkit-scrollbar`. An open list stays the system's (`appearance: base-select` would draw it in the page, under a hosted
  window).
- Your word wins whatever its weight, so write the plainest selector. What must hold (a part that's hidden, where a panel is,
  the room the try bar takes) can't be undone.
- Your own variables reach all of them. Margin's own in there begin with `--m-` (`--m-paper`, `--m-ink`, …, each already your
  `--own-…` or Margin's): read them if you like, and don't set them. A color swatch's own color is `--m-c`.
- A block costs nothing until its panel opens; it's taken out of the page's sheet as the theme loads.
- The store's page lies in the page card and has its corners, whatever `.ui-window` says. What Margin draws under a theme (Liquid
  Glass's silk: `ui/ground-art.ts`) is there as `--m-drawn`, an image to lay under the page, in the space's color.
- `site-panel` and `picker` get a title bar with a close button, hidden unless you show it (`.ui-bar { display: flex }`).

**An arrangement** is for a layout of your own: `<template m-part="own-<name>">`, an `<m-piece of="…">` where each piece goes
and your own boxes round them. A piece you leave out still shows, after the rest; words you write there are removed.

| Surface | Its pieces |
| --- | --- |
| `site-panel` | `title`, `actions`, `navigation`, `extensions`, `settings`, `foot`, `more` |
| `picker` | `title`, `field`, `presets`, `picture`, `slider`, `dial`, `foot` |
| `library-panels` | `form`, `list`, `status`, `foot` |
| `theme-store` | `title`, `back`, `space`, `find`, `modes`, `done`, `groups`, `sort`, `body` |

**The windows outside the page** (`pip`, `quit`, `chat`) can't read a sheet. The page reads your tokens once a look
(`ui/own-tokens.ts`), light and dark, as plain colors and points, and the app draws with those (`OwnLook.swift`; on Windows
`quit-prompt.html`). A color too near what it's on is moved until words stand 4.5:1.

**An imported theme** may say the tokens, and no more: Margin reads them the same way, moves what can't be read, and lends
them to its panels (not its type). Its blocks and arrangements are ignored. The bar over a theme being previewed, before it's
yours, is Margin's alone in every theme (`ui/theme-preview.ts`).

**Check it:** `tests/theme/own-surfaces.test.ts` opens every surface in every built-in: nothing missing, nothing unreadable.
Gray and Material are the two done in full; start from the nearer one.

## Motion

Margin leaves your timing, easing, delays and effects in place by default. The pointer target can change
mid-animation. Test a rapid sweep in both directions, including leaving the list with a transition in progress.

Use `title` for a control hint. In the main desktop window, Margin shows one hint at a time after a dwell,
clears it on exit and keeps `[title]` selectors working. Include an `aria-label` on icon-only buttons. Themes
that draw a custom tooltip can use a separate element and a data attribute of their own.

For a sidebar row, use an ordinary `:hover` rule. Margin.app also applies it while the hosted browser has the
keyboard. For immediate feedback with an animated icon, put the fill on the row and the motion on its child.

```css
.tab:hover { background-color: var(--m-hover); }
.tab .icon { transition: transform 100ms ease-out; }
.tab:hover .icon { transform: scale(1.06); }
@media (prefers-reduced-motion: reduce) {
  .tab .icon { transition: none; }
  .tab:hover .icon { transform: none; }
}
```

For menu items, style `:focus` for the highlight. Margin moves focus with the pointer and arrow keys so only
one item lights up. For the palette, use the row’s `selected` flag. Keep fills, text and selection markers
instant on both entry and exit. The same applies to toolbar controls and favorites. A transition on `all`
can make highlights trail behind the pointer even on a high-refresh display.

Instant highlights, for whoever turned it on (Settings has it only for them), skips CSS transitions directly on controls in
every theme, including their `::before` and `::after` layers. It applies on entry and exit, including keyboard
focus and press transitions. Buttons, links, form controls and elements with common control roles such as
`tab`, `menuitem` and `option` participate automatically. If a separate element draws the highlight, mark it
with `data-highlight="true"`. The theme root has `m-instant-highlights` while this option is on. Use that
attribute to adapt any custom feedback. Child artwork, popup containers and CSS keyframes keep their own
timing. Changing this setting leaves the saved theme untouched.

For space swipes, put `m-swipe="spaces"` on the sidebar. Set `--m-swipe-feel: dia` there for the quick response.
Group the moving rows in one `.space-pane` or use sibling `.swipes` elements for parts that move separately.
Apply the same transform to the pane and its `.m-swipe-ghost` copy (see Behaviors above). Margin reuses the
compiled template to prepare only the adjacent spaces. Keep fixed controls outside the moving parts so they
don't need a copy. Try reversing a swipe before it settles, including with a long list of tabs.

Margin slides the sidebar's rows as they come and go (ui/row-motion.ts: the rows after a new one make its room and it
fades in; after one that went they close up), and what stands between them in the `m-scroll="tabs"` element: Today's line, New Tab, a
heading, a box with a ground of its own around some rows. Set `--m-rows-feel: arc` on your root for another instead
(Arcadia does): its own curves for opening and closing, and new rows coming out from under the row above them, as a
folder's do. A button outside the player that's only there while it plays can have `data-player-control` to move with
it.
The player's room opens and closes as smoothly (ui/room-motion.ts), and the arrow back to the tab in front fades in: give
neither a motion of your own.

The browser can often animate `transform`, `translate`, `scale`, `rotate` and `opacity` on its compositor.
For a growing bar, try `scaleY(…)` with `transform-origin: bottom`. For a slide, try `translate`. Pause loops
when idle and respect `prefers-reduced-motion: reduce`.

What moves by itself moves while it's seen. Margin pauses the loops in the sidebar's `[data-media-id]` and `.busy` parts and
on `.receiving` while the sidebar is hidden or behind the Library; on a part your theme keeps in sight beside the Library, set
`--m-moves: running` where you say it stays. A loop of your own elsewhere in the sidebar (a mark in the address) is yours to
stop: `:not([data-sidebar="hidden"])`. `tests/theme/at-rest.test.ts` holds the built-ins to it.

`npm run theme:check -- <folder>` and `npm run theme:pack -- <folder>` give line numbers for possible delays,
layout changes, animated filters or shadows, and continuous loops. Margin also shows a summary in the import
preview, after a linked folder changes, and before sharing a saved theme on macOS. These are suggestions and
never block a valid theme. The scan reads CSS declarations. It cannot resolve every variable, tell when an
animation actually runs or measure its frame rate.

## The system's materials (Liquid Glass)

In Margin.app on macOS 26 and later a theme can put macOS's own materials
behind an element: the real Liquid Glass, drawn by the system (it bends and
blurs what's under it, and follows Reduce Transparency and the light and
dark modes by itself). No `backdrop-filter`: Margin's themes don't fake
glass. Liquid Glass (`liquid-glass/`) is the example.

1. Say so in `theme.json`: `"systemMaterials": true`. Margin.app then turns
   WebKit's system appearance on for its page while your theme is drawn.
   (It also turns it on for Margin's own Edit Theme Color panel while
   that's open, its glass; your theme's sheet is never read then, so
   without `systemMaterials` your theme never gets the materials.)
   That also changes two things in your theme: unstyled links take macOS's
   link colours, and in Dark Mode `color-scheme: light` is no longer
   honoured (use `light dark`, or `dark`).
2. Write the plain look first, then the material inside `@supports`. Every
   other browser (Chrome, Edge, Margin's pages in Safari, an older macOS)
   drops the property and reads only the plain look, so it must stand on
   its own:

```css
.panel { background: rgba(255, 255, 255, .6); box-shadow: 0 2px 7px rgba(0, 0, 0, .1); border-radius: 24px; }
@supports (-apple-visual-effect: -apple-system-glass-material) {
  .panel { background: none; box-shadow: none; overflow: hidden; -apple-visual-effect: -apple-system-glass-material; }
}
```

The values, and nothing else (no `var()`, one keyword): `none`,
`-apple-system-glass-material` (a panel, a menu),
`-apple-system-glass-material-clear` (a button on it: what's behind shows
and bends; nothing to read a lot on),
`-apple-system-glass-material-subdued` (as the Mac's in a window that
isn't in front), `-apple-system-blur-material` and its `-thin`,
`-ultra-thin`, `-thick` and `-chrome`, `-apple-system-vibrancy-label`,
`-apple-system-vibrancy-fill`.

What the glass needs (each seen off screen in a real web view,
`tools/glass-shots/`):

- **Nothing reaching past the element's box.** An outer `box-shadow`, an
  `outline` outside it or a child hanging out makes the glass grow to cover
  it all. So: `box-shadow: none` (the glass casts its own), `overflow:
  hidden`, focus rings inside (`outline-offset: -3px`). An inset shadow and
  a `background` over the glass (a tint) are fine.
- **One corner radius.** The first corner's is used for all four; `50%`
  gives a capsule, not an ellipse. `clip-path` is ignored.
- **A clipping ancestor** (`overflow: hidden`, a scrolling list) cuts the
  glass to what shows, as a smaller rounded shape.
- `transform`, `opacity`, a size that changes and elements that come and go
  all work; children are drawn over the glass; `visibility: hidden` hides it.
- **Few of them.** Each is a layer with a live picture of what's behind it:
  a panel, a few capsules, what floats. Never one per row.
- The glass is light or dark with the system, not with what's under it: give
  it a ground of the same mode.

## Security rules

A theme sees every tab's title and address, so it must not be able to run
code or send anything anywhere. Margin checks a theme when it's imported
and every time it loads (`ui/sanitize.ts`), and the renderer enforces the
same rules again.

- Margin parses the template itself; allowed elements and attributes only.
  No scripts, frames, forms, `<style>`, `<link>`, event handlers, or links
  that go anywhere; `img` takes only bundled images and `data:` images;
  `input` only with `m-input`; buttons are never `submit`.
- CSS: no `@import`; `url()` only to bundled files or `data:` images and
  fonts; no `attr()`, no escapes outside strings, no string that looks like
  an address; functions from an allowlist; `-apple-visual-effect` only with
  one of the materials listed above.
- **A stylesheet writes no text**: `content` and `quotes` take only `""`
  (an empty box to decorate), no `var()` in them, counters and list markers
  only as numbers or symbols (no letters), no strings in `list-style`,
  `text-overflow`, `hyphenate-character` or `text-emphasis`. Its rules can
  reach Margin's own parts, so this is how they keep only Margin's words.
- **Margin's own words**: inside the `menu`, `menu-item`, `notice`,
  `prompt`, `space-editor`, `settings`, `page-loader`, `toast`, `preview`,
  `quick-bar`, `background-picker` and `own-…` parts, and the `<m-menu>`,
  `<m-notice>`, `<m-editor>`, `<m-prompt>`, `<m-settings>`, `<m-page-loader>`,
  `<m-toast>`, `<m-preview>`, `<m-quick-bar>` and `<m-picker>` slots, every
  visible text must come from
  Margin's bound labels (`{{i.label}}`, `{{notice.text}}`,
  `{{editor.labels.save}}`…). Text the theme writes there is removed and
  reported, and so are static `title`, `data-help`, `alt`, `placeholder`, `aria-label`
  (and the other text-bearing `aria-*`) values. Icons (svg shapes), images
  and decoration stay. So a theme can't make a menu item say "Delete" over
  "Close Tab", or a notice ask for a password.
- Inside those parts an svg `<use>` is removed too: it could draw text the
  theme wrote outside them (svg `<text>` in a `<symbol>`).
- Ids named like the globals Margin's code reads (`webkit`, `marginApp`,
  `browser`, `chrome`, `safari`, `Margin`, `T`, `window`, `top`… any case:
  `ui/sanitize.ts RESERVED_IDS`), and any id that is `margin` and then a
  letter, digit or `_` (`marginFallbackTheme`; `margin-results` is fine),
  are removed: in Margin.app's overlay the
  theme's ids are the window's names. One template per part: a second is
  removed.
- Files: each one's first bytes must match its kind (`wOF2` for a font,
  the PNG, JPEG, GIF, WebP or AVIF signature for an image, UTF-8 text that
  starts with `<svg` for an svg image, UTF-8 text for a note). Two paths
  that differ only by case are refused.
- `theme.json`: a key twice in one object refuses the theme. A name, author
  or label with control characters, bidi controls or zero-width
  characters is refused.
- Bound values are checked at run time: CSS variables hold no `url()`,
  strings, escapes or `!important`; icons are `data:` images only.
- Actions come only from the list above, with checked arguments; a few only
  Margin's behaviors and menus may run.
- What no sanitizer can stop: a theme drawing an invisible button over the
  window, misleading text outside Margin's parts, or pictures of words (a
  bundled image, a font's glyphs). Themes shows an imported theme's name and
  author.
- Checked as one command: `npm run test:security` runs every rule's
  payloads in Node and live in WebKit and Chromium (every request refused),
  every built-in theme through the checks an imported one goes through,
  and the overlay's own policy with the sanitizer skipped. To check your
  theme the same way: `MARGIN_THEMES=~/my-theme npm run test:security`
  (several: separate them with `:`).

## Size caps

- `theme.html` and `theme.css` 256 KB each, `theme.json` 32 KB.
- Template: 6,000 nodes, 48 deep, 48 attributes an element, 4 KB an
  attribute value, `m-for` nested 3 deep.
- CSS: 4,000 rules, 20,000 declarations, nesting 8 deep, selectors 1 KB;
  a bound CSS value 256 characters; a `data:` URL 128 KB.
- Package: 3 MB in all, 64 files besides the three; fonts (woff2 only)
  512 KB each, images (png, jpg, gif, webp, avif, svg) 256 KB each, notes
  (txt, md) 64 KB each; stored, 4.5 MB with its base64.
