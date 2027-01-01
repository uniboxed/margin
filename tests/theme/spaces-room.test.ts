// The tab list is what the sidebar is for: how little room the spaces, their names and what plays may take of it, in every
// theme (themes/README.md "How much room the spaces take", decisions/2026-12-29-spaces-take-little-room.md). As the sidebar
// is at 264 px and 200 px beside the page, and out over it, in a window as high as a MacBook's screen, seven spaces in it:
// all of them together one row of 40 px or a rail of 44 px, icons alone, each to be hit; the name of the one in front once, on
// one line; the list at least so much of the height; what plays 56 px at most. And nothing lost for it: New at hand, a space's
// name whole over its button, a player's other keys and whatever else plays with the pointer or the keyboard on it; the one in
// front and New still there with fifteen spaces at the narrowest and 25 long names at the widest. `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { Stage, SURFACES } from '../../scripts/theme-surfaces.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { decodePng } from './page-card.ts';
import { scaled, untilOr } from '../support/wait.ts';

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const HIGH = 1073;
// (Words nothing else in the window says.)
const NAMES = ['Quillwort', 'Bramble', 'Tansy', 'Sorrel', 'Yarrow', 'Fennel', 'Lovage'];
const LONG = Array.from({ length: 25 }, (_, i) => `${i === 24 ? NAMES[0] : NAMES[1 + (i % 6)]} and what grows by the pond in May`.slice(0, 40));
/** Beside the page the name is a headline in these (so high), Windows Phone's with the next space's, and they have the room at the sizes below. */
const HEADLINES: Record<string, number> = { metro: 62, 'one-ui': 40, dots: 36 };
/** Teenage Engineering's spaces are a knob there. */
const KNOB = 'teenage-engineering';
/** A default emoji disappeared on a pale ground here. Check the actual pixels, including the one-bit look. */
const PALE = ['fluent', 'adwaita', 'plasma', 'gray', 'macintosh'];
/** A bar shared with window controls or other keys only when pulled out. */
const SHARED = ['aero', 'luna', 'gray', 'plasma', 'platinum', 'aqua', 'omarchy'];

type Page = Stage['page'];
type Box = { left: number, top: number, right: number, bottom: number };
type Act = readonly [action: string, arg?: string];
const NEW: Act = ['menu.open', 'add'];
const PAUSE: Act = ['media.toggle'];
const KEYS: Act[] = [PAUSE, ['media.prev'], ['media.next'], ['media.mute'], ['media.dismiss']];

/** What's asked of the page over and over, put in it once. */
const helpers = (page: Page) => page.evaluate(() => {
  const w = window as any;
  /** What's seen of an element or some words: their box, cut by all that clips it. Null: nothing. */
  w.seen = (box: Box, el: Element): Box | null => {
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
    let { left, top, right, bottom } = box, placed = false;
    for (let at: Element | null = el; at; at = at.parentElement) {
      const look = getComputedStyle(at), r = at.getBoundingClientRect();
      // (What's placed isn't cut by what it's in, up to the box it's placed from.)
      if (placed && look.position === 'static' && look.transform === 'none') continue;
      placed = look.position === 'absolute';
      if (look.overflowX !== 'visible') { left = Math.max(left, r.left); right = Math.min(right, r.right); }
      if (look.overflowY !== 'visible') { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
      if (look.position === 'fixed') break;
    }
    left = Math.max(left, 0); top = Math.max(top, 0); right = Math.min(right, innerWidth); bottom = Math.min(bottom, innerHeight);
    return right - left > 3 && bottom - top > 3 ? { left, top, right, bottom } : null;
  };
  /** Whether a press at each of these parts of its width (its middle) is its own. */
  w.there = (el: Element, ...parts: number[]) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && parts.every((part) => { const on = document.elementFromPoint(r.left + r.width * part, r.top + r.height / 2); return !!on && el.contains(on); });
  };
  /** The buttons that run this, the Library's own left out. */
  w.keys = ([action, arg]: Act): HTMLElement[] => { const { view } = w.__rt.runtime; return [...view.actionElements(action)].filter((el: Element) => (!arg || view.actionOf(el)?.arg === arg) && !el.closest('.library')); };
});

