// The Library slides in and out as one motion in every theme, from a docked sidebar, a hidden one and one brought out: the
// page moves with it from its own place to its place beside it (by the Library's progress, frame by frame, the page's clock
// held here), up or down too under a look's bars, as large all the way, and stands there when the slide ends. A sidebar brought out is there again under it with
// the pointer on it, hidden with the pointer gone: never out for a moment. Asked back halfway, the slide turns round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { OWN_TOOLBAR, PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { toolbarPatch } from '../../app/shared/ui/toolbar-shown.ts';
import { library, mountSpaces } from './spaces-fixture.ts';
import { holdClock } from './film-spaces.ts';

type Frame = { p: number | null, near: number, top: number, width: number, height: number, out: number, over: string, head: number[] };
/** Every frame of `action`: the Library's progress (null: no slide), how far the page is from the sidebar's edge of the window, how
 *  wide and tall it is and how far down it stands, how much of the sidebar is seen, what of it is drawn on the page halfway down it, and where the header's buttons are. */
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
    all.push({ p, near: right ? wide - r.right : r.left, top: r.top, width: r.width, height: r.height, out, over: over ? `${over.localName}.${over.classList}` : '', head });
  };
  at();
  if (action === 'Escape') (document.activeElement ?? document).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }));
  else w.marginApp.devDispatch(action);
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
  // (From where it is without the sidebar to where it is under the bars its Library has, and back.)
  const [above, under] = what.startsWith('open') ? [from.top, to.top] : [to.top, from.top];
  const high = moving.map((f) => ({ ...f, by: f.top - (above + (under - above) * f.p!) })).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))[0];
  if (Math.abs(high.by) > 2) off.push(`${what}: at ${high.p} the page's top is ${high.by.toFixed(1)} px from its way (${above} to ${under})`);
  const heights = moving.map((f) => f.height), tall = what.startsWith('open') ? from.height : to.height;
  if (Math.max(...heights) - Math.min(...heights) > 1 || Math.abs(heights[0] - tall) > 1) off.push(`${what}: the page is ${Math.min(...heights)} to ${Math.max(...heights)} px tall as it moves, ${tall} without the sidebar`);
  const widths = moving.map((f) => f.width), kept = what.startsWith('open') ? from.width : to.width;
  if (Math.max(...widths) - Math.min(...widths) > 1) off.push(`${what}: the page is ${Math.min(...widths)} to ${Math.max(...widths)} px wide as it moves`);
  if (!what.endsWith('docked') && Math.abs(widths[0] - kept) > 1) off.push(`${what}: the page is ${widths[0]} px wide as it moves, ${kept} without the sidebar`);
  // A header that's the page's (its buttons as far from the page's edge before as after) goes with it in between too.
  const kin = from.head.map((x, i) => [x - from.near, to.head[i] - to.near, i]).filter(([a, b]) => Math.abs(a - b) < 1 && Math.abs(from.near - to.near) > 20);
  const left = kin.flatMap(([a, , i]) => moving.map((f) => ({ p: f.p, i, by: f.head[i] - f.near - a }))).sort((a, b) => Math.abs(b.by) - Math.abs(a.by))[0];
  if (left && Math.abs(left.by) > 2) off.push(`${what}: at ${left.p} the header's button ${left.i} is ${left.by.toFixed(1)} px from its place by the page`);
  // (One brought out stands over the page as the Library opens, and as it closes onto it.)
  const on = what.endsWith('brought out') ? null : moving.find((f) => f.over);
  if (on) off.push(`${what}: the sidebar's ${on.over} on the page at ${on.p}`);
  return off;
}

