# Finding, changing and sharing themes

Open Themes to try a built-in look, install a checked package or link a folder you’re working on.
Use **Edit Theme** for a change by hand. To describe a new one in words, use **Ask**. See [section 5](#5-making-a-theme-in-ask).
Both kinds of edits stay in your library. You can edit by hand with AI turned off.

The store distributes packages people choose to share. It has no Margin accounts. An installation gets a key
when it first needs to sign an upload or report. A package from the store or a linked folder goes through the
same checks as an import (`checkPackage` and `sanitizeTheme`). It can contain no JavaScript or remote resources.
An edit made in Ask consists of choices that Margin already knows how to draw.

## The parts

```text
Margin.app ──────────────► themes server (Cloudflare Worker)
  The theme store (margin://themes)      /v1/themes …    D1: keys, themes, versions, reports
  install: verify signature,             SQLite Durable Objects: packages, signed index
    the same import check + preview
```

- **Server code in this repo** (`cloud/themes/`, TypeScript, Wrangler), next to the app's code it shares (the zip
  reader’s caps, `theme.json`’s schema). The signing key lives only in Worker secrets. The repo contains the public service URL, database identifier and verification key.
  Keep signing credentials and the review password out of code, logs and issues.
- **Cloudflare Workers Free** hosts the API on workers.dev, D1 keeps records and SQLite-backed Durable Objects
  hold files and count limits. See [deployment and quota notes](../cloud/themes/README.md). R2 has metered
  overages and is excluded. Browser Rendering is outside this deployment.
- **The free plan gives a request 10 ms of CPU**, and Margin's full theme check takes about 18–35 ms (measured on an M-series
  Mac: Arcadia, Pixel, Material). So the server never runs it. The check that matters already runs on every device:
  Margin checks a theme before it's uploaded and every time it's installed or loaded, and refuses it there. The server
  checks only what's cheap: the size, the zip's shape and caps, `theme.json`'s fields, the sha256. A theme that
  slipped past an altered app is refused on every device that installs it, and review hides it.

## A theme's page

The page of one theme is drawn in that theme's own look (decisions/2026-12-28-a-themes-page-in-its-own-look.md): `ui/theme-store/worn.ts`
puts the page in a root with the theme's sheets and its window's class, `ui/theme-store/page.ts` brings it in over the list and back, and the
app reads the theme for it (`host.wearTheme`, app/shared/host/overlay.ts: one of the few it keeps read). Its Light and Dark switch turns the page with
the pictures. A theme that draws the store in a part of its own (`own-theme-store`) needs nothing more.

## Where each piece goes (docs/HOSTING-CORE.md, "follow the architecture")

| Piece | Where |
|---|---|
| The store's rules: the index read and its signature checked, versions compared, an update offered, an installed theme's source (`store`, `linked`, `file`), a linked folder's reload rule, the install's key and the proof of work | margin-core (`data::themes` and `data::theme_store`), one copy for the Mac and Windows |
| HTTP, watching a linked folder (FSEvents) | the platform: mechanism only. The Mac's; Windows has neither the store nor Load Unpacked |
| The checks (`checkImport`, `sanitizeTheme`) | `app/shared/ui`; the server runs only the zip reader and `theme.json`'s schema |
| The theme store and Share | Margin's own UI parts (`app/shared/ui/theme-store/`, closed to the theme: only Margin's words), in every theme's colours |
| Uploads, moderation, limits | the server |

## 1. Load unpacked (first: everything else uses it)

- The theme store's **Load Unpacked…** picks a folder. Margin keeps a link to it (not a copy) and draws it as the
  space's theme, its page saying that Margin follows a folder.
- Margin watches the folder. On each save it reads the folder again (the same caps as a folder import), checks it, and
  redraws. A theme that fails keeps the last good version on screen, with the reasons shown under Load Unpacked… (file
  and rule, the same words the import uses).
- **Unlink** stops following the folder: the theme stays as it was last drawn, as a copy. A linked theme is per Mac, like
  imports.
