// What a switch between two spaces of one theme looks like, measured frame by frame with the page's clock held, for any theme:
//   node tests/theme/film-switch.ts [--themes a,b] [--side docked,peek] [--dark] [--width 264] [--tour name,name] [--player] [--backgrounds] [--out folder] [--strips]
// A tour of switches (`TOUR`: by swipe, click and key, forward and back, turned back half way, past the ends), from a long list scrolled half
// way to a short one and an empty one. For each it says what a person would see go wrong, by the pixels:
//   start    what changes as the slide begins, nothing having moved yet (an edge cut, a shadow gone, a row's height)
//   landing  what changes in the frame the space has landed (a part that didn't slide, a height that snaps, a scroll that jumps)
//   after    what still changes once it has landed (a mark that comes in late, a color that turns)
//   jump     a part that goes further in one frame than its share, turns round, or stands still while the others go
// Each with where, and what's there. A sheet of a theme's frames (at rest, half way, the last, landed) lies in the folder for the eye.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { webkit, type Browser, type Page } from 'playwright';
import { mountSpaces, type Space } from './spaces-fixture.ts';
import { holdClock, sheetOf } from './film-spaces.ts';
import { decodePng, type Pixels } from './page-card.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { icon } from '../ui/fixtures.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';

/** One switch of the tour: `at` the space it begins in, `way` how, `to` where it should end. */
type Leg = { name: string, at: string, to: string, way: 'swipe' | 'flick' | 'click' | 'key' | 'back' | 'past', dir?: 1 | -1, scrolled?: boolean };
export const TOUR: Leg[] = [
  { name: 'long-short', at: 'long', to: 'short', way: 'swipe', dir: 1, scrolled: true },
  { name: 'short-empty', at: 'short', to: 'empty', way: 'click' },
  { name: 'empty-short', at: 'empty', to: 'short', way: 'flick', dir: -1 },
  { name: 'short-long', at: 'short', to: 'long', way: 'key' },
  { name: 'turned-back', at: 'long', to: 'long', way: 'back', dir: 1, scrolled: true },
  { name: 'long-empty', at: 'long', to: 'empty', way: 'click' },
  { name: 'past-the-last', at: 'empty', to: 'empty', way: 'past', dir: 1 },
  { name: 'empty-long', at: 'empty', to: 'long', way: 'click' },
];
export type Fault = { theme: string, side: string, leg: string, what: 'start' | 'landing' | 'after' | 'jump' | 'error', where: string, note: string };
type Box = { x: number, y: number, w: number, h: number, n: number };

/** Where two pictures differ: boxes of `CELL`-point cells that touch, each with its pixels past `far`; `keep` says which points count. */
const CELL = 8;
export function apart(a: Pixels, b: Pixels, width: number, height: number, far = 26, keep: (x: number, y: number) => boolean = () => true): Box[] {
  const cols = Math.ceil(width / CELL), rows = Math.ceil(height / CELL), hit = new Int32Array(cols * rows);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = a(x, y), q = b(x, y);
    if (Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])) > far && keep(x, y)) hit[Math.floor(y / CELL) * cols + Math.floor(x / CELL)]++;
  }
  const seen = new Uint8Array(cols * rows), out: Box[] = [];
  for (let i = 0; i < hit.length; i++) {
    if (seen[i] || hit[i] < 2) continue;
    const todo = [i]; seen[i] = 1;
    let x0 = cols, y0 = rows, x1 = 0, y1 = 0, n = 0;
    while (todo.length) {
      const c = todo.pop()!, cx = c % cols, cy = Math.floor(c / cols);
      n += hit[c]; x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = cx + dx, ny = cy + dy, k = ny * cols + nx;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen[k] || hit[k] < 2) continue;
        seen[k] = 1; todo.push(k);
      }
    }
    if (n >= 10) out.push({ x: x0 * CELL, y: y0 * CELL, w: (x1 - x0 + 1) * CELL, h: (y1 - y0 + 1) * CELL, n });
  }
  return out.sort((p, q) => q.n - p.n);
}

const SPACES = (theme: string): Space[] => [
  { id: 'long', theme, color: '#6c5ce7', name: 'Home', emoji: '🏡' },
  { id: 'short', theme, color: '#0a9d6c', name: 'Studio trip', emoji: '🎸', tabs: 4, pins: false },
  { id: 'empty', theme, color: '#d8a531', name: 'Lisbon', emoji: '🍋', tabs: 0, pins: false },
];
const WINDOW = { width: 1280, height: 800 };
const tick = (page: Page, ms: number) => page.evaluate((ms) => (window as any).tick(ms), ms);
const shoot = (page: Page) => page.screenshot({ caret: 'hide' });

