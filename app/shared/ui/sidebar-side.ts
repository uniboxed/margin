// Which side Margin's sidebar is on: the person's choice (Settings › Appearance, `settings.sidebarSide`), where the
// theme draws it there. A theme says the sides it draws in its theme.json (`layout.sides`; its `layout.reveal`, the edge
// a hidden sidebar comes out of, is its own side when it gives none). It draws its template for that side (`m-peek`, its
// sidebar's edge, written as for it), and for the other with `[data-side="right"]` (or "left") on its root
// (`window.side`, bound as it likes). Margin turns its edges round with it: where the sidebar comes out, which way its
// edge is dragged.

export type Side = 'left' | 'right';
export const SIDES: readonly Side[] = Object.freeze(['left', 'right']);

type Layout = { reveal?: unknown, sides?: unknown } | null | undefined;

/** The side a theme draws its template for: its reveal edge when that's left or right, else the left. */
export function ownSide(layout: Layout): Side {
  return layout?.reveal === 'right' ? 'right' : 'left';
}

/** The sides a theme draws: its own, and those it names (`layout.sides`). */
export function themeSides(layout: Layout): Side[] {
  const named = Array.isArray(layout?.sides) ? layout.sides.filter((s): s is Side => s === 'left' || s === 'right') : [];
  return SIDES.filter((s) => s === ownSide(layout) || named.includes(s));
}

/** The side the sidebar is drawn on: the one chosen when the theme draws it, else the theme's own. */
export function sidebarSide(layout: Layout, chosen: unknown): Side {
  return (chosen === 'left' || chosen === 'right') && themeSides(layout).includes(chosen) ? chosen : ownSide(layout);
}

/** One of a theme's edges (`m-peek`'s: written for its own side) as it is with the sidebar on `side`: left and right
 *  turned round when that's the other side, top and bottom as they are. */
export function edgeOn(edge: string, layout: Layout, side: Side): string {
  if (side === ownSide(layout)) return edge;
  return edge === 'left' ? 'right' : edge === 'right' ? 'left' : edge;
}
