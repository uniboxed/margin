# Only a window whose own keys are in Safari's address field has its page given them, the tries never start over mid back-and-forth, a clear strip is no toolbar out, and a split restore keeps one loader up (`feat/arcadia-library`, 2026-12-20)

Two kinds of flicker in the real log of 2026-12-19.

**A. Two split panes took the keys from each other at ~30 Hz** (22:56:21 for 28.8 s and 23:38:24 for 48.1 s: 1,961
notes "its keys in Safari's address field … its page given them (try 1)", pane1 and pane2 every ~33 ms, Margin's window
lifted to level 9 and the toolbar's bar on and off with it). Confirmed in the code:

- `app/shared/core/src/host/chrome.rs` `decide` gave a window's page the keys for `Focus::Elsewhere && toolbar_out` as
  well as `Focus::Address`. `Elsewhere` means another window of the same Safari is key (SafariChrome.swift `focus`:
  the focused element's window isn't this one). So the pane that wasn't key, with a strip read as its toolbar out, had
  its page given the keys.
- That made its window key (`HostEngine.chromeLookNow`). `focusWithoutRaise(before)` tried to give the keys back to the
  pane that had them, but when that lost its race with Safari's own move, the other pane was now the one reading
  `elsewhere`, and so on.
- `chromeApply` reset the try count whenever a read wasn't `address`/`elsewhere`. The newly key pane read `page`, so its
  count went back to 0 every cycle and `FOCUS_TRIES` was never reached.
- The strip was a clear one: "OUT over its window by 32 pt … alpha 0.00". `toolbarOut` didn't look at alpha.

Decided:

- Only `Focus::Address` gives a page the keys: the window's own first responder read in its address field, so it is its
  app's key window. `Elsewhere` never does, whatever its toolbar does. A non-key window's toolbar out is covered by the
  bar as one down for a reason not known, as before.
- The count starts over only once the keys have been read out of the address field for `FOCUS_TRY_HOLD` (2 s) on end
  (`Facts::out_for`, `Chrome::tries_reset`; the engine keeps `chromeOutAt`). A read of the page between two of the
  field's never resets it, so keys going back and forth run the tries out after 3. Once given up with the keys left in
  the field (a person typing there), they're never taken again. A later accidental click, after the keys were out for
  2 s, is tried again at once.
  - Tried first: "no reset within 2 s of a try". That still gave 3 tries every ~2.2 s under a steady back-and-forth.
- A strip with alpha 0 is never a toolbar out (`toolbarOut`, `toolbarOver`): nothing of it shows.

Tests:

- Rust (`chrome.rs`): two panes played as the platform plays them (the hand-back losing its race) never give the keys;
  keys alternating every 33 ms for 3,000 reads give exactly `FOCUS_TRIES`, none while given up, one more after a 2 s
  gap; the JSON round trip.
- Swift (`pane-tile-tests.swift` "pane keys"): two Safari pane tiles in full screen on the stand-in, Safari's key window
  following focus and the hand-back losing (`FakeHostWorld.keyFollowsFocus`, `handBackTakes`, `keyReads`). The other
  pane's page is never given the keys. Each strip's bar is said once, never on and off. A clear strip draws nothing.
  - On the old engine and core this gave `[52, 50, 52, 50]`.
- Swift (`chrome-tests.swift` I): back and forth on one window gives 3 tries (30 on the old code), and a later one gives
  one more. D and G now let 2.5 s pass before their own run, as a person's later click would.

**B. The loader blinked off and on in split restores.** In 25 of 30 restores the log had "Margin's window 1: loading
done" then "loading an app in the page area" 0–36 ms later. `HostEngine.applyLayout` opens a split's not-yet-open main
alone first (`openNow`, its `defer { say(loading: nil) }`), before `layOut` sets `loadingHeld` for the panes. So
"done" was sent between main's open and its panes'. The page's loader fades out over 120 ms (`render.ts`
`m-page-loader[m-default]`) and comes back at once, so a frame can show the gap.

Decided:

- In the engine: a new `loadingKept` from main's open alone to the layout's announce (or `applyLayout`'s end, if the
  layout breaks off before it), checked by `say(loading:)` alone.
  - Not `loadingHeld`: that one also holds a reveal's `tellHosted`/`.revealed`, which main's lone show must still do.
- The page side is unchanged (no debounce).
- Swift test (host-tests, "split laid out before its main is open"): the `loading` callbacks are `main`, then the pane,
  with one `nil` at the end. The old code gave `[main, nil, pane, nil]`.

Left: a toolbar that fades in from alpha 0 is caught a read later than before, never missed. Any other path that says
done and then loading again within a frame isn't smoothed on the page. None was seen in this log.
