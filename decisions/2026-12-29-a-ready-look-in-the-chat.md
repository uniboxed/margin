# A ready look in the chat (`feat/theme-making`, 2026-12-29)

Ask saves a new theme before the page can draw it. The build writes `themeRecipes` into the app's facts alongside the fields. It comes from the same `readyTheme` and `fromWords` that draw the examples. It holds values of fields, the combinations that go with one answer such as “rain”, and the names of colors. The app can read an older file without it.

A whole name such as “Rainy Evening” makes that look without asking a model. A nickname such as “library” also needs the word “theme”, so it leaves “open the Library” alone. A longer wish goes through the usual steps. When a model gives a short answer, the core fills the missing parts before the first change is saved. Colors the person chose for the wall and buttons win. A theme based on a built-in keeps its own layout.

Each part is then an ordinary choice in the first change. Editing it and taking it back never need to run the maker again.