/** What the spaces, the names, the list and the player take, as they're seen: read in the page. */
const read = (page: Page) => page.evaluate((names) => {
  const { seen, there } = window as any as { seen: (box: Box, el: Element) => Box | null, there: (el: Element, ...parts: number[]) => boolean };
  const side = document.querySelector<HTMLElement>('.margin-sidebar')!;
  const buttons = [...side.querySelectorAll<HTMLElement>('.spaces [data-space-id]')];
  const chips = buttons.map((el) => ({ box: el.getBoundingClientRect(), seen: seen(el.getBoundingClientRect(), el), front: el.getAttribute('aria-pressed') === 'true', there: there(el, 0.5) }));
  // (A picture is a character: how much of it its button cuts off at one side. Airbnb's is one of many in a strip.)
  const pictures = [...side.querySelectorAll('.spaces [data-space-id] .chip-icon')].map((el) => {
    const range = document.createRange(); range.selectNodeContents(el);
    const box = range.getBoundingClientRect(), left = box.width < 100 ? seen(box, el) : null;
    return left ? Math.max(left.left - box.left, box.right - left.right) : 0;
  });
  const said: { name: number, high: number, wide: boolean, inside: boolean, where: string }[] = [], own = side.getBoundingClientRect();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const name = names.findIndex((w) => n.textContent!.toLowerCase().includes(w.toLowerCase())), el = n.parentElement!;
    if (name < 0 || el.closest('style, script, .library')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const box = seen(range.getBoundingClientRect(), el);
    // (A bar across the window has the room for names; the sidebar's own row hasn't.)
    const bar = el.closest('.spaces')?.parentElement;
    // The first breadcrumb is in the window bar when docked, back in the sidebar when pulled out.
    const crumbs = el.closest('.v-crumbs')?.getBoundingClientRect(), room = crumbs?.width ? crumbs : own;
    if (box) said.push({ name, high: range.getBoundingClientRect().height, wide: !!bar && bar.getBoundingClientRect().width > 600, inside: box.left > room.left - 1 && box.right < room.right + 1, where: (el.className || el.localName) + '' });
  }
  // (What's beside the spaces on their line, each a press of its own from side to side: nothing over it, but the edge that sizes the sidebar.)
  const row = buttons[0].closest('.spaces')!, middle = (r: Box) => (r.top + r.bottom) / 2, line = middle(row.getBoundingClientRect());
  const covered = [...row.parentElement!.querySelectorAll<HTMLElement>('button')].flatMap((el) => {
    const r = el.getBoundingClientRect();
    if (row.contains(el) || !seen(r, el) || Math.abs(middle(r) - line) > 12) return [];
    const over = [0.15, 0.5, 0.85].map((part) => document.elementFromPoint(r.left + r.width * part, middle(r))).find((on) => !on || !el.contains(on) && !on.matches('.resizer'));
    return over === undefined ? [] : [`${el.getAttribute('aria-label') ?? el.className} (by ${over ? over.className || over.localName : 'nothing'})`];
  });
  const list = side.querySelector('[m-scroll="tabs"]')!, room = list.getBoundingClientRect();
  // (A shelf above the rows in the same scroller isn't the list; a player over its end, or the foot it runs on under, takes that much of it.)
  const rows = [...list.querySelectorAll('.space-title, .tab, .pin, .folder')].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 8);
  const top = Math.max(room.top, Math.min(...rows.map((r) => r.top)) - 8);
  const over = [...side.querySelectorAll('.mini-player, .bar')].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0 && r.left < room.right && r.right > room.left && r.top > (top + room.bottom) / 2);
  const add = row.parentElement!.querySelector('.add')?.getBoundingClientRect();
  const arrows = [...side.querySelectorAll('.mac-step')].map((el) => el.getBoundingClientRect().width);
  return { width: own.width, chips, pictures, said, covered, arrows, offset: add ? add.top - chips[0].box.top : null, scrolls: getComputedStyle(row).overflowX === 'auto' || getComputedStyle(row).overflowY === 'auto', list: Math.min(room.bottom, ...over.map((r) => r.top)) - top };
}, NAMES);

/** Which of these aren't there to be pressed. */
const missing = (page: Page, acts: readonly Act[]) => page.evaluate((acts) => { const w = window as any; return acts.filter((act) => !w.keys(act).some((el: Element) => w.there(el, 0.5))).map((act) => act.join(' ')); }, acts);
const none = (page: Page, acts: readonly Act[]) => untilOr(async () => !(await missing(page, acts)).length, { timeout: scaled(1500) });
/** The keyboard on what runs this (nothing, where it isn't drawn at all). */
const focus = (page: Page, act: Act) => page.evaluate((act) => { (window as any).keys(act)[0]?.focus({ focusVisible: true }); }, act);
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
const away = (page: Page) => page.mouse.move(900, 500);

