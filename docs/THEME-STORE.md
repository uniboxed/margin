# The theme store: share, find and generate themes (plan, 2026-11-25)

Tirth's decisions (2026-11-25):

- People **upload themes from inside Margin** (not by pull requests).
- People can **write a prompt and get a theme**, paid from the monthly API credit of his Ultra plan ($200 of Claude
  Console API credit a month, linked to one Console organization).
- **Everyone** can generate, within a **daily limit**, a **quota plan** and **rate limits**.
- **No accounts** (2026-11-25): nobody signs up. Each Margin install has an anonymous key of its own.
- A small server of Margin's own is fine.
- Also wanted: **"load unpacked"**, a theme folder Margin follows as it's edited, like Chrome's unpacked extensions.

Nothing here changes the security boundary. A theme from the store, from the generator or from a linked folder is a
package like any import, checked by the same code (`ui/theme-import.ts`, `ui/theme-loader.ts` `checkPackage` and
`sanitizeTheme`), shown in the same preview bar before it's used, stored by margin-core (`data::themes`). Themes
still run no JS and load nothing from outside their package.

## What the credit allows

- The Ultra plan's monthly credit is Console API credit "for building your own apps and agents on the Claude Platform"
  (Anthropic's help centre, "Monthly API credits for Max, Ultra and Team plans"). It goes to one linked Console
  organization, everyone with a key in that organization draws from it, and it doesn't roll over.
- When it's used up and the organization has no other credit or auto-reload, API requests stop until next month:
  a hard ceiling. Keep auto-reload off.
- The page links Supplemental Credit Terms and the Commercial Terms, not read here: Tirth to skim them once for
  anything about serving end users.
- Generation uses an API key only (never a plan login), kept on the server only (never in Margin.app), in a Console
  workspace of its own with a spend limit, so other keys in the organization can't drain it.

## The parts

```text
Margin.app ──────────────► themes server (Cloudflare Worker)
  The theme store (margin://themes)      /v1/themes …    D1: users, themes, versions, reports, ledger
  Share, Generate, Load unpacked         /v1/generate ─► Claude API (key in a Worker secret)
  install: verify signature,             SQLite Durable Objects: packages, signed index
    the same import check + preview      Browser Rendering: the screenshots, rendered from the package
```

- **Server code in this repo** (`cloud/themes/`, TypeScript, Wrangler), next to the app's code it shares (the zip
  reader's caps, `theme.json`'s schema). Secrets (the API key, the signing key)
  live only in Worker secrets. The repo contains the public service URL, database identifier and verification key.
  Keep signing credentials and the review password out of code, logs and issues.
- **Cloudflare Workers Free** hosts the API on workers.dev, D1 keeps records and SQLite-backed Durable Objects
  hold files and count limits. See [deployment and quota notes](../cloud/themes/README.md). R2 has metered
  overages and is excluded. Browser Rendering and generation are outside this deployment.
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
| The store's rules: the index read and its signature checked, versions compared, an update offered, an installed theme's source (`store`, `generated`, `linked`, `file`), a linked folder's reload rule | margin-core (`data::themes` and a new `themes::store`), one copy for the Mac and Windows |
| HTTP, the Keychain (the install's key), the proof of work's hashing, App Attest if it's used, watching a linked folder (FSEvents; Windows: ReadDirectoryChangesW) | each platform: mechanism only |
| The checks (`checkImport`, `sanitizeTheme`) | `app/shared/ui` as today, also run by the server |
| The theme store, Generate, Share, the quota shown | Margin's own UI parts (`app/shared/ui/theme-store/`, closed to the theme: only Margin's words), in every theme's colours |
| Generation, uploads, moderation, limits | the server |

## 1. Load unpacked (first: everything else uses it)

- The theme store's **Load Unpacked…** picks a folder. Margin keeps a link to it (not a copy) and draws it as the
  space's theme, its page saying that Margin follows a folder.
- Margin watches the folder. On each save it reads the folder again (the same caps as a folder import), checks it, and
  redraws. A theme that fails keeps the last good version on screen, with the reasons shown in a small panel (file and
  rule, the same words the import uses).
- **Unlink** goes back to the theme from before. A linked theme is per Mac, like imports.
- `npm run theme:check <folder>`: the same check from the command line (for people writing themes and for the skill).
- The checker and packer list potential motion issues with line numbers. Import previews and linked folder
  updates show a summary. These suggestions leave the CSS intact and never block a valid theme.

## 2. No accounts: an anonymous key per install

Nobody signs up (Tirth, 2026-11-25). The server still has to tell installs apart, for the daily limits and for who may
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
- **What the key buys**: the daily points (per key), uploads (the key that first uploaded a theme's id owns it; only
  that key publishes new versions), and reports (one per key per theme).
- **What it can't stop, and what bounds it**: someone who wipes their data, or a script that pays the proof of work
  again, gets a fresh key and fresh points. Per-network limits slow that, and the day's budget caps it: the worst case
  is that day's generation running out early for everyone, never a cost beyond the credit.
- **App Attest, if it works for Margin**: Apple's proof that a request comes from the real Margin on a real Mac (macOS
  27 added Macs; whether a Developer ID build gets it is to be tested on Tirth's Mac). If it does, registering a key
  also needs an attestation, and keys from real Macs could get more points.
- **Blocking**: Tirth can block a key from the review page; its uploads are hidden and its requests refused.

## 3. Upload from inside Margin

- On macOS the Share confirmation checks the saved theme’s CSS locally, even while a different theme is
  on screen. Any motion advice appears before confirmation. Cancelling sends nothing to the store.
