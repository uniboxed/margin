# Windows 95, how it's built

The model is Windows 95 as it shipped in August 1995, drawn anew: no artwork, icon, sound or font of the system's own.

## What it's built on

- **Edges** are two lines, the light from the top left, in the four shades Windows names: highlight, light, shadow, dark shadow
  ([GetSysColor](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-getsyscolor),
  [DrawEdge](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-drawedge)). A window's frame is raised, a button
  raised harder, a field or a list sunken, a rule or a group's frame etched (shadow, then highlight). `--frame-up`, `--up`, `--down`, `--etched`.
- **Sizes**: a push button 50 × 14 dialog units, 75 × 23 points, here 75 × 25 for the pointer; 11 to a dialog's edge, 7 between
  things that belong together; a group's first control 11 units under its frame's top, the words of the frame 9 in
  ([Layout, 1995 to 2000](https://learn.microsoft.com/en-us/previous-versions/ms997619(v=msdn.10)),
  [Layout](https://learn.microsoft.com/windows/win32/uxguide/vis-layout)). Message boxes have their buttons in the middle, other
  windows at the lower right, the default one first.
- **Colors**: the face `#c0c0c0`, `#ffffff`, `#dfdfdf`, `#808080`, `#000000`, the caption and what's chosen `#000080`, a tip `#ffffe1`,
  the desktop `#008080`. A caption is one color, as in 1995 (its fade is 1998's). What's chosen and the captions follow the
  theme store's accent; the color schemes there recolor all of it, so colors are written out.
- **Type**: Tahoma 12 on 16, bold for captions and the tree's branches; one size everywhere. (The system's own face was a
  bitmap; Tahoma is what followed it, and is on every Mac and Windows PC.)
- **States**: chosen is navy with a dotted line in yellow, what navy inverts to; the keys are a dotted line inside; pressed is a
  black line and a point down and right; on (a space, the split's front pane, muted) is dithered and sunken; can't be used
  is gray with a white echo. Under the pointer, which the system left unmarked, a name has a pale fill.
- **Dark** never was: a storm at night. The same edges on `#333336`, the lists darker than the face, the captions a lighter blue.
- **Motion** is in steps, never eased, and short (90 to 120 ms); menus, dialogs and tips are there at once. Nothing moves with
  Reduce Motion, and pictures that move stand still.

## What each part is after

| Part | After |
|---|---|
| top, address | a window's caption with the page's icon and title, its three buttons at the right end (the last two points apart), gray while another app is in front; Explorer's toolbar with its Address field; out over the page the sidebar is a window of its own |
| favorites, title, rows | Explorer's tree: three branches, dotted lines, boxes with + and −, a scroll bar when it's needed |
| bottom | the taskbar: a button that opens a menu upward, a button for each space, a sunken field at the end |
| palette | Run, over Find's list with its columns |
| menu, tooltips | the system's own; access letters underlined, a black arrow for a list; + opens the taskbar button's menu, large icons beside a band with the name |
| prompt, notice | a message box over the screen dithered as Shut Down had it; a small box with the bubble |
| toast, update | a yellow tip; a button that opens to a window |
| settings, settings-form | a property sheet on the desktop, with Display Properties' monitor, group boxes, check boxes, spin boxes |
| launcher | the desktop with its icons, Run and a list open on it |
| loader, progress | the Copying box, a sheet flying out of a folder, blocks along a bar; an hourglass at the start |
| library | a folder window: large icons at the left, a list at the right; Spaces as windows on the desktop |
| player | CD Player: green letters on black, raised buttons |
| space-editor, create-space | a small properties box in the tree; a wizard's page |
| picker | the Color box: basic colors, the matrix, trackbars, option buttons |
| preview, quick-bar, split | child windows with captions |
| site-panel, page-toolbar | a small window with a toolbar; Explorer's toolbar |
