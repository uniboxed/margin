// A film strip of a switch between two spaces of different themes, frame by frame, for the eye:
//   node tests/theme/film-spaces.ts --from arcadia --to luna [--way swipe|click|key] [--dark] [--step 16] [--out folder]
//     [--from-page themes] [--to-page settings] (one of Margin's own pages there) [--hidden | --peek] (the sidebar, or that out over the page)
// Margin's real page with Margin.app's part played (spaces-fixture.ts) and a window of an app's under it, its clock held:
// every timer, frame and CSS animation runs by the step, so each picture is what's on screen at that moment. Writes one
// PNG a frame, and them all on one sheet.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit, type Page } from 'playwright';
import { made, mountSpaces, type Space, type SpacesOptions } from './spaces-fixture.ts';
import { PAGE_CSS, PAGES } from '../../app/shared/ui/theme-store/sample.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';

/** The page's clock held from here: `w.tick(ms)` runs what's due by then, one frame, and every CSS animation at that time. */
export const holdClock = (page: Page) => page.evaluate(() => {
  const w = window as any, real = w.performance.now.bind(w.performance), st = w.setTimeout.bind(w), ct = w.clearTimeout.bind(w), day = Date.now() - real();
  let now = real(), id = 1e6, frames: [number, (t: number) => void][] = [];
  const due = new Map<number, { at: number, fn: () => void }>();
  w.performance.now = () => now;
  Date.now = () => day + now;
  w.setTimeout = (fn: (...a: any[]) => void, ms = 0, ...a: any[]) => { due.set(++id, { at: now + Math.max(0, ms || 0), fn: () => fn(...a) }); return id; };
  w.clearTimeout = (n: number) => { if (!due.delete(n)) ct(n); };
  w.requestAnimationFrame = (fn: (t: number) => void) => { frames.push([++id, fn]); return id; };
  w.cancelAnimationFrame = (n: number) => { frames = frames.filter(([i]) => i !== n); };
  const started = new WeakMap<Animation, number>();
  const animations = () => {
    // Stage opens the shadows. The app fixture records the closed ones in roots.
    const shadow = (el: Element): ShadowRoot | undefined => el.shadowRoot ?? w.roots?.get(el);
    const roots: (Document | ShadowRoot)[] = [document, ...[...document.querySelectorAll('margin-next-space')].flatMap((el) => shadow(el.firstElementChild!) ?? []), ...[...document.querySelectorAll('margin-background')].flatMap((el) => shadow(el) ?? [])];
    return roots.flatMap((r) => (r as Document).getAnimations()).filter((a) => a.timeline === document.timeline); // (none that follows a scroll)
  };
  const hold = () => { for (const a of animations()) { if (!started.has(a)) { started.set(a, now); a.pause(); } const at = now - started.get(a)!; if (at < Number(a.effect?.getComputedTiming().endTime ?? Infinity)) a.currentTime = at; else if (a.playState !== 'finished') a.finish(); } }; // (over: over, not held at its end on a layer of its own)
  const turn = () => new Promise<void>((r) => st(r, 0));
  w.tick = async (ms: number) => {
    const to = now + ms;
    hold(); // (one begun by a press since the last)
    for (;;) {
      const next = [...due].filter(([, d]) => d.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = Math.max(now, next[1].at);
      due.delete(next[0]);
      next[1].fn();
      hold();
      await turn();
    }
    now = to;
    const run = frames;
    frames = [];
    for (const [, fn] of run) fn(now);
    hold(); // (begun by one of those: a busy Mac's next turn can be longer than the whole slide)
    await turn();
    hold();
  };
  hold();
});

/** A window of the app's under the page, at the area it was last told, a frame behind; the other space's after `asked`. */
async function windowUnder(page: Page, dark: boolean, latency: number) {
  await page.evaluate(([css, article, chart, dark, latency]) => {
    const w = window as any;
    document.head.append(Object.assign(document.createElement('style'), { textContent: `${css} .film-window{position:fixed;z-index:-2147483648;overflow:hidden;background:${dark ? '#17191d' : '#fff'}}` }));
    const el = document.createElement('div');
    el.className = 'film-window';
    const fill = (html: string) => { el.innerHTML = `<div class="sample-page${dark ? ' dark' : ''}">${html}</div>`; };
    fill(article as string);
    document.documentElement.insertBefore(el, document.body);
    const lay = (g: any) => { const { insets: i, container: c } = g; Object.assign(el.style, { left: `${i.left}px`, top: `${i.top}px`, width: `${c.width - i.left - i.right}px`, height: `${c.height - i.top - i.bottom}px` }); };
    lay(w.app.area());
    // (Gone while one of Margin's own pages is there; there again as the app places it.)
    const there = () => { el.style.display = w.app.page || w.app.none || w.app.coming ? 'none' : ''; };
    const place = w.app.place, show = w.app.show;
    w.app.place = function (g: any) { this.coming = false; there(); return place.call(this, g); };
    w.app.show = function (id: string) { const own = !!this.page || this.none; show.call(this, id); this.coming = own && !this.page && !this.none; there(); };
    there();
    w.app.laid = (g: any) => requestAnimationFrame(() => { lay(g); if (!w.app.coming) w.app.place(g); });
    w.app.latency = latency;
    let n = 0;
    w.app.shown = () => fill((++n % 2 ? chart : article) as string);
  }, [PAGE_CSS, PAGES.article, PAGES.chart, dark, latency] as const);
}

export type FilmOptions = { from: string, to: string, way?: 'swipe' | 'click' | 'key', dark?: boolean, step?: number, engine?: 'webkit' | 'chromium', scale?: number, size?: [number, number], spaces?: Space[], more?: SpacesOptions, peek?: boolean, less?: boolean, latency?: number, frames?: number, meanwhile?: (page: Page, frame: number, ms: number) => Promise<void> };
/** The frames of a switch: when each was (ms from the lift, or the press), and its picture. */
export async function film({ from, to, way = 'swipe', dark = false, step = 16, engine = 'webkit', scale = 1, size = [1280, 800], spaces, more = {}, peek = false, less = false, latency = 40, frames = 80, meanwhile }: FilmOptions): Promise<{ ms: number, png: Buffer }[]> {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: scale, colorScheme: dark ? 'dark' : 'light', reducedMotion: less ? 'reduce' : 'no-preference' });
    const errors = await mountSpaces(page, { spaces: spaces ?? [{ id: 'home', theme: from, color: '#6c5ce7', name: 'Home' }, { id: 'work', theme: to, color: '#0a9d6c', name: 'Studio' }], crowded: true, ...more, ...(peek ? { settings: { ...more.settings, sidebarPinnedOpen: false } } : {}) });
    if (from !== to) await made(page); // (nothing drawn ahead in the page's own theme)
    await windowUnder(page, dark, latency);
    await holdClock(page);
    for (let i = 0; i < 20; i++) await page.evaluate(() => (window as any).tick(16));
    if (peek) {
      await page.mouse.move(size[0] / 2, size[1] / 2);
      await page.evaluate(() => (window as any).tick(150));
      await page.mouse.move(1, size[1] / 2);
      await page.evaluate(async () => { for (let i = 0; i < 6; i++) await (window as any).tick(100); });
      if (!await page.locator('[data-sidebar="peek"]').count()) throw new Error('sidebar did not open');
    }
    const out: { ms: number, png: Buffer }[] = [];
    const shoot = async (ms: number) => { out.push({ ms, png: await page.screenshot({ caret: 'hide' }) }); };
    await shoot(-1);
    if (way === 'swipe') {
      await page.evaluate(() => { const w = window as any; w.phase('mayBegin'); w.phase('began'); });
      for (let i = 0; i < 6; i++) { await page.evaluate(async (i) => { const w = window as any; w.wheel(14 + i * 6); await w.tick(16); }, i); if (i % 2) await shoot(-100 + i * 16); }
      await page.evaluate(() => (window as any).lift());
    } else if (way === 'key') await page.evaluate(() => (window as any).marginApp.devDispatch('space.switch', 'work'));
    else {
      const box = await page.locator('.margin-sidebar .chip[data-space-id="work"]:visible').first().boundingBox();
      if (!box) throw new Error('no chip in sight (use --peek to click with the sidebar out)');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    let over = 0;
    for (let i = 1; i < frames && over < 4; i++) {
      await page.evaluate((ms) => (window as any).tick(ms), step);
      await meanwhile?.(page, i, i * step);
      await shoot(i * step);
      const rest = await page.evaluate((theme) => { const s = (window as any).marginApp.stats(); return s.themeDrawn === theme && !s.swapsPending && ![...document.querySelectorAll('margin-next-space')].some((el) => getComputedStyle(el).visibility === 'visible' && !el.hasAttribute('m-ready')); }, to);
      if (rest && (from !== to || i * step > 600)) over++;
    }
    if (errors.length) throw Error(errors.join('\n'));
    return out;
  } finally { await browser.close(); }
}

