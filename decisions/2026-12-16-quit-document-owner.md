# Verify a returning native document on shutdown (`feat/arcadia-library`, 2026-12-16)

The three-app idle check on macOS 27.3 passed its CPU check but left the
middle app running. Margin reported a possible separate document. The
fixture's only document was still leaving full screen when the close ran.
In the stand-in, a missing owner immediately after the exit request kept the
original Space recorded on the host. That prevented the existing exit-surface
check from establishing that the extra window had gone.

Only during Margin's quit, after a successful native exit request for its
own launch, allow the single-window owner lookup to recover within the
existing close wait (600 ms by default). A conflicting owner stops the
request immediately. Following a gap, require the same host, launch and
window, one desktop, one eligible document and no prompt. Retain the
second-document check. Leave uncertain apps running. Other hosts finish
concurrently. No wait runs on normal selection or on a tab's close.

The simulated three-app quit failed before the fix. Cases cover recovery,
no recovery, a conflicting owner, PID reuse, a new document and a prompt.
The signed rerun exercised recovery for the middle app and all three quit.
Both displays returned to their starting Spaces. The main process measured
0.39% of one core and 53 MiB during the 60-second three-app idle sample.
The final run also observed the owner return and all three quit. It measured
0.40% and 42 MiB with three hosted. The empty-window sample missed the 0.5%
target once (0.69% after 0.07% and 0.06%). No repeated host operation
appeared in the log during the sample. These numbers exclude guests, web
content and WindowServer. They do not establish a performance improvement.
