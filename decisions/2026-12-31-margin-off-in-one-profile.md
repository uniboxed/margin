# The card says it when Margin is off in the Safari profile a page needs (`feat/arcadia-library`, 2026-12-31)

Adds to `2026-12-28-one-card-says-why.md`. Margin's extension was turned off in Safari's default profile and on in four others. The card said "Safari is open, but Margin in it didn't answer", after 20 s, and
Try Again brought it back at once, fifteen times in a row.

- **Off is read for the profile that's waited for:** from Margin's own entry in that profile's `WebExtensions/Extensions.plist` (`SafariProfiles.isOff`), where Margin may read Safari's files (Full Disk Access,
  as for the profiles' names). macOS has one word for all of Safari's profiles, and it wasn't "off". Only an off in the file is believed; anything else is macOS's word as before.
- **So the card for it comes:** "Margin is turned off in Safari", with the button to Safari's Extensions settings, 5 s after the start rather than 20 s.
- **Asked first on a second try too,** when Safari's menu is already known to be no help and the try is over at once.
- **Didn't answer, and not known to be off:** the card says where to check that it's on, with a second button that opens it.
- **The page comes by itself** once the copy it waited for links, from either card.

**Not tried yet:** turning it off and on again in the real Safari with this.
