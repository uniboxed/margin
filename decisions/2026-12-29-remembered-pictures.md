# Pictures put aside by a theme survive an older app opening the library (`fix/joined`, 2026-12-29)

An older version counts only pictures on view when it removes unused files on opening the library.
It leaves folders alone. Give each picture a second name in `backgrounds/by-theme/` with a hard link
on the same volume. The bytes are stored once. Do this when the person adds a picture, since they
could switch themes and quit before the next cleanup, and at cleanup for pictures already there.

The current version restores missing names for pictures any theme still uses and drops both names
once the last reference goes. This needs no change to the space or to the path the page reads.
As with [a background per theme](2026-12-29-a-background-per-theme.md), an older version that
*edits* a space can still drop the list of backgrounds it doesn't know.
