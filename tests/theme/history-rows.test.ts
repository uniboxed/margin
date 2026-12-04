// Margin's own history in the command bar (docs/ARC-COMMAND-BAR.md Part 3 step 7, margin-core library/history.rs), in
// every built-in theme, in Playwright's WebKit and Chromium (headless), light and dark: what's typed is asked of the
// host (Margin.app's core answers with its best pages: here, the state's `history` set by hand); a history row draws
// its title, its address after it and "History"; its ✕ ("Delete Suggestion") shows on the selected or hovered row only,
// its hover visibly its own; a click on it forgets the page (the host's `forgetHistory`), the bar staying open; ⇧⌫ on a
// row reached with ↓ does the same. Pictures of each theme's bar, light and dark (the ✕ hovered), are written to
// MARGIN_SHOTS (a folder) when it's set, to look at. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = themesInScope([
  ['arcadia', ARCADIA, []],
  ['liquid-glass', GLASS, []],
  ['material', MATERIAL, ['Google Sans Flex']],
  ['neubrutalism', NEO, ['Archivo Black', 'Space Grotesk']],
  ['pixel', PIXEL, ['Press Start 2P', 'Pixelify Sans']],
] as const);
const script = harnessScript();
const SHOTS = process.env.MARGIN_SHOTS ?? '';
const NOW = Date.now();
const ROWS = [
  { url: 'https://www.rust-lang.org/', title: 'Rust Programming Language', key: 'hist:00000000000000a1', visits: 6, last: NOW - 3_600_000, searchPage: false },
  { url: 'https://doc.rust-lang.org/rust-by-example/', title: 'Rust by Example', key: 'hist:00000000000000a2', visits: 2, last: NOW - 86_400_000, searchPage: false },
  { url: 'https://crates.io/search?q=rusty', title: '', key: 'hist:00000000000000a3', visits: 1, last: NOW - 2 * 86_400_000, searchPage: false },
];

// A history row as drawn: its id, its words, its ✕ (whether it shows, its box, its colours), whether it's selected.
type Drawn = { id: string, text: string, selected: boolean, x: { shown: boolean, w: number, h: number, inRow: boolean, color: string, bg: string, shadow: string } | null };

