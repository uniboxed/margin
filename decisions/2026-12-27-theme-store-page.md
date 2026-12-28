# Changing a theme opens the theme store (`feat/theme-store`, 2026-12-27)

A space's menu, its editor, Settings and the command bar each had a list of theme names. The user asked for a store in
its place: pictures, what each theme is, and a page of its own for each. Settings' Themes category (docs/THEME-STORE.md
§4) goes, with its rows.

- **A page of Margin's own** (`margin://themes`), as Settings is: an item of the space it's opened from, closed like any
  other, back to what was there. Only Margin.app's own windows (Mac and Windows) have it, where each space has a theme of
  its own; over a browser and in Safari's new tab page Settings keeps its list.
- **Every way in goes there, for the space it was opened from**: the space's menu, its editor (what's typed is saved
  first), Settings › Appearance, "Themes" in the command bar. The command keeps its id (`settings-themes`), so what the
  bar learned about it still counts.
- **Margin draws it, not the theme** (`app/shared/ui/theme-store/`, in a part of the page closed to it), in each theme's
  colours and corners. A theme written before the store works without a change, and none can touch another's card.
- **A card turns once the pointer is still on it for 110 ms**, or has been on it for 420: passing over one on the way to
  another never turns it. The keyboard turns it by standing on it. With Reduce Motion the back fades in. All that's on a
  back is on the theme's page too.
- **Try It uses the theme for real**, until it's kept or put back from a bar at the foot of the window, on every page: a
  30-second preview is too short to judge a theme by. Margin closed in the middle: the theme stays, as if kept.
- **A theme added from the store is used in the store's space.** It used to become Margin's own setting, which a space
  with a theme of its own doesn't follow: nothing seemed to happen.
- **Use it for new spaces** is a setting (`newSpaceTheme`). Without it a new space has the theme of the one it's made
  from, as before.
- **Only what's known is said**: no ratings, counts or dates. A theme from outside has no picture and the page says so.
- **A theme removed while a space used it** stayed on screen until something else drew the window again. Now each window
  draws the next one down at once (Mac and Windows).
