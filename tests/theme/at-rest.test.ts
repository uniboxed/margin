// What a theme moves by itself (a level meter, a row's loading mark) moves only while it's seen: with the sidebar hidden,
// behind the Library, or in the still drawing of a space beside this one (app/shared/ui/next-space.ts), nothing goes round
// and round. At rest nothing does anywhere. Every built-in theme, in Margin's real page with the app's part played.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Page } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { absent } from './engines.ts';
import { themesInScope } from './package.ts';
import { library, mountSpaces, type Space } from './spaces-fixture.ts';
import { scaled } from '../support/wait.ts';

const THEMES = themesInScope(PACKAGE_THEMES, (t) => t), SOON = { timeout: scaled(15000) };

/** The endless animations now running in the page and in every closed root in it, by name and element: the sidebar's and a drawing's not seen, or all.
 *  (One a scroll drives costs nothing at rest. What isn't laid out at all, Luna's loading mark in a hidden sidebar, WebKit keeps on its
 *  list, with nothing to draw: not looked at.) */
const endless = (page: Page, unseen = true) => page.evaluate(async (unseen) => {
  const w = window as any;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const seen = (el: Element) => { const r = el.getBoundingClientRect(); return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true } as object) && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; };
  const away = (el: Element) => !!(el.closest('.margin-sidebar') || el.getRootNode() !== document) && el.checkVisibility() && !seen(el);
  const roots: (Document | ShadowRoot)[] = [document];
  for (const root of roots) for (const el of root.querySelectorAll('*')) { const own = w.roots.get(el); if (own) roots.push(own); }
  return [...new Set(roots.flatMap((root) => root.getAnimations()).filter((a) => a.playState === 'running' && a.timeline === document.timeline && a.effect!.getComputedTiming().endTime === Infinity && (!unseen || away((a.effect as KeyframeEffect).target!)))
    .map((a) => { const e = a.effect as KeyframeEffect; return `${(a as CSSAnimation).animationName} on ${e.target!.localName}.${e.target!.getAttribute('class') ?? ''}${e.pseudoElement ?? ''}`; }))].sort();
}, unseen);

test('nothing moves by itself at rest, in a hidden sidebar, behind the Library or in a drawing kept out of sight, in every theme', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  const found: string[] = [], moved: string[] = [], left = [...THEMES];
  const lane = async () => {
    for (let theme = left.shift(); theme; theme = left.shift()) try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const spaces: Space[] = [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme, color: '#0a9d6c' }], seeds = { crowded: true, tabs: 15 };
      const errors = await mountSpaces(page, { spaces, ...seeds });
      const show = async (what: string, docked: boolean, busy: boolean) => {
        const state = library(spaces, 'home', seeds);
        state.settings.sidebarPinnedOpen = docked;
        Object.assign(state.openTabs.tabs[104], { audible: busy }); for (const n of [100, 101]) Object.assign(state.openTabs.tabs[n], { loading: busy });
        const sources = busy ? [{ id: 'tab:104', source: 'tab', tabId: 104, title: 'Late-night focus set', subtitle: 'Tidal Radio', artwork: null, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: 1 }] : [];
        await page.evaluate(({ state, sources }) => { const w = window as any; w.send('state', { state }); w.send('media', { sources }); }, { state, sources });
        await page.waitForFunction((hidden) => !!document.querySelector('[data-sidebar="hidden"]') === hidden, !docked, SOON);
        const list = await endless(page, what === 'hidden');
        if (what) found.push(...list.map((l) => `${theme}, ${what}: ${l}`));
        return list;
      };
      await page.waitForFunction(() => !(window as any).marginApp.stats().swapsPending, undefined, SOON);
      await show('at rest', true, false);
      if ((await show('', true, true)).length) moved.push(theme);
      await page.evaluate(() => (window as any).marginApp.devDispatch('library.open'));
      await page.waitForFunction(() => !!document.querySelector('.library-open'), undefined, SOON);
      found.push(...(await endless(page)).map((l) => `${theme}, behind the Library: ${l}`));
      await page.evaluate(() => (window as any).marginApp.devDispatch('library.close'));
      await page.waitForFunction(() => !document.querySelector('.library-open'), undefined, SOON);
      await show('hidden', false, true);
      assert.deepEqual(errors, [], theme);
      await page.close();
    } catch (error) { throw new Error(`in ${theme}`, { cause: error }); }
  };
  try { await Promise.all([lane(), lane(), lane()]); } finally { await browser.close(); }
  assert.deepEqual(found, []);
  // (Seen, they do move: what's looked for is there to be found.)
  if (THEMES.includes('crowd')) assert.ok(moved.includes('crowd'), 'a meter moves while it is seen');
});
