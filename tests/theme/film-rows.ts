// What the list does when something in it comes or goes, frame by frame with the page's clock held, for any theme: a tab opened, closed,
// pinned, moved, put in a folder, a folder opened and folded, Today cleared, the player there and gone.
//   node tests/theme/film-rows.ts [--themes a,b] [--side docked,peek] [--out folder]
// It says what snaps: anything seen in the sidebar (words, a picture, a box with a ground of its own, that box's foot) that ends elsewhere
// than it was and is there already in the first frame, while the rows are only setting out. With `--out`, a sheet: before, the first frames, at rest.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { webkit, type Browser, type Page } from 'playwright';
import { library, mountSpaces, type Space } from './spaces-fixture.ts';
import { holdClock, sheetOf } from './film-spaces.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { icon } from '../ui/fixtures.ts';

const SPACE = (theme: string): Space[] => [{ id: 'home', theme, color: '#6c5ce7', name: 'Home', emoji: '🏡', tabs: 6 }];
/** The library, one thing in it changed. */
type Change = { name: string, from?: (s: any) => void, to: (s: any) => void, media?: [boolean, boolean] };
const close = (s: any, id: number) => { delete s.openTabs.tabs[id]; delete s.openTabs.tabSpace[id]; };
const folder = (s: any, i: number, open: boolean) => { s.folders[i] = { ...s.folders[i], open }; };
export const CHANGES: Change[] = [
  { name: 'tab opened', from: (s) => close(s, 105), to: () => {} },
  { name: 'tab closed', to: (s) => close(s, 103) },
  { name: 'folder opened', to: (s) => folder(s, 1, true) },
  { name: 'folder folded', to: (s) => folder(s, 0, false) },
  { name: 'tab pinned', to: (s) => { const t = s.openTabs.tabs[104]; close(s, 104); s.pins.push({ id: 'p-new', spaceId: 'home', url: t.url, title: t.title, pos: 20 }); } },
  { name: 'pin moved', to: (s) => { s.pins.find((p: any) => p.id === 'p-home-8').pos = 10; } },
  { name: 'pin put in a folder', to: (s) => { s.pins = s.pins.map((p: any) => p.id === 'p-home-7' ? { ...p, folderId: 'f-home-0', pos: 9 } : p); } },
  { name: 'today cleared', to: (s) => { for (const id of [101, 102, 103, 104, 105]) close(s, id); } },
  { name: 'player there', to: () => {}, media: [false, true] },
  { name: 'player gone', to: () => {}, media: [true, false] },
];
export type Snap = { theme: string, side: string, change: string, what: string };

export async function changes(browser: Browser, theme: string, { side = 'docked', dark = false, names, out }: { side?: 'docked' | 'peek', dark?: boolean, names?: string[], out?: string | null } = {}) {
  const snaps: Snap[] = [], sheet: { ms: number, png: Buffer }[] = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'no-preference' });
  const page = await context.newPage();
  const tick = (ms: number) => page.evaluate((ms) => (window as any).tick(ms), ms);
  const rest = (n = 4) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await (window as any).tick(100); }, n);
  try {
    const options = { crowded: true, settings: { pageToolbar: false, sidebarPinnedOpen: side === 'docked' } };
    const errors = await mountSpaces(page, { spaces: SPACE(theme), dark, ...options });
    await page.waitForFunction((theme) => { const s = (window as any).marginApp.stats(); return s.themeDrawn === theme && !s.swapsPending; }, theme);
    await page.evaluate(() => document.fonts.ready.then(() => 0));
    // (The list glides to the tab in front as it's first drawn, by the browser's own scroll, which no clock here holds: over before it's
    // held, or its last pixels count as the first change's jump.)
    await page.evaluate(async () => {
      const at = () => [...document.querySelectorAll('.margin-sidebar *')].map((e) => e.scrollTop).filter(Boolean).join();
      for (let last = at(), still = 0, n = 0; still < 12 && n < 240; n++) { await new Promise(requestAnimationFrame); const now = at(); still = now === last ? still + 1 : 0; last = now; }
    });
    await holdClock(page);
    await rest();
    if (side === 'peek') { await page.mouse.move(400, 500); await tick(50); await page.mouse.move(1, 500); await rest(); await page.mouse.move(90, 890); await rest(6); }
    snaps.push(...await measureRows(page, theme, { side, names, sheet: out ? sheet : null }));
    for (const e of errors) snaps.push({ theme, side, change: 'error', what: e });
  } catch (e) { snaps.push({ theme, side, change: 'error', what: (e as Error).message.split('\n')[0] }); } finally { await context.close(); }
  return { snaps, sheet };
}

