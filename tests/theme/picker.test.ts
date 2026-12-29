// Edit Theme Color in the browsers (M2.9 step 4, docs/SPACE-BACKGROUNDS.md Part B §4; ui/picker/panel.ts,
// ui/behaviors/background-picker.ts), as a person uses it, over Arcadia in WebKit and Chromium: opened from the space's
// menu at the menu's place; a click on the empty field picks the first colour; a drag previews (drawn, nothing sent)
// and saves once at its end; + / − / the rule; a preset (its exact colour) and the pages; the slider; the dial (a
// click the next texture, its ring turned and its centre dragged (saved once at the end), scrolling its amount (saved
// once at rest), a sideways swipe the next texture); the appearance; the keyboard (a burst of keys saved once); ⌘Z a
// step back; Use for All Spaces; Escape what was there before; Done, a press outside, another space shown: closed.
// Each save is `renameSpace` with the background as the model reads it and its key colour; the app's part (the state
// having it) is played here (`apply`). Then each built-in theme: the menu has it, it opens (its own picker, step
// 5b, or Margin's), and its own works. The model and the actions: tests/ui-picker.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA, EXAMPLE, themesInScope } from './package.ts';
import { SPACE_COLORS } from '../../app/shared/ui/behaviors/menu-items.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const W = 1280, H = 800;
const script = harnessScript();
// The themes the last check opens it in (MARGIN_TEST_THEMES narrows them: scripts/ci-plan.mts).
const THEMES = themesInScope([
  ['arcadia', ARCADIA, []], ['my-theme', EXAMPLE, []],
] as const);

