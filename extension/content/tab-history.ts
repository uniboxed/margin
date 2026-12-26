// This page's place in its tab's history, told for the toolbar's Back and Forward (shared/tab-history.ts, kept by
// background/tab-history.ts): as the page starts, at its own same-page navigations, back from the back/forward cache,
// and once more when it's loaded or shown, unless what it said has already reached the app. Without the Navigation API
// nothing is said (the buttons stay lit). No polling, nothing written to the page.
import type { HistorySeen } from '../shared/tab-history.ts';

export function watchTabHistory(send: (seen: HistorySeen & { url: string }) => Promise<unknown>, win: any = globalThis) {
  const { navigation, history, document: doc } = win;
  if (typeof navigation?.entries !== 'function') return () => {};
  let said = '', reached = false;
  // (How the page was reached, until the background has answered: a word said as it starts again is lost, and said anew.)
  let unheard: HistorySeen['how'] = null;
  function say(way: HistorySeen['how']) {
    const entry = navigation.currentEntry, url = win.location.href;
    if (!entry || !(entry.index >= 0) || !/^https?:/i.test(url)) return; // (a page with no entry of its own yet)
    const seen = { key: entry.key, length: history.length, index: entry.index, entries: navigation.entries().length };
    const now = JSON.stringify([seen.key, seen.length, seen.index, seen.entries, url]);
    if (way === null && reached && now === said) return;
    const how = way ?? (now === said ? unheard : null);
    said = now;
    reached = false;
    unheard = how;
    void Promise.resolve(send({ ...seen, how, url })).then((ok) => {
      if (said !== now) return;
      reached = ok === true;
      if (ok !== undefined) unheard = null;
    });
  }
  const again = () => { if (doc.visibilityState !== 'hidden') say(null); };
  // (`activation` says how this page itself was reached, at any time; null where it isn't there.)
  say(navigation.activation?.navigationType ?? null);
  navigation.addEventListener('currententrychange', (e: { navigationType?: HistorySeen['how'] }) => { if (e.navigationType) say(e.navigationType); });
  win.addEventListener('pageshow', (e: PageTransitionEvent) => { if (e.persisted) { reached = false; say('traverse'); } });
  win.addEventListener('load', again, { once: true });
  // (A frame gone somewhere is an entry of the tab's, and this page isn't told: its load is.)
  doc.addEventListener('load', (e: Event) => { if ((e.target as Element)?.tagName === 'IFRAME' && history.length !== JSON.parse(said || '[]')[1]) say(null); }, true);
  doc.addEventListener('visibilitychange', () => { reached = false; again(); });
  return () => { reached = false; again(); };
}
