# Check native focus at the point of use and finish app closes in the background (`feat/arcadia-library`, 2026-12-16)

Continue [direct selection between occupied Spaces](2026-12-16-native-document-switches.md).
The [single-Space experiments](../tools/hosting-lab/README.md#three-through-five-full-height-documents-2026-12-16)
still fail on independent exit. Assigning a regular Dock app before it created its
first window also failed the membership check. Keep the extra Mission Control
entries for now. No Dock preferences, extra permissions or per-app renderers.

On a warm switch, reuse the fitted layout only when the reservation, live frame,
Space, shell and document still agree. Read the origin and destination together
immediately before selecting a Space, including during rollback. Check the same
launch, document, tile, front Space and owner on the Accessibility queue before
changing focus. Recheck the outgoing app for a sheet after the controls arrive.
An outgoing prompt can require returning to the previous app. A user's later
Space selection always takes precedence over that return.

In one five-app run, the launch identity check failed during a selection and
matched on the next read. The trace could not distinguish a missing record
from a conflicting one. For selection and focus only, allow one immediate
fresh lookup if the record or its time is missing. Always reject an explicitly
different launch. Keep the existing stricter checks for closing and recovery.
An experiment bringing the destination forward before its panel was ready
did not meet the latency target. Keep focus after attachment.

WindowServer sometimes reports the raised parent's layer for a newly attached
background or omits the window altogether on the first frame. Keep it transparent
until it is confirmed below the apps. For a missing result, check once more after
one refresh. If it is still too high after a level correction, detach it and retry
at the next ordinary synchronization. Three unsafe readings at separate syncs
disable it for that window. A successful check clears the count.

The interface can move between panels while its destination Space is still
arriving. Wait for a WebKit drawing acknowledgement only while the web view
belongs to the visible, unoccluded panel on the active Space. Retain its pending
layout for the next visible frame. This avoids waiting out the 250 ms deadline
on a hidden panel. The screen check verifies the active display against the
shell frame and checks both documents again just before selecting a Space.

An app can restore straight into its own full-screen Space with a sheet attached
to its first window. Check the actual document for a question before admission.
Only wait while the same launch and window are in front and the request still
stands. Leave the app with the person if the question remains. Reuse a restored
Space only after verifying an exclusive launch, one document, an unreserved
tile and matching display. Never transfer that tile on failed admission.

When a tab closes, an extra full-display window can persist briefly after native
full screen ends. Check for a sheet again after reading the window list. When
only that extra surface is in doubt, let the next tab proceed before waiting for
it to disappear. Keep the original window intact throughout. Verify the same
pending close, launch, sole document and desktop again before asking the app to
quit. On uncertainty, cancel only this quit and finish returning any other parked
windows still owned by the close. A changed owner ends the operation.

Three isolated five-app runs completed 72 selections and three background
closes. An earlier run stopped on admission of the fourth app. In the signed
three-app check, 31 checks passed including following a system Space selection
and closing the parked middle app. The seven warm selections took 94–163 ms to
report the document shown. This excludes final focus and paint.

In an isolated launch check on 27.3, Weather, Books and Games shared one
Margin session with six verified switches at full page height. Books took
longer than the check allowed to finish quitting and then exited normally.
Music needed the Dock fallback on the verified launch. GitHub Desktop opened
after matching the app's startup environment. A restored sheet in TV led to
the document check above. Its prompt was left alone. The new admission and
refusal cases are covered in the stand-in world. These checks do not establish
the 99 ms target, CPU or memory budgets, or support on other system builds.
