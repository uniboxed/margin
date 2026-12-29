// What a theme moves by itself (a level meter, a row's loading mark, a download whose size isn't known) moves while it's seen
// and only then: with the sidebar hidden, behind the Library, or in the still drawing of the space beside this one
// (app/shared/ui/next-space.ts), nothing goes round and round, and what stays in sight beside the Library goes on. At rest
// nothing moves anywhere. Every built-in theme, in Margin's real page with the app's part played.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { library, mountSpaces, type Space } from './spaces-fixture.ts';
import { scaled } from '../support/wait.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const METERS: Readonly<Record<string, string>> = { crowd: 'crowd-run', dots: 'dots-level-a', omarchy: 'omarchy-dots' };
const THEMES = themesInScope(PACKAGE_THEMES, (t) => t), SOON = { timeout: scaled(15000) };
/** The space beside it: the next theme, so each is drawn as one once (alone: one whose rows move while they load). */
const beside = (theme: string) => (THEMES.length > 1 ? THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] : theme === 'dots' ? 'crowd' : 'dots');

/** The endless animations in the page and in every closed root in it, by name and element: all now running, those of them in the
 *  sidebar or a drawing and out of sight, and those that stand still in sight.
 *  (One a scroll drives costs nothing at rest. What isn't laid out at all, Luna's loading mark in a hidden sidebar, WebKit keeps on its
 *  list, with nothing to draw: not looked at.) */
const endless = async (page: Page) => {
  // (Once what comes and goes, the sidebar on its way out, has.)
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.timeline === document.timeline && a.playState === 'running' && a.effect!.getComputedTiming().endTime !== Infinity), undefined, SOON);
  return page.evaluate(() => {
    const w = window as any;
    const roots: (Document | ShadowRoot)[] = [document];
    for (const root of roots) for (const el of root.querySelectorAll('*')) {
      const own = w.roots.get(el);
      if (own) roots.push(own);
    }
    const running = new Set<string>(), unseen = new Set<string>(), still = new Set<string>();
    for (const root of roots) for (const a of root.getAnimations()) {
      const effect = a.effect as KeyframeEffect, el = effect.target;
      if (a.timeline !== document.timeline || effect.getComputedTiming().endTime !== Infinity || !el?.checkVisibility()) continue;
      const r = el.getBoundingClientRect();
      // A loading mark can light one part at a time. A dark quarter of a visible mark isn't a hidden row.
      const seen = el.checkVisibility({ visibilityProperty: true }) && (el.closest('.busy') ?? el).checkVisibility({ opacityProperty: true })
        && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
      const where = root instanceof ShadowRoot ? ` in ${root.host.closest('margin-next-space, [data-downloads]')?.localName ?? 'a panel'}` : '';
      const name = `${(a as CSSAnimation).animationName} on ${el.localName}.${el.getAttribute('class') ?? ''}${effect.pseudoElement ?? ''}${where}`;
      if (a.playState === 'running') {
        running.add(name);
        if (!seen && (where || el.closest('.margin-sidebar'))) unseen.add(name);
      } else if (seen && a.playState === 'paused') still.add(name);
    }
    return { running: [...running], unseen: [...unseen], still: [...still] };
  });
};

for (const [name, engine] of ENGINES) test(`a theme's loops move only in sight, including behind the Library and in the drawing next door, ${name}`, { skip: absent(engine) }, async () => {
  const browser = await engine.launch({ headless: true });
  const found: string[] = [], left = [...THEMES];
  const lane = async () => {
    for (let theme = left.shift(); theme; theme = left.shift()) try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 1400 }, reducedMotion: 'no-preference' }); // (as high as the list: every row in sight)
      const spaces: Space[] = [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'beside', theme: beside(theme), color: '#0a9d6c' }], seeds = { crowded: true, tabs: 15, loading: [1100, 1101] };
      const errors = await mountSpaces(page, { spaces, ...seeds });
      const say = async (docked: boolean, busy: boolean) => {
        const state = library(spaces, 'home', seeds);
        state.settings.sidebarPinnedOpen = docked;
        state.openTabs.tabs[104].audible = busy;
        for (const n of [100, 101]) state.openTabs.tabs[n].loading = busy;
        const sources = busy ? [{ id: 'tab:104', source: 'tab', tabId: 104, title: 'Late-night focus set', subtitle: 'Tidal Radio', artwork: null, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: 1 }] : [];
        await page.evaluate(({ state, sources, busy }) => {
          const w = window as any;
          w.send('state', { state });
          w.send('media', { sources });
          w.send('download', { item: { id: 'd', title: 'A film.mov', state: busy ? 'running' : 'gone', size: 0 } });
        }, { state, sources, busy });
        await page.waitForFunction((hidden) => !!document.querySelector('[data-sidebar="hidden"]') === hidden, !docked, SOON);
      };
      const look = async (where: string) => {
        const { running, unseen, still } = await endless(page);
        found.push(...unseen.map((l) => `${theme}, ${where}, moves unseen: ${l}`), ...still.map((l) => `${theme}, ${where}, stands still in sight: ${l}`));
        return running;
      };
      await say(true, false);
      // A drawing is kept as it was made until a slide calls for it. Its tabs must already be loading then.
      await page.waitForFunction(() => {
        const w = window as any, stats = w.marginApp.stats();
        return !stats.swapsPending && stats.drawnAhead.some((d: any) => d.space === 'beside')
          && [...document.querySelectorAll('margin-next-space > div')].some((el) => w.roots.get(el)?.querySelector('.tab.busy'));
      }, undefined, SOON);
      found.push(...(await endless(page)).running.map((l) => `${theme}, at rest: ${l}`));
      await say(true, true);
      const docked = await look('docked');
      const meter = METERS[theme];
      if (meter) {
        // These players show the meter only while the controls are in use.
        await page.evaluate(() => {
          const r = document.querySelector('.mini-player')!.getBoundingClientRect();
          (window as any).send('hoverAt', { x: r.left + r.width / 2, y: r.top + r.height / 2 });
        });
        if (!(await look('over the player')).some((l) => l.startsWith(meter + ' on '))) found.push(`${theme}: the meter stopped`);
        await page.evaluate(() => (window as any).send('hoverAt', { x: 800, y: 400 }));
      }
      if (!docked.some((l) => l.startsWith('coming on '))) found.push(`${theme}: no moving download card`);
      await page.evaluate(() => (window as any).marginApp.devDispatch('library.open'));
      await page.waitForFunction(() => !!document.querySelector('.library-open'), undefined, SOON);
      const open = await look('behind the Library');
      if (theme === 'omarchy' && !open.some((l) => l.startsWith('omarchy-unsure on '))) found.push('Omarchy: the mark in the top bar stopped');
      await page.evaluate(() => (window as any).marginApp.devDispatch('library.close'));
      await page.waitForFunction(() => !document.querySelector('.library-open'), undefined, SOON);
      await say(false, true);
      await look('hidden');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await say(true, true);
      const reduced = (await endless(page)).running.filter((l) => l.startsWith('coming on ') || l.includes('.receiving'));
      found.push(...reduced.map((l) => `${theme}, reduced motion: ${l}`));
      assert.deepEqual(errors, [], theme);
      await page.close();
    } catch (error) { throw new Error(`in ${theme}`, { cause: error }); }
  };
  try { await Promise.all([lane(), lane(), lane()]); } finally { await browser.close(); }
  assert.deepEqual(found, []);
});
