# Every built-in theme is a look on Arcadia's window (`feat/arcadia-details`, 2026-12-27)

Tirth: "you haven't put the same effor in every other theme as you've put in arcadia".

**What was wrong.** Liquid Glass, Material and Pixel were packages with a window of their own from before Arcadia's details: no Library
swipe, no folder card, no Create a Space, an older command bar and older menus, another place for everything. Each fix to Arcadia had to
be made four times and mostly wasn't.

**Decided:** the three are rebuilt as looks, as the thirteen of 2026-12-26 are: Arcadia's template, motion and settings, and a sheet of
their own over it. They have what Arcadia has and get what it gets.

- **Liquid Glass:** the sidebar one pane of glass standing in from the window's edge, over three soft lights of the space's colour; Back,
  Forward and Reload in one capsule, the address in another, the bottom bar in a third, the space's name large over the favorites. In
  Margin.app on macOS 26 and later the pane, the capsules, the command bar and the menus are the system's glass; elsewhere translucent
  fills, and solid ones where the person asks for less transparency or more contrast.
- **Material:** Material 3's surfaces and roles from the space's colour, tabs and pins as grouped lists with big outer and small inner
  corners, the favorites as tonal buttons, New Tab the filled one at the bar's end.
- **Pixel:** dotted paper by day, night ink in the dark; notched corners drawn as steps, pixel type, hard two-pixel lines, a coin beside
  the space's name.
- **Each has its own icons** (`icons/`, with their sources and licences), as every look.
- **They keep their ids** (`liquid-glass`, `material`, `pixel`), so a space set to one stays in it, and their options in the theme store.
  Their own Edit Theme Color pickers went: it's Margin's in every built-in.
- **A look can add parts** now, not only replace them (`look.html`: `ground`, `top`, `address`, `bar`): the pane and the capsules.
- **A ground says what's painted under the sidebar** (`theme-grounds.ts` `under`), so a space sliding in has its lights or dots from the
  first frame.
- **Settings in a look has its own switches, check boxes and lists**, not the Mac's, but in the Mac's own looks. The player's edge and the
  page toolbar's buttons have the look's corners, and Luna's and Gray's bottom bars show the space in front with the page toolbar on.
- **The old Pixel lives on as the kit's example** (`skills/margin-theme/template/`): the one theme here with a window of its own, using
  every binding, behaviour and part. Theme authors start from it, and the tests hold it beside Arcadia, so themes from other people keep
  working.

Costs: nothing at rest; a look is the size of Arcadia's own package plus its sheet. Tests: tests/looks.test.ts,
tests/theme-liquid-glass.test.ts, tests/theme/looks.test.ts and every looped theme test (`MARGIN_TEST_THEMES=liquid-glass,material,pixel`).
