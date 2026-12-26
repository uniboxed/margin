// What a browser's own picture of this page (`tabs.captureVisibleTab`) lacks, for Margin.app: it lays such a picture over
// the page while Safari's toolbar is in (background/hosted.ts `hostPicture`, `still`; app PageStills.swift). Asked as the
// picture is taken, and again with each later one (`held`) for as long as it lies there.
//
// - Glass (`backdrop-filter`) is sharp in the picture. Where it is, and what lies on it, is told (`glass`): the app blurs it
//   there. Its colours aren't: Safari paints a light page dark on a dark Mac without a word, so those are the picture's to
//   say. A word's own (`words`) is, to know its strokes by, if it's found there.
//   What can't be told so (a mask, a gradient): `sharp`, and the picture fades in.
// - A film playing goes on live, seen through the picture (`films`), a protected one too: its picture is black. The
//   page starts lower under the toolbar and is laid out again, so the film is held where it was on the screen, by an
//   animation of its own: no style or attribute of the page's is touched, and nothing is left of it after.
import { rgba } from './page-color.ts';

export type Box = [x: number, y: number, width: number, height: number];
/** With how round it is, if it is; a word with its colour. */
export type Round = [...Box, number];
export type Word = [...Box, r: number, g: number, b: number];
export type Glass = { at: Box, round: number, blur: number, saturate: number, brightness: number, parts: Round[], words: Word[], solid: Round[] };
export type Film = { at: Box, round: number, /** a frame that may play one: only if it's black in the picture */ maybe?: true };
// (`performance.timeOrigin` won't do: Safari works it out again each time, a millisecond off now and then.)
const ITS = Math.random().toString(36).slice(2);
export type PageStill = { width: number, /** changes with the page shown, or its zoom */ page: string, glass: Glass[], sharp: boolean, films: Film[] };

const ACROSS = 5, DOWN = 7, MOST = 250, GLASSES = 6, BOXES = 300, FILMS = 4, LOOKS = 30; // (ms)
const box = (r: { left: number, top: number, width: number, height: number }): Box => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100) as Box;
const inView = (r: DOMRect) => r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
type Styled = CSSStyleDeclaration & { webkitBackdropFilter?: string, webkitMaskImage?: string };
const filterOf = (s: Styled) => [s.backdropFilter, s.webkitBackdropFilter].find((f) => f && f !== 'none');

// ---- glass ----

