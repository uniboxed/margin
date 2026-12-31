# Margin

**It's not a browser. It's not a sidebar. It's a new interface for the browser you already use.**

Margin draws its own interface around your pages, with spaces, pinned tabs, folders and a command palette, on top of
Safari, Chrome, Edge and Brave. The browser stays yours: its engine, logins, passwords, sync and extensions all keep
working as they are. And the interface is yours too: a theme in Margin isn't a color scheme, it's the whole UI around
the page, and you can pick one, change one or write your own.

> **Status: early.** Hardly anyone but its maker has used it yet, and that on a Mac. Expect rough edges and changes. The newest build is under
> [Releases](../../releases/latest).

## What makes it different

- **Your browser, not a new one.** Margin works with the browser you already trust instead of replacing it, so
  nothing has to move: not your accounts, not your passwords, not your extensions.
- **An interface you can redesign.** Everything Margin shows (the tabs and spaces, the palette, menus, notices, the
  new-tab page) is drawn by a theme: an HTML template with a slot for the page, and its CSS. A theme decides where the
  page sits and what surrounds it. Thirty-one come built in, and themes of your own can
  be imported.
- **Never inside your pages.** Margin.app draws its interface in its own windows around the browser's, so websites
  are left untouched and the interface doesn't reload or flicker as pages change.
- **Private by design.** No account, no analytics, no ads. Your tabs, spaces, history and settings stay on your Mac. What
  goes online: search suggestions, from your own search engine (on at first, you can turn them off), and sites' own icons;
  the look for a newer Margin, which says nothing about you; the theme catalog, when you open it; what you ask an AI you chose; and themes or Easels you decide to share.
  [PRIVACY.md](PRIVACY.md) has the details.

## Features

- **Pages and apps in one window** (macOS 27 and later): Notes or Music sits where a page would, or beside one in a split.
- **Spaces**: separate sets of tabs, pins and folders for work, home or a project, switched with a click, a swipe or a
  key, and spanning your browser's profiles.
- **Pinned tabs and folders** in each space, kept between sessions.
- **A command palette** on ⌘T: open a page, search, jump to any tab or space, run any action.
- **Sleeping tabs** that free their memory when they haven't been used for a while, and an **archive** of tabs closed
  for being idle, to bring back.
- **Your things come along** from 21 browsers: spaces, pinned tabs and folders from Arc, Zen, Ardia and Cra, bookmarks from
  the others.
- **Keyboard first**: next tab and space on ⌥⌘ + arrows in Safari and ⌃⌘ + arrows in Chrome, Edge and Brave, all changeable
  in Settings.

## Themes