/** What of the page is where: each moving part and the copies beside it, and what must stay. */
const parts = (page: Page) => page.evaluate(() => {
  const side = document.querySelector('.margin-sidebar')!;
  const x = (e: Element) => Math.round(e.getBoundingClientRect().left * 100) / 100;
  const name = (e: Element) => [...e.classList].filter((c) => !c.startsWith('m-')).join('.') || e.localName;
  const panes = [...side.querySelectorAll('[data-swipe-pane], .space-pane, .swipes')];
  const page = document.querySelector('m-page')!.getBoundingClientRect();
  return {
    panes: panes.filter((p) => !p.classList.contains('m-swipe-ghost')).map((p) => [name(p), x(p)] as [string, number]),
    ghosts: panes.filter((p) => p.classList.contains('m-swipe-ghost')).map((p) => [name(p), x(p)] as [string, number]),
    page: [page.left, page.top, page.width, page.height].join(' '),
    swiping: !!document.querySelector('.m-swiping, .m-settling'),
    space: document.querySelector('.chip.active, [data-space-id].active')?.getAttribute('data-space-id') ?? null,
    scroll: Math.round(side.querySelector('[m-scroll="tabs"], .tabs-section')?.scrollTop ?? 0),
  };
});
type Parts = Awaited<ReturnType<typeof parts>>;
/** The path of what's drawn in the middle of a box, short. */
const inside = (page: Page, b: Box) => page.evaluate((b) => {
  const seen = new Set<string>();
  for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.1], [0.5, 0.9]]) {
    let e = document.elementsFromPoint(b.x + b.w * fx, b.y + b.h * fy).find((e) => e.closest('.margin-sidebar, m-page, [data-ground]') || e === document.body) ?? null;
    const path: string[] = [];
    for (; e && path.length < 3 && !e.matches('body'); e = e.parentElement) { const c = [...e.classList].filter((c) => !c.startsWith('m-')).slice(0, 2).join('.'); if (c) path.unshift(c); }
    if (path.length) seen.add(path.join(' > '));
  }
  return [...seen].slice(0, 3).join(' | ');
}, b);

