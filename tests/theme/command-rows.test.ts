// The command bar's command rows (docs/ARC-COMMAND-BAR.md step 5) in every built-in theme, in Playwright's WebKit and
// Chromium (headless): Tab with nothing typed enters the Actions scope (its pill; Margin's commands only; Tab again
// leaves it); each command row draws its icon in a box, its title's words and capsules (a space's with its icon, a
// folder's), its key caps; a greyed one is drawn fainter and runs nothing (the bar stays open); Enter runs one through
// the UI's actions (Toggle Sidebar: updateSettings; New Window: newWindow, the pick told to the host for the core to
// learn). The rows are the core's (tests/fixtures/commands.json, margin-core library/commands.rs's own text). A long
// item title is cut on one line in its row and in the palette, whole in its tooltip. Pictures of each theme's bar, light and dark, are written to MARGIN_SHOTS (a
// folder) when it's set, to look at.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = themesInScope([
  ['arcadia', ARCADIA, []],
  ['my-theme', EXAMPLE, ['Press Start 2P', 'Pixelify Sans']],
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
          await ev((keys) => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac', features: { shortcuts: keys, themeStore: true, privateWindows: true } } }), MAC_KEYS);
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
              // (A key each on a cap; or their signs in a row, as MS-DOS writes them.)
              caps: el.querySelector('.cap') ? [...el.querySelectorAll('.cap')].map((c) => c.textContent!.trim()) : [...el.querySelector('.keycaps')?.textContent?.trim() ?? ''],
              // (Macintosh has no gray: its words are cut out of a pattern, every other point; so is MS-DOS's picture. NeXTSTEP's are another gray, and its picture is fainter.)
              faded: Number(getComputedStyle(el.querySelector('.cmd-title') ?? el).opacity) < 0.8 || Number(getComputedStyle(el).opacity) < 0.8
                || getComputedStyle(el.querySelector('.cmd-words') ?? el).webkitTextFillColor === 'rgba(0, 0, 0, 0)'
                || Number(getComputedStyle(box ?? el).opacity) < 0.8 || !!box && getComputedStyle(box).webkitMaskImage !== 'none',
              selected: el.getAttribute('aria-selected') === 'true' || el.classList.contains('on'),
            };
          }));
          const open = async () => {
            await ev(() => T.rtDispatch('palette.open'));
            await page.waitForFunction(() => document.activeElement?.getAttribute('m-input') === 'palette', null, { timeout: scaled(3000) });
          };

          // (Ported from tests/e2e/icons-titles.test.ts, "a long title is cut in the row and in the palette, whole in
          // its tooltip". Once per theme and engine: the light scheme's run.)
          if (scheme === 'light') await t.test('a long title is cut on one line in its row and in the palette, whole in its tooltip', async () => {
            const tabId = (await ev(() => T.rtTodayIds(1)))[0];
            const title = `The river remembers: ${'a long read about the quiet city, its bridges and the people who cross them each morning, '.repeat(3)}`.slice(0, 200).trim();
            assert.ok(title.length >= 190, `a long title (${title.length})`);
            await ev(([i, s]) => T.rtChange('retitle', i, s), [tabId, title] as const);
            // The drawn text whose words are exactly the title (its row's, then the palette result's), as its box,
            // its row's and its tooltip read it.
            const cut = (inPalette: boolean) => ev(([s, p]) => {
              const leaf = [...document.querySelectorAll<HTMLElement>('body *')].find((el) => el.children.length === 0 && el.textContent!.trim() === s
                && el.getBoundingClientRect().width > 0 && !!el.closest('.palette-row, .result') === p);
              if (!leaf) return null;
              const row = leaf.closest<HTMLElement>(p ? '.palette-row, .result' : 'a, button')!;
              const style = getComputedStyle(leaf);
              const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
              const box = leaf.getBoundingClientRect();
              return { scroll: leaf.scrollWidth, client: leaf.clientWidth, overflow: style.textOverflow, lines: Math.round(box.height / line), right: box.right, rowRight: row.getBoundingClientRect().right, tooltip: row.getAttribute('title'), name: row.getAttribute('title') ?? row.getAttribute('aria-label') };
            }, [title, inPalette] as const);
            const inRow = await cut(false);
            assert.ok(inRow, 'its row draws the whole title');
            // (Mondrian's newest tabs are blocks: their names on up to three lines.)
            if ((id as string) === 'blocks') assert.ok(inRow.lines <= 3, `on three lines at most (${inRow.lines})`);
            else {
              assert.ok(inRow.scroll > inRow.client, `wider than its row (${inRow.scroll} > ${inRow.client})`);
              assert.equal(inRow.overflow, 'ellipsis');
              assert.equal(inRow.lines, 1, 'on one line');
            }
            assert.ok(inRow.right <= inRow.rowRight + 0.5, 'kept inside the row');
            assert.equal(inRow.name, title, 'the row says the whole title (its tooltip, or its accessible name)');
            await open();
            await page.keyboard.type('river remembers');
            await page.waitForFunction((s) => [...document.querySelectorAll('.palette-row, .result')].some((r) => r.getAttribute('title') === s), title, { timeout: scaled(3000) });
            const inPalette = await cut(true);
            assert.ok(inPalette, 'the palette\'s result draws the whole title');
            assert.equal(inPalette.tooltip, title, 'the whole title as its tooltip');
            assert.ok(inPalette.scroll > inPalette.client, `cut (${inPalette.scroll} > ${inPalette.client})`);
            assert.equal(inPalette.overflow, 'ellipsis');
            assert.equal(inPalette.lines, 1, 'on one line');
            assert.ok(inPalette.right <= inPalette.rowRight + 0.5, 'kept inside its result');
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(3000) });
          });

          await t.test(`${scheme}: Tab with nothing typed: the Actions scope, its pill, commands only; Tab again leaves it`, async () => {
            await open();
            await page.keyboard.press('Tab');
            await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.site === 'actions', null, { timeout: scaled(3000) });
            const pill = await ev(() => document.querySelector('.site-pill, [class*="site-pill"]')?.textContent?.trim() ?? null);
            assert.match(pill ?? '', /actions/i, 'the pill says Actions');
            const vm = await ev(() => (window as any).__rt.runtime.vm.palette.rows.map((r: { id: string }) => r.id));
            assert.ok(vm.length > 20 && vm.every((r: string) => r.startsWith('cmd:')), 'commands only');
            await page.keyboard.press('Tab');
            await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.site == null, null, { timeout: scaled(3000) });
            await page.keyboard.press('Escape');
          });

          await t.test(`${scheme}: a space's command, a folder's, a key's, a greyed one: as Arc's`, async () => {
            await open();
            await page.keyboard.press('Tab');
            await page.keyboard.type('work');
            await page.waitForFunction(() => document.querySelectorAll('.cmd-icon').length > 0, null, { timeout: scaled(3000) });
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
            await page.waitForFunction(() => document.querySelectorAll('.cmd-chip-name').length > 0, null, { timeout: scaled(3000) });
            rows = await drawn();
            assert.equal(rows.find((r) => r.id === 'cmd:pin-to-folder:f-read')?.capsules.join(), 'Reading');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await open();
            await page.keyboard.press('Tab');
            await page.keyboard.type('split');
            await page.waitForFunction(() => document.querySelectorAll('.cmd-icon').length > 2, null, { timeout: scaled(3000) });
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
            await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows[0]?.id === 'cmd:toggle-sidebar', null, { timeout: scaled(3000) });
            const row = (await drawn()).find((r) => r.id === 'cmd:toggle-sidebar')!;
            assert.deepEqual([row.icon, row.selected], [true, true], 'first, an exact alias\'s');
            assert.ok(row.caps.length >= 2, `its key: ${row.caps}`);
            if (SHOTS) writeFileSync(join(SHOTS, `${id}-${engineName}-${scheme}-typed.png`), await page.screenshot({ animations: 'disabled' }));
            await ev(() => T.rtSentClear());
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(3000) });
            const sent = await ev(() => T.rtSent());
            assert.deepEqual(sent.filter(([type]) => type === 'updateSettings').map(([, p]) => Object.keys(p.patch)), [['sidebarPinnedOpen']]);
          });

          await t.test(`${scheme}: New Window through the palette: the core's command, its key, a window asked (newWindow); the pick told`, async () => {
            await open();
            await page.keyboard.type('new window');
            await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows[0]?.id === 'cmd:new-window', null, { timeout: scaled(3000) });
            const row = (await drawn()).find((r) => r.id === 'cmd:new-window')!;
            assert.deepEqual([row.icon, row.faded, row.caps], [true, false, ['⌘', 'N']], 'its icon, its key: ⌘N');
            await ev(() => T.rtSentClear());
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(3000) });
            const sent = await ev(() => T.rtSent());
            assert.deepEqual(sent.filter(([type]) => type === 'newWindow'), [['newWindow', { windowId: 1, fromWindowId: 1 }]]);
            assert.deepEqual((await ev(() => T.rtPalettePicks())).at(-1), ['new window', 'cmd:new-window'], 'what was typed and the row: for the core to learn');
          });

          await t.test(`${scheme}: a private window by command and a private search never teach the command bar`, async () => {
            const picks = await ev(() => T.rtPalettePicks());
            for (const [query, key, payload] of [['incognito', 'Enter', {}], ['secret search words', 'Shift+Meta+Enter', { query: 'secret search words' }]] as const) {
              await open();
              await page.keyboard.type(query);
              const wanted = key === 'Enter' ? 'cmd:private-window' : 'go';
              // A one-word alias can follow the search row. Select the command before pressing Return.
              await page.waitForFunction(([id, text]) => {
                const palette = (window as any).__rt.runtime.vm.palette;
                return palette.query === text && palette.rows.slice(0, 2).some((r: { id: string }) => r.id === id);
              }, [wanted, query], { timeout: scaled(3000) });
              if (await ev(() => (window as any).__rt.runtime.vm.palette.selected) !== wanted) await page.keyboard.press('ArrowDown');
              await page.waitForFunction((id) => (window as any).__rt.runtime.vm.palette.selected === id, wanted, { timeout: scaled(3000) });
              await ev(() => T.rtSentClear());
              await page.keyboard.press(key);
              await page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open, null, { timeout: scaled(3000) });
              assert.deepEqual((await ev(() => T.rtSent())).filter(([type]) => type === 'private.open'), [['private.open', { windowId: 1, ...payload }]]);
              assert.deepEqual(await ev(() => T.rtPalettePicks()), picks);
            }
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
