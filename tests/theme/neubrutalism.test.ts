// Neubrutalism against its board ("Neubrutalism", Main.dc.html)
// ("Night ink", NeuNight.dc.html in dark mode) and against Arcadia's parts, in
// real engines: Playwright's WebKit and Chromium, headless, every network
// request refused, through the runtime and the mock host. Folder heads as plain
// rows with their count; each row's close button, the
// speaker on a row playing sound, the dashed outline on the tab shown while a
// new tab is on its way; loose pins in a card of their own; the palette's
// eight rows (then it scrolls, the selected row in view) with the board's
// tags and each row's icon, inside the window with 200 tabs; "keep the frame
// when hidden" off, the page edge to edge; nothing painted over the page's box
// (on screen); and a light look and a dark one, following the system's mode.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elapse } from '../support/wait.ts';
import { inflateSync } from 'node:zlib';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, NEO } from './package.ts';
import { pageLoaderChecks, rgba } from './page-card.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { MAC_KEYS, settingsPageChecks } from './settings-page.ts';

// What the harness puts on the page's window (harness.ts), as the page functions below read it.
declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const pkg = themeForPage(NEO);
const INK = '#1d1b16';
const PAGE = '#ff00ff';

// A screenshot's pixels (Playwright's PNGs: 8-bit RGB or RGBA, not interlaced).
function decodePng(buf: Buffer) {
  let at = 8;
  let width = 0;
  let height = 0;
  let type = 0;
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at);
    const kind = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9]; }
    else if (kind === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * stride + x] = (line[x] + pred) & 255;
    }
  }
  const at2 = (x: number, y: number) => { const i = y * stride + x * bpp; return `#${[out[i], out[i + 1], out[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`; };
  return { width, height, at: at2 };
}

