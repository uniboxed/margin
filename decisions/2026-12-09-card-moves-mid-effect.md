# The card moves while an effect is under way: after it has visibly started, over before it ends (`fix/card-moves-mid-effect`, 2026-12-09)

2026-12-09. Supersedes the timing in 2026-12-09-effects-card-after.md. Tirth, after trying #189 (the card moved only
once the effect had ended): it looked as if the effect took apart part of the new space too. The cloth uncovered the
new theme around a card still at the old place, and the resize came after the animation. What he wants:

1. The switch first in the old theme, nothing of the card or sidebar changed.
2. The effect starts.
3. Once it's under way, the card and the new theme's sizes come in, over before the effect ends.

Before #189 the card moved as the reveal was asked (0.32 s), before most effects had visibly begun (the cloth's hand
comes first). So the card took its new size over the intact old picture, and then the effect went on around the old
sidebar.

Now each effect has the moment it's under way (`CoverStyle.movesFrom`, CoverEffects.swift): about half of a window's
picture has come apart by then. Read off each effect's own frames on a 1440 × 900 window's picture with a sidebar and
the card cut out. Each run has its own random seed, and snap's and melt's progress differs widely between seeds
(melt 4–49% at 0.15), so each value is the least of 12 runs (CI caught melt first placed at 0.15):

| effect | `movesFrom` | picture changed by then (least of 12 runs) |
|---|---|---|
| snap | 0.25 | 74% |
| cloth | 0.3 | 79% |
| shatter | 0.3 | 56% |
| burn | 0.55 | 53% |
| melt | 0.25 | 50% |
| genie | 0.2 | 50% |
| curl | 0.6 | 37% (it holds, then peels fast; later leaves too little time) |
| pixels | 0.45 | 58% |
| ripple | 0.5 | 60% |

The page asks the cover `underway` after the reveal. The app answers as the effect reaches that moment (the circle as
it starts growing; false if none is running or the cover went first). The card then moves (0.32 s), cut out of the
effect frame by frame as before, and its move is over at least 0.1 s before the effect ends. The circle doesn't wait.
The app's checks hold each effect to it on a window's picture: at least 30% of the picture changed at `movesFrom`, and
the move plus 0.1 s fits before the end. The page's test checks that the card waits for the word, then moves while the
effect goes on.
