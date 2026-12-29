# A theme's page in the store has that theme's look (`feat/arcadia-details`, 2026-12-28)

Tirth: "when you open each theme, it would show the theme's details page in its own theme".

- **The whole page is drawn as the theme draws it**: its paper, letters, buttons, its own part for the store where it has one
  (`own-theme-store`). Not a picture and not a second kind of styling: the page is the same Margin part in a root of its own, given the
  theme's sheets and the class its own window has (`ui/theme-store/worn.ts`). `tests/theme/store-worn.test.ts` holds each of the 25 to that:
  over another theme's window it's pixel for pixel the page its own window draws, by day, by night, and dark over a light window.
- **It comes in over the list** in a third of a second and goes the same way back, nothing bare in between, the keyboard where it was. The
  theme is read ahead as its card is opened; one that takes longer than half a second comes in when it's there, over the page in the window's look.
- **Light and Dark on that page turn the page itself**, so "Shown in" says what's seen, pictures and page alike.
- **The sidebar and the window stay the theme in use.** Only the page changes: it's a look at the theme, not a change of theme.
- **Not for an imported theme that hasn't been let in**: only a built-in, or one already added, is ever read for this.
