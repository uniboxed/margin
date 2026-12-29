// The tab list is what the sidebar is for: how little room the spaces, their names and what plays may take of it, in every
// theme (themes/README.md "How much room the spaces take", decisions/2026-12-29-spaces-take-little-room.md). As the sidebar
// is at 264 px and 200 px beside the page, and out over it, in a window as high as a MacBook's screen, seven spaces in it:
// all of them together one row of 40 px or a rail of 44 px, icons alone, each to be hit; the name of the one in front once, on
// one line; the list at least so much of the height; what plays 56 px at most. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const HIGH = 1073;
// (Words nothing else in the window says.)
const NAMES = ['Quillwort', 'Bramble', 'Tansy', 'Sorrel', 'Yarrow', 'Fennel', 'Lovage'];

/** What the spaces, the names, the list and the player take, as they're seen: read in the page. */
const read = (page: Stage['page']) => page.evaluate((names) => {
  type Box = { left: number, top: number, right: number, bottom: number };
  const side = document.querySelector<HTMLElement>('.margin-sidebar')!;
  /** What's seen of an element or some words: their box, cut by all that clips it. Null: nothing. */
  const seen = (box: Box, el: Element): Box | null => {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
    let { left, top, right, bottom } = box;
    for (let at: Element | null = el; at; at = at.parentElement) {
      const look = getComputedStyle(at), r = at.getBoundingClientRect();
      if (look.overflowX !== 'visible') { left = Math.max(left, r.left); right = Math.min(right, r.right); }
      if (look.overflowY !== 'visible') { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
      if (look.position === 'fixed') break;
    }
    left = Math.max(left, 0); top = Math.max(top, 0); right = Math.min(right, innerWidth); bottom = Math.min(bottom, innerHeight);
    return right - left > 3 && bottom - top > 3 ? { left, top, right, bottom } : null;
  };
  const chips = [...side.querySelectorAll('.spaces [data-space-id]')].map((el) => ({ box: el.getBoundingClientRect(), seen: seen(el.getBoundingClientRect(), el) }));
  // (A picture is a character: how much of it its button cuts off at one side. Airbnb's is one of many in a strip.)
  const pictures = [...side.querySelectorAll('.spaces [data-space-id] .chip-icon')].map((el) => {
    const range = document.createRange(); range.selectNodeContents(el);
    const box = range.getBoundingClientRect(), left = box.width < 100 ? seen(box, el) : null;
    return left ? Math.max(left.left - box.left, box.right - left.right) : 0;
  });
  const said: { name: number, high: number, wide: boolean, where: string }[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const name = names.findIndex((w) => n.textContent!.toLowerCase().includes(w.toLowerCase())), el = n.parentElement!;
    if (name < 0 || el.closest('style, script, .library')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const box = seen(range.getBoundingClientRect(), el);
    // (A bar across the window has the room for names; the sidebar's own row hasn't.)
    const bar = el.closest('.spaces')?.parentElement;
    if (box) said.push({ name, high: range.getBoundingClientRect().height, wide: !!bar && bar.getBoundingClientRect().width > 600, where: (el.className || el.localName) + '' });
  }
  const list = side.querySelector('[m-scroll="tabs"]')!, room = list.getBoundingClientRect();
  // (A shelf above the rows in the same scroller isn't the list; a player over its end takes that much of it.)
  const rows = [...list.querySelectorAll('.space-title, .tab, .pin, .folder')].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 8);
  const player = [...side.querySelectorAll('.mini-player')].map((el) => el.getBoundingClientRect()).find((r) => r.height > 0);
  const top = Math.max(room.top, Math.min(...rows.map((r) => r.top)) - 8), end = player && player.left < room.right && player.right > room.left && player.top > top ? Math.min(room.bottom, player.top) : room.bottom;
  return { width: side.getBoundingClientRect().width, chips, pictures, said, list: end - top };
}, NAMES);

for (const [name, engine] of ENGINES) test(`the spaces, their names and what plays take little of the sidebar, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of themesInScope(PACKAGE_THEMES, (t) => t)) await t.test(id, async () => {
    const stage = await Stage.open(browser, id, 'light'), wrong: string[] = [];
    for (const [as, width, least] of [['264 px', 264, 70], ['200 px', 200, 66], ['out over the page', 264, 66]] as const) {
      const lists: number[] = [];
      for (const quiet of [true, false]) {
        await stage.mount({ size: [1710, HIGH], library: { full: true, spaces: 7, names: NAMES, quiet }, settings: { frameWhenHidden: true, sidebarWidth: width, ...(as === 'out over the page' ? { sidebarPinnedOpen: false } : {}) } });
        if (as === 'out over the page') { await stage.host({ sidebarDocked: false }); await stage.ui({ sidebar: 'peek' }); }
        await stage.still();
        const at = await read(stage.page), say = (what: string) => wrong.push(`${as}: ${what}`);
        lists.push(at.list);
        if (!quiet) { if (lists[0] - lists[1] > 56) say(`what plays takes ${Math.round(lists[0] - lists[1])} px`); continue; }
        const high = Math.max(...at.chips.map((c) => c.box.bottom)) - Math.min(...at.chips.map((c) => c.box.top)), wide = Math.max(...at.chips.map((c) => c.box.right)) - Math.min(...at.chips.map((c) => c.box.left));
        if (high > 40 && wide > 44) say(`the spaces take ${Math.round(wide)} by ${Math.round(high)} px`);
        // (As Arc's row does, seven draw a little closer in a sidebar as narrow as this one.)
        const hit = width < 240 ? 16 : 20, small = at.chips.filter((c) => c.box.width < hit || c.box.height < hit);
        if (small.length) say(`${small.length} spaces under ${hit} px (${small.map((c) => `${Math.round(c.box.width)}x${Math.round(c.box.height)}`)[0]})`);
        const cut = at.chips.filter((c) => !c.seen || c.seen.right - c.seen.left < c.box.width - 1 || c.seen.bottom - c.seen.top < c.box.height - 1);
        if (cut.length) say(`${cut.length} spaces cut off`);
        // (A character has more than a pixel of air at its sides.)
        const cropped = at.pictures.filter((px) => px > 1.5);
        if (cropped.length) say(`${cropped.length} spaces' pictures cut off (${Math.max(...cropped).toFixed(1)} px)`);
        const own = at.said.filter((s) => !s.name), others = at.said.filter((s) => s.name && !s.wide);
        if (own.length !== 1) say(`the space's name ${own.length} times (${own.map((s) => s.where).join(', ')})`);
        if (own.some((s) => s.high > 32)) say(`the space's name ${Math.round(Math.max(...own.map((s) => s.high)))} px high`);
        if (others.length) say(`${others.length} other spaces' names in the sidebar`);
        if (100 * at.list / HIGH < least - 0.5) say(`the list ${(100 * at.list / HIGH).toFixed(1)}% of the height`);
      }
    }
    await stage.close();
    assert.deepEqual(wrong, []);
  });
});
