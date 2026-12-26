// Safari's own warning over a page ("This Connection Is Not Secure"): to everybody else the tab only goes on loading, so
// Margin.app is asked what is in the page's place (`pageWarns`: HostAX.swift `safariWarns`). Only for the pages shown, only
// while one loads, and while its warning is there; one that has said nothing (`silent`), once as it's shown too: a tab is
// said to load for so long only (background/page-loads.ts).
const EVERY_MS = 300;

/** What Safari paints its own warnings on: its style sheets', by the Mac's light or dark. */
export const warningColor = (dark: boolean) => (dark ? '#1e1e1e' : '#f6f6f6');

export function createOwnWarnings({ ask, changed, every = EVERY_MS }: { ask: (tabId: number) => Promise<unknown>, changed: (tabId: number) => void, every?: number }) {
  const shown = new Map<number, { url: string, loading: boolean, warns: boolean, once: boolean, timer: ReturnType<typeof setTimeout> | null, asks: boolean }>();
  type Page = typeof shown extends Map<number, infer P> ? P : never;
  const set = (id: number, t: Page, warns: boolean) => {
    if (t.warns === warns) return;
    t.warns = warns;
    changed(id);
  };
  function next(id: number, t: Page, ms = every) {
    if (t.timer != null || t.asks || !(t.loading || t.warns || t.once)) return;
    t.timer = setTimeout(async () => {
      t.timer = null;
      t.asks = true;
      t.once = false;
      const url = t.url, warns = await ask(id).then((v) => v === true, () => false);
      t.asks = false;
      if (shown.get(id) !== t) return;
      if (t.url === url) set(id, t, warns);
      next(id, t);
    }, ms);
  }
  const drop = (id: number, t: Page) => { if (t.timer != null) clearTimeout(t.timer); shown.delete(id); };
  return {
    has: (id: number) => shown.get(id)?.warns === true,
    /** The pages shown now, and whether each loads. */
    show(pages: Iterable<{ id: number, url: string, loading: boolean, silent?: boolean }>) {
      const now = new Set<number>();
      for (const { id, url, loading, silent } of pages) {
        now.add(id);
        let t = shown.get(id);
        if (!t) shown.set(id, (t = { url, loading, warns: false, once: silent === true, timer: null, asks: false }));
        // (Another page came: no warning any more. The caller draws its bar for that itself.)
        if (t.url !== url) { t.url = url; t.warns = false; }
        t.loading = loading;
        next(id, t);
      }
      for (const [id, t] of shown) if (!now.has(id)) drop(id, t);
    },
    /** That page has just said something: looked at again now. */
    said(id: number) {
      const t = shown.get(id);
      if (!t?.warns || t.asks) return;
      if (t.timer != null) clearTimeout(t.timer);
      t.timer = null;
      next(id, t, 0);
    },
    stop() { for (const [id, t] of shown) drop(id, t); },
  };
}
