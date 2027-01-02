# Mac OS 9, how it's built

The model is Mac OS 9.0's Platinum look, October 1999, drawn anew: no artwork, icon, sound, wallpaper or font of the system's own.
It's a small desktop, not one frame: the tabs are a list window, the page a document window, the player a palette, the spaces the
tabs of pop-up windows on the bottom edge beside a control strip.

## What it's built on

- **Edges** are one hard point each: a black line, white from the upper left, dark at the lower right. A window is that line, the two
  edges, two points of frame, a groove and the contents' own line: six points in all (`--o-rim`). Its shadow is one black point,
  starting one in from the corner. No blur, no gradient but in the boxes and the bars.
  (*Mac OS 8 Human Interface Guidelines*, 1997, [windows](https://discmaster.textfiles.com/file/32774/Dev.CD%20Dec%2098%20RL2.toast/Technical%20Publications/mac/HIGOS8Guide/thig-60.html?html=true);
  measured on [captures of 9.0](https://guidebookgallery.org/screenshots/macos90).)
- **Colors**: faces `#dddddd`, frame `#cccccc`, lists and panes `#eeeeee`; the accent is a ramp of six, Lavender from `#ccccff` to
  `#000055`, on scroll bars, menus, rings, triangles and icons only. The desktop is the space's color in a good deal of gray, always darker than
  the windows. Dark never was: the same edges on `#424247`, the lists darker than the faces, the chip turned over.
- **Three kinds of "chosen"**, and only these: in lists of things (tabs, folders) the icon darkened and the name alone white on a black
  chip, as wide as the name; in list boxes (Find, a folder's card, Quick Tab) the whole row in the highlight color; in menus a dark
  line with white words. Never a full dark row in a list.
- **Type**: two bitmap faces drawn for it at 12 points on 16 (`fonts/`): Platinum System, two points a stem, for titles, menus, buttons and
  labels; Platinum Views, one point, for lists, fields and words. One size; 24 where something is a heading of a page. Nothing is made bold or
  slanted by the browser (`font-synthesis: none`), and nothing stands on half a point.
- **Sizes**: bars 20 and their line, boxes 13 (24 by 20 to press), rows 24 (the system's were 18), headers 21, push buttons 20 high and at least 58 wide,
  the ring 3 outside, check boxes 12, scroll bars 16, menus 22 a line.
- **States**: under the pointer a pale lavender (Mac OS 9 had none); pressed in, dark with white; the keys a 2 point ring, and a dotted line in a push button; can't be used,
  a gray line without an edge.
- **Motion** in steps, never eased, 90 to 150 ms; menus, alerts and balloons are there at once. The pole and the chasing arrows stand still with Reduce Motion.
- **Icons**: 16 by 16 squares, an outline, three lavenders with the light from the upper left; a few colors where a thing has its own.

## What each part is after

| Part | After |
|---|---|
| sidebar, top, title | a Finder window in list view: close box at the left, zoom and collapse at the right, the space's folder and name between ribs, how many are pinned and open below; the size box is the sidebar's width |
| address, the page | a document window with its own bar (a box closes the tab, one leaves the page alone) and a strip with the sidebar's button, Back and Forward in one, Reload, "Address:" |
| favorites | Finder's view "as Buttons" |
| rows | one sorted column with its headers, Pinned (folds the pins) and Today (New Tab at its right); disclosure triangles; the scroll bar is there all the time, both arrows at its end |
| player | a floating palette with a small display and the key that stops it; the others over it under the pointer |
| bottom | the Control Strip with Library, Ask when enabled and New, and pop-up windows' tabs, one a space, a folder in its own color |
| palette, launcher | the Find window; a new tab is the bare desktop with Find on it, the pins as icons at the right |
| menu, tooltips | the system's own; help balloons |
| prompt, notice, toast | the movable alert with its red stripes; the notice as a small yellow palette |
| settings, settings-form | a control panel with folder tabs, etched boxes, pop-up menus, check boxes |
| library | a window with a column of bevel buttons and a list by columns; Spaces as windows on the desktop. The list's window rolls up to its bar over it |
| folder-card, space-editor, create-space | a pop-up window with its tab on top; Get Info; a page in the list's window |
| preview, quick-bar, split | document windows; an editor's window split by a ridged bar |
| page-toolbar, site-panel | the document's strip; a tool palette |
| loader, progress | a program starting: a small window with the barber pole |

## Where it stops short of its drawing

- A window can't be rolled up by a double click on its bar, nor opened by zoom rectangles: no part of a theme can keep a state of its own, and nothing says where a window was opened from.
- Find has no relevance bars and no Open Tabs, Archive or Spaces to search alone: the page isn't told how well a thing matched, and Margin searches everything at once, or its commands, or a site.
- The player has no time and no slider: neither is told to a theme.
- A split is one window with its pages side by side, not a window each: a pane has no bar of its own a theme could draw.
- With the sidebar hidden the page has the whole window, so it has no bar of its own then, and the strip and the tabs come out with the list.
