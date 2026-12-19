# The Library's Media is Arc's: the pictures and videos in Desktop, Documents and Downloads (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth wondered whether the Library needs Media at all. Ours listed pages that had played audio or video, from history: a filtered history the command bar already searches. Arc's Media is something else: "Save media to your Documents, Desktop, and Download Folders to see them here, alongside your Captures". Of the three choices (remove it, make it Arc's, leave it), Tirth chose to make it Arc's.

## Decision

- **In Margin.app on a Mac**, Media shows the pictures and videos in Desktop, Documents and Downloads, newest first, as a grid of thumbnails under each day's heading.
  - Filters: All, Images, Videos. The search matches names, over what was read; it never reads the folders again.
  - A tile's tooltip is its file's name. A click opens the file in its app; a ⌘-click shows it in the Finder.
  - A video has a small ▶.
- **Asked first.** Media reads nothing until the person clicks "Show Media from These Folders" under Arc's words. macOS then asks for Desktop and Documents itself.
  - The answer is kept (`UserDefaults` `MarginLibraryMedia`) until "Stop Showing".
  - The folders are read only when Media is shown or refreshed, never in the background.
- **What reaches the page** (`Workspace.media`, the window's `media` request):
  - opaque ids, names, kinds, dates, sizes and the folder's name, never a path;
  - thumbnails (Quick Look's, 120 pt at 2×, JPEG, PNG where there's transparency), only for the tiles in view, at most 60 a request;
  - each folder read three folders deep at most, packages and hidden files skipped, at most 20,000 entries looked at in each, the newest 400 kept;
  - a file in iCloud and not on this Mac listed with no thumbnail, never fetched.
- **Elsewhere** (the browsers' overlay, Windows), Media is as before: the pages that played, from history (no folders to read).
- **Not Arc's:** Captures (Arc's own screenshots; Margin has none).

## Tests

- **Swift `media-tests.swift`:** the folders' pictures and videos, three deep, no hidden file, no package's insides, no other kind; their kinds; newest first; the limit.
- **Arcadia's `library-panels.test.ts`:**
  - asked first;
  - then the grid with its thumbnails and tooltips;
  - open, and ⌘ to show in the Finder;
  - thumbnails asked for what shows;
  - search with no new read;
  - Stop Showing.
