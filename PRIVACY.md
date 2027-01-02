# Privacy

Margin keeps its library on your device. There is no Margin account, advertising or analytics. Online features
include search suggestions, the look for a newer Margin, error reports if you say yes to them, optional sharing and the
web AI you can choose for Ask.

## Asking a question

**On This Mac** uses the model on your Mac where available. If you choose a web AI, Margin asks for your agreement
before the first question to that provider. It uses the provider’s own sign-in, or a key you paste, which Margin keeps in
this Mac’s Keychain. Requests count toward your plan or your key.
The provider’s rules for storage and use of your questions apply. Connecting a plan does not use it for automatic
Brief updates. Installing or updating a provider’s program can download software and change your shell settings.

- **What the AI sees.** Your question, earlier messages needed for the answer, and a summary of the window.
  That can include space and folder names, shortened tab titles, site names, app names, pins, the theme and
  changed settings. The summary uses sites in place of full web addresses. Text you type or ask it to read
  can contain addresses or personal details. Use **See What’s Sent** to inspect the context.
- **When it needs more.** A question can look up matching tabs, archive or history entries. Margin asks
  before sharing download names. Private windows stay out of Ask. Ask has no access to the password store or cookies.
- **On a website.** Approve a page for this task before your AI receives excerpts, headings or tables.
  Selected text, visible control labels and possible unfinished edits each need separate permission.
  The edits check reports a flag only. Recheck Locally looks again for quoted words on that page without
  sending another question. A page can contain private information even when sensitive fields are skipped.
  Keep banking, sign-in pages, codes and personal details out of Ask.
- **Acting on a page.** After you allow controls, Ask can scroll. Review each supported link, disclosure,
  fill or choice before it runs. The site can receive input or save a choice immediately. Stop cancels
  remaining work. It cannot undo a request a site already received. Complete submissions yourself.
- **Pictures.** A screenshot uses the browser extension to capture the visible page. Review it locally.
  Copy Image puts it on your clipboard. Send Text shares the recognized words with the AI. Pasting a
  reference picture into Ask adds editable colors to the draft. The AI receives no image in either case.
- **Conversations.** Margin saves chats and a record of changes on this computer. Closing the panel keeps the
  conversation. Chats expire after 90 days without a new message, or sooner if you clear the corresponding
  history or reach the limit of 200 chats. The oldest messages can be dropped from a long chat. Margin keeps
  these conversations separate from the connected program’s normal chat list. Clearing local history cannot
  erase copies a provider may retain. A change you made, such as a named theme, can outlive its chat.
- **Requests and reports.** Margin removes recognized titles, site names and other private details when it
  prepares a draft. Review what remains, including version information. Opening the form sends the text
  to GitHub in the address, which can also appear in browser history. Searching existing issues sends the
  search words there. You decide whether to submit a public issue. Report security concerns privately.

## What stays on your device

- **Include app activity** on the Brief page is off by default. Turning it on records the names,
  identifiers and last display times of native apps shown in that space (up to 128 records across
  spaces). It reads no document contents. **Stop and clear app activity** clears that space’s list.
- **Remember for 7 days** is off by default for each space. By default, quitting clears app activity
  and its setting. Enabling memory keeps that space’s current and future
  entries in a local JSON file under Margin’s app data folder, along with the two settings. Each entry
  expires after seven days. Margin removes expired entries on launch if it was closed. **Keep only until
  quit** removes the space’s disk copy. The settings last until you change them or remove the space.
  Chat transcripts, raw attachments, browsing history and calendar events stay out of this file.
- **Related activity** compares the records on the Brief page locally. **Show calendar** asks for
  access to today’s and tomorrow’s events. Their titles and times stay on this Mac.

- **Your spaces, pinned tabs, folders, archive and settings** are kept in Margin.app's folder on your Mac
  (`~/Library/Application Support/Margin/`). Ask can include details as described above.
