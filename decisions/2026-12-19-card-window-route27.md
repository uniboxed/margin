# The preview card's Safari window is waited into its own full-screen Space and asked out again, and parked by minimizing it (`feat/arcadia-library`, 2026-12-19)

Follows `decisions/2026-12-18-route27-panes.md` ("Cards and panes asked into full screen first").

## Seen

Tirth: the preview card failed ("Could not safely place this app in Margin"). It had never shown on this Mac, whose
macOS 27.3 always takes the single-Space route: 25 tries in the log, every one failed. Each way out of
`placeProcess` after `tryDirect` answered "ordinary" was silent. So each now says why ("window mode placement
declined: …"), and the card was tried on the real screen. Three faults, one behind the other:

- **00:00:20, its own full-screen Space.** Safari's main window is a member of Margin's Space, so Safari opens every
  new window in full screen in a Space of its own. That includes the card's, though it's asked as a normal window.
  Made unfocused (tried at 00:06:57), it still did. The exit then failed in one of two ways:
  - The copy's ask out came 0.3 s after the window was made, while it was still going in, and did nothing.
  - Or, while the new Space slides in, Accessibility doesn't list the window (it lists the current Space's only), so
    `controlledLaunch` didn't read it as Margin's launch and the exit gave up at once.

  Either way: declined, the screen left on Safari's Space or the Desktop.
- **00:04:34, a late ask works.** An Accessibility ask 1.7 s after a new Safari window was made took it out of full
  screen within 0.1 s. Two more tries then showed two more ways the exit was read wrong:
  - **00:13:39:** on its way out, its Spaces read as neither its own nor out for a moment.
  - **00:17:55:** the window server didn't list it at all for a moment.

  Both were taken for gone. At 00:17:55 the window that then reached the Desktop was adopted as Safari's main window,
  and the item's own window was left on the Desktop.
- **00:23:10, closed, the card stayed.** Parked while main (the same Safari) is shown, the card's window was left to
  the extension's ordering (`parkProcess` `sharesPage`). On 27 a window-mode window in Margin's Space is drawn over a
  member whatever the order, so the empty card window stayed over the page.
- **00:28:15, shown again, it failed at once.** Margin had minimized the card's window to park it. Minimized, it
  isn't listed by the window server at all on 27.3, though Accessibility lists it. Its restore checked its owner with
  the window server, so it never asked, and `ownsWindow` failed.

## Decided

- **`leaveOwnSpace` (HostEngine), the exit from a full-screen Space of its own in window mode.** In order:
  - **The way in is waited for:** until Accessibility reads the window in full screen and its launch reads as Margin's
    (`fullScreenWait`, 6 s at most).
  - **Then it's asked out:** first its own way (a Safari copy's window: its copy), then by Accessibility.
  - **The asks:** three rounds at most (`lookWait / 2`, `lookWait / 2`, `lookWait`). A round asks again only while the
    window is still in its own Space. A window between Spaces is waited through.
  - **Given up only when it's gone:** Margin quitting, the host replaced, its launch changed, or its window another
    process's. An unlisted window is no sign.
  - **Said:** the time to settle, the ask that took, or why not.
- **A window-mode window parked while another window of its app is shown (on 27): minimized** (`minimizeParked`), as
  a leftover is (`decisions/2026-12-18-route27-windows.md`). Restored first at its next placement (`restoreParked`),
  found by Accessibility and waited for until the window server lists it as its app's again. One that doesn't
  minimize is left where it is, as before, and it's said.

## Checks

- **Host:** a `session1405Tests` block. The fake copy can open its window in full screen (`opensFullScreen`) and
  leave asks out not taken (`ignoresExits`). In the fake a minimized window reads as unlisted. Safari main is a member;
  the card:
  - opens in its own full-screen Space;
  - the copy's ask out isn't taken, so it's asked again by Accessibility ("at ask 2");
  - it's shown in window mode in Margin's Space, with main still a member;
  - closed, it's parked and minimized;
  - shown again, it's the same window, restored into Margin's Space.
- **The real Mac, 00:33, open, Esc, open, Esc:**
  - first shown in 2081 ms (settled in 385 ms);
  - closed: minimized, the page clean;
  - shown again by restore in 635 ms;
  - closed again: minimized.

## Left open

- **The first show takes about 2 s, and it shows.** Safari's new window goes into its own Space, then onto the
  Desktop (menu bar and Dock in sight), then into Margin's Space. Keeping Safari from opening it full screen at all
  would end this. Neither a normal ask nor an unfocused one does.
- **The card shows Safari's own toolbar** (traffic lights, profile, address field) under Margin's card header. It's a
  normal window now, where before 27 it was a full-screen tile with its toolbar hidden.
- **The minimized card window shows in the Dock** while Safari is regular (it becomes regular as the card is
  activated).
- **Panes** (a split's window-mode windows) are made the same way and should take the same exit. None has been tried
  on this Mac yet.
