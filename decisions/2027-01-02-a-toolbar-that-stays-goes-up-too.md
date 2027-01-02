# Safari's toolbar goes out of the page with the title bar where Margin can't take it off (`fix/chrome-wakes-margin`, 2027-01-02)

Reported from a new Mac: an empty strip at the top of the page while searching, as if the toolbar that Margin took out of its
pages were back. Filmed on a clean Mac (27.0.1, 2027-01-02): a plain strip of 52 pt over every page of Safari's, and from the
window's second tab on Safari's own row of tabs under it, for good.

**Why.** Safari's toolbar comes off only with Full Disk Access, which the first steps don't ask for, and with a View › Tab
Layout menu, which 27.0 doesn't have. Anywhere else it stays in each page's window. Such a page was the one kind that wasn't
put higher than the menu bar's line: the rule that keeps a toolbar lent for a moment in view took it for one. So all of it was
painted over, and how tall it is was read once, before its row of tabs was there.

**Decided:**

- **It goes up with the title bar** (`HostEngine.lifts`), however tall: toolbar, row of tabs and Favorites Bar, 160 pt at most.
  Only a toolbar lent for a moment keeps its page down.
- **How much is above the page is read again** while such a page is shown: every half second, and all the time for 1.5 s after a
  tab came or went (`HostSafari.keepsTops`). Nothing tells of that row; a page with no toolbar isn't read for it.
- **A button on that toolbar** (an extension's, a site's settings) brings the window down for as long as what it opens is there,
  painted over, as a lent toolbar is: above the screen's edge its panel would open out of sight.
- **Not tried for ever**: where the toolbar stayed twice in a row it's left for five minutes. Each try took 3 s, and the next
  page waited for it.
- **One miss isn't for good.** Tried as it will be released on a clean Mac, the page went up, and then its second tab came: Safari was busy
  with that, heard the move too late, and the page was left down with the strip painted over it for as long as Safari ran. So the
  time a busy browser takes to answer hardly counts any more (`PageLifts.counts`), and a page that did stay down is tried again
  after 1, 4, 15 and 60 s, then every five minutes (`HostEngine.staysFlat`).

**Not covered**: a page below another one in a split keeps the painted strip (going up, it would lie over the page above it).
