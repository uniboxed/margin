// The quick window (docs/LINK-ROUTING.md "Where an outside link opens"; margin-core session/quick.rs): a link from
// another app while Margin isn't in front opens in a small window of this browser's own, where the person is. This
// copy makes it (`hostQuickWindow`), keeps its one page (a link its page opens in a new tab becomes its page, as the
// preview card's does), says its page and its close to Margin.app (`quickPage`, `quickClosed`), tells its page it's in
// one (`quickWindow`: its ⌘↩ is Open in Margin, content/peek.ts), and on Open in Margin moves its tab into the
// profile's main window as the new item's (`hostPromoteQuick`: the quick window closes with its last tab, its page
// kept: no reload).
//
// Never one of Margin's hosted windows: nothing of Margin's page features runs in it, and Margin.app never places,
// parks or covers it.
//
// Kept through this copy's background starting again (Safari unloads it when idle, and gives every window and tab a new
// id then: issue #124, and the real Mac 2026-12-05, a start 0.3 s after a quick window was made): each one's id, page
// and words are kept in the session's storage (`store`), and found again, the first time they're needed after a start,
// as the one tab at that address alone in a window Margin doesn't host (`relearn`). Its page's own word counts too: a
// page told it's a quick window's says so with its ⌘↩ (`claim`).

type Tab = { incognito?: boolean, id?: number, windowId?: number, url?: string, pendingUrl?: string, title?: string, openerTabId?: number };
type Win = { id?: number, tabs?: Tab[] };
export type QuickDeps = {
  focusWindow?(id: number): Promise<{ left?: number, top?: number, width?: number, height?: number }>,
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
  /** Every tab (`relearn`'s one look after a start), and whether Margin hosts a window. */
  allTabs?(): Promise<Tab[]>,
  isHosted?(windowId: number): boolean,
  /** The session's storage for the quick windows (survives the background's start, not Safari's quit). */
  store?: { load(): Promise<Kept[] | null>, save(list: Kept[]): Promise<void> },
  /** A line for Margin.app's log (never an address). */
  log?(line: string): void,
};
/** What's kept of a quick window through the background's start. */
export type Kept = { quickId: string, url: string, title: string, asked?: string };

export const QUICK_ID = /^quick-[0-9]{1,12}$/;
const ITEM = /^[A-Za-z0-9_.:-]{1,256}$/;
const WEB = /^https?:\/\//i;
/** The prefix of a quick window's page's tag as Margin.app names it (`fromItemId`). */
export const QUICK_PREFIX = 'quick:';
/** At most this many quick windows kept track of (the oldest forgotten: its window stays, the person's). */
const KEPT = 16;

