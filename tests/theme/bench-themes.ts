// What each theme costs beside Arcadia: `node tests/theme/bench-themes.ts [--themes a,b] [--tabs 15,200] [--rounds 8] [--out file.json]`.
// Margin's real page with the app's part played (spaces-fixture.ts), WebKit with JavaScript's compiler off, as Margin.app's
// pages run. In milliseconds of the page's own work (script, style, layout, what's to paint): one title changed, a tab opened
// and closed, a step of the pointer over ten rows, a step of a slide between two spaces, a letter typed in the command bar,
// the Library and Settings opened and closed, the theme drawn in place of another. Four themes and Arcadia are open at a time
// and take turns, and of each number the quicker half of its rounds counts: what else the Mac does then hits all of them alike.
// The times of two groups can't be compared, what they are to Arcadia's can. Not part of the tests.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { webkit, type Browser } from 'playwright';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { library, mountSpaces, type Space } from './spaces-fixture.ts';

const arg = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
type Row = Record<string, number>;

/** The theme's page, and what gives one round of it. */
async function open(browser: Browser, theme: string, tabs: number): Promise<{ round(): Promise<Row>, close(): Promise<void> }> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const other = theme === 'arcadia' ? 'gray' : 'arcadia';
  const spaces: Space[] = [{ id: 'home', theme, color: '#6c5ce7' }, { id: 'work', theme, color: '#0a9d6c' }, { id: 'side', theme: other, color: '#0984e3' }];
  const errors = await mountSpaces(page, { spaces, crowded: true, tabs });
  await page.waitForFunction(() => !(window as any).marginApp.stats().swapsPending);
  await page.evaluate(([state, theme, other]: any) => {
    const w = window as any, own = w.requestAnimationFrame.bind(w), done = new MessageChannel(), all = state.openTabs.tabs;
    let over: (() => void) | null = null, n = 0;
    done.port1.onmessage = () => over?.();
    /** A frame with `act` in it: the page's work, from its first callback to the first task after it. */
    const frame = (act?: () => void) => new Promise<number>((next) => own(() => {
      const now = performance.now();
      act?.();
      own(() => {}); // (one more is asked for, or nothing is drawn)
      done.port2.postMessage(0);
      over = () => next(performance.now() - now);
    }));
    const idle = async (n: number) => { for (let i = 0; i < n; i++) await frame(); };
    /** Each of `acts` in a frame of its own with `after` more: the work of them all, for one act. */
    const cost = async (acts: (() => void)[], after = 2) => {
      let sum = 0;
      for (const act of acts) { await idle(2); for (let i = 0; i <= after; i++) sum += await frame(i ? undefined : act); }
      return sum / acts.length;
    };
    const say = () => w.send('state', { state }), go = (action: string) => () => w.marginApp.devDispatch(action);
    const drawn = async (id: string) => { for (;;) { await frame(); const s = w.marginApp.stats(); if (s.themeDrawn === id && !s.swapsPending) return; } };
    w.round = async () => {
      const row: any = {}, [first, , , , fifth] = Object.keys(all);
      n++;
      row.title = await cost([1, 2, 3].map((i) => () => { all[fifth].title = `(${n * 3 + i}) Messages`; say(); }));
      // (With its row's motion, both ways.)
      row.tab = await cost([() => { all[90000] = { ...all[first], id: 90000, mid: 't-90000', active: false, title: 'New', url: 'https://new.example/', index: -1 }; state.openTabs.tabSpace[90000] = 'home'; say(); },
        () => { delete all[90000]; delete state.openTabs.tabSpace[90000]; say(); }], 24);
      // The pointer over ten rows, as the app says where it is.
      const moves: (() => void)[] = [];
      for (const el of document.querySelectorAll('.margin-sidebar .tabs-section .tab')) {
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        // A row in the viewport may still be clipped by the list or under a sticky header.
        if (r.top < 0 || r.bottom > innerHeight || !el.contains(document.elementFromPoint(x, y))) continue;
        moves.push(() => {
          w.send('hoverAt', { x, y });
          if (!el.hasAttribute('m-hover')) throw Error(`${theme}: missed a row under the pointer`);
        });
        if (moves.length === 10) break;
      }
      if (moves.length < 10) throw Error(`${theme}: only ${moves.length} rows for the pointer`);
      row.hover = await cost(moves, 3);
      w.send('hoverAt', { x: 800, y: 400 });
      w.phase('mayBegin'); w.phase('began');
      await cost([() => w.wheel(20)], 3);
      row.slide = await cost(Array.from({ length: 12 }, (_, i) => () => w.wheel(i % 12 < 6 ? 12 : -12)), 1);
      w.phase('cancelled');
      while (document.querySelector('.m-swiping')) await frame();
      go('tab.new')();
      await idle(20);
      const input = document.querySelector<HTMLInputElement>('input[m-input="palette"]')!, word = 'page 1';
      row.type = await cost([...word].map((_, i) => () => { input.value = word.slice(0, i + 1); input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: word[i], inputType: 'insertText' })); }));
      go('palette.close')();
      await idle(20);
      row.library = await cost([go('library.open'), go('library.close')], 30);
      row.settings = await cost([0, 1].map((shut) => () => { w.send('marginPage', { page: shut ? null : 'settings' }); w.send('pageHosted', { on: !!shut }); }), 12);
      w.app.show('side');
      await drawn(other);
      await idle(10);
      w.app.show('home');
      await drawn(theme);
      const swap = w.marginApp.stats().themeSwaps.at(-1);
      if (swap?.id !== theme) throw Error(`${theme}: the last drawing was ${swap?.id}`);
      row.draw = swap.ms;
      await idle(10);
      return row;
    };
  }, [library(spaces, 'home', { crowded: true, tabs }), theme, other]);
  return { round: () => page.evaluate(() => (window as any).round()), async close() { assert.deepEqual(errors, [], theme); await page.close(); } };
}

