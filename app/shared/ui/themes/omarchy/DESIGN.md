# Omarchy, how it's drawn

A tiling desktop you drive from the keyboard: a wallpaper, a bar of 26 across the top, square tiles a gap of 10 apart.

**One rule.** What's in front has the 2 px border in the accent: the page's tile (or the pane with the keys), its tab, its
favorite. A choice in a list (a menu's row, the launcher's, a section of the Library or Settings) is a light fill with the
accent's words. Nothing else is bright. No round corner, no soft shadow, no gradient in a control, nothing see-through.

## Measures

| What | Size |
|---|---|
| Type | JetBrains Mono everywhere: 13/20 text, 12 in the bar and for quiet words, 16/22 and 18 in the launcher; 700 for names of tiles and boxes, 500 for the row in front; italic only for a comment in Settings. Never letter-spaced, never small capitals |
| Bar | 26 high; its buttons 26 square, a space's number 24 wide |
| Tiles | a gap of 10 (an option, 0 to 28); the border of 2 lies outside the page's own box, which stays clear for the page's window |
| Rows | 28 in the sidebar, 30 in menus and settings, 46 in the launcher; favorites 34, 4 apart |
| Popups | menus 288 wide, launcher and Quick Tab 644, dialogs and notes 420; a border of 2 in the words' color for a menu, in the accent for what floats (a preview, a dialog, a note) |
| Controls | buttons 30 high (26 in a head), fields 28, boxes to check 14 |
| Corners | none |

## Colors

Thirty roles at the head of `look.css`, each hex used once, worked out from a palette's sixteen by one rule: fill 4 %, hover 8 %,
in front and under the pointer 12 %, hairline 18 %, pressed 22 % of the text over the ground; a control's line at least 3 : 1,
words at least 4.5 : 1 on a row under the pointer. A palette (`ui/theme-own-options.ts`) exchanges them one by one. Dark is Tokyo Night
and light Flexoki unless another is chosen. The space's color is in the wallpaper alone: 28 % of the sky, 16 % of the hills.

## States

At rest nothing; under the pointer the 8 % fill, at once; pressed 22 %; a key's focus one line in the words' color; asleep, the
icon at half strength; loading, a spinner of two by four dots; dropped on, the accent's line; can't be used, 42 %. Red fills
only what deletes or closes.

## Motion

Lists, menus and the launcher are there at once. A floating window comes in 120 ms from 96 % of its size. A page's border
changes its color in 500 ms. The spinner has eight steps in 0.8 s. With Reduce Motion the spinner stands and nothing grows.

## What each surface is modelled on

| Surface | Model |
|---|---|
| Window, tiles, splits, an empty space | Hyprland as Omarchy sets it up: gaps of 10, borders of 2, an empty workspace is the wallpaper |
| Bar: menu mark, workspaces, clock, tray | Omarchy's Waybar |
| Launcher, menus, Quick Tab, the site's card | its launcher (Walker) and the Omarchy menu |
| Notes, toasts, updates | its notifications (Mako) |
| Sidebar's head, the Library's and Settings' last line | tmux's line and a Neovim status line |
| Address | a shell's prompt with a hollow cursor |
| Folders and nested tabs | a file tree in the editor |
| Player | btop's boxes with their name in the line |
| Settings, the Brief | a config file in an editor: line numbers, comments, sections, the equals signs in one column |
| Library | a file manager's listing: places at the left, days as headings, 28 to a row, pictures four across |
| Easels, Boosts, previews | floating windows, the only ones with a title bar |

Sources: [the manual](https://learn.omacom.io/2/the-omarchy-manual), [its hotkeys](https://learn.omacom.io/2/the-omarchy-manual/53/hotkeys),
[the project's configuration](https://github.com/basecamp/omarchy) (MIT), [its brand page](https://omarchy.org/brand/).

## What's ours

The icons, the menu mark (three tiles) and the wallpaper (an evening sky over four hills) are drawn for Margin. Nothing here is
Omarchy's logo, wordmark or wallpaper. Type: `fonts/OFL-JetBrainsMono.txt`. Palettes: `LICENSE-Palettes.txt`.
