// What each theme costs, side by side: `node tests/theme/bench-themes.ts [--themes a,b] [--tabs 15,200] [--out file.json]`.
// Margin's real page with the app's part played (spaces-fixture.ts), WebKit with JavaScript's compiler off, as Margin.app's
// pages run. In milliseconds of the page's own work (script, style, layout, what's to paint): a theme drawn in place of
// another, one title changed, a tab opened and closed, a step of the pointer over ten rows, a step of a slide between two
// spaces, a letter typed in the command bar, the Library and Settings opened and closed. `gap`: the longest frame, the painting in it.
// Arcadia is measured first and last: how far apart those are is how far a number can be trusted (a busy Mac).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { webkit, type Browser } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { library, mountSpaces, type Space } from './spaces-fixture.ts';

const arg = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
type Row = Record<string, { work: number, gap: number }>;

async function measure(browser: Browser, theme: string, tabs: number): Promise<Row> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const other = theme === 'arcadia' ? 'gray' : 'arcadia';
  const spaces: Space[] = [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme, color: '#0a9d6c' }, { id: 'side', theme: other, color: '#0984e3' }];
  const errors = await mountSpaces(page, { spaces, crowded: true, tabs });
  const state = library(spaces, 'home', { crowded: true, tabs });
  await page.evaluate(() => {
    const w = window as any, own = w.requestAnimationFrame.bind(w), done = new MessageChannel();
    let over: (() => void) | null = null, began = 0;
    done.port1.onmessage = () => over?.();
    /** A frame with `act` in it: the page's work, from its first callback to the first task after it, and how long since the last. */
    const frame = (act?: () => void) => new Promise<[number, number]>((next) => own(() => {
      const now = performance.now(), gap = began ? now - began : 0;
      began = now;
      act?.();
      own(() => {}); // (one more is asked for, or nothing is drawn)
      done.port2.postMessage(0);
      over = () => next([performance.now() - now, gap]);
    }));
    w.idle = async (n = 20) => { for (let i = 0; i < n; i++) await w.frame(); };
    // (WebKit's clock goes by the millisecond: an average, without its highest and lowest eighth.)
    const middle = (list: number[]) => { const s = [...list].sort((a, b) => a - b), cut = s.length >> 3, kept = s.slice(cut, s.length - cut); return kept.reduce((a, b) => a + b, 0) / kept.length; };
    /** Each of `acts` in a frame of its own with `after` more frames: the work of them all, what each came to on average. */
    w.cost = async (acts: (() => void)[], after = 2) => {
      const work: number[] = [], gaps: number[] = [];
      for (const act of acts) {
        await w.idle(3);
        began = 0;
        let sum = 0, gap = 0;
        for (let i = 0; i <= after; i++) { const [ms, g] = await frame(i ? undefined : act); sum += ms; gap = Math.max(gap, g); }
        work.push(sum); gaps.push(gap);
      }
      return { work: middle(work), gap: middle(gaps) };
    };
  });
  await page.waitForFunction(() => { const s = (window as any).marginApp.stats(); return !s.swapsPending; });
  await page.evaluate(() => (window as any).idle(30));
  const out: Row = {};
  out.title = await page.evaluate(async (state) => {
    const w = window as any, id = Object.keys(state.openTabs.tabs)[4];
    return w.cost(Array.from({ length: 15 }, (_, i) => () => { state.openTabs.tabs[id].title = `(${i}) Messages`; w.send('state', { state }); }));
  }, state);
  out.open = await page.evaluate(async (state) => {
    const w = window as any, tabs = state.openTabs.tabs, first = Object.keys(tabs)[0];
    const more = Array.from({ length: 12 }, (_, i) => () => {
      const id = 90000 + (i >> 1);
      if (i % 2) { delete tabs[id]; delete state.openTabs.tabSpace[id]; } else { tabs[id] = { ...tabs[first], id, mid: `t-${id}`, active: false, title: `New ${i}`, url: `https://new${i}.example/`, index: -1 }; state.openTabs.tabSpace[id] = 'home'; }
      w.send('state', { state });
    });
    return w.cost(more, 24); // (its row's motion with it)
  }, state);
  // The pointer over ten rows, there and back: as the app says where it is.
  out.hover = await page.evaluate(async () => {
    const w = window as any, rows = [...document.querySelectorAll('.margin-sidebar .tabs-section .tab')].map((r) => r.getBoundingClientRect()).filter((r) => r.top > 100 && r.bottom < innerHeight - 80).slice(0, 10);
    const at = [...rows, ...rows.toReversed()].map((r) => [r.left + r.width / 2, r.top + r.height / 2]);
    return w.cost(at.map(([x, y]) => () => { w.send('pointer', { x, y }); }), 4);
  });
  await page.evaluate(() => { (window as any).send('pointer', { x: 800, y: 400 }); });
  out.slide = await page.evaluate(async () => {
    const w = window as any;
    w.phase('mayBegin'); w.phase('began');
    const r = await w.cost([() => w.wheel(20)], 3);
    const steps = await w.cost(Array.from({ length: 40 }, (_, i) => () => w.wheel(i % 20 < 10 ? 12 : -12)), 1);
    w.phase('cancelled');
    return { ...steps, first: r.work };
  });
  await page.waitForFunction(() => !document.querySelector('.m-swiping'));
  out.type = await page.evaluate(async () => {
    const w = window as any;
    w.marginApp.devDispatch('tab.new');
    await w.idle(30);
    const input = document.querySelector<HTMLInputElement>('[m-input="palette"], input')!;
    if (!input) throw Error('no command bar');
    const word = 'page 1 film';
    const r = await w.cost([...word].map((_, i) => () => { input.value = word.slice(0, i + 1); input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: word[i], inputType: 'insertText' })); }));
    w.marginApp.devDispatch('palette.close');
    await w.idle(30);
    return r;
  });
  // (Opened and closed four times, both together.)
  out.library = await page.evaluate(async () => {
    const w = window as any;
    return w.cost(Array.from({ length: 8 }, (_, i) => () => w.marginApp.devDispatch(i % 2 ? 'library.close' : 'library.open')), 36);
  });
  out.settings = await page.evaluate(async () => {
    const w = window as any;
    return w.cost(Array.from({ length: 8 }, (_, i) => () => { w.send('marginPage', { page: i % 2 ? null : 'settings' }); w.send('pageHosted', { on: !!(i % 2) }); }), 12);
  });
  // The theme drawn in place of the other one, and back.
  out.draw = await page.evaluate(async ([theme, other]) => {
    const w = window as any, ms: number[] = [];
    for (let i = 0; i < 6; i++) {
      const id = i % 2 ? theme : other, n = w.marginApp.stats().themeSwaps.length;
      w.app.show(i % 2 ? 'home' : 'side');
      for (;;) { await w.frame(); const s = w.marginApp.stats(); if (s.themeDrawn === id && !s.swapsPending) break; }
      if (i % 2) ms.push(w.marginApp.stats().themeSwaps.slice(n).at(-1)?.ms ?? NaN);
      await w.idle(20);
    }
    return { work: ms.reduce((a, b) => a + b, 0) / ms.length, gap: 0 };
  }, [theme, other]);
  assert.deepEqual(errors, []);
  await page.close();
  return out;
}

