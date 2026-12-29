// The preview card and Quick Tab (docs/PEEK-SPLIT.md §2, §3) in all five built-in themes and Margin's default card (a
// theme with no `preview` part), in real engines (Playwright's WebKit and Chromium, headless, every network request
// refused), drawn from Margin.app's `peek` word as the overlay passes it on (ui/behaviors/card.ts): the page area
// dimmed around the card, its `<m-preview-page>` where the card's window goes (measured as laid out, centred with 8% and
// 7% margins at least 420×320 under a bar), covered while it loads and clear once it's in place, never the pointer's
// then; the bar's buttons sending their requests; the open and close in 150 ms (transform and opacity; a fade with
// Reduce Motion); Quick Tab's field taking an address or a search; light and dark. And out of the clicked link and
// back into it (ui/card-motion.ts, Arc's Peek): the card's box played from the link's to its place, the whole page area
// dimmed meanwhile, the app told once it's over; its close held until the app took the window away, then into the
// link. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';
import { motion } from '../support/motion.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE], ['default', ARCADIA]] as const;
const script = harnessScript();
const W = 1280, H = 800;
// Under Reduce Motion a card fades in, or is there at once: nothing of it moves or scales. (Runs in the page.)
const fadesOnly = (selector: string) => document.querySelector(selector)!.getAnimations()
  .every((a) => (a.effect as KeyframeEffect).getKeyframes().every((k) => ['transform', 'scale', 'translate'].every((p) => !(p in k) || k[p] === 'none')));

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id === 'default' ? 'Margin\'s default card (a theme with no preview part)' : id}: the preview card and Quick Tab in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const pkg = themeForPage(dir);
        if (id === 'default') pkg.html = pkg.html.replace(/<template m-part="preview">[\s\S]*?<\/template>/, '');
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: pkg, i: id === 'default' ? 'arcadia' : id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const L = (await ev(() => T.rtLayouts())).at(-1)!;
        const pageArea = { x: L.left, y: L.top, width: W - L.left - L.right, height: H - L.top - L.bottom };
        const slot = id === 'default' ? 'm-preview[m-default]' : '.preview-backdrop';
        const card = id === 'default' ? '[m-preview-card]' : '.preview-card';
        const bar = id === 'default' ? '[m-preview-bar]' : '.preview-bar';
        // (A theme's buttons by what they say: Margin's labels; Expand by its look, the bar's one primary button.)
        const LABELS: Record<string, string> = { 'preview.back': 'Back', 'preview.forward': 'Forward', 'preview.copyUrl': 'Copy URL', 'preview.close': 'Close' };
        const button = (action: string) => (id === 'default' ? `[m-preview-button="${action}"]` : action === 'preview.expand' ? '.preview-bar :is(.primary, [aria-label="Open in Space"]:not([tabindex="-1"]))' : `.preview-bar [aria-label="${LABELS[action]}"]`);
        assert.equal(await ev(() => T.rtCount('m-preview-page')), 0, 'no card: nothing drawn');
        // The card's motion over, and the card gone, waited on (bounded) rather than slept: a slow machine (GitHub's
        // virtual Macs) draws a frame in 100 ms or more and runs a timer late, which says nothing of the card. Its
        // motion's 150 ms is read from its stylesheet below (its animation's name and duration).
        // Its motion over: its slot there and none of its animations running but what loops (a spinner while it
        // loads). A card that isn't there isn't settled: the wait times out rather than passing.
        const settled = () => page.waitForFunction(({ slot, card }) => {
          const el = document.querySelector(slot);
          const box = el?.querySelector<HTMLElement>(card);
          // WebKit can still report a scaled rectangle when the backdrop has no running animations.
          // offsetWidth is the unscaled layout width rounded to the nearest CSS pixel.
          return !!el && !!box && box.offsetWidth > 0 && Math.abs(box.getBoundingClientRect().width - box.offsetWidth) <= 0.5
            && el.getAnimations({ subtree: true }).every((a) => a.playState !== 'running' || !Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
        }, { slot, card }, { timeout: scaled(2000) });
        // Gone: its slot taken out once its close's motion is over (card.ts CARD_MOTION_MS, a timer).
        const gone = async (what: string) => {
          await page.waitForFunction((s) => T.rtCount(s) === 0, slot, { timeout: scaled(2000) }).catch(() => {});
          assert.equal(await ev((s) => T.rtCount(s), slot), 0, what);
        };

        // Preview: the app's word, its window not in place yet.
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', title: 'The Guide', loading: true }));
        await ev(() => T.rtFrames(2));
        assert.equal(await ev((s) => T.rtCount(s), slot), 1, 'the card drawn');
        assert.deepEqual(await ev(() => T.rtPeekVm()), { loading: true, ready: false, closing: false, quickTab: false, host: 'docs.example.org', url: 'https://docs.example.org/guide' });
        assert.ok((await ev(() => T.rtText('*'))).some((t) => t.includes('docs.example.org')), 'its address in the bar');
        // Where the card's window goes: centred in the page area, 8% each side and 7% above and below at most, a bar over it.
        await settled(); // (its open's animation over: measured as laid out either way)
        const r = (await ev(() => T.rtPeekPage()))!;
        assert.ok(r, 'the card\'s page measured ' + JSON.stringify([await ev(() => T.rtCount('m-preview-page')), await ev(() => T.rtRect('m-preview-page')), await ev(() => T.rtComputed('m-preview-page', 'display')), await ev(() => T.rtCount('.preview-backdrop'))]));
        const cardBox = (await ev((s) => T.rtRect(s), card))!;
        const barBox = (await ev((s) => T.rtRect(s), bar))!;
        const near = (a: number, b: number, d = 3) => Math.abs(a - b) <= d;
        assert.ok(near(r.x - pageArea.x, pageArea.x + pageArea.width - (r.x + r.width), 2), `centred across the page area: ${JSON.stringify({ r, pageArea, slot: await ev(() => T.rtRect('.preview-slot, m-preview')), pg: await ev(() => T.rtRect('m-page')), card: await ev((c) => T.rtRect(c), card), L: (await ev(() => T.rtLayouts())).at(-1) })}`);
        // (A theme's own window may leave a little more or less of the page round it, never all of it covered.)
        const beside = (cardBox.left - pageArea.x) / pageArea.width, over = (cardBox.top - pageArea.y) / pageArea.height;
        if (['arcadia', 'default'].includes(id)) {
          assert.ok(near(cardBox.left - pageArea.x, Math.round(pageArea.width * 0.08), 4), `8% beside it: ${cardBox.left - pageArea.x} of ${pageArea.width}`);
          assert.ok(near(cardBox.top - pageArea.y, Math.round(pageArea.height * 0.07), 4), `7% above it: ${cardBox.top - pageArea.y} of ${pageArea.height}`);
        } else assert.ok(beside >= 0.05 && beside <= 0.12 && over >= 0.04 && over <= 0.12, `some of the page round it: ${JSON.stringify({ beside, over })}`);
        assert.ok(r.width >= 420 && r.height >= 320 - 60, `at least 420 wide: ${JSON.stringify(r)}`);
        // Its lower corners: as round as the card draws them where its page ends at the card's own (Margin.app fills them there).
        const [round, edge, seen] = await ev((c) => ['border-bottom-left-radius', 'border-bottom-width', 'overflow-x'].map((n) => T.rtComputed(c, n)), card);
        const flush = near(r.y + r.height + parseFloat(edge!), cardBox.bottom, 1.5) && seen !== 'visible';
        if (flush) assert.ok(near(r.radius, parseFloat(round!) - parseFloat(edge!), 0.6), `as round as its card: ${JSON.stringify({ r, round, edge })}`);
        assert.ok(barBox.bottom <= r.y + 1 && barBox.height >= 40 && barBox.height <= ((id as string) === 'beos' ? 82 : 60), `the bar above the card's page: ${JSON.stringify({ barBox, r })}`);
        // The card window's own full-screen toolbar window rests just above its page (Safari's, 52 pt; on the real screen
        // 2026-11-21 it showed through the dim above a 44 pt bar): the bar covers those 52 pt across the page's width,
        // opaque, so nothing of it is seen (nor hovered: the bar takes the pointer).
        assert.ok(barBox.top <= r.y - 52 + 1 && barBox.bottom >= r.y - 1 && barBox.left <= r.x + 1 && barBox.right >= r.x + r.width - 1,
          `the bar covers the 52 pt above the card's page: ${JSON.stringify({ barBox, r })}`);
        // (The bar's own fill, else the card's under it: Margin's default card is filled, its bar clear. BeOS's is its tools' line, as high as that; its tab over it stands free.)
        const ownFill = (await ev((s) => T.rtComputed(s, 'background-color'), (id as string) === 'beos' ? '.preview-bar .b-line' : bar))!;
        if ((id as string) === 'beos') assert.ok((await ev(() => T.rtRect('.preview-bar .b-line')))!.top <= r.y - 52 + 1, 'its line of tools over all of the 52');
        const barFill = ownFill === 'rgba(0, 0, 0, 0)' ? (await ev((s) => T.rtComputed(s, 'background-color'), card))! : ownFill;
        // (rgb(r, g, b), rgba(r, g, b, a) or color(space r g b / a): no alpha, or 1.)
        const alpha = /^rgba\([^)]*,\s*([\d.]+)\)$/.exec(barFill)?.[1] ?? /\/\s*([\d.]+)\)$/.exec(barFill)?.[1];
        assert.ok(alpha == null || Number(alpha) === 1, `the bar is opaque: ${barFill}`);
        assert.ok(r.x >= pageArea.x && r.y >= pageArea.y && r.x + r.width <= pageArea.x + pageArea.width && r.y + r.height <= pageArea.y + pageArea.height, 'inside the page area');
        // Loading: its page covered (opaque), taking the pointer (nothing reaches main under the dim meanwhile).
        const cover = await ev(() => T.rtComputed('m-preview-page', 'background-color'));
        assert.notEqual(cover, 'rgba(0, 0, 0, 0)', `covered while it loads: ${cover}`);
        assert.equal(await ev(() => T.rtComputed('m-preview-page', 'pointer-events')), 'auto');

        // Its window in place: the card's page clear, the pointer through it (Margin.app's hole), the bar the theme's.
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', title: 'The Guide', loading: false }));
        await ev(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtPeekVm()))!.ready, true);
        // (Its cover clears in a short crossfade once the window's there: 100 ms, declared; then clear.)
        // (Macintosh's and MS-DOS's go in one frame: nothing of theirs is drawn part of the way.)
        // (Arcadia's 100 ms; another theme's as its system closes a window, or at once: never longer than the closing card stays, 150 ms.)
        const fade = String(await ev(() => T.rtComputed('m-preview-page', 'transition-duration')));
        assert.ok(id === 'arcadia' ? /^0\.1s/.test(fade) : parseFloat(fade) <= 0.15, `the cover's fade: ${fade}`);
        await page.waitForFunction(() => T.rtComputed('m-preview-page', 'background-color') === 'rgba(0, 0, 0, 0)', undefined, { timeout: scaled(2000) }).catch(() => {});
        assert.equal(await ev(() => T.rtComputed('m-preview-page', 'background-color')), 'rgba(0, 0, 0, 0)', 'clear: the card\'s window shows through');
        assert.equal(await ev(() => T.rtComputed('m-preview-page', 'pointer-events')), 'none', 'never the theme\'s: a click there is the page\'s');
        assert.equal(await ev((s) => T.rtComputed(s, 'pointer-events'), (id as string) === 'beos' ? '.preview-bar .b-line' : bar), 'auto', 'the bar takes the pointer');
        // What Margin draws in the page area is cut away under the card's page, as round as the card is there: cut square, whatever
        // lies under it showed as a light speck beside the card's lower corners.
        assert.deepEqual(await ev((card) => {
          const area = document.querySelector('m-page')!, at = area.getBoundingClientRect(), its = document.querySelector('m-preview-page')!.getBoundingClientRect();
          const radius = getComputedStyle(document.querySelector(card)!).overflowX === 'visible' ? 0 : parseFloat(getComputedStyle(document.querySelector(card)!).borderBottomLeftRadius);
          const path = new Path2D(/"(.*)"/.exec(getComputedStyle(area).clipPath)![1]), draw = document.createElement('canvas').getContext('2d')!;
          const there = (x: number, y: number) => draw.isPointInPath(path, x - at.left, y - at.top, 'evenodd');
          return { middle: there(its.left + its.width / 2, its.top + its.height / 2), corners: [its.left + 0.6, its.right - 0.6].map((x) => there(x, its.bottom - 0.6)), inside: [its.left + radius + 1, its.right - radius - 1].map((x) => there(x, its.bottom - 0.6)), round: radius > 4 };
        }, card).then(({ round, corners, ...at }) => ({ ...at, corners: corners.every((c) => c === round) })), { middle: false, inside: [false, false], corners: true });
        // The page area around the card: dimmed (main shows through, darker), the dim never taking the pointer now.
        if (id !== 'default') {
          const dim = await ev(() => T.rtComputed('.preview-dim', 'box-shadow'));
          // (Macintosh has no gray and no veil: the page's own title bar goes plain instead; BeOS's yellow tab goes gray, NeXTSTEP's black bar.)
          if (String(id) === 'macintosh') assert.deepEqual([dim, await ev(() => T.rtCount('.lid-bar.behind'))], [null, 1]);
          else if (['beos', 'nextstep'].includes(id)) assert.equal(dim, null, 'BeOS and NeXTSTEP dim nothing');
          else assert.match(dim ?? '', /(rgba?|color)\(.*\b\d{3,}px/, `the dim: ${dim}`);
          assert.equal(await ev(() => T.rtComputed('.preview-backdrop > button', 'pointer-events')), 'none', 'the scrim never the pointer\'s once the window is in place');
        }
        const sizeAgain = (await ev(() => T.rtPeekPage()))!;
        assert.deepEqual([sizeAgain.x, sizeAgain.y, sizeAgain.width, sizeAgain.height], [r.x, r.y, r.width, r.height], 'the same place, ready or not');

        // The open's motion: 150 ms, a scale and a fade (compositor only); a theme's own way as its system opens a window,
        // Windows 11's in 167 ms (only a card on its way out has to be done in 150: it's gone then).
        // (MS-DOS's and NeXTSTEP's are there at once; MS-DOS's is gone at once too: a text screen draws its boxes whole.)
        const atOnce = ['dos', 'nextstep'].includes(id);
        const anim = await ev((s) => [T.rtComputed(s, 'animation-name'), T.rtComputed(s, 'animation-duration')], card);
        assert.match(String(anim[0]), ['arcadia', 'default'].includes(id) ? /preview-in$/ : atOnce ? /^none$/ : /^(?!none)[\w-]+$/, `the card comes in: ${anim[0]}`);
        const lasts = parseFloat(String(anim[1]));
        assert.ok(['arcadia', 'default'].includes(id) ? lasts === 0.15 : atOnce || lasts > 0 && lasts <= 0.2, `its open lasts ${anim[1]}`);

        // Its buttons, really pressed (once its open's motion is over: never a scaled button's place).
        const press = async (sel: string) => { await settled(); const b = (await ev((s) => T.rtRect(s), sel))!; await page.mouse.click(b.x, b.y); };
        // Snapshot the closing render in the page. Even a real mouse click's reply can arrive after
        // the 150 ms exit has removed the card. Still check removal separately below.
        const pressToDismiss = async (action: 'preview.expand' | 'preview.close') => {
          const snapshot = await page.evaluateHandle((card) => {
            const result = { closing: false, animation: '', cover: '' };
            const observer = new MutationObserver(() => {
              if (!T.rtPeekVm()?.closing) return;
              observer.disconnect();
              result.closing = true;
              result.animation = T.rtComputed(card, 'animation-name') ?? '';
              result.cover = T.rtComputed('m-preview-page', 'background-color') ?? '';
            });
            observer.observe(document.body, { attributes: true, childList: true, subtree: true });
            return result;
          }, card);
          try {
            await press(button(action));
            return await snapshot.jsonValue();
          } finally { await snapshot.dispose(); }
        };
        const before = (await ev(() => T.rtPerformedFull())).length;
        await press(button('preview.back'));
        await press(button('preview.forward'));
        await press(button('preview.copyUrl'));
        const done = (await ev(() => T.rtPerformedFull())).slice(before);
        assert.deepEqual(done.map(([n]) => n), ['peek.back', 'peek.forward', 'copyUrl'], JSON.stringify(done));
        assert.deepEqual(done[2][1], { url: 'https://docs.example.org/guide' });
        const expanded = await pressToDismiss('preview.expand');
        const expand = (await ev(() => T.rtPerformedFull())).at(-1)!;
        assert.equal(expand[0], 'peek.expand');
        assert.equal(expanded.closing, true, 'expanded: the card goes (its window covered first)');
        await gone('gone after its close');

        // Close: the reverse of the open, then gone; the app told.
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', loading: false }));
        await ev(() => T.rtFrames(2));
        const closed = await pressToDismiss('preview.close');
        assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.close');
        assert.match(closed.animation, ['arcadia', 'default'].includes(id) ? /preview-out$/ : String(id) === 'dos' ? /^none$/ : /^(?!none)[\w-]+$/, 'the card goes in a motion of its own');
        assert.ok(closed.cover && closed.cover !== 'rgba(0, 0, 0, 0)', 'covered as it goes');
        await gone('closed: gone');
        // Over a page that said its colour, that colour covers it (a dark page isn't a light sheet as it goes); another
        // site's word, or the last card's, never does.
        for (const [words, want] of [[[['https://docs.example.org/other', '#101214']], 'rgb(16, 18, 20)'], [[], closed.cover], [[['https://news.example.org/', '#101214'], ['https://docs.example.org/', 'red']], closed.cover]] as const) {
          await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', loading: false }));
          await ev((words) => { for (const [url, color] of words) (window as any).__rt.runtime.card.color(url, color); }, words as unknown as [string, string][]);
          assert.equal((await pressToDismiss('preview.close')).cover, want, JSON.stringify(words));
          await gone('closed: gone');
        }
        // The app closing it (its null): the same, nothing asked of the app.
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', loading: false }));
        const asked = (await ev(() => T.rtPerformedFull())).length;
        await ev(() => T.rtCard(null));
        await gone('the app\'s null: gone');
        assert.equal((await ev(() => T.rtPerformedFull())).length, asked, 'the app\'s own close isn\'t sent back');

        // Esc in Margin's UI closes it; ⌘↩ expands it.
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', loading: false }));
        await ev(() => T.rtFrames(2));
        await press(bar);
        await page.keyboard.press('Meta+Enter');
        assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.expand');
        await gone('⌘↩: gone');
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', loading: false }));
        await ev(() => T.rtFrames(2));
        await press(bar);
        await page.keyboard.press('Escape');
        assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.close');
        await gone('Esc: gone');

        // Quick Tab: Margin's field, no page yet; an address taken as the palette takes it.
        await ev(() => T.rtDispatch('quickTab.open'));
        await ev(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.littleArc');
        assert.equal((await ev(() => T.rtPeekVm()))!.quickTab, true);
        assert.equal(await ev(() => T.rtPeekPage()), null, 'no card page yet: nothing for a window');
        if (id !== 'default') assert.equal(await ev(() => T.rtActive()), 'preview', 'its field has the keys');
        await page.keyboard.type('example.org');
        await page.keyboard.press('Enter');
        const go = (await ev(() => T.rtPerformedFull())).at(-1)!;
        assert.deepEqual(go, ['peek.go', { url: 'https://example.org', spaceId: go[1]?.spaceId ?? null }]);
        assert.deepEqual((await ev(() => T.rtPeekVm()))!.loading, true, 'then Preview: its card loading');
        assert.ok(await ev(() => T.rtPeekPage()), 'its page measured for the window');
        await ev(() => T.rtCard(null));
        await gone('Quick Tab, the app\'s null: gone');
        if (id !== 'default') {
          for (const keyboard of [true, false]) {
            await ev(() => T.rtDispatch('quickTab.open'));
            await ev(() => T.rtFrames(2));
            await page.keyboard.type('https');
            await page.locator('.quick-option').first().waitFor({ timeout: 3000 });
            const suggestion = await ev(() => (window as any).__rt.runtime.vm.preview.suggestions[0]);
            assert.equal(await page.locator('.quick-site').first().textContent(), suggestion.host);
            if (keyboard) {
              await page.keyboard.press('ArrowDown');
              assert.equal(await page.locator('.quick-option.chosen').count(), 1);
              await page.keyboard.press('Enter');
            } else await page.locator('.quick-option').first().click();
            assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![1].url, suggestion.url);
            await ev(() => T.rtCard(null));
            await gone('Quick Tab, local suggestion: gone');
          }
        }
        // A search; Escape closes it.
        await ev(() => T.rtDispatch('quickTab.open'));
        await ev(() => T.rtFrames(2));
        await page.keyboard.type('margin themes');
        await page.keyboard.press('Enter');
        assert.deepEqual((await ev(() => T.rtPerformedFull())).at(-1)![1]?.query, 'margin themes');
        await ev(() => T.rtCard(null));
        await gone('a search, the app\'s null: gone');
        await ev(() => T.rtDispatch('quickTab.open'));
        await ev(() => T.rtFrames(2));
        await page.keyboard.press('Escape');
        assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.close');
        await gone('Quick Tab, Esc: gone');

        // Reduce Motion: a fade only. Dark: drawn too, its dim deeper.
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
        await ev(() => T.rtCard({ url: 'https://docs.example.org/guide', loading: false }));
        await ev(() => T.rtFrames(2));
        assert.ok(await ev(fadesOnly, card), 'Reduce Motion: no scale');
        assert.equal(await ev((s) => T.rtVisible(s), bar), true, 'dark: the bar drawn');
        assert.deepEqual(errors, []);
        assert.deepEqual(await ev(() => T.rtWarnings()), []);
      } finally {
        await browser.close();
      }
    });
  }
}

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id === 'default' ? 'Margin\'s default card' : id}: the preview card grows out of the clicked link and closes back into it in ${name}`, { skip: absent(engine) }, async (t) => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: W, height: H } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        const pkg = themeForPage(dir);
        if (id === 'default') pkg.html = pkg.html.replace(/<template m-part="preview">[\s\S]*?<\/template>/, '');
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: pkg, i: id === 'default' ? 'arcadia' : id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const L = (await ev(() => T.rtLayouts())).at(-1)!;
        const area = { x: L.left, y: L.top, width: W - L.left - L.right, height: H - L.top - L.bottom };
        const slot = id === 'default' ? 'm-preview[m-default]' : '.preview-backdrop';
        const card = '[m-preview-card]';
        const mainFrame = { role: 'main', box: { left: area.x, top: area.y, right: area.x + area.width, bottom: area.y + area.height } };
        await ev((f) => T.rtHostedFrames([f]), mainFrame);
        // (A link 160 × 24 at 140, 520 in the page area: wider than the card's shape, so its first frame is cropped.)
        const from = [140, 520, 160, 24];
        const link = { x: area.x + from[0], y: area.y + from[1], width: from[2], height: from[3] };
        const URL_ = 'https://docs.example.org/guide';

        // Out of the link: the app's word with where the link is and that it waits; each frame's box read as drawn.
        const trace = await ev(async ({ f, c }) => {
          T.rtCard({ url: 'https://docs.example.org/guide', title: 'The Guide', loading: true, from: f, growing: true });
          const out: { box: { x: number, y: number, width: number, height: number } | null, opacity: number, morph: ReturnType<typeof T.rtPeekMorph>, ready: boolean, frames: string[] }[] = [];
          for (let i = 0; i < 90; i++) {
            await new Promise((r) => requestAnimationFrame(r));
            const el = document.querySelector(c) as HTMLElement | null;
            const b = el?.getBoundingClientRect();
            const anim = el?.getAnimations().find((a) => { const k = (a.effect as KeyframeEffect).getKeyframes(); return k.length > 5 && k.some((f) => String(f.transform).includes('scale(')); });
            out.push({ box: b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null, opacity: el ? Number(getComputedStyle(el).opacity) : -1, morph: T.rtPeekMorph(), ready: !!T.rtPeekVm()?.ready,
              frames: anim ? (anim.effect as KeyframeEffect).getKeyframes().filter((_, k, all) => k === 0 || k === all.length - 1).map((k) => String(k.transform)) : [] });
            if (out.at(-1)!.morph.grown > 0) break;
          }
          return out;
        }, { f: from, c: card });
        assert.ok(trace.length > 0 && trace[0].morph.morphing, 'on its way at once');
        assert.ok(trace.every((s) => !s.ready), 'never ready while it grows: its window isn\'t in place');
        // (Its declared motion: from the link's box, uniformly scaled by the widths, to its place.)
        const declared = trace.find((s) => s.frames.length === 2)?.frames;
        assert.ok(declared, 'its animation, Margin\'s: ' + JSON.stringify(trace.slice(0, 3)));
        // (The app told once it's near its place for good, the motion's last pixel after.)
        await page.waitForFunction(() => T.rtPeekMorph().grown > 0 && !T.rtPeekMorph().morphing, undefined, { timeout: scaled(3000) });
        const rest = (await ev((c) => T.rtRect(c), card))!;
        const scale0 = link.width / rest.width;
        // (Each engine says a transform its own way: `translate(0px)` is WebKit's `translate(0px, 0px)`.)
        const parse = (v: string) => { const x = /^translate\(([-\d.]+)px(?:, ([-\d.]+)px)?\) scale\(([\d.]+)\)$/.exec(v); return x ? [Number(x[1]), Number(x[2] ?? 0), Number(x[3])] : null; };
        const m = parse(declared![0]);
        assert.ok(m, declared![0]);
        assert.ok(Math.abs(m![2] - scale0) < 0.002, `first scale ${m![2]} = ${scale0}`);
        assert.ok(Math.abs(rest.left + m![0] - link.x) < 1 && Math.abs(rest.top + m![1] - link.y) < 1, `first frame at the link: ${declared![0]} ${JSON.stringify(rest)}`);
        assert.deepEqual(parse(declared![1]), [0, 0, 1]);
        // Over: the app told once, nothing of the motion left on the card, its page still covered until the app says.
        assert.deepEqual(await ev(() => T.rtPeekMorph()), { morphing: false, grown: 1 });
        assert.equal(await ev((c) => T.rtComputed(c, 'clip-path'), card), 'none');
        assert.equal((await ev(() => T.rtPeekVm()))!.ready, false);
        await motion(t, 'the card grows out of the link frame by frame, its box from the link\'s to its own', () => {
          const boxes = trace.map((s) => s.box).filter((b): b is NonNullable<typeof b> => !!b);
          assert.ok(boxes.length >= 5, `${boxes.length} frames`);
          const first = boxes[0];
          assert.ok(first.width < rest.width * 0.6, `small at first: ${first.width} of ${rest.width}`);
          assert.ok(Math.abs(first.x + first.width / 2 - (link.x + link.width / 2)) < rest.width * 0.3, 'near the link at first');
          for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].width >= boxes[i - 1].width - 2, `growing: ${boxes[i - 1].width} → ${boxes[i].width}`);
          assert.ok(trace[0].opacity < 0.9, `fading in: ${trace[0].opacity}`);
        });
        // In place (the app's word): ready, its page clear.
        await ev((u) => T.rtCard({ url: u, title: 'The Guide', loading: false, from: [140, 520, 160, 24] }), URL_);
        await ev(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtPeekVm()))!.ready, true);
        await page.waitForFunction(() => T.rtComputed('m-preview-page', 'background-color') === 'rgba(0, 0, 0, 0)', undefined, { timeout: scaled(2000) });

        // The close: its page covered at once, the card held where it is while its window is still on screen, the whole
        // page area dimmed (no hole: nothing of the window to show)...
        await ev((c) => { (window as any).__card = document.querySelector(c); }, card);
        await ev(() => T.rtDispatch('preview.close'));
        await ev(() => T.rtFrames(3));
        assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.close');
        // (The same box held, not a new one drawn in its place: what's held is what's seen.)
        assert.equal(await ev((c) => document.querySelector(c) === (window as any).__card, card), true, 'the same card box');
        assert.equal(await ev(() => Number(getComputedStyle((window as any).__card).opacity)), 1, 'held: not fading');
        assert.deepEqual([(await ev(() => T.rtPeekVm()))!.closing, (await ev(() => T.rtPeekMorph())).morphing], [true, true]);
        assert.notEqual(await ev(() => T.rtComputed('m-preview-page', 'background-color')), 'rgba(0, 0, 0, 0)', 'covered as it goes');
        const held = (await ev((c) => T.rtRect(c), card))!;
        assert.deepEqual([held.left, held.top, held.width, held.height], [rest.left, rest.top, rest.width, rest.height], 'held in its place while its window is there');
        if (id === 'default') {
          assert.notEqual(await ev(() => getComputedStyle(document.querySelector('m-preview[m-default]')!, '::before').content), 'none', 'the page area dimmed whole');
        } else if (!['macintosh', 'beos', 'nextstep'].includes(id)) { // (they dim nothing: above)
          assert.deepEqual(await ev(() => [T.rtComputed('.preview-dim', 'left'), T.rtComputed('.preview-dim', 'box-shadow')]), ['0px', 'none'], 'the page area dimmed whole');
        }
        // ...then, the app's word that its window is gone, into the link and gone.
        await ev(() => T.rtFrames(3));
        assert.equal(await ev((s) => T.rtCount(s), slot), 1, 'still held: its window may be on screen');
        await ev(() => T.rtCard(null, { gone: true }));
        await page.waitForFunction((s) => T.rtCount(s) === 0, slot, { timeout: scaled(3000) });
        assert.equal(await ev(() => T.rtPeekVm()), null);

        // The app's close (Esc in its page: `into`) whose window's word never comes: into the link all the same once the
        // wait's over. A `gone` with no card closing changes nothing.
        await ev((u) => T.rtCard({ url: u, loading: true, from: [140, 520, 160, 24], growing: true }), URL_);
        await page.waitForFunction(() => T.rtPeekMorph().grown > 1 && !T.rtPeekMorph().morphing, undefined, { timeout: scaled(3000) });
        await ev((u) => T.rtCard({ url: u, loading: false, from: [140, 520, 160, 24] }), URL_);
        await ev(() => T.rtCard(null, { gone: true }));
        assert.equal((await ev(() => T.rtPeekVm()))!.closing, false, 'a stray `gone`: nothing');
        await ev(() => T.rtCard(null, { into: true }));
        assert.equal((await ev(() => T.rtPeekMorph())).morphing, true, 'into its link');
        await page.waitForFunction((s) => T.rtCount(s) === 0, slot, { timeout: scaled(3000) });

        // Hidden with its opener (the app's plain null): the theme's own close, not into the link.
        await ev((u) => T.rtCard({ url: u, loading: false, from: [140, 520, 160, 24] }), URL_);
        await ev(() => T.rtFrames(2));
        await ev(() => T.rtCard(null));
        assert.deepEqual([(await ev(() => T.rtPeekVm()))!.closing, (await ev(() => T.rtPeekMorph())).morphing], [true, false]);
        await page.waitForFunction((s) => T.rtCount(s) === 0, slot, { timeout: scaled(3000) });

        // Close in the first frame on the page. A round trip to the runner can outlast the entire grow.
        const interrupted = await ev(async (u) => {
          T.rtCard({ url: u, loading: true, from: [140, 520, 160, 24], growing: true });
          await T.rtFrames(1);
          const during = T.rtPeekMorph();
          T.rtDispatch('preview.close');
          return during;
        }, URL_);
        assert.deepEqual(interrupted, { morphing: true, grown: 2 }, 'closed during the grow, before the app was told');
        await ev(() => T.rtCard(null, { gone: true }));
        await page.waitForFunction((s) => T.rtCount(s) === 0, slot, { timeout: scaled(3000) });
        assert.equal((await ev(() => T.rtPeekMorph())).grown, 2, 'no grown word for a card that closed on its way');

        // Expand: not into the link (the theme's own close).
        await ev((u) => T.rtCard({ url: u, loading: false, from: [140, 520, 160, 24] }), URL_);
        await ev(() => T.rtFrames(2));
        await ev(() => T.rtDispatch('preview.expand'));
        assert.equal((await ev(() => T.rtPeekMorph())).morphing, false);
        await page.waitForFunction((s) => T.rtCount(s) === 0, slot, { timeout: scaled(3000) });

        // Reduce Motion: the theme's fade, the app told at once that there's nothing to wait for.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await ev((u) => T.rtCard({ url: u, loading: true, from: [140, 520, 160, 24], growing: true }), URL_);
        assert.deepEqual(await ev(() => T.rtPeekMorph()), { morphing: false, grown: 3 });
        await ev(() => T.rtFrames(2));
        assert.ok(await ev((c) => document.querySelector(c)!.getAnimations().every((a) => (a.effect as KeyframeEffect).getKeyframes().length <= 5), card), 'no grow');
        assert.ok(await ev(fadesOnly, card), 'a fade at the most');
        assert.deepEqual(errors, []);
        assert.deepEqual(await ev(() => T.rtWarnings()), []);
      } finally {
        await browser.close();
      }
    });
  }
}

// Where the app draws over the card's own title bar (`bareCards`: Margin.app on the Mac), Arcadia's card is Arc's Peek: no
// bar, its three round buttons beside it, over the page's own toolbar too, and the sidebar's address and buttons its page's.
for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope([['arcadia', ARCADIA]] as const)) {
    for (const toolbar of [true, false]) {
      // (A theme may keep its card's own bar there: a window of its system's, title and all. It says so in left-out.json.)
      const barred = !themeForPage(dir).html.includes('preview.bare');
      test(`${id}: the preview card without a bar, the page's toolbar ${toolbar ? 'on' : 'off'}, in ${name}`, { skip: absent(engine) || (barred && 'its card keeps its bar') }, async () => {
        const browser = await engine.launch({ headless: true });
        try {
          const context = await browser.newContext({ viewport: { width: W, height: H } });
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (e) => errors.push(e.message));
          await context.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
          await page.addScriptTag({ content: script });
          const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
          assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
          await ev((pageToolbar) => T.mountRuntime({ width: 1280, height: 800, container: 'document', mode: 'fullscreen', closed: false, appWindow: true, hosted: true,
            settings: { pageToolbar }, platform: { browser: 'safari', os: 'mac', app: true, features: { bareCards: true, pageToolbar: true } } }), toolbar);
          await page.waitForFunction(() => T.rtLayouts().length > 0);
          const URL_ = 'https://docs.example.org/guide', from = [140, 420, 160, 24];
          const area = (await ev(() => T.rtRect('m-page')))!; // (the toolbar with it)
          const clip = () => ev(() => T.rtComputed('m-page', 'clip-path'));
          const own = (await ev(() => T.rtText('.address .host')))[0];

          // Out of its link: the toolbar dimmed with the page, and nothing cut out of it while the card isn't over it.
          const grows = await ev(async ({ u, f }) => {
            T.rtCard({ url: u, title: 'The Guide', loading: true, from: f, growing: true });
            await T.rtFrames(1);
            return { morphing: T.rtPeekMorph().morphing, clip: T.rtComputed('m-page', 'clip-path'), dim: T.rtRect('.preview-dim'), tools: T.rtComputed('.preview-tools', 'opacity') };
          }, { u: URL_, f: from });
          assert.deepEqual([grows.morphing, grows.clip], [true, 'none']);
          // (Macintosh, BeOS and NeXTSTEP dim nothing: above.)
          if (!['macintosh', 'beos', 'nextstep'].includes(id)) assert.ok(Math.abs(grows.dim!.top - area.top) < 1 && Math.abs(grows.dim!.bottom - area.bottom) < 1, `the whole of it dimmed: ${JSON.stringify({ dim: grows.dim, area })}`);
          await page.waitForFunction(() => T.rtPeekMorph().grown > 0 && !T.rtPeekMorph().morphing, undefined, { timeout: scaled(3000) });
          await ev(({ u, f }) => T.rtCard({ url: u, title: 'The Guide', loading: false, from: f }), { u: URL_, f: from });
          await ev(() => T.rtFrames(2));

          // In its place: 10 pt from the page card's top and bottom, 81% as wide, the card's page all of it. (Omarchy's,
          // Mac OS 9's, Ubuntu's, MS-DOS's, NeXTSTEP's and Transit Map's are windows of their own: their bar stands over the page there too, with the three buttons in it.)
          const card = (await ev(() => T.rtRect('.preview-card')))!, r = (await ev(() => T.rtPeekPage()))!;
          const bar = ['omarchy', 'platinum', 'ubuntu', 'dos', 'nextstep', 'crowd'].includes(id) ? (await ev(() => T.rtRect('.preview-bar')))?.height ?? 0 : 0;
          assert.equal(await ev(() => T.rtCount('.preview-bar')), bar ? 1 : 0, 'no bar');
          if (!bar) {
            assert.deepEqual([Math.round(card.top - area.top), Math.round(area.bottom - card.bottom)], [10, 10]);
            assert.ok(Math.abs(card.width / area.width - 0.81) < 0.01, `${card.width} of ${area.width}`);
          }
          // (MS-DOS's has its frame round it: a column of its screen at each side, the last line under it.)
          const [side, foot] = String(id) === 'dos' ? [9, 15] : [0, 0];
          assert.deepEqual([r.x, r.y, r.width, r.height], [card.left + side, card.top + bar, card.width - 2 * side, card.height - bar - foot]);
          // (What the app may keep of its window's title bar above it: Margin's own there, the toolbar and the frame.)
          assert.equal(r.above, bar || (toolbar ? Math.min(24, card.top) : 0));
          assert.equal(r.radius, await ev(() => parseFloat(T.rtComputed('.preview-card', 'border-top-left-radius')!)), 'its corners said');
          if (id === 'arcadia') assert.ok(r.radius >= 6, `its corners: ${r.radius}`); // (a look has its own, square ones too)
          assert.match(String(await clip()), /^path\(/, 'the page cut under it');
          const its = (action: 'close' | 'expand') => page.locator(bar ? { close: '.preview-close', expand: String(id) === 'ubuntu' ? '.preview-open' : '.preview-btn.primary' }[action] : '.preview-round').nth(bar || action === 'close' ? 0 : 1);
          // Its buttons beside it, each by its name.
          if (bar) assert.ok(await page.locator('.preview-bar [aria-label="Open in Split View"]').isVisible(), 'and its split, in the bar');
          else {
            const labels = await ev(() => [...document.querySelectorAll('.preview-round')].map((b) => b.getAttribute('aria-label')));
            assert.ok(labels.length === 3 && labels[0] === 'Close' && /^Open in /.test(labels[1]!) && labels[2] === 'Open in Split View', JSON.stringify(labels));
            const rounds = await ev(() => [0, 1, 2].map((i) => T.rtRect('.preview-round', i)!));
            const apart = [rounds[1].top - rounds[0].top, rounds[2].top - rounds[1].top];
            if (id === 'arcadia') {
              for (const b of rounds) assert.deepEqual([Math.round(b.width), Math.round(b.height), Math.round(b.left - card.right)], [34, 34, 13]);
              assert.deepEqual(apart, [43, 43]);
            } else { // (its system's own size and gap: big enough to press, one above the other in an even column)
              for (const b of rounds) assert.ok(b.width >= 24 && b.height >= 24 && b.width <= 48 && b.left - card.right >= 4 && b.left - card.right <= 24, JSON.stringify({ b, card }));
              assert.ok(Math.abs(apart[0] - apart[1]) < 0.6 && apart[0] >= rounds[0].height - 1, JSON.stringify(apart));
            }
            assert.ok(rounds[2].right < area.right, 'inside the page card');
          }

          // The address its page's, and what goes with it; its own again once it's closed.
          if (!toolbar) {
            assert.equal((await ev(() => T.rtText('.address .host')))[0], String(id) === 'plasma' ? 'docs.example.orgguide' : 'docs.example.org'); // (Dolphin's way of writing it: a crumb for each part.)
            await page.click('[aria-label="Reload"]');
            assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.reload');
          }
          // Expand's right-click: the other spaces, its split and its address.
          await its('expand').click({ button: 'right' });
          await page.waitForFunction(() => T.rtCount('m-menu [role^="menuitem"]') > 0, undefined, { timeout: scaled(2000) });
          const items = await ev(() => T.rtText('m-menu [role^="menuitem"]'));
          assert.ok(items.includes('Copy URL') && items.includes('Open in Split View') && items.some((t) => t.includes('Open in ') && t !== 'Open in Split View'), JSON.stringify(items));
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => T.rtCount('m-menu [role^="menuitem"]') === 0, undefined, { timeout: scaled(2000) });

          // A press on the toolbar round it closes it, as one on the page round it does (the app's to hear, there).
          if (toolbar) await page.mouse.click(area.left + 40, area.top + 14); else await its('close').click();
          assert.equal((await ev(() => T.rtPerformedFull())).at(-1)![0], 'peek.close');
          assert.equal(await clip(), 'none', 'nothing cut as it goes');
          await ev(() => T.rtCard(null, { gone: true }));
          await page.waitForFunction(() => T.rtCount('.preview-backdrop') === 0, undefined, { timeout: scaled(3000) });
          assert.equal((await ev(() => T.rtText('.address .host')))[0], own);
          assert.deepEqual(errors, []);
          assert.deepEqual(await ev(() => T.rtWarnings()), []);
        } finally {
          await browser.close();
        }
      });
    }
  }
}
