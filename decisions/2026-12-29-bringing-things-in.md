# Bringing things in from another browser happens in the core, as one save (`feat/import-core`, 2026-12-29)

What a person has in another browser (spaces, pinned tabs, folders, favorites, link rules, open tabs) is read and put in
by `app/shared/core/src/bring/`, for the Mac and Windows alike. It opens no file, no window and no database: bytes in,
changes out. `bring/mod.rs` says at its top what each part gets and gives.

- **The same thing always has the same id** (`<source>:<its own id>`; a bookmark's is made of its profile, its folders'
  names and its address). So a browser's own file, its bookmarks file and its extension can come one after the other and
  nothing doubles. Matching by address alone was turned down: the same page is wanted in two spaces.
- **What's there is left as it is.** Renamed, moved or deleted by the person: the next time changes nothing about it.
  What was brought once and is gone stays gone unless it's asked for. New spaces go after the person's own, favorites
  and open tabs take free places only, and of the favorites past the twelfth each is pinned at the top of the first
  space, so none is lost. The one exception is Margin's own first space while nobody has touched it: it goes.
- **One save, waited for.** An import is there whole or not at all. For that a save now writes all its files beside the
  old ones first and puts them in place only then; one that can't be put in place takes the others back
  (`data/store.rs`). Before, a full disk could leave half of a change.
- **A record with ids and counts** (`imports`, `run:<time>-<letters>`), in the same save. Taking out goes by it, after a
  restart too, and leaves what the person put in: a pin of theirs in a folder that goes moves up, a space with something
  of theirs stays. No title and no address is in the record or the log.
- **Which browsers, and how each is read, is one table** (`engines/browsers/src/sources.rs`). How is one word a row:
  `File`, `Folder` (macOS keeps it shut: the person picks it first), `Browser` (the extension asks), `Saved` (a bookmarks
  file only). What macOS allows changes; then the word does. A bookmarks file the person saved works for every one.
- **Open tabs go to the Archive**, behind everything that's in it, and Reopen Closed Tab passes over them while there's
  a tab the person closed here.
- Strangers' files: 64 MB and 5,000 links at most, folders 16 deep (deeper ones go flat into the last), nothing but http
  and https, no name or password in an address, no marks that turn a text around.

Not proven: the shapes come from what's published about these files and from made-up examples, not from a real one of
today's versions. A file of another shape is answered as that; a part that can't be read is left out and counted.
