// Margin's own bar over a quick window (app/shared/ui/quick-bar.ts; docs/LINK-ROUTING.md "Margin's bar over the quick
// window") in all five built-in themes and Margin's own (a theme with no `quick-bar` part), in real engines
// (Playwright's WebKit and Chromium, headless, every network request refused), drawn from the core's bar as its panel's
// page gets it: the window's three buttons, the field with the profile and the host ("Copied" for a moment after a
// press), Open in ⟨space⟩ with its key, the menu of the other spaces and its rows (Arcadia's: every space, its own first,
// typed in: the keys asked for while it's open); its space's colour and background; each button saying its `quickBar.*`;
// the bar as tall as the toolbar it covers; hover as the app says it (`[m-hover]`); light and dark. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { ARCADIA_LOOKS } from '../../app/shared/ui/themes/packages.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE], ['default', ARCADIA]] as const;
const bundle = buildSync({
  stdin: {
    contents: `import { createQuickBar } from './quick-bar.ts'; import { loadTheme } from './theme-loader.ts';
globalThis.QB = { createQuickBar, loadTheme };`,
    resolveDir: fileURLToPath(new URL('../../app/shared/ui/', import.meta.url)), sourcefile: 'entry.ts', loader: 'ts',
  },
  bundle: true, format: 'iife', write: false, target: 'es2022', logLevel: 'silent',
}).outputFiles[0].text;

