# A shorter homepage, where scrolling only scrolls (`feat/website-launch`, 2026-12-31)

The maintainer found the homepage too long, and the scene that went through the themes with the scroll in the way (2026-12-31).

- **Four things are on it:** the first screen, the window to try, how to make a look of your own, and questions. What stays private and all the themes have pages of their own (`/privacy/`, `/themes/`). What a Mac needs is under the button and in the questions.
- **The window is the demo and the list of themes in one.** Scrolling never changes the theme. A swipe over its sidebar does, or the dial beside it, or its own buttons. The opening, where the layers come together, finishes by itself after a small scroll and takes no more of the page.
- **The dial shows every theme the site has,** six first: Arcadia, Nothing OS, Transit Map, Material, 8-Bit, Omarchy. It and the window always agree. The page keeps its wheel: the dial takes it only when the pointer has come onto it while the page was still.
- **The dial has no end.** After the last theme comes the first again, both ways, and the window's spaces go round with it. At the start the Library is still before the first space, as in the app.
- **Every sidebar on the site is equally wide** (260, on a phone 240). By themselves the themes have 232 to 350, and the page jumped from one to the next. It's the app's own setting for the width, and the app's themes keep theirs (`SIDE` in `src/scripts/live/first.js`).
- **Notes by hand** say what there is to try, with arrows drawn for this site. Each goes once it has been done. A screen reader reads them once, the arrows not at all.
- **The swipe is the app's own code,** and now it gets what the app gets. The Mac tells Margin when two fingers lift; a browser doesn't, and goes on sending the scroll that runs out by itself. `live/fingers.js` finds the lift in the turns of the wheel. Checked against recordings of real trackpads: the same place each time, let go 15 to 50 ms later than in the app.
- **Mondrian isn't on the site** (`src/data/order.js`), in the demo's own lists neither. The app keeps it.
- **Left out of the page:** the panel with spacing, corners and fonts, the list of small things, and the part about browsers. What Margin does gets a page of its own next.
