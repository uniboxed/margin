# Margin opens straight into its window, and Safari's windows open quickly and out of sight (`fix/quick-safari-start`, 2026-12-10)

**Seen:** Tirth: some flickers when a Safari window opens, and slow opens: "it should be able to open safari close to how
fast it would open natively", for a space whose profile has no window yet too. He also wanted no full-screen loader at
start: open the window at once, as when Settings was shown last, and start Safari behind it. Measured on the real
screen:
- Every launch showed "Getting you started" over the whole window until Safari was ready (~3 s).
- Safari's restored Start Page window showed over the page area, over Contacts too.
- A second profile's first window took ~5 s (the slow path), with the Dock sliding in at the end.
- A window born in full screen showed for ~0.5 s.
- With Safari in front, a woken profile's window (from Safari's File › New Window) came up in full screen in its own
  Space. macOS slid to it, and once that Space was destroyed the display stayed black for 1.6 s until the window was
  placed again.

**Decided:**
1. No start screen. A window's last web item waits behind its own loader in the page area while the default browser
   gets ready. The sidebar can be used at once, and another pick ends the wait. When the wait runs past `startupWait`,
   the loader says Safari is slow, as a slow copy's does (`set_copy_slow`). An app or Settings item doesn't wait at all.
2. A profile's main window that isn't being prepared is asked at its item's address (`url` in `newWindow`; http(s)
   only). The extension keeps that one tab as the item's tab (`madeAtPage`), so no Start Page is drawn and no tab is
   made and closed.
3. Each window a Margin-started Safari orders in before Margin asks for one (restored windows, its own) is parked in a
   private Space as it's listed. Parking stops at the first link or the first window ask. The Space is retired when
   its windows have gone, when Safari quits, or when Margin quits.
4. Before the copy's full-screen ask, under the screen cover, the window's app is brought in front and its Desktop made
   current. Safari's full screen then takes the quick path (~1.0–1.4 s, not ~5 s). macOS's switch back is undone to
   Margin's Space rather than to the Desktop, so the Dock slides out under the cover.
5. A main window asked while Safari is in front is held like a card's: frozen from the ask, with Margin's Space kept
   current. It is never seen being born in full screen.
6. With Safari the active app, Margin is made active before Safari's menu is pressed to wake a profile
   (`wakeFrontWait`, 0.5 s at most). The woken window comes as a plain window and is parked as it's listed. The wait
   for a woken profile's window also ends when the restored-window sweep closes it (it used to run its full 1.5 s).

**Measured after (real screen):**
- Launch with an app last: the window and app at once, and Safari's restored window parked, never seen.
- A web item last: the sidebar and the page-area loader, then the page.
- Switching to a profile with a window: 50–60 ms.
- A profile woken with Safari in front: the window and page in ~1.6 s, no black screen.
- A second profile's first window: ~1.0 s.

**Left (native):** macOS's ~0.3 s slide into Margin's full-screen window at launch. Safari's own start and the extension
linking take ~3 s at launch.
