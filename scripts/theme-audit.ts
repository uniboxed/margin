// Goes over a theme's every surface (scripts/theme-surfaces.ts) and lists what's wrong in it that can be measured: words
// too weak for their ground, words cut off with nothing to say so or lying over each other, things past the window's
// edge, buttons covered, too small to hit or with no name for a screen reader. No server, no app, no screen.
//   node scripts/theme-audit.ts luna                     all of it, light and dark
//   node scripts/theme-audit.ts luna --only settings     some: a surface, a group, or what its name begins with
//   node scripts/theme-audit.ts luna --mode dark --color '#e84393'   one mode; the space in another color
//   node scripts/theme-audit.ts luna --json file         the findings as data
//   node scripts/theme-audit.ts "blank:Harbor,blank:Matinee"   a theme made from words, as one of the ready looks (ui/ready-looks.ts)
// A finding is a place to look, not a verdict: a thing switched off may be weak, a card may lie over a row on purpose.
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { webkit, type Browser, type Page } from 'playwright';
import { isPackaged, PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { READY_LOOKS } from '../app/shared/ui/ready-looks.ts';
import { readyIn } from './theme-recipes.ts';
import { chosen } from './theme-sheet.ts';
import { Stage, type Mode, type Surface } from './theme-surfaces.ts';

type Box = { x: number, y: number, width: number, height: number };
type Words = { words: string, path: string, color: string, alpha: number, size: number, bold: boolean, off: boolean, layer: number, boxes: Box[] };
type Seen = { words: Words[], found: { what: string, path: string, words: string, note: string }[] };
export type Finding = { theme: string, mode: Mode, surface: string, what: string, path: string, words: string, note: string };

/** In the page: its words with what they're drawn in, and what its boxes alone say. */
function look(): Seen {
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

/** On the helper page: how strong each run of words is on what's behind it, and whether it's drawn there at all. */
async function weigh([shot, bare, words, at]: [string, string, Words[], Box]) {
  const read = async (data: string) => { const b = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height); };
  const [a, b] = await Promise.all([read(shot), read(bare)]);
  const k = a.width / at.width, ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  const rgba = (c: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return ctx.getImageData(0, 0, 1, 1).data; };
  const light = (r: number, g: number, b: number) => { const f = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  return words.map((w) => {
    const c = rgba(w.color), alpha = (c[3] / 255) * w.alpha, ratios: number[] = [];
    let drawn = 0, looked = 0;
    for (const box of w.boxes) {
      const [x0, y0, x1, y1] = [Math.max(0, Math.round((box.x - at.x) * k)), Math.max(0, Math.round((box.y - at.y) * k)), Math.min(a.width, Math.round((box.x + box.width - at.x) * k)), Math.min(a.height, Math.round((box.y + box.height - at.y) * k))];
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 1) {
        const i = (y * a.width + x) * 4;
        looked++;
        if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) < 18) continue;
        drawn++;
        const [r, g, bl] = [b.data[i], b.data[i + 1], b.data[i + 2]], over = (v: number, u: number) => v * alpha + u * (1 - alpha);
        const [p, q] = [light(over(c[0], r), over(c[1], g), over(c[2], bl)), light(r, g, bl)].sort((m, n) => n - m);
        ratios.push((p + 0.05) / (q + 0.05));
      }
    }
    ratios.sort((m, n) => m - n);
    return { drawn: looked ? drawn / looked : 0, ratio: ratios.length ? ratios[Math.floor(ratios.length / 10)] : null };
  });
}

const HIDE = '*,*::before,*::after,*::placeholder{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;transition:none!important}';
export async function audit(page: Page, helper: Page, clip: Box | null): Promise<Seen['found']> {
  const view = page.viewportSize()!, at = clip ?? { x: 0, y: 0, width: view.width, height: view.height };
  const shoot = async () => (await page.screenshot({ animations: 'disabled', clip: at })).toString('base64');
  const seen = await page.evaluate(look);
  const shot = await shoot();
  await page.evaluate((css) => { for (const r of [document.head, ...((window as any).__roots ?? [])] as (Element | ShadowRoot)[]) { const s = document.createElement('style'); s.dataset.audit = ''; s.textContent = css; r.append(s); } }, HIDE);
  const bare = await shoot();
  await page.evaluate(() => { for (const r of [document, ...((window as any).__roots ?? [])] as ParentNode[]) r.querySelectorAll('[data-audit]').forEach((e) => e.remove()); });
  const inside = seen.words.filter((w) => w.boxes.some((b) => b.x < at.x + at.width && b.x + b.width > at.x && b.y < at.y + at.height && b.y + b.height > at.y));
  const weights = await helper.evaluate(weigh, [shot, bare, inside, at] as [string, string, Words[], Box]);
  const out = [...seen.found], drawn = inside.filter((_, i) => weights[i].drawn > 0.02);
  inside.forEach((w, i) => {
    const { ratio, drawn: d } = weights[i], needs = w.size >= 24 || (w.bold && w.size >= 18.6) ? 3 : 4.5;
    // (Drawn over by something else, or not there: not judged. Switched off: may be weaker, not gone.)
    if (d > 0.02 && ratio != null && ratio < (w.off ? 1.8 : needs - 0.02)) out.push({ what: 'weak words', path: w.path, words: w.words, note: `${ratio.toFixed(2)}${w.off ? ', switched off' : ''}` });
  });
  for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
    const [a, b] = [drawn[i], drawn[j]];
    if (a.layer !== b.layer) continue;
    for (const p of a.boxes) for (const q of b.boxes) {
      const w = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x), h = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
      if (w > 4 && h > 4 && w * h > 0.3 * Math.min(p.width * p.height, q.width * q.height)) { out.push({ what: 'words over words', path: a.path, words: a.words, note: `and “${b.words.slice(0, 40)}” (${b.path})` }); break; }
    }
  }
  return out;
}

