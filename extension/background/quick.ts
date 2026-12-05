// The quick window (docs/LINK-ROUTING.md "Where an outside link opens"; margin-core session/quick.rs): a link from
// another app while Margin isn't in front opens in a small window of this browser's own, where the person is. This
// copy makes it (`hostQuickWindow`), keeps its one page (a link its page opens in a new tab becomes its page, as the
// preview card's does), says its page and its close to Margin.app (`quickPage`, `quickClosed`), tells its page it's in
// one (`quickWindow`: its ⌘↩ is Open in Margin, content/peek.ts), and on Open in Margin moves its tab into the
// profile's main window as the new item's (`hostPromoteQuick`: the quick window closes with its last tab, its page
// kept: no reload).
//
// Never one of Margin's hosted windows: nothing of Margin's page features runs in it, and Margin.app never places,
// parks or covers it. Memory only (a copy started again forgets them: they're the person's windows from then on).

type Tab = { id?: number, windowId?: number, url?: string, pendingUrl?: string, title?: string, openerTabId?: number };
type Win = { id?: number, tabs?: Tab[] };
export type QuickDeps = {
  createWindow(props: Record<string, unknown>): Promise<Win | null>,
  removeWindow(id: number): Promise<void>,
  getTab(id: number): Promise<Tab | null>,
  queryTabs(q: { windowId: number }): Promise<Tab[]>,
  moveTab?(id: number, props: { windowId: number, index: number }): Promise<Tab | null>,
  activateTab(id: number): Promise<unknown>,
  removeTab(id: number): Promise<void>,
  /** The moved tab tagged as the new item's (hosted.ts `adopt`). */
  adopt(tabId: number, itemId: string): Promise<boolean>,
  push(windowId: number, msg: Record<string, unknown>): unknown,
  tellPage(tabId: number, quickId: string | null): void,
  /** The toolbar button for that tab: Open in Margin (its words), or off (null). */
  button(tabId: number, title: string | null): void,
};

export const QUICK_ID = /^quick-[0-9]{1,12}$/;
const ITEM = /^[A-Za-z0-9_.:-]{1,256}$/;
const WEB = /^https?:\/\//i;
/** The prefix of a quick window's page's tag as Margin.app names it (`fromItemId`). */
export const QUICK_PREFIX = 'quick:';
/** At most this many quick windows kept track of (the oldest forgotten: its window stays, the person's). */
const KEPT = 16;

