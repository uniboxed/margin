# Loading, the mini player and Safari's swipes are shown again (`fix/browsers`, 2026-12-28)

- **Loading and the mini player** came from Safari's pages only (DECISIONS.md, the mini player, 2026-11-21). Chrome's, Edge's, Brave's and Firefox's copies sent both, and the
  core dropped them. They have a window per page, and each window's word is that window's only, so the core keeps each one's and puts them together:
  what loads by window (`copy_loading`), what plays as one list, the playing ones first, the newest first, each page once (`tell_media`). Safari's
  split panes gain by it: a paused page in one no longer takes another's player away. Picture in picture for these browsers stays a follow-up.
- **The two-finger swipe and the pull to reload on Safari's pages** drew nothing: the page still told each step, and Margin's window had not been given it since the overlay
  went. DECISIONS.md left open whether to show it or drop it. Shown: Safari's own slide and bounce are off for these gestures, so without the arrow and ring nothing says
  how far is far enough. The theme's badges were still there, and Margin's window lies over the page, so nothing new is drawn. They come in at the edge of the page
  the fingers are in, below its toolbar, in a split at its pane.
