# Arcadia draws its own tab list scroller, over the resize edge as the list scrolls (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth: while the list scrolls, the scrollbar should be on top of the sidebar's resize edge. Coming onto the edge while it shows should fade it out and show the resize bar, as now but a bit quicker.

## What was wrong

The scroller was macOS's own overlay scroller, at the sidebar's edge. The resize handle's 12 pt strip lay over it. Its fade is macOS's: it can't be hidden quickly or shown on demand. A scroll with the pointer on that strip didn't reach the list at all.

## Decision

- **Arcadia draws the knob** (`.tab-scroller`, `m-scroller="tabs"`), Arc's (Cra's SidebarScroller):
  - 4 pt wide, 3 pt in from the sidebar's edge, at least 24 pt long, 3 pt from the list's ends;
  - the ink at 40%, over the resize edge;
  - macOS's scroller hidden.
- **Margin places it** (ui/behaviors/scroll.ts): `--m-scroller-top` and `--m-scroller-size`.
  - It is marked `m-scrolling` from a scroll of the person's until 0.9 s after the last. Margin's own scrolls (a restored position) don't show it.
- **The last one wins, the knob or the edge:**
  - While the list scrolls, the resize bar is hidden (the sidebar on the left: on the right the edges differ).
  - The pointer moving onto the resize edge ends `m-scrolling` at once. The knob fades out in 160 ms, the resize bar in 90 ms (was 150).
- **A scroll over the resize edge scrolls the list**, as anywhere in it (forwarded by scroll.ts).
- **None while a swipe between spaces moves the list**, as before.
- **For every theme:** `m-scroller` is in the themes README.

## Tests

Arcadia's `library-panels.test.ts`, in WebKit and Chromium:

- the knob's size and place;
- macOS's scroller none;
- shown as the list scrolls;
- a scroll over the edge shows it and hides the edge's bar;
- the pointer onto the edge hides it and shows the bar;
- gone 0.9 s after the last scroll.
