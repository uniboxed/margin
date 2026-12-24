# A hosted app's window can't be dragged at all (`feat/arcadia-library`, 2026-12-23)

Tirth, 2026-12-23: "i am able to drag the apps from its place and it's showing it's buttons until the drag is over and when
the drag is over it goes back to its normal position but i shouldn't be able to drag the apps at all". Supersedes "It stays
where Margin puts it" in `2026-12-22-windowed-apps-stay-put.md`, which put a window back once the button was let go.

A window only ever moves by the pull after a press, never by the press itself. So the press tap (`PaneClickTap.swift`) lets
every press in a hosted window go on at once, as it came, and minds the pull (`StayPut.swift`):

- **In a title bar** Accessibility says what's under the pointer, asked beside the press. A slider, a field, a tab, a menu
  or the document's icon takes its pull. The title, the empty title bar and what's empty in a toolbar get none of it, from
  the first point on.
- **Anywhere else** only the window can tell: one that moves by its background, a title bar an app draws itself, a page's
  `app-region`. The pull's first step goes on as one of 2 pt and the window's bounds are looked at. If they changed (1 or
  2 pt, 4 to 14 ms later) the pull was the window's: it's put back and nothing more of that pull goes on. If not, it's
  something in the app (text, a map, a row), and the pull goes on from where the pointer is, one frame late, once. A bar an
  app draws itself can follow only a longer pull, so there three more steps are tried.
- **While the button is down** the bounds are looked at still. A window that goes later is put back too, and that app is
  given more time from then on (`MarginWindowHabits`).

Its corners, which size it, are held by their place, and a second click in its title bar (zoom, fill or minimize, as set)
isn't passed on. Nothing is posted or copied, and the pointer waits for no busy app: 25 ms at most, in a title bar only.

**Measured:** HostsMachine, Dictionary, Books, TextEdit, Font Book: 0 pt in every pull. Maps: 2 pt in 2 or 3 of 16 steps, put
back in the next frame. ChatGPT: 2 pt at most in its first second, 0 later. Text, sliders, pop-up menus, double and triple
clicks and Maps' own panning work as before.

**Tried and of no use on 27.3:** another event number on the pull than on the press, which is said to keep a window where it
is. It moved all the same, and a drawing view got nothing of the pull.
