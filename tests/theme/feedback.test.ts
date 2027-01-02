// What Margin.app's overlay draws about the window's pages (Margin 2 Phase 2
// step 7), in Arcadia and the theme kit's example, in real engines (Playwright's WebKit
// and Chromium, headless, every network request refused): a tab loading (its
// row, and the tab in front's indicator, shown with the sidebar hidden too:
// no hover needed), the trackpad gestures' badges over the page (never
// taking the pointer), and Margin's own notices in each theme's notice part.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

// What the harness puts on the page's window (harness.ts), as the page functions below read it.
declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [
  ['arcadia', ARCADIA, { root: '.arcadia', indicator: '.loader', loadingRoot: true }],
  ['my-theme', EXAMPLE, { root: '.my-theme', indicator: '.load-bar.on', loadingRoot: false }],
] as const;
const script = harnessScript();

for (const [name, engine] of ENGINES) {
  for (const [id, dir, sel] of themesInScope(THEMES)) {
    test(`${id}: loading, gestures and notices in ${name}`, { skip: absent(engine) }, async (t) => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const seen: { requests: string[], errors: string[] } = { requests: [], errors: [] };
        page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) seen.requests.push(r.url()); });
        page.on('pageerror', (e) => seen.errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const slot = (await ev(() => T.rtLayouts())).at(-1)!;

        await t.test('a tab loading: its row marked, the indicator for the tab in front shown; hidden sidebar: still shown', async () => {
          // (Windows 7's fills the address while that's in sight, as Explorer's did; Raycast's runs along the line under its search; Mac OS 9's is a pole at its foot, Reload a Stop meanwhile.)
          const light = (id as string) === 'aero' ? '.address-fill' : (id as string) === 'raycast' ? '.rc-line i' : (id as string) === 'platinum' ? '.nav-stop' : sel.indicator;
          assert.equal(await ev(() => T.rtCount('.busy')), 0);
          assert.equal(await ev((s) => T.rtVisible(s), light), false, 'nothing loading: no indicator');
          assert.ok((await ev(() => T.rtLoading(true))) > 0);
          // Past the indicator's fade in (it can take longer than its 350 ms on a slow machine).
          await page.waitForFunction((s) => T.rtVisible(s), light, { timeout: scaled(3000) }).catch(() => {});
          assert.ok((await ev(() => T.rtCount('.busy'))) > 0, 'rows marked');
          if (sel.loadingRoot) assert.ok((await ev((r) => T.rtClasses(r), sel.root))!.includes('loading'));
          // In Arcadia's sidebar a loading row keeps its icon, no spinner in its place (the pill over the page is the
          // load).
          if (arcadiaBuilt(id)) assert.equal(await ev(() => T.rtCount('.margin-sidebar .spinner')), 0, 'no spinner in the sidebar');
          // (Metro's rows are words alone: no icon, nor a square for one.)
          // (KDE's, Mac OS 9's, Omarchy's and MS-DOS's rows have their system's own busy sign where the icon was, as wide as it.)
          if (['plasma', 'platinum', 'omarchy', 'dos'].includes(id)) assert.ok((await ev(() => T.rtText('.busy .title'))).every((w) => w.trim()), 'its name beside the sign');
          else if (arcadiaBuilt(id) && (id as string) !== 'metro') {
            assert.equal(await ev(() => T.rtVisible('.busy .avatar')), true, "a loading row's icon still shown");
            // One with no icon yet: a placeholder, a still square in the space's colour, no letter.
            assert.ok((await ev(() => T.rtCount('.busy .avatar.letter'))) > 0, 'a loading row with no icon in the fixture');
            // (A look's icons can be bigger than Arcadia's 16 px, and its square as big as they are: Arcadia's is a pixel in from an icon's edge.)
            const icon = parseFloat(String(await ev(() => T.rtVars(['--k-icon'])?.['--k-icon'] ?? ''))) || 16;
            const wide = parseFloat((await ev(() => T.rtComputed('.busy .avatar.letter', 'width')))!);
            assert.ok(wide === icon - 2 || id !== 'arcadia' && wide <= icon && wide >= icon - 2, `the square: ${wide} of ${icon}`);
            assert.equal(await ev(() => T.rtComputed('.busy .avatar.letter', 'color')), 'rgba(0, 0, 0, 0)', 'no letter');
            if (id === 'arcadia') {
              assert.equal(await ev(() => T.rtComputed('.busy .avatar.letter', 'animation-name')), 'none');
              assert.notEqual(await ev(() => T.rtComputed('.busy .avatar.letter', 'background-color')), 'rgba(0, 0, 0, 0)', 'tinted');
            } else { // (a look's own: a ring, a striped square; something is drawn there)
              const drawn = await ev(() => { const e = (window as any).__rt.target.querySelector('.busy .avatar.letter')!; return [null, '::before', '::after'].some((p) => { const c = getComputedStyle(e, p); return (!p || !['none', 'normal'].includes(c.content)) && (c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none' || parseFloat(c.borderTopWidth) > 0 || c.boxShadow !== 'none'); }); });
              assert.ok(drawn, 'a sign where its icon will be');
            }
          }
          assert.equal(await ev((s) => T.rtVisible(s), light), true, 'the indicator shows');
          await ev(() => T.rtSetUi({ sidebar: 'hidden' }));
          await page.waitForTimeout(350);
          await page.waitForFunction((s) => T.rtVisible(s), sel.indicator, { timeout: scaled(3000) }).catch(() => {});
          assert.equal(await ev((s) => T.rtVisible(s), sel.indicator), true, 'with the sidebar hidden too, no hover');
          await ev(() => T.rtLoading(false));
          await ev(() => T.rtSetUi({ sidebar: 'open' }));
          // Past its fade out (as long as the fade in on a slow machine).
          await page.waitForFunction((s) => T.rtCount('.busy') === 0 && !T.rtVisible(s), light, { timeout: scaled(3000) }).catch(() => {});
          assert.equal(await ev(() => T.rtCount('.busy')), 0);
          assert.equal(await ev((s) => T.rtVisible(s), light), false, 'done: gone');
        });

        await t.test('gestures: a pull\'s badge at the top of the page, a swipe\'s at its side; over the page, never taking the pointer', async () => {
          await ev(() => T.rtSetUi({ gesture: { kind: 'pull', state: 'pulling', progress: 0.5 } }));
          assert.equal(await ev(() => T.rtCount('.gesture.pull')), 1);
          assert.equal(await ev(() => T.rtCount('.gesture.armed')), 0);
          assert.equal(await ev(() => T.rtComputed('.gesture', 'pointer-events')), 'none');
          // Armed: all the way in (it comes in from above with the pull).
          await ev(() => T.rtSetUi({ gesture: { kind: 'pull', state: 'armed', progress: 1 } }));
          assert.equal(await ev(() => T.rtCount('.gesture.pull.armed')), 1, 'armed');
          const pull = (await ev(() => T.rtRect('.gesture.pull')))!;
          assert.ok(pull.left >= slot.left && pull.right <= 1280 - slot.right && pull.top >= slot.top - 1, `over the page: ${JSON.stringify(pull)} in ${JSON.stringify(slot)}`);
          assert.ok(Math.abs(pull.x - (slot.left + (1280 - slot.left - slot.right) / 2)) < 4, 'centred over the page');
          await ev(() => T.rtSetUi({ gesture: { kind: 'swipe', state: 'armed', progress: 1, direction: -1 } }));
          const back = (await ev(() => T.rtRect('.gesture.swipe.back')))!;
          assert.ok(back.left >= slot.left - 1 && back.left < slot.left + 80, `back: at the page's left (${back.left})`);
          await ev(() => T.rtSetUi({ gesture: { kind: 'swipe', state: 'pulling', progress: 0.6, direction: 1 } }));
          const forward = (await ev(() => T.rtRect('.gesture.swipe.forward')))!;
          // (Pulled part of the way: a look's own may still be coming in over the page's edge.)
          const half = ['arcadia', 'my-theme'].includes(id) ? 1 : forward.width / 2;
          assert.ok(forward.right <= 1280 - slot.right + half && forward.right > 1280 - slot.right - 80, `forward: at the page's right (${forward.right})`);
          // A page under its toolbar, or a split's pane: the badge over that one (host/overlay.ts says how far in it lies).
          const inset = (px: Record<string, number>) => ev((px) => { for (const [side, n] of Object.entries(px)) document.documentElement.style.setProperty(`--gesture-${side}`, `${n}px`); }, px);
          await inset({ left: 0, top: 60, right: 300, bottom: 200 });
          const beside = (await ev(() => T.rtRect('.gesture.swipe.forward')))!;
          assert.ok(Math.abs(beside.right - forward.right + 300) < 1.5 && Math.abs(beside.y - forward.y + 70) < 1.5, `forward, in a pane: at its right, half way down it ${JSON.stringify([forward, beside])}`);
          await ev(() => T.rtSetUi({ gesture: { kind: 'pull', state: 'armed', progress: 1 } }));
          const lower = (await ev(() => T.rtRect('.gesture.pull')))!;
          assert.ok(Math.abs(lower.x - pull.x + 150) < 1.5 && Math.abs(lower.top - pull.top - 60) < 1.5, `a pull, in a pane: at its top's middle ${JSON.stringify([pull, lower])}`);
          await inset({ left: 0, top: 0, right: 0, bottom: 0 });
          // (MS-DOS's are signs of its own letters: an arrow in brackets.)
          if ((id as string) === 'dos') assert.match((await ev(() => T.rtText('.gesture'))).join(''), /^\[[^\w\s]\]$/, 'a sign, no words');
          else assert.equal(await ev(() => T.rtCount('.gesture svg')), 1, 'an icon, no words');
          if ((id as string) !== 'dos') assert.equal((await ev(() => T.rtText('.gesture'))).join(''), '');
          await ev(() => T.rtSetUi({ gesture: null }));
          assert.equal(await ev(() => T.rtCount('.gesture')), 0);
        });

        await t.test('Margin\'s notices in the theme\'s notice part: the words and buttons it\'s given', async () => {
          await ev(() => T.rtSetUi({ notice: { id: 'not-responding#1', text: 'Margin isn’t responding on this page. Reload it to fix that.', actions: [{ id: 'later', label: 'Not Now' }, { id: 'reload', label: 'Reload', primary: true }] } }));
          assert.deepEqual(await ev(() => T.rtText('.notice .text, .notice button:not(.notice-close)')), ['Margin isn’t responding on this page. Reload it to fix that.', 'Not Now', 'Reload']);
          // (Past the first frame of its way in.)
          await page.waitForFunction(() => T.rtVisible('.notice'), undefined, { timeout: scaled(3000) });
          const reload = (await ev(() => T.rtBox('.notice button.primary')))!;
          await page.mouse.click(reload.x, reload.y);
          assert.equal(await ev(() => T.rtCount('.notice')), 0);
          assert.deepEqual((await ev(() => T.rtPerformedFull())).at(-1), ['notice', { id: 'not-responding#1', action: 'reload' }]);
          // Escape closes it, once nothing nearer takes the key.
          await ev(() => T.rtSetUi({ notice: { id: 'later#2', text: 'Hi.', actions: [] } }));
          await page.keyboard.press('Escape');
          assert.equal(await ev(() => T.rtCount('.notice')), 0, 'Escape');
          assert.deepEqual((await ev(() => T.rtPerformedFull())).at(-1), ['notice', { id: 'later#2', closed: true }]);
        });

        assert.deepEqual(seen.errors, []);
        assert.deepEqual(seen.requests, []);
      } finally {
        await browser.close();
      }
    });
  }
}

// A short notice reads as a sentence, not a word per line: at least 160 px wide and on one or two lines, in every
// built-in theme (ported from tests/e2e/themes.test.ts, "a short notice is drawn on a line or two, not a word per
// line", with the words that test's notice had).
const ALL_THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
for (const [name, engine] of ENGINES) {
  test(`a short notice is drawn on a line or two, at least 160 px wide, in every theme, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id, dir] of themesInScope(ALL_THEMES)) {
        await t.test(id, async () => {
          const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
          try {
            const page = await context.newPage();
            const errors: string[] = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await context.route('**/*', (route) => route.abort());
            await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
            await page.addScriptTag({ content: script });
            const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
            assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
            await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false }));
            await page.waitForFunction(() => T.rtLayouts().length > 0);
            await ev(() => T.rtSetUi({ notice: { id: 'tab-gone#1', text: 'That tab is no longer open.', actions: [] } }));
            await page.waitForFunction(() => T.rtVisible('.notice .text'), undefined, { timeout: scaled(3000) });
            // Measured once it's still (past the theme's way in).
            let box = await ev(() => T.rtRect('.notice'));
            for (let i = 0; i < 30; i++) {
              await page.waitForTimeout(100);
              const next = await ev(() => T.rtRect('.notice'));
              if (JSON.stringify(next) === JSON.stringify(box)) break;
              box = next;
            }
            const text = (await ev(() => T.rtRect('.notice .text')))!;
            const lineHeight = parseFloat((await ev(() => T.rtComputed('.notice .text', 'line-height')))!);
            const line = lineHeight || parseFloat((await ev(() => T.rtComputed('.notice .text', 'font-size')))!) * 1.2;
            const round = parseFloat((await ev(() => T.rtComputed('.notice .text', 'padding-top')))!) + parseFloat((await ev(() => T.rtComputed('.notice .text', 'padding-bottom')))!);
            const lines = Math.round((text.height - round) / line);
            assert.ok(box!.width >= 160, `${id}: ${Math.round(box!.width)} px wide`);
            assert.ok(lines >= 1 && lines <= 2, `${id}: ${lines} lines (${text.height} px of ${line} px lines)`);
            assert.deepEqual(errors, []);
          } finally {
            await context.close();
          }
        });
      }
    } finally {
      await browser.close();
    }
  });
}
