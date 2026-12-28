// node tests/theme/bench-motion.ts [--spaces | --slides]. Run alone for timings. The runtime and layout
// are real. The host supplies prepared state, so these are renderer costs only.
// `--spaces`: only the switch between two themes (Margin's real page, a crowded library).
// `--slides`: only what a frame of a slide costs the page, with 1 and with 200 tabs in each space: two fingers going slowly
// back and forth between two spaces of one theme and one color, of two colors, of two themes, and between the first space and
// the Library. JavaScript's compiler off, as Margin.app's pages run. `--themes arcadia,gray` and `--tabs 200`: these alone.
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser } from 'playwright';
import { enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { drawnIn, made, mountSpaces, type Space } from './spaces-fixture.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

async function measure() {
  const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
  const settle = async () => { for (let i = 0; i < 4; i++) await frame(); };
  const out: Record<string, { samples: number, p95: number, max: number, over50: number, widths: number }> = {};
  async function sample(name: string, change: (i: number) => void, check: (i: number) => boolean, n = 32) {
    const work: number[] = [];
    const widths = new Set<number>();
    let over50 = 0;
    await settle();
    for (let i = 0; i < n; i++) {
      const start = performance.now();
      change(i);
      const r = document.querySelector('m-page')?.getBoundingClientRect();
      work.push(performance.now() - start);
      if (!r || r.width < 50 || r.height < 50 || !check(i)) throw Error(name + ' failed at step ' + i);
      widths.add(Math.round(r.width));
      await frame();
      if (performance.now() - start > 50) over50++;
    }
    work.sort((a, b) => a - b);
    out[name] = { samples: n, p95: work[Math.ceil(n * .95) - 1], max: work[n - 1], over50, widths: widths.size };
  }

  const mount = () => T.mountRuntime({ container: 'document', width: 1440, height: 900, hosted: true, appWindow: true,
    closed: false, mode: 'fullscreen', platform: { os: 'mac', browser: 'safari', marginFullscreen: true } });
  mount();
  const { mock, host } = __rt;
  const states = (op: (i: number) => void) => Array.from({ length: 32 }, (_, i) => { op(i); return mock.state; });
  const ids = T.rtTodayIds(4).map(Number);
  const tabs = states(i => mock.activate(ids[i % 2]));
  await sample('switch', i => host.setState(tabs[i]), i => T.rtMedia().front === ids[i % 2]);
  const open = states(() => { mock.addTabs(1); mock.activate(Number(mock.space.today[0].id)); });
  await sample('open', i => host.setState(open[i]), () => T.rtMedia().front === T.rtTodayIds(1)[0]);
  const space = (i: number) => i % 2 ? 'personal' : 'work';
  const spaces = states(i => mock.switchSpace(space(i)));
  await sample('space', i => host.setState(spaces[i]), i => T.rtVm().space === space(i));
  await sample('split', i => i % 2 ? T.rtNoSplit() : T.rtSplit(ids),
    i => document.querySelectorAll('m-page m-pane').length === (i % 2 ? 0 : 4));
  await sample('mode', i => {
    host.mode = i % 2 ? 'fullscreen' : 'windowed';
    T.rtSetUi({ mode: host.mode });
  }, () => __rt.runtime.vm.window.mode === host.mode);
  Object.assign(host, { sidebarDocked: false });
  const side = (i: number) => i % 2 ? 'open' : 'hidden';
  await sample('visibility', i => T.rtSetUi({ sidebar: side(i) }), i => T.rtVm().sidebar === side(i));
  if (out.visibility.widths < 2) throw Error('The sidebar never changed the page width');

  function send(el: Element, type: string, x: number, y: number) {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, button: 0,
      buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, pointerId: 9, isPrimary: true }));
  }
  mount();
  await settle();
  const handle = document.querySelector('[m-resize]')!;
  const r = handle.getBoundingClientRect(), x = r.left + r.width / 2;
  send(handle, 'pointerdown', x, r.top + 40);
  await sample('sidebar', i => send(handle, 'pointermove', x + i * 2, r.top + 40), () => true);
  send(handle, 'pointerup', x + 62, r.top + 40);
  if (out.sidebar.widths < 2) throw Error('The sidebar did not resize');

  mount();
  await settle();
  const [one, ...others] = ids.map(String);
  T.rtSplit(ids, { axis: 'vertical', tree: { axis: 'vertical', kids: [one,
    { axis: 'horizontal', kids: others, ratios: others.map(() => 1 / 3) }], ratios: [.5, .5] } });
  await settle();
  T.rtGroundHoles(T.rtSplitTree().panes.map(({ left, top, width, height }) => ({ left, top, width, height, radii: [0, 0, 0, 0] })));
  const divider = document.querySelector('m-page > m-divider')!;
  const box = divider.getBoundingClientRect(), y = box.top + box.height / 2;
  send(divider, 'pointerdown', 700, y);
  let last = y;
  await sample('divider', i => {
    // Verify the previous frame, including the existing 14 pt centre snap.
    if (i) {
      const at = divider.getBoundingClientRect(), target = Math.abs(last - y) <= 14 ? y : last;
      if (Math.abs(at.top + at.height / 2 - target) > 2) throw Error('The divider left the pointer at ' + i);
    }
    last = y + Math.round(Math.sin(i / 13) * 90) + 20;
    send(divider, 'pointermove', 700, last);
  }, () => true, 100);
  if (T.rtSent().some(([k]) => k === 'resizeSplit')) throw Error('Saved while dragging');
  send(divider, 'pointerup', 700, last);
  await settle();
  if (T.rtSent().filter(([k]) => k === 'resizeSplit').length !== 1) throw Error('Release did not settle once');
  T.unmountRuntime();
  return out;
}