- `npm run theme:check <folder>`: the same check from the command line (for people writing themes and for the skill).
- The checker and packer list potential motion issues with line numbers. Import previews and linked folder
  updates show a summary. These suggestions leave the CSS intact and never block a valid theme.

## 2. No accounts: an anonymous key per install

Nobody signs up (2026-11-25). The server still has to tell installs apart, for the daily limits and for who may
update a theme, so each install has a key of its own:

- **The key**: an Ed25519 key pair Margin makes the first time it's needed. Its private half is a file in Margin's own
  data folder (`theme-store/key`, readable by the person only), never sent anywhere. (Not the Keychain, decided
  2026-11-25 while building it: a login-keychain item asks the person again whenever Margin is signed differently, as
  development and release builds are, and iCloud Keychain needs a provisioned keychain group a Developer ID app doesn't
  have. A file never asks, and is backed up with Margin's data. So the key is per Mac for now.) The server knows only
  the public key, and its id (the first 16 bytes of the public key's SHA-256, in hex).
- **Registering it costs a proof of work**: the server hands out a challenge (random, signed by the server, valid 10
  minutes), and the app finds a nonce whose SHA-256 with the challenge and the public key starts with enough zero bits
  (28 zero bits: about 1.6 seconds on an M-series Mac's cores, measured in margin-core, once per install). This is invisible to people, and it makes minting thousands of keys
  slow and costly for a script.
- **Every request after that is signed** with the key: the method, the path, the time and the body's SHA-256. The server
  refuses a time more than 5 minutes away and a signature that doesn't verify.
- **Uploads and reports.** Only the key that first uploaded a theme can publish updates to it. Each key can
  report a given theme once. Limits also apply per network.
- **Blocking**: the reviewer can block a key from the review page; its uploads are hidden and its requests refused.

## 3. Upload from inside Margin

- On macOS the Share confirmation checks the saved theme’s CSS locally, even while a different theme is
  on screen. Any motion advice appears before confirmation. Cancelling sends nothing to the store.
- **Share…** on an imported or linked theme asks first, then uploads the theme as it's stored.
- The app sends the `.margintheme` package. The server, in order:
  1. checks the signature, and the key's and the network's rates (5 uploads a day per key, 20 per network);
  2. checks its size, its zip's shape and caps and its `theme.json` (the full check is the app's, before it uploads and
     on every device that installs it: the free plan's 10 ms of CPU is too little for it here);
  3. stores the package in a SQLite-backed Durable Object named by its SHA-256;
  4. records a version, in review.
- **Review**: a key's uploads are reviewed by the maintainer (a small admin page behind a secret: the theme's
  facts and its package, approve or reject, block the key) until two of them are approved. After that the key is trusted:
  its new versions publish at once and can still be reported. Reports (`POST /v1/reports`, one per key per theme) hide a theme
  after three from different networks, pending review.
- **The author's name** is the one in its `theme.json` (40 characters at most, controls and bidi characters
  removed), shown with the key's short id so two authors can't pass as each other.
- Names: unique slugs; names that impersonate Margin, Apple or another author are refused in review.

## 4. The theme store (find, choose and install)

Since 2026-12-27 it's a page of Margin's own, `margin://themes` (`app/shared/ui/theme-store/`,
decisions/2026-12-27-theme-store-page.md). Before, a category of Settings.

- **Every way to change a theme opens it**, for the space it was opened from: a space's menu and editor, Settings ›
  Appearance, "Themes" in the command bar. Only in Margin.app's own windows, where each space has a theme of its own.
- **A card for each theme**: Margin's own, the ones added (a file, a followed folder, the store) and the store's not here
  yet. Its picture, name and tagline; resting on the picture turns it to the description and what can be done. Search,
  groups and three orders.
- **A theme's page**: large pictures light and dark, every fact Margin knows, Use in this space, Try It, Use in any or
  every space (Margin's bar at the window's foot has Undo), Use it for new spaces; each space tried in keeps its own Put
  Back, and one not shown comes in front; for one from outside Update, Share…,
  Save a Copy…, Report…, Unlink, Remove…. Save a Copy is the theme as Margin keeps it, as a .margintheme file where the
  person says; Import Theme… reads it back. Not for Margin's own or one made in Ask (decisions/2026-12-27-theme-copies.md).
- **A theme's options** (`app/shared/ui/theme-options.ts`, decisions/2026-12-27-theme-options.md), on its page, saved as
  they're changed and drawn at once wherever the theme is in use:

  | Option | Values | Which themes |
  |---|---|---|
  | Light or dark | Automatic, Light, Dark | all (Mac) |
  | Accent color | the theme's own or the space's, eight colors, any other | all |
  | Space's color in the window | None, Normal, More, Most | all but MS-DOS; no None where there's none to begin with |
  | Font | the theme's own, System, Rounded, Serif, Mono | all |
  | Text size | Small, Normal, Large, Larger | all but MS-DOS, and the ones people add |
  | Row height | Compact, Normal, Roomy | all but Mondrian and MS-DOS |
  | Favorites | Small, Normal, Large | those that draw them as tiles (all but GNOME, Windows 7, Windows XP, Windows 95, MS-DOS, Linear) |
  | Corners | Square, Less, Normal, More | all but those that are square all through (`SQUARE` in `ui/theme-options.ts`) |
  | Space around the page | 0 to 28 px | those whose page can stand apart (`GAPS` there) |
  | Shadow around the page | None, Normal, Soft, Deep | all but those whose page has a line for its edge (`LINED` there) |
  | Sidebar position | as in every theme, Left, Right | all |
  | Sidebar width | px, the same in every theme | all |

  And each theme's own (`app/shared/ui/theme-own-options.ts`):

  | Theme | Its own |
  |---|---|
  | Arcadia | Selected tab: White, In the space's color |
  | 8-Bit | Palette: Arcade, Handheld, Berry, Ink. Pattern |
  | Liquid Glass | Panels: Glass, Clear Glass, Solid. Behind them: Silk, Plain color |
  | Material | Color style: Tonal, Vibrant, Expressive, Neutral |
  | Mondrian | Colors: Primary, Secondary, Faded |
  | Transit Map | Each site's color. Thinner rows as tabs add up |
  | Windows 11 | Selected tab. Color wash: Off, Normal, Strong |
  | GNOME | Header bar. New Tab button. Selected tab |
  | IBM Carbon | Shade: White and black, Two grays. Selected tab |
  | shadcn | Base color: Neutral, Stone, Slate, Moss. Selected tab |
  | One UI | Space's name: Large, Small. Selected tab |
  | Nothing OS | The dot, any color. Names in dots or plain letters. Space's name |
  | Windows Phone | Tiles in many colors or the accent. Space's name |
  | Mac OS X | Appearance: Blue, Graphite. Pinstripes |
  | Windows 7 | Light across the glass |
  | Windows XP | Color scheme: Blue, Olive, Silver |
  | Windows 95 | Color scheme: Standard, Rainy Day, Brick, Desert, Spruce, Rose |
  | Macintosh | Screen: White, Phosphor, Portable. Desktop pattern: each space its own, or one for all. Icons: black and white, or in their colors |
  | BeOS | Colors: Yellow, The space's, Ember. Drawn: Flat, Soft |
  | Linear | Colors: Gray, Midnight, Dusk and more. Contrast of its lines. Rows show a mark, an icon or both |
  | Vercel | Grid lines: With crosses, Lines alone, None. Dots beside tabs. Addresses and numbers in Geist Mono or not |
  | Airbnb | Spaces' icons: Small and 3D, As you chose them, Names only. Hearts on favorites. Sites under pinned tabs |
  | Duolingo | Button color. Favorites' path: Winding, Straight. Counters over the page |
  | Teenage Engineering | Body: Gray, Black, In the space's color. Knob. Display: Black glass, Gray LCD |
  | Raycast | Glass: Graphite, Ember, Fern and more. Favorites as a grid or a list. Keys in the sidebar |
  | Mac OS 9 | Variation: Lavender, Azul, Bondi and more. Highlight color. Large system font. Desktop: Woven, Plain |
  | NeXTSTEP | Workspace: From the space, Slate, Gray. Display: Color, MegaPixel. Dock: Beside the page, In the sidebar, Hidden |
  | MS-DOS | Colors: Commander, Turbo, Mono green, amber or white. Lines on the screen: 25, 43, 50. Row of keys |
  | Ubuntu | Color. Dock: Along the whole edge, As long as its icons. Wallpaper |
  | KDE Plasma | Color scheme: Breeze, Twilight, Classic. Panel: Floating, On the window's edge |
  | Omarchy | A palette for dark (Tokyo Night and more) and one for light (Flexoki and more). Spaces in the bar |

  Kept with the theme's own settings (`settings.themes[id]`) as `margin…`, only what isn't the theme's own; a `null` puts
  one back. A theme people add has its text size here, and what its `theme.json` offers while it's in use.
- **Pictures** of Margin's own themes are drawn from the themes by `scripts/theme-pictures.ts`
  (decisions/2026-12-27-theme-store-pictures.md). Redraw them after changing a theme: `node scripts/theme-pictures.ts`.
  A theme made of the system's glass (Liquid Glass) is drawn in a web view of the system's outside every display
  (`tools/glass-shots`), on macOS 26 and later; its pictures are to be drawn on such a Mac.
  An uploader's picture is never shown. A theme from outside that's here is drawn by Margin as its card comes into view:
  the theme itself over the same invented library (`drawing.ts`, `drawings.ts`, decisions/2026-12-27-theme-drawings.md).
  One not here yet says so.
- **Files**: `entries.ts` the list (no page, no DOM), `page.ts` the page, `options.ts` a theme's options on it, `acts.ts` what's asked of the app, `style.ts`
  its look, `catalogue.ts` and `pictures.ts` what's known of Margin's own, `facts.ts` what a theme's page says of it, `sample.ts` the
  invented library and `shots.ts` the pictures there are.
- **Install** downloads the package and checks its sha256 against the index. The index entries are signed by the
  server (Ed25519; the public key is in Margin, the private key in a Worker secret), so a cache or network in between
  can't swap a theme. Then the usual import check, the preview bar, and storage with source `store`.
- **Updates**: a newer version in the index is offered on the theme's page ("Update to x"), never applied silently.
- **Share…** (on the page of a theme of the person's own: a copy or linked, never one from the store) asks first, then
  uploads the theme as it's stored, its author from its theme.json. Its line says whether it waits for review.

## 5. Making a theme in Ask

“Make me a rainy evening theme” creates a look for this space. “Warmer” changes the look you’re wearing.
A change can also affect other spaces wearing that theme. Choose **Only Here** to put a copy in this space
and leave the others as they were. If a look cannot take the requested change, check the card for what
Margin made or what you can try instead.

- **What comes back.** The AI proposes a name and choices for colors, lettering, rows, tabs, favorites,
  icons, patterns or the frame. Margin checks the choices and draws the result itself. It never executes
  code from a reply. The shared field table describes each control, its values and the themes that offer it.
- **What is kept.** A new look has a base and its own identity. The library keeps your request and the list
  of edits. A choice can set a value or take a step, such as making rows one size larger. Turning an earlier
  edit off recalculates the result with the remaining edits. A later choice can cover an earlier one.
- **Trying changes.** Use **Undo** on the card or open **Changes** to turn off an edit or one part of it.
  Returning to the original keeps the list so you can put changes back. Editing by hand uses the same list.
  Removing a theme is a separate action.
- **Where the request goes.** With a web AI, your chosen provider receives the request under your plan.
  The theme store receives no prompt and charges no points. Making a look does not publish a package.
  See [Privacy](../PRIVACY.md) for chat history and what a provider can receive.

The [fixed wishes](../tests/fixtures/wishes.json) exercise individual changes and new looks. Check a made
theme in both light and dark, including the shape of the window and the selected tab. For hand-built
packages, keep using the theme guide, `theme:check` and a linked folder.
