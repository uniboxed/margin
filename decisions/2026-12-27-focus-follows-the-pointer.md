# In a split, the pane the pointer comes into has the keys (`fix/press-under-a-neighbour`, 2026-12-27)

Tirth: "we have to focus split apps on hover instead of on clicks please". Until now a pane had the keys after a click in it.

**Decided:**

- **A pane has to be come into.** Moves inside a pane do nothing: a pane picked with the keyboard keeps the keys while the pointer lies,
  or moves about, in another. A click still focuses.
- **0.1 s, and not on its way through.** The pointer is looked at twice, 0.05 s apart, and again while it's faster than 800 points a
  second, so a pane crossed on the way to the sidebar isn't lit up. Then the keys take 10 to 30 ms.
- **Nothing is raised.** The press tap's thread gives the keys as it does before a press in a pane under its neighbour
  (`keysOnly`), so no window changes its place. Without the window server's records it's Accessibility's way, but for a pane under
  its neighbour, which would come over it: that one waits for a click.
- **Nobody loses their keys to it.** Nothing happens with a button down (a drag from pane to pane), a menu of one of the split's apps
  open, a field of Margin's with the keys (the palette), or the keys in a window that's no pane (Spotlight, an app's settings, a
  question it asks). It's looked at again as the pointer moves on, and twice by itself for an app slow to answer.
- **Who has the keys is asked of the apps themselves, never of the system as a whole**
  (2026-12-27-never-ask-margin-about-itself.md): each pane's app, then the app of any window over the ordinary ones.
- **Margin's own bar over a page is that page's.**
- **No new listening.** The pointer's moves are heard already (`PointerWatch`). A move costs a look at the panes' rects, nothing while
  no split is shown.
- **A switch, not a setting:** `defaults write com.unibox.margin MarginHoverFocus -bool NO` brings the clicks back.

On the Mac only: Margin for Windows has no press tap to do it with yet.

**Checked** in the trial app with two stand-in apps, one under the other: into each pane, a fast crossing (nothing), a menu, the palette
and Spotlight open (nothing, then right once they're closed), a press right as the pointer arrives (delivered once, the keys there
already), a drag and drop from one into the other.
