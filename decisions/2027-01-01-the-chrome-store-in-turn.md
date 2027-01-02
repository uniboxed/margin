# One version at a time with Google, and only when the extension changed (`feat/store-first`, 2027-01-01)

Changes `2027-01-01-the-chrome-store-by-itself.md`: there every stable version went to Google, and a newer one took the place of one
still under review. Margin is to come out every few days, and a review takes days, so the store would never have got a new version.

- **Nothing is sent when the extension is the one that's live**, whatever its number. Both builds are on GitHub: compared file by file, the
  manifest without its version and key.
- **A running review is left alone.** The newest version goes after it, by the look every six hours. What's approved and public goes live before
  the next is sent; what's approved and never came out makes way.
- **By hand, for an urgent fix, the newest goes at once** (`store.yml`, `now`, off by default). It gives up a review that may have been days
  old, so nothing does that by itself.
- **One turned down isn't sent again** by itself, nor is a newer one with the same extension: the answer would be the same.
- **What the store has now is read at Google's update address**, where Chrome asks, with no key. The feed says it to the app, which offers the
  store in its first steps from then on. The store's key stays in the two jobs that send and make live.

Tried against a stand-in for Google's side, and with GitHub's real releases and a made-up Google. A real turn with Google hasn't been seen yet.
