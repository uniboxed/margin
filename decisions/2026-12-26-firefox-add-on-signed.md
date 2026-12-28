# The Firefox add-on signed by Mozilla (`feat/firefox`, 2026-12-26)

Everyday Firefox keeps only add-ons Mozilla has signed. Tirth: "ok, then we can do this". It's signed **unlisted**: Mozilla checks the file and gives it back, and it isn't in their store.

- `scripts/sign-firefox.sh` does it, with Mozilla's own `web-ext`. It builds from a commit, never from what's lying about, and sends the add-on and the sources it's built from: Mozilla asks for those with bundled code.
  The two keys are read as it runs, from the Mac's Keychain (since 2026-12-28; from files before) or from files, and are never shown. Mozilla shows the secret only as it's made.
- Mozilla signs a version once. So each has the commit's count as a fourth number: `0.1.1.2883` was the first, from `faf9ceb8`, signed about five minutes after it was sent.
- The signed file comes to `dist/signed/`, which isn't committed.

## Tried

In Firefox 162.0.2 as people have it, with an empty profile: Firefox takes the signed add-on, and refuses an unsigned one beside it. With Margin: pages, a split, a page's own full screen and the note in its place, ⌘, and ⌘U,
site permissions, and the panels of uBlock Origin and Bitwarden, their icons in Margin's list.

## Left

- **It doesn't update by itself**: the add-on names no address to look for a newer one. Each new one is signed and installed by hand, until a release carries it.
- The release (`.github/workflows/release.yml`) still packs an unsigned one: signing there needs the keys among the repository's secrets.
- Firefox asks once for the Documents folder where the file lies in it and something other than its own file dialog opens it.