async function check(browser: Browser, theme: string) {
  const off: string[] = [];
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  try {
    const spaces = [{ id: 'home', theme }, { id: 'work', theme }];
    const errors = await mountSpaces(page, { spaces, settings: { sidebarPinnedOpen: true } });
    await holdClock(page);
    const still = (n: number, step = 16) => page.evaluate(async ([n, step]) => { for (let i = 0; i < n; i++) await (window as any).tick(step); }, [n, step]);
    // (Docked with the toolbar hidden too, where a theme has its own: the page then has the window's whole height.)
    const bare = { sidebarPinnedOpen: true, themes: { [theme]: toolbarPatch(false) } }, ways = [['left', 'docked'], ['left', 'its toolbar hidden, docked'], ['right', 'its toolbar hidden, docked'], ['right', 'hidden'], ['left', 'brought out'], ['left', 'brought out', true]] as const;
    for (const [side, from, gone] of ways) {
      const out = from === 'brought out', away = from.startsWith('its toolbar');
      if (away && !OWN_TOOLBAR.includes(theme as never)) continue;
      if (away) await page.evaluate((state) => (window as any).send('state', { state }), library(spaces, 'home', { settings: { ...bare, sidebarSide: side } }));
      if (!gone && !from.endsWith('docked')) {
        const state = library(spaces, 'home', { settings: { sidebarPinnedOpen: false, sidebarSide: side } });
        await page.evaluate((state) => (window as any).send('state', { state }), state);
      }
      await still(5, 100);
      if (out && !gone) { await page.mouse.move(550, 300); await page.mouse.move(1, 300, { steps: 3 }); await still(5, 100); }
      const opened = await slide(page, 'library.open', side === 'right');
      if (!gone) off.push(...faults(`open, ${from}`, opened));
      if (gone) { await page.mouse.move(400, 400); await still(3); }
      const closed = await slide(page, gone ? 'Escape' : 'library.close', side === 'right'), asClosed = gone ? 'hidden' : from;
      off.push(...faults(`close, ${asClosed}`, closed));
      if (Math.abs(closed.at(-1)!.near - opened[0].near) > 0.5) off.push(`${from}: the page was at ${opened[0].near}, now ${closed.at(-1)!.near}`);
      // Under the pointer the sidebar is at its place from the first frame to the last; with the pointer gone it's never there.
      const seen = closed.slice(gone ? closed.findLastIndex((f) => f.p !== null) + 1 : 1).map((f) => f.out);
      if (out && !gone && (Math.min(...seen) < 100 || Math.max(...seen) - Math.min(...seen) > 1)) off.push(`${from}: the sidebar is at ${[...new Set(seen.map(Math.round))].join(', ')} as the Library closes onto it`);
      if (gone && Math.max(...seen) > 1) off.push(`${from}, the pointer gone: the sidebar is out by ${Math.max(...seen)} after the Library`);
      assert.deepEqual(errors, []);
    }
  } finally { await page.close(); }
  assert.deepEqual(off, []);
}

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) test('in every theme: the Library and the page move as one, docked, hidden and brought out, on both sides', { skip: absent(engine), concurrency: 2 }, async (t) => {
  const browser = await engine.launch({ headless: true });
  try {
    const themes = [...themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))];
    await Promise.all(themes.map(([id]) => t.test(id, () => check(browser, id))));
  } finally { await browser.close(); }
});

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) test('the Library asked back while it slides turns round where it is: by its button, by Escape', { skip: absent(engine) }, async () => {
  const browser = await engine.launch({ headless: true });
  try {
    for (const sidebarPinnedOpen of [false, true]) for (const how of ['library.close', 'Escape']) {
      const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
      const errors = await mountSpaces(page, { spaces: [{ id: 'home', theme: 'arcadia' }, { id: 'work', theme: 'arcadia' }], settings: { sidebarPinnedOpen } });
      await holdClock(page);
      const seen = await page.evaluate(async (how) => {
        const w = window as any, root = document.querySelector<HTMLElement>('.arcadia')!, out: (number | null)[] = [];
        for (let i = 0; i < 20; i++) await w.tick(16);
        w.marginApp.devDispatch('library.open');
        for (let i = 0; i < 50; i++) {
          await w.tick(16);
          const p = root.hasAttribute('m-library-swipe') ? parseFloat(root.style.getPropertyValue('--m-library-progress')) : null;
          out.push(p);
          if (i !== 5) continue; // 96 ms into the opening slide
          if (how === 'Escape') (document.activeElement ?? document).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }));
          else w.marginApp.devDispatch(how);
        }
        return { out, open: root.classList.contains('library-open') };
      }, how);
      const top = seen.out[5]!, back = seen.out.slice(6).filter((p): p is number => p !== null);
      assert.ok(top > 0.05 && top < 0.95, `${how}: ${top} as it's asked back`);
      assert.ok(back.length > 3 && Math.max(...back) < top + 0.12 && back.at(-1)! < 0.2, `${how}: ${top}, then ${back.join(' ')}`);
      assert.deepEqual([seen.out.at(-1), seen.open], [null, false], how);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
