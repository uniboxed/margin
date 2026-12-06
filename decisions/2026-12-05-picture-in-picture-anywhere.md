# Picture in picture rests anywhere, takes its pinch from any app, and starts as the person leaves Margin (`feat/picture-in-picture`, 2026-12-05)

Tirth, after trying the floating panel (decisions/2026-12-05-picture-in-picture-panel.md): "i can only pin them at 4
places but i should be able to move it to anyplace i want using 2 finger move and also when i do 2 finger
zoomin/zoomout gesture it should get bigger and smaller like arc … and also when i am on the video tab and i move to
another tab using 3 finger swipe gesture it doesn't open pip, it only opens when i go to another tab that doesn't have
video open and it opens pip on margin and then when i 3 finger swipe to another apps, then it opens pip." Design:
docs/PICTURE-IN-PICTURE.md.

## Where it rests

- **Decided:** two fingers move it and it stays exactly where they lift (no glide, no coast: the momentum after the lift
  moves nothing). A drag let go slowly (under 500 pt/s, Margin's number) stays where it's left too; a throw (let go
  faster) still glides on Arc's measured spring to the corner it's thrown to. Wherever it rests it's kept inside its
  display's visible frame (flush with an edge when it's left partly past it); more than a quarter of it past the left
  or right edge still tucks it. A pinch grows it out of its corner when it rests in one (the corner stays put), about
  the fingers when it was left somewhere (and it stays there). Its place is kept for the next one, as Arc keeps
  `LastPiPPosition`: the display (its visible frame; gone: Margin's window's display), the corner or the free place
  (never tucked), and the person's width; in Margin's defaults (`pipPlace`), given to the panel's page in its `hello`.
- **Arc, what's known:** its binary's `WindowPosition` (ARCUI) has three cases, `screen` (a corner, a size, a display:
  his saved one is `{"screen":{"_0":{"topLeft":{}},"_1":[442,249],"_2":0}}`), `offscreen` (stashed) and `absolute` (a
  free place), and a `MovableWindowResizeAnchor`; measured on screen earlier the same day, a throw at about 2,500 pt/s
  glides to a corner (0.42 s, 0.92) and a synthetic two-finger move (no momentum phases) glided back to its corner.
- **Not measured this time:** a two-finger move with real momentum, a drag let go still, a tuck at the edge. The
  evening's session couldn't bring Arc's picture in picture up: Arc's windows weren't on the Space shown (Stage Manager
  on, his desktop), `open -a Arc <a test page>` made a window that never came on screen, and no AppleScript or other
  Automation is allowed. So, per the brief, his words decide where Arc couldn't be read: two fingers rest where they
  leave it; the throw keeps Arc's measured corner.

## The pinch: why his real pinch did nothing