/** A built-in theme's window, or a made theme's: `blank:` and a ready look's name. */
function opened(browser: Browser, theme: string, mode: Mode) {
  const [id, name] = theme.split(':'), look = name && READY_LOOKS.find((x) => x.name === name);
  if (name && !look) throw new Error(`no ready look ${name}`);
  return Stage.open(browser, id, mode, look ? readyIn(look, mode) : undefined, name ?? null);
}

/** The findings of themes' surfaces, a few pages at a time. */
export async function auditAll(browser: Browser, themes: readonly string[], surfaces: readonly Surface[], modes: readonly Mode[], color: string | null, lanes = Math.max(2, Math.min(4, cpus().length - 4))) {
  const found: Finding[] = [], failed: string[] = [];
  const size = Math.max(6, Math.ceil(surfaces.length * modes.length * themes.length / lanes / 3));
  const jobs = themes.flatMap((theme) => modes.flatMap((mode) => Array.from({ length: Math.ceil(surfaces.length / size) }, (_, i) => ({ theme, mode, part: surfaces.slice(i * size, (i + 1) * size) }))));
  await Promise.all(Array.from({ length: Math.min(lanes, jobs.length) }, async () => {
    const helper = await browser.newPage();
    let stage: Stage | null = null, at = '';
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { theme, mode, part } = job;
      for (const surface of part) {
        const say = (list: Seen['found']) => found.push(...list.map((f) => ({ theme, mode, surface: surface.id, ...f })));
        try {
          if (!stage || at !== `${theme} ${mode}`) {
            await stage?.close();
            stage = null;
            at = `${theme} ${mode}`;
            const s: Stage = stage = await opened(browser, theme, mode);
            // (A surface with a page of its own is gone once drawn: judged as it is.)
            const { aside } = s;
            s.aside = (w, h, draw, clear) => aside.call(s, w, h, async (page: Page) => { await draw(page); await page.waitForTimeout(60); s.found.push(...await audit(page, helper, null)); }, clear);
            const { shoot } = s;
            s.shoot = async (crop) => { if (color) await s.page.evaluate((c) => { const { runtime } = (window as any).__rt, id = runtime.vm?.space?.id; if (id) (window as any).T?.rtChange?.('setBackground', id, { colors: [c], intensity: 1 }); }, color); return shoot.call(s, crop); };
          }
          const s: Stage = stage;
          s.found = [];
          s.kept = null;
          await s.picture(surface);
          say(s.found);
          if (s.kept) say(await audit(s.page, helper, s.kept));
        } catch (e) {
          failed.push(`${theme} ${surface.id} (${mode}): ${(e as Error).message.split('\n')[0]}`);
          await stage?.close().catch(() => {});
          stage = null;
        }
      }
    }
    await stage?.close();
    await helper.close();
  }));
  return { found, failed };
}

/** One line for the same thing on many surfaces. */
export function gathered(found: readonly Finding[]) {
  const by = new Map<string, Finding & { on: Set<string>, modes: Set<string>, notes: string[], said: Set<string> }>();
  for (const f of found) {
    const key = `${f.theme}|${f.what}|${f.path}`, g = by.get(key) ?? { ...f, on: new Set(), modes: new Set(), notes: [], said: new Set() };
    g.on.add(f.surface); g.modes.add(f.mode); g.said.add(f.words.slice(0, 40));
    if (f.note && !g.notes.includes(f.note)) g.notes.push(f.note);
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => a.what.localeCompare(b.what) || b.on.size - a.on.size);
}

async function main(argv: string[]) {
  const value = (name: string) => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1] ?? ''; };
  const list = (name: string) => value(name)?.split(',').map((v) => v.trim()).filter(Boolean) ?? null;
  const themes = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')).flatMap((a) => a.split(','));
  if (!themes.length || themes.some((t) => !isPackaged(t.split(':')[0]))) { console.error(`Which theme? node scripts/theme-audit.ts luna (${PACKAGE_THEMES.join(', ')})`); return 2; }
  const browser = await webkit.launch({ headless: true }), began = Date.now();
  try {
    const surfaces = chosen(list('only')), modes = (list('mode') ?? ['light', 'dark']) as Mode[];
    const { found, failed } = await auditAll(browser, themes, surfaces, modes, value('color'));
    if (value('json')) writeFileSync(value('json')!, JSON.stringify(found, null, 1));
    for (const theme of themes) {
      const all = gathered(found.filter((f) => f.theme === theme));
      console.log(`\n${theme}: ${all.length} things to look at`);
      let what = '';
      for (const g of all) {
        if (g.what !== what) console.log(`\n  ${what = g.what}`);
        const said = [...g.said].filter(Boolean), on = [...g.on];
        console.log(`    ${g.path}${said.length ? `  “${said.slice(0, 2).join('”, “')}”${said.length > 2 ? ` and ${said.length - 2} more` : ''}` : ''}  ${g.notes.slice(0, 3).join('; ')}  [${on.slice(0, 4).join(', ')}${on.length > 4 ? `, ${on.length - 4} more` : ''}${modes.length > 1 && g.modes.size === 1 ? `; ${[...g.modes][0]} only` : ''}]`);
      }
    }
    for (const f of failed) console.error(`not looked at: ${f}`);
    console.log(`\n${surfaces.length} surfaces of ${themes.length} themes, ${modes.join(' and ')}, in ${((Date.now() - began) / 1000).toFixed(0)} s`);
    return failed.length ? 1 : 0;
  } finally { await browser.close(); }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
