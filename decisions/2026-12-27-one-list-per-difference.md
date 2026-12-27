# One list for each thing that differs between browsers and OSes (`refactor/one-browser-table`, 2026-12-27)

Tirth asked that Margin stay easy to extend: another OS, another browser, more browser abilities, more shared code. The folders already said so (`app/shared`, `app/engines`, `app/platforms`, `extension/engines`), but the code had drifted: the names of the browsers stood in dozens of places in the core, the connector, both apps and the page, and the page worked out from "is this the Mac" what the app could do. Firefox, added last, showed what that costs: it was missing from the two lists that wake Margin when a browser opens and from the one that says where Margin's browser keys work.

**Decided:**

- The browsers are rows of one table, `app/engines/browsers` (crate `margin-browsers`). The rest asks a row what it does: `Pages::Tabs` or `Pages::Windows`, `Link::Handler` or `Link::Connector`, its engine. The Mac reads it through margin-ffi (`Browsers.swift`), the page through its hello.
- Each OS's app says what it can do (`margin-core page/features.rs`, one list per app). The page offers that and nothing else. An OS the page doesn't know is no longer taken for the Mac.
- What the core asks of the window engine is a type (`session/engine_op.rs`), not a string: an operation added is answered in every app before it compiles.
- `tests/one-table.test.ts` keeps it so, and compares the copies that can't read the table (the helper that opens Margin at a browser's start, the page's constants, the tests').
- `docs/EXTENDING.md` says where each thing goes.

**Checked by trying it:** a made-up browser row, OS and operation were added and taken out again; the compiler or the test named each place left to decide.

**Fixed on the way:** Margin wakes for Firefox as for the others, and its browser keys work there. On Windows (compiled and unit-tested only, not run): the command bar's Close Window closes the window, a theme's full-screen button works, and Settings no longer offers the theme store, which never loaded there.

**Not done, on purpose:** the rules that still live in the Mac's Swift alone (`follow-ups.md`, "Rules to move to the core") are moved when a second OS needs them. They work, and moving them now would risk the Mac for nothing yet.
