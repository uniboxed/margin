// A space's own light or dark set in Edit Theme Color before any colour is picked (2026-12-08, Tirth: "not able to
// edit theme to light/dark mode"), in every built-in theme (in scope), WebKit and Chromium: Light or Dark pressed in
// the theme's own picker (the kit's example) or Margin's panel (Arcadia) on a space with no
// background is saved (`renameSpace` with a light or dark alone: the space's appearance, which Margin.app's web view
// takes: margin-core `space_appearance`), draws no background (no `m-background`, the theme's own ground), and the
// picker opened again shows it; Automatic then clears it. Before, a background with no colour and no picture read as
// none, so the press saved nothing and the theme never changed. The rule: extension/shared/space-background.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, ARCADIA, EXAMPLE, themesInScope } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const W = 1280, H = 800;
const script = harnessScript();
const THEMES = themesInScope([
  ['arcadia', ARCADIA, []], ['my-theme', EXAMPLE, []],
] as const);
const LOOKS = ['auto', 'light', 'dark'] as const;

for (const [engineName, engine] of ENGINES) {
  test(`a space's light or dark with no colour, in ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: W, height: H } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      const ev = <A, R>(fn: (a: A) => R, a?: A) => page.evaluate(fn as any, a) as Promise<Awaited<R>>;
      const backgrounds = async () => (await ev(() => T.rtSent())).filter(([type, p]) => type === 'renameSpace' && 'background' in p).map(([, p]) => p);
      const apply = async () => { const last = (await backgrounds()).at(-1); if (last) await ev((x) => T.rtChange('setBackground', x.spaceId, x.background), last); };
      const open = async () => {
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        await page.waitForFunction(() => T.rtPanel().open, null, { timeout: scaled(3000) });
      };
      // The appearance buttons, as drawn: the theme's own (Margin's label as each one's title) or Margin's panel's.
      const looks = async () => {
        const p = (await ev(() => T.rtPicker())) as any;
        if (!p.themed) return p.appearance.map((a: any) => ({ value: a.value, checked: a.checked, x: a.x + a.width / 2, y: a.y + a.height / 2 }));
        return ev((labels) => labels.map((label, i) => {
          const b = document.querySelector(`m-picker [role="radio"][title="${label}"]`);
          if (!b) return null;
          const r = b.getBoundingClientRect();
          return { value: ['auto', 'light', 'dark'][i], checked: b.getAttribute('aria-checked') === 'true', x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }), ['Automatic appearance', 'Light appearance', 'Dark appearance']);
      };
      const press = async (look: (typeof LOOKS)[number]) => {
        const b = (await looks()).find((l: any) => l?.value === look);
        assert.ok(b, `the ${look} button drawn`);
        await page.mouse.click(b.x, b.y);
      };
      const root = () => ev(() => { const r = __rt.runtime!.view.rootElement()!; return { background: r.hasAttribute('m-background'), appearance: r.getAttribute('m-appearance') }; });

      for (const [id, dir, fonts] of THEMES) {
        await t.test(`${id}: Dark then Light with no colour: saved, nothing drawn, shown again; Automatic clears it`, async () => {
          assert.equal((await page.evaluate(([p, i, f]) => T.loadBuiltin(p, i, [...f]), [themeForPage(dir), id, fonts] as const)).ok, true);
          await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen' }));
          await page.waitForFunction(() => T.rtLayouts().length > 0);
          assert.equal(await ev(() => __rt.runtime!.vm!.space.background ?? null), null, 'the space starts with no background');
          await open();
          assert.deepEqual((await looks()).map((l: any) => l?.checked), [true, false, false], 'Automatic to start');

          await press('dark');
          const dark = (await backgrounds()).at(-1);
          assert.ok(dark, `${id}: Dark with no colour is saved (it was dropped: nothing sent)`);
          assert.deepEqual([dark.spaceId, dark.background.colors, dark.background.appearance], ['personal', [], 'dark']);
          await apply();
          // (Liquid Glass's own ground is Margin's to draw, its silk (ui/ground-art.ts): in the light or dark asked for.)
          assert.deepEqual(await root(), String(id) === 'liquid-glass' ? { background: true, appearance: 'dark' } : { background: false, appearance: null }, 'no background drawn: the theme\'s own ground');
          assert.deepEqual((await looks()).map((l: any) => l?.checked), [false, false, true], 'Dark shown in the picker');

          // (Opened again, what's saved kept (Escape would put back what it had): what the state has.)
          await open();
          assert.deepEqual((await looks()).map((l: any) => l?.checked), [false, false, true], 'opened again: Dark, from the state');

          await press('light');
          assert.equal((await backgrounds()).at(-1).background.appearance, 'light', 'Light the same way');
          await apply();
          await press('auto');
          assert.equal((await backgrounds()).at(-1).background, null, 'Automatic with no colour: none again (the system\'s)');
          await apply();
          assert.equal(await ev(() => __rt.runtime!.vm!.space.background ?? null), null);
          assert.deepEqual(errors, []);
        });
      }
    } finally {
      await browser.close();
    }
  });

  test(`a space's light or dark with no colour, or its theme's own, is the one the look for the app's windows has, in ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: W, height: H }, colorScheme: 'light', reducedMotion: 'reduce' });
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      assert.equal((await page.evaluate(([p]) => T.loadBuiltin(p, 'ubuntu', []), [themeForPage(themeDir('ubuntu'))] as const)).ok, true);
      await page.evaluate(() => { T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen' }); });
      await page.waitForFunction(() => T.rtLayouts().length > 0);
      // (What's said of the space and its theme; the look then, and whether it's told again for it.)
      const told = (background: object | null, scheme: string | null) => page.evaluate(([b, s]) => {
        const { host, runtime } = (window as any).__rt, state = host.getState(), id = runtime.vm.space.id, before = runtime.ownLookKey();
        host.platform = { ...host.platform, features: { ...host.platform?.features, themeScheme: true } };
        host.setState({ ...state, settings: { ...state.settings, themes: s ? { ubuntu: { marginScheme: s } } : {} }, spaces: state.spaces.map((x: any) => (x.id === id ? { ...x, background: b, theme: 'ubuntu' } : x)) });
        return new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done([runtime.ownLook()?.mode, runtime.ownLookKey() !== before]))); });
      }, [background, scheme] as const);
      assert.deepEqual(await told({ colors: [], appearance: 'dark' }, null), ['dark', true], 'a space\'s Dark, nothing drawn');
      assert.deepEqual(await told({ colors: [], appearance: 'light' }, null), ['light', true]);
      assert.deepEqual(await told(null, 'dark'), ['dark', true], 'its theme\'s own');
      assert.deepEqual(await told({ colors: [], appearance: 'light' }, 'dark'), ['light', true], 'the space\'s over it');
      assert.deepEqual(await told(null, null), [null, true], 'neither: as the Mac is');
    } finally { await browser.close(); }
  });
}