- **Share Theme…** on an imported, linked or generated theme: name, description, tags, then upload.
- The app sends the `.margintheme` package. The server, in order:
  1. checks the signature, and the key's and the network's rates (5 uploads a day per key, 20 per network);
  2. checks its size, its zip's shape and caps and its `theme.json` (the full check is the app's, before it uploads and
     on every device that installs it: the free plan's 10 ms of CPU is too little for it here);
  3. stores the package in a SQLite-backed Durable Object named by its SHA-256;
  4. renders screenshots with Browser Rendering (the theme's own template over a fixed sample state, light and dark:
     never a picture the uploader sent);
  5. records a version, in review.
- **Review**: a key's uploads are reviewed by Tirth (a small admin page behind a secret: screenshots, the cheap checks'
  notes, approve or reject, block the key) until two of them are approved. After that the key is trusted: its new
  versions publish at once and can still be reported. Reports (`POST /v1/reports`, one per key per theme) hide a theme
  after three, pending review.
- **The author's name** is the display name typed when sharing (40 characters at most, controls and bidi characters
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
  person says; Import Theme… reads it back. Not for Margin's own (decisions/2026-12-27-theme-copies.md).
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

## 5. Generate a theme from a prompt

- **Generate Theme…** in the theme store: a prompt, and a choice:
  - **Remix**: keep the layout of a built-in theme or an installed one, and Claude writes a new look over it: colours,
    type, shapes, motion, settings. This is the default: about a fifth of the tokens, and far more reliable.
  - **New layout**: Claude writes the whole package.
- The server streams the request to Claude.
  - **System prompt**: the theme guide (from the skill, below), cached.
  - **Context**: for a remix, the base theme's files, also cached.
  - **Output**: the files as structured output.
  - The result is returned to the app, which checks it with `checkImport` and shows it in the preview bar. If the
    check fails, the app sends the reasons back for a fix, at most twice. The server counts the fix rounds as part of
    the same generation, so they cost no points.
- **Follow-ups** ("darker sidebar", "rounder") continue the same conversation, its prefix cached, and cost a remix.
- A generated theme can be kept (source `generated`), edited as a linked folder, or shared.

### The quota plan

The credit is $200 a month, about $6.45 a day. The server records every request's cost from `usage` (input, cache
reads and writes, output) in a ledger, and enforces three limits:

- **The day's budget**: generation pauses for everyone when the day's spend reaches $6.45 plus whatever wasn't used on
  earlier days of the month, capped at 2× the day's share. It resumes at midnight UTC. The page says so.
- **Each person's day**, in points:
  - 10 points a day per key (5 for a key under a day old);
  - a remix or a follow-up costs 1 point, a new layout 5;
  - a fix round costs nothing.
- **Rates**, counted in a Durable Object per key (exact, no races) plus one per network:
  - one generation at a time per key;
  - 6 a minute and 30 an hour per key;
  - 60 an hour per network (the address's /64 for IPv6);
  - 20 new keys a day per network.

Each request also has a ceiling: `max_tokens` 16K for a remix and 64K for a new layout, a 3-minute limit, and the fix
rounds. The page shows the points left and the reset time.

### Cost per generation (rough: the guide and a base theme, about 50K tokens, cached after the first request)

| | Claude Opus 5.5 ($4 / $20 per M tokens) | Claude Sonnet 5.5 ($2 / $10) | Claude Haiku 5.5 ($0.10 / $0.50) |
|---|---|---|---|
| Remix (3–8K tokens out) | $0.07–0.17 | $0.04–0.09 | under $0.01 |
| New layout (about 35K out) | $0.70–0.95 | $0.35–0.50 | about $0.02 |
| Remixes a day within $6.45 | about 40–90 | about 70–160 | about 1,000+ |

The model is Tirth's call. Measure quality on a fixed set of prompts before choosing: build a small eval of about 30
prompts, then check that each result passes the check and judge it from its screenshots. Haiku would let far more
people generate; Opus is likely to write better layouts. A mix is possible too, for example Haiku for remixes and
Opus for new layouts.

## 6. A Claude skill, and later an MCP server

- **The skill** (`skills/margin-theme/`: `SKILL.md`, the theme guide, the schema, a small example theme, and
  `theme:check`). Anyone can make themes with their own Claude (Claude Code, Claude Desktop, claude.ai), at no cost to
  Margin. Its text is also the generator's system prompt: one copy of the guide.
- **An MCP server for Margin** (after step 1), run locally next to Margin.app. Its tools:
  - read the guide;
  - check a folder;
  - link a folder as the window's theme (step 1's mechanism);
  - take a screenshot of the window;
  - share a theme (step 3; it asks in Margin first).

  With these, Claude can see its theme in the real app as it works. Every change goes through Margin's own check and
  preview bar; nothing from the MCP server is trusted.

## Order

1. Load unpacked, and `theme:check`.
2. The skill.
3. The server's skeleton: keys and the proof of work, signed requests, the limits, uploads with their cheap checks,
   reports, the review page, the signed index.
4. Themes from others: try, install, update, report, share (in Settings' Themes at first, in the theme store's page since 2026-12-27).
5. Generation: remix first, then new layout. Eval the model before launch.
6. The MCP server.

Each step is its own branch with tests: the server's logic with Node's test runner (its SQL on Node's own SQLite, the
engine D1 runs), the app's parts with the theme suite, core with Rust tests. The quota, review and signing rules each get tests that fail first.

## Open

- Tirth: skim the Supplemental Credit Terms; pick the model after the eval; paste the API key into the Worker's secrets
  (never into code or a message); a domain later (the free `*.workers.dev` address until then).
- To test: App Attest from a Developer ID build on macOS 27.
- Pricing later (more points for supporters?) isn't in this plan.
