// The same switch as film-switch.ts without pictures. Read the frame just before it lands (all its moving parts at
// their ends), then its own drawing, with the page's clock held. No cost for the frames between those we need.
import type { Page } from 'playwright';
import type { Space } from './spaces-fixture.ts';
import { backgroundOf } from '../../extension/shared/space-background.ts';

const ground = (...colors: string[]) => backgroundOf({ colors, wheel: 'analogous', intensity: 0.5, appearance: 'dark' });
export const spaces = (theme: string): Space[] => [
  { id: 'home', theme, name: 'Home', emoji: '🏡', color: '#6c5ce7', tabs: 9 },
  { id: 'work', theme, name: 'Studio trip', emoji: '🎸', color: '#0a9d6c', tabs: 4, pins: false },
  { id: 'empty', theme, name: 'Reading', emoji: '🍋', color: '#d89a4a', tabs: 0, pins: false },
  { id: 'own', theme, name: 'Personal', emoji: '', color: '#7ac29a', background: ground('#bfe3c8', '#f0c8d8'), tabs: 16 },
  { id: 'new', theme, name: 'New space', emoji: '✨', color: '#c97ab0', background: ground('#e8b8d0', '#b8d8e8'), tabs: 6 },
];
export const tick = (page: Page, ms: number, n = 1) => page.evaluate(async ([ms, n]) => { for (let i = 0; i < n; i++) await (window as any).tick(ms); }, [ms, n]);

