// What Margin's core picks for a click, as the state says it ahead (margin-core library/picks.rs, the state's `picks`
// and `splitLimits`): the item a space's switch shows, the one shown after an item closes, the one an item is split
// with, a pane's least size and a split's most panes. The page draws a click with these at once (a close's next row, a
// switch's highlight, a split's room), never a guess of its own: where the core's answer comes it's the same one.
// Not said (a state from before them): nothing drawn ahead, no room checked; the core's answer shows what it does.
//
// The core names library items (`t-…` ids). A row is an open tab's number (its item its `mid`) or, not open, the item
// itself (a kept row): these turn one into the other.
import type { State } from '../../../types/margin';

type AnyState = (Partial<State> & Record<string, any>) | null | undefined;
export type RowId = number | string;
export type PaneLeast = { width: number, height: number };

const said = (state: AnyState, key: 'spaces' | 'afterClear' | 'afterClose' | 'splitWith'): Record<string, unknown> | null => {
  const map = state?.picks?.[key];
  return map && typeof map === 'object' ? map : null;
};
const item = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** A row's library item: an open row's `mid`, a kept row's own id; null for a row of no item. */
export function itemOfRow(state: AnyState, row: RowId | null | undefined): string | null {
  if (typeof row === 'string') return row || null;
  if (typeof row !== 'number') return null;
  return item(state?.tabs?.[row]?.mid);
}

/** An item's row in window `windowId`: its open row's number there, else the item's own id (its kept row). */
export function rowOfItem(state: AnyState, id: string, windowId: number | null): RowId {
  for (const t of Object.values(state?.tabs ?? {}) as any[]) if (t?.mid === id && t.windowId === windowId && Number.isInteger(t.id)) return t.id;
  return id;
}

/** The row a switch to `spaceId` shows (the core's `setSpace`); null: none said. */
export function spaceFrontRow(state: AnyState, spaceId: string, windowId: number | null): RowId | null {
  const id = item(said(state, 'spaces')?.[spaceId]);
  return id ? rowOfItem(state, id, windowId) : null;
}

/** Which of Margin's own pages a row is, by its address (margin://settings, the Brief, the theme store); null: an app's
 *  window or a web page's. (A row that isn't open, a tab since a restart, is one too: its page went from under it before it
 *  was covered, a dark one straight to white, 2026-12-28.) */
export type OwnPage = 'settings' | 'brief' | 'themes' | 'start';
export function ownPageOf(state: AnyState, row: RowId | null | undefined): OwnPage | null {
  const url = typeof row === 'number' ? state?.tabs?.[row]?.url
    : row == null ? null : (state?.keptTabs?.[row] ?? state?.pins?.find((p) => p?.id === row) ?? state?.favorites?.find((f) => f?.id === row))?.url;
  const page = /^margin:\/\/([a-z]+)\/?$/.exec(String(url ?? ''))?.[1];
  return page === 'settings' || page === 'brief' || page === 'themes' || page === 'start' ? page : null;
}

/** Whether a switch to `spaceId` lays out a split: the item it shows is one of a split's panes (each named by its item,
 *  or by its open row's number). */
export function spaceShowsSplit(state: AnyState, spaceId: string): boolean {
  const id = item(said(state, 'spaces')?.[spaceId]);
  return !!id && !!state?.splits?.some((g) => Array.isArray(g?.panes) && g.panes.length > 1
    && g.panes.some((p) => p === id || (/^\d+$/.test(String(p)) && itemOfRow(state, Number(p)) === id)));
}

/** The row shown after `row` closes (the core's `closeTab`: its split's next pane, else its space's used last); null:
 *  none said, or the row is of no item. */
export function afterCloseRow(state: AnyState, row: RowId, windowId: number | null): RowId | null {
  const of = itemOfRow(state, row);
  const id = of ? item(said(state, 'afterClose')?.[of]) : null;
  return id ? rowOfItem(state, id, windowId) : null;
}

/** The row shown once space `spaceId`'s tabs are cleared (the core's `clearToday`: a pin's or favorite's page, used last
 *  of those that stay); null: none. */
export function afterClearRow(state: AnyState, spaceId: string, windowId: number | null): RowId | null {
  const id = item(said(state, 'afterClear')?.[spaceId]);
  return id ? rowOfItem(state, id, windowId) : null;
}

/** The item `of` is split with when it's added to a split (the core's `addToSplit` with no `nextTo`); null: none. */
export function splitWith(state: AnyState, of: string): string | null {
  return item(said(state, 'splitWith')?.[of]);
}

const size = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** A pane's least size (the core's `PANE_LEAST`); null: not said. */
export function paneLeast(state: AnyState): PaneLeast | null {
  const l = state?.splitLimits?.paneLeast;
  const width = size(l?.width), height = size(l?.height);
  return width != null && height != null ? { width, height } : null;
}

/** A split's most panes (the core's `MAX_SPLIT_PANES`); null: not said. */
export function maxPanes(state: AnyState): number | null {
  const n = state?.splitLimits?.maxPanes;
  return Number.isInteger(n) && n > 0 ? n : null;
}
