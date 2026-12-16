# Verify surviving windows after a full-screen app exits (`feat/arcadia-library`, 2026-12-16)

Continue the [earlier release experiment](2026-12-16-native-focus-and-close.md)
in the [disposable hosting lab](../tools/hosting-lab/README.md#five-documents-with-verified-removal).
Keep the release path on occupied Spaces. The alternative uses private behavior
observed on arm64 26C62. It is not a general AppKit contract.

A group can hold five full-height app documents and a small base. A warm
selection changes focus and keeps the same Space. For a dead document,
verify the placeholder, put the selected document first and the base second,
and move the dead slot to an inactive helper in one transaction. Require
observed removal. An early teardown left a test Space behind, which was
verified and removed. A method returning success is insufficient.

Exercise an independent close, background and foreground process loss, a
cancelled sheet and loss of the process that owns the base. Recover the base
by exchanging it with a new one. Rebuild ownership from live launch and
window identities and a saved checkpoint, discarding all cached AX elements
and shared presentation state. The supervisor stays alive. Four runs
completed 180 selections, with one directed key above 99 ms. Those timings
exclude admission, paint and the Margin interface.

Keep the selected guest first during release. Exchange a live departing app
with a temporary window in an inactive Space, then request full-screen exit
only for the isolated app. A separate process for the temporary window lets
its exit use the verified placeholder path. Four returned apps remained
alive in their original desktop frames. Closing both temporary windows in
the same process had interrupted keyboard and pointer input.

The three runs with persistent controls and 300 ms stability checks completed
138 selections. The slowest directed key took 79.39 ms. Rebuild prompt
references before the first recovered switch. When a close is delayed, use
the shared coordinator to recheck the ticket for the selection being
protected and both admission generations before changing the group. A new
selection, including a pending one, must invalidate the plan.

With these checks, all four live returns passed again. The test left the
correct Spaces selected but changed which display was active. Restore it
separately and require the lab to detect a mismatch.

Mission Control's actual Spaces row on the test display contained two
thumbnails, the desktop and one full-screen group, with all five apps open.
Check display restoration again after the supervisor exits. A late active
display change was missed by the final in-process check.

With the external comparison in place, the owner-loss rerun passed all
47 selections, including one for every recovered document. Both physical
displays retained their original Spaces, selection and active display.
This checks the revised teardown for owner loss. It does not repeat the
overview case.

Run the bundled page in a single nonactivating panel over the five
documents. Its layout asked for 40 points above the document, two fewer
than the previous input fixture. Use the actual page's layout to check
the reservations and verify the selected row and app address together.
On 26C62, all 42 selections with the revised readiness checks finished
within 99 ms for both the WebKit acknowledgement and the directed key.
Neither measures the first visible pixel. Establishing the group and
releasing even a closed document still take seconds. The test supplies
state and checks hit targets separately. It does not verify real clicks.

Run the display fixture separately from the other suites. During overlapping
runs the app test lost its page layout on return to Safari and saw an opaque
loader. All 464 app checks passed on the original displays. A WebKit pull
test observed the reload but missed the trigger message. It passed alone.
These reruns do not establish what caused the failures.

Keep the experiment outside the installed app. Confirm display loss, app
and supervisor crashes during admission and release, overview contents
during transitions, actual input, and the speed of the signed interface
before using this path with people's documents.
