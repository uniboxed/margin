# Windows Phone draws every part itself, its bar at the bottom (`feat/theme-metro`, 2026-12-28)

The theme `metro` was Arcadia in other colors in most places. It now owns all its parts (`themes/metro/parts/`): the address, the spaces, the
Library, + and … in an application bar at the sidebar's bottom, the space's name as a panorama's title, tabs as words without icons, the command
bar a page in the accent, Settings a pivot. What each is modelled on, with its sources, is in `themes/metro/DESIGN.md`. Its icons are drawn for it;
Material Symbols are gone from it.

Two things outside its folder had to give, for any theme that does the same:

- **The site's panel opens upward** when its button is so low that less than 180 px are left under it and more are over it. Until now it always
  hung under its button, so with the address at the bottom it was cut off by the window's edge.
- **A switch in Settings has its state as a word** (`f.state`, "On" or "Off"). The parts that ask or warn may not write words of their own, not
  even through CSS, so a theme that shows the word beside the switch had none to show.
