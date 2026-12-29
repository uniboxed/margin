// A space's background belongs to its theme (decisions/2026-12-29-a-background-per-theme.md): the space shown given
// another theme shows that theme's own ground, and the one before again exactly as it was. Margin.app says the library
// first and the theme a moment later, so each frame is looked at on the way, in Margin's real page with the app's part
// played (spaces-fixture.ts), its clock held (film-spaces.ts): the theme before is seen with its own background till it's
// gone, never without it, and the window turns light or dark with the theme, not before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { decodePng } from './page-card.ts';
import { holdClock } from './film-spaces.ts';
import { drawnIn, mountSpaces } from './spaces-fixture.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';

const paint = (colors: string[], appearance = 'auto') => backgroundOf({ colors, intensity: 1, appearance });
type Look = { theme: string, background?: object | null, color?: string, painted?: boolean };
/** `from`, the space's own; `to`, what it's given, with what it had there (none: never had it). `painted`: its color was picked
 *  for the background it leaves, as the library says it then. `less`: less motion asked for, the theme store in front. */
const CHANGES: { name: string, from: Look, to: Look, dark: boolean, hidden?: boolean, turns?: boolean, less?: boolean }[] = [
  { name: 'a strong background to a theme new to the space', from: { theme: 'arcadia', color: '#2ba84a', background: paint(['#2ba84a', '#1f7ae0']) }, to: { theme: 'liquid-glass', color: '#2ba84a', painted: true }, dark: true },
  { name: 'to a theme it had, with the background it had there', from: { theme: 'luna' }, to: { theme: 'arcadia', background: paint(['#2ba84a']) }, dark: false },
  { name: 'light by its background to dark by the Mac', from: { theme: 'arcadia', background: paint(['#f0a020'], 'light') }, to: { theme: 'linear' }, dark: true, turns: true },
  { name: 'a theme made from the one shown has a background of its own', from: { theme: 'arcadia', background: paint(['#e0352b']) }, to: { theme: 'made-rain', background: paint(['#289858']) }, dark: true },
  { name: 'the sidebar hidden', from: { theme: 'arcadia', background: paint(['#e0352b']) }, to: { theme: 'gray' }, dark: true, hidden: true },
  { name: 'less motion, no app\'s window in front', from: { theme: 'arcadia', color: '#f0a020', background: paint(['#f0a020'], 'light') }, to: { theme: 'linear', color: '#f0a020', painted: true }, dark: true, turns: true, less: true },
];

/** What's on screen at a few points of the window that no word or picture is at: the sidebar's edge and foot, the frame. */
const POINTS = [[3, 400], [3, 700], [640, 716], [1277, 400]] as const;
async function seen(page: Page) {
  const at = decodePng(await page.screenshot({ caret: 'hide' }));
  const { theme, dark, pictured } = await page.evaluate(() => ({ theme: (window as any).marginApp.stats().themeDrawn as string, dark: matchMedia('(prefers-color-scheme: dark)').matches, pictured: (window as any).pictured as boolean }));
  return { theme, dark, pictured, colors: POINTS.map(([x, y]) => at(x, y).slice(0, 3)) };
}
/** The most two looks differ by. (NEAR: the same one, the page's card and its shadow still on their way to their place.) */
const NEAR = 10;
const far = (a: number[][], b: number[][]) => Math.max(...a.map((c, i) => Math.max(...c.map((v, k) => Math.abs(v - b[i][k])))));

