# shadcn

A web app's shell of today, drawn for Margin after [shadcn/ui](https://ui.shadcn.com) (New York, v4) and its docs; not made
by them. Its icons are Lucide's open set (`icons/SOURCES.txt`). Restraint is the point:
neutral greys, hairlines, small type, one filled button in sight at a time. What makes it good is spacing, so everything sits on
the grid below.

## The numbers

- **Type**: Geist. 14/20 for everything read (400; 500 for what's in front, buttons and labels); 12/16 at 500 for labels over a
  group, badges and keys; 13/18 for help; 16/24 and 18/28 at 600 for headings; 24/32 at 600 for a page's title. No spaced
  letters, no capitals.
- **Grid**: 4 px. The window's edge, the sidebar's padding and a row's padding are 8; a card's and a dialog's 16 to 24. Rows are 32
  high (2 between them), menu items 32, fields and big buttons 36, small ones 32, ghost icon buttons 30, the window's own
  buttons 24, the page's header 48. Nothing pressed is smaller than 24 (20 across in a sidebar at its narrowest).
- **Corners**: 5 a key and a menu's item, 6 a small button, 8 a row, a button and a field, 10 a group's box, 12 the page and a dialog, 14 the
  command menu. What's inside a box is rounder by its padding less.
- **Lines**: 1 px, black at 10 % or white at 11 %. A line parts things; a shadow only lifts what floats.

## Colors

| | light | dark |
|---|---|---|
| sidebar and window | `#fafafa` | `#171717` |
| page, header | `#ffffff` | `#0a0a0a` |
| what floats | `#ffffff` | `#1c1c1c` |
| words, muted words | `#0a0a0a`, `#666666` | `#fafafa`, `#a1a1a1` |
| under the pointer, in front | 4 % black, `#ebebeb` | 6 % white, `#2b2b2b` |
| destructive | `#c70a10` | `#ff6467` |

The **primary** is the space's color (black, and white in the dark, without one), brought to a lightness its words can be read on.
It fills one button, a switch, a slider and the space's tile; never a row or a menu's item, which are grey. Every pair of words and
ground is 4.5:1 or more.

## States

Under the pointer a grey fill, pressed one step darker, both at once and never faded in. In front: a darker grey and 500. The keys: a
3 px soft ring round a field with its border darker, a 2 px line round anything else. Off: half as strong. Asleep: the site's icon at
half strength. Destructive words are red, and red fills nothing but the button that does it.

## Motion

What pops up fades in from 96 % of its size in 120 to 160 ms and only fades going; a toast comes up 12 px; a switch's knob slides in
120 ms; a skeleton pulses. Transform and opacity only. With Reduce Motion nothing moves and what comes, comes.

## What each part is modelled on

| Part | From |
|---|---|
| the window: a quiet shell, the page a card 8 px in with its own header | [Sidebar, `variant="inset"`](https://ui.shadcn.com/docs/components/sidebar), [blocks sidebar-08](https://ui.shadcn.com/blocks/sidebar) |
| the window's buttons | Button, outline, at its smallest icon size (`icon-xs`): 24, corners of 6, a 12 px sign, 4 apart. In muted ink; all three in full with the pointer on any, close in the destructive red; with another window in front, no fill and half the ink |
| the space's name | that block's team switcher in one line of 32: a tile, a name, how many tabs, up and down arrows |
| New Tab, with its key | [Button, outline](https://ui.shadcn.com/docs/components/button), [Kbd](https://ui.shadcn.com/docs/components/kbd) |
| favorites | [Button Group](https://ui.shadcn.com/docs/components/button-group) |
| pinned tabs, folders, tabs | `SidebarGroupLabel`, `SidebarMenu`, `SidebarMenuSub` and its rail, `SidebarMenuBadge`, `Collapsible`; a folder with an icon of its own shows it alone |
| the spaces at the foot | [Tabs](https://ui.shadcn.com/docs/components/tabs), icons alone, one without by its letters: the name is in the team switcher |
| the header | [Breadcrumb](https://ui.shadcn.com/docs/components/breadcrumb) and ghost buttons after a [Separator](https://ui.shadcn.com/docs/components/separator) |
| the command bar | [Command](https://ui.shadcn.com/docs/components/command), as the docs' own search: a ring round it, its field a box, the keys along the foot |
| menus | [Dropdown Menu](https://ui.shadcn.com/docs/components/dropdown-menu) |
| tooltips | [Tooltip](https://ui.shadcn.com/docs/components/tooltip) |
| what's asked, what's told, what's said | [Alert Dialog](https://ui.shadcn.com/docs/components/alert-dialog), [Alert](https://ui.shadcn.com/docs/components/alert) with a close and its buttons at its foot, [Sonner](https://ui.shadcn.com/docs/components/sonner) with its one button filled |
| Create a Space, a space edited, Settings | [Field](https://ui.shadcn.com/docs/components/field), [Input Group](https://ui.shadcn.com/docs/components/input-group), [Select](https://ui.shadcn.com/docs/components/select), [Switch](https://ui.shadcn.com/docs/components/switch), [Card](https://ui.shadcn.com/docs/components/card) |
| the New Tab page | Input Group, [Item](https://ui.shadcn.com/docs/components/item), [Table](https://ui.shadcn.com/docs/components/table) |
| an empty space's page | Empty, outlined: a dashed box, its tile, one line and an outline button |
| the Library | the sidebar's menu, Table, Tabs for the time, [Empty](https://ui.shadcn.com/docs/components/empty), Card |
| what Margin draws itself (Media, Downloads, Easels, Boosts, the store, the icons, the quit question) | the same buttons, fields, tabs and cards, said once in `look.css` (`--own-…`, `margin-controls`, `margin-panels`) and, where one has more, in its own file in `parts/`; in the Library they take its ground and ink |
| the color picker | [Popover](https://ui.shadcn.com/docs/components/popover), [Slider](https://ui.shadcn.com/docs/components/slider), a chart of swatches as on [Colors](https://ui.shadcn.com/colors) |
| a link's preview, Quick Tab | [Dialog](https://ui.shadcn.com/docs/components/dialog) with the window's header |
| the bar over a quick window | the header; Open in a space is a split button, its menu a [Combobox](https://ui.shadcn.com/docs/components/combobox) |
| a split | [Resizable](https://ui.shadcn.com/docs/components/resizable) and its handle |
| something opening | [Spinner](https://ui.shadcn.com/docs/components/spinner) in Empty's tile, [Skeleton](https://ui.shadcn.com/docs/components/skeleton) |

Its icons are Lucide's, one 24 grid and one weight (`icons/SOURCES.txt`); none is a system's own.