/** A space's name over its button, with the pointer on that: whole, and nothing over it. */
const tip = async (page: Page, nth: number) => {
  const chip = page.locator('.margin-sidebar .spaces [data-space-id]').nth(nth);
  await chip.hover({ timeout: scaled(3000) });
  const amiss = () => chip.evaluate((el) => {
    const w = window as any, tip = el.querySelector<HTMLElement>('.chip-tip');
    if (!tip || !tip.textContent?.includes(el.getAttribute('aria-label')!)) return 'no name';
    const r = tip.getBoundingClientRect(), box: Box | null = w.seen(r, tip);
    if (!box) return `never shown (${getComputedStyle(tip).display}, ${getComputedStyle(tip).visibility}, ${el.hasAttribute('m-hover-hint') ? 'asked for' : 'not asked for'}, at ${Math.round(r.left)},${Math.round(r.top)})`;
    if (box.left - r.left > 1 || r.right - box.right > 1 || box.top - r.top > 1 || r.bottom - box.bottom > 1) return `cut off (${Math.round(box.right - box.left)} by ${Math.round(box.bottom - box.top)} of ${Math.round(r.width)} by ${Math.round(r.height)} px)`;
    // (It lets the pointer through. Temporarily make it a target to see what's drawn over it.)
    const parts = [tip, ...tip.querySelectorAll<HTMLElement>('*')], had = parts.map((e) => e.style.pointerEvents);
    parts.forEach((e) => { e.style.pointerEvents = 'auto'; });
    // (The edge that sizes the sidebar isn't seen, whatever it lies over.)
    const over = [r.left + 5, r.left + r.width / 2, r.right - 5].some((x) => { const on = document.elementFromPoint(x, r.top + r.height / 2); return !tip.contains(on) && !on?.matches('.resizer'); });
    parts.forEach((e, i) => { e.style.pointerEvents = had[i]; });
    return over ? 'covered' : '';
  });
  // Making the card a pointer target for the check starts a fresh measurement, resetting the delay on crowded dots.
  let what = '';
  await untilOr(async () => !(what = await amiss()), { timeout: scaled(2000) });
  await away(page);
  return what;
};

/** Compare a sparkle with the same patch of ground beneath it. A border on a button mustn't count towards the icon. */
async function contrast(page: Page) {
  const box = await page.locator('.margin-sidebar .spaces [data-space-id]').nth(1).locator('.chip-icon').boundingBox();
  if (!box) return 0;
  const clip = { x: Math.round(box.x + box.width / 2) - 9, y: Math.round(box.y + box.height / 2) - 9, width: 18, height: 18 };
  const shot = await page.screenshot({ clip });
  const icon = decodePng(shot), ground = decodePng(await page.screenshot({ clip, style: '.margin-sidebar .spaces .chip-icon { visibility: hidden !important; }' }));
  const light = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]: number[]) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b) + 0.05;
  const values: number[] = [];
  for (let y = 0; y < shot.readUInt32BE(20); y++) for (let x = 0; x < shot.readUInt32BE(16); x++) {
    const a = luminance(icon(x, y)), b = luminance(ground(x, y));
    values.push(Math.max(a / b, b / a));
  }
  // At least two percent of the patch, so a stray pixel alone can't pass.
  return values.sort((a, b) => b - a)[Math.floor(values.length / 50)];
}

