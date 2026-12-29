// Each built-in theme's ground as Margin draws it while a space of that theme slides in over a space of another
// (ui/theme-grounds.ts), held to what the theme itself draws: its ground's colour, Pixel's dots (Liquid Glass's silk is
// Margin's to draw in both: tests/theme/ground-art.test.ts), in light and dark, for a space with no colour of its own and for two that have one; in real engines (Playwright's WebKit
// and Chromium, headless, every network request refused). And the slide itself (Margin.app's own window, a theme per
// space): from Arcadia to a space of Pixel, Margin's layer draws Pixel's ground under Arcadia's, which
// gives way to it; landed, it stays till that theme is drawn; another space asked for, it goes.
// (Tirth, 2026-12-09: the slide to a space of another theme went toward the theme on screen's idea of the space, not to
// the other theme's own colour and texture.) From Arcadia to a space of each other built-in theme and back, with no background
// or a light or dark alone (no colour, no picture: it slid in from Pixel to Material as nothing changing, Tirth,
// 2026-12-09), that theme's ground in that light or dark. And each theme drawn anew on a space with a background (a
// theme swap) starts no transition: its first look is already the background's, nothing fades in from a look without it
// (Tirth, 2026-12-09: "the background is solid first and sometimes after picks up the texture").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, ARCADIA } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { chosenFor, optionKey, themeOptions } from '../../app/shared/ui/theme-options.ts';
import { ownOptions } from '../../app/shared/ui/theme-own-options.ts';
import { scaled, untilOr } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
// Each theme: its package, and the variables its root draws its ground from: the colour, Pixel's dots.
const EVERY = PACKAGE_THEMES.map((id) => ({ id, dir: themeDir(id), dots: id === 'pixel' ? '--dots' : null }));
/** Liquid Glass's ground with its silk off: the only one of its own it draws. */
const PLAIN = { 'liquid-glass': { lights: 'off' } } as Record<string, Record<string, string>>;
const GROUND = '--frame';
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
    for (const theme of EVERY) {
      await t.test(theme.id, async () => {
        await ev(([p, id]) => T.loadBuiltin(p, id), [themeForPage(theme.dir), theme.id] as const);
        const plain = PLAIN[theme.id] ?? {}, own_ = Object.fromEntries(Object.entries(plain).map(([k, v]) => [optionKey(k as 'lights'), v]));
        await ev((themes) => T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', settings: { themes } }), { [theme.id]: own_ });
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const front = (await ev(() => T.rtVmFull())).space as string;
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          for (const color of COLORS) {
            await ev(([s, c]) => { (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).color = c; T.rtChange('setBackground', s, null); }, [front, color] as const);
            const names = [GROUND, ...(theme.dots ? [theme.dots] : [])];
            const drawn = (await ev((n) => T.rtColorsOf(n), names))!;
            const ours = (await ev(([id, c, a, o]) => T.themeGround(id, c || null, a, o), [theme.id, color, scheme, plain] as const))!;
            const at = `${scheme}, ${color || 'its default colour'}`;
            assert.ok(off(await rgba(drawn[GROUND]), await rgba(ours.color)) <= 2, `${at}: the ground ${ours.color}, the theme's ${drawn[GROUND]}`);
            if (theme.dots) {
              const dot = ours.under?.match(COLOR_IN)?.[0] ?? '';
              assert.ok(off(await rgba(drawn[theme.dots]), await rgba(dot)) <= 2, `${at}: the dots ${dot}, the theme's ${drawn[theme.dots]}`);
            } else assert.equal(ours.under, null, `${at}: nothing painted on it`);
          }
        }
        // A color picked for a background the space isn't shown with any more (`painted`): the theme as in a space with none.
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          const drawn = (await ev(([s, ground]) => {
            Object.assign((window as any).__rt.mock.state.spaces.find((x: any) => x.id === s), { color: '#e0352b', painted: true });
            T.rtChange('setBackground', s, null);
            return T.rtColorsOf([ground]);
          }, [front, GROUND] as const))![GROUND];
          const ours = (await ev(([id, a, o]) => T.themeGround(id, null, a, o), [theme.id, scheme, plain] as const))!;
          assert.ok(off(await rgba(drawn), await rgba(ours.color)) <= 2, `${scheme}, painted before: the ground ${ours.color}, the theme's ${drawn}`);
        }
        await ev((s) => { delete (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s).painted; }, front);
        // More or less of the space's color, as chosen on the theme's page in the theme store (ui/theme-options.ts); MS-DOS has eight fixed ones and offers none.
        for (const tint of ((themeOptions(theme.id).find((o) => o.id === 'tint')?.choices ?? []).map((c) => c.value).filter((v) => v !== null) as ('none' | 'more' | 'most')[])) {
          for (const [scheme, color] of [['light', '#1b2a6b'], ['dark', '#ffd23f']] as const) {
            await page.emulateMedia({ colorScheme: scheme });
            await ev(([s, c, id, own]) => {
              const { host, mock } = (window as any).__rt;
              mock.state.spaces.find((x: any) => x.id === s).color = c;
              mock.state.settings = { ...mock.state.settings, themes: { [id]: own } };
              T.rtChange('setBackground', s, null);
              return host.getState().settings;
            }, [front, color, theme.id, { ...own_, marginTint: tint }] as const);
            const drawn = (await ev((n) => T.rtColorsOf(n), [GROUND]))![GROUND];
            const ours = (await ev(([id, c, a, t]) => T.themeGround(id, c, a, t), [theme.id, color, scheme, { ...plain, tint }] as const))!;
            assert.ok(off(await rgba(drawn), await rgba(ours.color)) <= 2, `${scheme}, ${color}, ${tint} of it: the ground ${ours.color}, the theme's ${drawn}`);
          }
        }
        // Its color schemes and patterns: what's drawn under it is the same.
        const own = ownOptions(theme.id).filter((o) => ['palette', 'pattern'].includes(o.id) || (o.id === 'lights' && !plain.lights)).flatMap((o) => o.choices.filter((c) => c.value !== null).map((c) => ({ [o.id]: c.value! })));
        for (const chosen of own) {
          for (const [scheme, color] of [['light', ''], ['dark', '#ffd23f']] as const) {
            await page.emulateMedia({ colorScheme: scheme });
            await ev(([s, c, id, set]) => {
              const { mock } = (window as any).__rt;
              mock.state.spaces.find((x: any) => x.id === s).color = c;
              mock.state.settings = { ...mock.state.settings, themes: { [id]: set } };
              T.rtChange('setBackground', s, null);
            }, [front, color, theme.id, Object.fromEntries(Object.entries(chosen).map(([k, v]) => [optionKey(k as 'palette'), v]))] as const);
            const at = `${scheme}, ${color || 'its default color'}, ${JSON.stringify(chosen)}`;
            const drawn = (await ev((n) => T.rtColorsOf(n), [GROUND, ...(theme.dots ? [theme.dots] : [])]))!;
            const ours = (await ev(([id, c, a, set]) => T.themeGround(id, c || null, a, set), [theme.id, color, scheme, chosen] as const))!;
            assert.ok(off(await rgba(drawn[GROUND]), await rgba(ours.color)) <= 2, `${at}: the ground ${ours.color}, the theme's ${drawn[GROUND]}`);
            if (theme.dots) {
              if (chosen.pattern === 'none') assert.equal(ours.under, null, at);
              else assert.ok(off(await rgba(drawn[theme.dots]), await rgba(ours.under!.match(COLOR_IN)![0])) <= 2, `${at}: the pattern ${ours.under}, the theme's ${drawn[theme.dots]}`);
              assert.equal((ours.under ?? '').startsWith('linear-gradient'), chosen.pattern === 'grid', at);
            }
          }
        }
        // The color steps, and a background of the person's own (ui/theme-repaint.ts): what the sheet draws, and what's worked out here.
        for (const [scheme, color, saved] of [['light', '#1b2a6b', { marginWarmth: 2, marginStrength: 1 }], ['dark', '#ffd23f', { marginDepth: -2, marginStrength: -1 }], ['light', '', { marginDepth: 2, marginLessBlue: 1, marginLessRed: 2 }],
          ['light', '#1b2a6b', { marginGround: 'butter' }], ['dark', '', { marginGround: 'butter', marginWarmth: -1 }], ['light', '', { marginGround: 'forest', marginTint: 'more' }]] as const) {
          const chosen = chosenFor(theme.id, saved);
          if (!chosen.ground && !chosen.steps) continue;
          await page.emulateMedia({ colorScheme: scheme });
          await ev(([s, c, id, set]) => {
            const { mock } = (window as any).__rt;
            mock.state.spaces.find((x: any) => x.id === s).color = c;
            mock.state.settings = { ...mock.state.settings, themes: { [id]: set } };
            T.rtChange('setBackground', s, null);
          }, [front, color, theme.id, { ...own_, ...saved }] as const);
          const at = `${scheme}, ${color || 'its default color'}, ${JSON.stringify(saved)}`;
          const drawn = (await ev((n) => T.rtColorsOf(n), [GROUND, ...(theme.dots ? [theme.dots] : [])]))!;
          const ours = (await ev(([id, c, a, set]) => T.themeGround(id, c || null, a, set), [theme.id, color, scheme, { ...plain, ...chosen }] as const))!;
          assert.ok(off(await rgba(drawn[GROUND]), await rgba(ours.color)) <= 3, `${at}: the ground ${ours.color}, the theme's ${drawn[GROUND]}`);
          if (theme.dots) assert.ok(off(await rgba(drawn[theme.dots]), await rgba(ours.under!.match(COLOR_IN)![0])) <= 3, `${at}: the dots ${ours.under}, the theme's ${drawn[theme.dots]}`);
        }
        await page.emulateMedia({ colorScheme: 'light' });
      });
    }

    await t.test('from Arcadia to a space of each other theme and back, no background or a light or dark alone: that theme\'s ground in that light or dark', async () => {
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      const blend = () => ev(() => Number((window as any).__rt.runtime.view.rootElement().style.getPropertyValue('--m-space-blend') || '0'));
      const ALONE = [null, { colors: [], intensity: 0.5, texture: 'grain', amount: 0, appearance: 'light' as const }, { colors: [], intensity: 0.5, appearance: 'dark' as const }];
      for (const from of EVERY) {
        await ev(([p, id]) => T.loadBuiltin(p, id), [themeForPage(from.dir), from.id] as const);
        for (const to of EVERY) {
          if ((from.id === 'arcadia') === (to.id === 'arcadia')) continue; // (not each to each: 272 slides)
          for (const bg of from.id === 'arcadia' ? ALONE : [null]) { // (from a look: once, its ground under the swipe is Arcadia's own way)
            const at = `${from.id} → ${to.id}, ${bg ? `${bg.appearance} alone` : 'no background'}`;
            // (Drawn anew each time, the theme drawn the one set: the spaces with none of their own are its. The next
            // space of the other theme, with the background asked for.)
            const next = await ev(([id, toId, b]) => {
              T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', settings: { theme: id }, replies: { setSpace: { shown: null } }, platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true } } });
              const st = (window as any).__rt.mock.state;
              const ids = st.spaces.map((x: any) => x.id as string);
              const n = ids[ids.indexOf(st.activeSpaceByWindow[1]) + 1];
              const sp = st.spaces.find((x: any) => x.id === n); sp.color = '#2a9d8f'; sp.theme = toId;
              T.rtChange('setBackground', n, b);
              return n as string;
            }, [from.id, to.id, bg] as const);
            await page.waitForFunction(() => T.rtLayouts().length > 0);
            const want = (await ev(([id, a]) => T.themeGround(id, '#2a9d8f', a), [to.id, bg?.appearance ?? 'light'] as const))!;
            // Held a little way in, the fingers resting.
            await ev(() => T.rtWheelPhase('began'));
            for (let i = 0; i < 400 && await blend() < 0.2; i++) await ev(() => T.rtTrackpadRun('.margin-sidebar', [10]));
            assert.ok(await blend() >= 0.2, `${at}: came 0.2 of the way: ${await blend()}`);
            const sets = (await ev(() => T.rtBackground())).sets as any[];
            // (Liquid Glass's own silk is Margin's to draw too: the ground sliding in lies over it, no silk of this theme's in it.)
            const silk = from.id === 'liquid-glass', its = sets.at(-1)!;
            assert.ok(sets.length === (silk ? 2 : 1) && (!silk || (its.sliding && !its.art.length)), `${at}: its ground drawn ${JSON.stringify(sets)} (${next})`);
            assert.ok(off(await rgba(its.underlay), await rgba(want.color)) <= 1, `${at}: ${its.underlay}, the theme's ${want.color}`);
            await ev(() => T.rtWheelPhase('ended'));
          }
        }
      }
      await ev(() => T.unmountRuntime());
    });

    await t.test('each theme drawn anew on a space with a background starts no transition', async () => {
      const BACKGROUNDS = [
        { colors: ['#00976c'], intensity: 0.5, texture: 'denim', amount: 0.25, appearance: 'light' },
        { colors: ['#3a2f6b'], intensity: 0.5, texture: 'grain', amount: 0.3, appearance: 'dark' },
      ];
      for (const theme of EVERY) {
        for (const bg of BACKGROUNDS) {
          const started = await ev(async ([p, id, b]) => {
            await T.loadBuiltin(p, id);
            T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', appWindow: true, prepare: (m) => { m.setBackground(m.state.activeSpaceByWindow[1], b); } });
            return document.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => `${(a as CSSTransition).transitionProperty} on .${((a.effect as KeyframeEffect | null)?.target as Element | null)?.getAttribute('class')?.split(' ')[0]}`);
          }, [themeForPage(theme.dir), theme.id, bg] as const);
          assert.deepEqual(started, [], `${theme.id}, ${bg.appearance}: drawn with the background from its first look`);
        }
      }
    });

    await t.test('from Arcadia to a space of Pixel: its ground under Arcadia\'s, which gives way; kept as it lands, gone with another space', async () => {
      await ev(([p, id]) => T.loadBuiltin(p, id), [themeForPage(ARCADIA), 'arcadia'] as const);
      await ev(() => T.mountRuntime({ width: 1000, height: 640, container: 'document', mode: 'fullscreen', replies: { setSpace: { shown: null } }, platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true } } }));
      await page.waitForFunction(() => T.rtLayouts().length > 0);
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      const ids = await ev(() => [...(window as any).__rt.mock.state.spaces].map((s: any) => s.id as string));
      const front = (await ev(() => T.rtVmFull())).space as string;
      const next = ids[ids.indexOf(front) + 1];
      await ev(([s]) => { const sp = (window as any).__rt.mock.state.spaces.find((x: any) => x.id === s); sp.color = '#2a9d8f'; sp.theme = 'pixel'; T.rtChange('setBackground', s, null); }, [next] as const);
      const want = (await ev(() => T.themeGround('pixel', '#2a9d8f', 'light')))!;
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
      assert.ok(off(await rgba(sets[0].underlay), await rgba(want.color)) <= 1, `Pixel's ground under it: ${sets[0].underlay} (${want.color})`);
      assert.match(sets[0].colors, /radial-gradient/, 'and its dots');
      assert.equal(sets[0].setOpacity, '1', 'whole, under Arcadia\'s ground');
      // Let go past the way it commits: it lands on the space, Pixel's ground kept, whole, Arcadia's given way.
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
      const gone = await untilOr(async () => !((await ev(() => T.rtBackground())).sets as any[]).length, { timeout: 3000 }); // (faded out)
      assert.ok(gone, `nothing of it left ${JSON.stringify((await ev(() => T.rtBackground())).sets)}`);
    });
  });
}
