# An app that ignored Margin's quit is asked again before an open reuses it, and opened again if it quits while shown (`feat/arcadia-library`, 2026-12-18)

## What happened

On the real Mac, 2026-12-18 at 15:04, Music opened in Margin, then vanished from the page area about 5 s later. The log
shows how:

1. **15:04:10.** Music's open was given up 1.5 s in, because the person moved on to another item. Margin had started that
   Music, so it asked it to quit and didn't wait (`askQuitWatched`).
2. **15:04:17.** Music still ran 6 s later (`quitWait`), with a small panel of its own up. Margin took it back as its
   own (`takeBack`, "didn't quit"). That rule assumes an app that ignores a quit is holding unsaved work.
3. **15:04:21.** Music's row was shown again. The open reused that same process, and it was placed in 1.2 s.
4. **15:04:28.** Music carried out the old quit, 17 s after it was asked. The person was in System Settings. Music's tab
   lost its app, and the row needed another click (15:04:36), which started a new Music.

## What changed

All of this is in HostEngine.swift.

- **`lateQuits`** holds each app taken back this way: asked to quit, still running after `quitWait`. An entry goes when
  that process exits.
- **Asked again before an open reuses it.** This applies when an open's preparation would reuse such an instance and
  nothing of it is hosted.
  - If nothing is asked (Accessibility, the whole app), Margin asks it to quit again. It waits up to `quitWait` behind
    the loader.
  - If it goes, the app is started anew.
  - If it's still running, it's reused as before, and it stays followed.
  - If it's asking something, it's reused with its question showing, and it's no longer followed. The person's answer
    decides that quit, not Margin's.
- **Opened again if the old quit lands while it's shown.** A hosted app whose process exits while it's in `lateQuits`
  is carrying out Margin's earlier ask, not the person's quit. It's opened again at once behind the loader when all of
  these hold:
  - it's the one shown;
  - Margin, an app Margin hosts, or that app itself is in front;
  - Margin's Space is current.

  Otherwise, nothing is opened while the person is in another app, and its row's next show opens it anew
  (`quitByUser`). This takes the place of the update-relaunch wait, which only fits an app that starts itself again.

## Not changed

- A row's close still never waits for its app's exit.
- An app that doesn't quit is still never forced.
- An app whose question is up is still reused with its question showing.

## Checks

The Swift unit run passes, 3,374 checks. New ones (host-tests.swift):

- An app that ignored its row's close quit is asked again on its next open, then started anew.
- One that still ignores the second ask is reused. When it later quits while shown, it's opened again with a new
  process.