/** Every frame on one sheet, each with its time, `across` in a row; `clip`: only that part of each. */
export async function sheetOf(frames: { ms: number, png: Buffer }[], { across = 5, width = 380, clip }: { across?: number, width?: number, clip?: { x: number, y: number, width: number, height: number } } = {}): Promise<Buffer> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: across * (width + 6) + 6, height: 400 } });
    await page.setContent(`<body style="margin:0;background:#444;font:12px ui-monospace,monospace;color:#fff"><div style="display:flex;flex-wrap:wrap;gap:6px;padding:6px">${frames.map((f) => `<figure style="margin:0;width:${width}px"><canvas data-src="data:image/png;base64,${f.png.toString('base64')}" style="display:block;width:100%"></canvas><figcaption>${f.ms} ms</figcaption></figure>`).join('')}</div>`);
    await page.evaluate(async (clip) => {
      for (const c of document.querySelectorAll('canvas')) {
        const img = new Image();
        img.src = c.dataset.src!;
        await img.decode();
        const { x, y, width, height } = clip ?? { x: 0, y: 0, width: img.width, height: img.height };
        c.width = width; c.height = height;
        c.getContext('2d')!.drawImage(img, x, y, width, height, 0, 0, width, height);
      }
    }, clip ?? null);
    return await page.screenshot({ fullPage: true });
  } finally { await browser.close(); }
}

