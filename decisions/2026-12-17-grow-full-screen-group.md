# Grow a full-screen group as documents arrive (`feat/arcadia-library`, 2026-12-17)

Supersedes the fixed trial count in [group input and drag](2026-12-17-group-input-and-drag.md)
and [resize on selection](2026-12-16-resize-on-selection.md). Keep the
signed trial opt-in on arm64 26C62. A sixth document previously went to
ordinary placement even when the display had room. In the local log,
Notes stopped 103 points short and two other launches failed placement.

Use the existing two slots for the shell and the first document. Before
a transfer, check the page geometry with the shared one-point layout.
Request one extra slot only when needed. Verify the server's capacity,
the original group, the incoming launch and membership before using it.
Keep spare slots until the last guest leaves, then restore the pair.
An unknown owner, changed configuration, rejected write or impossible
layout still stops admission. There is no fixed product count. Every
hosted app still has its own process and native window.

An isolated macOS 27.3 test display admitted 30 separate disposable
AppKit processes, growing the capacity one slot at a time. It ended
with one full-screen Space, one desktop and 30 matching 1132 by 850
document frames. Both physical display selections and the active
display matched their starting values after cleanup. That test stopped
before input checks. Exercise 32 documents, reselection, shutdown and
an ignored capacity write in the stand-in host.

The log also showed intermittent missing AX replies during launch,
a parked app that lost focus to Margin during its own activation, and
a wait for a desktop window after its process exited. Retry only the
missing reads on an unchanged launch and keep prompts authoritative.
Leave an already frontmost group member in front when the same shell
selects its item. Check both process exit and retirement of the spare
Space before concluding a departed guest is gone. Drop quit recovery
records only for processes confirmed gone.

Safari acknowledged a new window but its bulk window list yielded no
eligible document for twelve seconds. The log cannot identify the
missing field. On a first owned launch, allow one independent check of
a sole new focused document against the extension frame, Accessibility
and the window server. Refuse a second document or a different frame.
Keep non-finite transient window geometry and opacity out of JSON
without losing the rest of the window list. Retest with real browsers,
real multi-document apps, prompts and both performance gates before
wider rollout.
