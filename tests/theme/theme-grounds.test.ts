// Each built-in theme's ground as Margin draws it while a space of that theme slides in over a space of another
// (ui/theme-grounds.ts), held to what the theme itself draws: its ground's colour, its dots, Liquid Glass's lights, in
// light and dark, for a space with no colour of its own and for two that have one; in real engines (Playwright's WebKit
// and Chromium, headless, every network request refused). And the slide itself (Margin.app's own window, a theme per
// space): from Arcadia to a space of Neubrutalism, Margin's layer draws Neubrutalism's ground under Arcadia's, which
// gives way to it; landed, it stays till that theme is drawn; another space asked for, it goes.
// (Tirth, 2026-12-09: the slide to a space of another theme went toward the theme on screen's idea of the space, not to
// the other theme's own colour and texture.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA, NEO, PIXEL, GLASS, MATERIAL } from './package.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
// Each theme: its package, and the variables its root draws its ground from (the colour, the dots, the lights).
const THEMES = [
  { id: 'arcadia', dir: ARCADIA, ground: '--frame', dots: null, lights: null },
  { id: 'neubrutalism', dir: NEO, ground: '--ground', dots: '--dots', lights: null },
  { id: 'pixel', dir: PIXEL, ground: '--ground', dots: '--dots', lights: null },
  { id: 'liquid-glass', dir: GLASS, ground: '--ground', dots: null, lights: ['--glow-a', '--glow-b', '--glow-c'] },
  { id: 'material', dir: MATERIAL, ground: '--sc', dots: null, lights: null },
] as const;
// No colour of its own (the theme's default), a calm one, a bright one far from the defaults.
const COLORS = ['', '#2a9d8f', '#e63946'];
const COLOR_IN = /(rgba?|color|oklab|oklch|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}\b/gi;

