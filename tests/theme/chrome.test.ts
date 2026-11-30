// Margin's covers over Safari's own chrome (behaviors/chrome.ts, margin-core host/chrome.rs; Tirth, 2026-11-29: Safari's
// toolbar never shows, its own dialogs and find bar in Margin's theme) in all five built-in themes, in real engines
// (Playwright's WebKit and Chromium): each drawn inside its item's box (the page area's, or its split pane's), readable
// on its own ground, taking the pointer (Safari's own under it never does), its words Safari's as said, and a click on a
// button or a field the right action on Safari's own control.

import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = [['webkit', webkit], ['chromium', chromium]] as const;
const THEMES = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
const script = harnessScript();
const near = (a: number, b: number, e = 1) => Math.abs(a - b) <= e;
const readable = (p: { background: string, color: string } | null) => !!p && p.background !== 'rgba(0, 0, 0, 0)' && p.color !== p.background;
// WCAG contrast of sRGB colours, the text over its ground and the ground over the scheme's (what's under it).
const lum = ([r, g, b]: number[]) => { const f = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: Margin's covers over Safari's chrome in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        const tabs = (await ev(() => T.rtTodayIds(3))) as number[];
        const item = String(tabs[0]);
        const sent = async (type = 'chromeAction') => (await ev(() => T.rtSent())).filter(([t]) => t === type).map(([, p]) => p);

        // The toolbar a sheet holds down: Margin's bar over its band, its height, at the page area's top.
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: 52, dialog: null, find: null } });
        await frames();
        let c = await ev(() => T.rtChromeCovers());
        assert.equal(c.length, 1, 'one cover');
        assert.equal(c[0].inPane, false, 'one item shown: the page area\'s box');
        // (Safari's band is the box's top 52 pt, its border box's: a theme's frame over its edge, the bar inside it.)
        const band = (part: { top: number, height: number, left: number, width: number } | null, h: number) => !!part && part.top >= c[0].box.top - 0.5 && part.top <= c[0].box.top + 4 && near(part.top + part.height, c[0].box.top + h) && part.width >= c[0].box.width - 8;
        assert.ok(c[0].bar?.visible && c[0].bar.inside && band(c[0].bar, 52), `the bar over the toolbar's band: ${JSON.stringify(c[0])}`);
        assert.ok(readable(c[0].bar), `readable on its own ground: ${c[0].bar?.color} on ${c[0].bar?.background}`);
        assert.equal(c[0].bar?.pointer, 'auto', 'it takes the pointer: Safari\'s toolbar under it never does');
        const hits = await ev(() => T.rtPageHits());
        assert.ok(hits.some(([x, y, w, h]) => near(x, c[0].bar!.left) && near(y, c[0].bar!.top) && near(w, c[0].bar!.width) && near(h, c[0].bar!.height)), `its band Margin's to press: ${JSON.stringify(hits)}`);
        assert.ok((c[0].title ?? '') !== '', 'the item\'s title on it');

        // The find banner: Margin's find bar over it, Safari's field as typed and its count; its buttons and field act.
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: null, find: { value: 'margin', matches: '3 matches', height: 43 } } });
        await frames();
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c[0].bar, null, 'the bar gone with its sheet');
        assert.ok(c[0].find?.visible && c[0].find.inside && band(c[0].find, 43), `the find bar over the banner: ${JSON.stringify(c[0].find)}`);
        assert.ok(readable(c[0].find), `readable: ${c[0].find?.color} on ${c[0].find?.background}`);
        assert.equal(c[0].field?.text, 'margin', 'Safari\'s field as typed');
        assert.equal(c[0].matches, '3 matches', 'Safari\'s count');
        await ev(() => T.rtSentClear());
        for (const which of ['next', 'previous', 'done']) {
          const b = c[0].buttons.find((x) => x.find === which)!;
          assert.equal(b.role, 'button');
          await page.mouse.click(b.x, b.y);
        }
        await page.mouse.click(c[0].field!.left + 10, c[0].field!.top + c[0].field!.height / 2);
        await frames();
        assert.deepEqual(await sent(), [{ item, action: 'findNext' }, { item, action: 'findPrevious' }, { item, action: 'findDone' }, { item, action: 'focusFind' }]);

        // A page's `confirm`: Margin's card over the whole box, Safari's line naming the page, its buttons in order, the
        // last the default; a press of one presses Safari's.
        const confirm = { kind: 'confirm', from: 'From “example.com”:', message: 'Delete this draft?', value: null, buttons: ['Cancel', 'OK'] };
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: confirm, find: null } });
        await frames();
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c[0].kind, 'confirm');
        // (The whole box inside a theme's frame drawn over its edge.)
        assert.ok(c[0].dialog?.visible && c[0].dialog.inside && c[0].dialog.width >= c[0].box.width - 8 && c[0].dialog.height >= c[0].box.height - 8, `over the whole box: ${JSON.stringify(c[0].dialog)}`);
        assert.equal(c[0].dialog?.pointer, 'auto', 'the box Margin\'s while it\'s up');
        assert.ok(c[0].card?.visible && c[0].card.inside && readable(c[0].card), `its card, readable: ${JSON.stringify(c[0].card)}`);
        assert.equal(c[0].from, 'From “example.com”:', 'the page that asks, as Safari says it');
        assert.equal(c[0].message, 'Delete this draft?');
        assert.deepEqual(c[0].buttons.map((b) => [b.title, b.def]), [['Cancel', false], ['OK', true]]);
        await ev(() => T.rtSentClear());
        await page.mouse.click(c[0].buttons[0].x, c[0].buttons[0].y);
        await frames();
        assert.deepEqual(await sent(), [{ item, action: 'press', title: 'Cancel' }]);

        // Over Safari's own card whole when its box is said (at its middle, at least its size).
        const rect: [number, number, number, number] = [Math.round(c[0].box.width / 2 - 220), Math.round(c[0].box.height / 2 - 60), 440, 120];
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: { ...confirm, rect }, find: null } });
        await frames();
        c = await ev(() => T.rtChromeCovers());
        const card = c[0].card!;
        const sx = c[0].box.left + rect[0], sy = c[0].box.top + rect[1];
        assert.ok(card.left <= sx + 1 && card.top <= sy + 1 && card.left + card.width >= sx + rect[2] - 1 && card.top + card.height >= sy + rect[3] - 1 && card.inside,
          `Safari's own card under it whole: ${JSON.stringify(card)} over ${JSON.stringify([sx, sy, rect[2], rect[3]])}`);
        // A `prompt`: its text as typed; its field given Safari's keys at a click.
        const prompt = { kind: 'prompt', from: 'From “example.com”:', message: 'Your name?', value: 'Tirth', buttons: ['Cancel', 'OK'] };
        await ev((m) => T.rtHostChrome(m), { [item]: { bar: null, dialog: prompt, find: null } });
        await frames();
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c[0].field?.text, 'Tirth');
        await ev(() => T.rtSentClear());
        await page.mouse.click(c[0].field!.left + 10, c[0].field!.top + c[0].field!.height / 2);
        await page.mouse.click(c[0].buttons[1].x, c[0].buttons[1].y);
        await frames();
        assert.deepEqual(await sent(), [{ item, action: 'focusField' }, { item, action: 'press', title: 'OK' }]);

        // A split: the cover inside its own pane only.
        await ev((t) => T.rtSplit(t), tabs.slice(0, 2));
        await frames();
        const p = await ev(() => T.rtPanes());
        assert.equal(p.panes.length, 2, 'two panes');
        await ev((m) => T.rtHostChrome(m), { [String(tabs[1])]: { bar: 52, dialog: { kind: 'alert', from: 'From “example.org”:', message: 'Saved.', value: null, buttons: ['Close'] }, find: null } });
        await frames();
        c = await ev(() => T.rtChromeCovers());
        assert.equal(c.length, 1, 'one cover');
        assert.ok(c[0].inPane && c[0].item === String(tabs[1]), 'in its pane');
        assert.ok(near(c[0].box.left, p.panes[1].left) && near(c[0].box.width, p.panes[1].width), `its pane's box: ${JSON.stringify(c[0].box)} ${JSON.stringify(p.panes[1])}`);
        assert.ok(c[0].bar?.inside && c[0].dialog?.inside && c[0].card?.inside, 'nothing of it outside its pane');
        assert.deepEqual(c[0].buttons.map((b) => [b.title, b.def]), [['Close', true]]);

        // The theme's own look, light and dark: its CSS styles each part; each nearly opaque (it hides Safari's own under it:
        // a see-through bar would show Safari's toolbar), its words readable on it.
        const css = readFileSync(join(dir, 'theme.css'), 'utf8');
        for (const part of ['m-chrome-bar', 'm-chrome-find', 'm-chrome-card', 'm-chrome-field', 'm-chrome-button']) assert.ok(css.includes(part), `${id} styles ${part}`);
        const one = String(tabs[1]); // (the split's second pane, shown)
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          const base = scheme === 'light' ? [255, 255, 255] : [30, 30, 30];
          for (const covers of [{ bar: 52, dialog: confirm, find: null }, { bar: null, dialog: null, find: { value: 'margin', matches: '3 matches', height: 43 } }]) {
            await ev((m) => T.rtHostChrome(m), { [one]: covers });
            await frames();
            const k = await ev(() => T.rtChromeColors());
            for (const [name, part, min] of [['bar', k.bar, 4.5], ['find bar', k.find, 4.5], ['card', k.card, 4.5], ['message', k.message, 4.5], ['default button', k.def, 3], ['button', k.button, 3]] as const) {
              if (!part) continue;
              // (Words and buttons on the card: over the card's ground; the bar and find bar over what's under them.)
              const card = k.card ? over(k.card.bg, base) : base;
              const ground = name === 'message' ? card : name.includes('button') ? over(part.bg, k.card ? card : over(k.find?.bg ?? [0, 0, 0, 0], base)) : over(part.bg, base);
              if (name === 'bar' || name === 'find bar' || name === 'card') assert.ok(part.bg[3] >= 0.85, `${scheme}: the ${name} hides Safari's own under it (alpha ${part.bg[3]})`);
              const c = contrast(over(part.fg, ground), ground);
              assert.ok(c >= min, `${scheme}: the ${name}'s words readable (${c.toFixed(2)} ≥ ${min}: ${JSON.stringify(part)})`);
            }
          }
        }
        await page.emulateMedia({ colorScheme: 'light' });
        // (Pixel's cursors stand still, its covers' too: fix/pixel-no-blink.)
        if (id === 'pixel') {
          await ev((m) => T.rtHostChrome(m), { [one]: { bar: null, dialog: null, find: { value: 'margin', matches: '', height: 43 } } });
          await frames();
          assert.equal(await ev(() => T.rtComputed('m-chrome-caret', 'animation-name')), 'none', 'Pixel\'s cover caret, still');
        }

        // Nothing said: nothing drawn.
        await ev((m) => T.rtHostChrome(m), {});
        await frames();
        assert.equal((await ev(() => T.rtChromeCovers())).length, 0, 'gone');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
