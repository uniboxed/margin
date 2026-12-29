// The Library slides in and out as one motion in every theme, from a docked sidebar, a hidden one and one brought out: the
// page moves with it from its own place to its place beside it (by the Library's progress, frame by frame, the page's clock
// held here), as wide all the way, and stands there when the slide ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { mountSpaces } from './spaces-fixture.ts';
import { holdClock } from './film-spaces.ts';

type Frame = { p: number | null, near: number, width: number, out: number, over: string, head: number[] };
/** Every frame of `action`: the Library's progress (null: no slide), how far the page is from the sidebar's edge of the window, how
 *  wide it is, how much of the sidebar is seen, what of it is drawn on the page halfway down it, and where the header's buttons are. */
const slide = (page: import('playwright').Page, action: string, right: boolean) => page.evaluate(async ([action, right]) => {
  const w = window as any, all: any[] = [];
  const find = (sel: string, r: ParentNode = document): HTMLElement | null => r.querySelector<HTMLElement>(sel) ?? [...r.querySelectorAll('*')].map((e) => w.roots.get(e)).filter(Boolean).map((r) => find(sel, r)).find(Boolean) ?? null;
  const root = find('.arcadia')!, wide = innerWidth, own = root.getRootNode() as ShadowRoot, side = own.querySelector<HTMLElement>('.margin-sidebar')!;
  const at = () => {
    const p = root.hasAttribute('m-library-swipe') ? parseFloat(root.style.getPropertyValue('--m-library-progress')) : null;
    const r = own.querySelector('.page')!.getBoundingClientRect(), s = side.getBoundingClientRect();
    const out = getComputedStyle(side).visibility === 'hidden' ? 0 : right ? wide - Math.max(0, s.left) : Math.min(s.right, wide);
    // (Halfway down: a look's bars over the page's top and bottom belong there. The edge's handle draws nothing, and a dock that has
    // all but faded as the page comes to its place is gone.)
    const y = innerHeight * 0.55, seen = (e: Element): number => +getComputedStyle(e).opacity * (e.parentElement ? seen(e.parentElement) : 1);
    const over = root.hasAttribute('m-library-over') && p !== null ? [8, 40, 90, 140, 200].map((x) => own.elementFromPoint(right ? r.right - x : r.left + x, y))
      .find((e) => e && side.contains(e) && e !== side && !e.matches('.resizer') && seen(e) > 0.1) : null;
    const head = [...side.querySelectorAll('.top button')].map((e) => e.getBoundingClientRect()).map((b) => right ? wide - b.right : b.left);
    all.push({ p, near: right ? wide - r.right : r.left, width: r.width, out, over: over ? `${over.localName}.${over.classList}` : '', head });
  };
  at();
  w.marginApp.devDispatch(action);
  for (let i = 0; i < 34; i++) { await w.tick(16); at(); }
  return all;
}, [action, right] as const) as Promise<Frame[]>;

/** What's wrong with these frames, in words. */
function faults(what: string, frames: Frame[]): string[] {
  const off: string[] = [], moving = frames.filter((f) => f.p !== null), [from, to] = [frames[0], frames.at(-1)!];
  if (moving.length < 5) return [`${what}: ${moving.length} frames of a slide`];
  const [home, open] = what.startsWith('open') ? [from.near, to.near] : [to.near, from.near];
  const worst = moving.map((f) => ({ ...f, by: f.near - (home + (open - home) * f.p!) })).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))[0];
  if (Math.abs(worst.by) > 2) off.push(`${what}: at ${worst.p} the page is ${worst.by.toFixed(1)} px from its way (${home} to ${open})`);
  const widths = moving.map((f) => f.width), kept = what.startsWith('open') ? from.width : to.width;
  if (Math.max(...widths) - Math.min(...widths) > 1) off.push(`${what}: the page is ${Math.min(...widths)} to ${Math.max(...widths)} px wide as it moves`);
  if (!what.endsWith('docked') && Math.abs(widths[0] - kept) > 1) off.push(`${what}: the page is ${widths[0]} px wide as it moves, ${kept} without the sidebar`);
  // A header that's the page's (its buttons as far from the page's edge before as after) goes with it in between too.
  const kin = from.head.map((x, i) => [x - from.near, to.head[i] - to.near, i]).filter(([a, b]) => Math.abs(a - b) < 1 && Math.abs(from.near - to.near) > 20);
  const left = kin.flatMap(([a, , i]) => moving.map((f) => ({ p: f.p, i, by: f.head[i] - f.near - a }))).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))[0];
  if (left && Math.abs(left.by) > 2) off.push(`${what}: at ${left.p} the header's button ${left.i} is ${left.by.toFixed(1)} px from its place by the page`);
  // (One brought out stands over the page as the Library opens.)
  const on = what === 'open, brought out' ? null : moving.find((f) => f.over);
  if (on) off.push(`${what}: the sidebar's ${on.over} on the page at ${on.p}`);
  return off;
}

async function check(browser: Browser, theme: string) {
  const off: string[] = [];
  for (const [side, from] of [['left', 'docked'], ['left', 'brought out'], ['right', 'hidden']] as const) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } }), out = from === 'brought out';
    try {
      const errors = await mountSpaces(page, { spaces: [{ id: 'home', theme }, { id: 'work', theme }], settings: { sidebarPinnedOpen: from === 'docked', sidebarSide: side } });
      await holdClock(page);
      const still = (n: number) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await (window as any).tick(16); }, n);
      await still(20);
      if (out) { await page.mouse.move(550, 300); await page.mouse.move(1, 300, { steps: 3 }); await still(30); }
      const opened = await slide(page, 'library.open', side === 'right');
      off.push(...faults(`open, ${from}`, opened));
      const closed = await slide(page, 'library.close', side === 'right');
      off.push(...faults(`close, ${from}`, closed));
      if (Math.abs(closed.at(-1)!.near - opened[0].near) > 0.5) off.push(`${from}: the page was at ${opened[0].near}, now ${closed.at(-1)!.near}`);
      // (Brought out again by its own motion, never there from one frame to the next.)
      const after = closed.slice(closed.findLastIndex((f) => f.p !== null) + 1);
      const moves = out && await page.evaluate(() => { const w = window as any, find = (r: ParentNode): Element | null => r.querySelector('.margin-sidebar') ?? [...r.querySelectorAll('*')].map((e) => w.roots.get(e)).filter(Boolean).map(find).find(Boolean) ?? null; return parseFloat(getComputedStyle(find(document)!).transitionDuration) > 0; });
      if (moves && after[0].out > after.at(-1)!.out / 2) off.push(`${from}: the sidebar is there at once`);
      if (out && after.at(-1)!.out < 100) off.push(`${from}: the sidebar doesn't come out again`);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  assert.deepEqual(off, []);
}

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) test('in every theme: the Library and the page move as one, docked, hidden and brought out, on both sides', { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  try {
    const themes = [...themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))];
    await Promise.all([0, 1, 2].map(async () => { for (let next = themes.shift(); next; next = themes.shift()) { const [id] = next; await t.test(id, () => check(browser, id)); } }));
  } finally { await browser.close(); }
});