type Sample = { at: number[], words: string, colors: string[] };
const install = () => {
  const w = window as any, side = document.querySelector<HTMLElement>('.margin-sidebar')!;
  const panes = side.querySelector('[data-swipe-pane]') ? '[data-swipe-pane]' : '.space-pane, .swipes';
  const mark = () => side.querySelector('.chip.active[data-space-id]')?.getAttribute('data-space-id');
  const named = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
  const title = '[data-swipe-swap]';
  const list = '[m-scroll="tabs"]';
  // The same color can be spelled rgb() on one side of a blend and oklab() on the other.
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const known = new Map<string, string>();
  const color = (s: string) => s.replace(/(?:color|oklch|oklab|lab)\([^)]+\)/g, (v) => {
    if (!known.has(v)) {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = v;
      paint.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
      known.set(v, 'rgba(' + [r, g, b, a / 255].join(', ') + ')');
    }
    return known.get(v)!;
  });
  const fixed = new WeakMap<Element, number>();
  let serial = 0;
  const take = (ghost: boolean) => {
    // Hover transitions on the space buttons can run longer than the slide.
    for (const a of document.getAnimations()) if (/Transition/.test(a.constructor.name)) a.finish();
    const out: Record<string, Sample> = {};
    const counts = new Map<string, number>();
    const record = (e: Element, name: string, geometry = true, text = false) => {
      const r = e.getBoundingClientRect(), c = getComputedStyle(e);
      if (!r.width || !r.height || c.visibility !== 'visible') return;
      const n = (counts.get(name) ?? 0) + 1;
      counts.set(name, n);
      const ink = text || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      const colors = [ink ? c.color : '', c.backgroundColor, c.boxShadow, c.borderTopWidth !== '0px' ? c.borderTopColor : '',
        e.matches('svg, img') ? c.fill : '', e.matches('svg') ? c.stroke : '', c.outlineStyle !== 'none' ? c.outlineColor : ''];
      for (const p of ['::before', '::after']) {
        const style = getComputedStyle(e, p);
        if (style.content !== 'none') colors.push(style.backgroundColor, style.color, style.boxShadow);
      }
      out[`${name} ${n}`] = { at: geometry ? [r.x, r.y, r.width, r.height] : [], words: text ? [named(e), c.fontWeight, c.getPropertyValue('--i')].join(' ') : '', colors: colors.map(color) };
    };
    if (side.closest('.aqua[data-sidebar="open"]')) {
      const drawer = getComputedStyle(side);
      if (drawer.backgroundImage === 'none') throw new Error('the light at the edge of the drawer disappeared');
      if (drawer.clipPath !== 'none') throw new Error('the window cut off the tips above the dock');
    }
    const edgeTitle = document.querySelector('.card-edge .edge-title');
    if (edgeTitle) record(edgeTitle, 'page frame', false);
    const stays = '.address-bar, .address, .chip.active, .chip.active .chip-face, .favorite-tile, .favorites, .spaces, .space-title, .bar, .top, .mini-player, [data-swipe-swap]';
    for (const el of side.querySelectorAll('*')) {
      if (el.closest(panes + ', .m-swap-gone, .downloads-slot, .resizer, svg *')) continue;
      const name = [...el.classList].find((c) => !c.startsWith('m-')) || el.localName;
      if (el.matches(stays)) record(el, name, true, el.matches(title));
      else {
        // The rest of the window can gain or lose controls (Clear in an empty space). Match those that stay by identity.
        if (!fixed.has(el)) fixed.set(el, ++serial);
        record(el, 'fixed ' + name + ' ' + fixed.get(el), false);
      }
    }
    for (const pane of side.querySelectorAll(panes)) {
      if (pane.classList.contains('m-swipe-ghost') !== ghost) continue;
      record(pane, 'slide ' + pane.classList[0]);
      for (const key of [list, '.space-title', '.title', '.emoji', '.pin', '.folder', '.folder .chevron', '.today-split', '.new-tab-row', '.clear', '.tab', '.tab.active']) {
        const el = pane.querySelector(key);
        if (el) record(el, 'slide ' + key, true, true);
      }
    }
    const scope = ghost ? '.m-swipe-ghost ' : '';
    const facts = side.querySelector(ghost ? '.mac-facts.m-swipe-ghost, .m-swipe-ghost .mac-facts' : '.mac-facts');
    const tabs = side.querySelector(scope + list);
    const selected = side.querySelector(scope + '.tab.active');
    const label = selected?.querySelector('.title');
    if (side.closest('.crowd') && selected && label && getComputedStyle(selected).color !== getComputedStyle(label).color) throw new Error('the selected tab title lost its ink');
    const address = side.querySelector('.address-bar');
    if (side.closest('.metro') && tabs && address && tabs.getBoundingClientRect().bottom > address.getBoundingClientRect().top + 1) throw new Error('the list covers the address bar');
    return { out, facts: facts ? [...facts.children].map(named) : null, more: document.querySelector('[data-sidebar]')!.hasAttribute('m-list-more'), scroll: tabs?.scrollTop };
  };
  w.runSlide = async (id: string, key: boolean) => {
    if (key) w.marginApp.devDispatch('space.switch', id);
    await w.tick(0);
    const pressed = { slides: side.classList.contains('m-swiping'), front: !!side.querySelector('.m-swipe-ghost .active'), marked: mark() };
    const moving = () => document.getAnimations().filter((a) => /swipe|settle/.test((a as CSSAnimation).animationName ?? ''));
    for (let i = 0; i < 3 && !moving().length; i++) await w.tick(8);
    const playing = moving();
    if (!playing.length) throw new Error(`${id}: no slide to measure`);
    const end = (a: Animation) => Number(a.effect!.getComputedTiming().endTime);
    const left = () => Math.min(...playing.map((a) => end(a) - Number(a.currentTime)));
    // A finger, a press and a theme's own steps have different curves. Sample the turn, then the last millisecond.
    for (let i = 0; i < 8 && !side.querySelector('.m-space-coming') && left() > 25; i++) await w.tick(24);
    const turned = !!side.querySelector('.m-space-coming');
    const blank = [...side.querySelectorAll('.m-swapped')].filter((el) => {
      const was = el.previousElementSibling!;
      return el.getBoundingClientRect().width && was.getBoundingClientRect().width && named(was) && named(el) && Number(getComputedStyle(was).opacity) + Number(getComputedStyle(el).opacity) < .8;
    }).map(named);
    await w.tick(Math.max(0, left() - 1));
    if (!side.classList.contains('m-swiping') || !moving().length) throw new Error(`${id}: missed the slide's end`);
    for (const a of playing) a.currentTime = end(a);
    const last = take(true);
    await w.tick(2);
    for (let i = 0; i < 5 && side.classList.contains('m-swiping'); i++) await w.tick(16);
    const landed = take(false);
    const arrows = [...side.querySelectorAll('.scroll-jump:not([hidden])')].filter((e) => e.getClientRects().length).map((e) => Number(getComputedStyle(e).opacity));
    const leftOver = !!side.querySelector('.m-swipe-ghost, .m-swapped, .m-swap-gone, .m-space-coming');
    await w.tick(350);
    return { pressed, turned, blank, last, landed, arrows, leftOver, space: mark() };
  };
};
export const installRead = (page: Page) => page.evaluate(install);

/** Whether a person would see one color turn into the other: by more than a shade, on white or on black. */
function turns(a: string, b: string) {
  if (a === b) return false;
  const colors = (v: string) => [...v.matchAll(/rgba?\(([^)]*)\)/g)].map((m) => {
    const [r, g, b, alpha = 1] = m[1].split(',').map(Number);
    return [r, g, b, alpha];
  });
  const lengths = (s: string) => s.match(/-?[0-9.]+px/g)?.join();
  if (lengths(a) !== lengths(b)) return true;
  const p = colors(a), q = colors(b);
  if (p.length !== q.length || !p.length) return true;
  return p.some((c, i) => [0, 255].some((under) => c.slice(0, 3).some((n, k) => Math.abs((n * c[3] + under * (1 - c[3])) - (q[i][k] * q[i][3] + under * (1 - q[i][3]))) > 24)));
}

