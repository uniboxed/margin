// Each tab's history as its pages said it (content/tab-history.ts, shared/tab-history.ts), in this copy's memory only,
// and whether it can go back and forward, said to Margin.app for a tab it shows (`push`: background/hosted.ts).
import { historySeen, historyStep, type HistoryEnds, type TabHistory } from '../shared/tab-history.ts';

const TABS_KEPT = 500;

export function createTabHistories<T extends { id?: number }>(push: (tab: T, url: string, ends: HistoryEnds) => boolean) {
  const tabs = new Map<number, TabHistory & HistoryEnds & { url: string }>();
  return {
    /** What a tab's page says of its place. True: the app was told. */
    said(tab: T, url: unknown, seen: unknown): boolean {
      if (tab.id == null || typeof url !== 'string' || url.length > 8192 || !historySeen(seen)) return false;
      const next = { ...historyStep(tabs.get(tab.id), seen), url };
      tabs.delete(tab.id);
      tabs.set(tab.id, next);
      if (tabs.size > TABS_KEPT) tabs.delete(tabs.keys().next().value!);
      return push(tab, url, next);
    },
    /** A tab the app shows now: told again (its page may have said it before the tab was an item's). */
    shown(tab: T) {
      const known = tab.id == null ? null : tabs.get(tab.id);
      return known ? push(tab, known.url, known) : false;
    },
    /** One of its pages has said its place. */
    has: (tabId: number) => tabs.has(tabId),
    removed(tabId: number) { tabs.delete(tabId); },
  };
}