Measured on his Mac (scratchpad `pip2/maglab`: a borderless, non-activating, never-key panel at the floating level as
PipPanel's, a synthetic trackpad magnify posted over it, every way it could arrive logged):

- **With another app in front** (Safari, as with Margin's hosted page in front): the panel's view got nothing, a global
  NSEvent monitor got nothing, a session event tap saw every record. The window server gives a gesture to the app in
  front, not to the window under the pointer (a scroll went to the panel's view, by the pointer, in the same run).
- **With the panel's own app active:** its local monitor saw each magnify, for the panel's window, yet the panel's
  `sendEvent` and its view's `magnify(with:)` were never called; the same panel made key got all of them. AppKit gives a
  magnify to its key window only, and the panel is never key (it mustn't take the keys from the app in front).
- So `PipPanel`'s magnify passing (`pipPinch` from `OverlayWebView.onMagnify`) was right but never reached: the off-screen
  test called the view's `magnify(with:)` itself.
- **Decided:** `PipGestureTap.swift`, a session event tap of the panel's own while it exists, on gesture records only
  (type 29), at their head, on its own thread: a magnify that begins with the pointer over the panel (and the rotate that
  comes with its fingers) is taken from the app in front until it ends, and given to the panel's page as the scale
  since it began. Every other gesture goes on untouched. It needs Accessibility, which Margin has (the press tap's); no
  new grant. Without it, no tap (a listen-only tap from an app with no grant was made but received no gesture record),
  and a pinch reaches it while Margin is the active app through Margin's own events (a local monitor on magnify while
  the pointer is over the panel). Each pinch says once in the log which way it came and which app was in front
  (`picture in picture: a pinch on it, by its tap (the app in front: …)`), so his real pinch shows what happened.
- ⌃ with two fingers still pinches it (the page's own wheel).

## It starts as the person leaves Margin

- **Decided:** the rule is margin-core's (`session/pip.rs` `Presence::seen`): a Margin window's items are seen while
  that window is on a Space shown (visible, not minimized, Margin not hidden) and the app in front is Margin, an app
  Margin hosts, or an app with no Dock icon (a launcher's or a menu bar app's panel over it). A video item that stops
  being seen (another Dock app brought in front, its Space left by a swipe, Mission Control or ⌘-Tab, Margin hidden)
  starts it, as an item picked away does; seen again, it ends ("its item is seen again (back in Margin)"), with no
  second start between (each fact changes the windows seen once). A split's pane with the video still on screen isn't
  a leave; the preview card (a layout over its opener) and the quick window (only opened when Margin isn't in front)
  never start it. One the person asked for (`pip.open`) stays as they come back. Back to Tab while away also brings
  Margin in front (`activate_margin`).
- **The Mac's part** (ShellHostedGlue `reportPresence`, with Margin's keys' own reads: the app in front, a Margin window
  on the Space shown): the facts only, on change, as the `presence` input (`front`: `margin`, `hosted`, `app`, `panel`;
  `shown`: the windows), with a log line each. A test harness says none (every window seen). Windows: not said yet,
  so every window counts as seen there, as before.
- Arc's own option for this (`autoPIPOnAppSwitchDisabled`, on by default) isn't a setting of Margin's: the one setting
  ("Picture in picture when you leave a playing video") covers both.

## Checked on the real Mac (2026-12-05 evening, this branch with the quick window's installed, Safari 27.2)

A local test video opened in Margin by the dev hook, played, then (synthetic input, Finder as "another app"):

- **Leaving Margin starts it:** Finder brought in front (`open -a Finder`): "Picture in picture: … no longer seen: the
  person left Margin's window 1", the panel at the floating level in the bottom right corner (454×255). Margin brought
  in front again: "ended: its item is seen again (back in Margin)", the panel let go of. The next leave opened it at the
  kept place (the top left corner, 636 wide).
- **The pinch from another app:** with Finder in front, a pinch of 1.4 over it: "a pinch on it, by its tap (the app in
  front: com.apple.finder)", the panel 454×255 → 636×358, grown out of its bottom right corner (its right and bottom
  edges kept), Finder still in front.
- **Two fingers:** moved by (-120, -80) it stayed exactly there (746, 534), mid-screen, 1.5 s later; moved past the
  right edge it tucked (28 pt showing), a click brought it out.
- **A drag let go slowly** (600 ms, held 300 ms): exactly where left (moved by -200, -200). **A fast throw** to the left
  (about 3,000 pt/s) tucked it at the left edge (the coast went more than a quarter past it), a click brought it out to
  the top left corner.
- **Not right yet, the frames route (the copy's, not these rules):** Safari's extension background restarted each time
  Margin came back in front in this session and was paused about 8 s at a time while Safari wasn't on screen (the
  copy's "paused 7.6 s (a link check ran late)"). One start drew only its poster for the 4 s watched; later starts, by
  leaving Margin and by picking another item alike, were refused by the copy ("its page didn't start it (no tab)", then
  "(its page didn't)": its page didn't answer). Tirth's own run at 17:19 started four times with none of this. To look
  at on its own: the page's frames and the start reaching Margin while Safari's background is paused or new.
- The test items were removed (`forget test`); `routes.json` holds nothing; no modifier left held.

## Left

- His hands: a real pinch over it with Safari (or any app) in front, a real three-finger swipe away from Margin with a
  video playing and back, and a two-finger move with real momentum.
- Arc's two-finger and slow-drag rest, and its tuck, measured on screen once its picture in picture can be brought up.
- The frames route while Safari's extension background is paused or has just restarted (above).
- A start and an end close together when Margin's own operations move the Space shown for a moment (a Safari profile
  woken through its menu flipped "seen" off and on within 50 ms at a launch): a video playing then would flash its
  panel.
