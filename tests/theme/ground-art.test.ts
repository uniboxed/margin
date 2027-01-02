// The silk under Liquid Glass (app/shared/ui/ground-art.ts), which Margin draws in its background layer: the one description
// gives the same picture three ways (the page's SVG, the canvas of the strip above the window, the colour it's said to have
// at a point); it's there for a space with no background, in the colours picked for one that has them, never over a picture,
// gone with the theme's "Plain color"; under the Library's cards and the pages of Margin's own; and a slide from one space to
// the next goes from the one's to the other's. In both engines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage } from './package.ts';
import type { Harness } from './harness.ts';
import { hexToRgb, oklchOf } from '../../app/shared/ui/color.ts';
import { untilOr } from '../support/wait.ts';

declare const T: Harness;
const script = harnessScript();
const hue = (hex: string) => oklchOf(hexToRgb(hex)!)[2], chroma = (hex: string) => oklchOf(hexToRgb(hex)!)[1];
const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`the silk under Liquid Glass, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1, colorScheme: 'light' });
    await page.route('**/*', (r) => (r.request().url().startsWith('data:') ? r.continue() : r.abort()));
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
    await page.addScriptTag({ content: script });
    await page.evaluate((p) => T.loadBuiltin(p, 'liquid-glass'), themeForPage(themeDir('liquid-glass')));
    const mount = (settings: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => page.evaluate(([s, m]) => {
      T.mountRuntime({ width: innerWidth, height: innerHeight, container: 'document', mode: 'fullscreen', settings: s, ...m } as never);
    }, [settings, more] as const).then(() => page.waitForFunction(() => T.rtLayouts().length > 0));
    const sets = async () => (await page.evaluate(() => T.rtBackground())).sets as { art: string[], setOpacity: string, sliding: boolean, texture: string, textureOpacity: string, picture: string, entering: boolean }[];
    const at = (i: number) => page.evaluate((n) => (window as any).__rt.mock.state.spaces[n].id as string, i);
    const front = () => page.evaluate(() => T.rtVmFull().space as unknown as string);

    await t.test('one picture, however it\'s drawn: the page\'s, the strip\'s, and what it\'s said to be at a point', async () => {
      for (const [w, h] of [[1512, 982], [900, 700], [1000, 400]] as const) for (const appearance of ['light', 'dark'] as const) for (const right of [false, true]) {
        const points: [number, number][] = [];
        for (let y = -30; y < h; y += 37) for (let x = 11; x < w; x += 61) points.push([x, y]);
        const got = await page.evaluate(([a, ww, hh, r, p]) => T.artDrawn({ colors: ['#6c5ce7'], much: 1, right: r }, a, ww, hh, 34, p), [appearance, w, h, right, points] as const);
        const off = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
        const where = `${w}×${h}, ${appearance}${right ? ', the sidebar on the right' : ''}`;
        const both = got.filter((g) => g.page), same = both.filter((g) => off(g.page!, g.strip) <= 5).length;
        assert.ok(same >= both.length * 0.97, `${where}: the strip carries the page's on: ${same} of ${both.length}`);
        // (Beside a fold's lit edge and in its shadow the point itself isn't told: the plain of each fold is. A flat window has the more edges.)
        const told = got.filter((g) => off(g.strip, g.said) <= (appearance === 'light' ? 14 : 22)).length;
        assert.ok(told >= got.length * (h < 500 ? 0.8 : 0.85), `${where}: as it's said to be: ${told} of ${got.length}`);
      }
    });

    await t.test('a space with none has it in its own colour; one with colours picked, in those, its texture over it; a picture stays the picture', async () => {
      await mount({}, { appWindow: true, pictures: true });
      const id = await front();
      let [set, ...more] = await sets();
      assert.deepEqual([set.art.length, more.length, set.setOpacity], [7, 0, ''], 'seven folds, whole');
      assert.equal(await page.evaluate(() => (window as any).__rt.runtime.view.rootElement().hasAttribute('m-background')), true, 'the theme\'s own ground is clear over it');
      const color = await page.evaluate((s) => (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).color as string, id);
      assert.ok(set.art.some((c) => turn(hue(c), hue(color)) < 12), `a fold in ${color}: ${set.art}`);
      const own = set.art;
      const pick = (bg: unknown) => page.evaluate(([s, b]) => { T.rtChange('setBackground', s as string, b as never); }, [id, bg] as const);
      const PICKED = ['#e23b3b', '#2f9e44', '#1c7ed6'];
      await pick({ colors: PICKED, intensity: 0.5, texture: 'tweed', amount: 0.5, appearance: 'light' });
      [set] = (await sets()).slice(-1);
      for (const c of PICKED) assert.ok(set.art.some((f) => turn(hue(f), hue(c)) < 12), `a fold in ${c}: ${set.art}`);
      assert.ok(set.texture.includes('url(') && Number(set.textureOpacity) > 0, 'its weave over it');
      const strong = async (intensity: number) => { await pick({ colors: PICKED, intensity, texture: 'grain', amount: 0, appearance: 'light' }); const a = (await sets()).at(-1)!.art; return a.reduce((s, c) => s + chroma(c), 0) / a.length; };
      const [faint, half, full] = [await strong(0), await strong(0.5), await strong(1)];
      assert.ok(faint < half * 0.7 && full > half * 1.15, `as strong as they're picked: ${[faint, half, full]}`);
      // (A grey picked: folds with no colour, not a neighbour of one.)
      await pick({ colors: ['#808080'], intensity: 0.5, texture: 'grain', amount: 0, appearance: 'light' });
      assert.ok((await sets()).at(-1)!.art.every((c) => chroma(c) < 0.01), 'grey stays grey');
      await pick({ colors: ['#e23b3b'], intensity: 0.5, texture: 'grain', amount: 0, appearance: 'light', image: { id: 'a'.repeat(64), fit: 'cover', focus: [0.5, 0.5] } });
      assert.deepEqual((await sets()).at(-1)!.art, [], 'a picture: no folds over it');
      await pick(null);
      assert.ok(await untilOr(async () => (await sets()).length === 1, { timeout: 3000 }));
      assert.deepEqual((await sets())[0].art, own, 'its own again');
      // The strip above the window goes on with it.
      const top = (await page.evaluate(() => T.rtTopGround(34, 8, null))) as { textures: { url: string, side: number }[] };
      assert.equal(top.textures.filter((x) => x.side === 0 && x.url.startsWith('data:image/png')).length, 1, 'drawn there too');
    });

    await t.test('"Plain color" in the theme\'s page: none, the theme\'s own ground', async () => {
      await mount({ themes: { 'liquid-glass': { marginLights: 'off' } } });
      assert.deepEqual(await sets(), []);
      assert.equal(await page.evaluate(() => (window as any).__rt.runtime.view.rootElement().hasAttribute('m-background')), false);
    });

    await t.test('under the Library\'s cards each space\'s own, and across the window behind them', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mount();
      await page.evaluate(async () => { T.rtDispatch('library.open'); T.rtDispatch('library.section', 'spaces'); });
      await page.locator('.lib-card').first().waitFor();
      const grounded = () => page.evaluate(() => ({ cards: document.querySelectorAll('.lib-card').length, on: document.querySelectorAll('.lib-card[m-grounded]').length, silk: document.querySelectorAll('.lib-silk[m-grounded]').length, colors: new Set([...document.querySelectorAll<HTMLElement>('.lib-card')].map((c) => c.style.getPropertyValue('--m-bg'))).size }));
      assert.ok(await untilOr(async () => { const g = await grounded(); return g.on === g.cards && g.silk === 1; }, { timeout: 3000 }), JSON.stringify(await grounded()));
      const g = await grounded();
      assert.equal(g.colors, g.cards, 'each in its own colour');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    });

    await t.test('sliding to the next space, its folds over this one\'s, as far as it has come', async () => {
      await mount();
      const from = await front(), ids = await page.evaluate(() => (window as any).__rt.mock.state.spaces.map((s: any) => s.id as string) as string[]);
      const next = await at(ids.indexOf(from) + 1), own = (await sets())[0].art;
      await page.evaluate(() => { T.rtSlowHost(20); }); // (the test's host makes the switch)
      const come = async () => Number((await page.evaluate(() => T.rtSlide())).p || '0');
      await page.evaluate(() => T.rtWheelPhase('began'));
      for (let i = 0; i < 400 && await come() < 0.4; i++) await page.evaluate(() => T.rtTrackpadRun('.margin-sidebar', [10]));
      const both = await sets(), sliding = both.find((s) => s.sliding)!;
      assert.ok(sliding && both.length === 2, JSON.stringify(both.map((s) => [s.sliding, s.setOpacity])));
      assert.deepEqual([both.find((s) => !s.sliding)!.art, sliding.art.length], [own, 7]);
      assert.notDeepEqual(sliding.art, own, 'in its own colour');
      assert.ok(Number(sliding.setOpacity) > 0.3 && Number(sliding.setOpacity) < 0.95, `part of the way: ${sliding.setOpacity}`);
      for (let i = 0; i < 400 && await come() < 0.7; i++) await page.evaluate(() => T.rtTrackpadRun('.margin-sidebar', [10]));
      await page.evaluate(() => T.rtWheelPhase('ended'));
      assert.ok(await untilOr(async () => (await front()) === next && (await sets()).length === 1, { timeout: 4000 }), `${await front()}: ${JSON.stringify(await sets())}`);
      assert.deepEqual((await sets())[0].art, sliding.art, 'landed: the one that slid in, whole');
    });
  });
}
