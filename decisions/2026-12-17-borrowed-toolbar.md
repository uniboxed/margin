# Verify a running app’s document and controls before hosting it (`feat/arcadia-library`, 2026-12-17)

Extends [the top toolbar decision](2026-12-17-native-title-inset.md).

The explicit Open in Margin action used to find the app’s sole desktop
document and then refuse it at group entry because Margin had not started
the process. Allow the new full-screen tile for that one document. Require
the same launch, window, display, desktop and a clear prompt check. Verify
the document list again after full-screen entry and while paired. Keep
the process out of Margin’s launch and assignment records. A normal
selection still leaves an outside app alone. Closing the loan returns
its window without quitting or hiding the process.

An already running process cannot receive launch arguments. Keep arbitrary
third-party command lines untouched. On build 26C62 a regular test app
had a 66-point title window at the display edge while the document began
40 points down. Accessibility reported a successful position write without
moving that window. Changing menu visibility on the temporary display
moved it only 30 points, and the effect ended when visibility was restored.
Neither workaround belongs in Margin.

Check a borrowed document under a top toolbar before retiring its
temporary companion. If an opaque, attached row at the display edge
still overlaps the document on a second read, undo the admission and
explain why. Ignore unrelated windows, hidden strips and rows that
catch up. There is no new timer, drag or warm selection work. This
check covers initial placement. A row an app creates later, or a
third-party launch that ignores the inset, may still overlap.

On a real desktop with Notes, Accessibility reported zero windows from
the full-screen Space even though its main and focused window IDs both
matched the one ordered-in document. For an explicit loan only, try
that exact standard window when the list is empty. A failed list read,
disagreeing IDs or another document still stops entry. The single-Space
full-screen card offers Open in Margin. Windowed mode keeps Show on Desktop.

Closing the temporary companion is asynchronous. After reversing a
loan, wait for the same single tile or a verified desktop return, as
on normal removal. Never send an exit to a split pair. On the signed
build, Notes pinned its row when borrowed. The original window returned
to desktop 1 at (1065, 30), 1495 × 974, and the temporary Space was
gone. Starting Notes from Margin placed both the document and its
52-point controls at y = 40. The pointer at y = 66 reached the controls.
