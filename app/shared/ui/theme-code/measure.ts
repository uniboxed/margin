// Shared by scripts/theme-audit.ts and the unseen drawing of an answer. look also runs by itself in the audit page.
export type Box = { x: number, y: number, width: number, height: number };
export type Words = { words: string, path: string, color: string, alpha: number, size: number, bold: boolean, off: boolean, layer: number, boxes: Box[] };
export type Seen = { words: Words[], found: { what: string, path: string, words: string, note: string }[] };
/** In the page: its words with what they're drawn in, and what its boxes alone say. */
export function look(doc?: Document, read?: (el: Element, words: Words) => void): Seen {
  const document = doc ?? globalThis.document, window = document.defaultView!;
  const { innerWidth, innerHeight } = window, getComputedStyle = window.getComputedStyle.bind(window);
  const roots = [document, ...((window as any).__roots ?? [])].filter((r: Document | ShadowRoot) => r.nodeType === 9 || (r as ShadowRoot).host.isConnected) as (Document | ShadowRoot)[];
  const up = (e: Element): Element | null => e.assignedSlot ?? e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null);
  const LAYERS = 'm-menu,m-palette,m-prompt,m-notice,m-toast,m-preview,m-launcher,m-library,m-settings-form,m-space-editor,m-create-space,m-site-panel,.mini-player,m-tool-hint,m-page-toolbar,.folder-card,.chip-tip,margin-library,margin-easel-list,margin-theme-store,[popover]';
  const layers: Element[] = [];
  const layerOf = (e: Element | null) => { for (let n = e; n; n = up(n)) if (n.matches(LAYERS)) { const i = layers.indexOf(n); return i < 0 ? layers.push(n) - 1 : i; } return -1; };
  const path = (e: Element) => { const out: string[] = []; for (let n: Element | null = e; n && out.length < 3 && n !== document.body; n = up(n)) { const c = [...n.classList].filter((x) => !/^m-/.test(x)).slice(0, 2).join('.'); out.unshift(n.localName + (c ? `.${c}` : '')); } return out.join(' > '); };
  const found: Seen['found'] = [], words: Words[] = [];
  const shown = (e: Element) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  // Hiding the text for the second picture also hides the menu's. Otherwise the menu's dark letters are
  // counted as light letters of the tab behind it. Keep every visible piece of the tab, and measure the menu itself.
  const menus = roots.flatMap((root) => [...root.querySelectorAll('.tab-menu')].filter(shown).map((e) => e.getBoundingClientRect()));
  const outside = (b: Box, menu: DOMRect): Box[] => {
    const l = Math.max(b.x, menu.left), t = Math.max(b.y, menu.top), r = Math.min(b.x + b.width, menu.right), d = Math.min(b.y + b.height, menu.bottom);
    if (l >= r || t >= d) return [b];
    return [
      { ...b, height: t - b.y }, { ...b, y: d, height: b.y + b.height - d },
      { x: b.x, y: t, width: l - b.x, height: d - t }, { x: r, y: t, width: b.x + b.width - r, height: d - t },
    ].filter((part) => part.width > 0 && part.height > 0);
  };
  // What cuts a box on its way up: the window's edge aside, each parent that shows only its own room.
  const cuts = (e: Element) => {
    const out: { r: DOMRect, x: string, y: string, says: boolean }[] = [];
    for (let n: Element | null = e; n && n !== document.documentElement; n = up(n)) {
      const st = getComputedStyle(n);
      if (st.overflowX !== 'visible' || st.overflowY !== 'visible') out.push({ r: n.getBoundingClientRect(), x: st.overflowX, y: st.overflowY, says: st.textOverflow === 'ellipsis' || (st.maskImage !== 'none' && st.maskImage !== '') || Number(st.webkitLineClamp) > 0 });
      if (st.position === 'fixed') break;
    }
    return out;
  };
  // Whether what's over a thing is a layer of its own (a panel, a card, a dialog), which lies over what it likes; a badge or a
  // neighbor's button isn't one.
  const lies = (top: Element, e: Element, holds: (a: Element, b: Element) => boolean) => {
    const r = e.getBoundingClientRect();
    for (let n: Element | null = top; n && !holds(n, e); n = up(n)) {
      const own = n.getBoundingClientRect(), st = getComputedStyle(n);
      if (n.matches('dialog,.scroll-jump') || ((st.position === 'absolute' || st.position === 'fixed') && own.width * own.height > 2.5 * r.width * r.height && own.height > 40)) return true;
    }
    return false;
  };
  for (const root of roots) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
      const e = t.parentElement, said = t.data.trim();
      if (!e || !/[\p{L}\p{N}]/u.test(said) || e.closest('style,script,.sample-page,.sample-lights,svg') || !shown(e)) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const boxes = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      if (!boxes.length) continue;
      const st = getComputedStyle(e);
      let alpha = 1, off = false;
      for (let n: Element | null = e; n; n = up(n)) { alpha *= Number(getComputedStyle(n).opacity); off ||= n.matches(':disabled,[aria-disabled=true],.disabled,.inert'); }
      const all = cuts(e);
      const kept = boxes.map((b) => { let [l, t, r, d] = [b.left, b.top, b.right, b.bottom]; for (const c of all) { if (c.x !== 'visible') [l, r] = [Math.max(l, c.r.left), Math.min(r, c.r.right)]; if (c.y !== 'visible') [t, d] = [Math.max(t, c.r.top), Math.min(d, c.r.bottom)]; } return { x: l, y: t, width: r - l, height: d - t }; });
      const there = kept.filter((k) => k.width > 2 && k.height > 3);
      if (!there.length) continue;
      const scrolls = (v: string) => v === 'auto' || v === 'scroll';
      boxes.forEach((b, i) => {
        if (kept[i].width <= 2 || kept[i].height <= 3) return;
        const side = all.find((c) => c.x !== 'visible' && (b.right > c.r.right + 1.5 || b.left < c.r.left - 1.5));
        if (side && !side.says && !scrolls(side.x) && !all.some((c) => c.says)) found.push({ what: 'cut off at the side', path: path(e), words: said, note: `${Math.round(Math.max(b.right - side.r.right, side.r.left - b.left))} px` });
        const low = all.find((c) => c.y !== 'visible' && (b.bottom > c.r.bottom + b.height * 0.22 || b.top < c.r.top - b.height * 0.22));
        if (low && !scrolls(low.y) && !low.says) found.push({ what: 'cut off above or below', path: path(e), words: said, note: `${Math.round(Math.max(b.bottom - low.r.bottom, low.r.top - b.top))} px` });
        if (!all.some((c) => scrolls(c.x) || scrolls(c.y)) && (kept[i].x < -1 || kept[i].y < -1 || kept[i].x + kept[i].width > innerWidth + 1 || kept[i].y + kept[i].height > innerHeight + 1)) found.push({ what: 'past the window\'s edge', path: path(e), words: said, note: '' });
      });
      let visible = there;
      if (menus.length && !e.closest('.tab-menu')) for (const menu of menus) visible = visible.flatMap((b) => outside(b, menu));
      words.push({ words: said, path: path(e), color: (st as any).webkitTextFillColor || st.color, alpha, size: parseFloat(st.fontSize), bold: Number(st.fontWeight) >= 700, off, layer: layerOf(e), boxes: visible });
      read?.(e, words[words.length - 1]);
    }
    for (const e of root.querySelectorAll<HTMLElement>('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=option],[role=switch],[role=radio],[role=menuitem]')) {
      // (A layer's ground closes it with a click: what lies on it covers it.)
      if (e.closest('.sample-page') || !shown(e) || e.matches(':disabled') || e.matches('.backdrop,[class*=backdrop]') || (e.offsetWidth >= innerWidth / 2 && e.offsetHeight >= innerHeight / 2)) continue;
      const r = e.getBoundingClientRect(), all = cuts(e);
      if (r.width < 1 || r.height < 1 || all.some((c) => (c.x !== 'visible' && (r.left >= c.r.right - 2 || r.right <= c.r.left + 2)) || (c.y !== 'visible' && (r.top >= c.r.bottom - 2 || r.bottom <= c.r.top + 2)))) continue;
      const name = (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') ? 'by another' : '') || (e as HTMLInputElement).labels?.[0]?.textContent || e.textContent || e.getAttribute('title') || (e as HTMLInputElement).placeholder || e.querySelector('img[alt]')?.getAttribute('alt') || '').trim();
      if (!name) found.push({ what: 'no name for a screen reader', path: path(e), words: '', note: e.outerHTML.slice(0, 90) });
      // (A label round it, or a layer over it, may be what's hit.)
      const hit = e.closest('label')?.getBoundingClientRect() ?? r, over = getComputedStyle(e, '::before'), more = over.content !== 'none' && over.position === 'absolute' ? 8 : 0;
      if (e.getAttribute('role') !== 'button' && Math.min(hit.width, hit.height) + more < 18) found.push({ what: 'small to hit', path: path(e), words: name, note: `${Math.round(hit.width)} by ${Math.round(hit.height)}` });
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (getComputedStyle(e).pointerEvents === 'none' || x < 0 || y < 0 || x > innerWidth || y > innerHeight || all.some((c) => x < c.r.left || x > c.r.right || y < c.r.top || y > c.r.bottom)) continue;
      let top = document.elementFromPoint(x, y);
      while (top?.shadowRoot) { const inner = top.shadowRoot.elementFromPoint(x, y); if (!inner || inner === top) break; top = inner; }
      const holds = (a: Element, b: Element) => { for (let n: Element | null = b; n; n = up(n)) if (n === a) return true; return false; };
      if (top && !holds(e, top) && !holds(top, e) && !top.closest('label')?.contains(e) && layerOf(top) === layerOf(e) && !lies(top, e, holds)) found.push({ what: 'covered', path: path(e), words: name, note: `by ${path(top)}` });
    }
  }
  return { words, found };
}

export const needs = (w: Pick<Words, 'off' | 'size' | 'bold'>) => w.off ? 1.8 : (w.size >= 24 || (w.bold && w.size >= 18.6) ? 3 : 4.5) - 0.02;

export function overlaps(drawn: Words[], out: Seen['found']) {
  for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
    const [a, b] = [drawn[i], drawn[j]];
    if (a.layer !== b.layer) continue;
    for (const p of a.boxes) for (const q of b.boxes) {
      const w = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x), h = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
      if (w > 4 && h > 4 && w * h > 0.3 * Math.min(p.width * p.height, q.width * q.height)) { out.push({ what: 'words over words', path: a.path, words: a.words, note: `and “${b.words.slice(0, 40)}” (${b.path})` }); break; }
    }
  }
}
