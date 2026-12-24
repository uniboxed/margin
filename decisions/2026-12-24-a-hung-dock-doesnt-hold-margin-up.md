# A hung Dock doesn't hold Margin's window up (`feat/windowed-trial`, 2026-12-24)

**Found** in Tirth's log of 07:25:54: Margin's window took 15 s to come. A display had just gone, and macOS's Dock hung as it
went. Margin asked it two things as it opened (whether it hides, and to hide), and each call waited 6 s on the main thread before
it gave up. Played again with the Dock stopped (`SIGSTOP`) for 8 s. The asks for Mission Control go to the Dock too: they waited in
its line and all came once it went on, and the last one left Mission Control open.

**Decided:**

- The Dock's two calls are asked off the main thread (`DesktopLook.line`). Their public stand-ins need the main thread and stay there.
- Mission Control isn't asked for while the Dock doesn't answer (`DesktopCalls.dockAnswers`, 0.8 s at most, by Accessibility).
  Margin's window then opens on the Desktop shown, and no failed try is counted.
- It gets its own Desktop as soon as the Dock answers again (`afterHang`, a minute at most) if the person is still in Margin, or as
  Margin's icon is clicked (`missed`).

**Over an app's full screen** (a link opened from one, as that morning) Margin's windows are on that app's Space until then. Shown
its new Desktop first, macOS went back there after them, or left the page's window on no stage, not to be seen. So:

- what's open goes on the new Desktop before that is shown (`sends`, `heading`), a second after the Dock answers: macOS's own way
  to another Space waited in its line too;
- a window that's on Margin's Desktop and not on the screen after 0.7 s of asking is hidden and shown once (`offStage`).

**Measured** with the Dock stopped for 8 s: Margin's window after 1.5 s (15 s before), its Desktop 0.3 s after the Dock went on, no
Mission Control left open. Quitting still asks the Dock on the main thread: Margin mustn't be gone before the Dock is given back. It waits for what was
asked off it first: a hiding still in that line came after the Dock was given back, and it stayed hidden with Margin gone (once,
in Margin Trial). Quit 12 times as its Desktop came in, the Dock was back each time.
