# Linear

What this theme is measured against, and what it does with it. Margin's own drawing throughout: nothing of Linear's logo, icons, pictures, sounds or words is in it, and it isn't theirs.

## What the real one does (looked up 2026-12-29)

Sources:
- The refresh of March 2026: <https://linear.app/now/behind-the-latest-design-refresh>, <https://linear.app/changelog/2026-03-12-ui-refresh>
- The redesign before it: <https://linear.app/now/how-we-redesigned-the-linear-ui>
- What it can do, and how it's named: <https://linear.app/docs/display-options>, <https://linear.app/docs/account-preferences>, <https://linear.app/docs/configuring-workflows>, <https://linear.app/docs/board-layout>
- Its colors, type, corners and times: the style sheets of <https://linear.app/homepage>, whose pictures of the app are the app's own.

| | Dark | Light |
|---|---|---|
| Frame, panel, levels over it | #08090a, #0f1011, #141516, #191a1b | #f4f4f4, #ffffff, #f8f8f8, #f0f0f0 |
| Hairlines | #23252a, #34343a; white at 5 and 8% | #e9e8ea, #dcdbdd; black at 5 and 8% |
| Words, in four grays | #f7f8f8, #d0d6e0, #8a8f98, #62666d | #282a30, #3c4149, #6f6e77, #86848d |
| Accent | #5e6ad2, #7170ff | #5e6ad2, #7070ff |
| A strong button | #e5e5e6 with dark words | #282a30 with white words |

- States: green #27a644, orange #fc7840, red #eb5757, yellow #f0bf00.
- Type: Inter, 12 to 15 px, 13 in lists; weights 400, 510, 590; headings a little tighter.
- Corners 4, 6, 8, 12; focus a 2 px ring; what's under the pointer comes at once and goes in 150 ms; the rest 100 to 250 ms, easing out, no bounce.
- The window: a sidebar a shade dimmer than the page ("a few notches"), few and soft lines, small gray icons with no colored tiles behind them; the page in a panel 8 px in, a hairline round it, a header of about 40 that says where you are.
- A list: a band for each group (its mark, name, count, a + at its end), rows with a round mark for their state, the title, gray facts at the right.
- The marks: dashed ring, empty ring, a ring filling like a pie, a full disc with a tick, a gray disc with a ×.
- Its command menu: wide, near the top, a chip that says what it acts on, a large plain field, rows with their keys in small caps.
- Settings: a narrow list at the left with small gray headings, one column of cards with hairlines, title and gray line at the left, a small control at the right.

## What the theme does with it

**One thought: a list of work.** Everything open in Margin is a row with a round mark that says how it is, and every command has its key beside it.

- **The mark** (`parts/rows.html`, `.ln-mark`): dashed, asleep or a pin that isn't open; an empty ring, open; half full in yellow, the one in front; filling a quarter at a time, loading. A tick only where something is done: archived, downloaded, copied. The mark is before the site's icon in every list Margin has.
- **Groups**: "Pinned" folds by its band, "Today" has its count, Clear under the pointer, and a +. A folder is a project: a tick for each of its pins, green while its page is there, and how many.
- **The space is the workspace**: a square in its color, its name, a chevron; beside it search and a round button for a new tab. Its color is nowhere else but in the header's path, so a loud one stays quiet.
- **The header** (the `lid`): the space's square › site › page (its name is beside it, over the list). A press opens the command bar; the empty part moves the window. Hidden or out over the page, the address is a field among the sidebar's rows, and the favorites, rows with their names in a docked sidebar, are one row of icons.
- **The window's buttons**: three gray discs, in color under the pointer, the sidebar's button beside them (at the window's edge with the sidebar on the right), where it stays when the page's toolbar takes the arrows.
- **Color**: four grays do the ordering. The violet is for the ring round what has the keys, a line of progress, a switch that's on. The strongest button is the ink turned round, not violet.
- **Motion**: 100 to 150 ms, `opacity` and `transform` only, nothing bounces, nothing runs while nothing happens.

It keeps apart from its neighbors: Raycast is one command bar, Vercel is lines on a grid, shadcn is plain cards and rings; this is a list.

## Licences

Inter: SIL Open Font License 1.1 (`fonts/OFL-Inter.txt`). Icons: drawn for this theme on a grid of 16, one line of 1.5 with round ends (`icons/SOURCES.txt`).
