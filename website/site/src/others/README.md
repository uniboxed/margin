# What isn't ours

Everything on the site that belongs to somebody else is in this folder: pictures of real public pages and real apps in the live window, and their icons. The names, logos and pages belong to their owners. None of them is connected with Margin, and Margin's license (GPL-3.0-or-later) doesn't cover anything in `icons/` and `pictures/`.

`list.js` says for each one whose it is, where it's from, when the picture was taken, under what terms, and what was changed. `/credits/` is made from it, and the site's footer links there. The build fails for a file that isn't on the list, and for an entry without an owner, a rule or a day.

## Take something out

- **One page or app:** take its entry out of `OTHERS`, its place out of `places.json`, and its files out of `icons/` and `pictures/`. The drawn one is back in its place.
- **Everything of an owner, in one step:** put its id in `WITHOUT`, for example `['apple']`. None of its files go out with the site any more, and the drawn ones stand there instead. If nothing is left, `/credits/` and the line in the footer go too.

## Rules for a picture

- **Pages:** only what anybody sees signed out. No page that looks like a place to sign in. A picture takes no typing and sends nothing: a click in it does nothing, or opens another page of the demo.
- A real picture or none. No page of a company is drawn again by hand, and nothing in a picture is changed but what `changed` says (a notice closed, an ad left out).
- **Icons and logos:** as their owner made them, not recolored, cut or put together with ours.
- Read the owner's rules first and put them into `OWNERS`. What an owner plainly doesn't allow isn't here: Microsoft allows its screenshots online but not its product icons, so Visual Studio Code has its picture and an icon of ours (`icon: false`, `draw`). Apple's icons are the one exception, decided by the maintainer (below).
- A book's page at Standard Ebooks shows a painting that is free in the US. Take only one whose painter died over 70 years ago, so that it's free in Europe too: the book's colophon there names the painting.
- Photos inside a page have their own authors: name each one that can be seen in `by`.
- **Apps:** the one window, photographed by its number, with made-up things in it. No name, account, address, path, file or notification of anybody's. Look at every picture at full size before it goes in.
- **An app in the window looks as Margin shows it:** its three window buttons are covered in the color of its bar, and one that keeps its own shape (`own`) stands in the middle of its place in its own color. The files stay as they were photographed; the covers are drawn over them (`components/Place.astro`). `whole` leaves them out, for an owner who wants nothing over its picture.
- **Apple's icons and apps:** Apple's guidelines say "You may not use the Apple Logo or any other Apple-owned graphic symbol, logo, or icon on or in connection with web sites, products, packaging, manuals, promotional/advertising materials, or for any other purpose except pursuant to an express written trademark license from Apple, such as a reseller agreement." If Apple asks, `WITHOUT = ['apple']` takes all of it out.

## Take the pictures

    node tools/others.ts pages              # every page on the list, or: pages wikipedia maps
    node tools/others.ts app notes <folder> # an app's window, named by its width in points: 400.png, 490.png, 980.png, and 400-dark.png …
    node tools/others.ts icon notes <file>  # an icon, as a PNG

Pages are taken by the test browser of this project, with nobody signed in. The tool stops at a page with a password field. It writes the pictures and what's in `places.json`: how wide and high each one is, the color under it, and where its links are.
