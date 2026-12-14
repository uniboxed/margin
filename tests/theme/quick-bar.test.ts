// Margin's own bar over a quick window (app/shared/ui/quick-bar.ts; docs/LINK-ROUTING.md "Margin's bar over the quick
// window") in all five built-in themes and Margin's own (a theme with no `quick-bar` part), in real engines
// (Playwright's WebKit and Chromium, headless, every network request refused), drawn from the core's bar as its panel's
// page gets it: the window's three buttons, the field with the profile and the host ("Copied" for a moment after a
// press), Open in ⟨space⟩ with its key, the menu of the other spaces and its rows; each button saying its `quickBar.*`;
// the bar as tall as the toolbar it covers; hover as the app says it (`[m-hover]`); light and dark. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL], ['default', ARCADIA]] as const;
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
            : { close: '.quick-close', min: '.quick-minimize', zoom: '.quick-zoom', field: '.quick-field', open: '.quick-open', more: '.quick-more', item: '.quick-menu-item' };
          const read = await ev(({ s, root: r, bar: b }) => {
            const q = (x: string) => document.querySelector(`m-quick-bar ${x}`) as HTMLElement | null;
            const box = (x: string) => { const el = q(x); const rc = el?.getBoundingClientRect(); return rc ? { x: rc.x, y: rc.y, w: rc.width, h: rc.height } : null; };
            return {
              root: !!q(r), bar: box(b), close: box(s.close), min: box(s.min), zoom: box(s.zoom), field: q(s.field)?.textContent?.trim(), open: q(s.open)?.textContent?.replace(/\s+/g, ' ').trim(),
              more: !!q(s.more), labels: [s.close, s.min, s.zoom].map((x) => q(x)?.getAttribute('aria-label')),
              barColor: getComputedStyle(q(b)!).backgroundColor, fieldColor: getComputedStyle(q(s.field)!).color,
            };
          }, { s: sel, root, bar });
          assert.ok(read.root, 'the theme\'s part drawn');
          assert.equal(Math.round(read.bar!.h), 52, 'as tall as the toolbar it covers');
          assert.equal(Math.round(read.bar!.y), 0);
          for (const b of [read.close, read.min, read.zoom]) assert.ok(b && b.w >= 10 && b.w <= 16 && b.x < 100, `the window's buttons at its left: ${JSON.stringify(b)}`);
          assert.deepEqual(read.labels, ['Close', 'Minimize', 'Full Screen']);
          assert.equal(read.field, 'Work Profile · news.example', 'its profile and host');
          assert.equal(read.open, 'Open in Home ⌘O');
          assert.ok(read.more, 'the other spaces\' menu');
          assert.notEqual(read.barColor, 'rgba(0, 0, 0, 0)', 'a bar of its own, never see-through over the toolbar');
          // Its buttons, each its own request.
          const click = (x: string) => page.click(`m-quick-bar ${x}`);
          await click(sel.close); await click(sel.min); await click(sel.zoom); await click(sel.open);
          assert.deepEqual(await ev(() => (window as any).performed), [['quickBar.close', null], ['quickBar.minimize', null], ['quickBar.zoom', null], ['quickBar.open', null]]);
          // Its field: the link copied, "Copied" until its moment is over.
          await click(sel.field);
          assert.equal(await ev((s) => document.querySelector(`m-quick-bar ${s}`)?.textContent?.trim(), sel.field), 'Copied');
          assert.deepEqual((await ev(() => (window as any).performed)).at(-1), ['quickBar.copy', null]);
          await ev(() => { (window as any).copiedTimer.fn(); });
          assert.equal(await ev((s) => document.querySelector(`m-quick-bar ${s}`)?.textContent?.trim(), sel.field), 'Work Profile · news.example');
          // The menu of the other spaces: room asked for it, a row each, one picked: Open in that space, the menu gone.
          await click(sel.more);
          assert.deepEqual(await ev((s) => [...document.querySelectorAll(`m-quick-bar ${s}`)].map((e) => e.textContent!.trim()), sel.item), ['💼 Work', 'Play']);
          assert.ok((await ev(() => (window as any).sizes)).at(-1) > 52, 'room for the menu asked');
          await page.setViewportSize({ width: 1185, height: 160 });
          await page.click(`m-quick-bar ${sel.item}:nth-of-type(2)`);
          assert.deepEqual((await ev(() => (window as any).performed)).at(-1), ['quickBar.open', { spaceId: 'play' }]);
          assert.equal(await ev((s) => document.querySelectorAll(`m-quick-bar ${s}`).length, sel.item), 0, 'the menu closed');
          assert.equal((await ev(() => (window as any).sizes)).at(-1), 52, 'back to the bar alone');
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
