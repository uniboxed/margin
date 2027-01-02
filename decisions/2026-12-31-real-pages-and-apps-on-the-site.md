# Real pages and apps in the site's window (`feat/website-launch`, 2026-12-31)

The window on the homepage shows pictures of real public pages and real Mac apps instead of drawn ones. The maintainer has seen them all and said yes on 2026-12-31.

- **One list** (`website/site/src/others/list.js`) says whose each picture and icon is, from where, when, and under what terms. `/credits/` comes from it, and the build fails for anything that isn't on it. `WITHOUT` takes out everything of an owner in one step, and the drawn ones stand there again.
- **Pages** are taken signed out, by the project's own test browser. **Apps** are photographed one window at a time, with made-up things in them.
- **Apple's icons** are shown although Apple's guidelines ask for a license: the maintainer's decision, with the way back above. **Microsoft** allows its screenshots online but not its product icons, so Visual Studio Code has an icon of ours and nothing laid over its picture.
- **Apps look as they do in Margin:** their three window buttons are covered, and Chess, which keeps its own shape, stands in the middle in its own color. The photographs themselves aren't changed.
- **Each space opens on something of its own**, so that a change of theme doesn't look like the same page again: Kyoto beside Notes, trains in Japan, The Great Wave beside a page on typography, CSS grid, Chess, and Python beside a terminal. Their pictures are loaded before they're asked for.
- **Figma's page is out** (`WITHOUT = ['figma']`): Figma asks to be asked first. Its entry stays, so one word brings it back.
- **Left out:** Calculator (one small size), Dictionary (its text is Oxford's), Calendar, Music, Mail and anything else that would show somebody's own things.
