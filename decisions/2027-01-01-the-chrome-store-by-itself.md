# New versions go to the Chrome Web Store by themselves, and live only after their release (`chore/release-0-2-0`, 2027-01-01)

Sent by hand, the store's copy stayed at 0.1.0 for a whole version, and who installed it got one that can't show pages.

- **With each release's draft, Google gets the same build** and its review starts then, since it takes days. It's sent as "not live by itself", and a look every six hours makes it live: only an approved one, and only when its release is public. So
  no browser brings an extension for a Margin nobody can download, and a draft that's thrown away never reaches anyone.
- **An extension that needs a newer Margin waits a week more** after that Margin came out (`OLDEST_APP`). Together with the line an older Margin says (`decisions/2027-01-01-app-and-extension-a-version-apart.md`), that's for people who don't restart.
- **A service account with a key in GitHub's `updates` environment,** like the update key: only `main` and version tags can read it. It can do one thing, send Margin's extension to Google's review. Google's other way (signing in from GitHub without a key) needs more set up
  by hand in Google Cloud, and isn't in the store's own instructions; worth doing if there's ever a second key like this.
- **Not set up, nothing changes:** the steps say so and pass.
- **The store's page stays handwork.** Google's interface can't change its texts or pictures. They're new for 0.2.0, drawn from the website's live window (`docs/store-listing.md`).
- Firefox's add-on stays as it is: signed on the maintainer's Mac, unlisted, and Firefox finds it at our address.

Tried against a stand-in for Google's side only (`tests/chrome-store.test.ts`). The first version after 0.2.0 is the first real one.
