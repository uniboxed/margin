// What Margin draws itself (app/shared/ui/own-surfaces.ts), opened one after another in every built-in theme: whatever a
// theme says of them, each has every control it has in Arcadia, with its name, reachable; its words can be read on what
// they're on (4.5:1), light and dark; and it stays inside the window. And an imported theme's word on them: its colours,
// moved where they couldn't be read, and nothing else of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import type { Harness } from './harness.ts';
import { closeOwn, mountOwn, openOwn, OWN_VIEWS, ownPage, readOwn, type OwnView } from './own-page.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

declare const T: Harness;
const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const VIEWS = Object.keys(OWN_VIEWS) as OwnView[];


for (const [engineName, engine] of ENGINES) {
  test(`what Margin draws itself, in every theme, ${engineName}: every control there and named, every word readable, light and dark`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const every = async (id: string) => {
        const { page, errors } = await ownPage(browser, script);
        const controls = new Map<OwnView, Set<string>>(), wrong: string[] = [];
        for (const store of [false, true]) {
          const views = VIEWS.filter((v) => ['store', 'store-theme', 'try-bar'].includes(v) === store);
          await mountOwn(page, id, { shown: views[0] });
          for (const view of views) {
            const box = await openOwn(page, view);
            for (const mode of ['light', 'dark'] as const) {
              await page.emulateMedia({ colorScheme: mode });
              await page.evaluate(() => T.rtFrames(2)); // (a ground Margin draws follows with the next frame)
              const it = await readOwn(view, box);
              wrong.push(...[...it.poor, ...it.out].map((w) => `${mode} ${w}`));
              if (mode === 'light') controls.set(view, new Set(it.controls));
            }
            await page.emulateMedia({ colorScheme: 'light' });
            // (The store's three are one after another in the same page.)
            if (!store) await closeOwn(page);
          }
        }
        const picker = await page.locator('m-picker').count() > 0; // (Edit Theme Color drawn by the theme: its buttons are picker-part.test.ts's)
        await page.close();
        return { controls, wrong, errors, picker };
      };
      const model = await every('arcadia');
      for (const view of VIEWS) if (view !== 'tooltip') assert.ok(model.controls.get(view)!.size > 1, `${view} has its controls`);
      const ids = themesInScope(PACKAGE_THEMES.map((id) => [id] as const)).map(([id]) => id);
      // (Two at once: each its own page.)
      const left = [...ids], one = async () => {
        for (let id = left.shift(); id; id = left.shift()) {
          const theme = id;
          await t.test(theme, async () => {
            const it = theme === 'arcadia' ? model : await every(theme);
            // (In Luna the theme's page is another theme's, with its own options.)
            for (const [view, all] of model.controls) if ((theme !== 'luna' || view !== 'store-theme') && (view !== 'picker' || !it.picker)) assert.deepEqual([...all].filter((c) => !it.controls.get(view)!.has(c)), [], `${view} has every control`);
            assert.deepEqual(it.wrong, []);
            assert.deepEqual(it.errors, []);
          });
        }
      };
      await Promise.all([one(), one()]);
    } finally {
      await browser.close();
    }
  });
}

// The smallest window Margin has (MarginWindow.swift `minimum`) is lower than Edit Theme Color is high.
for (const [engineName, engine] of ENGINES) {
  test(`Edit Theme Color in the lowest window, ${engineName}: inside it, its last button reached, the color field as high as ever`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of ['arcadia', 'gray', 'material']) {
        const { page, errors } = await ownPage(browser, script, { width: 640, height: 420 });
        await mountOwn(page, id, { shown: 'picker' });
        const panel = await openOwn(page, 'picker'), box = (await panel.boundingBox())!;
        assert.ok(box.y >= 0 && box.y + box.height <= 420, `${id}: ${Math.round(box.y)} to ${Math.round(box.y + box.height)}`);
        // (Windows 95 has its own, with a field of its own height.)
        if (id !== 'gray') assert.equal(Math.round((await panel.locator('.field').boundingBox())!.height), 250, id);
        await panel.getByRole('button', { name: 'Done', exact: true }).click(); // (scrolled to, as by a wheel or Tab)
        await panel.waitFor({ state: 'detached' });
        await page.close();
        assert.deepEqual(errors, []);
      }
    } finally {
      await browser.close();
    }
  });
}