for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`the space shown given another theme: its background goes with the theme before, in every frame, ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const c of CHANGES) await t.test(c.name, async () => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, colorScheme: c.dark ? 'dark' : 'light', reducedMotion: c.less ? 'reduce' : 'no-preference' });
        try {
          const errors = await mountSpaces(page, {
            spaces: [{ id: 'home', color: '#e0352b', ...c.from, ...(c.less && { page: 'themes' as const }) }], others: [c.to.theme], dark: c.dark,
            madeThemes: c.to.theme === 'made-rain' ? [{ id: c.to.theme, base: 'arcadia', name: 'Rain' }] : undefined, settings: { sidebarPinnedOpen: !c.hidden },
          });
          await drawnIn(page, c.from.theme);
          await page.evaluate(({ from, to, turns }) => {
            const w = window as any;
            w.app.has = { [from.theme]: from, [to.theme]: to };
            w.app.after = 200;
            w.app.turnsAfter = turns ? 60 : 0;
            // (The app's picture of the theme before over the window: what's drawn under it isn't seen yet.)
            const post = w.webkit.messageHandlers.margin.postMessage;
            w.pictured = false;
            w.webkit.messageHandlers.margin.postMessage = (m: any) => { if (m.op === 'cover' && ['show', 'end'].includes(m.step)) w.pictured = m.step === 'show'; return post(m); };
          }, c);
          await holdClock(page);
          const rest = async () => { for (let i = 0; i < 60; i++) await page.evaluate(() => (window as any).tick(16)); return seen(page); };
          const wear = async (from: string, to: string) => {
            const before = await rest(), way: Awaited<ReturnType<typeof seen>>[] = [];
            assert.equal(before.theme, from);
            const keeps = await page.evaluate(() => (window as any).app.keeps.length);
            assert.equal(await page.evaluate((theme) => (window as any).marginApp.devDispatch('space.setTheme', { space: 'home', theme }), to), true);
            // (Drawn, and the frames after it: what the new theme's first ones show is its own already.)
            for (let i = 0, over = 0; over < 3; i++) {
              assert.ok(i < 120, `${to} never drawn`);
              await page.evaluate(() => (window as any).tick(16));
              way.push(await seen(page));
              if (way.at(-1)!.theme === to) over++;
            }
            const after = await rest();
            for (const [i, f] of way.entries()) {
              if (f.theme === from && f.pictured) continue;
              const own = f.theme === from ? before : after;
              assert.equal(f.dark, own.dark, `frame ${i} on the way to ${to}, in ${f.theme}: its own light or dark`);
              assert.ok(far(f.colors, own.colors) <= NEAR, `frame ${i} on the way to ${to}, in ${f.theme}: ${JSON.stringify(f.colors)}, not ${JSON.stringify(own.colors)}`);
            }
            assert.ok(way.filter((f) => f.theme === from && !f.pictured).length >= 5, 'the library was said before the theme');
            assert.deepEqual(await page.evaluate((n) => (window as any).app.keeps.slice(n), keeps), [true, false], 'the light or dark kept till the theme before is in the picture');
            return { before, after };
          };
          const there = await wear(c.from.theme, c.to.theme), back = await wear(c.to.theme, c.from.theme);
          assert.ok(far(there.before.colors, there.after.colors) > 3 * NEAR, `two looks: ${JSON.stringify(there)}`);
          assert.equal(there.before.dark !== there.after.dark, !!c.turns);
          assert.ok(far(back.after.colors, there.before.colors) <= NEAR && back.after.dark === there.before.dark, 'given the theme it had: as it was');
          // (The theme new to the space: as in a space that never had a color. None of what was picked for the one before.)
          if (c.to.painted) {
            await wear(c.from.theme, c.to.theme);
            await page.evaluate((theme) => { const w = window as any; w.app.has[theme] = { color: '' }; w.app.wear('home', theme); }, c.to.theme);
            assert.ok(far((await rest()).colors, there.after.colors) <= 1, 'the theme\'s own ground, in its own color');
          }
          assert.deepEqual(errors, []);
        } finally { await page.close(); }
      });
    } finally { await browser.close(); }
  });
}

for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  for (const less of [false, true]) test(`given back a theme with a picture under it${less ? ', less motion asked for and the theme store in front' : ''}: the picture is read before that theme is seen, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, colorScheme: 'dark', reducedMotion: less ? 'reduce' : 'no-preference' });
      const errors = await mountSpaces(page, { spaces: [{ id: 'home', theme: 'linear', color: '#e0352b', ...(less && { page: 'themes' as const }) }], others: ['arcadia'], dark: true });
      await drawnIn(page, 'linear');
      await page.evaluate((picture) => {
        const w = window as any, order: string[] = w.order = [], c = Object.assign(document.createElement('canvas'), { width: 32, height: 20 });
        c.getContext('2d')!.fillRect(0, 0, 32, 20);
        const png = c.toDataURL('image/png'), src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
        // (The app's own address for a space's picture, answered here: a while after it's asked for.)
        Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(this: HTMLImageElement, v: string) {
          if (!String(v).startsWith('margin-app://app/background/')) return src.set!.call(this, v);
          order.push('asked');
          this.addEventListener('load', () => order.push('read'), { once: true });
          setTimeout(() => src.set!.call(this, png), 150);
        } });
        const post = w.webkit.messageHandlers.margin.postMessage;
        w.webkit.messageHandlers.margin.postMessage = (m: any) => { if (m.op === 'cover' && ['show', 'reveal', 'end'].includes(m.step)) order.push(m.step); return post(m); };
        w.app.has = { arcadia: { background: picture } };
      }, backgroundOf({ colors: [], intensity: 0.5, image: { id: 'c'.repeat(64) } }));
      await holdClock(page);
      assert.equal(await page.evaluate(() => (window as any).marginApp.devDispatch('space.setTheme', { space: 'home', theme: 'arcadia' })), true);
      for (let i = 0; !(await page.evaluate(() => (window as any).order.includes('end'))); i++) {
        assert.ok(i < 200, `never seen: ${await page.evaluate(() => (window as any).order.join(', '))}`);
        await page.evaluate(() => (window as any).tick(16));
      }
      assert.deepEqual(await page.evaluate(() => (window as any).order), ['show', 'asked', 'read', ...(less ? [] : ['reveal']), 'end']);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