for (const [name, engine] of ENGINES) test(`the spaces, their names and what plays take little of the sidebar, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of themesInScope(PACKAGE_THEMES, (t) => t)) await t.test(id, async (t) => {
    const stage = await Stage.open(browser, id, 'light'), { page } = stage, wrong: string[] = [];
    t.after(() => stage.close());
    await helpers(page);
    /** The sidebar so wide over so many spaces, beside the page or out over it, at the left or the right. */
    const draw = async (as: string, width: number, library: object) => {
      const over = as.startsWith('out over the page');
      await stage.mount({ size: [1710, HIGH], library: { full: true, ...library }, settings: { frameWhenHidden: true, sidebarWidth: width, sidebarSide: as.includes('at the right') ? 'right' : 'left', ...(over ? { sidebarPinnedOpen: false } : {}) } });
      if (over) { await stage.host({ sidebarDocked: false }); await stage.ui({ sidebar: 'peek' }); }
      await stage.still();
    };
    /** The row, the name of the one in front, New: as much in every state. */
    const small = async (as: string, count: number, say: (what: string) => void) => {
      const at = await read(page), high = Math.max(...at.chips.map((c) => c.box.bottom)) - Math.min(...at.chips.map((c) => c.box.top)), wide = Math.max(...at.chips.map((c) => c.box.right)) - Math.min(...at.chips.map((c) => c.box.left));
      const roomy = !as.startsWith('out over the page') && at.width >= 240, most = (roomy && HEADLINES[id]) || 32;
      if (high > 40 && wide > 44 && !(roomy && id === KNOB)) say(`the spaces take ${Math.round(wide)} by ${Math.round(high)} px`);
      if (at.chips.length !== count) say(`${at.chips.length} spaces instead of ${count}`);
      // Where there are too many for the row, it can scroll or turn the others to dots.
      if (count <= 7 || at.scrolls) {
        const tiny = at.chips.filter((c) => c.box.width < 20 || c.box.height < 20);
        if (tiny.length) say(`${tiny.length} spaces under 20 px (${tiny[0].box.width.toFixed(1)}x${tiny[0].box.height.toFixed(1)})`);
      }
      if (count <= 7) {
        const cut = at.chips.filter((c) => !c.seen || c.seen.right - c.seen.left < c.box.width - 1 || c.seen.bottom - c.seen.top < c.box.height - 1);
        if (cut.length) say(`${cut.length} spaces cut off`);
      }
      if (id === 'beos' && at.offset !== 0) say(`New out of line by ${at.offset} px`);
      if (id === 'macintosh' && (at.arrows.length !== 2 || at.arrows.some((w) => w < 20))) say('missing arrows');
      const own = at.said.filter((s) => !s.name);
      if (own.length !== 1) say(`the space's name ${own.length} times (${own.map((s) => s.where).join(', ')})`);
      if (own.some((s) => s.high > most)) say(`the space's name ${Math.round(Math.max(...own.map((s) => s.high)))} px high`);
      if (own.some((s) => !s.inside)) say('the space\'s name runs out of the sidebar');
      if (!at.chips.some((c) => c.front && c.there)) say('the space in front out of sight');
      if (at.covered.length) say(`buttons partly covered: ${at.covered.join(', ')}`);
      // (New at rest, or folded where the keyboard opens it: NeXT's menu.)
      if ((await missing(page, [NEW])).length) { await focus(page, NEW); if (!await none(page, [NEW])) say('no New'); await blur(page); }
      return at;
    };
    for (const [as, width, least] of [['264 px', 264, 70], ['200 px', 200, 66], ['out over the page', 264, 66]] as const) {
      const say = (what: string) => wrong.push(`${as}: ${what}`);
      await draw(as, width, { spaces: 7, names: NAMES, quiet: true });
      if (id === 'nextstep' && as === 'out over the page') {
        // The first key must open the folded menu. All six commands have a name and the next Tab can reach them.
        const menu = page.locator('.nx-menu button');
        assert.equal(await menu.count(), 6);
        await focus(page, NEW);
        const next = name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'; // (a Mac's Tab alone goes to fields only, unless its keyboard navigation is on)
        for (let i = 0; i < 6; i++) {
          if (i) await page.keyboard.press(next);
          if (!await menu.nth(i).evaluate((el) => el === document.activeElement && (el.getAttribute('aria-label') || el.textContent?.trim()) && (window as any).there(el, 0.5))) say(`command ${i + 1} in the folded menu out of reach`);
        }
        await blur(page);
      }
      const at = await small(as, 7, say);
      // (A character has more than a pixel of air at its sides.)
      const cropped = at.pictures.filter((px) => px > 1.5);
      if (cropped.length) say(`${cropped.length} spaces' pictures cut off (${Math.max(...cropped).toFixed(1)} px)`);
      const others = at.said.filter((s) => s.name && !s.wide);
      if (others.length && !(id === 'metro' && as === '264 px')) say(`${others.length} other spaces' names in the sidebar`);
      if (100 * at.list / HIGH < least - 0.5) say(`the list ${(100 * at.list / HIGH).toFixed(1)}% of the height`);
      await draw(as, width, { spaces: 7, names: NAMES, quiet: false });
      const less = at.list - (await read(page)).list;
      if (less > 56) say(`what plays takes ${Math.round(less)} px`);
      // Two things at once: the key that stops the first there at rest, everything else with the pointer on it, or the keyboard on that key.
      await stage.ui({ media: [103, 104].map((tabId, i) => ({ id: `tab:${tabId}`, source: 'tab', tabId, title: i ? 'Song 2' : 'Late-night focus set, two hours', subtitle: 'The Band', artwork: '', playing: !i, muted: false, canPrev: true, canNext: true, updatedAt: 1, pausedAt: null })) });
      await stage.still();
      if ((await missing(page, [PAUSE])).length) say('nothing to stop what plays with');
      await page.locator('.margin-sidebar .mini-player').first().hover({ timeout: scaled(3000) });
      if (!await none(page, KEYS)) say(`under the pointer the player has no ${(await missing(page, KEYS)).join(', ')}`);
      if (id === 'nextstep' && as === 'out over the page') {
        const title = page.locator('.mini-card .mini-title').first();
        if (await title.evaluate((el) => el.scrollWidth > el.clientWidth + 1)) say('the player cuts the title short');
      }
      const second = page.locator('.margin-sidebar .mini-card').nth(1);
      if (!await untilOr(() => second.evaluate((el) => { el.scrollIntoView({ block: 'nearest' }); return [...el.querySelectorAll('button')].some((b) => (window as any).there(b, 0.5)); }), { timeout: scaled(1500) })) say('the second thing playing isn\'t to be had');
      await away(page);
      await focus(page, PAUSE);
      if (!await none(page, KEYS)) say(`the keyboard on it, the player has no ${(await missing(page, KEYS)).join(', ')}`);
      await blur(page);
    }
    // A whole window's taskbar becomes the sidebar's own. Five spaces should still fit at 160 px and seven from 200 on.
    if (SHARED.includes(id)) for (const width of [160, 200, 232]) {
      const as = `out over the page at ${width} px`, spaces = width === 160 ? 5 : 7;
      await draw(as, width, { spaces, names: NAMES, quiet: true });
      await small(as, spaces, (what) => wrong.push(`${as}: ${what}`));
    }
    // Try one alone, then more than fit, including a move to the far end on the right.
    for (const [as, width, spaces] of [['160 px, one space', 160, 1], ['160 px, fifteen spaces', 160, 15], ['500 px, 25 long names', 500, 25], ['out over the page at the right, 25 long names', 264, 25]] as const) {
      const say = (what: string) => wrong.push(`${as}: ${what}`);
      await draw(as, width, { spaces, names: spaces === 25 ? LONG : NAMES, quiet: true });
      if (spaces === 25) {
        await page.evaluate(() => {
          const { mock, host } = (window as any).__rt, s = mock.state;
          mock.state = { ...s, activeSpaceByWindow: { 1: s.spaces.at(-1).id } };
          host.setState(mock.state);
        });
        await stage.still();
      }
      await small(as, spaces, say);
      if (as.startsWith('out over')) {
        const what = await tip(page, spaces - 1);
        if (what) say(`the name over the last space ${what}`);
      }
    }
    if (PALE.includes(id) || id === 'dos') {
      await page.emulateMedia({ colorScheme: 'dark' });
      for (const state of ['window-plain', 'window-plain-over']) {
        await SURFACES.find((s) => s.id === state)!.draw(stage);
        await stage.still();
        const title = page.locator('.margin-sidebar .space-title .title');
        if (await title.evaluate((e) => e.scrollWidth > e.clientWidth + 1)) wrong.push(`${state}: Personal is cut off`);
        if (id === 'dos') {
          const hidden = await missing(page, [['library.open'], ['nav.back'], NEW]);
          if (hidden.length) wrong.push(`${state}: ${hidden.join(', ')} covered`);
          continue;
        }
        if (id !== 'gray') {
          const first = page.locator('.margin-sidebar .spaces .iconless .chip-mark').first();
          if (!await first.isVisible() || !await first.evaluate((el) => el.textContent?.startsWith('P') && parseFloat(getComputedStyle(el, '::first-letter').fontSize) >= 10)) wrong.push(`${state}: no initial for Personal`);
        }
        const ratio = await contrast(page);
        if (ratio < 3) wrong.push(`${state}: the default icon has only ${ratio.toFixed(2)}:1 contrast`);
      }
    }
    if (['arcadia', 'material', 'one-ui', 'liquid-glass'].includes(id)) await compactPanel(stage, id, wrong);
    assert.deepEqual(wrong, []);
  });
});