const quicker = (list: number[]) => { const s = [...list].sort((a, b) => a - b).slice(0, Math.ceil(list.length / 2)); return s.reduce((a, b) => a + b, 0) / s.length; };
const themes = arg('themes', PACKAGE_THEMES.join(',')).split(',').filter((t) => t !== 'arcadia'), rounds = Number(arg('rounds', '8'));
const out: { theme: string, tabs: number, row: Row, times: Row }[] = [];
const browser = await webkit.launch({ headless: true, env: { ...process.env, __XPC_JSC_useJIT: '0' } as Record<string, string> });
try {
  for (const tabs of arg('tabs', '15,200').split(',').map(Number)) for (let at = 0; at < Math.max(1, themes.length); at += 4) {
    const group = ['arcadia', ...themes.slice(at, at + 4)], got: Row[][] = group.map(() => []), pages: Awaited<ReturnType<typeof open>>[] = [];
    for (const theme of group) pages.push(await open(browser, theme, tabs));
    for (let r = 0; r < rounds; r++) for (const i of r % 2 ? [...group.keys()].reverse() : group.keys()) got[i].push(await pages[i].round());
    for (const page of pages) await page.close();
    const rows = got.map((list) => Object.fromEntries(Object.keys(list[0]).map((k) => [k, quicker(list.map((row) => row[k]))])));
    group.forEach((theme, i) => {
      const times = Object.fromEntries(Object.entries(rows[i]).map(([k, v]) => [k, v / rows[0][k]]));
      if (!out.length) console.log(`| theme | tabs | ${Object.keys(rows[i]).join(' | ')} |\n|---|---|${Object.keys(rows[i]).map(() => '---|').join('')}`);
      console.log(`| ${theme} | ${tabs} | ${Object.entries(rows[i]).map(([k, v]) => v.toFixed(1) + (i ? ` ${times[k].toFixed(2)}x` : '')).join(' | ')} |`);
      out.push({ theme, tabs, row: rows[i], times });
    });
    if (process.argv.includes('--out')) writeFileSync(arg('out', ''), JSON.stringify(out, null, 1));
  }
} finally { await browser.close(); }
