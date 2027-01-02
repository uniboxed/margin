# Updates

How Margin.app gets its next version by itself, and how one is given out. The Mac's; Windows has none yet. Why it is
this way: `decisions/2026-12-31-margin-updates-itself.md`.

## What a person sees

- **By itself.** Margin looks 20 s after it starts (the very first time at once: its first steps go by the feed too, "The
  Chrome Web Store" below), every 4 hours while it runs, and 30 s after the Mac wakes. A new
  version comes in while Margin is used. It takes the old one's place once Margin has quit, however it quits.
- **One notice**, "Margin 0.2.1 is ready", with **Restart to Update** and **Later**. It's said once per version, in a
  normal window in front, never over another app and never with the keyboard. After Later it stays in the menu (Check for
  Updates… reads Restart to Update… then) and in Settings › Apps & Startup.
- **A card in the sidebar**, in each theme's own look, for as long as a version waits: **Restart to Update**, an "i" that opens
  what's new in that version on Margin's website, and a cross that puts the card away. It's back a day later if Margin
  wasn't quit meanwhile, or when an even newer one is ready. The version goes in place at the next quit either way.
- **Restart to Update** quits Margin, puts the new one in place and opens it, each window on its space, the one used last
  in front with what it showed. A private window's pages would be gone, so with one open Margin asks first.
- **Check for Updates…** says what came of it: the newest already, coming (with how far), ready, no internet, no room on
  the disk, not from Margin and thrown away, a newer macOS needed, or that this copy can't be replaced where it is. There
  **Move to Applications** copies it over and opens that one. Opened straight from its disk image or a browser's download, Margin
  asks that first, before anything else, with a window like the disk image's own.
- **Stable** or **Nightly**, and **Download new versions by itself**. Off, Margin still looks, says a version is there and waits for
  **Download**. From Nightly back to Stable, Margin stays on the version it has until a stable one is newer.

A build made on somebody's own Mac isn't a version Margin gave out, so it never updates itself.

## Parts

| What | Where |
| --- | --- |
| The rules: which version may come, when to look, what is said once | `app/shared/core/src/updates/` (every OS's) |
| The words and the buttons | `app/shared/ui/updates.ts`, each theme's update card |
| Looking, downloading and putting in place, by Sparkle | `app/platforms/macos/updates/SparkleEngine.swift` |
| Whether the app that came is from who made this one | `UpdateSigner.swift` |
| The moment between the old one's end and the new one in its place | `UpdateSwap.swift` |
| Moving a copy to Applications | `UpdatePlace.swift`; asked as it's opened straight from the download: `MoveIn.swift` |
| The disk image people download | `scripts/disk-image.sh`, `app/platforms/macos/disk-image/` |
| Notices, Settings, and what a new version puts right (`UpdateCare`) | `ShellUpdates.swift` |
| The feed's address and the public key | `updates.json` |
| Which Sparkle, and how it gets into the app | `scripts/sparkle.sh` |
| The key, signatures, the feed, a nightly's number | `scripts/updates.mts` |
| `updates.margin.style` | `cloud/updates/` |
| Firefox's list | `scripts/firefox-updates.mts`; its address is in `extension/engines/gecko/manifest.json` |
| The Chrome Web Store | `scripts/chrome-store.mts`, `.github/workflows/store.yml` |
| When an extension the browser has brought is taken in | `extension/background/upgrade.ts`, `ExtensionTurn.swift` |
| The oldest app an extension works with | `extension/shared/oldest-app.ts`, `tests/link-versions/` |

`BundleWatch` stays what it was: a build put in this one's place by something else (the install script, by hand) makes
Margin quit and start again. An update of Margin's own is put in place after Margin has quit, so it never sees one.

One exception: Sparkle looks once whether Margin runs, as it has unpacked a new version. On a Mac that's starting several apps at
that very instant macOS can leave a running one out of its list. The new version is then put in place under a running Margin, and Sparkle asks
it to quit. Margin knows that quit by who sent it, or by Sparkle's own word (`UpdateSwap.asked`, `takenForGone`). It asks the person nothing, and
starts the new one itself, with the windows it had.

## What is checked before anything runs

In this order; one that fails is thrown away, and the version there stays as it was.

1. The feed comes over HTTPS and is signed with Margin's update key. A feed that isn't, or is another app's, is refused.
2. The version is newer than this one, and the channel is one the person takes. Older and equal ones are never installed.
3. The archive is signed with the same key, before it's unpacked.
4. The app in it meets this app's own signing requirement: the same bundle id, signed with the same developer's
   certificate. macOS asks the same before an app keeps Accessibility, so one that passes keeps it.

The request says "Margin", and nothing of its version, the Mac or the person (a test reads every one the stand-in makes).

## Versions

A stable version is `0.2.0`. A nightly has a fourth number, the commits since the last stable one: `0.2.0.14` comes after
0.2.0 and before 0.2.1. macOS, Safari, Chrome, Edge, Brave and Firefox take such a number and put it in the same order.

## The feed

`https://updates.margin.style/mac.xml`, for as long as there are copies of 0.2.0: **that address can't change.** It's
a small Worker that hands on `mac.xml` from this repository's `updates` branch, so where the file is kept can move without
any Margin knowing. When the address can't be reached at all, the app reads the branch's file itself (`elsewhere`).

One feed has both channels. `node scripts/updates.mts feed <file>` makes it from the releases on GitHub: the newest
stable one, and the newest nightly if it's newer, each with its archive's address, size and signature, the oldest macOS it
runs on and the Macs it's for (Apple silicon). The last two are read from the app itself, so an older Mac is never offered
one it can't open.

## Firefox's add-on

Safari's extension is in the app, and Chrome, Edge and Brave load it from the folder the app keeps, so they get the new one with
the app (from the Chrome Web Store: with the browser, below). Firefox has a copy of its own, signed by Mozilla, and updates that itself: once a day it reads
`https://updates.margin.style/firefox.json`, the address in the add-on's manifest (`update_url`). **That address can't change
either**, for as long as there are add-ons signed with it. An add-on signed without one is never offered a newer one.

The `Updates feed` workflow makes the list with the Mac's feed, after every change of a release: `node scripts/firefox-updates.mts
<file>` takes the newest release whose add-on is signed by Mozilla, with its address on GitHub and its hash. An unsigned one is
passed over, and Firefox stays on what it has. If the list can't be made, the Mac's feed still goes out and the job says so.

The list has no signature of ours. Firefox takes a file only if it has the hash the list says, a newer version, the same id and
Mozilla's signature for that id, which only Margin's account there can get. So the worst a false list could do is offer another
version of Margin's own.

## The Chrome Web Store

Who has the extension from the store gets a new one by the browser, without doing anything. It goes there by itself too:

1. **With the draft of a release** (a version tag, `release.yml`), the same build goes to the store and is sent for Google's review,
   marked not to go live by itself. Google takes a few days, sometimes weeks.
2. **Once the release is public and Google has approved it,** `store.yml` makes it live. It looks when a release is published and every six
   hours. An extension that needs a newer Margin (`OLDEST_APP`, below) waits until that Margin has been out for a week, so
   people have had time to restart.
3. **Turned down:** Google writes to the publisher, and the version people have stays. The next version goes the same way.

With a version of Margin every few days there's a queue, so that Google gets through with one at all:

- **The same extension isn't sent again.** Most versions change the app alone. Nothing but the version's number differs from what's
  live: nothing is sent, and people's browsers keep what they have.
- **A running review is never stopped for a newer version.** The newest goes after it, at one of the looks; the ones between are left out.
  Approved, the older one goes live first. Only one whose release never came out makes way for a newer one.
- **An urgent fix** doesn't wait: `gh workflow run store.yml -f now=true` gives up the running review and sends the newest version. It
  also sends one again that Google turned down, once what they asked for is put right in the dashboard.
- **Something only a person can settle** (Margin taken down by the store) stops it: nothing is sent until somebody asks for it that way.

`node scripts/chrome-store.mts status` says what's live and what's with Google; the **Chrome store** workflow can be run by hand.
Nightlies never go there. The store's page itself (texts, pictures, the answers on privacy) can only be changed by hand, in
its dashboard; what stands there is in [store-listing.md](store-listing.md). Approved and not live for 30 days, a version is a draft again
and has to be sent once more.

**What the store has is in the feed** (`margin:chromeStore`, in each version of it), since Google's approval can come any day and the app has to
know without a new version of its own. It's read where browsers ask for updates, without a key (`node scripts/chrome-store.mts version`),
so it's right too when somebody makes a version live by hand, or the store takes Margin down. `store.yml` compares the two at each look,
and has the feed made again when they differ. In the first steps for Chrome, Edge and Brave, Margin offers the store from 0.2.2 on
(`STORE_FROM`, margin-core `updates/`; 0.1.0 can't show pages, and the store's 0.2.0 and 0.2.1 don't start in a browser Margin started), and the folder in the app until then. Who has the folder keeps it
(margin-core `session/browser_setup.rs` `way`), and so does a build of one's own, which can need more of the extension than the store's has.
Raise `STORE_FROM` when an older extension won't do for the app any more. What to press there is in the browser table (`store`, `app/engines/browsers`).

**Once, by the publisher's owner:**

1. In the [Google Cloud console](https://console.cloud.google.com), a project with the **Chrome Web Store API** turned on, and a service account
   in it, without any role. Its **Keys**, **Add key**, JSON.
2. In the [store's dashboard](https://chrome.google.com/webstore/devconsole), under **Account**, that service account's email (the store takes one),
   and the publisher's ID copied from there. The owner's Google account needs 2-step verification.
3. The two into GitHub's `updates` environment, which only `main` and version tags can read, and the file deleted:
   `gh secret set CHROME_STORE_KEY --env updates < key.json`, `gh variable set CHROME_STORE_PUBLISHER --env updates --body <id>`.

With that key somebody could send Google another extension under Margin's name, for its review. Leaked, it's deleted in the Google Cloud
console, and a new one made.

## The extension's turn

A browser brings an approved extension by itself and puts it in place once the old one is idle. One that's linked to Margin never is: the
link keeps it running. Left at that, it would wait for the browser's next start, which can be weeks away.

- **The extension says that one waits** (`extensionUpdate`, `extension/background/upgrade.ts` `storeUpdate`). Margin says when:
  once nobody is at the Mac, which is a locked or dark screen, or nothing touched for 10 minutes, at two looks half a minute
  apart (`ExtensionTurn.swift`). The extension then starts again as the new one, and its link is back in about a second. Pages aren't loaded
  again, and what's typed in them stays.
- **Not while something would be lost or noticed:** a private window of Margin's, a small window for a link, or a page with sound. It's
  asked again half a minute later.
- **With no Margin running,** the extension takes it in by itself, by the same rule.
- **Once the Chrome Web Store has a newer one** than a browser's, as the feed says, Margin asks that browser to look there now, not in
  some hours (`hostFindUpdate`), at most every 5 hours: a browser asked more often doesn't look.

For Chrome, Edge, Brave and Firefox. Firefox has no such question and looks once a day. Safari's extension is in the app, and the copy
Margin keeps in a folder of its own is started again as before (`hostUpgrade`).

## App and extension a version apart

They get their new versions by different clocks. The app's comes with a restart, so somebody who never quits Margin keeps the old
one for weeks. Firefox brings its add-on within a day, and the Chrome Web Store its extension within hours of it going live. Both are taken in the next
time nobody is at the Mac (above). Google's
and Mozilla's checks can take longer than ours, so the app can be the one ahead too. Either way Margin has to go on working:

- **Both ends leave out what they don't know.** A kind of message or a field neither end has heard of is ignored, and the app is told
  which of its requests an older extension doesn't have ([PROTOCOL.md](PROTOCOL.md)). So nearly every change needs nothing more.
- **Where an older app really can't go on,** the extension says the oldest app it works with: `OLDEST_APP` in
  `extension/shared/oldest-app.ts`, `needsApp` in its hello. An older app stays linked and does what it can. It looks for its
  update, once for each start, and says it in one line in Settings › Apps & Startup, and on the card of a page that can't be
  shown. No window comes up, and nothing is said at each start. Once the newer app runs, the line is gone.
- **A hello of another link version** can't be read, so that extension isn't linked. A newer one is said the same way and
  is in the log; an older one is in the log only (the browser brings its next version by itself).
- **Left out on purpose:** Safari's extension comes inside the app, and an open Safari can go on running the one from before an
  update. That one is older, never newer, so it sets nothing off. A copy of Margin built by hand can't update itself, so it only
  says that it's older.

**When `OLDEST_APP` has to go up:** when the extension stops doing something an app that's out there asks of it (a request or a kind of
message taken out, or one whose meaning changed), or does something in a way that breaks with an older app. New things an older app
doesn't ask for are no reason. It goes up to the version being made, never further.

`tests/link-versions/` has what the two said to each other in each version given out, and `tests/link-versions.test.ts` checks
today's code against all of them: it fails when something is taken out and the number stayed. It can't see a changed *meaning*:
that's for whoever changes it to know. **With each version's release notes:** `node scripts/link-record.mts <version>` writes its record;
the test asks for it.

## What's new, on the website

The card's "i" and Settings open `https://margin.style/changelog/#v0-2-1`: the version with dashes for its dots. **That
address is in every copy given out**, so the page stays there, and a version is on it before its release is public. One that
isn't yet opens the page at its top. A nightly's notes are on GitHub only, beside the nightly.

## The key

An Ed25519 key of Margin's own. The public half is in `updates.json`. The private one is in three places: the Keychain of
the Mac it was made on ("Margin update key"), the maintainer's password manager, and GitHub's `updates` environment
(`MARGIN_UPDATE_KEY`), which only `main` and version tags may read. No command prints it.

- **Lost everywhere:** no Margin out there can be updated any more. Everybody has to download the next one by hand.
- **Leaked:** archives signed with it still have to be signed with the developer's certificate too (check 4). Make a new
  one, put it in a version signed with the old one, and use the new one from the version after that.

## Trying it

`npm run test:updates` updates a stand-in for real: an app made of the same update code, with a bundle id, a signing
identity, a feed and a folder of its own, all gone afterwards. It never touches Margin. Old to new on quit, on restart,
with the app busy, killed meanwhile and started again meanwhile; both channels; and every refusal: a wrong or missing
signature, somebody else's certificate, a changed archive, an older version, a download cut off, no room, a newer macOS
needed, feeds that are gone, unsigned, somebody else's or no feed, no internet, a disk image. One alone:
`npm run test:updates -- quit`. Two run only by their names:

- `helper`: the real margin-helper after an update, and after an install that made macOS lose it. macOS tells you that a login
  item was added.
- `extension`: an app extension in the stand-in, turned on. macOS knows of that one alone all the way, still turned on, and then of
  the new version's. (A second one would be what turns Safari's off.) It isn't Safari's own kind: no browser is touched.