function readFilter(text: string) {
  const f = { blur: 0, saturate: 1, brightness: 1 };
  const left = text.replace(/(blur|saturate|brightness)\(\s*([\d.]+)(px|%)?\s*\)/g, (_all, name: keyof typeof f, v: string, unit?: string) => {
    f[name] = Number(v) / (unit === '%' ? 100 : 1);
    return '';
  });
  return left.trim() ? null : f;
}
// One glass, or null where it can't be told. `part`: a pseudo-element's, that fills its element.
function readGlass(e: Element, s: Styled, part: boolean): Glass | 'none' | null {
  const f = readFilter(filterOf(s)!), tint = rgba(s.backgroundColor);
  if ((tint?.[3] ?? 0) > 0.97) return 'none'; // (nothing is seen through it)
  if (!f || s.backgroundImage !== 'none' || (s.maskImage || s.webkitMaskImage || 'none') !== 'none') return null;
  if (part && (s.position !== 'absolute' || [s.top, s.left, s.right, s.bottom].some((v) => Math.abs(parseFloat(v)) > 1.5))) return null;
  for (let up: Element | null = e; up; up = up.parentElement) if (getComputedStyle(up).opacity !== '1') return null;
  const r = e.getBoundingClientRect(), g: Glass = { at: box(r), round: parseFloat(s.borderTopLeftRadius) || 0, ...f, parts: [], words: [], solid: [] };
  if (s.borderTopLeftRadius.includes('%')) g.round = Math.min(r.width, r.height) / 2;
  // What lies on it: in it, or beside it where it's a sheet of its own under them.
  const scope = !part && !e.childElementCount && !e.textContent?.trim() ? e.parentElement ?? e : e;
  let read = 0;
  const on = (q: DOMRect) => q.width > 0.5 && q.height > 0.5 && q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom;
  const roundOf = (c: Styled, q: DOMRect) => Math.min(c.borderTopLeftRadius.includes('%') ? Infinity : parseFloat(c.borderTopLeftRadius) || 0, q.width / 2, q.height / 2);
  const solid = (q: { left: number, top: number, width: number, height: number }, round = 0) => { g.solid.push([...box(q), round]); };
  const word = (q: DOMRect, ...colors: string[]) => {
    const ink = colors.map(rgba).find((c) => c && c[3] > 0) ?? [0, 0, 0];
    g.words.push([...box(q), ...ink.slice(0, 3).map(Math.round) as [number, number, number]]);
  };
  const lines = (c: Styled, q: DOMRect) => {
    const [top, right, bottom, left] = [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth].map((v) => parseFloat(v) || 0);
    if (!top && !right && !bottom && !left) return;
    // (A line around something round: known by its colour.)
    if (roundOf(c, q) > 4) return word(q, top ? c.borderTopColor : c.borderBottomColor);
    if (top) solid({ left: q.left, top: q.top, width: q.width, height: top });
    if (bottom) solid({ left: q.left, top: q.bottom - bottom, width: q.width, height: bottom });
    if (left) solid({ left: q.left, top: q.top, width: left, height: q.height });
    if (right) solid({ left: q.right - right, top: q.top, width: right, height: q.height });
  };
  lines(s, r);
  const range = document.createRange();
  const walk = (n: Node): boolean => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (++read > 1500 || g.words.length + g.parts.length + g.solid.length > BOXES) return false;
      if (c.nodeType === 3) {
        if (!c.nodeValue?.trim()) continue;
        // (Words for a screen reader alone lie in a box of a point or so.)
        const own = c.parentElement!.getBoundingClientRect(), color = getComputedStyle(c.parentElement!).color;
        if (own.width < 3 || own.height < 3) continue;
        range.selectNodeContents(c);
        for (const q of range.getClientRects()) if (on(q)) word(q, color);
      } else if (c instanceof Element) {
        if (c === e || /^(script|style|template|noscript)$/i.test(c.tagName)) continue;
        const cs = getComputedStyle(c) as Styled;
        if (cs.display === 'none' || cs.visibility === 'hidden' && !c.childElementCount || cs.opacity === '0') continue;
        const q = c.getBoundingClientRect();
        if (on(q)) {
          if (/^(img|video|canvas|iframe|object|embed)$/i.test(c.tagName) || (cs.backgroundImage !== 'none' && q.width * q.height < r.width * r.height / 2)) { solid(q, roundOf(cs, q)); continue; }
          // (A drawn sign is like a word: each stroke one colour on the glass.)
          if (c.tagName.toLowerCase() === 'svg') {
            const strokes = [...c.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, use, text')].slice(0, 12);
            for (const p of strokes) { const its = getComputedStyle(p), t = p.getBoundingClientRect(); if (on(t)) word(t, its.fill, its.stroke, its.color); }
            continue;
          }
          if (cs.backgroundImage !== 'none') return false;
          const own = rgba(cs.backgroundColor)?.[3] ?? 0;
          if (own > 0.97) { solid(q, roundOf(cs, q)); continue; }
          if (own > 0) g.parts.push([...box(q), roundOf(cs, q)]);
          lines(cs, q);
        }
        if (!walk(c)) return false;
      }
    }
    return true;
  };
  return walk(scope) ? g : null;
}
// (Nothing of the page's over it: that would be blurred with it. What isn't there for the pointer is told by what holds it.)
function onTop(e: Element, r: DOMRect) {
  const [left, top, right, bottom] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
  const at = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  if (!at || at === e || e.contains(at) || at.contains(e)) return !!at;
  // (A sheet of its own under what lies on it: beside it, in a box about as large.)
  const p = e.parentElement?.getBoundingClientRect();
  return !!p && e.parentElement!.contains(at) && p.width * p.height < 3 * r.width * r.height;
}
function glasses(): { glass: Glass[], sharp: boolean } {
  const seen = new Set<Element>(), glass: Glass[] = [], t0 = performance.now();
  // False: there's one that can't be told.
  const look = (e: Element, parts: (string | undefined)[]) => {
    if (seen.has(e)) return true;
    seen.add(e);
    for (const part of parts) {
      const s = getComputedStyle(e, part) as Styled;
      if (!filterOf(s) || (part && s.content === 'none')) continue;
      const r = e.getBoundingClientRect();
      if (!inView(r) || s.visibility !== 'visible' || s.display === 'none' || !onTop(e, r)) continue;
      const g = readGlass(e, s, !!part);
      if (g === 'none') continue;
      if (!g || glass.length >= GLASSES) return false;
      glass.push(g);
    }
    return true;
  };
  // Where bars and sheets are first (a grid of points, its first and last lines at the edges), then all of the page for as
  // long as LOOKS: small ones.
  for (let y = 0; y < DOWN; y++) {
    for (let x = 0; x < ACROSS; x++) {
      const at: [number, number] = [innerWidth * (x + 0.5) / ACROSS, Math.min(innerHeight - 8, Math.max(8, innerHeight * y / (DOWN - 1)))];
      for (const e of document.elementsFromPoint(...at)) if (seen.size < MOST && !look(e, [undefined, '::before', '::after'])) return { glass: [], sharp: true };
    }
  }
  let n = 0;
  for (const e of document.body?.getElementsByTagName('*') ?? []) {
    if (++n % 50 === 0 && performance.now() - t0 > LOOKS) break;
    if (!look(e, [undefined])) return { glass: [], sharp: true };
  }
  return { glass, sharp: false };
}

