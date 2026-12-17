# Keep app controls below the top toolbar (`feat/arcadia-library`, 2026-12-17)

Supersedes the bottom placement in [the earlier title row decision](2026-12-17-hosted-title-rows.md).
Keep its cross-display Safari placement and panel alignment.

On 27.2, briefly changing the document width made the app lay out its
separate title window again. On 27.3 build 26C62, the window server can
put the title window back at the display edge after that layout. An
ordinary full-screen app in the fixture left the controls at y = 0 even
when the document began at y = 40.

With the page toolbar enabled in a full-screen group, ask newly launched
system apps to reserve their own menu band using the process argument
`-AppleMenuBarVisibleInFullscreen YES`. Keep the menu agent disabled.
Leave Safari's arguments and the restriction on passing defaults to
third-party apps alone. Never write system preferences or restart an
already running app to apply the argument.

Measure the extra top inset in the stable source pair before transfer,
relative to Margin's usable area. Reject a shortened bottom or a top
displacement larger than 64 points. Store the measurement with that
tile. Subtract it once from the shared reservation for the selected
document, including when switching or resizing. Never infer an inset
from a document that Margin has already resized. If the toolbar is
turned off, respect the app's existing inset until it exits. No new
polling or per-frame window lookups.

In the isolated display test, the five regular apps reserved 30 points.
A 10-point reservation placed both windows at 40. Twenty selections
passed focus, keyboard and pointer target checks at both sides of the
title row and in the document. The test restored the starting Spaces.

The signed review build on display 1 showed Freeform, Games and Notes
with both document and 52-point title window at y = 40. Moving the
pointer into each row targeted its own title window. Safari kept its
document at 40 with its browser strip above it. Returning to Games and
then Freeform kept the native controls below the page toolbar.
The native tests also cover alternating insets, turning the toolbar off
and restoring it. An app already running without the argument can still
pin its controls until a fresh launch.