for (const [name, engine] of ENGINES) {
  test(`each built-in theme's ground as Margin draws it is the theme's own, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
    await page.route('**/*', (r) => r.abort());
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
    await page.addScriptTag({ content: script });
    const ev = <R, A = undefined>(fn: (a: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as any, arg) as Promise<R>;
    // A colour as sRGB bytes (each engine writes color-mix and oklch its own way).
    const rgba = (css: string) => ev((c) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const g = cv.getContext('2d', { willReadFrequently: true })!; g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data];
    }, css);
    const off = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    for (const theme of THEMES) {
      await t.test(theme.id, async () => {
        await ev(([p, id]) => T.loadBuiltin(p, id), [themeForPage(theme.dir), theme.id] as const);
        await ev(() => T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen' }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const front = (await ev(() => T.rtVmFull())).space as string;
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          for (const color of COLORS) {
            await ev(([s, c]) => { (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).color = c; T.rtChange('setBackground', s, null); }, [front, color] as const);
            const names = [theme.ground, ...(theme.dots ? [theme.dots] : []), ...(theme.lights ?? [])];
            const drawn = (await ev((n) => T.rtColorsOf(n), names))!;
            const ours = (await ev(([id, c, a]) => T.themeGround(id, c || null, a), [theme.id, color, scheme] as const))!;
            const at = `${scheme}, ${color || 'its default colour'}`;
            assert.ok(off(await rgba(drawn[theme.ground]), await rgba(ours.color)) <= 2, `${at}: the ground ${ours.color}, the theme's ${drawn[theme.ground]}`);
            if (theme.dots) {
              const dot = ours.texture?.match(COLOR_IN)?.[0] ?? '';
              assert.ok(off(await rgba(drawn[theme.dots]), await rgba(dot)) <= 2, `${at}: the dots ${dot}, the theme's ${drawn[theme.dots]}`);
            } else assert.equal(ours.texture, null, `${at}: no texture`);
            if (theme.lights) {
              const lights = ours.lights?.match(COLOR_IN) ?? [];
              assert.equal(lights.length, theme.lights.length, `${at}: its lights ${ours.lights}`);
              for (const [i, v] of theme.lights.entries()) assert.ok(off(await rgba(drawn[v]), await rgba(lights[i])) <= 2, `${at}: light ${v} ${lights[i]}, the theme's ${drawn[v]}`);
            } else assert.equal(ours.lights, null, `${at}: no lights`);
          }
        }
        await page.emulateMedia({ colorScheme: 'light' });
      });
    }

    await t.test('from Arcadia to a space of Neubrutalism: its ground under Arcadia\'s, which gives way; kept as it lands, gone with another space', async () => {
      await ev(([p, id]) => T.loadBuiltin(p, id), [themeForPage(ARCADIA), 'arcadia'] as const);
      await ev(() => T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', replies: { setSpace: { shown: null } }, platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true } } }));
      await page.waitForFunction(() => T.rtLayouts().length > 0);
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      const ids = await ev(() => [...(window as any).__rt.mock.state.spaces].map((s: any) => s.id as string));
      const front = (await ev(() => T.rtVmFull())).space as string;
      const next = ids[ids.indexOf(front) + 1];
      await ev(([s]) => { const sp = (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s); sp.color = '#2a9d8f'; sp.theme = 'neubrutalism'; T.rtChange('setBackground', s, null); }, [next] as const);
      const want = (await ev(() => T.themeGround('neubrutalism', '#2a9d8f', 'light')))!;
      const root = () => ev(() => { const r = (window as any).__rt.runtime.view.rootElement() as HTMLElement; return { p: r.style.getPropertyValue('--m-space-blend'), bg: r.hasAttribute('m-space-blend-background'), fg: r.style.getPropertyValue('--m-space-blend-fg') }; });
      // Held part of the way, the fingers resting.
      await ev(() => T.rtWheelPhase('began'));
      const blend = async () => Number((await root()).p || '0');
      for (let i = 0; i < 400 && await blend() < 0.4; i++) await ev(() => T.rtTrackpadRun('.margin-sidebar', [10]));
      assert.ok(await blend() >= 0.4, `came 0.4 of the way: ${await blend()}`);
      let r = await root();
      assert.equal(r.bg, true, `Arcadia's ground gives way to it (m-space-blend-background) ${JSON.stringify(r)}`);
      assert.equal(r.fg, want.vars['--m-fg'], 'its palette for what\'s drawn on it');
      let sets = (await ev(() => T.rtBackground())).sets as any[];
      assert.equal(sets.length, 1, `one set drawn ${JSON.stringify(sets)}`);
      assert.ok(off(await rgba(sets[0].underlay), await rgba(want.color)) <= 1, `Neubrutalism's ground under it: ${sets[0].underlay} (${want.color})`);
      assert.match(sets[0].texture, /radial-gradient/, 'and its dots');
      assert.equal(sets[0].setOpacity, '1', 'whole, under Arcadia\'s ground');
      // Let go past the way it commits: it lands on the space, Neubrutalism's ground kept, whole, Arcadia's given way.
      for (let i = 0; i < 400 && await blend() < 0.6; i++) await ev(() => T.rtTrackpadRun('.margin-sidebar', [10]));
      await ev(() => T.rtWheelPhase('ended'));
      await page.waitForFunction(([s]) => { const el = document.querySelector('.margin-sidebar')!; return (window as any).__rt.runtime.vm.space.id === s && !el.classList.contains('m-swiping') && !el.classList.contains('m-settling') && !document.querySelector('.m-swipe-ghost'); }, [next] as const, { timeout: scaled(3000) });
      r = await root();
      assert.deepEqual([r.p, r.bg], ['1', true], `landed: kept till its theme is drawn ${JSON.stringify(r)}`);
      sets = (await ev(() => T.rtBackground())).sets as any[];
      assert.ok(sets.length === 1 && off(await rgba(sets[0].underlay), await rgba(want.color)) <= 1, `its ground still drawn ${JSON.stringify(sets)}`);
      // Another space asked for (back): it goes, Arcadia's own again.
      await ev((s) => T.rtDispatch('space.switch', s), front);
      await page.waitForFunction(() => !(window as any).__rt.runtime.view.rootElement().hasAttribute('m-space-blend-appearance'), null, { timeout: scaled(3000) });
      assert.equal(((await ev(() => T.rtBackground())).sets as any[]).length, 0, 'nothing of it left');
    });
  });
}