export function createQuickWindows(deps: QuickDeps) {
  // quick id → its window and its page's tab.
  const quick = new Map<string, { windowId: number, tabId: number, title: string }>();
  // (Its page told it's a quick window's, and its toolbar button made Open in Margin; or both taken back.)
  const mark = (tabId: number, id: string | null) => {
    deps.tellPage(tabId, id);
    deps.button(tabId, id ? quick.get(id)?.title ?? 'Open in Margin' : null);
  };
  const byWindow = (windowId: number) => [...quick.entries()].find(([, q]) => q.windowId === windowId)?.[0] ?? null;
  const byTab = (tabId: number) => [...quick.entries()].find(([, q]) => q.tabId === tabId)?.[0] ?? null;
  const say = (id: string, tab: Tab) => {
    const q = quick.get(id);
    if (!q) return;
    deps.push(q.windowId, { type: 'quickPage', quickId: id, url: String(tab.url || tab.pendingUrl || '').slice(0, 8192), title: String(tab.title ?? '').slice(0, 300) });
  };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined);
  return {
    /** Margin.app's `hostQuickWindow { quickId, url, left, top, width, height }`: a normal window at that rect, focused,
     * at that page. Answers its `windowId` and its page's `tabId`, or null (refused: the app opens the link in its own
     * window as before). */
    async open({ quickId, url, left, top, width, height, title }: { quickId?: unknown, url?: unknown, left?: unknown, top?: unknown, width?: unknown, height?: unknown, title?: unknown }) {
      if (typeof quickId !== 'string' || !QUICK_ID.test(quickId) || quick.has(quickId)) return null;
      if (typeof url !== 'string' || !WEB.test(url) || url.length > 8192) return null;
      const rect = { left: num(left), top: num(top), width: num(width), height: num(height) };
      const sized = rect.width! > 0 && rect.height! > 0 && rect.left !== undefined && rect.top !== undefined ? rect : {};
      // (A browser that won't take the rect: made where it puts a new window, rather than none.)
      const win = await deps.createWindow({ url, focused: true, type: 'normal', ...sized }).catch(() => null)
        ?? await deps.createWindow({ url, focused: true }).catch(() => null);
      if (win?.id == null) return null;
      const tabId = win.tabs?.[0]?.id ?? (await deps.queryTabs({ windowId: win.id }).catch(() => [] as Tab[]))[0]?.id;
      if (tabId == null) return null;
      const words = typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : 'Open in Margin';
      quick.set(quickId, { windowId: win.id, tabId, title: words });
      if (quick.size > KEPT) quick.delete(quick.keys().next().value!);
      mark(tabId, quickId);
      return { windowId: win.id, tabId };
    },
    /** Open in Margin (`hostPromoteQuick { fromItemId: 'quick:<id>', toWindowId, toItemId }`): its tab moved into that
     * window, tagged as the item's, made its active tab; the quick window, left with no tab, closes (closed here if
     * the browser keeps it). `{ ok: false }`: not moved (the app opens the item at its address and closes it). */
    async promote({ fromItemId, toWindowId, toItemId }: { fromItemId?: unknown, toWindowId?: unknown, toItemId?: unknown }) {
      if (typeof fromItemId !== 'string' || !fromItemId.startsWith(QUICK_PREFIX)) return { ok: false };
      if (typeof toItemId !== 'string' || !ITEM.test(toItemId) || !Number.isInteger(toWindowId)) return { ok: false };
      const id = fromItemId.slice(QUICK_PREFIX.length);
      const q = quick.get(id);
      if (!q || !deps.moveTab) return { ok: false };
      const moved = await deps.moveTab(q.tabId, { windowId: toWindowId as number, index: -1 }).catch(() => null);
      if (moved?.id == null) return { ok: false };
      quick.delete(id);
      mark(moved.id, null);
      await deps.adopt(moved.id, toItemId);
      await deps.activateTab(moved.id).catch(() => null);
      const left = await deps.queryTabs({ windowId: q.windowId }).catch(() => [] as Tab[]);
      if (left.length) await deps.removeWindow(q.windowId).catch(() => {});
      return { ok: true, tabId: moved.id, moved: true };
    },
    /** Margin.app's `hostQuickClose { quickId }`: its window closed (its page opened elsewhere). */
    async close({ quickId }: { quickId?: unknown }) {
      if (typeof quickId !== 'string') return { closed: false };
      const q = quick.get(quickId);
      if (!q) return { closed: false };
      quick.delete(quickId);
      await deps.removeWindow(q.windowId).catch(() => {});
      return { closed: true };
    },
    /** A window closed (windows.onRemoved): a quick one's said to the app and forgotten. True: a quick window's. */
    windowRemoved(windowId: number) {
      const id = byWindow(windowId);
      if (!id) return false;
      quick.delete(id);
      deps.push(windowId, { type: 'quickClosed', quickId: id });
      return true;
    },
    /** A tab made in a quick window (a link its page opened in a new tab): its page from now, the one before closed.
     * True: a quick window's. */
    async tabCreated(tab: Tab) {
      if (tab?.id == null || tab.windowId == null) return false;
      const id = byWindow(tab.windowId);
      if (!id) return false;
      const q = quick.get(id)!;
      if (q.tabId === tab.id) return false;
      const before = q.tabId;
      quick.set(id, { ...q, tabId: tab.id });
      mark(tab.id, id);
      say(id, tab);
      const old = await deps.getTab(before).catch(() => null);
      if (old?.windowId === tab.windowId) await deps.removeTab(before).catch(() => {});
      return true;
    },
    /** A tab's change (tabs.onUpdated): a quick window's page's address or title, said. True: a quick window's. */
    tabUpdated(tabId: number, change: { url?: string, title?: string }, tab: Tab) {
      const id = byTab(tabId);
      if (!id) return false;
      if (change?.url || change?.title !== undefined) say(id, tab);
      return true;
    },
    /** The quick window a tab's page is in (its keys: `quickKey`), null: none. */
    quickOfTab: (tabId: number) => byTab(tabId),
    /** A quick window's id by its window, null: not one. */
    quickOfWindow: byWindow,
    /** For the tests. */
    all: () => new Map(quick),
  };
}
