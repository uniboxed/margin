# A press over a part of the window that moves it goes to what's drawn there (`feat/arcadia-library`, 2026-12-28)

A theme marks where a drag moves the window (`<m-drag-region>`), and Margin.app takes a press there whole, before the page sees it. In themes with a title
bar or a menu bar as wide as the window, their buttons, menus and questions lay over such a part: drawn, lit under the pointer in a browser's test, and
dead in the app (Mac OS X's tool bar, KDE Plasma's, Macintosh's menus).

Now the parts told to the app have everything pressable cut out (`host-app.ts` `chromeRects`): buttons, fields, links, menus and dialogs, where they're
really on top there. Not a theme's to remember: it holds for every theme, one from somebody else too. Costs under 1 ms with 400 tabs, only when what's
drawn has changed. Checked in `tests/ui-host-app.test.ts` and, for every theme, `tests/theme/chrome.test.ts`.
