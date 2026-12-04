# The Mac: a window the person closes while Margin places it again closes its item, as a shown one's (`fix/mac-was-shown`, 2026-12-04)

- **Found in the stand-in, failing first** (closed-while-placed-tests.swift): all six of HostEngine's re-placements of
  an already-shown host (its phase `preparing` again: its window left full screen by itself; placed again out of full
  screen first; in no Space and not put back by a move; back in Margin's Space but not at its frame; in place but off
  screen after its app was brought forward; still off screen after Margin's Space was made current again). The person
  closes its window at the re-placement's first call. The poll is held off while an operation runs, so it never saw the
  host `preparing`. The re-placement's own failure decided instead: its full screen refused (3 s), fallen back to window
  mode, that failed too, parked (`failed` + `unshown`), then the poll read "gone while parked → reopen at its next show".
  Its item stayed with no page and the next pick reopened the app. That breaks Tirth's rule (2026-11-17): a window the
  person closes closes its item, it's never reopened. 11 of the 12 checks failed. The one that passed was a
  replacement window adopted later by the parked host's own rule, by luck.
- **The rule is the core's** (host/model/watch.rs). `HostState::was_shown` is derived from the phase alone: set when
  shown, kept while placed again, cleared when parked, read-only as `Field::WasShown` (22). `poll_gone` treats a
  `preparing` host that was shown as the one shown: marked gone and its phase shown again, so what's visible, what the
  reconciler wants of it, its adoption and its item's close all read it as a shown host whose window went. A first open,
  or a show from parked, is still "gone as any". `gone_while_placed` is the same rule, asked when a placing's step fails
  with its window not reading. One read is enough there because the failed step read it too.
- **The Mac's Swift is mechanism.** `fallBack` and `giveUp` ask the core first (`closedWhilePlaced`). If the core takes
  it as the person's close, nothing is backed out, parked or unshown, and the host goes back into `shown` if its
  placing had taken it out. The reconciler then runs its existing rule for a shown host whose window went: another main
  window of its app's adopted within the grace, else its item closed (`windowClosed`). HostSituation sends `wasShown`
  (the core's `Situation` field from #108). `.closeItem` acts for a host that is shown or was shown. With the phase
  shown again the Mac never needs the reconciler's preparing-and-was-shown branch; it stays for other callers.
- **Checked:** each path now ends in `windowClosed`, never `unshown`, `failed`, a reopen or window mode, and a
  replacement within the grace is adopted and shown instead. Rust tests cover the flag's derivation, `poll_gone` and
  `gone_while_placed`. Timing on the stand-in's clock: the item closes 1 s (the grace) after the close when the failing
  step fails at once (in no Space). Where the full-screen ask runs first, it closes about 4 s after: Accessibility's
  refusals of a gone window are taken as an app still launching for 3 s before the step fails. Shortening that is left
  open; nothing here changes it.
