# Site Boosts, Quick Tab suggestions and richer Easels (`feat/arcadia-workspace`, 2026-12-11)

This supersedes the four-level folder limit and the Easel formats and size limit in
2026-12-11-arcadia-workspace.md. It also replaces the inactive Boost controls described in DECISIONS.md.
The references are the installed Arc and Dia apps, [Arc's export options](https://resources.arc.net/hc/en-us/articles/25583851606039-How-Do-I-Export-My-Data-from-Arc)
and [Dia's Peek changes](https://www.diabrowser.com/changelog/mac/1-61-0).

- Margin owns the Boost editor and its presets. The extension gets the settings through the existing page
  settings channel. Only an active page in a window Margin draws gets a stylesheet, matched on the exact web
  hostname. Turning the rule off, removing it or releasing the window removes that sheet. The library keeps up
  to 500 rules across local profiles. No new permissions, user scripts, arbitrary CSS or external gallery.
- A Quick Tab offers up to five matching favorites, pins and tabs from the current view, including pins under
  closed folders. Enter takes the typed text until a person selects a result. All matching happens locally.
  Peek can open its address beside the opener. This is the same library edit as a new split from the command
  bar, so it loads the URL again. Expand still moves the live page. A rejected split leaves the preview open.
- A folder can sit up to 16 levels deep. The move menu spells out the path to a closed destination. Indentation
  stops growing before labels become unreadable. The folder's saved links can be copied or arranged as an Easel.
  The tab menu can also make an Easel, preview a page or copy a Markdown link. Archive date filters use local
  calendar days and combine with search.
- An Easel holds 200 items and 4 MiB. Shapes are strokes, so the same editing and undo operations apply.
  Pictures are local raster images reduced to at most 1280 pixels on the long side and re-encoded as JPEG.
  A PNG captures the board. An offline HTML file adds the full notes and explicit links under that image.
  The Mac shell asks for the file location. The other path uses the web view's file input and download.
- The picture-in-picture window follows the source playback rate. Its speed button cycles from 0.5× through
  2×. The slight tilt during a drag respects Reduce Motion.

The automated tests exercise the two browser engines, Rust and the Mac shell with a test browser. TESTING.md lists
the remaining real-desktop checks, including native file panels and floating video. Windows is compile-checked
only. Arc's shared boards, Boost Gallery, service-backed Dia chat, and the browser's downloads and media history
are outside this local implementation.