const BAR = {
  quickId: 'quick-1', browser: 'safari', profile: 's-work', host: 'news.example', url: 'https://news.example/story', title: 'A story',
  space: 'home', spaceName: 'Home', key: '⌘O', actions: ['close', 'minimize', 'zoom', 'copy', 'open'],
  spaces: [{ id: 'work', name: 'Work', emoji: '💼', color: '#08f' }, { id: 'play', name: 'Play', emoji: '', color: '' }],
};
const PROFILES = { names: { safari: { 's-work': 'Work Profile' } }, fallback: { safari: 's-default' } };

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${id === 'default' ? 'Margin\'s own quick bar (a theme with no part)' : id}: the quick window's bar in ${name}, ${scheme}`, { skip: absent(engine) }, async () => {
        const browser = await engine.launch({ headless: true });
        try {
          const context = await browser.newContext({ viewport: { width: 1185, height: 52 }, colorScheme: scheme });
          await context.route('**/*', (route) => route.abort());
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (e) => errors.push(e.message));
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
          await page.addScriptTag({ content: bundle });
          const pkg = themeForPage(dir);
          if (id === 'default') pkg.html = pkg.html.replace(/<template m-part="quick-bar">[\s\S]*?<\/template>/, '');
          // (Arcadia's menu, and its looks', has Arc's search field: every space, the one it opens in first.)
          const searches = pkg.html.includes('m-input="quick-space"');
          const loaded = await page.evaluate(async (p) => {
            const w = window as any;
            const files = Object.fromEntries(Object.entries(p.files as Record<string, string>).map(([k, v]) => [k, Uint8Array.from(atob(v), (c) => c.charCodeAt(0))]));
            const theme = await w.QB.loadTheme({ ...p, files });
            if (!theme.ok) return { ok: false, errors: theme.report?.errors ?? [] };
            w.performed = [];
            w.sizes = [];
            w.bar = w.QB.createQuickBar({
              doc: document,
              theme: { template: theme.template, sheets: [theme.sheet, theme.settingsSheet] },
              perform: (n: string, a: unknown) => w.performed.push([n, a ?? null]),
              resize: (h: number) => w.sizes.push(h),
              keys: (on: boolean) => (w.keys ??= []).push(on),
              setTimer: (fn: () => void, ms: number) => { w.copiedTimer = { fn, ms }; },
            });
            return { ok: true, removed: (theme.report?.removed ?? []).filter((r: any) => String(r.where ?? r.at ?? '').includes('quick') || String(r.what ?? '').includes('quick')) };
          }, pkg);
          assert.equal(loaded.ok, true, JSON.stringify(loaded));
          assert.deepEqual((loaded as any).removed, [], 'nothing of the part dropped by the sanitizer');
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          assert.equal(await ev(() => document.querySelectorAll('m-quick-bar button').length), 0, 'no bar: nothing drawn');
          await ev(({ b, p }) => { (window as any).bar.names(p); (window as any).bar.height(52); (window as any).bar.show(b); }, { b: BAR, p: PROFILES });
          assert.deepEqual(await ev(() => {
            const button = document.querySelector('m-quick-bar button')!;
            const style = document.createElement('style');
            style.textContent = 'm-quick-bar button { transition: background-color 2s 1s !important }';
            document.head.append(style);
            const timing = () => getComputedStyle(button).transitionDelay;
            const before = timing();
            (window as any).bar.instantHighlights(true);
            const instant = timing();
            (window as any).bar.instantHighlights(false);
            const after = timing();
            style.remove();
            return [before, instant, after, button.isConnected];
          }), ['1s', '0s', '1s', true], 'change the timing on the live bar without replacing its buttons');
          const root = id === 'default' ? '.qb-root' : '.quick-bar-root';
          const bar = id === 'default' ? '.qb-bar' : '.quick-bar';
          const sel = id === 'default'
            ? { close: '.qb-close', min: '.qb-min', zoom: '.qb-zoom', field: '.qb-field', open: '.qb-open', more: '.qb-more', item: '.qb-menu-item' }
            : { close: '.quick-close', min: '.quick-minimize', zoom: '.quick-zoom', field: '.quick-field', open: '.quick-open', more: '.quick-bar .quick-more', item: '.quick-menu-item' };
          const read = await ev(({ s, root: r, bar: b }) => {
            const q = (x: string) => document.querySelector(`m-quick-bar ${x}`) as HTMLElement | null;
            const box = (x: string) => { const el = q(x); const rc = el?.getBoundingClientRect(); return rc ? { x: rc.x, y: rc.y, w: rc.width, h: rc.height } : null; };
            return {
              root: !!q(r), bar: box(b), close: box(s.close), min: box(s.min), zoom: box(s.zoom), field: q(s.field)?.textContent?.replace(/\s+/g, ' ').trim(), open: q(s.open)?.textContent?.replace(/\s+/g, ' ').trim(),
              more: !!q(s.more), labels: [s.close, s.min, s.zoom].map((x) => q(x)?.getAttribute('aria-label')),
              barColor: getComputedStyle(q(b)!).backgroundColor, fieldColor: getComputedStyle(q(s.field)!).color,
            };
          }, { s: sel, root, bar });
          assert.ok(read.root, 'the theme\'s part drawn');
          assert.equal(Math.round(read.bar!.h), 52, 'as tall as the toolbar it covers');
          assert.equal(Math.round(read.bar!.y), 0);
          // (Together at one end: the left as on the Mac, or the right where the system a theme is drawn after has them there.
          // NeXTSTEP's are at both: miniaturize at the left, close at the right.)
          const lights = [read.close, read.min, read.zoom], from = read.bar!.x + read.bar!.w;
          for (const b of lights) assert.ok(b && b.w >= 10 && b.w <= 48, `the window's buttons to press: ${JSON.stringify(b)}`);
          assert.ok(lights.every((b) => b!.x < 100) || lights.every((b) => ((id as string) === 'nextstep' && b === read.min ? b!.x < 100 : b!.x > from - 130) && b!.x + b!.w <= from), `the window's buttons at one end: ${JSON.stringify(lights)}`);
          assert.deepEqual(read.labels, ['Close', 'Minimize', 'Full Screen']);
          // (Arcadia's: its profile a pill of its own, the host in the middle.)
          const said = searches ? 'Work Profilenews.example' : 'Work Profile · news.example';
          assert.equal(read.field, said, 'its profile and host');
          assert.equal(read.open, 'Open in Home ⌘O');
          // Its sign: the link, the tick only once it's copied.
          const tick = await ev(() => [...document.querySelectorAll('m-quick-bar .quick-copy :is(.k-off, .k-copied, .copy-check)')].filter((s) => {
            const shown = (x: Element) => { const c = getComputedStyle(x); return c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) > 0; };
            return shown(s) && [...s.querySelectorAll('path')].some(shown);
          }).map((s) => s.outerHTML));
          assert.deepEqual(tick, [], 'nothing copied yet: no tick');
          assert.ok(read.more, 'the other spaces\' menu');
          assert.notEqual(read.barColor, 'rgba(0, 0, 0, 0)', 'a bar of its own, never see-through over the toolbar');
          // Its buttons, each its own request.
          const click = (x: string) => page.click(`m-quick-bar ${x}`);
          await click(sel.close); await click(sel.min); await click(sel.zoom); await click(sel.open);
          assert.deepEqual(await ev(() => (window as any).performed), [['quickBar.close', null], ['quickBar.minimize', null], ['quickBar.zoom', null], ['quickBar.open', null]]);
          // Its field: the link copied, "Copied" until its moment is over.
          await click(sel.field);
          const field = () => ev((s) => document.querySelector(`m-quick-bar ${s}`)?.textContent?.replace(/\s+/g, ' ').trim(), sel.field);
          assert.equal(await field(), searches ? 'Work ProfileCopied' : 'Copied');
          assert.deepEqual((await ev(() => (window as any).performed)).at(-1), ['quickBar.copy', null]);
          // (Its sign, where the theme draws a tick there: in the link's place for that moment.)
          const sign = await ev(async () => {
            const at = (e: Element) => { const c = getComputedStyle(e); return c.display === 'none' || c.visibility === 'hidden' ? 0 : Number(c.opacity); };
            const seen = (s: Element) => at(s) * Math.max(0, ...[...s.querySelectorAll('path, g')].map(at));
            const signs = [...document.querySelectorAll('m-quick-bar .quick-copy svg')], tick = signs.find((s) => s.matches('.k-copied, .copy-check'));
            if (!tick) return 'none drawn';
            for (let i = 0; i < 240; i++) {
              if (seen(tick) > 0.8 && signs.every((s) => s === tick || seen(s) < 0.2)) return 'ticked';
              await new Promise((r) => requestAnimationFrame(r));
            }
            return signs.map((s) => `${s === tick ? 'tick' : 'link'} ${seen(s)}`).join(', ');
          });
          assert.ok(['ticked', 'none drawn'].includes(sign), `copied: the tick in the link's place: ${sign}`);
          await ev(() => { (window as any).copiedTimer.fn(); });
          assert.equal(await field(), said);
          // A press on it that moved its window is no click; the next one is.
          const copies = () => ev(() => (window as any).performed.filter((p: any) => p[0] === 'quickBar.copy').length);
          const before = await copies();
          const at = (await page.locator(`m-quick-bar ${sel.field}`).boundingBox())!;
          await page.mouse.move(at.x + 40, at.y + at.height / 2);
          await page.mouse.down();
          await ev(() => (window as any).bar.dragged());
          await page.mouse.up();
          assert.equal(await copies(), before, 'dragged by its field: nothing copied');
          await click(sel.field);
          assert.equal(await copies(), before + 1);
          await ev(() => { (window as any).copiedTimer.fn(); });
          // The menu of the other spaces: room asked for it, a row each, one picked: Open in that space, the menu gone.
          await click(sel.more);
          assert.deepEqual(await ev((s) => [...document.querySelectorAll(`m-quick-bar ${s}`)].map((e) => e.textContent!.trim()), sel.item), searches ? ['Home', '💼Work', 'Play'] : ['💼 Work', 'Play']);
          assert.deepEqual(await ev(() => (window as any).keys ?? []), searches ? [true] : [], 'the keys asked for its field alone');
          assert.ok((await ev(() => (window as any).sizes)).at(-1) > 52, 'room for the menu asked');
          await page.setViewportSize({ width: 1185, height: searches ? 260 : 160 });
          // (Clear of the window's own buttons, at any width of its window.)
          for (const width of [420, 560, 1185]) {
            await page.setViewportSize({ width, height: searches ? 260 : 160 });
            assert.deepEqual(await ev((s) => {
              const menu = document.querySelector(`m-quick-bar ${s.item}`)!.closest('.quick-bar-menu, .qb-menu')!.getBoundingClientRect();
              return [s.close, s.min, s.zoom].filter((x) => { const r = document.querySelector(`m-quick-bar ${x}`)!.getBoundingClientRect(); return r.x < menu.right && r.right > menu.x && r.y < menu.bottom && r.bottom > menu.y; });
            }, sel), [], `${width}: the menu over the window's buttons`);
          }
          if (searches) {
            // Typed in: those that match, the first chosen; the arrows move it round; Esc closes, the keys given back.
            const rows = () => ev((s) => [...document.querySelectorAll(`m-quick-bar ${s}`)].map((e) => `${e.querySelector('.quick-label')!.textContent}${e.classList.contains('chosen') ? '*' : ''}`), sel.item);
            assert.deepEqual(await rows(), ['Home*', 'Work', 'Play']);
            await page.keyboard.type('o');
            assert.deepEqual(await rows(), ['Home*', 'Work'], 'any part of a name');
            await page.keyboard.press('ArrowDown');
            assert.deepEqual(await rows(), ['Home', 'Work*']);
            await page.keyboard.press('ArrowDown');
            assert.deepEqual(await rows(), ['Home*', 'Work']);
            await page.keyboard.type('zz');
            assert.equal(await ev(() => document.querySelector('m-quick-bar .quick-none')?.textContent), 'No Spaces');
            await page.keyboard.press('Enter');
            assert.equal((await ev(() => (window as any).performed)).at(-1)[0], 'quickBar.copy', 'none to open it in: nothing');
            await page.keyboard.press('Escape');
            assert.deepEqual([(await rows()).length, await ev(() => (window as any).keys)], [0, [true, false]]);
            // Return opens it in the one chosen.
            await click(sel.more);
            assert.deepEqual(await rows(), ['Home*', 'Work', 'Play'], 'nothing typed left');
            await page.keyboard.type('w');
            await page.keyboard.press('Enter');
            assert.deepEqual((await ev(() => (window as any).performed)).at(-1), ['quickBar.open', { spaceId: 'work' }]);
            await click(sel.more);
            const play = (await page.locator(`m-quick-bar ${sel.item}`).nth(2).boundingBox())!;
            await ev(({ x, y }) => (window as any).bar.hoverAt(x, y), { x: play.x + 60, y: play.y + play.height / 2 });
            assert.deepEqual(await rows(), ['Home', 'Work', 'Play*'], 'the pointer chooses too');
          }
          await page.click(`m-quick-bar ${sel.item}:nth-of-type(${searches ? 3 : 2})`);
          assert.deepEqual((await ev(() => (window as any).performed)).at(-1), ['quickBar.open', { spaceId: 'play' }]);
          assert.equal(await ev((s) => document.querySelectorAll(`m-quick-bar ${s}`).length, sel.item), 0, 'the menu closed');
          assert.equal((await ev(() => (window as any).sizes)).at(-1), 52, 'back to the bar alone');
          // Its space's own look: its colour, and its background drawn on the bar in its light or dark.
          if (searches) {
            const look = () => ev(() => {
              const root = document.querySelector('m-quick-bar .quick-bar-root') as HTMLElement, el = root.querySelector('.quick-bar')!;
              return [root.style.getPropertyValue('--space-color'), root.hasAttribute('m-background'), root.getAttribute('m-appearance'), !!root.style.getPropertyValue('--m-fg'), el.querySelectorAll('margin-background').length];
            });
            assert.deepEqual(await look(), ['', false, null, false, 0], 'a space with no colour: the theme\'s own');
            for (const appearance of ['light', 'dark']) {
              await ev((b) => (window as any).bar.show(b), { ...BAR, color: '#fdcb6e', background: { colors: ['#fdcb6e'], intensity: 0.5, appearance } });
              assert.deepEqual(await look(), ['#fdcb6e', true, appearance, true, 1]);
              assert.equal(await ev(() => getComputedStyle(document.querySelector('m-quick-bar .quick-bar-root')!).colorScheme), appearance);
            }
            await ev((b) => (window as any).bar.show(b), BAR);
            assert.deepEqual(await look(), ['', false, null, false, 0], 'gone with it');
          }
          // Hover as the app says it: the button under the pointer marked, none once it left.
          const c = read.close!;
          await ev(({ x, y }) => (window as any).bar.hoverAt(x, y), { x: c.x + c.w / 2, y: c.y + c.h / 2 });
          assert.equal(await ev((s) => document.querySelector(`m-quick-bar ${s}`)?.hasAttribute('m-hover'), sel.close), true);
          await ev(() => (window as any).bar.pressOutside());
          assert.equal(await ev(() => document.querySelectorAll('[m-hover]').length), 0);
          await ev(b => (window as any).bar.show({ ...b, spaces: Array.from({ length: 16 }, (_, i) => ({ id: String(i), name: 'Space ' + i })) }), BAR);
          await click(sel.more);
          const rows = page.locator('m-quick-bar ' + sel.item);
          await rows.first().evaluate(el => {
            const r = el.getBoundingClientRect();
            (window as any).bar.hoverAt(r.left + r.width / 2, r.top + r.height / 2);
          });
          assert.equal(await rows.first().getAttribute('m-hover'), '');
          const distance = await rows.first().evaluate(el => {
            const list = el.parentElement!;
            list.scrollTop = el.nextElementSibling!.getBoundingClientRect().top - el.getBoundingClientRect().top;
            return list.scrollTop;
          });
          assert.ok(distance > 0, 'a long menu scrolls down one row');
          await page.waitForFunction(s => document.querySelectorAll('m-quick-bar ' + s)[1]?.hasAttribute('m-hover'), sel.item);
          assert.equal(await rows.first().getAttribute('m-hover'), null);
          await ev(() => (window as any).bar.focus(false));
          assert.equal(await ev(() => document.querySelectorAll('[m-hover]').length), 0);
          // Gone: nothing drawn.
          await ev(() => (window as any).bar.show(null));
          assert.equal(await ev(() => document.querySelectorAll('m-quick-bar button').length), 0);
          assert.deepEqual(errors, []);
        } finally {
          await browser.close();
        }
      });
    }
  }
}
