// node tests/theme/bench-motion.ts. Run alone for timings. The runtime and layout
// are real. The host supplies prepared state, so these are renderer costs only.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, GLASS, MATERIAL, NEO, PIXEL } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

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
  await sample('preview', i => {
    // Verify the previous frame, including the existing 14 pt centre snap.
    if (i) {
      const p = T.rtPanePaint();
      const target = Math.abs(last - y) <= 14 ? y : last;
      if (!p.guide || !p.tip || p.outlines.length !== 4 || Math.abs(p.guide.y - target) > 2) throw Error('Preview diverged at ' + i);
    }
    last = y + Math.round(Math.sin(i / 13) * 90) + 20;
    send(divider, 'pointermove', 700, last);
  }, () => true, 100);
  if (T.rtSent().some(([k]) => k === 'resizeSplit')) throw Error('Saved while dragging');
  send(divider, 'pointerup', 700, last);
  await settle();
  if (T.rtPanePaint().tip || T.rtSent().filter(([k]) => k === 'resizeSplit').length !== 1) throw Error('Release did not settle once');
  T.unmountRuntime();
  return out;
}

const themes = [['arcadia', ARCADIA], ['liquid-glass', GLASS], ['material', MATERIAL], ['neubrutalism', NEO], ['pixel', PIXEL]] as const;
const script = harnessScript();
for (const [engine, browserType] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  const browser = await browserType.launch({ headless: true });
  try {
    for (const [name, dir] of themesInScope(themes)) {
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
