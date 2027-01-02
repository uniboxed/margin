# Stage third-party launches and identify a restored document (`feat/arcadia-library`, 2026-12-17)

The launch log recorded a terminal activating its desktop before the
window selection finished. In a separate launch Margin chose window
87743 while the application restored 87742 into its own full-screen
Space. The chosen window disappeared and placing it failed.

For a new third-party app in a single full-screen group, request a
hidden, nonactivating launch. Let the first available window start
placement immediately. If the app makes no window while hidden, use
the existing bounded unhide and activation path. Keep the system app,
embedded dashboard and browser launch conventions. Do not send
AppKit command-line defaults to an arbitrary executable.

Before moving an uncertain first window, check the same process for
a single restored tile on the shell display. Recheck identity and
prompts, then use the existing restored-document checks. Do not
admit an ambiguous restoration or change a borrowed window. No
new work runs on a warm selection, resize or idle poll. LaunchServices
hiding is a request. A process can still activate itself or require
interaction before its document exists.

The signed check admitted both GitHub Desktop and Warp. During a
restoration the first window could vanish at the initial reopen gate.
Skip that reopen when we have already seen a window. Keep the bounded
recovery ladder. Give a windowless process time to react to unhide
before requesting a reopen. The terminal took 2.05 seconds to place,
longer than the system freeze. Use the existing cover of Margin's own
opaque windows on the selected display for these launches, starting
with the first candidate. Release before waiting on a prompt and on
every exit. Never capture another process or extend the system freeze.

On the final signed build, the cover was up before each display change.
Warp and GitHub Desktop joined the same Space. A warm return to Warp
took 55 ms. The cover took 79 and 124 ms to prepare respectively.
The logs measure placement and ordering only, not every displayed frame.

Separate shutdown observation on the earlier build with six hosts:
the App Store left a full-screen Space with a Window Server placeholder
after its process exited. The Space was inactive and Mission Control
offered only a switch action. Keep this separate from selecting a
launch document. Never destroy a Space based only on a missing PID.