for (const [engineName, engine] of ENGINES) {
  test(`Edit Theme Color in ${engineName}`, { skip: absent(engine) }, async (t) => {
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
      const mount = async (pkgDir: string, id: string, fonts: string[] = [], extra: { materials?: number, replies?: Record<string, unknown> } = {}) => {
        assert.equal((await page.evaluate(([p, i, f]) => T.loadBuiltin(p, i, f), [themeForPage(pkgDir), id, fonts] as const)).ok, true);
        await ev((x) => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen', ...x }), extra);
        await page.waitForFunction(() => T.rtLayouts().length > 0);
      };
      const saves = async () => (await ev(() => T.rtSent())).filter(([type]) => type === 'renameSpace').map(([, p]) => p);
      // The app's part: the state has what was saved last (each space's last).
      const apply = async () => {
        const last = new Map<string, any>();
        for (const p of await saves()) if ('background' in p) last.set(p.spaceId, p);
        for (const p of last.values()) await ev((x) => T.rtChange('setBackground', x.spaceId, x.background), p);
      };
      const parts = () => ev(() => T.rtPicker());
      const centre = (b: { x: number, y: number, width: number, height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
      const click = async (b: { x: number, y: number, width: number, height: number }) => { const c = centre(b); await page.mouse.click(c.x, c.y); };
      const openFromMenu = async () => {
        const chip = (await ev(() => T.rtRect('.chip.active')))!;
        await page.mouse.click(chip.x, chip.y, { button: 'right' });
        const item = await ev(() => T.rtBoxText('.menu-item', 'Edit Theme Color…'));
        assert.ok(item, 'the space\'s menu has Edit Theme Color…');
        await page.mouse.click(item!.x, item!.y);
        await page.waitForFunction(() => T.rtPanel().open, null, { timeout: scaled(3000) });
        return chip;
      };

      await mount(ARCADIA, 'arcadia');

      await t.test('opened from the space\'s menu, where the menu was, in the window; nothing yet: the empty field', async () => {
        await openFromMenu();
        const panel = await ev(() => T.rtPanel());
        assert.equal(panel.open, true);
        const [x, y, w, h] = panel.rect!;
        assert.ok(x >= 8 && y >= 8 && x + w <= W - 8 && y + h <= H - 8, `in the window: ${panel.rect}`);
        const p = (await parts())!;
        assert.deepEqual([p.empty, p.minus.disabled, p.plus.disabled, p.wheel.shown, p.knobs.length], [true, true, false, false, 0]);
        assert.deepEqual(p.appearance.map((a: any) => [a.value, a.checked]), [['auto', true], ['light', false], ['dark', false]]);
        assert.match(p.focused ?? '', /^Automatic appearance/, 'the keys start in it');
        assert.deepEqual(await saves(), []);
      });

      await t.test('a click on the empty field: the first colour, saved with its key colour', async () => {
        const p = (await parts())!;
        await page.mouse.click(p.field.x + p.field.width * 0.8, p.field.y + p.field.height / 2);
        const s = await saves();
        assert.equal(s.length, 1);
        assert.equal(s[0].spaceId, 'personal');
        assert.equal(s[0].background.colors.length, 1);
        assert.equal(s[0].color, s[0].background.colors[0], 'the key colour, the space\'s');
        assert.equal((await ev(() => T.rtBackground())).shown, true, 'drawn at once (ahead of the state)');
        await apply();
        assert.equal((await parts())!.knobs.length, 1);
      });

      await t.test('a drag: drawn as it goes, nothing sent; saved once, at its end', async () => {
        const before = (await ev(() => T.rtBackground())).sets[0].colors;
        const key = centre((await parts())!.knobs[0]);
        await page.mouse.move(key.x, key.y);
        await page.mouse.down();
        for (let i = 1; i <= 4; i++) await page.mouse.move(key.x - i * 25, key.y - i * 15, { steps: 2 });
        // Redrawn on the drag's next frame: frames come 100-250 ms apart on a virtual Mac, so waited for, not 50 ms.
        const redrawn = await page.waitForFunction((b) => T.rtBackground().sets[0].colors !== b, before, { timeout: scaled(3000) }).then(() => true, () => false);
        const during = (await ev(() => T.rtBackground())).sets[0].colors;
        assert.ok(redrawn, `redrawn while dragging (${during}, before ${before})`);
        assert.equal((await saves()).length, 1, 'nothing sent while dragging');
        await page.mouse.up();
        assert.equal((await saves()).length, 2, 'one save at the end');
        await apply();
      });

      await t.test('+, the rule, −: the others follow the key', async () => {
        await click((await parts())!.plus);
        let p = (await parts())!;
        assert.deepEqual([p.knobs.length, p.wheel.shown, p.wheel.text], [2, true, 'Analogous']);
        assert.equal((await saves()).at(-1).background.colors.length, 2);
        await click(p.wheel);
        p = (await parts())!;
        assert.equal(p.wheel.text, 'Complementary');
        const bar = [p.wheel, p.minus, p.plus, p.own] as { x: number, width: number }[];
        for (const [i, b] of bar.slice(1).entries()) assert.ok(b.x >= bar[i].x + bar[i].width, `side by side, none over another: ${JSON.stringify(bar)}`);
        assert.equal((await saves()).at(-1).background.wheel, 'complementary');
        await click(p.minus);
        assert.equal((await saves()).at(-1).background.colors.length, 1);
        await apply();
      });

      await t.test('a preset: its exact colour; the pages turn', async () => {
        let p = (await parts())!;
        const swatch = p.swatches.find((s: any) => s.color === SPACE_COLORS[1])!;
        await click(swatch);
        assert.equal((await saves()).at(-1).background.colors[0], SPACE_COLORS[1]);
        p = (await parts())!;
        assert.equal(p.swatches.find((s: any) => s.checked)?.color, SPACE_COLORS[1]);
        const first = p.swatches.map((s: any) => s.color);
        await click(p.next);
        assert.notDeepEqual((await parts())!.swatches.map((s: any) => s.color), first, 'the next page');
        await click((await parts())!.prev);
        assert.deepEqual((await parts())!.swatches.map((s: any) => s.color), first);
        await apply();
      });

      await t.test('the slider: the intensity where it\'s pressed; the keys: one save for a burst', async () => {
        const p = (await parts())!;
        await page.mouse.click(p.slider.x + 16 + 0.75 * (p.slider.width - 32), p.slider.y + p.slider.height / 2);
        assert.ok(Math.abs((await saves()).at(-1).background.intensity - 0.75) <= 0.02, `${(await saves()).at(-1).background.intensity}`);
        const n = (await saves()).length;
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        assert.equal((await saves()).length, n, 'not yet: a burst');
        // Saved once the keys rest: waited for (a slow machine's timer runs late), then counted.
        await page.waitForFunction((k) => T.rtSent().filter(([type]) => type === 'renameSpace').length > (k as number), n, { timeout: scaled(3000) }).catch(() => {});
        assert.equal((await saves()).length, n + 1, 'once at rest');
        assert.ok(Math.abs((await saves()).at(-1).background.intensity - 0.65) <= 0.02);
        await apply();
      });

      await t.test('the dial: a click the next texture; scrolling its amount (saved at rest); a sideways swipe the next texture', async () => {
        let p = (await parts())!;
        const dial = centre(p.dial);
        await page.mouse.click(dial.x, dial.y);
        assert.deepEqual([(await saves()).at(-1).background.texture, (await saves()).at(-1).background.amount], ['sand', 0.25], 'from none: it starts showing');
        assert.equal((await parts())!.dialValue, 'Sand, 25%');
        const n = (await saves()).length;
        await page.mouse.move(dial.x, dial.y);
        await page.mouse.wheel(0, 44);
        // (Saved once the wheel is at rest: waited for, not a fixed time, since a slow machine runs the rest's timer
        // late; then nothing more comes. The swipe's texture the same way.)
        const saved = (count: number) => page.waitForFunction((c) => T.rtSent().filter(([type]) => type === 'renameSpace').length >= c, count, { timeout: scaled(3000) }).then(() => {}, () => {});
        await saved(n + 1);
        assert.equal((await saves()).length, n + 1);
        assert.equal((await saves()).at(-1).background.amount, 0.35, 'two steps');
        await page.mouse.wheel(80, 0);
        await page.waitForFunction(() => T.rtSent().filter(([type]) => type === 'renameSpace').at(-1)?.[1].background?.texture === 'denim', null, { timeout: scaled(3000) }).catch(() => {});
        assert.equal((await saves()).at(-1).background.texture, 'denim');
        p = (await parts())!;
        assert.equal(p.dialValue, 'Denim, 35%');
        await apply();
      });

      await t.test('the dial turned by its ring, and its centre dragged: drawn as it goes, saved once at the end, the texture kept', async () => {
        const dial = centre((await parts())!.dial);
        const n = (await saves()).length;
        // (A turn is drawn on the next frame (ui/picker/controls.ts live), which a slow machine draws late: what it shows
        // waited for while the button is still down. The button let go whatever happens: the dial holds the pointer, and
        // a press left down would be ended by the next check's click.)
        const drawn = (value: string) => page.waitForFunction((v) => T.rtPicker()?.dialValue === v, value, { timeout: scaled(2000) }).then(() => {}, () => {});
        // The ring (radius 40, from bottom left round to bottom right): its top is half, its right 225/270 of it.
        await page.mouse.move(dial.x, dial.y - 40);
        await page.mouse.down();
        try {
          await drawn('Denim, 50%');
          assert.equal((await parts())!.dialValue, 'Denim, 50%', 'turned to where it was pressed');
          await page.mouse.move(dial.x + 40, dial.y, { steps: 4 });
          await drawn('Denim, 85%');
          assert.equal((await parts())!.dialValue, 'Denim, 85%');
          assert.equal((await saves()).length, n, 'nothing sent while turning');
        } finally {
          await page.mouse.up();
        }
        assert.equal((await saves()).length, n + 1);
        assert.deepEqual([(await saves()).at(-1).background.texture, (await saves()).at(-1).background.amount], ['denim', 0.85]);
        // The centre: dragged down 75 px, 150 px a full turn.
        await page.mouse.move(dial.x, dial.y);
        await page.mouse.down();
        try {
          await page.mouse.move(dial.x, dial.y + 75, { steps: 6 });
          await drawn('Denim, 35%');
          assert.equal((await parts())!.dialValue, 'Denim, 35%', 'dragged half a turn back');
          assert.equal((await saves()).length, n + 1, 'nothing sent while dragging');
        } finally {
          await page.mouse.up();
        }
        assert.equal((await saves()).length, n + 2);
        assert.deepEqual([(await saves()).at(-1).background.texture, (await saves()).at(-1).background.amount], ['denim', 0.35], 'a drag, not a click: the texture kept');
        await apply();
      });

      await t.test('the appearance: saved, and what the background is drawn in', async () => {
        const dark = (await parts())!.appearance.find((a: any) => a.value === 'dark')!;
        await click(dark);
        assert.equal((await saves()).at(-1).background.appearance, 'dark');
        await apply();
        assert.equal(await ev(() => __rt.runtime!.view.rootElement()!.getAttribute('m-appearance')), 'dark');
      });

      await t.test('⌘Z: a step back, saved again', async () => {
        const all = (await saves()).filter((p) => p.spaceId === 'personal');
        await page.keyboard.press('ControlOrMeta+z');
        const back = (await saves()).at(-1);
        assert.deepEqual(back.background, all.at(-2).background, 'the one before');
        await apply();
      });

      await t.test('Tab stays in the panel', async () => {
        for (let i = 0; i < 30; i++) await page.keyboard.press('Tab');
        assert.equal((await ev(() => T.rtPanel())).open, true);
        assert.ok((await parts())!.focused, 'something of the panel\'s has the keys');
      });

      await t.test('Use for All Spaces: saved to every space; this one stays drawn ahead of the state', async () => {
        // (A preset saved that the state hasn't yet: drawn ahead; the other spaces' saves don't take that away.)
        await click((await parts())!.swatches.find((s: any) => s.color === SPACE_COLORS[3])!);
        const drawn = await ev(() => T.rtBackground());
        const n = (await saves()).length;
        const mine = (await saves()).at(-1).background;
        assert.equal(mine.colors[0], SPACE_COLORS[3]);
        await click((await parts())!.all);
        assert.deepEqual(await ev(() => T.rtBackground()), drawn, 'still drawn as saved');
        const s = (await saves()).slice(n);
        assert.deepEqual(s.map((p) => p.spaceId).sort(), ['personal', 'studio', 'work'].sort());
        assert.ok(s.every((p) => JSON.stringify(p.background) === JSON.stringify(mine)));
        // (The library's own undo, for ⌘Z once the panel is closed: one step, apart from what was picked before it.)
        const of = (list: any[]) => new Set(list.map((p) => p.undo.group));
        assert.deepEqual([of(s).size, of((await saves()).slice(0, n)).has(s[0].undo.group)], [1, false]);
        assert.equal((await parts())!.all.text, 'Undo for All Spaces');
        await apply();
      });

      await t.test('Use for All Spaces taken back: by its own button, by ⌘Z, by Escape; no colour picked: the space\'s own colour', async () => {
        const looks = () => ev(() => Object.fromEntries((__rt.mock.state.spaces as { id: string, color: string, background?: unknown }[]).map((sp) => [sp.id, [sp.background ?? null, sp.color]])));
        // (The state having the colours too, as Margin.app's has.)
        const have = async () => {
          for (const p of await saves()) await ev((x) => { const sp = (__rt.mock.state.spaces as any[]).find((one) => one.id === x.spaceId); sp.background = x.background; if (x.color) sp.color = x.color; }, p);
          await ev(() => T.rtSentClear());
        };
        await page.keyboard.press('Escape');
        await have();
        await ev(() => { for (const [i, sp] of (__rt.mock.state.spaces as any[]).entries()) { sp.color = ['#111111', '#222222', '#333333'][i]; sp.background = i ? { colors: [sp.color], wheel: 'analogous', intensity: 0.5, texture: 'dots', amount: 0.5, appearance: 'auto' } : null; } T.rtChange('setBackground', 'personal', null); });
        const before = await looks();
        await openFromMenu();
        await click((await parts())!.all);
        await have();
        assert.deepEqual(Object.values(await looks()), [[null, '#111111'], [null, '#111111'], [null, '#111111']], 'as this space looks: its own colour, no background');
        await click((await parts())!.all);
        await have();
        assert.deepEqual(await looks(), before, 'its button takes it back');
        assert.equal((await parts())!.all.text, 'Use for All Spaces');
        await click((await parts())!.swatches[2]);
        await click((await parts())!.all);
        await page.keyboard.press('ControlOrMeta+z');
        await have();
        const own = (await looks()) as Record<string, unknown[]>;
        assert.deepEqual([own.work, own.studio], [before.work, before.studio], '⌘Z: the others as they were');
        await click((await parts())!.all);
        await click((await parts())!.swatches[3]);
        await click((await parts())!.all);
        await page.keyboard.press('Escape');
        await have();
        assert.deepEqual(await looks(), before, 'Escape: every space as it was before the panel');
      });

      await t.test('the slider and the dial with no colour picked: they start from the space\'s own colour', async () => {
        await openFromMenu();
        assert.equal((await parts())!.empty, true);
        const slider = (await parts())!.slider;
        await page.mouse.click(slider.x + slider.width * 0.9, slider.y + slider.height / 2);
        const [first] = await saves();
        assert.deepEqual([first.background.colors, first.color], [['#111111'], '#111111'], 'drawn in the colour the space has');
        assert.ok(first.background.intensity > 0.85);
        await page.keyboard.press('ControlOrMeta+z');
        await click((await parts())!.dial);
        assert.deepEqual([(await saves()).at(-1).background.colors, (await saves()).at(-1).background.amount], [['#111111'], 0.25]);
        await page.keyboard.press('ControlOrMeta+z');
        await click((await parts())!.plus);
        assert.deepEqual((await saves()).at(-1).background.colors, ['#111111'], '+ too');
        await page.keyboard.press('ControlOrMeta+z');
        await click((await parts())!.appearance[2]);
        assert.deepEqual((await saves()).at(-1).background.colors, [], 'light or dark alone picks none');
      });

      await t.test('every part of the panel is inside it', async () => {
        const p = (await parts())!;
        const { x, y, width, height } = p.panel;
        for (const b of [p.field, p.own, p.slider, p.dial, p.prev, p.next, p.all, p.done, ...p.swatches, ...p.appearance] as { x: number, y: number, width: number, height: number }[]) {
          assert.ok(b.x >= x + 8 && b.x + b.width <= x + width - 8 && b.y >= y + 8 && b.y + b.height <= y + height, JSON.stringify([b, p.panel]));
        }
        // (A knob goes anywhere in the field: no button is in it, or the knob could lie under one.)
        for (const b of [...p.appearance, p.plus, p.minus, p.own] as { x: number, y: number, width: number, height: number }[]) {
          assert.ok(b.y + b.height <= p.field.y || b.y >= p.field.y + p.field.height, `a button in the field: ${JSON.stringify([b, p.field])}`);
        }
      });

      await t.test('Theme’s Own: no color, picture or light or dark of its own, saved with the color it had; off then, the keys still the panel\'s', async () => {
        await click((await parts())!.swatches[2]);
        const there = (await saves()).at(-1);
        assert.equal((await parts())!.own.disabled, false);
        await click((await parts())!.own);
        const s = (await saves()).at(-1), p = (await parts())!;
        assert.deepEqual([s.background, s.color, s.painted], [null, '#111111', false]);
        assert.deepEqual([p.empty, p.own.disabled, p.appearance.map((a: any) => a.checked)], [true, true, [true, false, false]]);
        assert.equal((await ev(() => T.rtBackground())).shown, false, 'the theme\'s own ground');
        await page.keyboard.press('ControlOrMeta+z');
        assert.deepEqual((await saves()).at(-1), there, '⌘Z takes it back');
        // (A light or dark alone: something to go back from too.)
        await click((await parts())!.appearance[2]);
        await click((await parts())!.minus);
        assert.deepEqual([(await saves()).at(-1).background, (await parts())!.own.disabled], [{ ...there.background, colors: [], appearance: 'dark' }, false]);
        await click((await parts())!.own);
        assert.deepEqual([(await saves()).at(-1).background, (await parts())!.appearance.map((a: any) => a.checked)], [null, [true, false, false]]);
      });

      await t.test('Escape: what the space had when it opened (none), and closed', async () => {
        await page.keyboard.press('Escape');
        const last = (await saves()).filter((p) => p.spaceId === 'personal').at(-1);
        assert.equal(last.background, null);
        assert.equal((await ev(() => T.rtPanel())).open, false);
        await apply();
        assert.equal((await ev(() => T.rtBackground())).shown, false, 'the theme\'s own again');
      });

      await t.test('Theme’s Own in a space whose color was picked for the background it opened with: the theme in its own color, Escape as it was', async () => {
        const root = () => page.evaluate(() => (__rt.runtime!.view.rootElement() as HTMLElement).style.getPropertyValue('--space-color'));
        const had = await ev(() => { const { color, background } = (__rt.mock.state.spaces as any[]).find((s) => s.id === 'personal'); return { color, background }; });
        await ev((c) => { (__rt.mock.state.spaces as any[]).find((s) => s.id === 'personal').color = c; T.rtChange('setBackground', 'personal', { colors: [c, '#2ba84a'] }); }, SPACE_COLORS[2]);
        assert.equal(await root(), SPACE_COLORS[2]);
        await openFromMenu();
        await click((await parts())!.own);
        const s = (await saves()).at(-1);
        assert.deepEqual([s.background, s.color, s.painted], [null, SPACE_COLORS[2], true], 'known by it still');
        assert.equal(await root(), '', 'at once');
        await click((await parts())!.plus);
        assert.deepEqual([(await saves()).at(-1).color, (await saves()).at(-1).painted], [SPACE_COLORS[2], false]);
        await page.keyboard.press('Escape');
        const last = (await saves()).at(-1);
        assert.deepEqual([last.background.colors, last.color, last.painted], [[SPACE_COLORS[2], '#2ba84a'], SPACE_COLORS[2], false]);
        await ev((h) => { (__rt.mock.state.spaces as any[]).find((s) => s.id === 'personal').color = h.color; T.rtChange('setBackground', 'personal', h.background ?? null); }, had);
        await page.waitForFunction((c) => (__rt.runtime!.view.rootElement() as HTMLElement).style.getPropertyValue('--space-color') === c, had.color, { timeout: scaled(8000) });
      });

      await t.test('Done, a press outside, another space shown: closed, what\'s saved kept', async () => {
        await openFromMenu();
        const n = (await saves()).length;
        await click((await parts())!.done);
        assert.equal((await ev(() => T.rtPanel())).open, false);
        await openFromMenu();
        await page.mouse.click(700, 400); // (the page's place)
        assert.equal((await ev(() => T.rtPanel())).open, false, 'a press outside');
        await openFromMenu();
        await ev(() => T.rtChange('switchSpace', 'work'));
        await ev(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtPanel())).open, false, 'another space shown');
        assert.equal((await saves()).length, n, 'nothing sent');
        assert.deepEqual(await ev(() => T.rtMaterials()), [], 'a host without the system\'s materials: none asked for, made at once');
      });

      // (Found in review, 2026-11-25: each of these failed before its fix.)
      const colorOf = (id: string) => ev((x) => (__rt.mock.state.spaces as { id: string, color: string }[]).find((sp) => sp.id === x)!.color, id);
      await t.test('Escape and ⌘Z put back the space\'s own colour with the background it had', async () => {
        await ev(() => T.rtChange('switchSpace', 'personal'));
        await ev(() => T.rtFrames(2));
        const own = await colorOf('personal');
        await openFromMenu();
        let p = (await parts())!;
        await click(p.swatches.find((sw: any) => sw.color === SPACE_COLORS[2])!);
        assert.equal((await saves()).at(-1).color, SPACE_COLORS[2], 'the key colour, the space\'s');
        await page.keyboard.press('Escape');
        assert.deepEqual([(await saves()).at(-1).background, (await saves()).at(-1).color], [null, own], 'none again, and its own colour');
        await apply();
        await openFromMenu();
        p = (await parts())!;
        await click(p.swatches.find((sw: any) => sw.color === SPACE_COLORS[3])!);
        await click((await parts())!.swatches.find((sw: any) => sw.color === SPACE_COLORS[4])!);
        await page.keyboard.press('ControlOrMeta+z');
        assert.equal((await saves()).at(-1).color, SPACE_COLORS[3], 'a step back: that step\'s key colour');
        await page.keyboard.press('ControlOrMeta+z');
        assert.deepEqual([(await saves()).at(-1).background, (await saves()).at(-1).color], [null, own], 'back to the start: its own colour');
        await page.keyboard.press('Escape');
        await apply();
      });

      await t.test('closed in the middle of a burst (scrolling the dial, then a press outside): the change is saved', async () => {
        await openFromMenu();
        let p = (await parts())!;
        await page.mouse.click(p.field.x + p.field.width * 0.7, p.field.y + p.field.height / 2);
        await apply();
        p = (await parts())!;
        const n = (await saves()).length;
        const dial = centre(p.dial);
        await page.mouse.move(dial.x, dial.y);
        await page.mouse.wheel(0, 66);
        await page.mouse.click(700, 400); // (well within the burst's rest)
        assert.equal((await ev(() => T.rtPanel())).open, false);
        assert.equal((await saves()).length, n + 1, 'the scroll saved as it closed');
        assert.equal((await saves()).at(-1).background.amount, 0.15, 'three steps');
        await page.waitForTimeout(450);
        assert.equal((await saves()).length, n + 1, 'once');
        await apply();
      });

      await t.test('asked for a space not shown (its chip\'s menu): switched to, then opened for it; a switch that fails: not opened', async () => {
        // (The switch's request answered as the app answers one that worked.)
        await mount(ARCADIA, 'arcadia', [], { replies: { setSpace: { shown: null } } });
        const openFor = async (space: string) => {
          const chip = (await ev((x) => T.rtRect(`.chip[data-space-id="${x}"]`), space))!;
          await page.mouse.click(chip.x, chip.y, { button: 'right' });
          const item = await ev(() => T.rtBoxText('.menu-item', 'Edit Theme Color…'));
          await page.mouse.click(item!.x, item!.y);
        };
        await openFor('work');
        await page.waitForFunction(() => T.rtPanel().open, null, { timeout: scaled(2000) }).catch(() => {});
        assert.deepEqual((await ev(() => T.rtSent())).filter(([type]) => type === 'setSpace').at(-1)?.[1]?.spaceId, 'work', 'switched to it');
        assert.equal((await ev(() => T.rtVmFull())).space, 'work');
        assert.equal((await ev(() => T.rtPanel())).open, true, 'opened once it\'s shown');
        const n = (await saves()).length;
        const p = (await parts())!;
        await page.mouse.click(p.field.x + p.field.width * 0.3, p.field.y + p.field.height / 2);
        assert.equal((await saves()).at(n)?.spaceId, 'work', 'for that space');
        await page.keyboard.press('Escape');
        // A switch the app doesn't make (no answer): the space it was asked for never shown, so never opened.
        await mount(ARCADIA, 'arcadia');
        await openFor('studio');
        await page.waitForTimeout(300); // (nothing comes: the switch is never answered)
        assert.equal((await ev(() => T.rtVmFull())).space, 'personal');
        assert.equal((await ev(() => T.rtPanel())).open, false);
      });

      // Each built-in theme's picker (M2.9 step 5b): its own (the part), with its field's variant and its sliders, or
      // Margin's panel.
      const OWN: Record<string, { variant: string, sliders: string[][] } | null> = {
        arcadia: null,
        adwaita: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        aqua: { variant: 'wheel', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        beos: { variant: 'wheel', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        blocks: { variant: 'cells', sliders: [] },
        'my-theme': { variant: 'cells', sliders: [] },
        carbon: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        crowd: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        'one-ui': { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        dots: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        duolingo: { variant: 'wheel', sliders: [] },
        fluent: { variant: 'wheel', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        gray: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        linear: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        luna: { variant: 'cells', sliders: [['amount', 'bar'], ['intensity', 'bar']] },
        macintosh: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        metro: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        pixel: { variant: 'cells', sliders: [] },
        raycast: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        shadcn: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        aero: { variant: 'wheel', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        'teenage-engineering': { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
        vercel: { variant: 'cells', sliders: [['intensity', 'bar'], ['amount', 'bar']] },
      };
      await t.test('each built-in theme (in scope): the menu has it; it opens, its own picker or Margin\'s, works and closes', async () => {
        for (const [id, dir, fonts] of THEMES) {
          await mount(dir, id, [...fonts]);
          await ev(() => T.rtSetUi({ menu: { kind: 'space', id: 'personal', x: 40, y: 80 } } as any));
          assert.ok(((await ev(() => T.rtVmFull().menu)) ?? []).includes('Edit Theme Color…'), id);
          await ev(() => T.rtSetUi({ menu: null } as any));
          await ev(() => T.rtDispatch('space.editBackground', 'personal'));
          assert.equal((await ev(() => T.rtPanel())).open, true, `${id}: open`);
          const p = (await parts()) as any;
          assert.ok(p.focused, `${id}: the keys start in it, with no colour chosen too`);
          const own = OWN[id];
          assert.equal(!!p.themed, !!own, `${id}: ${own ? 'its own picker' : 'Margin\'s panel'}`);
          const [x, y, w, h] = (await ev(() => T.rtPanel())).rect!;
          assert.ok(x >= 8 && y >= 8 && x + w <= W - 8 && y + h <= H - 8, `${id}: in the window: ${[x, y, w, h]}`);
          if (own) {
            assert.equal(p.variant, own.variant, `${id}: its field`);
            assert.deepEqual(p.sliders.map((sl: any) => [sl.value, sl.variant]), own.sliders, `${id}: its sliders`);
            const n = (await saves()).length;
            await page.mouse.click(p.field.x + p.field.width * 0.75, p.field.y + p.field.height / 2);
            assert.equal((await saves()).length, n + 1, `${id}: its field picks a colour`);
            assert.equal((await saves()).at(-1).background.colors.length, 1);
            // (Each part's appearance buttons carry Margin's label as their title.)
            const look = await ev(() => { const b = document.querySelector('m-picker [role="radio"][title="Dark appearance"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
            assert.ok(look, `${id}: its dark appearance button`);
            await page.mouse.click(look!.x, look!.y);
            assert.equal((await saves()).at(-1).background.appearance, 'dark', `${id}: its appearance button saves`);
            const done = await ev(() => T.rtBoxText('m-picker button', 'Done'));
            assert.ok(done, `${id}: its Done`);
            await page.mouse.click(done!.x, done!.y);
            assert.equal((await ev(() => T.rtPanel())).open, false, `${id}: Done closes it`);
            await ev(() => T.rtDispatch('space.editBackground', 'personal'));
          }
          await page.keyboard.press('Escape');
          assert.equal((await ev(() => T.rtPanel())).open, false, `${id}: closed`);
        }
      });

      // Its glass (M2.9 step 5): a host with the system's materials (Margin.app's), answering after 250 ms.
      const asked = () => ev(() => T.rtMaterials());
      const isOpen = async () => (await ev(() => T.rtPanel())).open;

      await t.test('glass: the materials asked for as it opens, the panel made once they\'re answered, given back as it closes', async () => {
        await mount(ARCADIA, 'arcadia', [], { materials: 250 });
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        assert.deepEqual(await asked(), [true]);
        assert.equal(await isOpen(), false, 'not made before the answer (its sheet read with them on)');
        await page.waitForFunction(() => T.rtPanel().open);
        const n = (await saves()).length;
        const p = (await parts())!;
        await page.mouse.click(p.field.x + p.field.width * 0.7, p.field.y + p.field.height / 2);
        assert.equal((await saves()).length, n + 1, 'it works as ever: a click on the field saved');
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        assert.equal(await isOpen(), true, 'opened again while open: made at once');
        assert.deepEqual(await asked(), [true], 'held already: not asked again');
        await click((await parts())!.done);
        assert.equal(await isOpen(), false);
        assert.deepEqual(await asked(), [true, false], 'given back as it closes');
      });

      await t.test('glass: opened again before the answer: that same answer waited for, asked once', async () => {
        const before = (await asked()).length;
        await ev(() => { T.rtDispatch('space.editBackground', 'personal'); T.rtDispatch('space.editBackground', 'personal'); });
        assert.deepEqual((await asked()).slice(before), [true], 'asked once');
        assert.equal(await isOpen(), false, 'not made before the answer');
        await page.waitForFunction(() => T.rtPanel().open);
        await page.keyboard.press('Escape');
        assert.deepEqual((await asked()).slice(before), [true, false]);
      });

      await t.test('glass: an open still waiting ends at a press outside, or another space shown, and gives them back', async () => {
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        await page.mouse.click(700, 400); // (the page's place)
        assert.deepEqual((await asked()).slice(-2), [true, false]);
        await page.waitForTimeout(400);
        assert.equal(await isOpen(), false, 'a press outside: never made');
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        await ev(() => T.rtChange('switchSpace', 'work'));
        await ev(() => T.rtFrames(2));
        assert.deepEqual((await asked()).slice(-2), [true, false]);
        await page.waitForTimeout(400);
        assert.equal(await isOpen(), false, 'another space shown: never made');
        await ev(() => T.rtChange('switchSpace', 'personal'));
        await ev(() => T.rtFrames(2));
      });

      await t.test('glass: not asked for while Settings is on screen (drawn solid); Settings come while it holds them closes it', async () => {
        const before = (await asked()).length;
        await ev(() => T.rtSetUi({ settingsPage: true }));
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        assert.equal(await isOpen(), true, 'made at once');
        assert.equal((await asked()).length, before, 'not asked for');
        await page.keyboard.press('Escape');
        assert.equal(await isOpen(), false);
        assert.equal((await asked()).length, before, 'nothing to give back');
        await ev(() => T.rtSetUi({ settingsPage: false }));
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        await page.waitForFunction(() => T.rtPanel().open);
        await ev(() => T.rtSetUi({ settingsPage: true }));
        await ev(() => T.rtFrames(2));
        assert.equal(await isOpen(), false, 'Settings come: closed');
        assert.deepEqual((await asked()).slice(-2), [true, false]);
        await ev(() => T.rtSetUi({ settingsPage: false }));
      });

      await t.test('glass: not asked for with more contrast asked for (drawn solid)', async () => {
        await page.emulateMedia({ contrast: 'more' });
        const before = (await asked()).length;
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        assert.equal(await isOpen(), true, 'made at once');
        assert.equal((await asked()).length, before, 'not asked for');
        await page.keyboard.press('Escape');
        await page.emulateMedia({ contrast: 'no-preference' });
      });

      await t.test('glass: the runtime gone while it holds them gives them back', async () => {
        await ev(() => T.rtDispatch('space.editBackground', 'personal'));
        await page.waitForFunction(() => T.rtPanel().open);
        await ev(() => (T as Harness & { unmountRuntime(): void }).unmountRuntime());
        assert.deepEqual((await asked()).slice(-2), [true, false]);
      });

      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
