# A new tab that opens blank waits for its address, and a PDF a site made stays with its page (`fix/browsers`, 2026-12-28)

`window.open('')` with the address set a moment later is how many payment, export and "Open in…" buttons work. Chromium reports such a tab once, at
`about:blank`, so Margin refused it and a window nobody owned was left.

- **A tab with no address yet** is held in the copy, with what its page said of it (in front or behind), and said once it has one: an item like any other.
- **A window of a size the page asked for** isn't held: a sign-in often opens blank too, and Margin keeps it with its page from the start.
- **Still blank after a second** (a print view the page writes itself), **or at a `blob:` address** (a PDF made on the spot): in Chrome, Edge, Brave and
  Firefox a window of its opener's own, as a sign-in's. Its address opens nowhere else, so no kind of item was made for it.
- **In Safari a `blob:` page is a tab** beside its opener, and lay under the opener's row and address; closing that row closed the opener. It has a row of its
  own now, with its name and no address, gone with its tab and as Margin quits, never in the archive or the history.

## Left

- A blank tab a page writes itself, in Safari: it can't be told from one ⌘T or Safari opens. Which address Safari gives a `blob:` tab was read in the code
  only, not tried.
