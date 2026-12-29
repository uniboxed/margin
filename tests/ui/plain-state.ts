// A state as plain data, as pages read it from storage: the spaces, pins, folders, favorites, splits, tabs and archive
// laid out as given, read as storage is (state/model.ts normalizeState). The rules that made such a state (a pin
// added, a tab moved to a space) are margin-core's library's, spec'd by tests/fixtures/library (its Rust tests): the
// page's tests draw from the state they need without running them (DECISIONS.md 2026-12-02, the TS copy's retirement).
import { normalizeState } from '../../extension/state/model.ts';
import { stepLine, stopAt, tabLine } from '../../extension/shared/view.ts';
import type { KeptTab, Space, State, TabRecord } from '../../types/margin';

export const PERSONAL: Space = { id: 'personal', name: 'Personal', emoji: '🏠', color: '#6c5ce7' };

/** An open tab as given: its window (1), place (`index`, 0), and where it is in the list (`order`: its index). */
export type PlainTab = Partial<TabRecord> & { id: number, url: string, space?: string };

/** An open tab's record, as the copy kept one: its Margin tab id `t-<id>` (`mid`) unless given. */
export function tabRecord({ space: _, ...t }: PlainTab): TabRecord {
  const index = t.index ?? 0;
  return {
    windowId: 1, title: '', favIconUrl: '', active: false, lastActive: 0, ...t,
    index, mid: t.mid ?? `t-${t.id}`, order: t.order ?? index,
  };
}

/** A kept tab (not open) of a space, as given. */
export function keptTab(k: Partial<KeptTab> & { id: string, url: string, spaceId: string }): KeptTab {
  return { title: '', favIconUrl: '', order: 0, lastActive: 0, keptAt: 0, why: 'window', ...k };
}

/**
 * A state: `spaces` (Personal alone by default), `tabs` (each in its `space`, the first space by default), `windows`
 * (each window's space), the rest as stored (pins, folders, favorites, splits, airTraffic, archive, settings, …).
 */
export function plainState({ spaces = [PERSONAL], tabs = [], kept = [], windows = {}, ...rest }: { spaces?: Space[], tabs?: PlainTab[], kept?: KeptTab[], windows?: Record<number, string> } & Record<string, unknown> = {}): State {
  return normalizeState({
    spaces,
    activeSpaceByWindow: windows,
    tabSpace: Object.fromEntries(tabs.map((t) => [t.id, t.space ?? spaces[0].id])),
    tabs: Object.fromEntries(tabs.map((t) => [t.id, tabRecord(t)])),
    keptTabs: Object.fromEntries(kept.map((k) => [k.id, k])),
    ...rest,
  });
}

/** Where a press of the next (1) or previous (-1) tab key goes from the page `from` (shared/view.ts): the page it lands
 *  on, or its row (`pin:…`, `favorite:…`) where that has none; null: nowhere. */
export function pressTab(state: State, windowId: number, from: number | string | null, dir: 1 | -1): number | string | null {
  const line = tabLine(state, windowId, from);
  const to = stepLine(line, stopAt(line, from), dir);
  return to && (to.kind === 'tab' ? to.id : to.tabs[0] ?? to.key);
}
