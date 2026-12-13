import { rgb } from './page-color.ts';

// A site's explicit color, then the solid band adjoining the toolbar. Never
// infer white from a transparent page or use the loader's canvas default.
export function toolbarTint(doc: Document, win: Window, watchBand?: (element: Element) => void): string | null {
  for (const meta of doc.head?.querySelectorAll<HTMLMetaElement>('meta[name="theme-color" i]') ?? []) {
    if (meta.media && !win.matchMedia(meta.media).matches) continue;
    const text = meta.content.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(text)) return text;
    if (/^#[0-9a-f]{3}$/.test(text)) return text.replace(/[0-9a-f]/g, c => c + c);
    // Parse CSS syntax off the page. HSL and percentage RGB serialize as RGB.
    const { style } = doc.createElement('span');
    style.color = text;
    const color = rgb(style.color);
    if (color) return color;
  }
  if (!doc.body || !win.innerWidth || !win.innerHeight) return null;
  const sample = (x: number) => {
    let el = doc.elementFromPoint(x, 2);
    for (let depth = 0; el && depth < 12; depth++, el = el.parentElement) {
      if (/^(IMG|VIDEO|CANVAS|IFRAME|SVG)$/i.test(el.tagName)) return null;
      const style = win.getComputedStyle(el);
      const color = rgb(style.backgroundColor);
      if (color !== null || style.backgroundImage !== 'none' || el.tagName === 'HEADER') watchBand?.(el);
      if (style.backgroundImage !== 'none' || style.opacity !== '1') return null;
      if (color !== null) return color ?? null;
    }
    return null;
  };
  const a = sample(win.innerWidth * 0.25), b = sample(win.innerWidth * 0.75);
  if (a === b) return a;
  const c = sample(win.innerWidth * 0.5);
  return c === a || c === b ? c : null;
}

/** Listen only while the hosted document is visible. No scroll tracking or polling. */
export function watchToolbarTint(active: () => boolean, report: (url: string, color: string | null) => Promise<unknown>) {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  const attributeFilter = ['class', 'dark', 'data-theme', 'data-color-mode', 'data-bs-theme', 'data-color-scheme'];
  // Some sites recolour just the top bar. Watch only the sampled elements,
  // dropping them as soon as a new band is sampled or the tab is hidden.
  const band = new MutationObserver(schedule);
  const bandOptions = { attributeFilter: [...attributeFilter, 'style'] };
  let last = '', pending = 0, observing = false;
  function read() {
    pending = 0;
    if (!observing || !active() || document.hidden) return;
    const url = location.href;
    band.disconnect();
    const color = toolbarTint(document, window, el => band.observe(el, bandOptions));
    const key = url + '\n' + color;
    if (key === last) return;
    last = key;
    void report(url, color).then(ok => { if (!ok && last === key) last = ''; });
  }
  function schedule() {
    if (!pending && observing) pending = window.setTimeout(read, 100);
  }
  const changes = new MutationObserver(schedule);
  function stop() {
    changes.disconnect();
    band.disconnect();
    scheme.removeEventListener('change', schedule);
    navigation?.removeEventListener('currententrychange', schedule);
    window.clearTimeout(pending);
    pending = 0;
    last = '';
    observing = false;
  }
  function update() {
    if (!active() || document.hidden || !document.body) return stop();
    if (!observing) {
      observing = true;
      for (const el of [document.documentElement, document.body]) changes.observe(el, { attributeFilter });
      if (document.head) changes.observe(document.head, { childList: true, subtree: true, attributeFilter: ['content', 'media'] });
      scheme.addEventListener('change', schedule);
      navigation?.addEventListener('currententrychange', schedule);
    }
    window.clearTimeout(pending);
    read();
  }
  document.addEventListener('visibilitychange', update);
  document.addEventListener('DOMContentLoaded', update, { once: true });
  window.addEventListener('load', update, { once: true });
  window.addEventListener('pageshow', update);
  window.addEventListener('pagehide', stop);
  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);
  return update;
}