if (import.meta.filename === process.argv[1]) {
  const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1] ?? ''; };
  const from = arg('from') ?? 'arcadia', to = arg('to') ?? 'luna', way = (['click', 'key'] as const).find((w) => w === arg('way')) ?? 'swipe', dark = process.argv.includes('--dark');
  const out = join(arg('out') ?? 'dist/film', `${from}-${to}-${way}${dark ? '-dark' : ''}${arg('name') ? `-${arg('name')}` : ''}`);
  const own = (theme: string, color: string, id: string): Space => ({ id, theme, color, name: id === 'home' ? 'Home' : 'Studio', page: (arg(id === 'home' ? 'from-page' : 'to-page') ?? undefined) as Space['page'], ...(process.argv.includes('--backgrounds') ? { background: backgroundOf({ colors: [color], appearance: dark ? 'dark' : 'light' }) } : {}) });
  mkdirSync(out, { recursive: true });
  const frames = await film({ from, to, way, dark, peek: process.argv.includes('--peek') || (way === 'click' && process.argv.includes('--hidden')), step: Number(arg('step') ?? 16), engine: arg('engine') === 'chromium' ? 'chromium' : 'webkit', scale: Number(arg('scale') ?? 1), less: process.argv.includes('--less'),
    spaces: [own(from, '#6c5ce7', 'home'), own(to, '#0a9d6c', 'work')], more: { settings: { pageToolbar: process.argv.includes('--toolbar'), ...(process.argv.includes('--hidden') ? { sidebarPinnedOpen: false } : {}), ...(arg('transition') ? { spaceTransition: arg('transition') } : {}) }, ...(process.argv.includes('--split') ? { split: 'work', crowded: false } : {}) } });
  for (const [i, f] of frames.entries()) writeFileSync(join(out, `${String(i).padStart(3, '0')}-${f.ms}ms.png`), f.png);
  writeFileSync(join(out, 'sheet.png'), await sheetOf(frames));
  console.log(`${frames.length} frames in ${out}`);
}