type Frame = { out: Record<string, Sample>, more: boolean, scroll?: number, facts: string[] | null };
type Slide = { pressed: { slides: boolean, front: boolean, marked: string }, turned: boolean, blank: string[], last: Frame, landed: Frame, arrows: number[], leftOver: boolean, space: string };

export async function readSlide(page: Page, id: string, click = false) {
  if (click) {
    const chip = await page.evaluate((id) => {
      const el = [...document.querySelectorAll(`.margin-sidebar .chip[data-space-id="${id}"]`)].find((e) => e.getBoundingClientRect().width);
      if (!el) throw new Error(`no chip for ${id}`);
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, id);
    await page.mouse.click(chip.x, chip.y);
  }
  const slide: Slide = await page.evaluate(([id, key]) => (window as any).runSlide(id, key), [id, !click]);
  const changes: string[] = [];
  for (const [key, b] of Object.entries(slide.landed.out)) {
    const a = slide.last.out[key];
    if (!a) { if (!key.startsWith('fixed ')) changes.push(`${key} appeared`); continue; }
    if (a.words !== b.words) changes.push(`${key}: "${a.words}" to "${b.words}"`);
    if (a.at.some((x, i) => Math.abs(x - b.at[i]) > 1)) changes.push(`${key}: ${a.at.join()} to ${b.at.join()}`);
    b.colors.forEach((c, i) => {
      const from = a.colors[i];
      // What was painted on the ground under the moving list can now be painted on the part itself.
      if (from && ![from, c].some((s) => s === 'none' || s === 'rgba(0, 0, 0, 0)') && turns(from, c)) changes.push(`${key}: ${from} to ${c}`);
    });
  }
  for (const key of Object.keys(slide.last.out)) if (!key.startsWith('fixed ') && !slide.landed.out[key]) changes.push(`${key} disappeared`);
  return { ...slide, changes };
}

/** A two-finger swipe to the neighbour, far enough that the mark and words turn, then back without switching. */
export const reverse = (page: Page) => page.evaluate(async () => {
  const w = window as any;
  const mark = () => document.querySelector('.margin-sidebar .chip.active')?.getAttribute('data-space-id');
  const list = document.querySelector<HTMLElement>('.margin-sidebar [m-scroll="tabs"]')!;
  const knob = document.querySelector<HTMLElement>('.margin-sidebar [m-scroller="tabs"]');
  if (knob && list.scrollHeight > list.clientHeight) {
    // (The browser's own event, before the fingers move: it comes with the next real frame, which the held clock can run ahead of.)
    const own = new Promise((r) => list.addEventListener('scroll', r, { once: true }));
    list.scrollTop = Math.round((list.scrollHeight - list.clientHeight) / 2);
    await own;
    await w.tick(80);
  }
  // Some layouts use the system's own scroll bar, leaving this one hidden even while scrolling.
  const top = list.scrollTop, rolling = knob?.hasAttribute('m-scrolling'), display = knob && getComputedStyle(knob).display;
  w.phase('mayBegin'); w.phase('began');
  for (const dx of [16, 64, 90, 100, 100]) { w.wheel(dx); await w.tick(16); }
  if (knob && rolling && (knob.hasAttribute('m-scrolling') || getComputedStyle(knob).display !== display)) throw new Error('the scroll knob should fade with its list');
  const past = mark(), turned = !!document.querySelector('.m-space-coming');
  for (const dx of [-65, -100, -100, -100]) { w.wheel(dx); await w.tick(16); }
  const back = mark();
  w.lift();
  await w.tick(16); await w.tick(16); await w.tick(700); await w.tick(80);
  if (Math.abs(list.scrollTop - top) > 1) throw new Error('lost the scroll position on turning back');
  return [past, turned, back, mark(), !!document.querySelector('.m-swiping, .m-swipe-ghost, .m-swapped, .m-swap-gone, .m-space-coming')];
});

/** The handle, the top of the list and its first row while a sidebar grows. Letting go on a whole step shouldn't move them. */
export async function dragWidth(page: Page) {
  const read = () => page.evaluate(() => {
    const side = document.querySelector('.margin-sidebar')!, handle = side.querySelector('.resizer')!.getBoundingClientRect();
    const list = side.querySelector('[m-scroll="tabs"]')!, first = list.querySelector('.tab')!.getBoundingClientRect();
    return { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2, width: side.getBoundingClientRect().width, list: list.getBoundingClientRect().top, row: first.top };
  });
  const start = await read(), frames = [start];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const dx of [10, 20, 30, 40]) {
    await page.mouse.move(start.x + dx, start.y);
    await tick(page, 16);
    frames.push(await read());
  }
  await page.mouse.up();
  await tick(page, 16);
  frames.push(await read());
  return frames;
}