// A switch from one theme to another, by a flick and by a click, there and back: every frame from the lift (the press)
// until the page draws the new theme itself. The frames of its motion are apart from those after it, where nothing moves;
// of those, the frames of the new theme coming in (`blend`: not the one after them, where the theme is drawn under it). Within one theme first,
// to compare. `--pairs a-b,c-d`: these alone.
const PAIRS = [['arcadia', 'arcadia'], ['arcadia', 'luna'], ['arcadia', 'material'], ['metro', 'arcadia']];
const asked = process.argv.indexOf('--pairs');
const pairs = asked < 0 ? PAIRS : process.argv[asked + 1].split(',').map((p) => p.split('-'));
async function switches(browser: Browser, engine: string) {
  for (const [from, to] of pairs) {
    const spaces: Space[] = [{ id: 'home', theme: from, color: '#6c5ce7' }, { id: 'work', theme: to, color: '#0984e3' }];
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const errors = await mountSpaces(page, { spaces, crowded: true });
    const by: Record<string, { gaps: number[], moving: number[], blend: number[], ms: number[], work: number[] }> = {};
    for (let i = 0; i < 12; i++) {
      const there = i % 2 === 0, way = i % 4 < 2 ? 'swipe' : 'click', id = there ? 'work' : 'home';
      if (from === to) await page.waitForFunction(() => !document.querySelector('.m-swiping')); else await made(page, id);
      await page.evaluate(async () => { for (let i = 0; i < 20; i++) await (window as any).frame(); });
      const run = page.evaluate(async ({ way, dir, theme, id }) => {
        const w = window as any, own = w.requestAnimationFrame.bind(w);
        const at: number[] = [], still: boolean[] = [], blend: boolean[] = [];
        let from = 0, on = true;
        const each = (t: number) => {
          if (!on) return;
          at.push(t);
          // (Read off the elements' own style: a computed one would be a style change's work of its own.)
          const over = [...document.querySelectorAll<HTMLElement>('margin-next-space')].some((el) => el.style.visibility === 'visible' && el.style.animation !== '');
          still.push(!over && !document.querySelector('.m-swiping'));
          blend.push(over);
          own(each);
        };
        if (way === 'swipe') { await w.swipe(dir, 10); own(each); from = performance.now(); w.lift(); }
        else { await new Promise<void>((go) => { document.addEventListener('click', () => go(), { capture: true, once: true }); w.pressable = true; }); from = performance.now(); own(each); }
        for (;;) {
          await new Promise((r) => own(r));
          const s = w.marginApp.stats();
          if (s.themeDrawn === theme && !s.swapsPending && w.marginApp.shownSpace() === id && !document.querySelector('.m-swiping')) break;
          if (performance.now() - from > 6000) throw Error(`${theme} never drawn`);
        }
        on = false;
        w.pressable = false;
        return { at, still, blend, ms: performance.now() - from, work: w.marginApp.stats().themeSwaps.at(-1)?.ms ?? 0 };
      }, { way, id, dir: there ? 1 : -1, theme: there ? to : from });
      if (way === 'click') { await page.waitForFunction(() => (window as any).pressable); await page.locator(`.chip[data-space-id="${id}"]`).click(); }
      const one = await run;
      await drawnIn(page, there ? to : from);
      if (i < 4) continue; // (each way once, unmeasured)
      const mine = by[way] ??= { gaps: [], moving: [], blend: [], ms: [], work: [] };
      one.at.slice(1).forEach((t, k) => { const gap = t - one.at[k]; mine.gaps.push(gap); if (!one.still[k] && !one.still[k + 1]) mine.moving.push(gap); if (one.blend[k] && one.blend[k + 1]) mine.blend.push(gap); });
      mine.ms.push(one.ms);
      mine.work.push(one.work);
    }
    assert.deepEqual(errors, []);
    const of = (list: number[]) => { const s = [...list].sort((a, b) => a - b), at = (p: number) => +(s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)] ?? 0).toFixed(1); return { p50: at(0.5), p95: at(0.95), worst: at(1), frames: s.length }; };
    for (const [way, r] of Object.entries(by)) console.log(JSON.stringify({ engine, from, to, way, moving: of(r.moving), blend: of(r.blend), all: of(r.gaps), ms: of(r.ms).p50, drawn: of(r.work).p50 }));
    await page.close();
  }
}

