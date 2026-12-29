// The person's downloads as they come (Margin.app's Downloads.swift: `download`, one at a time): a card for each at the
// foot of the sidebar, in the theme's `.downloads-slot`: its name, how far it is, and once it's done a press opens it.
// The card is Margin's own: a theme gets the place, the colours it hands down and, for a mark on its Library button,
// that something is coming and how much of it (`downloading`), never a file's name. With the sidebar out of sight, a
// toast says one has started and one is done, with a button that opens it; its card waits for the sidebar. The
// Library's Downloads (activity.ts) shows the same ones over its files.
import { panelRoot } from '../panel-root.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import type { Rt } from '../runtime.ts';

export type Download = { id: string, title: string, done: boolean, part: number | null, size: number };
const SHOWN = 3; // cards at once: the last ones
const DONE_MS = 8000; // a finished one's card stays this long from when it's first in sight, and as long as it's pointed at
const SAID_MS = 6000; // its toast, long enough to press its button (an Undo's)

/** A size as the Finder writes it. */
export function fileSize(bytes: number): string {
  if (!(bytes >= 1000)) return Math.max(0, Math.round(bytes || 0)) + ' bytes';
  const [unit, over, digits] = bytes < 999_500 ? ['KB', 1e3, 0] : bytes < 999_950_000 ? ['MB', 1e6, 1] : ['GB', 1e9, 2];
  return (bytes / (over as number)).toLocaleString(undefined, { maximumFractionDigits: digits as number }) + ' ' + unit;
}
/** How far one is, in words: its share where that's known, else what has come. */
export const downloadWords = (d: Download) => (d.done ? 'Downloaded' + (d.size ? ' · ' + fileSize(d.size) : '')
  : d.part != null ? Math.floor(d.part * 100) + '%' + (d.part > 0.01 && d.size ? ' of ' + fileSize(d.size / d.part) : '') : d.size ? fileSize(d.size) + ' so far' : 'Starting…');

/** The line along a download that's coming, in any panel's style. */
export const PROGRESS_STYLE = `
.bar{display:block;flex:none;height:3px;border-radius:2px;overflow:hidden;background:color-mix(in srgb,currentColor 14%,transparent)}
.bar i{display:block;width:100%;height:100%;border-radius:inherit;background:var(--accent,Highlight);transform-origin:0 0;transition:transform 450ms linear}
.bar.unsure i{width:35%;animation:coming 1.3s ease-in-out infinite alternate;animation-play-state:var(--m-card-moves,running)}
@keyframes coming{from{transform:translateX(-20%)}to{transform:translateX(205%)}}
@media(prefers-reduced-motion:reduce){.bar i{transition:none}.bar.unsure i{animation:none;transform:translateX(90%)}}
`;
export function progressBar(doc: Document, d: Download, into?: Element | null) {
  const bar = into ?? doc.createElement('span');
  if (!into) { bar.className = 'bar'; bar.setAttribute('aria-hidden', 'true'); bar.append(doc.createElement('i')); }
  bar.classList.toggle('unsure', d.part == null);
  (bar.firstElementChild as HTMLElement).style.transform = d.part == null ? '' : `scaleX(${Math.max(0.02, d.part).toFixed(3)})`;
  return bar;
}

const style = `
:host{display:block;color:var(--fg);font:inherit}
*{box-sizing:border-box;min-width:0}
ul{list-style:none;margin:0;padding:0 0 6px;display:grid;gap:4px}
li{position:relative;display:grid;border-radius:var(--download-r,10px);background:var(--field,color-mix(in srgb,currentColor 8%,transparent))}
li:hover{background:var(--field-hover,color-mix(in srgb,currentColor 12%,transparent))}
button{appearance:none;margin:0;border:0;background:none;color:inherit;font:inherit;cursor:default;border-radius:var(--download-r,10px)}
.open{display:grid;grid-template-columns:18px minmax(0,1fr);align-items:center;column-gap:9px;text-align:left;padding:7px 10px 8px;width:100%}
.open .bar{grid-column:1/3;margin-top:6px}
svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;opacity:.8}
b,small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
b{font-weight:500;font-size:13px;line-height:16px}
small{font-size:11px;line-height:14px;color:var(--muted,currentColor)}
.tools{position:absolute;top:0;right:4px;height:44px;display:none;align-items:center;gap:1px}
li:is(:hover,:focus-within) .tools{display:flex}
li:is(:hover,:focus-within) .open.done{padding-right:58px}li:is(:hover,:focus-within) .open{padding-right:34px}
.tools button{width:24px;height:24px;display:grid;place-items:center;border-radius:min(6px,var(--download-r,6px))}
.tools button:hover{background:var(--hover,color-mix(in srgb,currentColor 10%,transparent))}
.tools svg{width:14px;height:14px;stroke-width:2}
:focus-visible{outline:2px solid var(--accent,Highlight);outline-offset:-2px}
output{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(prefers-reduced-motion:no-preference){li{animation:in 180ms cubic-bezier(.2,.8,.3,1)}@keyframes in{from{opacity:0;transform:translateY(8px)}}}
`;
const GLYPHS = {
  coming: 'M12 3v12m-5-5 5 5 5-5M4 20h16', done: 'M4.5 12.5 9.5 17.5 19.5 6.5', close: 'M6 6l12 12M18 6 6 18',
  finder: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.2 15.2 20 20',
};

