# A Safari profile woken while Safari is hosted in full screen opens its window on the Desktop (`fix/woken-windows-out-of-sight`, 2026-12-10)

**Seen** (on the real screen, 2026-12-10):
1. **A swipe through a space whose Safari profile had no window** (19:44:33; reproduced at 20:21:00 and 20:24:39):
   - Safari's menu was pressed to wake that profile. The window it opened came up in Margin's Space and was parked as
     it was listed.
   - About 250 ms later Safari took that window into full screen, in a Space of its own. Margin's Space holds Safari's
     tiles, so Safari treats a new window there as one opened in full screen.
   - macOS slid to that Space, showing Safari's Start Page. Destroying that Space mid-slide left the display on the
     Desktop while the current-Space read still said Margin's.
   - The page shown was then taken for one off screen and placed again. The switch took 4.4 s.
2. **A pick with Contacts in front** (19:44:41, and recorded at 20:33:34): the same slide, Start Page, Desktop and back,
   3.5 s to the page.
   - Separately, Safari's new window for the page came up in a Space of its own without the freeze, because a window
     was treated as born in full screen only with Safari in front. macOS slid to it for ~0.1 s.
3. **Margin made the active app before the press was refused** while Safari was active (macOS's cooperative
   activation: "Safari still active after 500 ms").
4. **A launch, once in three** (18:51:30): the launch's preparation found no Safari in LaunchServices' list 3.5 s
   after Margin started it, though its process ran and its copies had linked. It asked for another and was refused, so
   the page came ~3 s later.
5. **A screen cover asked during a swipe** (20:45:26, 20:53:54): 1.04 s passed between the new window's ask and the
   cover's refusal, which comes after a picture of Margin's windows is taken. The picture was refused because a hosted
   window showed through. Whether the picture itself took that time isn't measured yet.

**Decided:**
1. **The wake press goes on the Desktop** (HostEngine `pressAway`, used by SafariWaker). When one of Safari's windows is
   hosted in full screen, the menu is pressed under the freeze with the Desktop of Margin's display current. There the
   window comes as a window and stays one, as for a copy's ask (`frontBeforeAsk`).
   - Its window is waited for and parked as it is listed (1.2 s at most).
   - Then Margin's Space is made current again, and the screen is revealed once the Dock the Desktop brought has left
     the screen. Revealed on the current-Space read alone, the Dock's slide out was seen for ~70 ms.
   - The press is not in the engine's queue, because an open there may be waiting for this very link. The poll is held
     off meanwhile.
   - Measured: 590–634 ms in all (the Desktop current in 5 ms, the window parked 265–331 ms after the press).
2. **A parked woken or start-up window that Safari takes into full screen afterwards is parked again** (`keepParked`),
   and its Space is dropped as a woken window's first one is (`dropWokenSpace`). This is the fallback when the press
   couldn't be made on the Desktop.
3. **A main window asked while one of Safari's windows is hosted in full screen counts as born in full screen**: frozen
   from the ask, Margin's Space kept current, its Space taken by the early path. Safari doesn't have to be in front.
4. **Margin made the active app also takes the window server's front** (`makeMarginFront`, the menu bar's way), as
   well as AppKit's activation.
5. **A Safari that Margin started is reused by its pid** when LaunchServices' list leaves it out (`makeReady`, as
   `appRuns` already did).
6. **No screen-cover picture is taken while a hosted window shows through Margin's page area.** That picture is never
   opaque there, so the answer is the same without the cost. A refused cover now says how long its picture took, so
   the 1.04 s can be placed if it's seen again.

**Result** (recorded on the real screen): the swipe into such a space showed its page 2.1 s after the swipe, the pick
2.06 s. No slide, no Desktop, no Dock, no Start Page, and nothing placed again.

**Not done:** Safari slower than 1.2 s to open the woken window. Margin's Space is made current again first, so the
window may still come in Margin's Space and go into full screen there (see `decisions/follow-ups.md`).