for (const [name, engine] of ENGINES) {
  test(`Neubrutalism against its board in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const seen: { requests: string[], errors: string[] } = { requests: [], errors: [] };
      page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url())) seen.requests.push(r.url()); });
      page.on('pageerror', (e) => seen.errors.push(e.message));
      await context.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
      const count = (s: string) => ev((x) => T.rtCount(x), s);
      const computed = (s: string, p: string) => ev(([x, y]) => T.rtComputed(x, y), [s, p]);
      // The last layout, once no more come (two frames with none new: a frame is later on a slow machine).
      const layout = async () => {
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const frames = () => ev(() => new Promise<number>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(T.rtLayouts().length)))));
        for (let n = -1, i = 0; i < 40; i++) { const now = await frames(); if (now === n) break; n = now; }
        return (await ev(() => T.rtLayouts())).at(-1)!;
      };
      const mount = (o = {}) => ev((x) => T.mountRuntime({ width: 1440, height: 900, platform: { browser: 'safari', os: 'mac' }, ...x }), o);
      // The state as the background would change it.
      const edit = (js: string) => ev((code) => { const rt = (window as typeof window & { __rt: HarnessRt }).__rt; rt.mock.state = new Function('s', code)(rt.mock.state); rt.host.setState(rt.mock.state); }, js);

      await t.test('loads with nothing removed, as a package and as a built-in theme', async () => {
        const raw = await ev((p) => T.loadNeo(p), pkg);
        assert.equal(raw.ok, true);
        assert.deepEqual([raw.removed, raw.errors], [[], []], 'the sanitizer removes nothing');
        const r = await ev((p) => T.loadBuiltin(p), pkg);
        assert.equal(r.ok, true);
        assert.deepEqual(r.fontErrors, []);
        assert.deepEqual(r.fonts, [true, true]);
      });

      await t.test('folder heads as the board\'s: a plain row, a chevron, the name and its count', async () => {
        await mount();
        assert.equal(await count('.folder'), 2);
        assert.equal(await count('.folder-head .folder-count'), 2);
        assert.deepEqual(await ev(() => T.rtText('.folder-head .folder-name')), ['Reading', 'Lisbon']);
        assert.equal(await computed('.folder-head', 'background-color'), 'rgba(0, 0, 0, 0)', 'no card');
        assert.equal(await count('[m-action], [m-arg], m-for, m-if, m-else'), 0, 'no template syntax left');
      });

      await t.test('rows: a close button on hover (tabs, and pins open in a tab), the speaker, the tab shown behind a new one', async () => {
        await mount();
        const today = (await ev(() => T.rtVm()))!.today;
        assert.equal(await count('.today .tab'), today);
        assert.equal(await count('.today .close'), today, 'every tab has its close button');
        assert.equal(await count('.folder .close'), await count('.folder .tab.pin.open'), 'pins: only those open in a tab');
        assert.ok(await count('.folder .close') > 0);
        assert.equal(await ev(() => T.rtVisible('.today .close')), false, 'hidden until hovered');
        assert.equal(await ev(() => T.rtAttr('.today .close', 'aria-label')), 'Close tab');
        assert.equal(await ev(() => T.rtAttr('.folder .close', 'aria-label')), 'Close tab (stays pinned)');
        // Hovered: the ×, in a bordered box; a click closes the tab, nothing else.
        await ev(() => T.rtSentClear());
        const row = (await ev(() => T.rtBox('.today .tab', 0)))!;
        await page.mouse.move(row.x, row.y);
        assert.equal(await ev(() => T.rtVisible('.today .close')), true, 'hovered: its ×');
        assert.equal(await computed('.today .close', 'border-top-style'), 'solid');
        assert.equal(await computed('.today .close', 'width'), '20px');
        const x = (await ev(() => T.rtRect('.today .close')))!;
        const r = (await ev(() => T.rtRect('.today .tab')))!;
        assert.ok(x.right <= r.right && x.top >= r.top && x.bottom <= r.bottom, 'inside its row');
        const id = (await ev(() => T.rtTodayIds(1)))[0];
        await page.mouse.click(x.x, x.y);
        const sent = (await ev(() => T.rtSent())).map(([k]) => k).filter((k) => !/^(sidebarScroll|setSidebarScroll)$/.test(k));
        assert.deepEqual(sent, ['closeTab'], 'closing doesn\'t switch to the tab first');
        assert.deepEqual((await ev(() => T.rtSent())).find(([k]) => k === 'closeTab'), ['closeTab', { tabId: id }]);
        // Playing sound: a speaker after the title, gone under the ×.
        await mount();
        const playing = await count('.tab .audible');
        assert.ok(playing > 0, 'the mock has tabs playing');
        assert.equal(await ev(() => T.rtAttr('.tab .audible', 'aria-label')), 'Playing audio');
        assert.equal(await ev(() => T.rtVisible('.tab .audible')), true);
        // The tab shown while a new tab is on its way (⌘T): outlined, dashed.
        await ev(() => T.rtDispatch('tab.new'));
        assert.equal(await count('.tab.behind'), 1);
        assert.equal(await count('.tab.on'), 0);
        assert.equal(await computed('.tab.behind', 'outline-style'), 'dashed');
        await page.keyboard.press('Escape');
        assert.equal(await count('.tab.behind'), 0);
        // Dragged, a row's copy follows the pointer (nothing around it holds
        // containment that would move or clip the fixed copy).
        const g0 = (await ev(() => T.rtBox('.today .tab', 1)))!;
        await page.mouse.move(g0.x, g0.y);
        await page.mouse.down();
        await page.mouse.move(g0.x + 30, g0.y - 40, { steps: 5 });
        // The copy follows each move a frame or more later (on a loaded machine, more than 80 ms): asked again until it's there.
        const end = Date.now() + 3000;
        for (;;) {
          const ghost = (await ev(() => T.rtRect('.m-drag-ghost')))!;
          const under = ghost && Math.abs(ghost.y - (g0.y - 40)) < 20 && Math.abs(ghost.x - (g0.x + 30)) < 40;
          if (under) break;
          assert.ok(Date.now() < end, `the copy under the pointer (${JSON.stringify([g0, ghost])})`);
          await page.waitForTimeout(25);
        }
        await page.keyboard.press('Escape');
        await page.mouse.up();
        assert.deepEqual(await ev(() => T.rtRefused()), []);
      });

      await t.test('loose pins: the board\'s folder rows in one borderless, see-through card, open or not', async () => {
        await mount();
        await ev(() => T.rtApply('switchSpace', 'work'));
        assert.equal(await count('.loose-card'), 1);
        assert.equal(await count('.loose-card .tab.pin.open'), 1, 'open in a tab: marked so');
        assert.equal(await count('.loose-card .close'), 1);
        assert.match(await computed('.loose-card', 'background-color') ?? '', /^(rgba\(255, 255, 255, 0\.45\)|color\(srgb 1 1 1 \/ 0\.45\))$/, 'a white wash over the ground');
        assert.equal(await computed('.loose-card', 'border-top-width'), '0px');
        // A second one beside it, not open: the same card, no ×.
        await edit("return { ...s, pins: [...s.pins, { id: 'pin-x', spaceId: 'work', url: 'https://later.example/', title: 'Read later', pos: 99 }] };");
        assert.equal(await count('.loose-card'), 2);
        assert.equal(await count('.loose-card .tab.pin.open'), 1);
        assert.equal(await count('.loose-card .close'), 1);
        const a = (await ev(() => T.rtRect('.loose-card', 0)))!;
        const b = (await ev(() => T.rtRect('.loose-card', 1)))!;
        assert.ok(Math.abs(b.top - a.bottom) < 0.5, `one card: no gap between them (${a.bottom} → ${b.top})`);
        assert.equal(await ev(() => getComputedStyle((window as typeof window & { __rt: HarnessRt }).__rt.target.querySelectorAll('.loose-card')[0]).borderBottomLeftRadius), '0px');
        assert.equal(await ev(() => getComputedStyle((window as typeof window & { __rt: HarnessRt }).__rt.target.querySelectorAll('.loose-card')[1]).borderTopLeftRadius), '0px');
      });

      await t.test('the palette: eight rows then it scrolls, in the window with 200 tabs; the board\'s tags, each row\'s icon', async () => {
        for (const height of [900, 600]) {
          await mount({ height });
          await ev(() => T.rtDispatch('palette.open'));
          const rows = await count('.palette-row');
          assert.ok(rows > 8, `${rows} rows`);
          const box = (await ev(() => T.rtRect('.palette')))!;
          assert.ok(box.top >= 0 && box.bottom <= height, `${height}: the box stays in the window (${box.top}–${box.bottom})`);
          const list = (await ev(() => T.rtRect('.palette-rows')))!;
          assert.ok(list.height <= 8 * 46 + 7 * 10 + 1, `${height}: eight rows at most (${list.height} px)`);
          assert.equal(await computed('.palette-rows', 'overflow-y'), 'auto');
          // Full (eight rows and more): in the middle of the window (the field stays put as rows come and go).
          assert.ok(Math.abs(box.top - height * 0.322) <= 1, `${height}: its top where Arc's command bar's is, 32.2% down (${box.top}–${box.bottom})`);
        }
        await mount();
        await ev(() => T.rtDispatch('palette.open'));
        assert.equal(await ev(() => T.rtActive()), 'palette');
        for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowDown');
        const vm = await ev(() => T.rtVmFull());
        assert.equal(vm.selected, vm.rowIds[11]);
        const list = (await ev(() => T.rtRect('.palette-rows')))!;
        const on = (await ev(() => T.rtRect('.palette-row.on')))!;
        assert.ok(on.top >= list.top - 1 && on.bottom <= list.bottom + 1, 'the selected row scrolled into view');
        // Tags: the row's badge, in the space's color, capitals, a thin ink border (1.5 px, whole device pixels on screen).
        const n = await count('.palette-row');
        assert.equal(await count('.palette-row .tag'), n);
        assert.equal(await computed('.palette-row .tag', 'background-color'), 'rgb(255, 210, 63)');
        assert.equal(await computed('.palette-row .tag', 'text-transform'), 'uppercase');
        assert.ok(['1px', '1.5px'].includes((await computed('.palette-row .tag', 'border-top-width'))!));
        assert.equal(await computed('.palette-row .tag', 'border-top-color'), 'rgb(29, 27, 22)');
        // Each row's icon box: the site's icon, its letter, or the row's emoji.
        assert.equal(await count('.palette-row .fav'), n);
        assert.ok(await count('.palette-row img.fav') > 0);
        await page.keyboard.type('nimbus');
        assert.ok((await ev(() => T.rtVmFull()))!.rows.slice(0, 2).every((r) => /nimbus/i.test(r)));
        await page.keyboard.press('Enter');
        assert.equal(await count('.palette'), 0);
        assert.equal((await ev(() => T.rtSent())).at(-1)![0], 'activateTab');
        // In another space, its color.
        await ev(() => T.rtApply('switchSpace', 'work'));
        await ev(() => T.rtDispatch('palette.open'));
        assert.equal(await computed('.palette-row .tag', 'background-color'), 'rgb(127, 179, 255)');
        await page.keyboard.press('Escape');
      });

      await t.test('the page\'s box: docked, hidden with the frame, and edge to edge with "keep the frame" off', async () => {
        const at = (o: Record<string, unknown>) => ({ width: 1440, height: 900, windowId: 1, mode: 'fullscreen', ...o });
        await mount();
        assert.deepEqual(await layout(), at({ left: 278, top: 8, right: 12, bottom: 12, radius: 12 }), '10 + 256 + 10, inside the 2 px border; 6 px above it, as shows past its shadow at its right and below');
        await mount({ settings: { sidebarPinnedOpen: false } });
        assert.deepEqual(await layout(), at({ left: 12, top: 8, right: 12, bottom: 12, radius: 12 }), 'hidden, with the frame');
        await ev(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForTimeout(60);
        assert.equal((await ev(() => T.rtLayouts())).at(-1)!.left, 12, 'peek moves nothing');
        await mount({ settings: { sidebarPinnedOpen: false, frameWhenHidden: false } });
        assert.deepEqual(await layout(), at({ left: 0, top: 0, right: 0, bottom: 0, radius: 0 }), 'no frame: the whole window, square');
        assert.ok(!(await ev(() => T.rtClasses('.nb')))!.includes('framed'));
        await ev(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForTimeout(60);
        assert.deepEqual((await ev(() => T.rtLayouts())).at(-1), at({ left: 0, top: 0, right: 0, bottom: 0, radius: 0 }), 'and while the sidebar peeks');
        const side = (await ev(() => T.rtRect('.sidebar')))!;
        assert.deepEqual([side.left, side.top], [10, 10], 'the peeking card still floats in from the edge');
        // Loading with no frame: the stretch along the page's top edge, centred.
        await ev(() => T.rtLoading(true));
        const bar = (await ev(() => T.rtRect('.load-bar')))!;
        assert.deepEqual([bar.top, bar.left, bar.right, bar.height], [0, 630, 810, 3]);
        await ev(() => T.rtLoading(false));
        // Docked, the setting changes nothing.
        await mount({ settings: { frameWhenHidden: false } });
        assert.equal((await layout())!.left, 278);
      });

      await t.test('the page loading ("Hazard edge"): a stretch of the card\'s top border marching, centred on the card, at most 180 px; nothing when nothing loads; windowed keeps the gutter', async () => {
        for (const settings of [{}, { sidebarPinnedOpen: false }]) {
          await mount({ settings });
          const l = await layout();
          assert.equal(l.top, 8, `${JSON.stringify(settings)}: the card's top 8 px down (6 px above its border)`);
          await ev(() => T.rtLoading(false));
          await page.waitForFunction(() => !T.rtShown('.load-bar'));
          assert.equal(await ev(() => T.rtVisible('.load-bar')), false, 'nothing loading: hidden');
          assert.equal(await computed('.load-bar', 'animation-name'), 'none', '… and still');
          await ev(() => T.rtLoading(true));
          await page.waitForFunction(() => T.rtVisible('.load-bar'));
          const [bar, card] = await ev(() => [T.rtRect('.load-bar')!, T.rtRect('.page')!]);
          assert.ok(bar.width > 0 && bar.width <= 180, `at most 180 px (${bar.width})`);
          assert.ok(Math.abs(bar.x - card.x) <= 0.5, `centred on the card (${bar.x} on ${card.x})`);
          assert.deepEqual([bar.top, bar.height], [card.top, 2], 'exactly over the card\'s 2 px top border');
          assert.equal(card.top, 6);
          assert.equal(await computed('.load-bar', 'animation-name'), 'nb-march');
          assert.match((await computed('.load-bar', 'background-image'))!, /repeating-linear-gradient/);
          await ev(() => T.rtLoading(false));
        }
        await mount({ mode: 'windowed' });
        assert.equal((await layout()).top, 12, 'windowed: the whole gutter above the card (the window\'s corners and controls)');
        await mount();
      });

      await t.test('a notice, a prompt or the space editor moves nothing: the page keeps its box', async () => {
        await mount();
        const before = await layout();
        await ev(() => T.rtSetUi({ notice: { id: 'n', text: 'Margin works in full screen.', actions: [{ id: 'go', label: 'Full screen', primary: true }] } }));
        assert.equal(await count('.notice'), 1);
        await page.waitForTimeout(60);
        assert.deepEqual(await layout(), before, 'a notice');
        await ev(() => T.rtSetUi({ notice: null, prompt: { id: 'app', title: 'Install Margin.app', text: 'Margin needs its app.', actions: [{ id: 'ok', label: 'Install', primary: true }] } }));
        assert.equal(await count('.prompt'), 1);
        await page.waitForTimeout(60);
        assert.deepEqual(await layout(), before, 'a prompt');
        await ev(() => T.rtDispatch('prompt.close'));
        await ev(() => T.rtDispatch('space.edit', 'personal'));
        assert.equal(await count('.editor'), 1);
        await page.waitForTimeout(60);
        assert.deepEqual(await layout(), before, 'the editor');
        await ev(() => T.rtDispatch('editor.cancel'));
      });

      await t.test('never paints over the page\'s box (on screen): docked, hidden, no frame', async () => {
        for (const settings of [{}, { sidebarPinnedOpen: false }, { sidebarPinnedOpen: false, frameWhenHidden: false }]) {
          await mount({ container: 'document', settings });
          const l = await layout();
          await ev((c) => { document.body.style.background = c; }, PAGE);
          await page.mouse.move(700, 450);
          await page.waitForTimeout(80);
          const shot = decodePng(await page.screenshot());
          const bad = [];
          const r = l.radius + 1; // the rounded corners: the page is cut there
          for (let y = l.top; y < 900 - l.bottom; y += 7) {
            for (let x = l.left; x < 1440 - l.right; x += 7) {
              const corner = (x < l.left + r || x >= 1440 - l.right - r) && (y < l.top + r || y >= 900 - l.bottom - r);
              if (!corner && shot.at(x, y) !== PAGE) bad.push([x, y, shot.at(x, y)]);
            }
          }
          assert.deepEqual(bad.slice(0, 5), [], `${JSON.stringify(settings)}: the page shows through everywhere in its box`);
          if (l.left > 0) {
            assert.equal(shot.at(l.left + 60, l.top - 1), INK, 'the border above');
            assert.equal(shot.at(l.left - 1, l.top + 60), INK, 'and at its left');
          }
        }
      });

      await t.test('the sidebar on the right (Settings › Appearance › Sidebar position): the left\'s layout mirrored, docked, hidden, peeking, windowed and beside the launcher', async () => {
        type Box = { left: number, right: number, top: number, bottom: number, width: number };
        type Way = { settings?: Record<string, unknown>, mode?: string, inNewTab?: boolean, peek?: boolean };
        const parts = ['.sidebar', 'm-page', '.resizer', '.peek-zone', '.load-bar', '.page-over', 'm-page-loader', 'm-launcher'];
        const measure = async (side: 'left' | 'right', o: Way) => {
          await mount({ mode: o.mode, inNewTab: o.inNewTab, settings: { ...o.settings, sidebarSide: side } });
          if (o.peek) { await ev(() => T.rtSetUi({ sidebar: 'peek' })); await page.evaluate(() => T.rtFrames(2)); }
          const l = await layout();
          const boxes = await ev((ss) => ss.map((s) => (T.rtCount(s) ? T.rtRect(s) : null)), parts);
          return { l, boxes: boxes as (Box | null)[], side: await ev(() => T.rtAttr('.nb', 'data-side')) };
        };
        const states: [string, Way][] = [
          ['docked', {}], ['hidden', { settings: { sidebarPinnedOpen: false } }], ['peeking', { settings: { sidebarPinnedOpen: false }, peek: true }],
          ['hidden, no frame', { settings: { sidebarPinnedOpen: false, frameWhenHidden: false } }],
          ['peeking, no frame', { settings: { sidebarPinnedOpen: false, frameWhenHidden: false }, peek: true }],
          ['windowed', { mode: 'windowed' }], ['beside the launcher', { inNewTab: true }],
        ];
        for (const [what, o] of states) {
          const a = await measure('left', o);
          const b = await measure('right', o);
          assert.deepEqual([a.side, b.side], ['left', 'right'], `${what}: the root says its side`);
          assert.deepEqual([b.l.left, b.l.right, b.l.top, b.l.bottom, b.l.radius], [a.l.right, a.l.left, a.l.top, a.l.bottom, a.l.radius], `${what}: the page's box mirrored (${JSON.stringify([a.l, b.l])})`);
          parts.forEach((s, i) => {
            const [p, q] = [a.boxes[i], b.boxes[i]];
            assert.equal(!p || !p.width, !q || !q.width, `${what}: ${s} drawn on both sides or neither`);
            if (!p || !q || !p.width) return;
            const ok = Math.abs(q.left - (1440 - p.right)) <= 1 && Math.abs(q.right - (1440 - p.left)) <= 1 && Math.abs(q.top - p.top) <= 1 && Math.abs(q.bottom - p.bottom) <= 1;
            assert.ok(ok, `${what}: ${s} mirrored (left ${JSON.stringify(p)}, right ${JSON.stringify(q)})`);
          });
        }
        // Docked: the sidebar at the right frame, the card at the left one, the handle in the gutter on the sidebar's left edge.
        await mount({ settings: { sidebarSide: 'right' } });
        assert.deepEqual(await layout(), { width: 1440, height: 900, windowId: 1, mode: 'fullscreen', left: 12, top: 8, right: 278, bottom: 12, radius: 12 });
        const [side, card, handle] = await ev(() => [T.rtRect('.sidebar')!, T.rtRect('m-page')!, T.rtRect('.resizer')!]);
        assert.deepEqual([side.left, side.right, card.left, card.right], [1174, 1430, 10, 1164]);
        assert.ok(handle.left > card.right && handle.right <= side.left, `the handle between the card and the sidebar (${JSON.stringify([card, handle, side])})`);
        // The toggle's icon turned round (its divider toward the sidebar); a row's insides as on the left.
        assert.equal(await computed('.side-toggle .ico', 'transform'), 'matrix(-1, 0, 0, 1, 0, 0)');
        const row = (await ev(() => T.rtRect('.today .tab')))!;
        const icon = (await ev(() => T.rtRect('.today .tab .fav')))!;
        assert.ok(icon.left - row.left < 20, 'a row\'s icon still at its left');
        // Dragged toward the page (leftward), the handle widens the sidebar.
        await ev(() => T.rtSentClear());
        await page.mouse.move(handle.x, handle.y);
        await page.mouse.down();
        await page.mouse.move(handle.x - 20, handle.y, { steps: 2 });
        await page.mouse.move(handle.x - 50, handle.y, { steps: 3 });
        await page.mouse.up();
        assert.deepEqual((await ev(() => T.rtSent())).filter(([k]) => k === 'updateSettings').at(-1), ['updateSettings', { patch: { sharedSidebarWidth: 306 } }]);
        // Hidden: the pointer at the right edge brings it out, at the left edge nothing.
        await mount({ container: 'document', settings: { sidebarSide: 'right', sidebarPinnedOpen: false } });
        await layout();
        const zone = (await ev(() => T.rtRect('.peek-zone')))!;
        assert.equal(zone.right, 1440, 'the zone at the right edge');
        await page.mouse.move(700, 450);
        await page.mouse.move(2, 450);
        await elapse(150, 'the hover zone\'s delay: the left edge must bring nothing out');
        assert.equal((await ev(() => T.rtVmFull())).sidebar, 'hidden', 'the left edge: nothing');
        await page.mouse.move(1438, 450);
        await page.waitForFunction(() => T.rtVmFull().sidebar === 'peek');
        const out = (await ev(() => T.rtRect('.sidebar')))!;
        assert.deepEqual([out.right, out.top], [1430, 10], 'out from the right, floating in from the edge');
        await page.mouse.move(700, 450);
      });

      await t.test('the sidebar on the right: the ground\'s dots never over the card, everywhere else as on the left (light and dark)', async () => {
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          for (const sidebarSide of ['left', 'right']) {
            for (const settings of [{}, { sidebarPinnedOpen: false }]) {
              await mount({ container: 'document', settings: { ...settings, sidebarSide } });
              const l = await layout();
              await ev((c) => {
                document.body.style.background = c;
                // (The sidebar's contents out of sight, its ground left: what's under them is the dots' to draw.)
                if (!document.getElementById('no-rows')) document.head.insertAdjacentHTML('beforeend', '<style id="no-rows">.sidebar > * { visibility: hidden !important; }</style>');
              }, PAGE);
              await page.mouse.move(700, 450);
              await page.evaluate(() => T.rtFrames(2));
              const shot = decodePng(await page.screenshot());
              const card = (await ev(() => T.rtRect('m-page')))!;
              const what = `${scheme}, ${sidebarSide}, ${JSON.stringify(settings)}`;
              const offset = scheme === 'dark' ? 5 : 4;
              const dx = sidebarSide === 'right' ? -offset : offset;
              assert.ok((await computed('m-page', 'box-shadow'))?.includes(` ${dx}px ${offset}px 0px`), `${what}: the page casts its shadow away from the sidebar`);
              assert.ok((await computed('.side-toggle', 'box-shadow'))?.includes(' 2px 2px 0px'), `${what}: the button keeps its own shadow`);
              const over = [];
              const bare = [];
              let dots = 0;
              // Each dot's centre (an 18 px grid from the window's corner) against the ground between dots.
              for (let cy = 9; cy < 900; cy += 18) {
                for (let cx = 9; cx < 1440; cx += 18) {
                  const inCard = cx >= l.left + 14 && cx < 1440 - l.right - 14 && cy >= l.top + 14 && cy < 900 - l.bottom - 14;
                  const nearCard = cx >= card.left - (sidebarSide === 'right' ? offset : 0) && cx < card.right + (sidebarSide === 'left' ? offset : 0) && cy >= card.top && cy < card.bottom + offset;
                  if (inCard && shot.at(cx, cy) !== PAGE) over.push([cx, cy, shot.at(cx, cy)]);
                  if (!nearCard) { dots++; if (shot.at(cx, cy) === shot.at(cx - 9, cy - 9)) bare.push([cx, cy, shot.at(cx, cy)]); }
                }
              }
              assert.deepEqual(over.slice(0, 5), [], `${what}: no dot over the card`);
              assert.ok(dots > 20, `${what}: ground to check (${dots})`);
              assert.deepEqual(bare.slice(0, 5), [], `${what}: a dot everywhere on the ground (${bare.length} of ${dots} missing)`);
            }
          }
          await ev(() => document.getElementById('no-rows')?.remove());
        }
        await page.emulateMedia({ colorScheme: null });
      });

      await t.test('two looks, the boards\': Soft brutal in light system mode, Night ink in dark', async () => {
        const look = async (scheme: 'light' | 'dark') => {
          await page.emulateMedia({ colorScheme: scheme });
          await mount({ inNewTab: true });
          await ev(() => T.rtSetUi({ settingsOpen: true }));
          return Object.fromEntries(await ev(() => ['.nb', '.tab.on', '.space-name', '.space-count', '.address', '.settings-form select'].map((s) => [s, [T.rtComputed(s, 'background-color'), T.rtComputed(s, 'color'), T.rtComputed(s, 'color-scheme')]])));
        };
        const light = await look('light');
        const dark = await look('dark');
        await page.emulateMedia({ colorScheme: null });
        // Light: ink on the space's pale ground; the chosen tab a white card; white fields.
        assert.equal(light['.nb'][1], 'rgb(29, 27, 22)', 'ink');
        assert.equal(light['.space-count'][1], 'rgb(91, 86, 71)', 'the muted count');
        assert.deepEqual(light['.tab.on'].slice(0, 2), ['rgb(255, 255, 255)', 'rgb(29, 27, 22)'], 'the chosen tab a white card');
        assert.equal(light['.address'][0], 'rgb(255, 255, 255)');
        // Dark: warm white on the night ground; the chosen tab and the space's name in the space's color.
        assert.equal(dark['.nb'][1], 'rgb(242, 238, 227)');
        assert.equal(dark['.space-count'][1], 'rgb(169, 163, 151)');
        assert.equal(dark['.tab.on'][1], 'rgb(22, 21, 26)', 'dark words on the space\'s color');
        assert.notEqual(dark['.tab.on'][0], light['.tab.on'][0]);
        assert.equal(dark['.space-name'][1], dark['.tab.on'][0], 'the name in the same color');
        assert.equal(dark['.address'][0], 'rgb(14, 13, 17)');
        assert.equal(light['.settings-form select'][2], 'light dark', 'Margin\'s inputs follow the mode');
      });

      await t.test('dedicated Settings: its own page, as System Settings (the categories beside the chosen one\'s settings); never under the search field in Margin.app\'s window', async () => {
        await settingsPageChecks(page);
      });

      await t.test('Settings: toggles drawn as Neo switches, buttons on one line', async () => {
        // (The core's shortcut defaults said, as Margin.app's hello says them: Reset shortcuts is one of its buttons.)
        await mount({ inNewTab: true, platform: { browser: 'safari', os: 'mac', features: { shortcuts: MAC_KEYS } } });
        await ev(() => T.rtSetUi({ settingsOpen: true }));
        assert.equal(await computed('.settings-form input.toggle', 'appearance'), 'none');
        assert.equal(await computed('.settings-form input.toggle', 'border-top-style'), 'solid');
        assert.equal(await computed('.settings-form input.toggle', 'border-top-left-radius'), '999px');
        assert.equal(await computed('.settings-form .small', 'white-space'), 'nowrap');
        await ev(() => T.unmountRuntime());
      });

      await t.test('Margin.app\'s own window with nothing hosted: its page area the launcher, opaque, never a see-through hole', async () => {
        await page.evaluate(() => T.mountRuntime({ width: 1280, height: 800, mode: 'windowed', appWindow: true }));
        const e = await page.evaluate(() => T.rtEmptyPage());
        assert.ok(e.page && e.launcher, 'a launcher drawn in the page card');
        const [px, py, pw, ph] = e.page!, [lx, ly, lw, lh] = e.launcher!;
        assert.ok(Math.abs(px + pw / 2 - (lx + lw / 2)) <= 1 && Math.abs(py + ph / 2 - (ly + lh / 2)) <= 1 && lw >= pw - 8 && lh >= ph - 8, `the page's box covered: ${e.page} ${e.launcher}`);
        const alpha = /^rgba\(/.test(e.background!) ? Number(e.background!.split(',').at(-1)!.replace(')', '')) : 1;
        assert.ok(/^rgba?\(/.test(e.background!) && alpha === 1, `opaque: ${e.background}`);
        await page.evaluate(() => T.unmountRuntime());
      });

      // Neubrutalism's own page loader (Margin.app, while an item opens): a white (in dark, night) card, Margin's
      // words as a small heavy label over a bar in the space's color (a thin ink border, a hard offset shadow), a
      // striped block running along it.
      await pageLoaderChecks(t, browser, {
        id: 'neubrutalism', dir: NEO, script,
        label: '.opening-label', mark: '.opening-run',
        animations: ['nb-run'],
        icon: { size: 32 },
        skeleton: [['.space-name', ''], ['.folders', '::before'], ['.today', '::before'], ['.chips', '::before'], ['.chips', '::after']],
        starting: ['nb-run', 'nb-wait'],
        look: async (page, ev) => {
          const read = () => ev(() => ({ card: T.rtLoader()!.background, bar: T.rtRect('.opening-bar')!, run: T.rtRect('.opening-run')!, label: T.rtRect('.opening-label')!, slot: T.rtRect('m-page-loader')!,
            fill: T.rtComputed('.opening-bar', 'background-color'), border: [T.rtComputed('.opening-bar', 'border-top-width'), T.rtComputed('.opening-bar', 'border-top-style'), T.rtComputed('.opening-bar', 'border-top-color')],
            shadow: T.rtComputed('.opening-bar', 'box-shadow'), stripes: T.rtComputed('.opening-run', 'background-image'),
            font: T.rtComputed('.opening-label', 'font-family'), size: parseFloat(T.rtComputed('.opening-label', 'font-size') ?? '0'), upper: T.rtComputed('.opening-label', 'text-transform'), ink: T.rtComputed('.opening-label', 'color') }));
          const a = await read();
          assert.deepEqual(rgba(a.card), [255, 255, 255, 1], 'a white card');
          assert.ok(['1px', '1.5px'].includes(a.border[0]!), `a thin border (${a.border[0]})`);
          assert.deepEqual([a.border[1], rgba(a.border[2])], ['solid', [29, 27, 22, 1]], 'in ink');
          assert.match(a.shadow ?? '', /3px 3px 0px/, 'a hard offset shadow (no blur)');
          assert.deepEqual(rgba(a.fill), [255, 210, 63, 1], 'the bar in the space\'s color');
          assert.match(a.stripes ?? '', /repeating-linear-gradient/, 'a striped block');
          assert.ok(Math.abs(a.bar.x - a.slot.x) <= 1 && Math.abs(a.bar.y - a.slot.y) <= 1, 'the bar in the card\'s middle');
          assert.ok(a.label.bottom <= a.bar.top - 8 && Math.abs(a.label.x - a.bar.x) <= 1, 'the words over it');
          assert.match(a.font ?? '', /Archivo Black/);
          assert.deepEqual([a.upper, rgba(a.ink)], ['uppercase', [29, 27, 22, 1]], 'heavy, upper case, ink');
          assert.ok(a.size >= 12 && a.size <= 14, `a small label (${a.size}px)`);
          assert.equal(await ev(() => document.fonts.check('30px "Archivo Black"')), true, 'its bundled font');
          // The block runs along the bar, always inside its border.
          const seen = new Set<number>();
          for (let i = 0; i < 8; i++) {
            const b = await read();
            assert.ok(b.run.left >= b.bar.left + 3 && b.run.right <= b.bar.right - 3 && b.run.top >= b.bar.top + 3 && b.run.bottom <= b.bar.bottom - 3, `the block inside the bar (${JSON.stringify([b.run, b.bar])})`);
            seen.add(Math.round(b.run.left));
            await page.waitForTimeout(90);
          }
          assert.ok(seen.size >= 3, `… and moving (${[...seen]})`);
          await ev(() => T.rtApply('switchSpace', 'work'));
          assert.deepEqual(rgba((await read()).fill), [127, 179, 255, 1], 'another space, its color');
          await ev(() => T.rtApply('switchSpace', 'personal'));
        },
        looks: [
          ['Dark Mode: Night ink', { colorScheme: 'dark' }, async (_page, ev) => {
            assert.deepEqual(rgba((await ev(() => T.rtLoader()))!.background), [28, 27, 33, 1]);
            assert.deepEqual(rgba(await ev(() => T.rtComputed('.opening-label', 'color'))), [242, 238, 227, 1]);
            assert.deepEqual(rgba(await ev(() => T.rtComputed('.opening-bar', 'border-top-color'))), [0, 0, 0, 1], 'a black border');
          }],
        ],
      });

      await t.test('no request was made, no error thrown', () => {
        assert.deepEqual(seen.requests, []);
        assert.deepEqual(seen.errors, []);
      });
      await context.close();
    } finally {
      await browser.close();
    }
  });
}