- **Your open tabs** (their addresses, titles and icons) are read so Margin can show them in its interface. The extension
  keeps a list of them in the browser's own storage for extensions, on this computer. Margin’s
  diagnostic logs exclude page addresses, titles and page content.
- **Website shortcuts** come from a directory built into the app and from pages already shown in the command bar.
  Looking up a name in the directory happens on your device, even with history off. Margin contacts the suggested
  site only if you choose to open it. Search engine suggestions are a separate setting.
- **What the command bar learned** (Margin.app): for each text you typed in it, the row you picked, how many times
  and when, so typing it again puts that row first. Kept in Margin.app's folder only (at most the last 500 picks,
  each forgotten as it ages), never in the browser's storage or its sync, never in Margin's logs (they say how many,
  not what). Use **Clear What It Learned** under Settings → Browsers → Search to forget these picks
  and keep your visits. Clearing all history also clears the picks.
- **Your history in Margin** (Margin.app): the pages you visit in the tabs Margin opens for you (their address,
  title, when, and which of Margin's tabs and spaces they were in), so the command bar can find them again. Only web
  pages, never a private or incognito window's, never a tab of your own outside Margin. Kept in Margin.app's folder
  only (`data/app/history/`), on this computer: never in the browser's storage or its sync, never in Margin's logs
  (they say how many, not which). Ask can use matching visits as described above. At most 90 days and 50,000 visits, the oldest going first.
  Your browser’s own history is separate. In Settings, “Keep history” turns recording off (nothing more is
  kept and none is shown; it offers to clear what was kept); “Clear history” removes the last hour, today or all of
  it; a page's ✕ in the command bar removes it.
- **Private windows** (Margin.app on a Mac): a private window opened from Margin shows private pages of your browser.
  Your browser handles private browsing. You decide in its settings whether Margin's extension may be in private windows,
  and it isn't until you allow it there.
  - **If you allow it**, Margin sees the private pages it opened itself, so its sidebar and toolbar can show them: each
    page's address, title and icon, whether it's loading or playing sound, and whether Back and Forward lead anywhere.
    The extension passes this to Margin.app on this Mac and no further. It's kept in memory until the page closes. It's never
    written down, never in Margin's logs and never sent to anyone. Margin doesn't read what's on the page. Until the
    browser quits, the extension remembers the numbers of the windows it opened, to close them if Margin is gone.
  - **Private windows you open yourself** in your browser stay unread. The browser tells the extension about them too once
    you allow it, and the extension drops that at once. Margin.app only learns how many are open. A page you move out of
    Margin into a window of your own counts as yours from then on: Margin forgets it.
  - **If you don't allow it**, your browser's own private window is shown inside Margin, and Margin knows only which
    browser it's in and the window's number.
  - **Either way** nothing of a private page is in your spaces, history or archive, and nothing comes back after Margin
    quits. Margin's logs say the browser, the window's number and how long it took. Ask can’t read it. Files you download
    and bookmarks you add stay. If you let the Library list your downloads folder, it lists those files too. Margin
    doesn't write down which ones came from a private page: it keeps their names from Ask until it quits, and after that
    Ask can be told them as it can any other file's in that folder.
  - **Typing.** The command bar of a private window asks no search engine while you type, and it doesn’t learn from what
    you pick. In a normal window with suggestions on, what you type goes to the search engine before you press
    ⇧⌘Return. To type in private, press ⇧⌘N first.
- **Firefox's recently closed windows:** Margin takes its own windows out of that list as they close, so they don't push yours out.
  It looks through the list for them, on your device, and keeps nothing of it.
- **Media and Downloads** use the same history entries and clearing controls. A visit can record audio or video
  playback and clicks on explicit download links. Margin keeps the source page, without the media or download
  address. A request may have failed or been cancelled. "Show My Downloads" on your Mac shows the files in your Downloads
  folder, or in one you choose, and lets Margin watch that folder, so it can tell you when a download from a page in Margin
  starts and ends. File names stay out of diagnostic logs. Ask can share names with your permission. "Stop Showing" ends it. Clearing
  history leaves the files alone.
- **Easels and Boosts** stay local unless you choose to share them. A local file export or copy to the clipboard
  can include the links, notes and pictures you added.
- **The link between the extension and Margin.app** is a connection on your own computer (`127.0.0.1`) protected by
  a secret only the two of them know. Nothing on it goes over the network.

## Bringing things from another browser

After you choose a source and ask to bring things over, Margin reads the supported files on your Mac.
For a protected folder you choose the folder yourself. You can also choose a bookmarks file. An untouched
first space can receive items in one press. In an existing library you review a preview first.

Depending on the source, Margin can bring over profile names, bookmarks, spaces and folders. Open tabs
go into available places in the Archive without loading the pages. Margin looks up icons only for those
addresses and sites in a temporary local copy of the icon database, then removes the copy. A bookmarks
file can supply its own icons. Import sends nothing over the network and skips passwords, cookies and
browsing history. Margin keeps a local record of what it added so you can **Take Out** that import.

## Requests for pages you visit

Margin makes these requests without cookies for sites you visit.

- **Search engine suggestions** in Margin's command bar are on by default. As you type, Margin can send search
  text to your search engine for suggestions, without cookies: the one set in Safari, or the one you choose in Margin's
  Settings. Turn off **Suggestions while you type** under
  Settings → Browsers → Search to stop sending that text. Local website matches still work.
- **A site's icon, in Safari**, which doesn't give extensions the icons of open tabs: the icon the page names, or
  the site's own `/favicon.ico`. In Chrome, Edge and Brave, Margin uses the icons the browser already has.
- **The cover of what's playing**: when a page with music or a video names a picture for it, Margin fetches that picture
  from the address the page gives, to show it beside the title.

## Looking for a newer Margin

Margin.app on a Mac asks `updates.margin.style` whether there is a newer version: soon after it starts, every four hours
while it runs, and after the Mac wakes. The request says “Margin”. It doesn’t say which version you have, which Mac or
macOS, or who you are, and it has no cookie or number of yours.

- **Who sees it.** The address is a small server of ours at Cloudflare that hands on one file from this project’s GitHub
  repository. It writes nothing down. As with any request, Cloudflare sees your IP address and the time. If that address can’t
  be reached, Margin asks GitHub for the same file.
- **The download** comes from GitHub, which sees your IP address and which version you download. By default Margin fetches a new
  version by itself and puts it in place when it quits. Turn off **Download new versions by itself** under Settings → Apps &
  Startup, and it comes only when you press Download. Margin still looks whether there is one.
- **Before anything is replaced**, Margin checks two signatures: that the file is the one we made, and that the app in it is
  from the same developer as the one you have.
- **Margin’s add-on in Firefox.** Firefox looks for a newer one itself, about once a day, at the same address. Its request has
  what Firefox tells every website (its version, that it’s on a Mac, your languages) and no cookies. It doesn’t say which
  Margin you have. The add-on comes from GitHub, and Firefox takes it only with Mozilla’s signature. To turn this off, open
  Margin on Firefox’s Add-ons page and set **Allow automatic updates** to Off.

A Margin you built yourself never looks and never updates itself.

## Error reports

Off until you say yes. When something has gone wrong in Margin itself, it asks you once in that version whether to send error
reports. Until you press **Send**, nothing goes out. **Don’t Send** throws away what it had noted. Change it any time under
Settings → Apps & Startup, **Send error reports**.

This is a whole report:

```json
{ "macos": "27.3.1", "errors": [{ "margin": "0.2.2", "kind": "warn", "at": ["HostEngine.swift:2121"], "times": 3 }] }
```

- **What’s in it.** For each error, the line of Margin’s own code it came from, how often it happened, and the version of Margin
  it happened in. And your version of macOS. `kind` is one of four: a warning in Margin’s log, a card that said a page or an app
  couldn’t be shown, an error in a script of Margin’s window, or a crash. Of a crash only the places in Margin’s own file are
  taken from the report macOS leaves on your Mac.
- **What’s never in it.** Anything about you or what you do: no address, title, site or app name, no file name of yours, no text
  from the log, no time, nothing from a page, and no number that tells your Mac from another. Your Mac’s model and language
  aren’t in it either. Nothing that doesn’t have the form of such a place can get in: the app checks each one, and the server
  throws away a whole report with anything else in it.
- **Where it goes.** To `errors.margin.style`, a small server of ours at Cloudflare, over an encrypted connection without cookies.
  It adds the report to a count for that day and that place, for 180 days. It can’t say which reports came from the same Mac. As
  with any request, Cloudflare sees your IP address. The server uses it to stop a flood of reports, and never writes it down.

The code for both ends is open: [docs/ERROR-REPORTS.md](docs/ERROR-REPORTS.md). A Margin you built yourself never asks and never
sends any. Errors in the browser extension aren’t reported.

## Optional workspace sharing

The Mac app uses `margin-workspace.margin-1f0.workers.dev` for the actions below. You can
[override or disable that server](cloud/workspace/README.md). Local Easels, featured Boosts, codes, file
lists and history work offline.

- **Share a copy** sends an encrypted copy of the whole Easel. **Join** reads that shared copy. While it is open,
  edits go to the server and Margin checks for changes. The operator can see your IP address, timing, the room
  identifier, revision and encrypted size. Keep the invitation private. It contains the key, and anyone with it
  can read, change or end sharing. Paste it into Margin, even if it looks like a web address. Anyone who receives
  the link can keep a copy. The supplied server removes shared content on Stop sharing or after 30 days without
  edits. Neither action deletes anyone's local copies.
- **Community** fetches public Boost settings. **Publish style** sends color, typeface, size, motion and image
  settings. These are public and may be copied. Margin excludes your site address, account details and page
  content. There is no individual publisher record or withdrawal control.

## Themes

Margin saves edits and themes made in Ask locally. Publishing is a separate choice. For a design request,
the AI can receive your words and the current part of the theme’s template, including its styles and actions.
The design starts without earlier chat messages, tabs or page text. Margin checks the HTML and CSS and tries
each drawing in light and dark with invented data. It takes no picture of your window. Themes, including
ones you import, can’t run scripts or reach the network.

Opening the theme catalog in Settings requests a signed list from `margin-themes.margin-1f0.workers.dev`.
Installing a theme downloads its package. The service sees the connection's IP address and timing. When you
share a theme or send a report, Margin registers a public key for this installation and signs submissions with
the corresponding private key on your Mac. Uploads include the package, display name and tags. Published themes
are public. Reports include the reason and any note you submit. The service retains a keyed hash of the
reporter's network to count reports from distinct networks.

## Permissions

**Placing windows on a Mac.** macOS asks you to let Margin control other apps' windows. It's called Accessibility, or
System & App Protection Override from macOS 27.3. Margin uses it to put your browser's windows and your apps inside its
own window, to press their buttons for you, and to see which window is in front. What Margin sees this way is used at
once and stays on your Mac. We don't collect it and it isn't sent to anyone. Window titles and
text read this way stay out of Margin's logs.

**Every website.** Margin asks for access to every website because any of them can be open in Margin. On a page it reads what its
interface shows: the page's icon, its background color, what's playing, and where it is in the tab's history. It notices
whether something you typed isn't sent yet, so that tab isn't put to sleep; what you typed is never read out. In Margin's own window it
also answers ⌘T, the trackpad's swipes and clicks on links that open something new. It adds nothing you can see to a page but a
Boost you made for that site.

## Questions

Ask in [the repository's issues](https://github.com/uniboxed/margin/issues), or report something sensitive privately
through [the Security tab](https://github.com/uniboxed/margin/security/advisories/new).

Margin is free software: everything above can be checked in its source.
