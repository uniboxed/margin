// The command bar's command rows (docs/ARC-COMMAND-BAR.md step 5) in every built-in theme, in Playwright's WebKit and
// Chromium (headless): Tab with nothing typed enters the Actions scope (its pill; Margin's commands only; Tab again
// leaves it); each command row draws its icon in a box, its title's words and capsules (a space's with its icon, a
// folder's), its key caps; a greyed one is drawn fainter and runs nothing (the bar stays open); Enter runs one through
// the UI's actions (Toggle Sidebar: updateSettings; New Window: newWindow, the pick told to the host for the core to
// learn). The rows are the core's (tests/fixtures/commands.json, margin-core
// library/commands.rs's own text). Pictures of each theme's bar, light and dark, are written to MARGIN_SHOTS (a
// folder) when it's set, to look at.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { absent } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;

const ENGINES = [['webkit', webkit], ['chromium', chromium]] as const;
const THEMES = themesInScope([
  ['arcadia', ARCADIA, []],
  ['liquid-glass', GLASS, []],
  ['material', MATERIAL, ['Google Sans Flex']],
  ['neubrutalism', NEO, ['Archivo Black', 'Space Grotesk']],
  ['pixel', PIXEL, ['Press Start 2P', 'Pixelify Sans']],
] as const);
const script = harnessScript();
const COMMANDS = JSON.parse(readFileSync(new URL('../fixtures/commands.json', import.meta.url), 'utf8'));
const MAC_KEYS = JSON.parse(readFileSync(new URL('../fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).mac;
const SHOTS = process.env.MARGIN_SHOTS ?? '';

// The command rows as drawn: each one's id, whether its icon image shows (in a box), its title's text, its capsules'
// names, its key caps, its opacity and whether it's the selected one.
type Drawn = { id: string, icon: boolean, iconBox: boolean, text: string, capsules: string[], caps: string[], faded: boolean, selected: boolean };

for (const [engineName, engine] of ENGINES) {
  for (const [id, dir, fonts] of THEMES) {
    test(`${id}'s command rows in ${engineName}`, { skip: absent(engine) }, async (t) => {
      const browser = await engine.launch({ headless: true });
      try {
        for (const scheme of ['light', 'dark'] as const) {
          const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (e) => errors.push(e.message));
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          const loaded = await ev(([p, theme, f]) => T.loadBuiltin(p, theme, [...f] as string[]), [themeForPage(dir), id, fonts] as const);
          assert.equal(loaded.ok, true, `${id} loads`);
          await ev((keys) => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac', features: { shortcuts: keys, themeStore: true } } }), MAC_KEYS);
          // The core's commands in the state, as Margin.app's window gets them.
          await ev((commands) => { const rt = (window as unknown as { __rt: HarnessRt }).__rt; rt.mock.state = { ...rt.mock.state, commands }; rt.host.setState(rt.mock.state); }, COMMANDS);
          // (Each row with a command's icon box: the theme's row element around it, its action's row id.)
          const drawn = () => ev(() => [...new Set([...document.querySelectorAll('.cmd-icon')].map((icon) => icon.closest('.palette-row, .result')!))].map((el): Drawn => {
            const img = [...el.querySelectorAll<HTMLImageElement>('.cmd-icon img')].find((i) => getComputedStyle(i).display !== 'none') ?? null;
            const box = el.querySelector('.cmd-icon');
            return {
              id: (window as any).__rt.runtime.view.actionOf(el)?.arg ?? el.getAttribute('data-id'),
              icon: !!img && img.complete && img.naturalWidth > 0 && img.getBoundingClientRect().width >= 10,
              iconBox: !!box && box.getBoundingClientRect().width >= 16,
              text: (el.querySelector('.cmd-title')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
              capsules: [...el.querySelectorAll('.cmd-chip-name')].map((c) => c.textContent!.trim()),
              caps: [...el.querySelectorAll('.cap')].map((c) => c.textContent!.trim()),
              faded: Number(getComputedStyle(el.querySelector('.cmd-title') ?? el).opacity) < 0.8 || Number(getComputedStyle(el).opacity) < 0.8,
              selected: el.getAttribute('aria-selected') === 'true' || el.classList.contains('on'),
            };
          }));
          const open = async () => {
            await ev(() => T.rtDispatch('palette.open'));
            await page.waitForFunction(() => document.activeElement?.getAttribute('m-input') === 'palette', null, { timeout: 3000 });
          };

          await t.test(`${scheme}: Tab with nothing typed: the Actions scope, its pill, commands only; Tab again leaves it`, async () => {
            await open();
            await page.keyboard.press('Tab');
            await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.site === 'actions', null, { timeout: 3000 });
            const pill = await ev(() => document.querySelector('.site-pill, [class*="site-pill"]')?.textContent?.trim() ?? null);
            assert.match(pill ?? '', /actions/i, 'the pill says Actions');
            const vm = await ev(() => (window as any).__rt.runtime.vm.palette.rows.map((r: { id: string }) => r.id));
            assert.ok(vm.length > 20 && vm.every((r: string) => r.startsWith('cmd:')), 'commands only');
            await page.keyboard.press('Tab');
            await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.site == null, null, { timeout: 3000 });
            await page.keyboard.press('Escape');
          });

          await t.test(`${scheme}: a space's command, a folder's, a key's, a greyed one: as Arc's`, async () => {
            await open();
            await page.keyboard.press('Tab');
            await page.keyboard.type('work');
            await page.waitForFunction(() => document.querySelectorAll('.cmd-icon').length > 0, null, { timeout: 3000 });
            let rows = await drawn();
            const work = rows.find((r) => r.id === 'cmd:focus-space:work')!;
            assert.ok(work, `Focus on Work drawn: ${JSON.stringify(rows.map((r) => r.id))}`);
            assert.deepEqual([work.icon, work.iconBox], [true, true], 'its icon, in its box');
            assert.equal(work.capsules.join(), 'Work', 'the space as a capsule');
            assert.match(work.text, /Focus on/);
            assert.deepEqual(work.caps, ['⌃', '2'], 'its key: the space\'s number');
            assert.equal(work.selected, true, 'the first row selected');
            if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${id}-${engineName}-${scheme}-space.png`), await page.screenshot({ animations: 'disabled' })); }
            // A folder's capsule; a greyed command fainter.
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await open();
            await page.keyboard.press('Tab');
            await page.keyboard.type('reading');
            await page.waitForFunction(() => document.querySelectorAll('.cmd-chip-name').length > 0, null, { timeout: 3000 });
            rows = await drawn();
            assert.equal(rows.find((r) => r.id === 'cmd:pin-to-folder:f-read')?.capsules.join(), 'Reading');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await open();
            await page.keyboard.press('Tab');
            await page.keyboard.type('split');
            await page.waitForFunction(() => document.querySelectorAll('.cmd-icon').length > 2, null, { timeout: 3000 });
            rows = await drawn();
            const add = rows.find((r) => r.id === 'cmd:add-split')!;
            const flip = rows.find((r) => r.id === 'cmd:flip-split')!;
            assert.deepEqual([add.faded, add.caps], [false, ['⌃', '⇧', '=']]);
            assert.equal(flip.faded, true, 'not in a split: greyed');
            if (SHOTS) writeFileSync(join(SHOTS, `${id}-${engineName}-${scheme}-split.png`), await page.screenshot({ animations: 'disabled' }));
            // A greyed one selected and Enter: nothing runs, the bar stays.
            const at = await ev(() => (window as any).__rt.runtime.vm.palette.rows.findIndex((r: { id: string }) => r.id === 'cmd:flip-split'));
            await ev((i) => T.rtSetUi({ palette: { ...(window as any).__rt.runtime.ui.palette, selected: i } }), at);
            await ev(() => T.rtSentClear());
            await page.keyboard.press('Enter');
            await page.waitForTimeout(50);
            assert.equal(await ev(() => (window as any).__rt.runtime.ui.palette.open), true, 'still open');
            assert.deepEqual(await ev(() => T.rtSent()), []);
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
          });

          await t.test(`${scheme}: Enter on a command runs it through the UI's actions (Toggle Sidebar: the setting saved)`, async () => {
            await open();
            await page.keyboard.type('toggle sidebar');
            await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows[0]?.id === 'cmd:toggle-sidebar', null, { timeout: 3000 });
            const row = (await drawn()).find((r) => r.id === 'cmd:toggle-sidebar')!;
            assert.deepEqual([row.icon, row.selected], [true, true], 'first, an exact alias\'s');
            assert.ok(row.caps.length >= 2, `its key: ${row.caps}`);
            if (SHOTS) writeFileSync(join(SHOTS, `${id}-${engineName}-${scheme}-typed.png`), await page.screenshot({ animations: 'disabled' }));
            await ev(() => T.rtSentClear());
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: 3000 });
            const sent = await ev(() => T.rtSent());
            assert.deepEqual(sent.filter(([type]) => type === 'updateSettings').map(([, p]) => Object.keys(p.patch)), [['sidebarPinnedOpen']]);
          });

          await t.test(`${scheme}: New Window through the palette: the core's command, its key, a window asked (newWindow); the pick told`, async () => {
            await open();
            await page.keyboard.type('new window');
            await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows[0]?.id === 'cmd:new-window', null, { timeout: 3000 });
            const row = (await drawn()).find((r) => r.id === 'cmd:new-window')!;
            assert.deepEqual([row.icon, row.faded, row.caps], [true, false, ['⌘', 'N']], 'its icon, its key: ⌘N');
            await ev(() => T.rtSentClear());
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: 3000 });
            const sent = await ev(() => T.rtSent());
            assert.deepEqual(sent.filter(([type]) => type === 'newWindow'), [['newWindow', { windowId: 1, fromWindowId: 1 }]]);
            assert.deepEqual((await ev(() => T.rtPalettePicks())).at(-1), ['new window', 'cmd:new-window'], 'what was typed and the row: for the core to learn');
          });

          assert.deepEqual(errors, []);
          await ev(() => T.unmountRuntime());
          await context.close();
        }
      } finally {
        await browser.close();
      }
    });
  }
}
