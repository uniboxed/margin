# Retire per-app Spaces after verifying the shared group (`feat/arcadia-library`, 2026-12-16)

Supersedes the long-term choice of [occupied app Spaces](2026-12-15-occupied-app-spaces.md).
Target one native full-screen group per full-screen Margin window. Switch among
admitted apps by changing focus in that group. Keep the current implementation
only through verification in signed Margin and recovery of existing sessions.
Preserve windowed mode. Do not turn an unsuccessful focus request into an
extra full-screen Space.

The [signed resize results](2026-12-16-native-panel-and-resize.md) include four
successful visible drags. The 15 failures concern switching, parking,
Mission Control and recovery. The [group experiment](2026-12-16-full-screen-group-recovery.md)
changes what parking means. For each inactive document, verify the same
group and final frame and check that it cannot receive input through the
foreground. Keep the switch and resize deadlines.

Advance the selected layout on every issued size change. The selection
and admission stay the same. Refuse a stale fit or removal after a resize,
a competing switch or a change of ownership. A pending switch has its own
layout. This is a synchronous check in the shared coordinator and adds
no timer or process.

In the [drag test](../tools/hosting-lab/README.md#live-resize-in-one-space),
the window server could report a background document on the last sidebar
pixel during a shrink. Waiting for the exact boundary on every frame
removed the misses but took up to 48.45 ms at p95. Instead, use the part
of the theme's handle that overlaps the page during the drag. Cover a
shrinking page first and wait for an expanding document before withdrawing
the controls. Require the exact boundary on release.

An interrupted run left an inactive fixture Space. Verify the saved parent
and tile identities and absence of a live document. It was removed and both
displays were checked. Allow the test to clean up its own verified leftover
on its isolated display after input has stopped the run, without requesting
a change of Space. A change to any original display still stops that cleanup.

One sample during a close showed the last app 48 points too narrow. When
the shell and the verified dead tile are the leading pair, change the
reservation before promoting the remaining app. Verify ownership again
before the transfer. This ordering is only exercised by the lab's live
drag case. Test other orders independently.

The external display check caught the menu bar switching displays even
though each display still had the intended Space. Three empty display
controls passed. Record the active display before releasing the temporary
display and require a stable match after removal. Keep the separate
post-exit comparison. A temporary display is only a test fixture.

After changing the last removal, three runs passed all 135 selections,
12 drags and 1,703 removal observations. One run still failed the separate
active-display check. The original monitor was restored. The lab covers
five disposable applications on arm64 26C62. Signed integration, existing
session recovery, real apps, input and paint on physical displays remain
open. Do not remove the current production route on this evidence.
