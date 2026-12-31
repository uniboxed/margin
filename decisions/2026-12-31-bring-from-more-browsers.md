# Things can be brought from 21 browsers, tried on real files, and the page hears of them all (`feat/import-more-browsers`, 2026-12-31)

It looked like Margin could only bring things from a few browsers. The table had twelve, but Set Up listed only the ones
on this Mac, four of them, with the rest behind Another Browser….

- **The page hears of every browser in the table.** The app's answer has the ones on this Mac (`rows`, each with its
  app's icon, drawn at 256 px) and the ones that aren't (`others`: id and name), so a person can see that theirs is one
  Margin knows, and a new row of the table needs nothing in the page. How they look there is the page's own decision.
- **Nine more rows:** Ardia and Cra with their sidebar (spaces, pinned tabs, folders, favorites, open tabs), and bookmarks
  from Opera GX, ChatGPT Atlas, DuckDuckGo, Chromium, LibreWolf, Waterfox and Floorp. "Cra" is Cra (crabrowser.app), an
  open-source browser for the Mac with Arc's sidebar.
- **A row needs proof:** the app's own bundle id, folder and format, from its source, its own documentation or a real
  file. Ardia and Cra: their source, the test sessions in Ardia's, and a file written by Cra's own code. The others: the
  official app's bundle id, and a format already read or (DuckDuckGo, Atlas) a real file.
- **Tried on real files** of Arc, Zen, Safari, Chrome, Edge, Firefox, Dia, Helium, Vivaldi, Comet, Atlas and DuckDuckGo,
  read by the app's own code into a library thrown away, and counted against a second reading. This takes back the "not
  proven" of `2026-12-29-bringing-things-in.md` for these. What was wrong:
  - A Firefox database could only be read while Firefox was running. Once it has quit, the log beside the database is
    gone, and SQLite won't open the copy for reading only without it. An empty log beside the copy is enough.
  - One profile that was never used (an empty file) stopped the whole import. A file that can't be read is now that
    profile's trouble only, and counted.
  - A database over 64 MB was refused, though most of it is history nobody reads. It's copied, never held in memory, up
    to 4 GB.
  - Chrome and Dia keep a locked copy of the bookmarks beside the plain file. A plain file a day older than the locked
    one was taken for given up, which left out a whole profile in both. The locked file's size (it's never opened) says
    how long its content is: the same length as the plain one, and the plain one is current.
  - Opera's own lists (Speed Dial, Pinboard, unsorted) were passed over.
- **Dia's pinned tabs stay there.** Its sidebar is in a database locked with a key from the keychain. Bookmarks come.
- **Left out, a bookmarks file only:** Orion (its folder is documented, its file's shape only known second-hand), Ora
  (source read, but its database's own names not proven), Yandex, and others known only from hearsay.

Not tried: Ardia, Cra, Brave, Opera, Opera GX, Chromium, LibreWolf, Waterfox and Floorp with a person's real file, a
DuckDuckGo with bookmarks in it, and DuckDuckGo from the App Store (its folder may be another).