const themes = arg('themes', PACKAGE_THEMES.join(',')).split(',');
const all: { theme: string, tabs: number, row: Row }[] = [];
const browser = await webkit.launch({ headless: true, env: { ...process.env, __XPC_JSC_useJIT: '0' } as Record<string, string> });
try {
  for (const tabs of arg('tabs', '15,200').split(',').map(Number)) {
    const refs: Row[] = [];
    for (const theme of ['arcadia', ...themes.filter((t) => t !== 'arcadia'), 'arcadia']) {
      let row: Row;
      try { row = await measure(browser, theme, tabs); } catch (e) { console.log(`${theme}, ${tabs} tabs: ${(e as Error).message.split('\n')[0]}`); continue; }
      if (theme === 'arcadia') refs.push(row);
      all.push({ theme, tabs, row });
      if (all.length === 1) console.log(`| theme | tabs | ${Object.keys(row).join(' | ')} |\n|---|---|${Object.keys(row).map(() => '---|').join('')}`);
      console.log(`| ${theme} | ${tabs} | ${Object.entries(row).map(([k, v]) => `${v.work.toFixed(1)}${k === 'draw' ? '' : ` / ${v.gap.toFixed(0)}`}${theme !== 'arcadia' && refs[0] && v.work > refs[0][k].work * 1.3 && v.work - refs[0][k].work > 1.5 ? ' **' : ''}`).join(' | ')} |`);
    }
  }
} finally { await browser.close(); }
if (process.argv.includes('--out')) writeFileSync(arg('out', ''), JSON.stringify(all, null, 1));
