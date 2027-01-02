# An app's open and close never show the Desktop or a white frame (`feat/arcadia-library`, 2026-12-20)

Three flickers seen on the real Mac on 2026-12-20, each recorded and stepped through frame by frame.

## The white frame at an app's first open

Contacts' first open showed one white frame across the whole screen (02:0x, frame 94 of the recording). The screen's
cover had gone up over the transitions with Margin's page lent to it, and the freeze under it was let go 4 ms later.
That was before the cover and its lent page were on the screen, while Margin's own window had already lost its page.

- The freeze under the cover is now let go only once the cover is on the screen (`HostEngine.revealUnderCover`).
  That means two frames at least since it went up, and the page lent to it has said it drew the state pushed at the
  lend (`MarginWindowController.lentDrawn`, from `drawnMark` and `drawnThrough`).
- It is let go after 0.3 s at most, and is called off if the cover or the holds go first.
- Without a freeze under it (an app reopened under the cover, a member's close), the same white showed for two frames:
  the page was lent to the cover in the same moment the cover was ordered in, so Margin's window was seen with no page
  in it before the cover's first frame (Calendar, 02:48:34 and 02:50:35). The page is now lent only once the cover has
  been up for two frames (`MarginWindows.lendWhenUp`). Until then the cover shows its picture, and a freeze under it
  waits for the lend as well.

## A member's close showed ~1.6 s of the Desktop

Closing Contacts' row showed black, the Desktop with its windows, Contacts' window shrinking out of full screen, a flat
green frame and black again, before Margin's next page. Its way out of Margin's Space (`releaseDirect`: detached to a
spare Space, its exit from full screen, its app's activation taking the display to the Desktop, `stayCurrent` bringing
Margin's Space back) ran with nothing holding the screen.

- Now, while Margin's Space is the one showing, the member's hole is closed first and its page is drawn without it
  (`holdForGroupExit`).
- Then the screen's cover goes up over the transitions, on the screen before anything moves. With no cover in its own
  Space, or another member's hole still open (a split's pane), the freeze holds the screen instead.
- The row is closed in the session already, so a hole closed early never hides anything still open.

## A fixed-size app (Calculator) jumped to the Desktop and was left outside Margin

On 27.3 macOS keeps a window that can't go full screen out of Margin's full-screen Space, whether it is assigned there
or not. A second try after activating the app (`finishChooser`) only made the Dock switch to the Desktop, seen once the
freeze ran out. The launch was then kept or forgotten with its window on that Desktop, and the next open said "already
open outside Margin".

- On the single Space's route that activation is no longer made. A chooser's replacement window is still waited for.
- When the window stays on its Desktop, the launch Margin started is quit as the open fails (`launchAdrift`), with the
  existing checks for questions and other windows. It is never started again with its Dock icon (`assignRefused`).
- This applies to fixed-size windows only. A resizable document whose placement fails stays Margin's, as before.

Tests: `host-tests.swift` covers the member's close under the cover and under the freeze, and Calculator's refused
placement. The fixed chooser's grouped case now expects no activation and the app quit.
