import { rgb, rgba } from './page-color.ts';

// The page's top right corner as it's drawn, as Arc's (docs/ARC-SIDEBAR.md "The page toolbar"): everything there from the
// top down to the first solid colour, see-through colours laid over it. A few points down: a thin line along the top is
// not the page's colour. Null: a picture, a gradient or something see-through as a whole is there, or no colour at all.
function cornerColor(doc: Document, win: Window, watchBand?: (element: Element) => void): string | null {
  const x = Math.min(win.innerWidth, doc.documentElement?.clientWidth || win.innerWidth) - 2;
  const over: number[][] = [];
  const at = doc.elementsFromPoint(x, 6).slice(0, 24);
  // (The body's colour fills the page past the body's own box.)
  if (doc.body && !at.includes(doc.body)) at.push(doc.body);
  for (const el of at) {
    if (/^(IMG|VIDEO|CANVAS|IFRAME|SVG|OBJECT|EMBED)$/i.test(el.tagName)) return null;
    const style = win.getComputedStyle(el);
    const solid = rgb(style.backgroundColor);
    if (solid !== null || style.backgroundImage !== 'none' || el.tagName === 'HEADER') watchBand?.(el);
    if (style.backgroundImage !== 'none' || style.opacity !== '1') return null;
    if (solid === null) continue;
    if (solid === undefined) {
      const part = rgba(style.backgroundColor);
      if (!part) return null;
      over.push(part);
      continue;
    }
    let base = [1, 3, 5].map((i) => parseInt(solid.slice(i, i + 2), 16));
    for (const [r, g, b, a] of over.reverse()) base = [r, g, b].map((v, i) => v * a + base[i] * (1 - a));
    return '#' + base.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  }
  return null;
}

// The corner's colour, then a site's explicit color, then the solid band adjoining the toolbar. (Arc never looks at the
// explicit one: a site's own is often its brand's, or left light in its dark look.) Never infer white from a
// transparent page or use the loader's canvas default.
export function toolbarTint(doc: Document, win: Window, watchBand?: (element: Element) => void): string | null {
  if (doc.body && win.innerWidth && win.innerHeight) {
    const corner = cornerColor(doc, win, watchBand);
    if (corner) return corner;
  }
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

/** Nothing painted at all in the corner: the browser's own canvas shows there. */
function bareCorner(doc: Document, win: Window) {
  return [...doc.elementsFromPoint(win.innerWidth - 8, 6), ...(doc.body ? [doc.body] : [])].every((el) => {
    const style = win.getComputedStyle(el);
    return !/^(IMG|VIDEO|CANVAS|IFRAME|SVG|OBJECT|EMBED)$/i.test(el.tagName) && rgb(style.backgroundColor) === null && style.backgroundImage === 'none';
  });
}
/** A page that says itself how it goes with a dark Mac: Safari never paints it dark (each way measured, 27.3). */
function ownScheme(doc: Document, win: Window) {
  const said = [doc.head?.querySelector<HTMLMetaElement>('meta[name="color-scheme" i]')?.content,
    ...[doc.documentElement, doc.body].map((el) => el && win.getComputedStyle(el).colorScheme)];
  return said.some((s) => /\b(dark|only)\b/i.test(s ?? ''));
}
const isLight = (color: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 100; };

/** Listen only while the hosted document is visible. No scroll tracking or polling. */
export function watchToolbarTint(active: () => boolean, report: (url: string, color: string | null, spot?: [number, number], pictured?: boolean) => Promise<unknown>) {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  const attributeFilter = ['class', 'style', 'dark', 'data-theme', 'data-color-mode', 'data-bs-theme', 'data-color-scheme'];
  // Some sites recolour just the top bar. Watch only the sampled elements,
  // dropping them as soon as a new band is sampled or the tab is hidden.
  const band = new MutationObserver(schedule);
  const targets = new Set<Element>();
  let last = '', retry = '', pending: number | null = null, observing = false;
  let head: Element | null = null, body: Element | null = null;
  // At document_start the parser may have supplied only the head. Read its
  // theme immediately, then pick up the body without waiting for page scripts.
  function watchDocument() {
    changes.disconnect();
    head = document.head;
    body = document.body;
    if (!document.documentElement) changes.observe(document, { childList: true });
    else changes.observe(document.documentElement, { childList: true, attributeFilter });
    if (head) changes.observe(head, { childList: true, subtree: true, attributeFilter: ['name', 'content', 'media'] });
    if (body) changes.observe(body, { childList: true, attributeFilter });
  }
  function read() {
    pending = null;
    if (!observing || !active() || document.hidden) return;
    if (head !== document.head || body !== document.body || !body) watchDocument();
    const url = location.href;
    band.disconnect();
    targets.clear();
    const color = toolbarTint(document, window, el => {
      if (targets.has(el)) return;
      targets.add(el);
      if (el !== body && el !== document.documentElement) band.observe(el, { attributeFilter });
      // A single-page app can replace the whole header in place.
      if (el.parentElement && el.parentElement !== body && el.parentElement !== document.documentElement)
        band.observe(el.parentElement, { childList: true, attributeFilter });
    });
    // A client-rendered page can mount inside an initially empty shell
    // long after load. Observe just that first container until it fills.
    const shell = body?.firstElementChild;
    if (shell && !shell.firstChild) band.observe(shell, { childList: true, attributeFilter });
    // (No colour yet is no word of one while the page still comes: the bar stays as an empty page's till then.)
    if (!color && (!body || document.readyState === 'loading')) return;
    // (A light colour while the Mac is dark: Safari may be painting the page dark, and no style says so. The background
    // looks at the spot itself: background/drawn-colors.ts.)
    // (A picture or a gradient there, whatever the Mac's look: no style says its colour at all.)
    const bare = !color && bareCorner(document, window), pictured = !color && !bare;
    const spot = pictured || (scheme.matches && (color ? isLight(color) : bare) && !ownScheme(document, window)) ? [(window.innerWidth - 8) / window.innerWidth, 6 / window.innerHeight] as [number, number] : undefined;
    const key = url + '\n' + color + '\n' + !!spot + pictured;
    if (key === last) return;
    last = key;
    void report(url, color, spot, pictured).then(ok => {
      if (ok || last !== key) return;
      last = '';
      // A first sample can beat the hosted tab binding or a URL change.
      // Retry the current value once, never an old page's colour.
      if (retry !== key) { retry = key; schedule(); }
    });
  }
  function schedule() {
    if (pending === null && observing) pending = window.requestAnimationFrame(read);
  }
  function settled(e: TransitionEvent) {
    if (e.propertyName === 'background-color' && targets.has(e.target as Element)) schedule();
  }
  function stylesheet(e: Event) {
    if ((e.target as Element)?.tagName === 'LINK') schedule();
  }
  const changes = new MutationObserver(schedule);
  function stop() {
    changes.disconnect();
    band.disconnect();
    scheme.removeEventListener('change', schedule);
    navigation?.removeEventListener('currententrychange', schedule);
    document.removeEventListener('transitionend', settled, true);
    document.removeEventListener('load', stylesheet, true);
    if (pending !== null) window.cancelAnimationFrame(pending);
    pending = null;
    targets.clear();
    head = body = null;
    last = retry = '';
    observing = false;
  }
  function update() {
    if (!active() || document.hidden) return stop();
    if (!observing) {
      observing = true;
      watchDocument();
      scheme.addEventListener('change', schedule);
      navigation?.addEventListener('currententrychange', schedule);
      document.addEventListener('transitionend', settled, true);
      document.addEventListener('load', stylesheet, true);
    }
    if (pending !== null) window.cancelAnimationFrame(pending);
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
