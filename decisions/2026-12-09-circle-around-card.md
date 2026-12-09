# The circle grows around the card, never over it, when the card doesn't move (`fix/cover-cut-at-card`, 2026-12-09)

Tirth: "i am still seeing circular animation on top of the whole space not just behind the tab view".

- **Cause.** A switch to a space with another theme moves the card when one hosted window is shown (`movingSwap`): the
  old picture is cut out at the card each frame. Otherwise (Margin's own page in the card, such as Settings or the
  launcher; a split; a tab whose window isn't shown yet) it takes the circle alone (`heldSwap`), and that path never cut
  the picture: the circle went over the card too. In his session every switch took it (his Safari tabs were waiting
  on a stalled Safari, below), so every one looked wrong.
- **Fix.** `heldSwap` cuts the old picture out where both themes draw the card (`sharedCard`: their overlap, the rounder
  corner at each, so the hole never shows past either card) before the circle grows. The space transitions' effects
  (2026-12-09) are cut the same way (ThemeCover.swift: their layer masked by the same cut, kept in step as the card
  moves), so none of them goes over the card either.
- **The hang he saw in the same session** (a fast swipe from the first space to the fourth and back): Margin kept
  drawing, but his Safari profile's copy of the extension stopped answering for over 30 s (a tab's show asked at
  02:38:02 was never answered; at quit, its requests were still unanswered), during CI's run of #186 on the same Mac.
  It's the known cause (`2026-12-08-safari-extension-priority.md`, issue #175): Safari keeps Margin's extension at
  background priority, so it starves under load. Nothing changed in Margin for it here; running CI's Mac jobs at
  background priority while the Mac is in use is still his call.