/** Draw each change from the same library, with the clock held throughout. */
async function measureRows(page: Page, theme: string, { side = 'docked', names, sheet }: { side?: 'docked' | 'peek', names?: string[], sheet?: { ms: number, png: Buffer }[] | null } = {}) {
  const snaps: Snap[] = [];
  const options = { crowded: true, settings: { pageToolbar: false, sidebarPinnedOpen: side === 'docked' } };
  const tick = (ms: number) => page.evaluate((ms) => (window as any).tick(ms), ms);
  const rest = () => page.evaluate(async () => { const w = window as any; await w.tick(400); await w.tick(100); });
  const baseline = library(SPACE(theme), 'home', options);
  const media = (on: boolean) => page.evaluate(([on, art]) => { (window as any).send('media', { sources: on ? [{ id: 'tab:102', source: 'tab', tabId: 102, title: 'Background Song', subtitle: 'The Band', artwork: art, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: Date.now(), pausedAt: null }] : [] }); return (window as any).tick(0); }, [on, icon([200, 90, 60])] as const);
  for (const change of CHANGES.filter((c) => !names || names.includes(c.name))) {
    const state = (edit?: (s: any) => void) => { const s: any = structuredClone(baseline); edit?.(s); return s; };
    // (Held in the same breath: a slide runs by the page's own clock until then, over before a busy Mac is asked again.)
    const say = (s: any) => page.evaluate((state) => { (window as any).send('state', { state }); return (window as any).tick(0); }, s);
    const from = state(change.from), to = state((s) => { change.from && change.name !== 'tab opened' && change.from(s); change.to(s); });
    await say(from);
    if (change.media) await media(change.media[0]);
    await rest();
    const shoot = async (ms: number) => { if (sheet) sheet.push({ ms, png: await page.screenshot({ caret: 'hide' }) }); };
    await shoot(0);
    // (Everything seen in the sidebar, by itself: where it is, told apart by the element.)
    await page.evaluate(() => {
      const w = window as any, side = document.querySelector('.margin-sidebar')!;
      const seen = (e: Element) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && c.visibility === 'visible' && Number(c.opacity) > 0.1 && (e.matches('img, svg') || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && !/, 0\)$/.test(c.backgroundColor)) || c.boxShadow !== 'none'); };
      // (Tied to the list's own scrolling: where it stands is how far that has gone, a shorter list less.)
      const tied = document.getAnimations().filter((a) => a.timeline && !(a.timeline instanceof DocumentTimeline)).map((a) => (a.effect as KeyframeEffect).target);
      const scrolls = (e: Element) => tied.some((t) => t?.contains(e));
      w.places = () => new Map([...side.querySelectorAll('*')].filter((e) => !e.closest('svg *, .m-row-ghost, .tab-scroller') && seen(e) && !scrolls(e)).map((e) => { const r = e.getBoundingClientRect(), row = e.parentElement!.closest('.tab, .pin, .folder')?.getBoundingClientRect(); return [e, [r.left, r.top, row ? Math.round(row.width) + ' ' + Math.round(row.height) : '', e.querySelector('.tab, .pin') ? r.bottom : 0]]; }));
      w.was = w.places();
    });
    if (change.media) await media(change.media[1]); else await say(to);
    if (change.media) {
      const hasMotion = await page.evaluate(() => document.querySelector('.mini-player')?.getAnimations().some((a) => a.id === 'player'));
      if (!hasMotion) snaps.push({ theme, side, change: change.name, what: 'no player animation' });
    }
    await tick(8);
    await page.evaluate(() => { const w = window as any; w.first = w.places(); });
    await shoot(8);
    if (sheet) for (const ms of [48, 48]) { await tick(ms); await shoot(ms); }
    await rest();
    await shoot(999);
    const found: string[] = await page.evaluate(() => {
      const w = window as any, end = w.places(), out: string[] = [];
      const name = (e: Element) => { const path: string[] = []; for (let n: Element | null = e; n && path.length < 2 && !n.matches('.margin-sidebar'); n = n.parentElement) { const c = [...n.classList].filter((c) => !c.startsWith('m-')).slice(0, 2).join('.'); path.unshift(c || n.localName); } return path.join(' > '); };
      const bad = new Set<Element>();
      for (const [e, [x0, y0, row, foot]] of w.was) {
        const a = w.first.get(e), z = end.get(e);
        if (!a || !z) continue;
        // (The foot of a box round rows, by itself.)
        if (Math.abs(z[3] - foot) >= 4 && Math.abs(a[3] - foot) >= Math.abs(z[3] - foot) * 0.5) out.push(`${name(e)}'s foot by ${Math.round(z[3] - foot)}`);
        const far = Math.hypot(z[0] - x0, z[1] - y0), at = Math.hypot(a[0] - x0, a[1] - y0);
        if (far < 4 || at < far * 0.5) continue;
        if (row !== z[2]) continue; // (its tile drawn in another size: its words stand elsewhere in it)
        bad.add(e);
        if (e.parentElement && [...bad].some((b) => b !== e && b.contains(e))) continue;
        out.push(`${name(e)} by ${Math.round(z[1] - y0)}${Math.abs(z[0] - x0) > 1 ? `, ${Math.round(z[0] - x0)} across` : ''}`);
      }
      return out;
    });
    const each = new Map<string, number>();
    for (const f of found) each.set(f, (each.get(f) ?? 0) + 1);
    for (const [what, n] of each) snaps.push({ theme, side, change: change.name, what: n > 1 ? `${what} (${n})` : what });
  }
  return snaps;
}

if (import.meta.filename === process.argv[1]) {
  const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1] ?? ''; };
  const themes = arg('themes')?.split(',') ?? [...PACKAGE_THEMES], out = arg('out');
  if (out) mkdirSync(out, { recursive: true });
  const browser = await webkit.launch({ headless: true });
  const jobs = themes.flatMap((theme) => (arg('side') ?? 'docked').split(',').map((side) => ({ theme, side: side as 'docked' | 'peek' })));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { snaps, sheet } = await changes(browser, job.theme, { side: job.side, dark: process.argv.includes('--dark'), names: arg('changes')?.split(','), out });
      if (out && sheet.length) writeFileSync(join(out, `rows-${job.theme}-${job.side}.png`), await sheetOf(sheet, { across: 5, width: 330, clip: { x: 0, y: 0, width: 330, height: 900 } }));
      console.log(`== ${job.theme} ${job.side}: ${snaps.length}\n${snaps.map((s) => `  ${s.change}: ${s.what}`).join('\n')}`);
    }
  }));
  await browser.close();
}
