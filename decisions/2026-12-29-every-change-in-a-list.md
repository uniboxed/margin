# Every change to a theme is a row in a list, and what's drawn is worked out from it (`feat/theme-changes`, 2026-12-29)

Change a theme by hand or by asking, and it's kept as one row: what was changed, what was asked for, when. Any row is switched off or on again,
Original switches all of them off without losing one, and Margin's ⌘Z takes back the same rows. The list opens with the changes' page
(`ThemeChanges` in `page/features.rs`, still off); until then the rows are kept all the same.

- **The list is the truth, the theme's settings its result.** `changes` (one row each) says what was done, `themeSettings` what comes out of it. Both are
  written in one save, and everything that draws goes on reading `themeSettings`. A row that's off is as if it had never been there: held to by
  ten thousand random lists.
- **`by` is a step, `to` a value.** "Bigger rows" twice, the first taken back, leaves one step. The core has the page's own table of what each theme can
  change (`library/fields.rs`, from `ui/theme-fields.ts` through `facts.json`), so a step and a name are the same on both sides; a fixture made by the page's
  functions holds them together. Without the table there's no list, and the options are kept as before.
- **A mark per theme says what the list last wrote.** It's how two cases are told apart that look alike: a save cut short between the two files (the
  list is newer: it wins), and an older Margin that changed an option (the settings are newer and aren't what the list wrote: that becomes a row by
  hand). Going by the times alone wasn't enough: the sidebar's width is in the same place and is dragged long after the last change, so the
  next update of a theme would have looked like somebody's change.
- **What was changed before there was a list** is one row for each theme, "What you had changed before". Nothing looks different.
- **What isn't known stays.** A newer Margin's rows, kinds, fields and values are kept as they are, also when a row around them is switched. A field a
  theme no longer has does nothing and says so; back in a later version, it works again.
- **A switch is a row too** (`turn`), naming exactly what it switched. Put My Changes Back switches on those and nothing else, and so does the Undo on a
  card. Only Original and Go Back to Here are shown, while they have something to put back; 20 of each sort are kept for a theme, so they don't
  count among its 200 rows.
- **Tidying never changes the look.** Past 200 rows for a theme or 2,000 in all, rows that are off go first, then the two oldest become one,
  "Earlier changes". The design held a row to 2 KB; a switch of 200 rows is longer, so rows are held by what's in them (48 things, 280 characters of what was asked).
- **By hand, a minute is one change:** a dragged slider is one row, and back where it began none. Changes in the same millisecond still have
  an order. Asked for together, the steps of one wish share a row by talk and turn (`chat`: `c-…:12`). The minute is measured from the last edit, even when the time used to order the rows ran ahead.
- **A made theme** is a name, a base and a first row that can't be switched off, so its Original is the theme as it was made. Deleted, it's marked and kept
  for 60 days, and its spaces go back to what the first one wore before. "Only Here" is a copy with its list, worn in that space, and the change taken out of the
  other. Delete All Changes (`changes: true`) keeps the theme's first row and its name. Delete Forever (`forever: true`) removes the theme as well.
- **A setting has rows as well** (`of: "settings"`, 100 or 30 days), but its value stays the truth: switched off, a row puts the old value back only if nobody
  changed it since. The Undo on an Ask card carries the values the card left, so it keeps later changes too and switches off just
  its own parts. By hand only what Settings has gets one. The sidebar's side for a theme and its width are where things are, not a look: ⌘Z only.
- **Nothing in the page changed for it.** `updateThemeSettings` and `updateSettings` go the same way as before and become rows in the core, so no
  way of changing an option slips past the list.

An imported theme keeps its changes under its id when removed, so they're there if it's added again. The 60 days apply to
themes made here. A restored theme takes one of the same 50 places as a new one, including when restored with Undo.
