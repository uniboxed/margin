# The first steps offer the Chrome Web Store, by a word in the feed (`feat/store-first`, 2027-01-01)

Chrome, Edge and Brave took Margin from a folder only: Developer mode on, a folder dragged over, and never moved after. People shouldn't have to
handle a folder. The store had 0.1.0, which can't show pages, and Google's approval of a newer one comes on a day nobody knows.

- **The feed says what the store has** (`2027-01-01-the-chrome-store-in-turn.md`), and the app offers the store from 0.2.0 on. The app reads that
  feed for its own updates anyway: no new request, and nothing more said about the person. Only a feed signed with Margin's key is believed, and
  what it said is kept for the next start.
- **Margin's very first start reads the feed at once**, not after 20 s: the first steps are on screen by then. No internet, or no word of the store: the
  folder, as before.
- **Who has the folder keeps it.** The browser counts both as one extension and won't take the second. Which one somebody has is told by the copy
  itself: only the folder's has a build number. Who opened the folder a moment ago isn't moved to the store in the middle of it.
- **A build of one's own keeps the folder**, and so does a copy that can't update itself: it reads no feed, and its own folder fits it.
- **Words from one place** (`app/shared/ui/browsers/needs.ts`), so every theme has them. What to press differs by browser, and is in the browser table.

Turned down: asking Google's update address from the app (a new request, which Google would see), and a store version fixed in each
release (it would need a release of Margin to say that Google has approved one).

Not tried yet: adding it from the store in a real Chrome, Edge or Brave. The store has no version that works with this one.
