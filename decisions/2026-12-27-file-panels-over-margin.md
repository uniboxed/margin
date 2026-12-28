# File panels open over Margin (`feat/arcadia-details`, 2026-12-27)

Found trying the theme store by hand. Margin's window stands a level above other apps' windows, so that its bars lie over the app in its
pane. macOS opens a file panel at the ordinary level: Import Theme…, Save a Copy…, a space's background picture, an easel's pictures and
the downloads folder all opened behind Margin, unseen, with nothing to say so.

**Decided:** every open and save panel of Margin's goes through `NSSavePanel.overMargin()` (MarginWindow.swift): at the level of a modal
panel, over a full-screen window, on the Desktop shown. A panel closed with nothing chosen answers too, so that its line ("Choose a
theme's folder…") goes.

The same evening: Margin's questions have the keys in a theme from outside as in its own (behaviors/prompts.ts). Before, Return and Escape
went to what lay behind the question.

Tests: app/platforms/macos/shell/tests/tests.swift (the level), tests/theme/theme-store.test.ts (the question's keys), tests/theme-store-ui.test.ts.