// ---- one frame of a slide ----
const listed = (name: string, all: string) => { const i = process.argv.indexOf(name); return (i < 0 ? all : process.argv[i + 1]).split(','); };
const spread = (list: number[]) => { const s = [...list].sort((a, b) => a - b), at = (p: number) => +(s[Math.max(0, Math.ceil(s.length * p) - 1)] ?? 0).toFixed(1); return { mean: +(s.reduce((a, b) => a + b, 0) / (s.length || 1)).toFixed(1), p50: at(0.5), p95: at(0.95), worst: at(1) }; };
async function slides(browser: Browser, engine: string) {
  for (const theme of listed('--themes', 'arcadia,gray,luna')) for (const tabs of listed('--tabs', '1,200').map(Number)) {
    const other = theme === 'arcadia' ? 'luna' : 'arcadia', out: Record<string, object> = {};
    for (const [what, spaces] of [
      ['one color', [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme, color: '#6c5ce7' }]],
      ['two colors', [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme, color: '#0a9d6c' }]],
      ['two themes', [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme: other, color: '#0a9d6c' }]],
      ['the Library', [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme, color: '#6c5ce7' }]],
    ] as [string, Space[]][]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
      const errors = await mountSpaces(page, { spaces, crowded: true, tabs });
      if (what === 'two themes') await made(page);
      const r = await page.evaluate(async (dir) => {
        const w = window as any, own = w.requestAnimationFrame.bind(w), done = new MessageChannel();
        for (let i = 0; i < 20; i++) await w.frame();
        // The page's own work in a frame: from its first callback to the first task after the frame is handed over (its script, style,
        // layout and what's painted; not the painting itself, another process's, which `gap` has too).
        const work: number[] = [], gap: number[] = [];
        let began = 0, over: (() => void) | null = null;
        done.port1.onmessage = () => over?.();
        const frame = () => new Promise<void>((next) => {
          own(() => { const now = performance.now(); if (began) gap.push(now - began); began = now; done.port2.postMessage(0); over = () => { work.push(performance.now() - began); next(); }; });
        });
        w.phase('mayBegin'); w.phase('began');
        w.requestAnimationFrame = (fn: any) => own(fn);
        const STEPS = 60;
        // (Half the fingers' way is the sidebar's: to nine tenths of the way and back.)
        const far = document.querySelector('.margin-sidebar')!.getBoundingClientRect().width * 1.8;
        let at = 0;
        for (let i = 1; i <= STEPS; i++) {
          const to = far * Math.sin((i / STEPS) * Math.PI * 0.94);
          const next = frame();
          w.wheel(dir * (to - at));
          at = to;
          await next;
        }
        w.phase('ended');
        // (The first frame makes the copy beside it, or draws the Library's rows.)
        return { first: work[0], work: work.slice(1), gap: gap.slice(1) };
      }, what === 'the Library' ? -1 : 1);
      assert.deepEqual(errors, []);
      out[what] = { work: spread(r.work), gap: spread(r.gap), first: r.first };
      await page.close();
    }
    for (const [what, v] of Object.entries(out)) console.log(JSON.stringify({ engine, theme, tabs, what, ...v }));
  }
}

const themes = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const only = process.argv.includes('--spaces'), sliding = process.argv.includes('--slides');
const script = harnessScript();
for (const [engine, browserType] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  const browser = await browserType.launch({ headless: true, ...(sliding ? { env: { ...process.env, __XPC_JSC_useJIT: '0' } as Record<string, string> } : {}) });
  try {
    if (sliding) { await slides(browser, engine); continue; }
    await switches(browser, engine);
    for (const [name, dir] of only ? [] : themesInScope(themes)) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      assert.ok(await page.evaluate(async ({ p, name }) => (await T.loadBuiltin(p, name)).ok, { p: themeForPage(dir), name }));
      const result = await page.evaluate(measure);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ engine, name, result }));
      await page.close();
    }
  } finally { await browser.close(); }
}