export function createQuickWindows(deps: QuickDeps) {
  // quick id → its window and its page's tab.
  const quick = new Map<string, { windowId: number, tabId: number, title: string, url: string, asked: string }>();
  const keep = () => { void deps.store?.save([...quick.entries()].map(([quickId, q]) => ({ quickId, url: q.url, title: q.title, asked: q.asked })))?.catch?.(() => {}); };
  // The ones kept before this start, found again once (by their page: the one tab at that address alone in a window
  // Margin doesn't host); those not found forgotten.
  let relearned: Promise<void> | null = null;
  // (A window being made: its page can ask whether it's a quick window's before the browser answers the make.)
  let making: Promise<unknown> = Promise.resolve();
  const relearn = () => relearned ??= (async () => {
    const kept = (await deps.store?.load().catch(() => null)) ?? [];
    if (!kept.length || !deps.allTabs) return;
    const tabs = await deps.allTabs().catch(() => [] as Tab[]);
    const perWindow = new Map<number, number>();
    for (const t of tabs) if (t.windowId != null) perWindow.set(t.windowId, (perWindow.get(t.windowId) ?? 0) + 1);
    for (const k of kept) {
      if (quick.has(k.quickId) || !QUICK_ID.test(k.quickId)) continue;
      const found = tabs.filter((t) => t.id != null && t.windowId != null && (t.url || t.pendingUrl) === k.url
        && perWindow.get(t.windowId) === 1 && !deps.isHosted?.(t.windowId) && !byTab(t.id));
      if (found.length !== 1) { deps.log?.(`quick: ${k.quickId} not found again after a start (${found.length} pages at its address alone in a window)`); continue; }
      deps.log?.(`quick: ${k.quickId} found again after a start: window ${found[0].windowId}, tab ${found[0].id}`);
      quick.set(k.quickId, { windowId: found[0].windowId!, tabId: found[0].id!, title: k.title, url: k.url, asked: k.asked ?? k.url });
      mark(found[0].id!, k.quickId);
    }
    keep();
  })();
  // (Its page told it's a quick window's (its ⌘↩), or taken back.)
  const mark = (tabId: number, id: string | null) => { deps.tellPage(tabId, id); };
  const byWindow = (windowId: number) => [...quick.entries()].find(([, q]) => q.windowId === windowId)?.[0] ?? null;
  const byTab = (tabId: number) => [...quick.entries()].find(([, q]) => q.tabId === tabId)?.[0] ?? null;
  const say = (id: string, tab: Tab, completed = false) => {
    const q = quick.get(id);
    if (!q) return;
    const url = String(tab.url || tab.pendingUrl || '');
    if (WEB.test(url) && url !== q.url) { q.url = url.slice(0, 8192); keep(); }
    deps.push(q.windowId, { type: 'quickPage', ...(completed && !tab.incognito && tab.url && tab.windowId === q.windowId ? { loaded: true } : {}), quickId: id, url: String(tab.url || tab.pendingUrl || '').slice(0, 8192), title: String(tab.title ?? '').slice(0, 300) });
  };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined);
  return {
    /** Whether one is open (a copy that starts anew from nothing would no longer know it: upgrade.ts). */
    async any() {
      await relearn();
      return quick.size > 0;
    },
    // A repeated outside link. Recheck the living tab before raising it. A missing window or a
    // page that moved on is left alone and the core makes a fresh quick window for the link.
    async focus({ quickId, url }: { quickId?: unknown, url?: unknown }) {
      if (!deps.focusWindow || typeof quickId !== 'string' || !QUICK_ID.test(quickId) || typeof url !== 'string') return null;
      await relearn();
      const q = quick.get(quickId);
      if (!q || q.url !== url || deps.isHosted?.(q.windowId)) return null;
      const tab = await deps.getTab(q.tabId).catch(() => null);
      if (tab?.windowId !== q.windowId || (tab.pendingUrl || tab.url) !== url || quick.get(quickId) !== q) return null;
      const bounds = await deps.focusWindow(q.windowId).catch(() => null);
      if (!bounds) return null;
      const { left, top, width, height } = bounds;
      return { windowId: q.windowId, bounds: { left, top, width, height } };
    },
    /** Margin.app's `hostQuickWindow { quickId, url, left, top, width, height }`: a normal window at that rect, focused,
     * at that page. Answers its `windowId` and its page's `tabId`, or null (refused: the app opens the link in its own
     * window as before). */
    open(ask: { quickId?: unknown, url?: unknown, left?: unknown, top?: unknown, width?: unknown, height?: unknown, title?: unknown }) {
      const made = this.make(ask);
      making = made.catch(() => null);
      return made;
    },
    async make({ quickId, url, left, top, width, height, title }: { quickId?: unknown, url?: unknown, left?: unknown, top?: unknown, width?: unknown, height?: unknown, title?: unknown }) {
      if (typeof quickId !== 'string' || !QUICK_ID.test(quickId)) return null;
      if (typeof url !== 'string' || !WEB.test(url) || url.length > 8192) return null;
      // (Asked again after this copy's background started under the first ask: the window it made then, found again,
      // never a second one. An id given again for another page, a Margin started again since: the one before
      // forgotten, its window the person's now.)
      await relearn();
      const had = quick.get(quickId);
      if (had && had.asked === url) return { windowId: had.windowId, tabId: had.tabId };
      quick.delete(quickId);
      const rect = { left: num(left), top: num(top), width: num(width), height: num(height) };
      const sized = rect.width! > 0 && rect.height! > 0 && rect.left !== undefined && rect.top !== undefined ? rect : {};
      // (A browser that won't take the rect: made where it puts a new window, rather than none.)
      const win = await deps.createWindow({ url, focused: true, type: 'normal', ...sized }).catch(() => null)
        ?? await deps.createWindow({ url, focused: true }).catch(() => null);
      if (win?.id == null) return null;
      const tabId = win.tabs?.[0]?.id ?? (await deps.queryTabs({ windowId: win.id }).catch(() => [] as Tab[]))[0]?.id;
      if (tabId == null) return null;
      const words = typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : 'Open in Margin';
      quick.set(quickId, { windowId: win.id, tabId, title: words, url, asked: url });
      if (quick.size > KEPT) quick.delete(quick.keys().next().value!);
      mark(tabId, quickId);
      keep();
      deps.log?.(`quick: ${quickId} made: window ${win.id}, tab ${tabId}`);
      // (Where the browser put it: the app finds the window by it to bring it in front.)
      const b = win as { left?: number, top?: number, width?: number, height?: number };
      const bounds = [b.left, b.top, b.width, b.height].every(Number.isFinite) ? { left: b.left, top: b.top, width: b.width, height: b.height } : null;
      return { windowId: win.id, tabId, ...(bounds ? { bounds } : {}) };
    },
    /** Open in Margin (`hostPromoteQuick { fromItemId: 'quick:<id>', toWindowId, toItemId }`): its tab moved into that
     * window, tagged as the item's, made its active tab; the quick window, left with no tab, closes (closed here if
     * the browser keeps it). `{ ok: false }`: not moved (the app opens the item at its address and closes it). */
    async promote({ fromItemId, toWindowId, toItemId }: { fromItemId?: unknown, toWindowId?: unknown, toItemId?: unknown }) {
      if (typeof fromItemId !== 'string' || !fromItemId.startsWith(QUICK_PREFIX)) return { ok: false };
      if (typeof toItemId !== 'string' || !ITEM.test(toItemId) || !Number.isInteger(toWindowId)) return { ok: false };
      const id = fromItemId.slice(QUICK_PREFIX.length);
      await relearn();
      const q = quick.get(id);
      if (!q || !deps.moveTab) return { ok: false };
      const moved = await deps.moveTab(q.tabId, { windowId: toWindowId as number, index: -1 }).catch(() => null);
      if (moved?.id == null) return { ok: false };
      quick.delete(id);
      keep();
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
      await relearn();
      const q = quick.get(quickId);
      if (!q) return { closed: false };
      quick.delete(quickId);
      keep();
      await deps.removeWindow(q.windowId).catch(() => {});
      return { closed: true };
    },
    /** A window closed (windows.onRemoved): a quick one's said to the app and forgotten. True: a quick window's. */
    async windowRemoved(windowId: number) {
      await relearn();
      const id = byWindow(windowId);
      if (!id) return false;
      quick.delete(id);
      keep();
      deps.push(windowId, { type: 'quickClosed', quickId: id });
      return true;
    },
    /** A tab made in a quick window (a link its page opened in a new tab): its page from now, the one before closed.
     * True: a quick window's. */
    async tabCreated(tab: Tab) {
      if (tab?.id == null || tab.windowId == null) return false;
      await relearn();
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
    async tabUpdated(tabId: number, change: { url?: string, title?: string, status?: string }, tab: Tab) {
      const completed = change?.status === 'complete';
      if (!(completed || change?.url || change?.title !== undefined)) return false;
      await relearn();
      const id = byTab(tabId);
      if (!id) return false;
      say(id, tab, completed);
      return true;
    },
    /** The quick window a tab's page is in (its keys: `quickKey`), null: none; the ones kept before this start found
     * again first. */
    quickOfTab: async (tabId: number) => { await relearn(); await making; return byTab(tabId); },
    /** A page that says it's quick window `quickId`'s (told so before this start: its ⌘↩): taken as its page when
     * this copy has none for that id (its id, not another tab's). The id, or null. */
    async claim(quickId: unknown, tab: Tab | undefined) {
      if (typeof quickId !== 'string' || !QUICK_ID.test(quickId) || tab?.id == null || tab.windowId == null) return null;
      await relearn();
      const had = quick.get(quickId);
      if (had) return had.tabId === tab.id ? quickId : null;
      if (byTab(tab.id) || deps.isHosted?.(tab.windowId)) return null;
      quick.set(quickId, { windowId: tab.windowId, tabId: tab.id, title: 'Open in Margin', url: String(tab.url ?? ''), asked: '' });
      deps.log?.(`quick: ${quickId} taken as its page said: window ${tab.windowId}, tab ${tab.id}`);
      keep();
      return quickId;
    },
    /** A quick window's id by its window, null: not one. */
    quickOfWindow: async (windowId: number) => { await relearn(); return byWindow(windowId); },
    /** For the tests. */
    all: () => new Map(quick),
  };
}
