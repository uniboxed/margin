# A hosted app's other windows minimized, its own toolbar left with it, a replaced member re-admitted (`fix/route27-windows`, 2026-12-18)

Follows `decisions/2026-12-18-remove-route-before-27.md`. Its "Seen while porting, not changed" list had a group,
"Windows not taken or not placed". This record covers that group, plus the window that nothing can raise from the
"Panes, cards and sizes" group.

## Leftovers and twins are minimized

**What was wrong.** On macOS 27 the reconciler still asked "park leftover", but `apply` did nothing with it. Before 27
a parked window went into a private Space, and that route is gone. So a restored second window or a twin stayed on
screen in Margin's Space, over Margin's page.

**The ways looked at, on 27.3 (26C62):**

| Way | Why not, or why |
| --- | --- |
| Process placement (`SLSProcessAssignToSpace`) | It moves every ordinary window of the process, the hosted one too. A member's app isn't assigned at all. Tried: assigning a process to a Desktop moved its ordinary window and left its full-screen window where it was. |
| A private Space, or another Space Margin owns | No window-move call is left (`decisions/2026-12-18-remove-route-before-27.md`). Process assignment is all of the process or nothing. |
| Closing it | The core already closes a leftover when that's harmless (`closable`). Any other close could lose the person's work. |
| Hiding its app | Hides the hosted window too. |
| **Minimizing it** (Accessibility's `AXMinimized`, as the yellow button does) | Works on one window. Tried: an accessory app's window, placed by process assignment in another app's full-screen Space, minimized from another process. It went off screen, and the window server still listed it in that Space. Restored, it came back on screen in the same Space. |

**Decision.**

- "Park leftover" minimizes the window. "Close leftover" minimizes it too when its close button wasn't pressed. When
  its app is asking about unsaved work, it's left alone so the question stays in sight.
- The minimize is checked by Accessibility's own reading, for up to `closeWait`. On this Mac, with Stage Manager on,
  the set answered success for an inactive app's window on a Desktop, and the window stayed in the stage strip.
- A window that doesn't minimize is left as it is. That includes a borderless strip, whose `AXMinimized` can't be set.
  It's said once and never asked again.
- A window Margin minimized that is on screen again a second later is left to the person, said once. They brought it
  back from the Dock, or its app did.
- When the row closes (the close run's `releaseOthers`), each window Margin minimized is restored where it is. One still
  in Margin's Space is left in the Dock instead, because it would come back over Margin's page. An app that quits
  forgets them.
- `HostEngine` filters out the windows it minimized or left from the situation. The core's rules are unchanged.

## A member's full-screen toolbar is its own on 27

**What was wrong.** The stand-in drew a Mail-style 88-pt strip across the display's top, in the current Space. That is
where it was before 27. On 27 the engine didn't see it as the member's toolbar and asked "park strip" at every poll.
Each ask did nothing, so three came within 5 s, the loop guard tripped, and the app went to window mode, again and
again.

**What 27 does.** Margin's log on the real Mac, 2026-12-18, shows every member's full-screen toolbar window at its own
tile. It sits at the window's x and width, at its top, in Margin's Space:

- Freeform: 1402×52
- Calendar: 680×52 and 680×32
- TextEdit: 1402×68
- Notes: 1402×52
- VS Code: 1402×32

The engine already treats a strip like that as the window's own (`ownToolbar`: same Spaces, `toolbar_of`), and the
window server groups it with its window.

**Decision.** No engine change for a member's own toolbar. It's left with its window, as the task asked when it's normal.

- The stand-in now plays 27 (`FakeHostWorld.stripHost`). A full-screen window's strip lies across its window's top
  band, at its width, in its Spaces. It's shown with the window and grouped with it.
- A lingering strip is frozen where it was when its window left full screen, and is no longer the window's.
- Chameleon's `strip=fullscreen|linger` does the same on the real screen. It's a child window of its main window (full
  screen auxiliary) at its top band. On `linger` it's detached and left where it is.
- A strip that really is stray (left after a backed-out full screen, or an app's own borderless window) is tried once,
  with a minimize. It has no minimize button, so it's then left as it is and the loop guard never sees it again. The
  existing back-out step ("asked out of full screen once more") still removes a lingering one.

## A replaced member is admitted again in its place

**What was wrong.** A member's app closed its window and made another. `adopt` asked the old member to return to its
Desktop (`returnDirect`/`leaveGroup`). Its window was gone, so `memberIntact` was false and the return was refused.
Three refusals tripped the loop guard, and the app was lost to window mode. The stand-in's tile-window map is stale
there, so the old guard (`tileWindow(tile) == old`) passed.

**Decision.** `adopt` asks for a return only when the old window is still the tile's window and is still in that Space.
Otherwise the membership ends as a closed window's does (`forgetMember`): the tile goes, or with three tiles or more it
stays buried as the window server's placeholder. `placeProcess` then admits the new window into the group by the Dock's
add-tile. The window isn't framed again, and the line says "(a member of the single Space)".

- The stand-in gains `serverPlaceholders`, a placeholder owned by no app in a Space of three tiles or more, as 27.3 has
  it.
- A test replaces the window every 4 s with that on. Each new window is adopted into the group, and each old tile is
  kept as a placeholder.
- Each replacement leaves one more placeholder tile, because nothing on 27.3 removes one
  (`decisions/2026-12-18-placeholder-tiles.md`). An app that replaces its window many times grows Margin's Space that
  way.

## A dashboard's successor is borrowed

**What was wrong.** A dashboard app's real window comes from a successor process its agent starts. That process isn't
Margin's launch, so placement found "no recorded launch" and declined it.

**Decision.** The successor's one window is lent, as Open in Margin lends one (`host.borrowed`). It becomes a tile of
its own in the single Space, by the Dock's add-tile. Its process is never assigned and never quit.

- A successor whose window can't go full screen is still declined. Window mode would assign the whole process, and that
  is never done to a process Margin didn't start.
- The host test now runs in a group world and expects the window shown, as a member, with no assignment.

## A window that nothing can raise: not changed

**What was looked at.** Before 27 the last way to front a window was a move out to a private Space and back. That move
is gone. Tried on 27.3 with a test app's window kept out of Accessibility's list, behind its app's other window and
behind another app's:

- `_SLPSSetFrontProcessWithOptions` with that window's number, plus the make-key records (as `PanesActive.makeFront`
  sends them), made its app the front one and left every window where it was.
- Assigning its process to the Space it's already in changed nothing.

**Outcome.** On 27, only Accessibility's raise, or the app's own focus (Safari's copy, `hostFocusWindow`), orders
another app's window. Both are already tried, and the engine says when the window is still not in front.

A window that Accessibility doesn't list can't be framed in window mode either. So on 27 that case shows up as a
placement that waits or fails, not as a placed window left behind. The stand-in showed this when a card window was
listed late. A wait for the listing was written and taken out again: the stand-in never reached it, and Margin's real
log of the last two days has no "still not in front" line. It needs a real case to work from.

## The desired state

- A minimized window is in the Dock and in no Space's view, so it isn't a leftover (`BehaviourWindow.minimized`).
  - The stand-in reads it from its world.
  - The suite reads it from the copy's own log (`didMiniaturize`/`didDeminiaturize`, `minimizedWindows`).
- The behaviour scenarios `restore-normal`, `replacesWindow-twin`, `strip`, `replacesWindow-every` and
  `replacesWindow-startup` are played again. None is a route gap now.
