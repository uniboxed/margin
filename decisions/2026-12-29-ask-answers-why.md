# Ask hides the spaces, answers why, and its designs are saved as checked (`fix/ask-answers-why`, 2026-12-29)

The user asked Ask to remove the row of space buttons. It showed "Margin can’t do that yet" with a card for a feature request, and the same card again when asked why.

- The buttons of the spaces may go when the wish names them or the bottom of the sidebar. Swiping, the keys and the command bar still switch. The tabs, Settings, Undo and the window's buttons stay. Tried in the sample window of all 31 themes.
- A change that only takes something away was checked by the window and then refused by the library, which wanted CSS or HTML. A list of removed parts is now a whole change.
- What the window measures of a big design (`seen`) never reached the core: the page's own check of `ask.drawing` dropped it, so Ask's look over its result didn't happen outside the tests. The tests now go through that check and through a real library.
- "Why?" and other questions are answered in words. They are never treated as part of an unfinished design, and no card is shown for them. A card shown for something else says the reason.
- `make_theme` with `from` copies that theme as it is now, with the person's changes, and knows their own themes by name. An unknown name is answered with the names there are.
- A first wish that only sounds like a design ("put the tabs on the right") can be answered with a setting: it is asked again as any question, once.
- The guide's own example for the sidebar's width was invalid CSS (`--m-sidebar-width` has no unit) and cost a real model two of its five tries.

Known and not solved here: which way a wish goes is still guessed from its words. "Hide everything except the tabs" is taken as a plain wish and hides the sidebar with the tabs.