type Options = { side: 'docked' | 'peek', dark: boolean, width?: number, player?: boolean, backgrounds?: boolean, tour?: string[], out?: string | null, strips?: boolean };
/** A theme's tour: its faults, and the pictures for its sheet. */
export async function tour(browser: Browser, theme: string, { side, dark, width, player = false, backgrounds = false, tour: names, out = null, strips = false }: Options) {
  const faults: Fault[] = [], sheet: { ms: number, png: Buffer }[] = [];
  const context = await browser.newContext({ viewport: WINDOW, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'no-preference' });
  const page = await context.newPage();
  const legs = TOUR.filter((l) => !names || names.includes(l.name));
  try {
    const errors = await mountSpaces(page, { spaces: SPACES(theme).map((s) => backgrounds ? { ...s, background: backgroundOf({ colors: [s.color!], appearance: dark ? 'dark' : 'light' }) } : s), at: legs[0].at, crowded: true, dark, settings: { pageToolbar: false, sidebarPinnedOpen: side === 'docked', ...(width ? { sidebarWidth: width, themes: { [theme]: { sidebarWidth: width } } } : {}) } });
    // (The page's place as the app's window has it: one color, no page's own changes in it.)
    await page.evaluate(() => document.fonts.ready.then(() => 0));
    await holdClock(page);
    for (let i = 0; i < 12; i++) await tick(page, 50);
    if (player) await page.evaluate((art) => (window as any).send('media', { sources: [{ id: 'tab:103', source: 'tab', tabId: 103, title: 'Background Song', subtitle: 'The Band', artwork: art, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: Date.now(), pausedAt: null }] }), icon([200, 90, 60]));
    if (side === 'peek') {
      await page.mouse.move(400, 500);
      await tick(page, 50);
      await page.mouse.move(1, 500);
      for (let i = 0; i < 20; i++) await tick(page, 50);
      const shown = await page.evaluate(() => (window as any).marginApp.stats().sidebar ?? document.querySelector('[data-sidebar]')?.getAttribute('data-sidebar'));
      if (shown !== 'peek') faults.push({ theme, side, leg: '', what: 'error', where: '', note: `the sidebar isn't out (${shown})` });
      await page.mouse.move(90, 500);
      for (let i = 0; i < 6; i++) await tick(page, 50);
    }
    for (const leg of legs) {
      const add = (what: Fault['what'], where: string, note: string) => faults.push({ theme, side, leg: leg.name, what, where, note });
      const rest = async (n = 16) => { for (let i = 0; i < n; i++) await tick(page, 100); };
      await rest();
      if ((await parts(page)).space !== leg.at) { await page.evaluate((id) => (window as any).marginApp.devDispatch('space.switch', id), leg.at); await rest(24); }
      if (leg.scrolled) { await page.evaluate(() => { const l = document.querySelector('.margin-sidebar [m-scroll="tabs"], .margin-sidebar .tabs-section') as HTMLElement; l.scrollTop = 600; }); await rest(); }
      // (The pointer where it presses, before anything is looked at: what it leaves and comes over isn't the slide's.)
      const chip = leg.way !== 'click' ? null : await page.evaluate((id) => { const c = [...document.querySelectorAll<HTMLElement>('.margin-sidebar .chip[data-space-id]')].find((e) => e.dataset.spaceId === id && e.getBoundingClientRect().width > 0); const r = c?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, leg.to);
      if (chip) { await page.mouse.move(chip[0], chip[1]); await rest(); }
      const before = await shoot(page);
      const seen: { at: Parts, ms: number }[] = [{ at: await parts(page), ms: 0 }];
      const pictures: Buffer[] = [before];
      // (Half way: the first frame with this much of the way behind it, or, with the fingers, of the space beside it in sight.)
      let middle: Buffer | null = null;
      const step = async (ms: number, picture = strips) => {
        await tick(page, ms);
        const at = await parts(page);
        seen.push({ at, ms });
        const png = picture || (!middle && at.ghosts.length && Math.abs(at.panes[0][1] - seen[0].at.panes[0][1]) > 100) || !at.swiping ? await shoot(page) : null;
        if (png) { pictures.push(png); if (at.swiping && at.ghosts.length && Math.abs(at.panes[0][1] - seen[0].at.panes[0][1]) > 100) middle ??= png; }
      };
      const w = (code: string, arg?: unknown) => page.evaluate(([code, arg]) => (window as any)[code as string](arg), [code, arg] as const);
      let zero: Buffer | null = null, settle = 0;
      if (leg.way === 'click' || leg.way === 'key') {
        if (leg.way === 'key') await page.evaluate((id) => (window as any).marginApp.devDispatch('space.switch', id), leg.to);
        else {
          if (chip) await page.mouse.click(chip[0], chip[1]); else { add('error', '', 'no chip to click'); await page.evaluate((id) => (window as any).marginApp.devDispatch('space.switch', id), leg.to); }
        }
        await tick(page, 0);
        zero = await shoot(page);
        if (!(await parts(page)).swiping) add('jump', '', `nothing slides (${leg.way})`);
      } else {
        await w('phase', 'mayBegin'); await w('phase', 'began');
        await w('wheel', 0.8 * leg.dir!);
        await tick(page, 0);
        // (Not moved at all: only what the slide itself changes. Under half a point, words are drawn otherwise.)
        await page.evaluate(() => (document.querySelector('.m-swiping') as HTMLElement | null)?.style.setProperty('--m-swipe-offset', '0px'));
        zero = await shoot(page);
        const moves = leg.way === 'flick' ? [30, 60, 80] : leg.way === 'past' ? [20, 30, 30, 20, 0] : [14, 20, 26, 30, 34, 38, 40, 30, 20, 10];
        for (const dx of moves) { await w('wheel', dx * leg.dir!); await step(16); }
        if (leg.way === 'back') for (const dx of [-20, -40, -50, -50, -40]) { await w('wheel', dx * leg.dir!); await step(16); }
        await w('lift');
        settle = seen.length;
      }
      let last: Buffer | null = null;
      for (let i = 0; i < 80; i++) {
        // (At its very end, before it lands: every animation of the slide's there.)
        const ends = await page.evaluate(() => { const all = document.getAnimations().filter((a) => /settle/.test((a as CSSAnimation).animationName ?? '')); const left = Math.min(...all.map((a) => Number(a.effect!.getComputedTiming().endTime) - Number(a.currentTime))); if (!all.length || left > 8) return false; for (const a of all) a.currentTime = Number(a.effect!.getComputedTiming().endTime); return true; });
        if (ends) last = await shoot(page);
        await step(8);
        if (!seen[seen.length - 1].at.swiping && seen.length > settle + 2) break;
      }
      const landed = pictures.at(-1)!;
      last ??= pictures.at(-2)!;
      const now = seen.at(-1)!.at;
      if (now.swiping) add('error', '', 'it never lands');
      if (now.space && now.space !== leg.to) add('error', '', `in ${now.space}, not ${leg.to}`);
      await rest(12);
      const after = await shoot(page);
      const see = decodePng;
      const [pb, pz, pl, pd, pa] = [see(before), see(zero), see(last), see(landed), see(after)];
      const say = async (what: Fault['what'], a: Pixels, b: Pixels) => {
        for (const box of apart(a, b, WINDOW.width, WINDOW.height).slice(0, 5)) {
          const there = await inside(page, box);
          // (A click's and a key's: the space's icon is marked from the press on.)
          if (what === 'start' && (leg.way === 'click' || leg.way === 'key') && there.split(' | ').every((n) => /chip|spaces|space-dot/.test(n))) continue;
          add(what, `${box.x},${box.y} ${box.w}×${box.h}`, `${box.n} px: ${there}`);
        }
      };
      await say('start', pb, pz);
      await say('landing', pl, pd);
      await say('after', pd, pa);
      moved(seen, add);
      if (out) {
        if (strips) pictures.splice(1, 0, zero);
        for (const png of [before, middle ?? last, last, after]) sheet.push({ ms: sheet.length, png });
        if (strips) { mkdirSync(join(out, `${theme}-${side}-${leg.name}`), { recursive: true }); pictures.forEach((p, i) => writeFileSync(join(out, `${theme}-${side}-${leg.name}`, `${String(i).padStart(3, '0')}.png`), p)); }
      }
    }
    for (const e of errors) faults.push({ theme, side, leg: '', what: 'error', where: '', note: e });
  } catch (e) { faults.push({ theme, side, leg: '', what: 'error', where: '', note: (e as Error).message.split('\n')[0] }); } finally { await context.close(); }
  return { faults, sheet };
}
/** The parts' ways from frame to frame: together, one way, no frame more than its share of a spring's. */
function moved(seen: { at: Parts, ms: number }[], add: (what: Fault['what'], where: string, note: string) => void) {
  const first = seen[0].at, sliding = seen.filter((s) => s.at.swiping);
  for (const [i, [name, x0]] of first.panes.entries()) {
    const way = sliding.map((s) => (s.at.panes[i]?.[1] ?? NaN) - x0);
    if (way.some((x) => !Number.isFinite(x))) { add('jump', name, 'gone while it slides'); continue; }
    if (i && sliding.some((s, k) => k && Math.abs((s.at.panes[i][1] - x0) - (s.at.panes[0][1] - first.panes[0][1])) > 1.5)) add('jump', name, `not with ${first.panes[0][0]}: ${way.map((x) => Math.round(x)).slice(0, 12).join(' ')}`);
    for (let k = 1; k < way.length; k++) if (Math.abs(way[k] - way[k - 1]) > 130) { add('jump', name, `${Math.round(way[k - 1])} to ${Math.round(way[k])} in ${sliding[k].ms} ms`); break; }
  }
  const pages = new Set(sliding.map((s) => s.at.page));
  if (pages.size > 1 || (sliding.length && !pages.has(first.page))) add('jump', 'page', [first.page, ...pages].join(' / '));
}

if (import.meta.filename === process.argv[1]) {
  const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1] ?? ''; }, has = (name: string) => process.argv.includes(`--${name}`);
  const themes = arg('themes')?.split(',') ?? [...PACKAGE_THEMES], sides = (arg('side') ?? 'docked,peek').split(',') as Options['side'][];
  const out = arg('out') ?? 'dist/film/switch';
  mkdirSync(out, { recursive: true });
  const browser = await webkit.launch({ headless: true });
  const jobs = themes.flatMap((theme) => sides.map((side) => ({ theme, side }))), all: Fault[] = [];
  await Promise.all(Array.from({ length: Number(arg('jobs') ?? 4) }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { faults, sheet } = await tour(browser, job.theme, { side: job.side, dark: has('dark'), width: Number(arg('width')) || undefined, player: has('player'), backgrounds: has('backgrounds'), tour: arg('tour')?.split(','), out, strips: has('strips') });
      all.push(...faults);
      if (sheet.length) writeFileSync(join(out, `${job.theme}-${job.side}${has('dark') ? '-dark' : ''}.png`), await sheetOf(sheet, { across: 4, width: 420, clip: { x: 0, y: 0, width: 420, height: 800 } }));
      console.log(`== ${job.theme} ${job.side}: ${faults.length}\n${faults.map((f) => `  ${f.leg} ${f.what} ${f.where} ${f.note}`).join('\n')}`);
    }
  }));
  await browser.close();
  writeFileSync(join(out, `faults${has('dark') ? '-dark' : ''}.json`), JSON.stringify(all, null, 1));
}
