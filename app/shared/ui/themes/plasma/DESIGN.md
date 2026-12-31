# KDE Plasma

A small Plasma desktop: one Breeze window across the top and, on a strip of wallpaper worked out from the space's color, the
panel floating under it. Modelled on Plasma 6 with Breeze; every shape, icon and color sum here is Margin's own drawing. KDE's
and Plasma's logos, icon set, wallpapers and sounds are not used and must not be.

## Facts it's built on

- **Colors:** Breeze Light and Breeze Dark ([light](https://invent.kde.org/plasma/breeze/-/raw/master/colors/BreezeLight.colors),
  [dark](https://invent.kde.org/plasma/breeze/-/raw/master/colors/BreezeDark.colors)): header `#dee0e2` / `#292c30`, window `#eff0f1` /
  `#202326`, page and fields `#ffffff` / `#141618`, buttons `#fcfcfc` / `#292c30`, words `#232629` / `#fcfcfc`, blue `#3daee9`. Lines are a fifth of
  the words' color. Muted words are 75% of them in light (Breeze's own gray is only 3.7:1 there), Breeze's
  `#a1a9b1` in dark.
- **Sizes:** title bar 30, toolbar 46, a row 28 with 2 between, panel 46 with 8 round it, a task 52, corners 5, icons 16 and 22, menu margin 4
  ([breezemetrics.h](https://invent.kde.org/plasma/breeze/-/raw/master/kstyle/breezemetrics.h),
  [units.cpp](https://invent.kde.org/frameworks/kirigami/-/raw/master/src/platform/units.cpp)).
- **Type:** Noto Sans, 13 (small 11, titles 15 and 17), regular. Bold only for the last part of the address, headings in popups, a
  question and a message.
- **Times:** 100 ms for a button's hover, 200 for a popup, which comes out of the edge it hangs on, 700 before a tip.

## The blue

It means chosen, in front or under the pointer, and nothing else; it's never the color of words. How much of it says which:

| Where | Pointer | Pressed | Chosen |
| --- | --- | --- | --- |
| The places | 12% and a half outline | 45% and an outline | 30%, no outline; whole while the keys are on it |
| Popups, menus, the pager, the command bar | 12% and an outline | 45% (menus: whole) | 30% and an outline |
| Settings' list | 12% | 45% | whole, dark words |

On the whole blue the words are `#141618` (Breeze's white is 2.5:1). A row's highlight comes and goes at once.

## What each part is modelled on

- **Window:** Breeze's title bar (the page's icon, a pin, its title in the middle, down, up and ✕ at the right end: thin signs, a round under
  the pointer) over Dolphin's toolbar. The address is Dolphin's path. Behind another window both bars take the places' gray.
- **Sidebar:** Dolphin's Places; what's in a folder, and a tab under a tab, hangs on the thin lines of its detail list.
- **Panel:** launcher (the Library), pager with their signs (spaces), icons-only tasks (favorites), and from its other end peek, clock, downloads,
  player. A space's own background is the wallpaper: the window on it stays solid.
- **Command bar:** KRunner, its groups named once in a column at the left. **Library:** Kickoff; each of its Spaces is a small screen.
- **Settings:** System Settings: names against their controls, check boxes before their words.
- **Questions, notices, toasts, tips:** a message box, notifications over the panel's right end (a toast's time runs out along its top),
  Plasma's tooltip. What destroys never has the blue button.
- **New Tab:** the desktop itself. **Split:** a splitter of 6 px with a small grip, a line round each pane; the pane with the keys has a task's 3 px line on top. **A quick window's bar:** gray, on 4 px of its space's wallpaper.
- **Out over the page** the sidebar is a window of its own: title bar, short toolbar, the site, the places, then player, favorites and pager.

## Options

Color scheme (Breeze; Twilight, with the panel and what opens from it dark; Classic, with a dark title bar) and Panel (floating, or on the
window's edge). The accent is every theme's own option.

## Not as in Plasma

- Back and Forward have no list to hold them for, tasks never ask for attention, the player has no seek bar, and the command bar has no pin:
  Margin tells a theme none of it.
- The last part of a long path is kept and its middle left out; a press anywhere on the address edits all of it.
- The Library is solid, not 96%: over a page's big words the last 4% showed.