export function installDownloads(rt: Rt) {
  const { doc } = rt;
  let list: Download[] = [];
  const hidden = new Set<string>(); // coming, its card closed: said again once it's done
  const leaving = new Map<string, ReturnType<typeof setTimeout>>();
  const unseen = new Set<string>(); // done with the sidebar out of sight: their time starts once it's there
  let toast: { id: string | null, of: string } | null = null;
  let host: HTMLElement | null = null, items: HTMLUListElement | null = null, said: HTMLOutputElement | null = null;
  const watchers = new Set<() => void>();

  const icon = (d: string) => {
    const ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  };
  const slot = () => rt.view.rootElement()?.querySelector<HTMLElement>('.margin-sidebar .downloads-slot') ?? null;
  // Whether its card, or the Library's Downloads, is in sight: else a toast says it.
  const seen = () => (rt.vm?.library.open ? rt.vm.library.section === 'downloads' : !!slot() && rt.vm?.window.sidebar !== 'hidden');

  function receive(raw: unknown) {
    const d = raw as { id?: unknown, title?: unknown, state?: unknown, part?: unknown, size?: unknown } | null;
    if (!d || typeof d.id !== 'string' || typeof d.title !== 'string') return;
    const had = list.find((x) => x.id === d.id);
    if (d.state === 'gone') { drop(d.id); return; }
    const next: Download = { id: d.id, title: d.title.slice(0, 200), done: d.state === 'done', size: Number(d.size) || 0,
      part: typeof d.part === 'number' && Number.isFinite(d.part) ? Math.max(0, Math.min(1, d.part)) : null };
    list = had ? list.map((x) => (x.id === d.id ? next : x)) : [...list, next];
    if (next.done && !had?.done) {
      hidden.delete(next.id);
      if (seen()) wait(next.id);
      else {
        unseen.add(next.id);
        for (const id of [...unseen].slice(0, -SHOWN)) drop(id);
        toast = { of: next.id, id: rt.showToast('Download finished', { ms: SAID_MS, instead: toast?.id, action: { label: 'Open', run: () => void open(next, false) } }) };
      }
    } else if (!had && !seen()) rt.showToast('Downloading…');
    if (said && (!had || (next.done && !had.done))) said.textContent = next.done ? next.title + ' downloaded' : 'Downloading ' + (next.title || 'a file');
    changed();
  }
  function wait(id: string) {
    clearTimeout(leaving.get(id));
    leaving.set(id, setTimeout(() => {
      // (Pointed at, or with the keys: it stays.)
      const card = items?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (card?.matches(':hover, :focus-within')) wait(id); else drop(id);
    }, DONE_MS));
  }
  function drop(id: string) {
    clearTimeout(leaving.get(id));
    leaving.delete(id);
    hidden.delete(id);
    unseen.delete(id);
    if (toast?.of === id) { rt.hideToast(toast.id); toast = null; }
    if (!list.some((d) => d.id === id)) return;
    list = list.filter((d) => d.id !== id);
    changed();
  }
  function changed() {
    const coming = list.filter((d) => !d.done);
    // (All of what's coming as one: by what each has to come where that's known, else unsure.)
    const known = coming.every((d) => d.part != null && d.part > 0 && d.size > 0);
    const all = coming.reduce((n, d) => n + d.size / (d.part || 1), 0);
    const part = coming.length && known ? Math.round(coming.reduce((n, d) => n + d.size, 0) / all * 50) / 50 : null;
    const was = rt.ui.downloads;
    if (!!was !== !!coming.length || (was && was.part !== part)) rt.setUi({ downloads: coming.length ? { part } : null });
    draw();
    for (const f of watchers) f();
  }

  async function open(d: Download, reveal: boolean) {
    if (!d.done) {
      // (Coming still: where it's shown whole, the Library's Downloads; a theme whose Library has none, the panel.)
      if (rt.ui.library?.open || !arcadiaBuilt(rt.themeInfo.id)) rt.dispatch('library.section', 'downloads', 'behavior');
      else {
        rt.behaviors.ends.section('downloads');
        rt.dispatch('library.open', undefined, 'behavior');
      }
      return;
    }
    const res = await rt.host.send('downloads', reveal ? { reveal: d.id } : { open: d.id }).catch(() => null);
    if (!res?.ok) rt.showToast('That file isn’t there any more');
    drop(d.id);
  }

  function draw() {
    const place = slot();
    const open = list.filter((d) => !hidden.has(d.id));
    if (!place || !open.length) { host?.remove(); if (!place) host = items = said = null; return; }
    if (!host) {
      host = doc.createElement('div');
      host.setAttribute('data-downloads', '');
      const shadow = panelRoot(host, rt, 'downloads', PROGRESS_STYLE + style);
      items = doc.createElement('ul');
      items.setAttribute('aria-label', 'Downloads');
      said = doc.createElement('output');
      said.setAttribute('aria-live', 'polite');
      shadow.append(items, said);
    }
    if (host.parentNode !== place) place.append(host);
    const shown = open.slice(-SHOWN), cards = new Map([...items!.children].map((c) => [(c as HTMLElement).dataset.id!, c as HTMLElement]));
    for (const [id, c] of cards) if (!shown.some((d) => d.id === id)) c.remove();
    for (const d of shown) {
      const kind = d.done ? 'done' : 'coming';
      let card = cards.get(d.id);
      if (card?.dataset.kind !== kind) {
        const fresh = make(d, kind);
        if (card) card.replaceWith(fresh); else items!.append(fresh);
        card = fresh;
      }
      card.querySelector('b')!.textContent = d.title || 'Downloading…';
      card.querySelector('small')!.textContent = downloadWords(d);
      if (!d.done) progressBar(doc, d, card.querySelector('.bar'));
    }
  }
  function make(d: Download, kind: 'done' | 'coming') {
    const card = doc.createElement('li'), main = doc.createElement('button'), words = doc.createElement('span'), tools = doc.createElement('span');
    const now = () => list.find((x) => x.id === d.id) ?? d;
    card.dataset.id = d.id;
    card.dataset.kind = kind;
    main.className = 'open ' + kind;
    main.onclick = (e) => void open(now(), e.metaKey);
    rt.view.help(main, d.done ? 'Open' : 'Show in the Library');
    words.append(doc.createElement('b'), doc.createElement('small'));
    main.append(icon(GLYPHS[kind]), words);
    if (!d.done) main.append(progressBar(doc, d));
    tools.className = 'tools';
    const tool = (label: string, glyph: string, run: () => void) => {
      const b = doc.createElement('button');
      b.setAttribute('aria-label', label);
      rt.view.help(b, label);
      b.append(icon(glyph));
      b.onclick = run;
      tools.append(b);
    };
    if (d.done) tool('Show in Finder', GLYPHS.finder, () => void open(now(), true));
    tool('Hide', GLYPHS.close, () => { if (now().done) drop(d.id); else { hidden.add(d.id); draw(); } });
    card.append(main, tools);
    return card;
  }

  return {
    receive,
    /** The ones coming, and the ones just done (the Library's Downloads). */
    items: (): readonly Download[] => list,
    /** `f` called as they change; what stops it. */
    follow(f: () => void) { watchers.add(f); return () => { watchers.delete(f); }; },
    afterRender() {
      if (unseen.size && seen()) { for (const id of unseen) wait(id); unseen.clear(); }
      if (list.some((d) => !hidden.has(d.id)) ? host?.parentNode !== slot() : host?.isConnected) draw();
    },
    destroy() { for (const t of leaving.values()) clearTimeout(t); leaving.clear(); host?.remove(); list = []; watchers.clear(); },
  };
}
