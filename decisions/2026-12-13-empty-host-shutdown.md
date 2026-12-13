# Release empty tiles when the last app exits before Margin (`feat/arcadia-library`, 2026-12-13)

The first-run question check in `2026-12-13-app-startup-placement.md` exposed a separate
shutdown bug. After the disposable app quit, Margin had no hosted windows or launched
apps. Its recovery file still held two anchor tiles and a tile from the closed window.
On both the installed and review builds, Mission Control kept an empty full-screen Space
until the next launch.

At shutdown, check for remaining tiles, background closes and Spaces owned by the engine
as well as live hosts. Run the existing bounded cleanup while Margin's own window is
still available. Keep the polling decision separate so empty anchors do not keep the
engine awake.

The simulated shell test lets the only app exit first, checks that the poll stops and
verifies that quitting removes both the tiles and the recovery file. The real-screen
`app-question` check now compares the full-screen Spaces after that sequence with those
present before it started.
