# Privacy

Margin collects nothing about you. It has no accounts, no analytics, no ads and no servers, and it never sends your
browsing anywhere.

## What stays on your device

- **Smart Intelligence on Mac** can summarize a selection or excerpt that you attach. The on-device
  model receives the text and its app name or page title. Closing chat clears the conversation.
  Only **Add to Brief** keeps a reviewed summary with its source label and time in this space.
  **Clear saved summaries** removes them. Margin keeps up to eight per space, 32 in all.
- **Compare page** and **Compare editor** are opt-in for the current panel. They read the first
  1,800 characters of the supported page or focused editor when you start, when the panel regains
  keyboard focus and when you press **Check now**. Margin uses the page or editor identity to
  guard against switching sources. Stop comparing or close the panel to discard both excerpts.
  **Summarize changes** sends the two displayed passages and source label to the on-device model.
  **Auto-draft changes on this Mac** makes that request when a check finds a new change. It starts
  off for each comparison. Saving the answer to your Brief takes a separate press.
- **Include app activity** on the Brief page is off by default. Turning it on records the names,
  identifiers and last display times of native apps shown in that space (up to 128 records across
  spaces). It reads no document contents. **Stop and clear app activity** clears that space’s list.
- **Remember for 7 days** is off by default for each space. By default, quitting clears app activity,
  the app activity setting and saved summaries. Enabling memory keeps that space’s current and future
  entries in a local JSON file under Margin’s app data folder, along with the two settings. Each entry
  expires after seven days. Margin removes expired entries on launch if it was closed. **Keep only until
  quit** removes the space’s disk copy. The settings last until you change them or remove the space.
  Chat transcripts, raw attachments, browsing history and calendar events stay out of this file.
- **Attach this space’s Brief** previews a limited set of saved summaries, included app names, recent
  web titles and times. Asking a question sends the preview to Apple’s on-device model. **Related
  activity** compares the records on the Brief page locally without a model request.

- **Your spaces, pinned tabs, folders, archive and settings** are kept in the browser's own extension storage and,
  on a Mac, in Margin.app's folder (`~/Library/Application Support/Margin/`). They never leave your computer, except
  through your browser's own sync if you use it.
- **Your open tabs** (their addresses, titles and icons) are read so Margin can show them in its interface. They're
  kept on your device only, and Margin's logs never contain page addresses, titles or page content.
- **Notes on sites' style sheets.** For a site whose style sheet files are named by their contents (most large
  sites), Margin keeps a short note of which of their rules it adjusts to fit the page beside its interface, so the
  next visit is faster: the site's address, the files' addresses and fingerprints of those rules, never the page's
  content. Kept in the browser's extension storage, a day at most per entry, at most 1 MB in all, never sent
  anywhere.
- **Website shortcuts** come from a directory built into the app and from pages already shown in the command bar.
  Looking up a name in the directory happens on your device, even with history off. Margin contacts the suggested
  site only if you choose to open it. Search engine suggestions are a separate setting.
- **What the command bar learned** (Margin.app): for each text you typed in it, the row you picked, how many times
  and when, so typing it again puts that row first. Kept in Margin.app's folder only (at most the last 500 picks,
  each forgotten as it ages), never in the browser's storage or its sync, never in Margin's logs (they say how many,
  not what). Settings › Browsing › "Clear what the command bar learned" removes it.
- **Your history in Margin** (Margin.app): the pages you visit in the tabs Margin opens for you (their address,
  title, when, and which of Margin's tabs and spaces they were in), so the command bar can find them again. Only web
  pages, never a private or incognito window's, never a tab of your own outside Margin. Kept in Margin.app's folder
  only (`data/app/history/`), on this computer: never in the browser's storage or its sync, never in Margin's logs
  (they say how many, not which), never sent anywhere. At most 90 days and 50,000 visits, the oldest going first.
  Margin never reads your browser's own history. Settings › Browsing: "Keep history" turns it off (nothing more is
  kept and none is shown; it offers to clear what was kept); "Clear history…" removes the last hour, today or all of
  it; a page's ✕ in the command bar removes it.
- **The link between the extension and Margin.app** is a connection on your own computer (`127.0.0.1`) protected by
  a secret only the two of them know. Nothing on it goes over the network.

## The only requests Margin makes

- **Search engine suggestions** in Margin's command bar are on by default. As you type, Margin can send search
  text to your selected engine for suggestions, without cookies. Turn off “Show search suggestions in the command
  bar” under Settings → Browsing to keep these suggestions off. Local website matches still work.
- **A site's icon, in Safari**, which doesn't give extensions the icons of open tabs: the icon the page names, or
  the site's own `/favicon.ico`. In Chrome and Edge, Margin uses the icons the browser already has.
- **A page's own style sheets, fetched again**, when the page loads one its own scripts can't read (from another
  of its addresses): Margin reads it to fit the page beside its interface. Only sheets the page itself uses, and
  never one on a local network unless the page is on one too.

## Themes

Themes you import are HTML and CSS only. They're shown in a page that can't run scripts or reach the network.

## Permissions

Margin asks for access to every website because it lays each page out beside its interface, as you browse. It
reads only what it needs to do that and to show your tabs, and it changes nothing on a page beyond its layout.

## Questions

Ask in [the repository's issues](https://github.com/uniboxed/margin/issues), or report something sensitive privately
through [the Security tab](https://github.com/uniboxed/margin/security/advisories/new).

Margin is free software: everything above can be checked in its source.
