# The card moves after an effect has taken the old theme apart, not during it (`fix/effects-card-after`, 2026-12-09)

2026-12-09. Tirth: switching to a space of another theme with an effect (cloth and the others), the page card took
its new size first, then the effect went on over the old theme's sidebar at its old size, so the two looked laid over
and under each other.

The card's move (`moveCard`, app/shared/ui/space-switch-motion.ts) starts with the reveal and takes about 0.32 s
(`CARD_MS`). The circle lasts 0.56 s and grows outward from the card, so the two belong together. An effect takes the
old theme's picture apart for 0.85 to 1.9 s (cloth 1.75 s). That picture holds the old sidebar and the old card
where they were. With the card already moved, the hosted window lay over the old sidebar's picture where the card
grew, and where it shrank, the strip it left showed the picture of the old card's content, frozen.

Now the cover says which transition its next reveal takes (`Cover.pick`; the overlay picks once, and the reveal uses
that pick). For an effect, the card stays at its old place, the picture's own card, cut there, until the picture is
gone. Then it moves to its new size among the new theme's own sidebar and ground, as when the sidebar's edge is dragged.
The circle is as before, the card moving while it grows. A switch finished meanwhile ends the cover and puts the card
at its end at once, as before.
