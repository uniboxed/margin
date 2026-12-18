# Margin's quit lets the person choose which apps quit, in the prompt and in Settings (`feat/arcadia-library`, 2026-12-18)

Supersedes the counts-only rule of `DECISIONS.md` "Margin's quit prompt" (2026-11-17: "never a title, an address or an
app's name") for apps, at Tirth's request: "we should just ask whether they want the apps to be handed over to you and
not quit them or quit them all at once and we should maybe also give them a list of apps that will be quit from there
they can unselect/select apps as well … we might also have to give this in settings cuz if the quit prompt is not
showing". Tabs are still only counted: never a tab's title or address.

## What the person sees

- **⌘Q with apps hosted.** The prompt keeps its question and buttons (Always quit, Cancel, Quit). Under the question:
  the tabs counted ("Margin will close 2 open tabs. They stay in their spaces.", nothing when there are none), then the
  apps listed under "Quit with Margin", A to Z. Each row has a box, the app's icon and name; an app the person opened
  themselves is tagged "Opened by you". The header's box checks all or none and shows a mixed state for some of each.
  Past six apps the list scrolls. A line under the list follows the boxes: "Unchecked apps stay open on your desktop.
  Unsaved work in the others may be lost." (or the half that applies).
- **The boxes start** as Settings says: the apps Margin opened checked, unless "When Margin quits" is Keep open; the
  person's own apps unchecked, as Margin always left them.
- **Quit** quits with the boxes as they are. **Always quit** does too, stops asking, and leaves "When Margin quits" as the
  boxes of the apps Margin opened say: all checked, quit; none, keep open; some of each, unchanged.
- **With no app hosted**, the prompt is as before (the counts' note, no list).
- **Settings › Apps** (Mac only) has a "When Margin quits" group: "Apps Margin opened" (Quit with Margin / Keep open) and
  "Ask before quitting with ⌘Q". A quit that doesn't ask (the menu, the Dock, asking off, a logout) does what the
  setting says, and never quits an app the person opened.
- "Ask before quitting" was only the app's defaults key (`MarginAskBeforeQuit`) until now. It's a setting now. The key is
  still read when the setting was never set, and one turned off is carried into Settings once.

## What Margin does with a kept app (`HostEngine.quitAll(keeping:alsoQuitting:)`)

- **Before the quit's run**, each kept app Margin started is handed over to the person: no longer `launchedByMargin`,
  out of `launched` (so out of the crash marker, and the next launch's recovery leaves it running), and its windows held
  as Open in Margin holds a lent one (`borrowed`, its launch). This is the same hand-over the separate-document path
  already used. Without `borrowed`, a single-Space member that was neither Margin's launch nor a loan failed the
  identity check and stayed in Margin's Space (the stand-in test, first run).
- **The run** then treats it as it treats the person's apps: its window goes back to its Desktop at its own frame. It is
  never closed first and never asked to quit.
- **Its Dock icon** (apps Margin starts have none unless "Hide apps from the Dock" is off): given back once its windows
  are home, through LaunchServices' open of the running instance (`launchDocked`, never activated). That is the call
  that already makes a dockless app regular in place (`docked.rs`, 2026-11-28). Not waited for: Margin is quitting.
- **An app the person opened and chose to quit** is asked to quit once its windows are given back: the same polite
  `terminate`, never forced, only if it's still that same launch.
- Apps are listed once each (two items of one app are one row), by the engine (`quitApps`): Margin's by its launch,
  the person's by the running app.

## Rules (core `session/quit.rs`, FFI `quitListWords`, `quitAppChecked`, `quitRemembered`)

The words, which box starts checked, what an unasked quit does, and what Always quit leaves the setting at are the
core's. The Swift and the Settings form only draw them.

## Checks

- Core: `session::quit` tests (the words, the boxes, `remembered`); FFI: the three rules.
- Settings form: the group, the choice (its values, an unknown word read as Quit, the patch), the switch, Mac only.
- Swift unit (3,362 checks): the list's boxes, header, footer, scroll and plan; Always quit's setting.
- Engine on the stand-in: a kept app is not asked to quit and goes back to its Desktop, Dock icon asked, out of the
  marker, in the single Space for a shown and a parked app and by process assignment; a person's app chosen is asked to
  quit once; nothing chosen is as before.
- e2e (CI): the prompt's note is the tabs' count and its list names the two apps Margin opened, both checked.
- The same branch's removal of the route before macOS 27 (`aecc4587`) left five e2e files setting
  `HostEngine.Options.privateRetire`, which is gone: those lines are removed here, so the e2e build compiles again.
