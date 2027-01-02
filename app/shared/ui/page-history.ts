// Whether each tab's page can go back and forward, as its browser's copy said it (extension/shared/tab-history.ts,
// host-app.ts `pageHistory`). In this window's memory only; a change needs no layout and no full render.
export type PageEnds = { back: boolean, forward: boolean };

export function createPageHistory() {
  const tabs = new Map<number, PageEnds & { url: string }>();
  const listeners = new Set<(id: number) => void>();
  return {
    /** A page that has said nothing: it can (never a button that wouldn't work when it should). While a tab loads: as it
     *  was, and a new tab nowhere to go yet. A page past the one that said it was gone to: back there is. */
    get(id: number | null | undefined, url: string, loading = false): PageEnds {
      const known = id == null ? undefined : tabs.get(id);
      if (loading) return { back: known?.back ?? false, forward: known?.forward ?? false };
      if (known?.url === url) return { back: known.back, forward: known.forward };
      return { back: true, forward: known?.forward ?? true };
    },
    /** A page of that tab's has said where it can go. */
    has: (id: number) => tabs.has(id),
    receive({ tabId, url, back, forward }: { tabId?: unknown, url?: unknown, back?: unknown, forward?: unknown }) {
      if (!Number.isSafeInteger(tabId) || typeof url !== 'string' || url.length > 8192 || !/^https?:\/\//i.test(url)
        || typeof back !== 'boolean' || typeof forward !== 'boolean') return;
      const id = tabId as number, old = tabs.get(id);
      tabs.delete(id);
      tabs.set(id, { url, back, forward });
      if (tabs.size > 256) tabs.delete(tabs.keys().next().value!);
      if (old?.url !== url || old.back !== back || old.forward !== forward) for (const listener of listeners) listener(id);
    },
    onChange(listener: (id: number) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