| Theme | Its look |
|---|---|
| **Arcadia** (the default) | a gray frame around the page as a rounded card, space chips, pins and tabs, a dark command bar |
| **Liquid Glass** | macOS's own glass: a floating glass sidebar, glass capsules and a glass command bar over a soft ground in the space's color (the system's real glass in Margin.app on macOS 26 and later, translucent fills elsewhere) |
| **Material** | after Android's: every color worked out from the space's, tabs as a grouped list, big round shapes |
| **8-Bit** | an 8-bit game, calm, light and dark: a dotted paper or night ground, notched corners, pixel type and a coin per space |
| **Windows 95, XP, 7, 11 and Phone** | after Microsoft's, from 1995 on: bevels and a taskbar, the blue task pane, glass, soft layers, tiles |
| **Macintosh, Mac OS 9, Mac OS X** | after Apple's of 1984, 1999 and the first years of the Dock |
| **Ubuntu, GNOME, KDE Plasma, Omarchy** | four Linux desktops: a dock at the side, a header bar, a floating panel, tiles and a bar run from the keyboard |
| **MS-DOS, BeOS, NeXTSTEP** | two panels of text and a command line, yellow tabs and a Deskbar, black title bars and a dock of tiles |
| **shadcn, One UI, IBM Carbon** | the looks of design systems: hairlines, big round cards over a taskbar, ruled tables under a black header |
| **Mondrian, Transit Map, Nothing OS** | tabs as blocks of color, lines and stations for very full lists, a display made of dots |
| **Linear, Vercel, Raycast** | a mark for every tab's state, black and white on a grid of thin lines, the whole sidebar as one command bar |
| **Airbnb, Duolingo, Teenage Engineering** | small 3D icons and a round search, thick buttons that sink, a pocket machine with one orange knob |

The themes are Margin's own drawings, in the style of the things they're named after. Those names belong to their
owners, and Margin isn't connected with them.

All of them are in the theme store inside Margin (a space's menu › Change Theme…), with pictures and each one's options.

A theme is HTML and CSS only, no JavaScript. Margin renders it from its own data, runs its buttons as checked
actions, and gives it behaviors like drag and drop, resizing and menus through attributes. Imported themes are
sanitized and drawn in a page that can't run scripts or reach the network, and a security suite attacks that page on
every change. [Writing a theme](app/shared/ui/themes/README.md) explains the files, the bindings and how to import one.

## Browsers and systems

| | macOS | Windows | Linux |
|---|---|---|---|
| Safari | ✓ | — | — |
| Chrome, Edge, Brave | ✓ | early preview | coming soon |
| Firefox | in progress | coming soon | coming soon |

Safari only runs on Apple's systems, so there's no Safari to work with on Windows or Linux (— in the table).

On the Mac, Margin needs macOS 14 or later, on Apple silicon or Intel. It shows pages and apps inside its own window from
macOS 27 on; before that there's only the window itself.

## Install

**On a Mac**, Apple silicon or Intel. macOS 27 or later for pages and apps inside Margin's window; on macOS 14 to 26 pages
open in your browser's own window.

1. Download **Margin-x.y.z-macOS.zip** from the [latest release](https://github.com/uniboxed/margin/releases/latest), open it,
   and move **Margin.app** to your Applications folder. It's signed and notarized by Apple.
2. Open Margin.app. The first start brings your things over, or starts empty, then shows the steps for your browser:
   - **Safari:** turn Margin on under Extensions, and allow it on every website.
   - **Chrome, Edge, Brave:** turn on Developer mode on the extensions page and drag Margin's folder onto it. The Chrome Web
     Store has an older version, which doesn't work with this one yet.
3. Give Margin the permission macOS asks for before one app may place another's windows. On macOS 27.3 it's called **System &
   App Protection Override**. What Margin sees this way stays on your Mac. We don’t collect it, and it isn’t sent to anyone.

From 0.2.0 on, Margin updates itself: a new version comes in while you use it and is in place the next time Margin starts.
Coming from 0.1.0, download the new one by hand once.

[**Every step, and why each permission is asked**](docs/INSTALL.md)

**Firefox on the Mac** works from source for now. Firefox keeps only add-ons signed by Mozilla, and no release has Margin's
signed one yet ([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)).

**Windows:** the release has an early preview (x64 and Arm). It isn't signed and isn't ready for everyday use.

### From source

To build and install Margin from source on a Mac, with Xcode, Node 26 and Rust:

```sh
npm ci
npm run safari    # builds Margin.app with Safari's extension and installs it in ~/Applications
```

Then turn Margin on in Safari → Settings → Extensions. For Chrome, Edge or Brave, load `dist/chromium/` as an unpacked
extension (`chrome://extensions`, Developer mode). [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) has the details,
including a development build without Xcode. Where a new browser, OS or feature goes:
[docs/EXTENDING.md](docs/EXTENDING.md).

## How it works

Margin has two halves. The **extension** lives in the browser and owns the tabs and their state. **Margin.app** draws
the interface around the browser's windows and keeps your spaces, pins and settings. They talk over a local,
token-protected link that never leaves your computer ([docs/PROTOCOL.md](docs/PROTOCOL.md)).

```text
extension/          the browser extension every browser shares (TypeScript)
  engines/          what differs per browser: webkit (Safari), chromium, gecko (Firefox)
app/                Margin.app
  shared/           core (Rust), the connector for Chrome, Edge and Brave (Rust), the page drawn over each window
    ui/             the runtime that renders themes; themes/ has the built-in ones, and how to write one
  engines/          the app's per-browser side
  platforms/        macos (Swift), windows (Rust), linux (later)
docs/               the protocol, the data, the profile switch, the Windows notes
brand/              Margin's logo: the app icon, the mark, the lockups, web icons (and how to use them)
```

## Contributing

Issues, ideas and pull requests are welcome, and so are themes. [CONTRIBUTING.md](CONTRIBUTING.md) covers building,
testing and the commit style. Please report security problems privately ([SECURITY.md](SECURITY.md)), and follow the
[code of conduct](CODE_OF_CONDUCT.md).

## Code signing policy

Margin for macOS is signed with an Apple Developer ID and notarized by Apple. For Windows, Margin has applied to the
SignPath Foundation: once accepted, Windows releases get free code signing provided by
[SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/). (Windows builds
up to then, v0.1.0 included, are unsigned.)

Only programs built from this repository by its GitHub Actions release workflow are signed, never anything from
elsewhere.

- **Committers and reviewers:** the [members of the uniboxed organization](https://github.com/orgs/uniboxed/people).
  Changes from anyone else, such as pull requests, are reviewed by a member before they're merged.
- **Approvers:** the [owners of the uniboxed organization](https://github.com/orgs/uniboxed/people), who approve each
  signing request by hand.
- **Privacy:** no account, no analytics, no ads. Beyond what you ask for, Margin sends what you type in its command bar to
  your search engine for suggestions (you can turn them off) and fetches the icons and style sheets of the sites you visit
  ([PRIVACY.md](PRIVACY.md) has the details).

## License

Copyright © 2026 The Margin authors.

Margin is free software: you can use, study, share and change it under the
[GNU General Public License, version 3 or later](LICENSE). Anything built from Margin and shared with others must be
shared under the same license, with its source. The built-in themes' fonts, and the open icon sets a few of them use,
keep their own licenses, each beside its files. The
[offline website directory](app/shared/core/websites/NOTICE.txt) uses Google's Chrome UX Report (CC BY 4.0) and the
Majestic Million by Majestic 12 (CC BY 3.0).
