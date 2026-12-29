// A switch between two spaces of one theme, in every theme, by numbers read with the page's clock held (film-switch.ts and film-rows.ts
// draw the same for the eye): the list slides in, docked and out over the page; the space coming in has its front row
// marked on the way; what the window says of its space is the other's from half way on; and nothing that stays changes as it lands.
// And the list's own changes: what's seen between the rows goes with them, nothing at its new place at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { mountSpaces, type Space } from './spaces-fixture.ts';
import { holdClock } from './film-spaces.ts';
import { changes } from './film-rows.ts';

const THEMES = themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const)).map(([id]) => id);
const SPACES = (theme: string): Space[] => [
  { id: 'home', theme, color: '#6c5ce7', name: 'Home', emoji: '🏡', tabs: 9 },
  { id: 'trip', theme, color: '#0a9d6c', name: 'Studio trip', emoji: '🎸', tabs: 4, pins: false },
];
const tick = (page: Page, ms: number, n = 1) => page.evaluate(async ([ms, n]) => { for (let i = 0; i < n; i++) await (window as any).tick(ms); }, [ms, n]);

/** Every theme's, a few at a time. */
async function each<T>(read: (theme: string) => Promise<T>) {
  const all: [string, T][] = [], left = [...THEMES];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let theme = left.shift(); theme; theme = left.shift()) all.push([theme, await read(theme)]); }));
  return all;
}

/** Whether a person would see `a` turn into `b`: another color by more than a shade. (None at all, or clear: the ground there, which is
 *  drawn under it while a space slides; and the line over the bar, there while the list goes on under it.) */
function turns(a: string, b: string) {
  if (a === b || [a, b].some((v) => v === 'none' || /^(transparent|rgba\([^)]*, 0\))/.test(v))) return false;
  const numbers = (v: string) => [...v.matchAll(/(color\(srgb|rgba?\(|oklch\()([^)]*)\)/g)].map((m) => m[2].split(/[\s,/]+/).filter(Boolean).map((n) => Number(n) * (m[1] === 'color(srgb' ? 255 : m[1] === 'oklch(' ? 100 : 1)));
  const x = numbers(a), y = numbers(b);
  return x.length !== y.length || x.some((c, i) => c.some((n, k) => Math.abs(n - (y[i][k] ?? n)) > 24));
}

