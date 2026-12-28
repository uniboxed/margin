// The theme kit's example (skills/margin-theme/template/: "Paper arcade" light,
// "Quiet night" dark; Margin's own Pixel until 2026-12-27) as a theme package in real engines: Playwright's WebKit and
// Chromium, headless, every network request refused. It loads as a built-in
// theme with nothing removed and its two fonts from bundled bytes; draws the
// sidebar (the n-1 world tag, folders, rows and their states, TODAY, the
// numbered chips) through the runtime with a mock host; places the page's box
// (docked, hidden with and without the frame, peek, the width setting); never
// paints over the page's box (checked on screen, pixel by pixel); caps the
// palette and drives it from the keyboard; draws every part with Margin's
// words only; follows the system's light or dark; and keeps its cursors still
// at rest (no blink: 2026-11-29).
// `npm run test:theme`. (Its loading, gestures, notices and behaviors run in
// feedback.test.ts and behaviors.test.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elapse } from '../support/wait.ts';
import { inflateSync } from 'node:zlib';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, EXAMPLE } from './package.ts';
import { pageLoaderChecks, rgba } from './page-card.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { settingsPageChecks } from './settings-page.ts';

// What the harness puts on the page's window (harness.ts), as the page functions below read it.
declare const T: Harness;
declare const __rt: HarnessRt;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const script = harnessScript();
const pkg = themeForPage(EXAMPLE);
const FONTS = ['Press Start 2P', 'Pixelify Sans'];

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
  test(`Pixel's package in ${name}`, { skip: absent(engine) }, async (t) => {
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
      const text = (s: string) => ev((x) => T.rtText(x), s);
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

      await t.test('loads with nothing removed, its two fonts from the bundled bytes and nothing else', async () => {
        const raw = await ev(([p, f]) => T.loadExample(p).then((r) => ({ ...r, fonts: f.map((x) => document.fonts.check(`16px "${x}"`)) })), [pkg, FONTS]);
        assert.equal(raw.ok, true);
        assert.deepEqual([raw.removed, raw.errors], [[], []], 'the sanitizer removes nothing');
        const r = await ev(([p, f]) => T.loadBuiltin(p, 'my-theme', f), [pkg, FONTS]);
        assert.equal(r.ok, true);
        assert.equal(r.id, 'my-theme');
        assert.deepEqual(r.read.slice(0, 3).sort(), ['theme.css', 'theme.html', 'theme.json']);
        assert.deepEqual(r.read.slice(3).sort(), ['fonts/pixelify-sans-latin-ext.woff2', 'fonts/pixelify-sans-latin.woff2', 'fonts/press-start-2p-latin-ext.woff2', 'fonts/press-start-2p-latin.woff2'], 'the fonts theme.json lists, nothing else');
        assert.deepEqual(r.fontErrors, []);
        assert.deepEqual(r.fonts, [true, true], 'Press Start 2P and Pixelify Sans are ready');
      });

      await t.test('the sidebar: the 1-1 world tag, the name, ×count, folders, rows, TODAY, CLEAR, the numbered chips', async () => {
        await mount();
        assert.deepEqual(await text('.space-head .world'), ['1-1']);
        assert.deepEqual(await text('.space-name'), ['Personal']);
        assert.equal(await ev(() => T.rtComputed('.space-name', 'text-transform')), 'none', 'as it was written, readable');
        assert.deepEqual(await text('.space-head .count'), ['×200']);
        assert.equal(await count('.tab'), 200);
        assert.equal(await count('.folder'), 2);
        assert.deepEqual(await text('.folder-name'), ['Reading', 'Lisbon']);
        assert.deepEqual(await text('.chip'), ['1', '2', '3'], 'chips by number, counted from 1');
        assert.equal(await count('.chip.on'), 1);
        assert.equal(await count('.tab.on'), 1, 'one row lit');
        assert.equal(await ev(() => T.rtShown('.tab.on .cursor .now')), true, 'the ▶ cursor before it (shown)');
        assert.equal(await count('.clear'), 1);
        assert.deepEqual(await text('.today-label'), ['TODAY']);
        assert.equal(await count('.new-tab'), 1);
        assert.ok(await count('.tab .letter') > 0, 'a letter on the site\'s color where there\'s no icon');
        assert.ok(await count('.tab img.fav') > 0, 'the site\'s icon where there is one');
        assert.equal(await count('.today .tab .x'), 170, 'every tab has its ×');
        assert.equal(await ev(() => T.rtVisible('.today .tab .x')), false, 'shown on hover only');
        assert.equal(await count('[m-action], [m-arg], m-for, m-if, m-else'), 0, 'no template syntax left');
        // Paper arcade's colours and type (the light look: Playwright's default scheme).
        assert.equal(await ev(() => T.rtComputed('.sidebar', 'background-color')), 'rgba(0, 0, 0, 0)', 'no panel round the sidebar: straight on the ground');
        assert.equal(await ev(() => T.rtComputed('.tab.on', 'color')), 'rgb(43, 35, 64)', 'the row shown keeps the ink');
        assert.equal(await ev(() => T.rtComputed('.tab.on', 'background-color')), 'rgb(255, 255, 255)', 'a white key');
        assert.match((await ev(() => T.rtComputed('.tab.on', 'box-shadow')))!, /rgb\(43, 35, 64\).*inset/, 'with an ink rim');
        assert.match((await ev(() => T.rtComputed('.space-name', 'font-family')))!, /Pixelify Sans/);
        assert.match((await ev(() => T.rtComputed('.tab .title', 'font-family')))!, /Pixelify Sans/);
        assert.equal(await ev(() => T.rtComputed('.tab .title', 'font-size')), '14px', 'titles readable, never the display font');
        assert.match((await ev(() => T.rtComputed('.space-head .world', 'font-family')))!, /Press Start 2P/, 'the display font for the tiny tag');
        assert.equal(await ev(() => T.rtComputed('.space-head .world', 'font-size')), '7px');
        assert.notEqual(await ev(() => T.rtComputed('.space-head .world', 'color')), 'rgb(43, 35, 64)', 'the tag in the space\'s colour, deepened (not the ink)');
        // Another space: 2-1.
        await ev(() => T.rtApply('switchSpace', 'work'));
        assert.deepEqual(await text('.space-head .world'), ['2-1']);
        assert.deepEqual(await text('.space-name'), ['Work']);
        assert.equal(await count('.chip.on'), 1);
        assert.deepEqual(await ev(() => T.rtAttr('.chip', 'aria-pressed', 1)), 'true');
      });

      await t.test('row states: asleep, playing, loading, behind, not open, a pin\'s ×; STAGE CLEAR! when today is empty', async () => {
        await mount();
        assert.ok(await count('.tab.asleep') > 0);
        assert.equal(await count('.tab.asleep .zz'), await count('.tab.asleep'), 'a "z" on each sleeping row');
        assert.equal(await ev(() => T.rtComputed('.tab.asleep .title', 'color')), 'rgb(107, 99, 128)', 'dimmed to the secondary ink (4.8:1, still readable)');
        assert.ok(await count('.tab .eq') > 0, 'playing rows: the green bars');
        assert.equal(await count('.tab .eq i'), 3 * await count('.tab .eq'));
        assert.equal(await ev(() => T.rtComputed('.tab .eq i', 'animation-name')), 'px-eq');
        assert.equal(await count('.busy'), 0);
        await ev(() => T.rtLoading(true));
        assert.ok(await count('.tab.busy') > 0);
        assert.equal(await ev(() => T.rtComputed('.tab.busy .fav', 'animation-name')), 'px-busy', 'its icon box blinks');
        assert.match((await ev(() => T.rtComputed('.tab.busy .fav', 'animation-timing-function')))!, /steps\(1/, 'in steps');
        await ev(() => T.rtLoading(false));
        // A new tab on the way (⌘T, the palette): the tab in front only softly, a hollow, still ▷.
        await ev(() => T.rtDispatch('tab.new'));
        assert.equal(await count('.tab.behind'), 1);
        assert.equal(await count('.tab.on'), 0);
        assert.equal(await ev(() => T.rtVisible('.tab.behind .cursor .was')), true);
        assert.equal(await ev(() => T.rtComputed('.tab.behind .cursor .was', 'animation-name')), 'none', 'still');
        await page.keyboard.press('Escape');
        // A Margin tab with no browser tab: drawn as any tab (2026-11-08), only marked for a theme that wants to.
        await edit("return { ...s, keptTabs: { 't-k1': { id: 't-k1', url: 'https://kept.example/', title: 'Kept for later', favIconUrl: '', spaceId: 'personal', order: 0.5, lastActive: 1, keptAt: 1, why: 'window' } } };");
        assert.equal(await count('.tab.not-open'), 1);
        assert.equal(await ev(() => T.rtComputed('.tab.not-open .title', 'opacity')), '1');
        assert.notEqual(await ev(() => T.rtComputed('.tab.not-open .fav', 'outline-style')), 'dashed');
        // Pins: × only on those open in a tab, closing the tab (the pin stays).
        const pins = await count('.folder .tab.pin');
        assert.ok(pins > 0);
        assert.equal(await count('.folder .tab.pin .x'), await count('.folder .tab.pin.open'));
        await ev(() => T.rtSentClear());
        const row = (await ev(() => T.rtBox('.today .tab', 0)))!;
        await page.mouse.move(row.x, row.y);
        assert.equal(await ev(() => T.rtVisible('.today .tab .x')), true, 'hovered: its ×');
        const x = (await ev(() => T.rtRect('.today .tab .x')))!;
        const id = (await ev(() => T.rtTodayIds(1)))[0];
        await page.mouse.click(x.x, x.y);
        assert.deepEqual((await ev(() => T.rtSent())).filter(([k]) => k === 'closeTab'), [['closeTab', { tabId: id }]]);
        // Today emptied: the board's line.
        await edit('return { ...s, keptTabs: {} };');
        await ev(() => T.rtApply('clearToday'));
        assert.equal(await count('.clear'), 0);
        assert.deepEqual(await text('.stage-clear'), ['STAGE CLEAR!NEW TABS LAND HERE.']);
        assert.deepEqual(await ev(() => T.rtRefused()), []);
      });

      await t.test('the page\'s box: docked beside the 252 px sidebar, a 16 px gutter at its left, 8 px round it, no radius; the width setting; hidden, peek, no frame', async () => {
        await mount();
        assert.deepEqual(await layout(), { left: 286, top: 8, right: 10, bottom: 10, radius: 0, width: 1440, height: 900, windowId: 1, mode: 'fullscreen' }, '16 + 252 + 18; 8 above, 10 at its right and below: 6 px of ground past its edge and its shadow each side');
        await mount({ settings: { themes: { 'my-theme': { sidebarWidth: '300px' } } } });
        assert.equal((await layout())!.left, 334);
        await mount({ settings: { themes: { 'my-theme': { sidebarWidth: '520px' } } } });
        assert.equal((await layout())!.left, 286, 'out of range: the default');
        await mount({ settings: { sidebarPinnedOpen: false } });
        assert.deepEqual(await layout(), { left: 16, top: 8, right: 10, bottom: 10, radius: 0, width: 1440, height: 900, windowId: 1, mode: 'fullscreen' }, 'hidden: the gutter at its left, half of it round the rest');
        assert.equal(await count('.peek-zone'), 1);
        assert.equal(await ev(() => T.rtVisible('.peek-zone')), true);
        await ev(() => T.rtSetUi({ sidebar: 'peek' }));
        await page.waitForTimeout(60);
        assert.equal((await ev(() => T.rtLayouts())).at(-1)!.left, 16, 'out over the page, the sidebar moves nothing');
        const side = (await ev(() => T.rtRect('.sidebar')))!;
        assert.deepEqual([side.left, side.top, side.width], [14, 14, 252], 'a floating card 14 px from the edges');
        assert.equal(await ev(() => T.rtComputed('.sidebar', 'z-index')), '8');
        await mount({ settings: { sidebarPinnedOpen: false, frameWhenHidden: false } });
        assert.deepEqual(await layout(), { left: 0, top: 0, right: 0, bottom: 0, radius: 0, width: 1440, height: 900, windowId: 1, mode: 'fullscreen' }, '"keep the frame" off: the whole window');
        await mount({ mode: 'windowed' });
        assert.equal((await layout())!.left, 286, 'windowed: the same box');
        assert.equal((await layout())!.top, 16, '… with the whole gutter above it (the window\'s corners and controls)');
        assert.deepEqual([(await layout())!.right, (await layout())!.bottom], [18, 18], '… and 2 px more round it');
      });

      await t.test('the page loading ("Runner"): a 7 x 6 sprite on the card\'s top edge, in a lane of at most 220 px centred on the card, moved by transform; nothing when nothing loads', async () => {
        for (const settings of [{}, { sidebarPinnedOpen: false }]) {
          await mount({ settings });
          const l = await layout();
          assert.equal(l.top, 8, `${JSON.stringify(settings)}: the card's top 8 px down`);
          await ev(() => T.rtLoading(false));
          await page.waitForFunction(() => !T.rtShown('.load-bar'));
          assert.equal(await ev(() => T.rtVisible('.load-bar')), false, 'nothing loading: hidden');
          assert.equal(await ev(() => T.rtComputed('.runner', 'animation-name')), 'none', '… and still');
          await ev(() => T.rtLoading(true));
          await page.waitForFunction(() => T.rtVisible('.load-bar'));
          const [lane, card] = await ev(() => [T.rtRect('.load-bar')!, T.rtRect('.page')!]);
          assert.ok(lane.width > 0 && lane.width <= 220, `a lane of at most 220 px (${lane.width})`);
          assert.ok(Math.abs(lane.x - card.x) <= 0.5, `centred on the card (${lane.x} on ${card.x})`);
          assert.equal(lane.bottom, card.top, 'its floor the card\'s top edge');
          assert.equal(card.top, 8);
          assert.equal(await ev(() => T.rtComputed('.runner', 'animation-name')), 'px-run');
          // The sprite: rows 0-5 from its 1 px box's top, the last its feet, on the card's edge; inside the lane.
          const at = (r: { top: number, left: number }) => {
            assert.equal(r.top + 6, card.top, 'its feet on the card\'s top edge');
            assert.ok(r.left >= lane.left && r.left + 7 <= lane.right, `in the lane (${r.left})`);
          };
          const first = (await ev(() => T.rtRect('.runner')))!;
          at(first);
          // Running: it reaches another place in the lane (the next of its steps), its feet still on the edge.
          await page.waitForFunction((x) => Math.round(T.rtRect('.runner')!.left) !== x, Math.round(first.left));
          at((await ev(() => T.rtRect('.runner')))!);
          await ev(() => T.rtLoading(false));
        }
        await mount();
      });

      await t.test('never paints over the page\'s box: the ground, its dots and the border all stop at its edge (on screen)', async () => {
        for (const settings of [{}, { sidebarPinnedOpen: false }]) {
          await mount({ container: 'document', settings });
          const l = await layout();
          await ev(() => { document.body.style.background = '#ff00ff'; });
          await page.mouse.move(700, 450);
          await page.waitForTimeout(60);
          const shot = decodePng(await page.screenshot());
          const bad = [];
          for (let y = l.top; y < 900 - l.bottom; y += 7) for (let x = l.left; x < 1440 - l.right; x += 7) if (shot.at(x, y) !== '#ff00ff') bad.push([x, y, shot.at(x, y)]);
          assert.deepEqual(bad.slice(0, 5), [], `${JSON.stringify(settings)}: the page shows through everywhere in its box`);
          // Just outside: a lighter 2 px edge above and at its left (its lift: the ink at 30% on the ground), the corner
          // between them left out, the ground past it; a hard stepped shadow (2 px, then 4 px) at its bottom right.
          const r = 1440 - l.right, b = 900 - l.bottom;
          const lift = (c: string) => { const [rr, gg, bb] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.abs(rr - 183) <= 3 && Math.abs(gg - 177) <= 3 && Math.abs(bb - 177) <= 3; };
          assert.ok(lift(shot.at(l.left + 40, l.top - 1)), `its lift above: ${shot.at(l.left + 40, l.top - 1)}`);
          assert.ok(lift(shot.at(l.left - 2, l.top + 40)), `its lift at its left: ${shot.at(l.left - 2, l.top + 40)}`);
          assert.equal(shot.at(l.left - 1, l.top - 1), '#f3eee2', 'the corner between them: the ground');
          assert.equal(shot.at(l.left + 40, l.top - 3), '#f3eee2', 'the ground above');
          assert.equal(shot.at(l.left - 3, l.top + 40), '#f3eee2', 'the ground at its left');
          assert.equal(shot.at(l.left + 40, b + 1), '#2b2340', 'the shadow under it');
          assert.equal(shot.at(r + 1, l.top + 40), '#2b2340', 'the shadow at its right');
          assert.equal(shot.at(r + 3, l.top + 5), '#2b2340', 'the shadow\'s second step');
          assert.equal(shot.at(r + 3, l.top + 3), '#f3eee2', 'its stepped corner: the ground');
          assert.equal(shot.at(l.left + 1, b + 1), '#f3eee2', 'its other stepped corner: the ground');
          assert.equal(shot.at(1440 - 2, 450), '#f3eee2', 'the ground in the gutter');
        }
      });

      // Settings › Appearance › Sidebar position (ui/sidebar-side.ts): Pixel draws its sidebar on the right too. Only
      // the layout turns: the page's box mirrored, the sidebar's edges (its peek zone, its handle, its gutter) with it;
      // the card's lift and stepped shadow swap sides against the page. The rows read as on the left.
      await t.test('the sidebar on the right: the page\'s box mirrored; hidden, peek and its zone, the handle, no frame, windowed, the new-tab page', async () => {
        const right = (settings = {}, o = {}) => mount({ settings: { sidebarSide: 'right', ...settings }, ...o });
        const box = { top: 8, bottom: 10, radius: 0, width: 1440, height: 900, windowId: 1, mode: 'fullscreen' };
        await mount();
        assert.equal(await ev(() => T.rtAttr('.my-theme', 'data-side')), 'left', 'the left by default');
        await right();
        assert.equal(await ev(() => T.rtAttr('.my-theme', 'data-side')), 'right');
        assert.deepEqual(await layout(), { ...box, left: 10, right: 286 }, 'the docked box mirrored: 16 + 252 + 18 at its right, the frame at its left');
        const side = (await ev(() => T.rtRect('.sidebar')))!;
        assert.deepEqual([side.left, side.right, side.width], [1440 - 16 - 252, 1440 - 16, 252], 'the sidebar at the right, the gutter past it');
        const handle = (await ev(() => T.rtRect('.resizer')))!;
        assert.ok(handle.right <= side.left && handle.left >= 1440 - 286, `the handle in the gap at the sidebar's left (${handle.left}–${handle.right})`);
        assert.equal(Math.round(handle.left + handle.width / 2), side.left - 9, 'in the gap\'s middle');
        assert.equal(await ev(() => T.rtComputed('.side-toggle .pix', 'transform')), 'matrix(-1, 0, 0, 1, 0, 0)', 'the toggle\'s picture turned round: its panel at the right');
        assert.equal((await ev(() => T.rtComputed('.column', '--m-swipe-bleed')))!.trim(), '18px 16px', 'a slide shows out to the page card at its left and the window\'s edge at its right');
        assert.equal(await ev(() => T.rtComputed('.tab .cursor', 'left')), '5px', 'the rows read as on the left: the ▶ before each');
        // The runner's lane centred on the card.
        await ev(() => T.rtLoading(true));
        await page.waitForFunction(() => T.rtVisible('.load-bar'));
        const [lane, card] = await ev(() => [T.rtRect('.load-bar')!, T.rtRect('.page')!]);
        assert.ok(Math.abs(lane.x - card.x) <= 0.5 && lane.bottom === card.top, `the runner's lane centred on the card (${lane.x} on ${card.x})`);
        await ev(() => T.rtLoading(false));
        await right({ themes: { 'my-theme': { sidebarWidth: '300px' } } });
        assert.equal((await layout())!.right, 334, 'the width setting');
        // Dragging the handle toward the page (leftward) widens it.
        await right();
        await layout();
        const h = (await ev(() => T.rtBox('.resizer')))!;
        await ev(() => T.rtSentClear());
        await page.mouse.move(h.x, h.y);
        await page.mouse.down();
        await page.mouse.move(h.x - 20, h.y, { steps: 2 });
        await page.mouse.move(h.x - 40, h.y, { steps: 3 });
        await page.mouse.up();
        assert.deepEqual((await ev(() => T.rtSent())).filter(([k]) => k === 'updateSettings').at(-1), ['updateSettings', { patch: { sharedSidebarWidth: 292 } }], 'dragged 40 px left: 40 px wider');
        // Hidden: the box mirrored, the zone at the right edge; peek: out from the right, moving nothing.
        await right({ sidebarPinnedOpen: false });
        assert.deepEqual(await layout(), { ...box, left: 10, right: 16 }, 'hidden: the gutter at its right, the frame at its left');
        assert.equal((await ev(() => T.rtRect('.sidebar')))!.width, 0);
        const zone = (await ev(() => T.rtRect('.peek-zone')))!;
        assert.ok(zone.width > 0 && zone.right === 1440 && zone.left === 1440 - zone.width, `the peek zone at the right edge (${zone.left}–${zone.right})`);
        await page.mouse.move(700, 450);
        await page.mouse.move(1437, 450, { steps: 4 });
        await page.waitForFunction(() => T.rtVmFull().sidebar === 'peek');
        await page.evaluate(() => T.rtFrames(2));
        assert.equal((await ev(() => T.rtLayouts())).at(-1)!.right, 16, 'out over the page, the sidebar moves nothing');
        const out = (await ev(() => T.rtRect('.sidebar')))!;
        assert.deepEqual([out.right, out.top, out.width], [1440 - 14, 14, 252], 'a floating card 14 px from the right edge');
        await page.mouse.move(1300, 450, { steps: 4 });
        await elapse(450, 'past the peek\'s leave delay: it must stay out while the pointer is over it');
        assert.equal((await ev(() => T.rtVmFull())).sidebar, 'peek', 'still out while the pointer is over it');
        await page.mouse.move(400, 450);
        await right({ sidebarPinnedOpen: false, frameWhenHidden: false });
        assert.deepEqual(await layout(), { ...box, top: 0, bottom: 0, left: 0, right: 0 }, '"keep the frame" off: the whole window');
        await right({}, { mode: 'windowed' });
        assert.deepEqual(await layout(), { ...box, mode: 'windowed', top: 16, bottom: 18, left: 18, right: 286 }, 'windowed: mirrored too');
        // Over the page: a notice in the card's corner by the sidebar.
        await ev(() => T.rtSetUi({ notice: { id: 'fs', text: 'Margin works in full screen.', actions: [{ id: 'no', label: 'Not now' }] } }));
        const notice = (await ev(() => T.rtRect('.notice')))!;
        assert.equal(notice.right, 1440 - 286 - 20, 'a notice 20 px in from the card\'s right');
        await ev(() => T.rtSetUi({ notice: null }));
        // The new-tab page beside it.
        await right({}, { inNewTab: true, mode: 'inpage' });
        assert.equal((await layout())!.right, 286, 'the new-tab page: beside the sidebar, which stays');
        const [launcher, nav] = await ev(() => [T.rtRect('.launcher-slot')!, T.rtRect('.sidebar')!]);
        assert.ok(launcher.right <= nav.left && launcher.left === 10, `the launcher in the card's place (${launcher.left}–${launcher.right})`);
      });

      await t.test('the sidebar on the right, on screen: the dots cut out exactly at the card, its lift and stepped shadow mirrored, the page clear', async () => {
        for (const settings of [{}, { sidebarPinnedOpen: false }]) {
          await mount({ container: 'document', settings: { sidebarSide: 'right', ...settings } });
          const l = await layout();
          await ev(() => { document.body.style.background = '#ff00ff'; });
          await page.mouse.move(700, 450);
          await page.evaluate(() => T.rtFrames(2));
          const shot = decodePng(await page.screenshot());
          const what = JSON.stringify(settings);
          const bad = [];
          for (let y = l.top; y < 900 - l.bottom; y += 7) for (let x = l.left; x < 1440 - l.right; x += 7) if (shot.at(x, y) !== '#ff00ff') bad.push([x, y, shot.at(x, y)]);
          assert.deepEqual(bad.slice(0, 5), [], `${what}: the page shows through everywhere in its box`);
          const r = 1440 - l.right, b = 900 - l.bottom;
          const lift = (c: string) => { const [rr, gg, bb] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.abs(rr - 183) <= 3 && Math.abs(gg - 177) <= 3 && Math.abs(bb - 177) <= 3; };
          assert.ok(lift(shot.at(l.left + 40, l.top - 1)), `${what}: its lift above: ${shot.at(l.left + 40, l.top - 1)}`);
          assert.ok(lift(shot.at(r + 1, l.top + 40)), `${what}: its lift at its right: ${shot.at(r + 1, l.top + 40)}`);
          assert.equal(shot.at(l.left + 40, b + 1), '#2b2340', 'the shadow under it');
          assert.equal(shot.at(l.left - 2, l.top + 40), '#2b2340', 'the shadow at its left');
          assert.equal(shot.at(l.left - 4, l.top + 5), '#2b2340', 'the shadow\'s second step');
          assert.equal(shot.at(l.left - 4, l.top + 3), '#f3eee2', 'its stepped corner: the ground');
          // The dots (a 16 px grid): cut out from the card's shadow to past its lift, no more and no less. The columns
          // they're drawn in, beside the card: the nearest each side right up to the cut's edges.
          const dotted = (c: string) => c !== '#f3eee2' && c !== '#ff00ff' && c !== '#2b2340' && !lift(c);
          const cols: number[] = [];
          for (let x = 0; x < 1440; x++) for (let y = l.top + 40; y < l.top + 72; y++) if (dotted(shot.at(x, y))) { cols.push(x); break; }
          const inside = cols.filter((x) => x >= l.left - 4 && x < r + 2);
          assert.deepEqual(inside, [], `${what}: no dots on the card, its lift or its shadow`);
          // In the 10px frame the first dot (x=8) is under the left shadow. Check
          // every grid column that does fit, including the wider hidden frame.
          for (let x = 8; x < 1440; x += 16) {
            if (x >= l.left - 4 && x < r + 2) continue;
            assert.ok(cols.some((c) => Math.abs(c - x) <= 1), `${what}: the dots' column at ${x}`);
          }
        }
      });

      await t.test('the palette: SELECT DESTINATION, the > field focused, at most eight rows then it scrolls, driven from the keyboard', async () => {
        await mount();
        // (Not by a click on the address: that edits the page's own, command-bar-address.test.ts. The pointer off the
        // list, where the test before leaves it: it selects the row it's on.)
        await page.mouse.move(1430, 890);
        await ev(() => T.rtDispatch('palette.open'));
        assert.equal(await count('.palette'), 1);
        assert.deepEqual(await text('.palette-title'), ['SELECT DESTINATION']);
        assert.equal(await ev(() => T.rtActive()), 'palette', 'its field has the focus');
        const rows = await count('.palette-row');
        assert.ok(rows > 8, `${rows} rows`);
        const list = (await ev(() => T.rtRect('.palette-rows')))!;
        assert.ok(list.height <= 8 * 42 + 1, `eight rows show (${list.height} px)`);
        const box = (await ev(() => T.rtRect('.palette')))!;
        assert.ok(box.bottom <= 900 && box.top >= 0, 'the box stays in the window');
        assert.ok(Math.abs(box.top - 900 * 0.322) <= 1, `its top where Arc's command bar's is, 32.2% down (${box.top}–${box.bottom})`);
        assert.deepEqual([Math.round(box.width), Math.round(box.left + box.width / 2)], [696, 720], 'the board\'s 660 px box and its padding, centred');
        assert.equal(await count('.palette-row.on'), 1);
        for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowDown');
        const vm = await ev(() => T.rtVmFull());
        assert.equal(vm.selected, vm.rowIds[11]);
        const on = (await ev(() => T.rtRect('.palette-row.on')))!;
        assert.ok(on.top >= list.top - 1 && on.bottom <= list.bottom + 1, 'the selected row scrolled into view');
        assert.equal(await ev(() => T.rtShown('.palette-row.on .cursor .now')), true, 'with its ▶ (shown)');
        await page.keyboard.type('nimbus');
        assert.ok((await ev(() => T.rtVmFull()))!.rows.slice(0, 2).every((r) => /nimbus/i.test(r)));
        await page.keyboard.press('Enter');
        assert.equal(await count('.palette'), 0, 'Enter goes and closes it');
        assert.equal((await ev(() => T.rtSent())).at(-1)![0], 'activateTab');
        await ev(() => T.rtDispatch('palette.open'));
        await page.keyboard.type('zzzz-nothing-at-all');
        await page.keyboard.press('Escape');
        assert.equal(await count('.palette'), 0, 'Escape closes it');
      });

      await t.test('every other part, in Margin\'s words: a menu, the space editor, a notice, a prompt', async () => {
        await mount();
        const tab = (await ev(() => T.rtTodayIds(1)))[0];
        await ev((id) => T.rtSetUi({ menu: { kind: 'tab', id, x: 60, y: 400 } }), tab);
        const items = (await ev(() => T.rtVmFull()))!.menu!.filter(Boolean);
        assert.deepEqual(await text('.menu .menu-item'), items, 'each item its label, nothing more');
        assert.equal(await ev(() => T.rtAttr('.menu', 'aria-label')), 'Tab');
        assert.ok(await count('.menu-sep') > 0);
        assert.equal(await ev(() => T.rtComputed('.menu', 'background-color')), 'rgb(255, 255, 255)', 'a white panel');
        assert.equal((await ev(() => T.rtComputed('.menu', 'box-shadow')))!.split('rgb').length - 1, 8, 'its notched ink border and notched hard shadow, four hard shadows each');
        assert.equal(await ev(() => T.rtComputed('.menu', 'clip-path')), 'none', 'no clip (it would cut its shadow)');
        await ev(() => T.rtSetUi({ menu: null }));

        await ev(() => T.rtDispatch('space.edit', 'personal'));
        assert.deepEqual(await text('.editor-title'), ['Edit space']);
        assert.equal(await count('.editor .swatch'), 8);
        assert.deepEqual(await text('.editor .actions button'), ['Delete', 'Cancel', 'Save']);
        assert.equal(await ev(() => T.rtAttr('.editor-name', 'placeholder')), 'Space name');
        await ev(() => T.rtDispatch('editor.cancel'));
        assert.equal(await count('.editor'), 0);

        await ev(() => T.rtSetUi({ notice: { id: 'fs', text: 'Margin works in full screen.', actions: [{ id: 'go', label: 'Full screen', primary: true }, { id: 'no', label: 'Not now' }] } }));
        assert.deepEqual(await text('.notice .text, .notice button'), ['Margin works in full screen.', 'Full screen', 'Not now']);
        assert.equal(await count('.notice svg.more'), 1, 'the RPG box\'s ▼, an svg');
        const slot = await layout();
        const notice = (await ev(() => T.rtRect('.notice')))!;
        assert.ok(notice.left >= slot.left && notice.bottom <= 900 - slot.bottom, 'over the page');
        assert.equal(slot.right, 10, 'a notice moves nothing');
        await ev(() => T.rtSetUi({ notice: null }));
        await ev(() => T.rtSetUi({ prompt: { id: 'app', title: 'Install Margin.app', text: 'Margin needs its app on the Mac.', actions: [{ id: 'later', label: 'Later' }, { id: 'ok', label: 'Install', primary: true }] } }));
        assert.deepEqual(await text('.prompt-title, .prompt-text, .prompt button'), ['Install Margin.app', 'Margin needs its app on the Mac.', 'Later', 'Install']);
        assert.equal(await ev(() => T.rtComputed('.prompt-title', 'color')), 'rgb(43, 35, 64)');
        assert.match((await ev(() => T.rtComputed('.prompt-title', 'font-family')))!, /Press Start 2P/, 'a small label in the display font');
        assert.equal((await ev(() => T.rtLayouts())).at(-1)!.right, 10, 'a prompt moves nothing either');
        await ev(() => T.rtDispatch('prompt.close'));
        assert.equal(await count('.prompt'), 0);
        assert.deepEqual(await ev(() => T.rtRefused()), []);
      });

      await t.test('dedicated Settings: its own page, as System Settings (the categories beside the chosen one\'s settings); never under the search field in Margin.app\'s window', async () => {
        await settingsPageChecks(page);
      });

      await t.test('the new-tab page: a title screen, the > field focused, pinned tiles, the archive; Settings in Pixel\'s inputs', async () => {
        await mount({ inNewTab: true, mode: 'inpage', platform: { browser: 'safari', os: 'mac', features: { sleepTabs: 'discard', blockGestures: true, newTabHint: true, search: 'app' } }, replies: { wakeSleeping: 0 } });
        assert.equal(await count('.launcher'), 1);
        assert.deepEqual(await text('.title-screen .world, .title-screen .stage'), ['WORLD 1-1', 'Personal']);
        assert.equal(await ev(() => T.rtActive()), 'launcher');
        assert.ok(await count('.launcher .tile') > 0);
        assert.ok(await count('.launcher .archive-row') > 0);
        assert.equal((await layout())!.left, 286, 'beside the sidebar, which stays');
        await ev(() => T.rtSetUi({ settingsOpen: true }));
        assert.ok(await count('.settings-form .setting') > 5);
        const options = await ev(() => [...__rt.target.querySelectorAll('.settings-form select option')].map((o) => o.textContent));
        assert.deepEqual(options.slice(0, 3), ['Arcadia', 'Liquid Glass', 'Material'], 'the theme choice');
        assert.equal(await ev(() => T.rtComputed('.settings-form select', 'background-color')), 'rgb(255, 255, 255)');
        assert.equal(await ev(() => T.rtComputed('.settings-form input.toggle', 'appearance')), 'none', 'toggles drawn as pixel boxes');
        assert.ok(await count('.setting-group') > 0);
      });

      await t.test('the window\'s buttons: three square controls that run its actions, in a window and over the display; none over a browser\'s', async () => {
        await mount({ mode: 'windowed' });
        assert.equal(await count('.window-controls'), 0, 'a browser\'s window has its own');
        for (const mode of ['fullscreen', 'windowed']) {
          await mount({ mode, appWindow: true, platform: { browser: 'safari', os: 'mac', features: { windowLook: true } } });
          assert.equal(await count('.window-controls .wc'), 3, mode);
          for (const [button, label] of [['close', 'Close Window'], ['min', 'Minimize'], ['full', mode === 'windowed' ? 'Enter Full Screen' : 'Exit Full Screen']]) {
            assert.equal(await ev((s) => T.rtAttr(s, 'aria-label'), `.wc.${button}`), label);
            const at = (await ev((s) => T.rtBox(s), `.wc.${button}`))!;
            await page.mouse.click(at.x, at.y);
          }
          assert.deepEqual(await ev(() => T.rtPerformed()), ['window.close', 'window.minimize', 'window.fullscreen'], mode);
        }
        await mount({ mode: 'inpage' });
        assert.equal(await ev(() => T.rtVisible('.toolbar')), false, 'in a page, the browser\'s toolbar stays');
      });

      await t.test('the cursors stand still: the address\'s block, the active row\'s ▶, a notice\'s ▼ (no blink, no setting for one)', async () => {
        await mount();
        assert.equal((await ev(() => T.rtClasses('.my-theme')))!.includes('blink'), false);
        assert.equal(await ev(() => T.rtShown('.address .caret')), true, 'the address\'s block, shown');
        assert.equal(await ev(() => T.rtComputed('.address .caret', 'animation-name')), 'none');
        assert.equal(await ev(() => T.rtComputed('.tab.on .cursor .now', 'animation-name')), 'none');
        assert.deepEqual(await ev(() => T.rtAnimations().filter((a) => a.name === 'px-blink')), [], 'nothing blinks');
      });

      await t.test('two looks, the system\'s mode choosing: Paper arcade (light) and Quiet night (dark)', async () => {
        const look = async (scheme: 'light' | 'dark') => {
          await page.emulateMedia({ colorScheme: scheme });
          await mount({ inNewTab: true });
          return ev(() => ['.sidebar', '.tab.on', '.launcher', '.address'].map((s) => [T.rtComputed(s, 'background-color'), T.rtComputed(s, 'color')]));
        };
        assert.deepEqual(await look('light'), [['rgba(0, 0, 0, 0)', 'rgb(43, 35, 64)'], ['rgb(255, 255, 255)', 'rgb(43, 35, 64)'], ['rgb(243, 238, 226)', 'rgb(43, 35, 64)'], ['rgb(255, 255, 255)', 'rgb(43, 35, 64)']], 'cream ground, ink, white panels');
        assert.deepEqual(await look('dark'), [['rgba(0, 0, 0, 0)', 'rgb(236, 234, 247)'], ['rgb(45, 42, 82)', 'rgb(236, 234, 247)'], ['rgb(29, 27, 54)', 'rgb(236, 234, 247)'], ['rgb(18, 16, 41)', 'rgb(236, 234, 247)']], 'night ground, light text, darker wells');
        assert.equal(await ev(() => T.rtComputed('.tab.on', 'box-shadow')), 'none', 'the night\'s row shown: a fill alone');
        assert.equal(await ev(() => T.rtComputed('.my-theme', 'color-scheme')), 'light dark');
        await page.emulateMedia({ colorScheme: null });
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

      // Pixel's own page loader (Margin.app, while an item opens): the night ground, a meter of eight cells that
      // fills in steps in the space's color, over it an hourglass (an icon: the words there are Margin's, guarded),
      // Margin's words in the pixel type and a block cursor, still.
      await pageLoaderChecks(t, browser, {
        id: 'my-theme', dir: EXAMPLE, script,
        label: '.opening-label', mark: '.opening-frame',
        animations: ['px-fill', 'px-glass'],
        icon: { size: 32, rendering: 'pixelated' },
        skeleton: [['.space-name', ''], ['.today', '::before']],
        starting: ['px-fill', 'px-wait'],
        look: async (page, ev) => {
          const read = () => ev(() => ({ card: T.rtLoader()!.background, fill: T.rtRect('.opening-fill')!, frame: T.rtRect('.opening-frame')!, head: T.rtRect('.opening-head')!, slot: T.rtRect('m-page-loader')!,
            color: T.rtComputed('.opening-fill', 'background-color'), timing: T.rtComputed('.opening-fill', 'animation-timing-function'), border: T.rtComputed('.opening-frame', 'box-shadow'), radius: T.rtComputed('.opening-frame', 'border-top-left-radius'),
            font: T.rtComputed('.opening-label', 'font-family'), upper: T.rtComputed('.opening-label', 'text-transform'), caret: T.rtComputed('.opening-caret', 'animation-name'), glass: T.rtCount('m-page-loader svg.opening-glass path') }));
          const a = await read();
          assert.deepEqual(rgba(a.card), [243, 238, 226, 1], 'the cream ground (light)');
          assert.match(a.font ?? '', /Press Start 2P/, 'Margin\'s words in the pixel type');
          assert.equal(a.upper, 'uppercase');
          assert.equal(await ev(() => document.fonts.check('12px "Press Start 2P"')), true, 'its bundled font');
          assert.equal(a.glass, 2, 'an hourglass, drawn (an svg: no words of the theme\'s in a guarded part)');
          assert.equal(a.caret, 'none', 'a block cursor, still');
          assert.match(a.timing ?? '', /^steps\(/, 'the meter fills in steps');
          assert.deepEqual([a.frame.width, a.frame.height, a.radius], [246, 28, '0px'], 'the meter\'s frame: eight cells, square');
          assert.equal((a.border ?? '').split('rgb').length - 1, 4, 'a notched pixel border (four hard shadows)');
          assert.doesNotMatch((a.border ?? '').replace(/rgba?\([^)]*\)/g, ''), /[1-9]\d*px \d+px [1-9]/, 'none blurred');
          assert.ok(Math.abs(a.frame.x - a.slot.x) <= 1 && Math.abs(a.frame.y - a.slot.y) <= 1, 'in the card\'s middle');
          assert.ok(a.head.bottom <= a.frame.top - 8 && Math.abs(a.head.x - a.frame.x) <= 1, 'the hourglass, the words and the cursor over it');
          assert.deepEqual(rgba(a.color), [255, 210, 63, 1], 'filled in the space\'s color');
          // Cell by cell: the fill's width is always a whole number of cells (30 px each), from its left end.
          const widths = new Set<number>();
          for (let i = 0; i < 12; i++) {
            const b = await read();
            assert.ok(Math.abs(b.fill.left - b.frame.left) <= 0.5, 'the fill starts at the frame\'s left end');
            widths.add(Math.round(b.fill.width));
            await page.waitForTimeout(110);
          }
          assert.deepEqual([...widths].filter((w) => w % 30 !== 0 || w > 240), [], `whole cells only (${[...widths]})`);
          assert.ok(widths.size >= 4, `… and filling (${[...widths]})`);
        },
        looks: [
          ['a dark system mode: the night ground', { colorScheme: 'dark' }, async (_page, ev) => {
            assert.deepEqual(rgba((await ev(() => T.rtLoader()))!.background), [29, 27, 54, 1]);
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