// ---- films ----

type Held = { el: HTMLElement, film: Element, to: Box, round: number, maybe: boolean, locked: boolean, moved: Moved | null, animation: Animation | null, off: number, lost: boolean };
type Moved = { x: number, y: number, scale: number };
let held: Held[] = [], from: { height: number, width: number } | null = null, until = 0, frame = 0;
const LASTS = 2000; // ms after the last ask: the app is gone, or done
// How much lower the page starts on the screen: as much as it's shorter, its foot stays. (Safari's window says nothing of its toolbar: 27.3.)
const lower = () => (from ? from.height - innerHeight : 0);

// A video's picture in its box: `object-fit` leaves bars beside it, and those change as the box does.
function picture(film: Element): Box {
  const r = film.getBoundingClientRect(), v = film as HTMLVideoElement, fit = getComputedStyle(film).objectFit;
  if (film.tagName !== 'VIDEO' || !v.videoWidth || !v.videoHeight || !(fit === 'contain' || fit === 'scale-down')) return box(r);
  const s = Math.min(r.width / v.videoWidth, r.height / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s;
  return [r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h];
}
const locks = (v: Element) => !!((v as HTMLVideoElement).mediaKeys || (v as { webkitKeys?: unknown }).webkitKeys);
function findFilms() {
  const out: Held[] = [];
  for (const film of document.querySelectorAll('video, iframe[allow*="encrypted-media"]')) {
    if (out.length >= FILMS) break;
    const v = film as HTMLVideoElement, r = film.getBoundingClientRect(), locked = locks(film), maybe = film.tagName === 'IFRAME';
    if (!inView(r) || r.width < 60 || r.height < 40 || getComputedStyle(film).visibility !== 'visible') continue;
    if (!maybe && !locked && (v.paused || v.ended || v.readyState < 2)) continue;
    // Its player with it, the words and buttons over it: as far up as a box is the same.
    let el = film as HTMLElement;
    for (let up = el.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
      const u = up.getBoundingClientRect();
      if (Math.abs(u.left - r.left) > 2 || Math.abs(u.top - r.top) > 2 || Math.abs(u.width - r.width) > 4 || Math.abs(u.height - r.height) > 4) break;
      el = up;
    }
    // (Something else over it, a bar or a question of the page's, isn't held with it: the picture has them both. A black one won't do.)
    const [x, y, w, h] = picture(film);
    const over = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].some(([i, j]) => {
      const px = x + w * i, py = y + h * j;
      if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) return false;
      const top = document.elementFromPoint(px, py);
      return !!top && !el.contains(top) && !top.contains(el);
    });
    if (over && !locked) continue;
    const s = getComputedStyle(el);
    if (!locked && (s.translate !== 'none' || s.scale !== 'none')) continue;
    out.push({ el, film, to: [x, y, w, h], round: Math.max(parseFloat(s.borderTopLeftRadius) || 0, parseFloat(getComputedStyle(film).borderTopLeftRadius) || 0), maybe, locked, moved: null, animation: null, off: 0, lost: false });
  }
  return out;
}
function letGo() {
  cancelAnimationFrame(frame);
  for (const h of held) h.animation?.cancel();
  held = [];
  from = null;
}
// Each film where it was on the screen. In the frame the page is laid out again in, before it's drawn.
function place() {
  if (!from) return;
  // (Its zoom changed: nothing is where it was.)
  if (performance.now() > until || innerWidth !== from.width) return letGo();
  frame = requestAnimationFrame(place);
  const down = lower();
  for (const h of held) {
    if (h.lost) continue;
    const [x, y, w, height] = picture(h.film), was = h.moved, r = h.el.getBoundingClientRect();
    if (!h.film.isConnected || !w || !height) { lose(h); continue; }
    // (Where it would be by itself: what it's moved by taken off again.)
    const cx = r.left + r.width / 2 - (was?.x ?? 0), cy = r.top + r.height / 2 - (was?.y ?? 0), s = was?.scale ?? 1;
    const own: Box = [cx + (x - (was?.x ?? 0) - cx) / s, cy + (y - (was?.y ?? 0) - cy) / s, w / s, height / s];
    const want: Box = [h.to[0], h.to[1] - down, h.to[2], h.to[3]];
    const scale = want[3] / own[3], next = { scale, x: want[0] - cx - scale * (own[0] - cx), y: want[1] - cy - scale * (own[1] - cy) };
    // (It isn't where it was put: something of the page's holds it, or turned it. Its own way then.)
    h.off = was && Math.abs(x - want[0]) + Math.abs(y - want[1]) > 2 ? h.off + 1 : 0;
    if (h.off > 20 || scale < 0.7 || scale > 1.4) { lose(h); continue; }
    if (was ? Math.abs(next.x - was.x) + Math.abs(next.y - was.y) + Math.abs(next.scale - s) * w < 0.2 : Math.abs(next.x) + Math.abs(next.y) + Math.abs(scale - 1) * w < 0.2) continue;
    const at = { translate: `${next.x}px ${next.y}px`, scale: String(scale), transformOrigin: '50% 50%' };
    const animation = h.el.animate([at, at], { duration: 1, fill: 'both' });
    h.animation?.cancel();
    h.animation = animation;
    h.moved = next;
  }
}
function lose(h: Held) { h.animation?.cancel(); h.animation = h.moved = null; h.lost = true; }
// Where each is seen, as places in the first picture: what the page itself cuts off isn't.
function seen(): Film[] {
  const down = lower(), out: Film[] = [];
  for (const h of held) {
    if (h.lost && !h.locked || !h.film.isConnected) continue;
    const [x, y, w, height] = picture(h.film);
    let [left, top, right, bottom] = [Math.max(0, x), Math.max(0, y), Math.min(innerWidth, x + w), Math.min(innerHeight, y + height)];
    for (let up = h.el.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
      if (getComputedStyle(up).overflow === 'visible') continue;
      const u = up.getBoundingClientRect();
      [left, top, right, bottom] = [Math.max(left, u.left), Math.max(top, u.top), Math.min(right, u.right), Math.min(bottom, u.bottom)];
    }
    if (right - left > 8 && bottom - top > 8) out.push({ at: box({ left, top: top + down, width: right - left, height: bottom - top }), round: h.round, ...(h.maybe ? { maybe: true as const } : {}) });
  }
  return out;
}

/** @param again the picture lies over the page already: only what goes on in it */
export function pageStill(again = false): PageStill {
  until = performance.now() + LASTS;
  if (!again) {
    letGo();
    held = findFilms();
    if (held.length) {
      from = { height: innerHeight, width: innerWidth };
      frame = requestAnimationFrame(place);
    }
  }
  return { width: innerWidth, page: `${ITS} ${innerWidth}`, ...(again ? { glass: [], sharp: false } : glasses()), films: seen() };
}