/** The key of a space pressed with the sidebar docked, then the first one's again with it out over the page: what each looked like. */
async function switches(browser: Browser, theme: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', reducedMotion: 'no-preference' });
  const page = await context.newPage();
  try {
    const errors = await mountSpaces(page, { spaces: SPACES(theme), crowded: true, dark: false, settings: { pageToolbar: false } });
    await page.evaluate(() => document.fonts.ready.then(() => 0));
    // (Its theme in: a switch before then starts at once, the theme's own coming is its motion.)
    await page.waitForFunction((theme) => { const s = (window as any).marginApp.stats(); return s.themeDrawn === theme && !s.swapsPending; }, theme);
    await holdClock(page);
    await tick(page, 100, 6);
    // What stays of the window: its colours, and what it says of its space.
    await page.evaluate(() => {
      const w = window as any, side = document.querySelector('.margin-sidebar')!;
      const name = (e: Element) => { const path: string[] = []; for (let n: Element | null = e; n && path.length < 2 && !n.matches('.margin-sidebar'); n = n.parentElement) path.unshift([...n.classList].filter((c) => !c.startsWith('m-')).slice(0, 2).join('.') || n.localName); return path.join(' > '); };
      w.stays = () => {
        for (const a of document.getAnimations()) if (/Transition/.test(a.constructor.name) || (a as CSSAnimation).animationName === 'm-swapped-in') a.finish();
        const out = new Map<Element, [string, Record<string, string>]>();
        for (const e of side.querySelectorAll('*')) {
          if (e.closest('[data-swipe-pane], .space-pane, .swipes, .m-swapped, [data-swipe-swap], .address-bar, svg *, .downloads-slot, .resizer') || !e.getBoundingClientRect().width) continue;
          const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
          for (const pseudo of [null, '::before', '::after']) {
            const c = getComputedStyle(e, pseudo);
            if (pseudo && c.content === 'none' || c.visibility === 'hidden' || c.opacity === '0') continue;
            const has: Record<string, string> = { background: c.backgroundColor, shadow: c.boxShadow };
            if (own && !pseudo) has.words = c.color;
            if (c.borderTopWidth !== '0px') has.edge = c.borderTopColor;
            if (e.matches('svg, img')) has.fill = c.fill + c.color;
            out.set(pseudo ? { e, pseudo } as any : e, [name(e) + (pseudo ?? ''), has]);
          }
        }
        return [...out.values()];
      };
      w.said = () => [...side.querySelectorAll<HTMLElement>('[data-swipe-swap]')].filter((e) => e.getClientRects().length).map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
      w.at = (id: string) => { const ghost = side.querySelector('.m-swipe-ghost .tab.active, .m-swipe-ghost .active'), el = document.querySelector('.m-swiping') as HTMLElement | null; return { slides: !!el, front: !!ghost, marked: [...side.querySelectorAll(`.chip[data-space-id="${id}"]`)].some((c) => c.classList.contains('active')), past: !!side.querySelector('.m-space-coming') }; };
    });
    // (All in one breath, pressed and held: a slide runs by the page's own clock until it's held.)
    const go = async (id: string) => {
    const { pressed, half, saying, last, landed, says } = await page.evaluate(async (id) => {
      const w = window as any;
      type At = { slides: boolean, front: boolean, marked: boolean, past: boolean };
      type Stays = [string, Record<string, string>][];
      w.marginApp.devDispatch('space.switch', id);
      await w.tick(0);
      const pressed: At = w.at(id);
      let half: At | null = null, saying: string[] = [], last: Stays = [];
      for (let i = 0; i < 80; i++) {
        // (At its very end, before it lands.)
        const all = document.getAnimations().filter((a) => /settle/.test((a as CSSAnimation).animationName ?? ''));
        const left = Math.min(...all.map((a) => Number(a.effect!.getComputedTiming().endTime) - Number(a.currentTime)));
        const now: At = w.at(id);
        if (now.past) half ??= now;
        if (all.length && left <= 10) { last = w.stays(); saying = w.said(); }
        await w.tick(8);
        if (i > 4 && !w.at(id).slides) break;
      }
      for (let i = 0; i < 2; i++) await w.tick(0);
      return { pressed, half, saying, last, landed: w.stays() as Stays, says: w.said() as string[] };
    }, id);
    const flips = new Set<string>();
    if (last.length) for (const [i, [name, has]] of landed.entries()) {
      const was = last[i];
      if (!was || was[0] !== name) continue;
      for (const [k, v] of Object.entries(has)) if (was[1][k] !== undefined && turns(was[1][k], v)) flips.add(`${name}: ${k} ${was[1][k]} to ${v}`);
    }
    return { pressed, half, flips: [...flips], saying, says, ended: last.length > 0 };
    };
    const docked = await go('trip');
    // (The sidebar's own from here on: hidden, and out for the pointer.)
    await page.evaluate(() => { const w = window as any, send = w.send; w.send = (type: string, m: any) => send(type, type === 'state' ? { state: { ...m.state, settings: { ...m.state.settings, sidebarPinnedOpen: false } } } : m); w.app.show('trip'); });
    await page.mouse.move(500, 500);
    await tick(page, 100, 6);
    await page.mouse.move(1, 500);
    await tick(page, 100, 6);
    const out = await page.evaluate(() => document.querySelector('[data-sidebar]')?.getAttribute('data-sidebar'));
    return { docked, peek: await go('home'), out, errors };
  } finally { await context.close(); }
}

for (const [name, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test(`a space switched to by its key, in every theme: its list slides in as it'll be, docked and out over the page, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [theme, seen] of await each((theme) => switches(browser, theme))) await t.test(theme, () => {
        assert.deepEqual([seen.errors, seen.out], [[], 'peek']);
        for (const side of ['docked', 'peek'] as const) {
          const at = seen[side];
          assert.deepEqual([at.pressed.slides, at.pressed.front, at.pressed.marked], [true, true, true], `${side}: it slides, its front row lit and its icon marked from the press on`);
          assert.ok(at.half, `${side}: what stays turns to it half way`);
          if (!at.ended) continue; // (MS-DOS: in steps, a letter at a time)
          assert.deepEqual(at.saying, at.says, `${side}: what the window says of its space is said before it lands`);
          assert.deepEqual(at.flips, [], `${side}: nothing that stays changes its color as it lands`);
        }
      });
    } finally { await browser.close(); }
  });
  test(`the list's own changes, in every theme: what stands between the rows goes with them, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const seen = await each((theme) => changes(browser, theme, { names: ['folder opened', 'folder folded', 'tab pinned'] }));
      for (const [theme, { snaps }] of seen) await t.test(theme, () => {
        assert.deepEqual(snaps.map((s) => `${s.change}: ${s.what}`), []);
      });
    } finally { await browser.close(); }
  });
}
