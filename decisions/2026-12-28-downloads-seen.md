# A download is seen: its start, how far it is, its end (`fix/library-downloads`, 2026-12-28)

The browsers' own toolbars, where a download shows, are hidden in Margin, and Margin said nothing: people pressed the
link again. The Library's Downloads also forgot its folder at every start and in every window.

## Decided

- **One yes, kept.** "Show My Downloads" (or another folder, "Choose Another Folder…") shows that folder in the Library's
  Downloads, in every window and after every start, until Stop Showing (`UserDefaults` `MarginLibraryDownloads`, a path:
  the app isn't sandboxed). It replaces the folder for one window of 2026-12-11-arcadia-sharing.md.
- **The same yes lets Margin watch that folder**, which the Media decision (2026-12-18) kept from Media: a download's
  end can't be told any other way in every browser. Media itself is still read only when it's shown.
- **Only what comes from Margin is told:** a file a browser is writing (`.download`, `.crdownload`, `.part`) that appears
  while Margin or an app it hosts is in front, or within 30 seconds of a download link pressed in a page; and one over too
  fast to be seen coming, known by macOS's own mark of a browser's download. Nothing about other files, ever.
- **How far it is** comes from macOS's file progress (`Progress.addSubscriber(forFileURL:)`, public: what the Finder
  shows). Chromium publishes one for each download
  ([its source](https://chromium.googlesource.com/chromium/src.git/+/HEAD/chrome/browser/download/download_status_updater_mac.mm)),
  and WebKit has one for its own ([bug 192021](https://bugs.webkit.org/show_bug.cgi?id=192021)); nothing was found about
  Firefox. Without one, the bytes so far. No new browser permission and nothing in the extension changes. The browsers'
  downloads API stays for later.
- **Asked once:** the first download link pressed with no folder shown brings a notice with Show My Downloads. (Only links
  marked as downloads are heard before that yes: a file sent any other way isn't.)
- **Where:** a card at the foot of the sidebar (three at most; a finished one stays 8 seconds, longer while pointed at),
  a line under the Library's button, and the Library's Downloads. With the sidebar away, a toast. The card is Margin's own
  in the theme's `.downloads-slot`: a theme never gets a file's name, as before.
- **A press opens the file, ⌘ shows it in the Finder**, as in Media; "Show in Finder" is a button too.
- **The Library's Downloads lists files**; the pages a download was asked from are behind "Pages You Downloaded From".
- **The folder renamed, deleted or on a disk that's gone:** what was coming into it goes from the sidebar, and what's in its
  place, or the disk once it's back, is watched again.
- **A folder macOS doesn't let Margin read is said** (Media too), with the way to System Settings. It used to look empty.

## Tests

`downloads-tests.swift` (each browser's way of writing a file, the folder kept and watched), `tests/theme/downloads.test.ts`,
`tests/theme/library-panels.test.ts`. Not tried with a real browser's download on the real screen: the progress each
browser publishes, and macOS's own question for the Downloads folder.