// Its bar in every theme whose picker is Margin's panel: the button of the colors' rule comes with the second one and nothing
// else in the bar moves for it, or for how many there are, so a second press where + was is a press on +.
// Scope first. Otherwise a named look with its own picker gets added back in Arcadia's place.
const PANELLED = themesInScope(PACKAGE_THEMES.map((id) => [id] as const)).map(([id]) => id).filter((id) => !existsSync(join(themeDir(id), 'parts/picker.html')));
for (const [engineName, engine] of ENGINES) {
  test(`Edit Theme Color's bar in every theme it's Margin's in, ${engineName}: − and + stay where they are, none over another`, { skip: absent(engine) || !PANELLED.length }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const id of PANELLED) {
        const { page, errors } = await ownPage(browser, script);
        await mountOwn(page, id, { shown: 'picker' });
        const panel = await openOwn(page, 'picker');
        const button = (name: string) => panel.getByRole('button', { name, exact: true });
        const plus = await button('Add a color').boundingBox();
        const bar = () => panel.evaluate((el) => [...el.querySelectorAll<HTMLElement>('.wheel, .pm button, .own')].filter((b) => b.offsetWidth).map((b) => {
          const { left, right } = b.getBoundingClientRect();
          return { is: b.className || 'pm', left, right, cut: b.scrollWidth > b.clientWidth };
        }));
        const start = await bar(), field = (await panel.locator('.field').boundingBox())!;
        assert.deepEqual(start.map((b) => b.is), ['pm', 'pm', 'own'], `${id}: no rule with no color`);
        const middle = (start[0].left + start[1].right) / 2;
        assert.ok(Math.abs(middle - (field.x + field.width / 2)) < 1, `${id}: − and + in the middle, ${middle}`);
        for (const colors of [1, 2, 3]) {
          await page.mouse.click(plus!.x + plus!.width / 2, plus!.y + plus!.height / 2);
          for (const turned of colors > 1 ? [false, true] : [false]) { // (both rules' words)
            if (turned) await panel.locator('.wheel').click();
            const now = await bar(), rest = now.filter((b) => b.is !== 'wheel');
            assert.equal(await panel.locator('[m-knob]:visible').count(), colors, `${id}: a press in the same place, a color more`);
            assert.deepEqual(rest.map((b) => [b.left, b.right]), start.map((b) => [b.left, b.right]), `${id}: with ${colors}, nothing moved`);
            assert.equal(now.length - rest.length, colors > 1 ? 1 : 0, `${id}: the rule with ${colors}`);
            for (const [i, b] of now.slice(1).entries()) assert.ok(b.left >= now[i].right, `${id}: side by side, none over another: ${JSON.stringify(now)}`);
            assert.deepEqual(now.filter((b) => b.cut), [], `${id}: whole words`);
          }
        }
        await page.close();
        assert.deepEqual(errors, []);
      }
    } finally {
      await browser.close();
    }
  });
}

// An imported theme says its colours and corners, read apart from its sheet and lent to the panels (ui/panel-root.ts lend).
for (const [engineName, engine] of ENGINES) {
  test(`what Margin draws itself over an imported theme, ${engineName}: its colours and corners, moved where words couldn't be read; not its type, its blocks or anything it doesn't say`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const views = ['picker', 'easel', 'boost'] as const satisfies readonly OwnView[];
      // (The site panel is in the page: the theme's own sheet draws it, so it's only read here.)
      const look = async (says: string) => {
        const { page, errors } = await ownPage(browser, script);
        await mountOwn(page, 'my-theme', { says });
        const out = new Map<OwnView, { ground: string, corner: string, ink: string, font: string }>(), wrong: string[] = [];
        for (const view of [...views, 'site-panel'] as const) {
          const box = await openOwn(page, view);
          out.set(view, await box.evaluate((el) => {
            const s = getComputedStyle(el);
            return { ground: s.backgroundColor, corner: s.borderTopLeftRadius, ink: s.color, font: s.fontFamily };
          }));
          wrong.push(...(await readOwn(view, box)).poor);
          await closeOwn(page);
        }
        await page.close();
        assert.deepEqual(errors, []);
        assert.deepEqual(wrong, []);
        return out;
      };
      const none = await look(''), said = await look(`
.my-theme { --own-paper: #102030; --own-ink: #182838; --own-key: #14283c; --own-button: #203448; --own-on-button: #203448; --own-r: 3px; --own-font: "Press Start 2P"; }
@layer margin-panels { :host, .panel, main { background: #ff0000 !important; } }`);
      for (const view of views) {
        const [a, b] = [none.get(view)!, said.get(view)!];
        assert.notEqual(a.ground, b.ground, `${view}: Margin's own ground with nothing said`);
        assert.equal(b.ground, 'rgb(16, 32, 48)', `${view}: the theme's ground`);
        assert.notEqual(b.ink, 'rgb(24, 40, 56)', `${view}: words that couldn't be read, moved`);
      }
      assert.equal(said.get('picker')!.corner, '3px', "the theme's corner");
      for (const view of views) {
        assert.equal(said.get(view)!.font, none.get(view)!.font, `${view}: Margin's own type`);
        assert.doesNotMatch(said.get(view)!.font, /Press Start/);
      }
    } finally {
      await browser.close();
    }
  });
}