/** At the panel's foot, with and without a player, and with Ask beside New. */
async function compactPanel(stage: Stage, id: string, wrong: string[]) {
  const { page } = stage;
  const show = async (width: number, split: number) => {
    await stage.mount({ size: [900, 600], features: { ask: true }, library: { full: true, quiet: true, spaces: 6, split },
      settings: { sharedSidebarWidth: width, sidebarPinnedOpen: false, frameWhenHidden: true } });
    await stage.host({ sidebarDocked: false });
    await stage.ui({ sidebar: 'peek' });
    await stage.still();
  };
  await show(id === 'material' || id === 'one-ui' ? 264 : 200, 3);
  const off = await page.locator('.margin-sidebar .ask').evaluate((e) => {
    const b = e.getBoundingClientRect(), i = e.querySelector('svg')!.getBoundingClientRect();
    return Math.max(Math.abs(b.left + b.right - i.left - i.right), Math.abs(b.top + b.bottom - i.top - i.bottom)) / 2;
  });
  if (off > 1) wrong.push(`Ask off centre by ${off}px`);
  if (id === 'material' || id === 'one-ui') {
    const widths = await page.locator('.split-row[data-split-id="front"] .title').evaluateAll((titles) => titles.map((e) => e.getBoundingClientRect().width));
    if (widths.length !== 3 || widths.some((w) => w < 22)) wrong.push(`three panes have room for short names: ${widths}`);
  }
  // With no player the list reaches the panel's curved foot. Stop halfway through a card.
  if (id === 'material') {
    const outside = await page.locator('.margin-sidebar').evaluate((panel) => {
      const list = panel.querySelector('.tabs-section')!, box = panel.getBoundingClientRect();
      const card = [...list.querySelectorAll('.tab')].find((e) => e.getBoundingClientRect().top > box.bottom)!;
      const r = card.getBoundingClientRect();
      list.scrollTop += r.top + r.height / 2 - box.bottom;
      return panel.contains(document.elementFromPoint(r.right - 1, box.bottom - 1));
    });
    if (outside) wrong.push("a scrolled card sticks out past the panel's corner");
  }
  if (id === 'liquid-glass' || id === 'one-ui') {
    if (id === 'one-ui') await show(200, 3);
    const pill = page.locator(id === 'one-ui' ? '.margin-sidebar .u-tabs' : '.margin-sidebar .bar');
    const inset = await pill.evaluate((e) => e.getBoundingClientRect().left - e.closest('.margin-sidebar')!.getBoundingClientRect().left);
    if (inset < 8) wrong.push(`the capsule reaches the panel's edge: ${inset}px`);
  }

  for (const [width, panes] of [[160, 4], [340, 3]]) {
    await show(width, panes);
    if (id === 'one-ui') {
      const over = await page.locator('.top .window-controls').evaluate((e) => e.getBoundingClientRect().right - e.parentElement!.getBoundingClientRect().right);
      if (over > 1) wrong.push(`window buttons run past the header by ${over}px`);
    }
    // The speaker and Close used to fall on one another or the next pane.
    await page.evaluate(() => {
      const { host } = (window as any).__rt, s = host.getState();
      host.setState({ ...s, tabs: { ...s.tabs, 100: { ...s.tabs[100], audible: true } } });
    });
    await stage.still();
    const pane = page.locator('.split-row[data-split-id="front"] .split-pane-btn').first();
    await pane.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await pane.hover({ position: { x: 6, y: 12 }, timeout: scaled(3000) });
    const fit = await pane.evaluate((e) => {
      const box = e.getBoundingClientRect(), mute = e.querySelector('.row-sound')!, close = e.querySelector('.close')!;
      const a = mute.getBoundingClientRect(), b = close.getBoundingClientRect();
      // In a wide pane Arcadia puts the speaker before the name and Close after it.
      const apart = a.right <= b.left + 1 || b.right <= a.left + 1;
      return apart && [mute, close].every((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= box.left - 1 && r.right <= box.right + 1 && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
    });
    if (!fit) wrong.push(`Mute and Close must each be reachable inside their pane at ${width}px`);
  }
}