for (const [engineName, engine] of ENGINES) {
  for (const [id, dir, fonts] of THEMES) {
    test(`${id}'s history rows in ${engineName}`, { skip: absent(engine) }, async (t) => {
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
          await ev(() => T.mountRuntime({ width: 1440, height: 900, container: 'document', platform: { browser: 'safari', os: 'mac', features: { history: true } } }));
          const drawn = () => ev(() => {
            const rt = (window as any).__rt.runtime;
            const ids = new Set(rt.vm.palette.rows.filter((r: { isHistory: boolean }) => r.isHistory).map((r: { id: string }) => r.id));
            return [...document.querySelectorAll('.palette-row, .result')].filter((el) => ids.has(rt.view.actionOf(el)?.arg)).map((el): Drawn => {
              const x = el.querySelector<HTMLElement>('.row-x');
              const box = x?.getBoundingClientRect();
              const row = el.getBoundingClientRect();
              const cs = x ? getComputedStyle(x) : null;
              return {
                id: rt.view.actionOf(el).arg,
                text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
                selected: el.getAttribute('aria-selected') === 'true' || el.classList.contains('on'),
                x: x && box && cs ? {
                  shown: cs.visibility === 'visible' && Number(cs.opacity) > 0.5,
                  w: box.width, h: box.height,
                  inRow: box.left >= row.left && box.right <= row.right + 0.5 && box.top >= row.top - 0.5 && box.bottom <= row.bottom + 0.5,
                  color: cs.color, bg: cs.backgroundColor, shadow: cs.boxShadow,
                } : null,
              };
            });
          });
          const open = async () => {
            await ev(() => T.rtDispatch('palette.open'));
            await page.waitForFunction(() => document.activeElement?.getAttribute('m-input') === 'palette', null, { timeout: scaled(3000) });
          };
          const shot = (name: string) => (SHOTS ? (mkdirSync(SHOTS, { recursive: true }), page.screenshot({ animations: 'disabled' }).then((b) => writeFileSync(join(SHOTS, `${id}-${engineName}-${scheme}-${name}.png`), b))) : Promise.resolve());

          await t.test(`${scheme}: what's typed asked; the core's pages drawn as History rows, the ✕ on the selected one only`, async () => {
            await open();
            await ev((rows) => T.rtHistory('rust', rows), ROWS);
            await page.keyboard.type('rust');
            await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows.filter((r: { isHistory: boolean }) => r.isHistory).length === 3, null, { timeout: scaled(3000) });
            assert.ok((await ev(() => T.rtHistoryAsked())).includes('rust'), 'what\'s typed asked of the host');
            const rows = await drawn();
            assert.equal(rows.length, 3, `drawn: ${JSON.stringify(rows.map((r) => r.id))}`);
            const top = rows.find((r) => r.id === 'history:00000000000000a1')!;
            assert.equal(top.selected, true, 'often visited, its title typed from its start: the top hit');
            assert.match(top.text, /Rust Programming Language/);
            assert.match(top.text, /History/i, 'says where it\'s from');
            if (id !== 'neubrutalism' && id !== 'pixel') assert.match(top.text, /rust-lang\.org/, 'its address after its title');
            const untitled = rows.find((r) => r.id === 'history:00000000000000a3')!;
            assert.match(untitled.text, /crates\.io/, 'no title: its address');
            assert.ok(top.x, 'a ✕ in the row');
            assert.deepEqual([top.x!.shown, top.x!.inRow], [true, true], 'shown on the selected row, inside it');
            assert.ok(top.x!.w >= 16 && top.x!.h >= 16, `big enough to hit: ${top.x!.w}×${top.x!.h}`);
            for (const r of rows.filter((x) => !x.selected)) assert.equal(r.x?.shown, false, `${r.id}: hidden unless hovered or selected`);
            await shot('history');
          });

          await t.test(`${scheme}: the ✕ hovered (its own look), pressed: the page forgotten, the bar open`, async () => {
            const before = (await drawn()).find((r) => r.id === 'history:00000000000000a1')!.x!;
            await page.locator('.row-x').first().hover();
            await page.waitForTimeout(250); // (any transition on its hover)
            const after = (await drawn()).find((r) => r.id === 'history:00000000000000a1')!.x!;
            assert.ok(after.shown, 'still shown');
            assert.notDeepEqual([after.color, after.bg, after.shadow], [before.color, before.bg, before.shadow], 'its hover visibly its own');
            await shot('history-hover');
            await page.locator('.row-x').first().click();
            await page.waitForFunction(() => !(window as any).__rt.runtime.vm.palette.rows.some((r: { id: string }) => r.id === 'history:00000000000000a1'), null, { timeout: scaled(3000) });
            assert.deepEqual(await ev(() => T.rtForgotten()), ['https://www.rust-lang.org/']);
            assert.equal(await ev(() => (window as any).__rt.runtime.ui.palette.open), true, 'the bar stays open');
            assert.equal(await ev(() => document.activeElement?.getAttribute('m-input')), 'palette', 'the field keeps the keys');
          });

          await t.test(`${scheme}: ⇧⌫ on a history row reached with ↓ forgets it; typed with ⇧ held, a ⌫ only deletes a letter`, async () => {
            // (Typing "R" with ⇧ and correcting it, ⇧ still held: a letter deleted, nothing forgotten.)
            await page.keyboard.down('Shift');
            await page.keyboard.press('KeyX');
            await page.keyboard.press('Backspace');
            await page.keyboard.up('Shift');
            assert.equal(await ev(() => (window as any).__rt.runtime.ui.palette.query), 'rust');
            assert.equal((await ev(() => T.rtForgotten())).length, 1);
            // (The selected row, a history one, isn't deleted by ⇧⌫ before ↑/↓ reached a row: nothing was forgotten above.)
            const at = await ev(() => (window as any).__rt.runtime.vm.palette.rows.findIndex((r: { id: string }) => r.id === 'history:00000000000000a3'));
            assert.ok(at > 0, `crates.io's page still there, below the first row: ${at}`);
            const selected = await ev(() => (window as any).__rt.runtime.vm.palette.rows.findIndex((r: { selected: boolean }) => r.selected));
            for (let i = selected; i < at; i++) await page.keyboard.press('ArrowDown');
            await page.keyboard.press('Shift+Backspace');
            await page.waitForFunction(() => !(window as any).__rt.runtime.vm.palette.rows.some((r: { id: string }) => r.id === 'history:00000000000000a3'), null, { timeout: scaled(3000) });
            assert.deepEqual((await ev(() => T.rtForgotten())).at(-1), 'https://crates.io/search?q=rusty');
            assert.equal(await ev(() => (window as any).__rt.runtime.ui.palette.query), 'rust', 'what\'s typed untouched');
            assert.ok(await ev(() => (window as any).__rt.runtime.vm.palette.rows.some((r: { id: string }) => r.id === 'history:00000000000000a2')), 'the other page kept');
            await page.keyboard.press('Escape');
          });

          await t.test(`${scheme}: "Keep history" off: no History rows`, async () => {
            await ev(() => T.rtSettings({ keepHistory: false }));
            await open();
            await ev((rows) => T.rtHistory('rust', rows), ROWS);
            await page.keyboard.type('rust');
            await page.waitForFunction(() => (window as any).__rt.runtime.vm.palette.rows.length > 0, null, { timeout: scaled(3000) });
            assert.equal(await ev(() => (window as any).__rt.runtime.vm.palette.rows.filter((r: { isHistory: boolean }) => r.isHistory).length), 0);
            assert.equal(await ev(() => document.querySelectorAll('.row-x').length), 0, 'no ✕ drawn');
            await page.keyboard.press('Escape');
            await ev(() => T.rtSettings({ keepHistory: true }));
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
