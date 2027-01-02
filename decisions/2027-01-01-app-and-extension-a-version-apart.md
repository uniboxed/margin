# An extension newer than the app says so, and the app goes on with what it can (`chore/release-0-2-0`, 2027-01-01)

Browsers bring a new extension by themselves; the app's new version waits for a restart, which some people put off for weeks. Until now the app noticed nothing: a newer extension could have stopped working with it without a word.

- **The extension names the oldest app it works with, and only when it has to** (`needsApp` in the hello, `OLDEST_APP`). It isn't the app that keeps a list of extensions: the newer end is the one that knows what it dropped. Nobody has to raise a number with each
  version. While there's nothing to say, nothing is sent, and the built extension is the same as without it.
- **Nobody is locked out.** The app stays linked, looks for its update once and says one plain line where updates already stand, and on the card of a page that can't be shown. Turned down: refusing the link (a browser's update would then take Margin away from
  somebody in the middle of their day), a window in front, a reminder at each start, and restarting Margin without asking.
- **The versions are compared with the updates' own code,** nightlies included. What can't be read counts as "fine".
- **A test remembers for us.** What the two ends said in each version given out is written down (`tests/link-versions/`). Taking something out that an app still asks for fails until the number is raised. A change of meaning it can't see.
- Firefox's add-on says it the same way. Safari's comes inside the app, so it's never the newer one.
- **Firefox's add-on names Margin's website** (`homepage_url`): that's what Firefox's own page of add-ons links to. It has no page in Mozilla's store, so no pictures either.

How it works: `docs/UPDATES.md` "App and extension a version apart".
