# Check the window group before moving a strip (`feat/arcadia-library`, 2026-12-13)

The review install at 02:03 showed the limit of
`2026-12-13-attached-toolbar-rows.md`. The frame test recognized Music's
52 pt toolbar. It missed a 32 pt strip, and parking that strip twice took
the main window out of Margin's Space. The third attempt cost Music its
tile. The exact frame of the first strip was never recorded. On a later
placement we measured a transparent 32 pt strip aligned with the page.

On macOS 27.2.1 (26B131), a read of `SLSCopyAssociatedWindows` returned the
same three IDs from each of Music's main window and its two strips. A
separate window of the same size listed only itself. All four had zero for
the parent ID. A group check works even when the frames disagree.

Skip transparent strips and stale observations. Before spending a retry
on a strip the core wants to park, check its group against all hosts of
that process. Leave a grouped strip alone. Reuse the toolbar record when
the Spaces match. Regular polls and live resize need no new timer or
recurring group read. Keep the geometry checks if the optional call is
unavailable. Leave independent visible strips and the loop guard alone.

Off screen, move the attached row clear of the top edge. This reproduces
the repeated parking with the first review build. Exercise aligned and
offset rows through a resize and reversal, and an unrelated strip changing
from transparent to visible. Real swipe feel and dragging Music remain
manual checks.
