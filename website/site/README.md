# Margin's website

[margin.style](https://margin.style): static pages, built with Astro, on Cloudflare. Its own package: nothing here touches the app's build or tests.

- `npm install`, then `npm run dev` to work on it, `npm run build` for `dist/`, `npm run preview` to see the build.
- **Live:** `CLOUDFLARE_ACCOUNT_ID=<the margin account> npm run live`. It builds, checks, publishes and then looks at the live pages. Only when the maintainer says so.
- `npm run check` looks for dead links, missing descriptions, private names, and anything loaded from elsewhere, in `dist/`. With an address after it, it looks at the live site too (also for analytics that somebody else slipped in); `--links` also asks every link that leads elsewhere.

## Where things are

- `src/pages/index.astro` is the homepage: the first screen, the window to try with the dial of themes beside it (`Dial`, `Hints`), `Make`, `Questions` and `End`, whose words stand inside the eclipse, all in `src/components/`. `/features/` says what Margin does, one film at a time: its page is a window like Margin's, with the features as its tabs (`src/pages/features.astro`; the words and the keys are in `src/data/features.js`, what follows the reading in `src/scripts/features.js`). `/themes/` shows every theme, `/privacy/` says what stays on the Mac and what goes online. `src/pages/changelog.astro` takes its words from `src/data/releases.js`. **Its addresses are for good:** the card for a new version opens `/changelog/#v0-2-1`, and that's in every copy of Margin given out. So a version is written here, and the site published, before its release is public; `npm run build` fails when one with notes in `docs/releases/` is missing, and `npm run check https://margin.style` says whether it's live.
- `src/data/themes.js` is the one list of themes: names and pictures come from the app (`app/shared/ui/themes/`), so a theme renamed there is renamed here with the next build. Which are shown and in what order is the site's own: `src/data/order.js`, also for the lists in the demo.
- `src/data/latest.js` asks GitHub for the newest release while the site is built. Until 0.2.0 is out the site says "Coming soon" and links to GitHub; from then on every button is a download of the newest one. Until then no link leads to a file that only comes with 0.2.0 (docs/INSTALL.md, its own PRIVACY.md). `MARGIN_RELEASE=0.2.0 npm run build` shows it as it will be. **So build and publish once more after each release.**
- One switch is in the same file, `inStore`: once the Chrome Web Store has a Margin that works with the newest app, `true` makes the button and the words the store's. (`updates` follows the release by itself: from 0.2.0 on the page says that Margin updates itself, and what goes online for it.)
- `public/_headers` says how long each file is kept and what a page may load: only from here. `no-transform` is there because Cloudflare once put its analytics into the pages.

## Every word is true

What the site says comes from the code, `README.md`, `PRIVACY.md` and `docs/`. When a default changes there (12 hours to the archive, 90 days of history, macOS versions, browsers, which AI it works with), change it in `Make`, `Questions`, `features.js`, `privacy.astro` and `releases.js` too. `/features/` only has what's in the version the site is about, and AI there is marked Beta. No made-up numbers, reviews or quotes; no picture of anyone's own tabs, pages or data.

## The live window

The browser on the homepage is Margin's real interface, running in the page: `src/pages/window.astro`, in a frame of its own. `public/margin/` is that interface, made from the app's own code by `tools/app.ts` with each build. `src/scripts/live/` stands in for what a page can't have:

- `app.js` is Margin.app's side: it hands over themes, puts pages and apps where the interface says, and keeps the last layout until the next is whole, as the app does.
- `library.js` keeps the tabs, spaces, splits and the rest in the app's own shape; `first.js` is what's in it at the start, all made up. The pages are in `src/components/pages/`, the apps in `src/components/apps/`: drawn for this site, nobody's. A real page or app takes the place of a drawn one with one entry in `src/others/list.js`, and leaves it the same way: [src/others/README.md](src/others/README.md) has the rules and how the pictures are taken.
- `fingers.js` finds out when two fingers lift from the trackpad. The Mac tells Margin.app; a browser only sends more and more turns of the wheel. With it a swipe over the sidebar lets go where it does in the app.
- `tour.js` is the hand in the films (`PLAYS`), and `scenes.js` has more of them, with a real mouse: it's only read while filming. It presses Margin's own buttons and never draws anything of Margin's. On the homepage nothing plays by itself: the window waits to be tried.

The first screen shows the same window taken apart (`src/scripts/layers.js`, `Layers.astro`, `Tags.astro`): Margin at the bottom, the page and the app above it. Every few seconds only Margin's picture changes its theme; scrolling puts the three together. The pictures and the places for the page and the app come from the live window itself: `node tools/layers.ts` after a build, about a minute, whenever Margin's looks, `first.js` or the two pages change. It writes `src/films/layers/` and `src/data/layers.json`.

`src/scripts/show.js` has the live window come once somebody is there (a move, a touch, a key, a scroll). It takes the layers' place when they lie together and both show the same theme, and gives it back when the page is scrolled to the top. Until then the layers' pictures stay.

The films are recorded from the same window: [src/films/README.md](src/films/README.md).

## What moves

- `src/scripts/home.js`: the homepage's scroll. One swipe down from the first screen ends with the window in its place, slow or hard; the next two each bring the next theme (`LAST`), and then the page goes on. The same way back. Somebody who has chosen a theme by themselves isn't given another one by scrolling (`own`). Nothing is held back and nothing snaps: what stays on screen is sticky (`.pin`), the page behind it gets longer while a swipe runs on, and it's as long as before once all is still ("The scroll" in there). With reduced motion there are no themes on the way. `put()` only writes what changed, so a scroll stays smooth. A fast scroll changes the sky once, and a resize keeps the same part in view.
- `src/scripts/pushes.js` tells one swipe of a trackpad from the next, also when its momentum still runs, and how far it's going to go. The page and the dial use the same one, so that one swipe is one theme.
- **Full Page:** Margin's own button, menu and key for it make the window in the page fill the browser's, sidebar and all; Escape or the same button puts it back ("Full Page" in `home.js`, `whole` in `window.js`). In the app it means something else, so `tools/app.ts` changes two lines of the interface while it builds it, and stops when they aren't there any more.
- **The first moments:** until `home.js` has drawn the page once (`html.here`), the window stays hidden, and on the way back to the middle of the page or to a part of it (`html.mid`, set in `Page.astro`) the first words too, so nothing is seen in the wrong place. Without scripts, or on a machine that can't draw the sky, `home.css` makes it a plain page with a picture (`html:not(.js)`).
- `src/scripts/dial.js`: the dial of themes. It has no end: after the last theme comes the first again, and the row of spaces in the window goes round the same way (`near` in `live/library.js`). It never goes past the theme it ends at. One swipe is one theme, and fingers that go on turn it on. It and the window agree through two events: `turning` (how far the fingers have brought the next one in) and `look` (where it comes to rest).
- `src/scripts/layers.js`: the three layers of the first screen, which lean a little after the mouse and turn when they're dragged. Their names and lines are drawn with them, from the same numbers.
- `/features/`: the white page scrolls with the browser's own page, and the frame around it stands still (`.edge` in `features.css`). The strips of sky above and below are copies of the sky, taken in `features.js` each time it's drawn.
- `src/scripts/hints.js`: the notes and their arrows. `home.js` tells them what they point at and when it has been done.
- `src/scripts/sky.js`: the one sky behind each page of words.
- `src/scripts/sky/` draws the skies with WebGL2, no libraries. `THINGS` in `skies.js` is what there is to see, `KINDS` in `kinds.js` how each can differ, `pick.js` which comes next: never the same thing before all the others were seen, never two alike in a row (`FAMILY`, `tones.js`). `/#sky=5&kind=1&shape=2` starts from a chosen one.
- To add a sky: draw it in `sky/objects/`, say how it moves in `KIND` (`objects.js`), give it a line in `THINGS`, colors and shapes in `KINDS`, and a place in `TAKES` (`home.js`). Aim for 14 ms a frame at most on a large laptop screen.
- A nebula is a list of 80,000 to 230,000 puffs of gas (`public/gas/*.bin`), drawn on the graphics card by `sky/photo/grow.js`. The lists were measured from telescope pictures; no picture is in them.
- Where the nebulas' shapes come from, all from NASA or STScI, which ask for a mention but don't require one (checked 2026-12-26; don't switch to esawebb.org's copies, whose licence requires a visible credit): [Cosmic Cliffs](https://science.nasa.gov/asset/webb/cosmic-cliffs-in-the-carina-nebula-nircam-image/), [Pillars of Creation](https://science.nasa.gov/asset/webb/pillars-of-creation-nircam-image/), [Tarantula](https://science.nasa.gov/asset/webb/tarantula-nebula-nircam-image/), [Rho Ophiuchi](https://science.nasa.gov/asset/webb/rho-ophiuchi-nircam-image/), [Helix](https://science.nasa.gov/asset/webb/helix-nebula-nircam/) and [Horsehead](https://science.nasa.gov/asset/webb/horsehead-nebula-nircam-image/) from Webb; Carina, Orion, the Milky Way and Fornax A from Roman ([1](https://www.stsci.edu/contents/media/images/01M8PNH1R695ME1QFH6XFKF164), [2](https://www.stsci.edu/contents/media/images/01M8PTXZE1G93VD0VKC93WE705), [3](https://www.stsci.edu/contents/media/images/01M8PYYY8JHFNCGTSHXPYW0YYF), [4](https://www.stsci.edu/contents/media/images/01M8PPJS9E6ZSF1JZAN96VHMBM)). Everything else is our own.

## How one sky becomes the next

Nobody should catch it changing: nothing moves, slides or fades across. `s.show(name, load, preset, look, { time, way })` in `sky/stage.js` keeps both skies alive while it happens (each is drawn every other frame), and `DUSK` in `sky/light.js` lays them together: what's lit in the old one falls into its own night from its dark side on (`way`), and only then does the new light come up there; between the two, stars change a few at a time. By itself that takes 3.8 seconds, after a scroll 2, after a fast one 1.3. Each sky keeps the place of its own part (`look.part`, `s.spot(look)`). A simulation needs `grown()`: there at once, without its opening. What's drawn once for a new sky is drawn in strips before anyone sees it, and large surfaces are handed on (`take`, `give` in `objects.js`).

## Letters

Alegreya Sans, under the Open Font License (`public/fonts/OFL.txt`). `tools/figures.mjs` makes the three small files with only the upright figures. The notes by hand are in Mynerve, under the same license (`public/fonts/OFL-mynerve.txt`); `tools/hand.mjs` makes its file with only the letters they need.
