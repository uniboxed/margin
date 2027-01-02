# Report toolbar colors by frame and give local pages usable addresses (`feat/arcadia-library`, 2026-12-12)

Extends `2026-12-12-toolbar-tint.md` and `2026-12-12-persistent-page-toolbar.md`.

Read a declared site color as soon as the head is available. Coalesce mutations into the
next animation frame instead of waiting 100 ms. Watch for a newly mounted or replaced header,
a stylesheet finishing and the end of a background transition. Stop observing when hidden.
There is no polling, scroll tracking, screenshot or change to page content.

Keep the last 128 reports, including explicit clears, per window by tab and URL. While
loading an unseen URL, the same tab can retain its most recent color within the same origin.
An exact report or the end of loading ends that provisional choice. Developer Mode keeps
the Space background. In 15 local header edits per version, median detection time went
from 105 to 8 ms in headless WebKit and 102 to 11 ms in Chromium. This measured the page
reader up to its report. The Safari bridge and display still need a live check.

Use `margin://settings`, `margin://newtab` and `margin://newspace` for Margin pages. Derive
app names from the installed catalogue, independent of renamed tabs. The toolbar, Copy URL
and ⌘L use the same address. Stored items still use their bundle ids. A name shared by two
apps gets a bundle id after a slash, such as `app://notes/com.apple.notes`. A short ambiguous
name or partial match needs a selection. A qualified address still works when only that
app remains. Names without letters or numbers fall back to the bundle id.

Resolve these addresses only in Margin's fields using existing page commands and installed
app actions. Keep them out of browser navigation and external search suggestions. No system
URL handler is registered. Real app launch and keyboard handoff are in `TESTING.md`.
