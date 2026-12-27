# A page's own full screen on the Mac (`feat/firefox`, 2026-12-26)

A video's full-screen button in a Chrome, Edge or Firefox page, or an app's own, puts its window into a full screen of its own, a Space beside Margin's Desktop. Margin took that for a window to be put back in its
place and ended it at once. Now it's left alone.

## What happens

- **The window is left there** for as long as it's in full screen: not raised, placed or put in order. Left again (Esc, its own button), it's back in its place.
- **Swiping to Margin's Desktop meanwhile** ends nothing: the page's place is empty there, and the keys are Margin's, or the other half's of a split. Nothing else of the browser's comes into the empty place.
- **Its row, or a press on the empty place, goes back to it.** The other half of a split works as usual.
- **Margin opened from the Dock** goes to its Desktop, not to the full screen. The first time macOS passes by Desktop 1 on the way, about a second.

## Why it isn't ended on coming back

A window taken out of its full screen while that isn't shown lands on the Desktop before Margin's, and macOS goes there with its app. So a swipe to Margin would have ended the film and left Margin.

## Found on the way

- **Back, Forward and Reload named no window** for an item with a window of its own (`navigate.rs`). Chrome and Edge then found the tab by its address; Firefox found none, and Back did nothing. The item's own
  window is named now.

- **Its empty place says so**: its app's icon and "In full screen. Click to show it." (`PaneFill`). Not while the page is still on its way there or back, so the words never come up for a moment as it's left.

## Left

- The note was looked at in Chrome, one page at a time. In Firefox, Edge and a split it's covered by tests only.
