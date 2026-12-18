# Single-Space: Warp's second open, the shift on its first, and its launch left outside (`feat/arcadia-library`, 2026-12-17)

## What happened

Tirth opened Margin at 16:51 with Warp still running from an earlier failed open (the real Mac, 27.3).

1. **The first open worked, but the screen shifted.** Margin showed its "open outside Margin" card. Open in
   Margin took Warp in through its own full-screen Space, which took 1990 ms. Only the freeze held the screen,
   and its watchdog reveals after ~1.7 s, so the slide back from Warp's own Space was seen.
2. **Closing the row gave Warp back to the Desktop.** It was a window taken in with Open in Margin, so this is
   the rule (decisions/2026-12-13-app-window-handoffs.md). Tirth chose to keep that rule. The cause is
   upstream: Margin forgot the launch it had started. Its open had failed, Margin's quit didn't ask it to quit,
   and the next session met it as the person's.
3. **The second open failed** (17:05:22, a fresh launch, pid 874). Warp was in front at its launch, so the
   launch's activation (its Desktop made current, its app in front) was skipped. The ask went out with Margin's
   Space current. macOS made Warp's Desktop current only after the ask, and no transition began. At the
   refusal check (1.5 s) the ask-again of 2026-12-17-single-space-ask-again-in-front.md didn't apply, because
   it asks again only with another app in front. Window mode followed, and on 27.3 it can't reach a full-screen
   Space, so the open failed.

## Decision

- **Ask again when the app itself is in front but was asked off its Desktop.** The single-Space route's ask
  again now also applies when the app's own window is in front, if its first ask was made with its Desktop not
  current. The ask goes again from its Desktop, with its app in front. This narrows the earlier decision's "its
  own app in front: window mode at once". That still holds for an app asked from its own Desktop, and when the
  front is unread. It is still once per placement, for one fresh launch, with nothing pressed since.
- **Cover the screen through the full-screen entry.** The single-Space route now holds the screen cover from
  the first ask to the end of the entry, as the ordinary route's ask does. That includes the activation, the ask
  again and the admission. It is let go under the freeze, taken again if the watchdog revealed it, with Margin's
  Space current again. Covers now share one panel through a hold count (`holdCover`/`releaseCover`), like the
  freeze's holds. An entry inside a launch's own cover keeps that cover up rather than raising a second one.
- **A failed launch stays Margin's.** When a single-Space placement fails for a launch of Margin's, Margin keeps
  `launched` for it if all of these hold:
  - its only document is the one being placed;
  - nothing is asked;
  - no other host has its process;
  - its window is back on the Desktop of Margin's display.

  Its next open then takes it as Margin's, with no outside card, so its row's close quits it. Margin's quit asks
  it to quit. Before 27.3 (the ordinary route) nothing changes. A failure still doesn't quit at once: the next
  click inside `returnsWithin` retries the same launch and window, as before.

Quitting the failed launch straight away was tried first. It broke 25 checks of that retry, and it would quit
apps whose only use on 27.3 is on the Desktop.

## Checks

- **Ask again in front.** A launch in front, asked off its Desktop and ignored there, is asked again from its
  Desktop and admitted, with Margin's Space current after. Refused from its Desktop too, it gets two asks and no
  admission.
- **Cover.** A launch's entry, and an Open in Margin entry, are each covered once, and let go while the screen is
  frozen. The staged launch check keeps one cover, shared.
- **Failed launch.** A failed single-Space launch with one document stays in `launched`. Its next open, past
  `returnsWithin`, is shown as Margin's, and Margin's quit sends it a quit. With another document it isn't kept,
  and no quit is sent.
- **Without the fixes.** With the three changes switched off, all seven new behaviour checks fail. The eighth,
  another document, passes either way. The rest of the suite passes.
