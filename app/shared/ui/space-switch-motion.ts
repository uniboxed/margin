// A switch to a space with another theme, in Margin.app's own window (Tirth, 2026-12-08; it replaces 2026-11-20's
// "no animation"): the page card (`<m-page>`) goes from the old theme's place, size, corners, border and shadow to the
// new one's, the hosted window following it live each frame, while the rest of the window turns into the new theme in a
// circle growing from the card's centre.
//
// How it's drawn (app/shared/host/overlay.ts `movingSwap`): the old theme is a still picture of the window, the new one
// drawn live under it and shown in the circle. The picture: Margin.app's own on the Mac (`Cover`, ThemeCover.swift: its
// web view's snapshot over it, the circle and the cut its masks, run by Core Animation), asked first; where the app gives
// none (Margin for Windows), the document's view transition (`::view-transition-old(root)` over
// `::view-transition-new(root)`, the circle its clip-path animated by the compositor; its rules in overlay.html). Not
// WebKit's view transition where there's another way (2026-12-08): WebKit keeps every one's pictures for good (its
// ViewTransition never lets go of its captured elements, ~46 MB a switch at 1512 × 982; nothing a page does frees them,
// a garbage collection included), Margin's page at 2.5 GB after a few minutes of switches.
// The card's own border and shadows are left out of the picture: a frame element of ours (`#m-theme-card`) is the card in
// between, its look the two themes' mixed by this module (over both pictures with a view transition, its own
// `view-transition-name`; under the app's cover, seen where it's cut and inside the circle). The picture is cut out at
// that card each frame (`Cover.cut`; with a view transition `::view-transition-image-pair(root)`'s clip-path), where the
// hosted window shows through. The theme's fill shadow (Arcadia's `0 0 0 100vmax var(--frame)`: the colour around the
// card, under the sidebar) stays on the card, in each picture.
//
// The page's layout told to the app each frame is the card's in between (the app's live follow: `sidebar.resizing`),
// so the hosted window is resized with it, as the sidebar's edge drag does (HostEngine.swift `follow`).
//
// Cost: one picture of the window for the old theme (the app's, ~24 MB of Margin.app's own at 1512 × 982 while it's up,
// let go of as it ends), one element's style, one cut and one layout report per frame; no layout of the theme's own while
// it moves (the frame is out of its flow, `contain`ed).
import { springAt, springRest } from './spring.ts';
import { cutOutAll } from './background.ts';

export type Rgba = [number, number, number, number];
export type Shadow = { inset: boolean, x: number, y: number, blur: number, spread: number, color: Rgba };
export type Box = { left: number, top: number, width: number, height: number };
/** The page card as drawn: its border box in the viewport, its outer corners (top left, clockwise), its border's widths
 *  and colours (top, right, bottom, left; a colour null where it isn't one this module reads: it steps half way), its
 *  border's style, its own shadows (null: not read, they step half way) and as drawn, and its fill shadows. */
export type CardLook = {
  box: Box, radii: number[], border: number[], colors: (Rgba | null)[], colorText: string[], style: string,
  shadows: Shadow[] | null, shadowText: string, fillText: string,
};
export type Edges = { left: number, top: number, right: number, bottom: number };
/** The layout the page tells the app (ui/render.ts View.measure, ui/host.ts Geometry): the parts that move. */
export type MotionLayout = {
  insets: Edges, radius: number, radii: number[], outer: Edges & { radius: number }, container: { width: number, height: number },
};

/** The card's spring (docs/ARC-MOTION.md's form: response, damping): critically damped, no overshoot past the new card
 *  (the hosted window is never asked to be bigger than it), at rest in `CARD_MS`. */
export const CARD_SPRING = { response: 0.16, damping: 1 } as const;
export const CARD_MS = Math.round(springRest(CARD_SPRING.response, CARD_SPRING.damping) * 1000);
/** The circle's time and curve: a little longer than the card's, so the window's far corners turn last. */
export const REVEAL_MS = CARD_MS + 40;
// The fade, as long as a space's own theme takes to come in (ui/next-space.ts): long enough for the eye to follow it as
// one (at 180 ms alone it looked like a flicker), and half that for somebody going through several one after the other,
// who has seen where it goes and only waits for it (420 ms each time was a wait, 2026-12-29).
export const FADE_MS = 320, QUICK_MS = 160, SOON_MS = 4000;
let changed = -Infinity;
/** How long the fade that begins now takes. */
export function fadeMs(now = performance.now()): number {
  const quick = now - changed < SOON_MS;
  changed = now;
  return quick ? QUICK_MS : FADE_MS;
}
export function revealDuration(style: string, fade = FADE_MS): number { return style === 'fade' ? fade : REVEAL_MS; }
export const REVEAL_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';

/** The card's progress `ms` after it started: 0 to 1, 1 from `CARD_MS` on. */
export function cardProgress(ms: number): number {
  if (!(ms > 0)) return 0;
  if (ms >= CARD_MS) return 1;
  return Math.min(1, springAt(CARD_SPRING.response, CARD_SPRING.damping, ms / 1000));
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** A computed colour (`rgb()`, `rgba()`, `color(srgb …)`, `transparent`) as 0-255 channels and 0-1 alpha; null: another kind. */
export function parseColor(text: string | null | undefined): Rgba | null {
  const t = String(text ?? '').trim().toLowerCase();
  if (t === 'transparent') return [0, 0, 0, 0];
  const num = (s: string, scale: number) => (s.endsWith('%') ? (parseFloat(s) / 100) * scale : parseFloat(s));
  let m = /^rgba?\(([^()]*)\)$/.exec(t);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length !== 3 && parts.length !== 4) return null;
    const [r, g, b] = parts.slice(0, 3).map((p) => num(p, 255));
    const a = parts.length === 4 ? num(parts[3], 1) : 1;
    const out: Rgba = [r, g, b, a];
    return out.every(Number.isFinite) ? clampRgba(out) : null;
  }
  m = /^color\(srgb ([^()]*)\)$/.exec(t);
  if (m) {
    const parts = m[1].split(/[\s/]+/).filter(Boolean);
    if (parts.length !== 3 && parts.length !== 4) return null;
    const [r, g, b] = parts.slice(0, 3).map((p) => num(p, 1) * 255);
    const a = parts.length === 4 ? num(parts[3], 1) : 1;
    const out: Rgba = [r, g, b, a];
    return out.every(Number.isFinite) ? clampRgba(out) : null;
  }
  return null;
}
function clampRgba([r, g, b, a]: Rgba): Rgba {
  const c = (v: number, hi: number) => Math.min(hi, Math.max(0, v));
  return [c(r, 255), c(g, 255), c(b, 255), c(a, 1)];
}
export function rgbaText([r, g, b, a]: Rgba): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${round2(a)})`;
}
/** Two colours mixed, their alpha premultiplied (a colour fading in or out keeps its own hue, never greys). */
export function mixColor(a: Rgba, b: Rgba, t: number): Rgba {
  const alpha = lerp(a[3], b[3], t);
  if (alpha <= 0) return [0, 0, 0, 0];
  const ch = (i: number) => (a[i] * a[3] * (1 - t) + b[i] * b[3] * t) / alpha;
  return clampRgba([ch(0), ch(1), ch(2), alpha]);
}

/** The top-level parts of a comma-separated list (commas in brackets kept). */
function splitTop(text: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}
/** A computed `box-shadow` as its layers ([] for `none`); null: one this module doesn't read (a colour of another kind). */
export function parseShadows(text: string | null | undefined): Shadow[] | null {
  const t = String(text ?? '').trim();
  if (!t || t === 'none') return [];
  const out: Shadow[] = [];
  for (const layer of splitTop(t)) {
    let rest = layer;
    let color: Rgba | null = [0, 0, 0, 1];
    const fn = /(?:rgba?|color)\([^()]*\)|\btransparent\b/i.exec(rest);
    if (fn) { color = parseColor(fn[0]); rest = rest.slice(0, fn.index) + ' ' + rest.slice(fn.index + fn[0].length); }
    if (!color) return null;
    const words = rest.split(/\s+/).filter(Boolean);
    const inset = words.includes('inset');
    const lengths = words.filter((w) => w !== 'inset');
    if (lengths.length < 2 || lengths.length > 4 || !lengths.every((w) => /^-?(?:\d+\.?\d*|\.\d+)(?:px)?$/.test(w))) return null;
    const [x, y, blur = 0, spread = 0] = lengths.map((w) => parseFloat(w));
    out.push({ inset, x, y, blur, spread, color });
  }
  return out;
}
export function shadowText(list: readonly Shadow[]): string {
  if (!list.length) return 'none';
  return list.map((s) => `${s.inset ? 'inset ' : ''}${round2(s.x)}px ${round2(s.y)}px ${round2(Math.max(0, s.blur))}px ${round2(s.spread)}px ${rgbaText(s.color)}`).join(', ');
}
/** Whether a shadow is a theme's fill (the colour around the card: a spread as big as the window, outside the card). */
export function isFill(s: Shadow, viewport: { width: number, height: number }): boolean {
  return !s.inset && s.spread >= Math.max(viewport.width, viewport.height) / 2;
}
/** Two shadow lists mixed layer by layer: a layer one has and the other hasn't fades in or out (its colour clear). */
export function mixShadows(a: readonly Shadow[], b: readonly Shadow[], t: number): Shadow[] | null {
  const n = Math.max(a.length, b.length);
  const out: Shadow[] = [];
  for (let i = 0; i < n; i++) {
    const sa = a[i] ?? { ...b[i], color: [...b[i].color.slice(0, 3), 0] as Rgba };
    const sb = b[i] ?? { ...a[i], color: [...a[i].color.slice(0, 3), 0] as Rgba };
    if (sa.inset !== sb.inset) return null;
    out.push({ inset: sa.inset, x: lerp(sa.x, sb.x, t), y: lerp(sa.y, sb.y, t), blur: lerp(sa.blur, sb.blur, t), spread: lerp(sa.spread, sb.spread, t), color: mixColor(sa.color, sb.color, t) });
  }
  return out;
}

// In between, at whole points: the hosted window that moves with the card is placed at whole points only (the window
// server's), so the card, its cut and its window take each point together. Before, the card moved by fractions of a
// point and the window a whole point at a time, a frame or more apart: in the spring's slow end the page in it jumped a
// point or two against the card's edge (2026-12-11, Tirth: "a pixel or 2 shifting with some other colour"). At either
// end, as it is.
const snap = (a: number, b: number, t: number) => (t <= 0 ? a : t >= 1 ? b : Math.round(lerp(a, b, t)));

/** The card between two looks, `t` of the way (0: `a`, 1: `b`): its edges at whole points in between (`snap`). */
export function mixLook(a: CardLook, b: CardLook, t: number): CardLook {
  const left = snap(a.box.left, b.box.left, t), top = snap(a.box.top, b.box.top, t);
  const right = snap(a.box.left + a.box.width, b.box.left + b.box.width, t), bottom = snap(a.box.top + a.box.height, b.box.top + b.box.height, t);
  const box = t <= 0 ? { ...a.box } : t >= 1 ? { ...b.box } : { left, top, width: right - left, height: bottom - top };
  // (A side one of them draws no border on (none, or 0 wide): its colour is the other's, faded in or out, never the
  // colour its own style reads (`currentColor`, a theme's text colour: Arcadia's white came in as a hairline on the new
  // corner over the card before, and stayed until the frame went, 2026-12-11, Tirth). Neither draws one: clear.)
  const colors = a.colors.map((ca, i): Rgba | null => {
    const cb = b.colors[i];
    const wa = (a.border[i] ?? 0) > 0, wb = (b.border[i] ?? 0) > 0;
    if (wa && wb) return ca && cb ? mixColor(ca, cb, t) : null;
    if (wa) return ca ? [ca[0], ca[1], ca[2], ca[3] * (1 - t)] : null;
    if (wb) return cb ? [cb[0], cb[1], cb[2], cb[3] * t] : null;
    return [0, 0, 0, 0];
  });
  const colorText = colors.map((c, i) => {
    if (c) return rgbaText(c);
    // (Not read: steps half way, clear on the side that draws none, never its own colour.)
    const wa = (a.border[i] ?? 0) > 0, wb = (b.border[i] ?? 0) > 0;
    return t < 0.5 ? (wa ? a.colorText[i] : 'transparent') : (wb ? b.colorText[i] : 'transparent');
  });
  const mixed = a.shadows && b.shadows ? mixShadows(a.shadows, b.shadows, t) : null;
  return {
    box,
    radii: a.radii.map((r, i) => lerp(r, b.radii[i] ?? r, t)),
    border: a.border.map((w, i) => lerp(w, b.border[i] ?? w, t)),
    colors,
    colorText,
    style: b.style !== 'none' && b.style !== 'hidden' ? b.style : a.style,
    shadows: mixed,
    shadowText: mixed ? shadowText(mixed) : t < 0.5 ? a.shadowText : b.shadowText,
    fillText: t < 0.5 ? a.fillText : b.fillText,
  };
}

/**
 * The larger page area on each axis. The host compares it with the starting size to
 * tell which edges need drawing room. Hosts that move at a fixed size keep this maximum.
 */
export function keptSize(a: MotionLayout, b: MotionLayout): { width: number, height: number } | null {
  const size = (l: MotionLayout) => ({ width: l.container.width - l.insets.left - l.insets.right, height: l.container.height - l.insets.top - l.insets.bottom });
  const x = size(a), y = size(b);
  const width = Math.max(x.width, y.width), height = Math.max(x.height, y.height);
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : null;
}

/** The layout between two (the container the new one's: the window doesn't change in a switch): its edges at whole
 *  points in between, as the card's (`snap`: the window placed there takes whole points only). */
export function mixLayout(a: MotionLayout, b: MotionLayout, t: number): MotionLayout {
  // (The right and bottom insets rounded as the edges they make, the card's: a half point goes the same way for both.)
  const far = (x: number, y: number, size: number) => (t <= 0 ? x : t >= 1 ? y : size - Math.round(size - lerp(x, y, t)));
  const { width: w, height: h } = b.container;
  const edges = (x: Edges, y: Edges): Edges => ({ left: snap(x.left, y.left, t), top: snap(x.top, y.top, t), right: far(x.right, y.right, w), bottom: far(x.bottom, y.bottom, h) });
  return {
    insets: edges(a.insets, b.insets),
    radius: round2(lerp(a.radius, b.radius, t)),
    radii: [0, 1, 2, 3].map((i) => round2(lerp(a.radii[i] ?? a.radius, b.radii[i] ?? b.radius, t))),
    outer: { ...edges(a.outer, b.outer), radius: round2(lerp(a.outer.radius, b.outer.radius, t)) },
    container: { ...b.container },
  };
}

/** A page area as it's told to the app: its layout, a split's panes, the colours round its corners and under it. */
export type Area = MotionLayout & { fills?: (string | null)[] | null, under?: string | null, split?: string, panes?: { id: string, rect: number[] }[] };
const samePanes = (a: Area, b: Area) => a.split === b.split && a.panes?.length === b.panes?.length && !!a.panes?.every((p, i) => p.id === b.panes![i].id);
/** Whether the page is in the same place in both, its corners too. */
export function sameArea(a: Area, b: Area): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) < 0.01;
  return (['left', 'top', 'right', 'bottom'] as const).every((k) => near(a.insets[k], b.insets[k])) && a.radii.every((r, i) => near(r, b.radii[i]))
    && (!a.panes && !b.panes ? true : samePanes(a, b) && a.panes!.every((p, i) => p.rect.every((v, j) => near(v, b.panes![i].rect[j]))));
}
/** The page area between two (`mixLayout`), a split's panes each on its way too, at whole points (panes the old one hasn't: as
 *  they lie in the new card, in this one); the colours round it the new one's where it only grows, else the old one's until
 *  it's there: what's seen past the window as it follows. */
export function mixArea<T extends Area>(a: T, b: T, t: number): T {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const grows = (['left', 'top', 'right', 'bottom'] as const).every((k) => b.insets[k] <= a.insets[k]);
  const mixed = mixLayout(a, b, t), was = holeOf(b), now = holeOf(mixed), same = samePanes(a, b);
  const panes = b.panes?.map((p, i) => {
    const [x1, y1, w1, h1] = p.rect;
    const edge = (v: number, from: number, size: number, to: number, by: number) => Math.round(to + (size > 0 ? (v - from) / size : 0) * by);
    const [l, u, r, d] = same
      ? (([x, y, w, h]) => [snap(x, x1, t), snap(y, y1, t), snap(x + w, x1 + w1, t), snap(y + h, y1 + h1, t)])(a.panes![i].rect)
      : [edge(x1, was.left, was.width, now.left, now.width), edge(y1, was.top, was.height, now.top, now.height),
        edge(x1 + w1, was.left, was.width, now.left, now.width), edge(y1 + h1, was.top, was.height, now.top, now.height)];
    return { id: p.id, rect: [l, u, r - l, d - u] };
  });
  return { ...b, ...mixed, fills: grows ? b.fills : a.fills, ...(panes ? { panes } : {}) };
}

/** The page area of a layout as a ground hole (`groundHoles`' shape: where the hosted window shows through). */
export function holeOf(l: MotionLayout): Box & { radii: number[] } {
  return {
    left: l.insets.left, top: l.insets.top,
    width: Math.max(0, l.container.width - l.insets.left - l.insets.right),
    height: Math.max(0, l.container.height - l.insets.top - l.insets.bottom),
    radii: [0, 1, 2, 3].map((i) => l.radii[i] ?? l.radius),
  };
}

/** The circle the new theme shows in: from the new card's centre, at first the biggest there inside the old card (both
 *  pictures are cut out at the card: nothing shows changed at its first frame), to the window's farthest corner. */
export function revealCircle(from: Box, to: Box, viewport: { width: number, height: number }): { x: number, y: number, r0: number, r1: number } {
  const x = to.left + to.width / 2, y = to.top + to.height / 2;
  const r0 = Math.max(0, Math.min(x - from.left, from.left + from.width - x, y - from.top, from.top + from.height - y));
  const corners: [number, number][] = [[0, 0], [viewport.width, 0], [0, viewport.height], [viewport.width, viewport.height]];
  const r1 = Math.max(...corners.map(([cx, cy]) => Math.hypot(cx - x, cy - y))) + 2;
  return { x: round2(x), y: round2(y), r0: round2(r0), r1: Math.ceil(r1) };
}

/** Where the old picture is cut out when the card doesn't move (the circle alone: Margin's own page in the card, a split,
 *  a window not shown yet): the part of the page card both themes draw it in, its corners the rounder of the two at
 *  each (the hole never past either card: under it the new theme's card only, the circle and the old theme's look
 *  outside it, never over the card; Tirth, 2026-12-09). Null: the cards don't overlap (the circle over everything). */
export function sharedCard(a: Box & { radii?: number[] }, b: Box & { radii?: number[] }): (Box & { radii: number[] }) | null {
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width), bottom = Math.min(a.top + a.height, b.top + b.height);
  if (!(right - left > 1 && bottom - top > 1)) return null;
  const radii = [0, 1, 2, 3].map((i) => round2(Math.max(a.radii?.[i] ?? 0, b.radii?.[i] ?? 0)));
  return { left: round2(left), top: round2(top), width: round2(right - left), height: round2(bottom - top), radii };
}

/** Both pictures' cut at the card (`--m-theme-cut`): the window less the card's border box, its corners rounded. */
export function cutAt(look: CardLook, viewport: { width: number, height: number }): string {
  return `path(evenodd, "${cutOutAll(viewport.width, viewport.height, [{ ...look.box, radii: look.radii }])}")`;
}

// ---- the page ----------------------------------------------------------------------------------------------------------

/** The card's look as drawn now (null: no box). */
export function readCard(el: Element): CardLook | null {
  const win = el.ownerDocument.defaultView;
  if (!win || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return null;
  const cs = win.getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const radius = (v: string) => { const first = String(v ?? '').trim().split(/\s+/)[0] ?? ''; const n = parseFloat(first) || 0; return first.endsWith('%') ? (n / 100) * r.width : n; };
  const sides = ['Top', 'Right', 'Bottom', 'Left'] as const;
  const style = cs.borderTopStyle;
  const drawn = style !== 'none' && style !== 'hidden';
  const colorText = sides.map((s) => cs.getPropertyValue(`border-${s.toLowerCase()}-color`));
  const viewport = { width: win.innerWidth, height: win.innerHeight };
  const all = parseShadows(cs.boxShadow);
  const shadows = all ? all.filter((s) => !isFill(s, viewport)) : null;
  const fills = all ? all.filter((s) => isFill(s, viewport)) : null;
  return {
    box: { left: r.left, top: r.top, width: r.width, height: r.height },
    radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(radius),
    border: sides.map((s) => (drawn ? px(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) : 0)),
    colors: colorText.map(parseColor),
    colorText,
    style: drawn ? style : 'none',
    shadows,
    shadowText: shadows ? shadowText(shadows) : 'none',
    // (Not read: the card keeps its shadows as drawn, the frame none of its own.)
    fillText: fills ? shadowText(fills) : String(cs.boxShadow || 'none'),
  };
}

/** The page card and what the theme draws exactly on it (Arcadia's and Material's `.card-edge`, the card's shadow):
 *  its siblings laid out at its box. The card first. */
export function cardParts(page: Element): HTMLElement[] {
  const r = page.getBoundingClientRect();
  const same = (el: Element) => {
    const b = el.getBoundingClientRect();
    return Math.abs(b.left - r.left) < 0.5 && Math.abs(b.top - r.top) < 0.5 && Math.abs(b.width - r.width) < 0.5 && Math.abs(b.height - r.height) < 0.5;
  };
  const siblings = [...(page.parentElement?.children ?? [])].filter((el) => el !== page && same(el));
  return [page, ...siblings].filter((el): el is HTMLElement => 'style' in el);
}
/** The card's look from its parts (each `readCard`'s, the card's first): its box and fill the card's, its border the first
 *  part's that draws one, its shadows all of theirs (null: one not read). Null: the card has no box. */
export function lookOf(looks: (CardLook | null)[]): CardLook | null {
  const card = looks[0];
  if (!card) return null;
  const parts = looks.filter((l): l is CardLook => !!l);
  const bordered = parts.find((l) => l.style !== 'none') ?? card;
  const shadows = parts.every((l) => l.shadows) ? parts.flatMap((l) => l.shadows ?? []) : null;
  return {
    ...card,
    border: bordered.border, colors: bordered.colors, colorText: bordered.colorText, style: bordered.style,
    shadows, shadowText: shadows ? shadowText(shadows) : parts.map((l) => l.shadowText).filter((t) => t !== 'none').join(', ') || 'none',
  };
}

/** The card drawn without what the frame draws for it (its border's colour, its own shadows, its outline), its size and
 *  its fill kept: the theme's layout never moves. Gives back the way to undo it (its inline values as they were). */
export function quietCard(el: HTMLElement, look: CardLook): () => void {
  const props = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'box-shadow', 'outline-color', 'transition'];
  const had = props.map((p) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)] as const);
  const attr = el.hasAttribute('style');
  for (const p of props.slice(0, 4)) el.style.setProperty(p, 'transparent', 'important');
  el.style.setProperty('box-shadow', look.fillText, 'important');
  el.style.setProperty('outline-color', 'transparent', 'important');
  // (A theme's own transition of them, its shadow's: none, or the card would fade while it's pictured.)
  el.style.setProperty('transition', 'none', 'important');
  const put = ([p, v, prio]: readonly [string, string, string]) => { if (v) el.style.setProperty(p, v, prio); else el.style.removeProperty(p); };
  // (Back with no transition, read so it's taken, then its own transition: the theme's never runs on our way back, its
  // shadow fading in after our frame has gone.)
  return () => {
    for (const h of had) if (h[0] !== 'transition') put(h);
    void el.ownerDocument.defaultView?.getComputedStyle(el).boxShadow;
    for (const h of had) if (h[0] === 'transition') put(h);
    // (No style attribute before: none after, not an empty one.)
    if (!attr && el.getAttribute('style') === '') el.removeAttribute('style');
  };
}

/** What the new theme draws in its card besides the card itself: Margin's own pages there (the launcher's and Settings'
 *  slot, the page loader, a theme's layer over the page, the quiet loader, the restore note). Those are elements beside
 *  the card or beside an element it's in (to the theme's root, `cardHosts`), positioned (absolute or fixed), inside its box (each edge at most `FOLLOW_INSET` in from the card's), at
 *  least half its size. Each frame of the motion (`move`), one is laid out at the card in between, its own insets from
 *  the card kept, as a hosted window is resized with the card. At the end (`undo`) it's as the theme draws it again
 *  (the card's own box by then: nothing moves). Before (2026-12-09, Tirth's recording, Settings shown, another
 *  theme to Arcadia and back), they were drawn at the new card from the start, under a picture cut at the card in between.
 *  The new card's part past the old one stayed hidden until the picture had gone (Settings' left edge cut off); the
 *  other way, the old card's page showed beside the new one. The card itself isn't moved: its box is the page's place,
 *  which the app is told each frame. The card's other siblings (the sidebar, the card itself with its fill shadow) are
 *  clipped out of the card in between meanwhile, Margin's own floating parts (`OVER_CARD`) excepted: only what's in the
 *  card shows there, never the new sidebar where the old card still is. */
export const FOLLOW_INSET = 40;
/** Margin's own parts of a theme that float over the card and stay whole while it moves (never cleared from it): its
 *  menus, notices, prompts, editor, toasts, preview, picker, palette, window controls. */
const OVER_CARD = 'm-menu,m-folder-card,m-picker,m-palette,m-notice,m-prompt,m-editor,m-toast,m-preview,m-window-controls,m-drag-region,m-page-picture,m-page-slow,m-page-restore,.palette-layer';
function readToolbar(page: HTMLElement) {
  const el = page.querySelector(':scope > m-page-toolbar');
  const win = page.ownerDocument.defaultView;
  if (!el || !win) return null;
  const rect = el.getBoundingClientRect();
  // A held bar belongs to the previous page. A staged one already has the
  // destination colours. In both cases keep live site tints free to change
  // during motion instead of painting over them with a sampled colour.
  if (el.hasAttribute('inert') || el.shadowRoot) return { rect, colors: null };
  const style = win.getComputedStyle(el);
  const background = parseColor(style.backgroundColor), color = parseColor(style.color);
  // Interpolating dark text into light while the surface does the reverse
  // makes both disappear into the same grey halfway through.
  const brightness = ([r, g, b]: Rgba) => 0.213 * r + 0.715 * g + 0.072 * b;
  const colors = background && color ? { background, color, dark: brightness(background) < brightness(color) } : null;
  return { rect, colors };
}

export function followCard(card: HTMLElement, look: CardLook, previousBar?: ReturnType<typeof readToolbar>) {
  const win = card.ownerDocument.defaultView;
  const bar = readToolbar(card);
  const from = previousBar?.colors, to = bar?.colors;
  const toolbarProps = ['--m-tools-inset', '--m-tools-height', '--m-tools-radius', '--m-tools-cut', '--m-tools-bg', '--m-tools-fg'];
  const savedTools = bar ? toolbarProps.map(k => [k, card.style.getPropertyValue(k), card.style.getPropertyPriority(k)] as const) : [];
  const c = look.box;
  const area = Math.max(0, c.width) * Math.max(0, c.height);
  const props = ['left', 'top', 'right', 'bottom', 'width', 'height', 'border-radius', 'transition'];
  type Follower = { el: HTMLElement, belowBar: boolean, attr: boolean, had: (readonly [string, string, string])[], at: number[], off: number[], rest: Box, last: string };
  type Cleared = { el: HTMLElement, attr: boolean, had: readonly [string, string], rest: Box, own: number[] | null, last: string };
  const list: Follower[] = [];
  const cleared: Cleared[] = [];
  // Every level from the card up to the theme's root: what's beside the card, and beside each element it's in, however
  // deep a theme puts its card (`<m-page>` in a wrapper of its own: its sidebar, a sibling of the wrapper, cleared too).
  const hosts = cardHosts(card);
  const besides = hosts.flatMap((host, i) => [...host.children].filter((el) => el !== (i === 0 ? card : hosts[i - 1])));
  for (const el of [card, ...besides]) {
    if (!win || !('style' in el)) continue;
    const h = el as HTMLElement;
    const r = el.getBoundingClientRect();
    // (`own`: the corners of its own shape, drawn even inside the card in between; null: none of it kept there.)
    const clear = (own: number[] | null) => {
      // (Not drawn: nothing to clear. Over the card by its nature (an open menu, the palette): left whole. Over the new
      // card where it is (a sidebar peeking over the page, a toast): left whole, it's drawn there anyway.)
      if (r.width <= 0 || r.height <= 0 || el.matches(OVER_CARD) || el.querySelector('[m-input="palette"]')) return;
      if (!own && Math.min(r.right, c.left + c.width) - Math.max(r.left, c.left) > 0.5 && Math.min(r.bottom, c.top + c.height) - Math.max(r.top, c.top) > 0.5) return;
      cleared.push({ el: h, attr: h.hasAttribute('style'), had: [h.style.getPropertyValue('clip-path'), h.style.getPropertyPriority('clip-path')] as const, rest: { left: r.left, top: r.top, width: r.width, height: r.height }, own, last: '' });
    };
    // (The card itself: its fill (a shadow past its edges) cleared, what's in its own rounded shape kept. Not its
    // square box: a theme's ground is that fill (every built-in theme's, `0 0 0 100vmax`), drawn in the box's corners
    // outside its rounded ones too, and those stood inside the card in between as the new card's corners, over the
    // page, until the card had moved (2026-12-11, Tirth: Arcadia to Liquid Glass, "border radius coming through").)
    if (el === card) { clear(look.radii); continue; }
    const cs = win.getComputedStyle(el);
    const off = [r.left - c.left, r.top - c.top, c.left + c.width - r.right, c.top + c.height - r.bottom];
    const at = [cs.left, cs.top, cs.right, cs.bottom].map((v) => parseFloat(v));
    const belowBar = !!bar && el.matches('m-launcher,m-page-loader:not([m-default])');
    const follows = (cs.position === 'absolute' || cs.position === 'fixed') && !off.some((o, i) =>
      o < -0.5 || o > FOLLOW_INSET + (i === 1 && belowBar ? bar.rect.height : 0))
      && r.width * r.height >= area / 2 && at.every(Number.isFinite);
    if (!follows) { clear(null); continue; }
    list.push({ el: h, belowBar, attr: h.hasAttribute('style'), had: props.map((p) => [p, h.style.getPropertyValue(p), h.style.getPropertyPriority(p)] as const), at, off, rest: { left: r.left, top: r.top, width: r.width, height: r.height }, last: '' });
  }
  // What each element the card is in draws itself in its ::before and ::after: a theme's ground over its whole window,
  // cut out at its own new card only (Pixel's dots, Liquid Glass's lights). Cleared from the card in between as
  // its other parts are (render.ts CARD_CUT_CSS: the clip path each is given, in its own box), or it's drawn over what's
  // in the card while the card is elsewhere than the new one (Tirth, 2026-12-10: Material to Pixel, Pixel's dots over the
  // left of the page before the card had moved).
  // (Each element the card is in, to the root: its own, set on it, so none takes an outer one's.)
  const hostsHad = hosts.map((host) => ({ host, attr: host.hasAttribute('style'), moving: host.hasAttribute('m-card-moving'), vars: (['before', 'after'] as const).map((p) => [`--m-card-cut-${p}`, host.style.getPropertyValue(`--m-card-cut-${p}`), host.style.getPropertyPriority(`--m-card-cut-${p}`)] as const) }));
  const pseudos = win ? hosts.flatMap((host) => (['before', 'after'] as const).map((p) => ({ host, name: `--m-card-cut-${p}`, at: pseudoBox(win, host, `::${p}`), last: '' }))) : [];
  for (const host of hosts) host.setAttribute('m-card-moving', '');
  const put = (el: HTMLElement, [p, v, prio]: readonly [string, string, string]) => { if (v) el.style.setProperty(p, v, prio); else el.style.removeProperty(p); };
  return {
    count: list.length,
    move(box: Box, radii: number[] = [0, 0, 0, 0], layout?: MotionLayout | null, progress = 1) {
      // The live toolbar is a child of the stationary layout reference, not one of
      // the siblings below. Anchor its bottom and both sides to the very same
      // rounded edges sent to the window server. Never feed this offset into layout.
      let seam = box.top;
      if (bar && layout) {
        const r = bar.rect;
        const { left, top, right } = layout.insets;
        const height = previousBar ? Math.round(previousBar.rect.height + (r.height - previousBar.rect.height) * progress) : r.height;
        const y = top - height;
        const end = layout.container.width - right;
        const tl = Math.max(0, radii[0] - (left - box.left));
        const tr = Math.max(0, radii[1] - (box.left + box.width - end));
        const s = card.style;
        s.setProperty('--m-tools-height', height + 'px');
        s.setProperty('--m-tools-inset', `${round2(y - r.top)}px ${round2(r.right - end)}px auto ${round2(left - r.left)}px`);
        s.setProperty('--m-tools-radius', `${round2(tl)}px ${round2(tr)}px 0 0`);
        s.setProperty('--m-tools-cut', `${round2(Math.max(0, box.top - y))}px`);
        if (from && to && from.dark === to.dark) {
          s.setProperty('--m-tools-bg', rgbaText(mixColor(from.background, to.background, progress)));
          s.setProperty('--m-tools-fg', rgbaText(mixColor(from.color, to.color, progress)));
        }
        seam = Math.max(box.top, top);
      }
      for (const f of list) {
        const [ol, ot, or, ob] = f.off, r = f.rest;
        // (Where it goes: the card in between, its insets kept; its insets from where it is, in its own containing block.)
        const left = f.at[0] + (box.left + ol - r.left);
        const top = f.at[1] + ((f.belowBar && layout ? seam : box.top + ot) - r.top);
        const right = f.at[2] + ((r.left + r.width) - (box.left + box.width - or));
        const bottom = f.at[3] + ((r.top + r.height) - (box.top + box.height - ob));
        // (Its corners the card in between's, less its inset at each: they change as the card does, never the new
        // theme's from the start. Before, Material's 16 px from the first frame in a card still Pixel's square one: what
        // was between the two corners was nothing, black, until the card had moved (Tirth, 2026-12-10).)
        const corner = [Math.max(ol, ot), Math.max(or, ot), Math.max(or, ob), Math.max(ol, ob)].map((inset, i) => round2(Math.max(0, (radii[i] ?? 0) - Math.max(0, inset))));
        const key = `${round2(left)} ${round2(top)} ${round2(right)} ${round2(bottom)} ${corner.join(' ')}`;
        if (key === f.last) continue;
        f.last = key;
        const s = f.el.style;
        // (A theme's own transition of its place: none, or it would lag behind the card.)
        s.setProperty('transition', 'none', 'important');
        s.setProperty('left', `${round2(left)}px`, 'important');
        s.setProperty('top', `${round2(top)}px`, 'important');
        s.setProperty('right', `${round2(right)}px`, 'important');
        s.setProperty('bottom', `${round2(bottom)}px`, 'important');
        s.setProperty('width', 'auto', 'important');
        s.setProperty('height', 'auto', 'important');
        s.setProperty('border-radius', corner.map((v) => `${v}px`).join(' '), 'important');
      }
      // The rest of the theme cleared from the card in between: only the card's own (a hosted window, the page in it)
      // shows there. (Its sidebar was drawn in the card's place while that was where the old card was: another theme's
      // fields over the hosted window's edge, 2026-12-09.)
      for (const k of cleared) {
        // The card's fill must clear the content. Cutting the toolbar out with it
        // would hide the part that extends beyond the destination card.
        const path = k.el === card && seam > box.top
          ? holePath({ ...box, top: seam, height: box.height - (seam - box.top) }, [0, 0, radii[2], radii[3]], k.rest, k.own)
          : holePath(box, radii, k.rest, k.own);
        if (path === k.last) continue;
        k.last = path;
        k.el.style.setProperty('clip-path', path, 'important');
      }
      for (const q of pseudos) {
        const path = holePath(box, radii, q.at);
        if (path === q.last) continue;
        q.last = path;
        q.host.style.setProperty(q.name, path);
      }
    },
    undo() {
      for (const v of savedTools) put(card, v);
      // (Its place back with no transition, read so it's taken, then its own transition.)
      for (const f of list) for (const h of f.had) if (h[0] !== 'transition') put(f.el, h);
      for (const f of list) void win?.getComputedStyle(f.el).left;
      for (const f of list) for (const h of f.had) if (h[0] === 'transition') put(f.el, h);
      for (const k of cleared) put(k.el, ['clip-path', ...k.had]);
      for (const h of hostsHad) {
        if (!h.moving) h.host.removeAttribute('m-card-moving');
        for (const v of h.vars) put(h.host, v);
        if (!h.attr && h.host.getAttribute('style') === '') h.host.removeAttribute('style');
      }
      hostsHad.length = 0;
      pseudos.length = 0;
      // (No style attribute before: none after, not an empty one.)
      for (const f of [...list, ...cleared]) if (!f.attr && f.el.getAttribute('style') === '') f.el.removeAttribute('style');
      list.length = 0;
      cleared.length = 0;
    },
  };
}
/** The elements a card is in, from its parent up to the theme's root (the one whose parent is the document's body, or
 *  that has none): what `followCard` clears at each level. */
export function cardHosts(card: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  const body = card.ownerDocument.body;
  for (let el = card.parentElement; el && el !== body && el !== card.ownerDocument.documentElement; el = el.parentElement) {
    out.push(el);
    if (el.parentElement === body) break;
  }
  return out;
}
/** Where an element's ::before or ::after (`which`) is in the viewport, as its own box for `holePath`: positioned
 *  (absolute: from the nearest positioned one of it and its ancestors, or the viewport; fixed: from the viewport) at its
 *  left and top, else at the element's content box. Its size as computed (0 where it's none). */
export function pseudoBox(win: Window, el: Element, which: '::before' | '::after'): Box {
  const cs = win.getComputedStyle(el, which);
  const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const size = { width: num(cs.width), height: num(cs.height) };
  if (cs.position === 'fixed') return { left: num(cs.left), top: num(cs.top), ...size };
  if (cs.position === 'absolute') {
    let cb: Element | null = el;
    while (cb && win.getComputedStyle(cb).position === 'static') cb = cb.parentElement;
    const o = cb ? cb.getBoundingClientRect() : { left: 0, top: 0 };
    const inner = cb ? [cb.clientLeft, cb.clientTop] : [0, 0];
    return { left: o.left + inner[0] + num(cs.left), top: o.top + inner[1] + num(cs.top), ...size };
  }
  const r = el.getBoundingClientRect(), e = win.getComputedStyle(el);
  return { left: r.left + el.clientLeft + num(e.paddingLeft), top: r.top + el.clientTop + num(e.paddingTop), ...size };
}
/** A clip path, in an element's own box (`at`, where it is in the viewport), of everything but a box with its corners
 *  (top left, clockwise): the element drawn everywhere else, its shadows' reach included. With `own` (its own corners,
 *  top left, clockwise), its own rounded shape is drawn even inside that box (the card's fill cleared, not what's in
 *  it); never its box's corners outside those, where its fill is drawn. (Nonzero: the outside and its own shape wound
 *  one way, the box the other.) */
export function holePath(box: Box, radii: number[], at: Box, own: number[] | null = null): string {
  const far = 1e5;
  const x = round2(box.left - at.left), y = round2(box.top - at.top), w = round2(Math.max(0, box.width)), h = round2(Math.max(0, box.height));
  const lim = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((i) => round2(Math.min(lim, Math.max(0, radii[i] ?? 0))));
  // (Round the box the other way from the outside, its corners' arcs swept that way too.)
  const arc = (r: number, ex: number, ey: number) => (r > 0 ? `A${r} ${r} 0 0 0 ${round2(ex)} ${round2(ey)}` : `L${round2(ex)} ${round2(ey)}`);
  const hole = `M${round2(x + tl)} ${y}${arc(tl, x, y + tl)}L${x} ${round2(y + h - bl)}${arc(bl, x + bl, y + h)}L${round2(x + w - br)} ${round2(y + h)}${arc(br, x + w, y + h - br)}L${round2(x + w)} ${round2(y + tr)}${arc(tr, x + w - tr, y)}Z`;
  return `path(nonzero, "M${-far} ${-far}H${far}V${far}H${-far}Z${hole}${own ? shape(at.width, at.height, own) : ''}")`;
}
/** A w × h box from 0 0 with its corners (top left, clockwise; each at most half its shorter side, as CSS draws them),
 *  wound as the outside is in `holePath` (its arcs swept that way). */
function shape(width: number, height: number, radii: number[]): string {
  const w = round2(Math.max(0, width)), h = round2(Math.max(0, height));
  const lim = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((i) => round2(Math.min(lim, Math.max(0, radii[i] ?? 0))));
  const arc = (r: number, ex: number, ey: number) => (r > 0 ? `A${r} ${r} 0 0 1 ${round2(ex)} ${round2(ey)}` : `L${round2(ex)} ${round2(ey)}`);
  return `M${tl} 0H${round2(w - tr)}${arc(tr, w, tr)}V${round2(h - br)}${arc(br, round2(w - br), h)}H${bl}${arc(bl, 0, round2(h - bl))}V${tl}${arc(tl, tl, 0)}Z`;
}

/** The frame's id and name: overlay.html's rules for the view transition name it. */
export const FRAME_ID = 'm-theme-card';

/** Our frame, the card in between, drawn over both pictures (out of the theme's flow and its pointer): the card's
 *  border and shadows on a box of its own inside ours, ours grown by the shadows' reach (WebKit pictures an element
 *  with a view transition name in its border box alone, its shadows past it cut off). */
export function makeFrame(doc: Document): HTMLElement {
  const el = doc.createElement('div');
  el.id = FRAME_ID;
  el.setAttribute('aria-hidden', 'true');
  const card = doc.createElement('div');
  card.style.position = 'absolute';
  card.style.boxSizing = 'border-box';
  el.append(card);
  return el;
}
/** How far a look's own shadows reach past its box, at most (a blur's whole radius, a spread, an offset). */
export function shadowReach(look: CardLook): number {
  const list = look.shadows ?? parseShadows(look.shadowText) ?? [];
  const reach = list.filter((s) => !s.inset).map((s) => Math.max(Math.abs(s.x), Math.abs(s.y)) + Math.max(0, s.blur) + Math.max(0, s.spread));
  // (A look's shadows not read: room for a usual one.)
  return Math.ceil(Math.max(0, ...reach, look.shadows || list.length || look.shadowText === 'none' ? 0 : 32)) + 2;
}
export function drawFrame(el: HTMLElement, look: CardLook) {
  const m = shadowReach(look);
  const box = look.box;
  const s = el.style;
  s.left = `${round2(box.left - m)}px`;
  s.top = `${round2(box.top - m)}px`;
  s.width = `${round2(Math.max(0, box.width) + 2 * m)}px`;
  s.height = `${round2(Math.max(0, box.height) + 2 * m)}px`;
  const card = el.firstElementChild as HTMLElement | null;
  if (!card) return;
  const c = card.style;
  c.left = `${m}px`;
  c.top = `${m}px`;
  c.width = `${round2(Math.max(0, box.width))}px`;
  c.height = `${round2(Math.max(0, box.height))}px`;
  c.borderStyle = look.style === 'none' ? 'solid' : look.style;
  c.borderWidth = look.border.map((w) => `${round2(Math.max(0, w))}px`).join(' ');
  c.borderColor = look.style === 'none' ? 'transparent' : look.colorText.join(' ');
  c.borderRadius = look.radii.map((r) => `${round2(Math.max(0, r))}px`).join(' ');
  c.boxShadow = look.shadowText;
}

/**
 * The card's motion, one frame a display frame (`frame(look, p)`, the last with p = 1): from now until `CARD_MS` on, or
 * `finish()` (at once to the end: the window resized, another theme). `done` once it's at the end. Its own cap: a page
 * that gets no frames (its window off screen) ends `CARD_MS` + 500 ms on rather than never.
 */
export function cardMotion(win: Window, from: CardLook, to: CardLook, frame: (look: CardLook, p: number) => void): { done: Promise<void>, finish(): void } {
  let start = -1;
  let raf = 0;
  let over = false;
  let resolve!: () => void;
  const done = new Promise<void>((r) => { resolve = r; });
  const end = () => {
    if (over) return;
    over = true;
    if (raf) win.cancelAnimationFrame(raf);
    clearTimeout(cap);
    frame(to, 1);
    resolve();
  };
  const step = (now: number) => {
    raf = 0;
    if (over) return;
    if (start < 0) start = now;
    const p = cardProgress(now - start);
    if (p >= 1) return end();
    frame(mixLook(from, to, p), p);
    raf = win.requestAnimationFrame(step);
  };
  const cap = setTimeout(end, CARD_MS + 500);
  raf = win.requestAnimationFrame(step);
  return { done, finish: end };
}

// ---- the switch's run (app/shared/host/overlay.ts) ---------------------------------------------------------------------

/** The page's mark while a switch moves (overlay.html's rules are under it) and the variables they read. */
export const MOTION_ATTR = 'm-theme-motion';
const VARS = ['--m-theme-ms', '--m-theme-ease', '--m-theme-cut', '--m-theme-x', '--m-theme-y', '--m-theme-r0', '--m-theme-r1'];
function setVars(html: HTMLElement, vars: Record<string, string>) { for (const [k, v] of Object.entries(vars)) html.style.setProperty(k, v); }
/** The page marked for a switch's motion: its circle's time and curve (the circle itself once the new theme's drawn). */
export function motionBegins(html: HTMLElement) {
  html.setAttribute(MOTION_ATTR, '');
  setVars(html, { '--m-theme-ms': `${REVEAL_MS}ms`, '--m-theme-ease': REVEAL_EASE });
}
/** The circle set: from `to`'s centre (the new card; null: the window's), `from` the old card (null: `to`). */
export function circleAt(html: HTMLElement, from: Box | null, to: Box | null, viewport: { width: number, height: number }) {
  const centre = { left: viewport.width / 2, top: viewport.height / 2, width: 0, height: 0 };
  const c = revealCircle(from ?? to ?? centre, to ?? centre, viewport);
  setVars(html, { '--m-theme-x': `${c.x}px`, '--m-theme-y': `${c.y}px`, '--m-theme-r0': `${c.r0}px`, '--m-theme-r1': `${c.r1}px` });
}
/** The page's mark and variables gone. */
export function motionOver(html: HTMLElement) {
  html.removeAttribute(MOTION_ATTR);
  for (const k of VARS) html.style.removeProperty(k);
}
const PAIR = '::view-transition-image-pair(root)';

export type MoveHooks = {
  /** The new theme drawn (in the view transition's update); its card (null: none). */
  draw(): Promise<HTMLElement | null>,
  /** Its card drawn, before it's quieted (its own look still readable): false, not moved to (the circle alone). */
  drawn?(card: HTMLElement, from: CardLook, to: CardLook): boolean,
  /** The circle alone (no card to move to): what's waited for before it's shown. */
  unmoved?(): Promise<void>,
  /** One set of window edges for the toolbar, background and hosted page. */
  layout?(p: number): MotionLayout | null,
  /** Each frame of the card's (the first at 0, in the update; the last at 1), once it's drawn. */
  frame?(look: CardLook, p: number, layout?: MotionLayout | null): void,
  /** After the card's first frame (at 0), before it moves (and before the old picture starts to go): what's waited for
   *  (the first increase drawn under the old card, overlay.ts movingSwap). */
  settle?(): Promise<void>,
};
export type MoveRun = { finish(): void, done: Promise<{ moved: boolean, frames: number, drawnMs: number, picture: 'cover' | 'transition' | 'none' }> };
/** The app's picture of its page (Margin.app on the Mac: ThemeCover.swift, its page's `cover` message): put over the page
 *  as it is (true once it's there; 'none': the app has none now, nothing changed, and the switch is drawn without one,
 *  never with a view transition; false: the app gives none at all, a view transition instead), cut out at a box (the
 *  card; null: not cut), gone in a circle growing from a point once what's drawn under it is on screen (true once it
 *  has grown), gone (`end`). */
export type Cover = {
  show(): Promise<boolean | 'none'>,
  cut(box: (Box & { radii: number[] }) | null): void,
  /** The transition the next reveal takes the picture away with (ui/space-transitions.ts): 'circle', or an effect that
   *  takes the picture apart. Without: the circle. */
  pick?(): string,
  /** The picture gone in `style` (what `pick` chose; without, the cover picks), from the circle's centre. */
  reveal(circle: { x: number, y: number, r0: number, r1: number }, ms: number, style?: string): Promise<boolean>,
  /** Once the reveal asked last is under way: an effect when about half the picture has come apart (each effect's own
   *  moment, the app's), the circle as it starts. False: none running, or the cover gone first. */
  underway?(): Promise<boolean>,
  end(): void,
  /** The number of the picture asked for last (`show`): whoever ends one knows it's still theirs. */
  up?(): number,
};

/** The card handed over to our frame: its look read, the card quieted, the frame drawn at its look in the page (nothing
 *  changes on screen). Null: the card has no box. `undo`: the card as its theme draws it again (the frame stays). */
export function handOver(page: HTMLElement): { from: CardLook, frame: HTMLElement, undo(): void } | null {
  const parts = cardParts(page);
  const looks = parts.map(readCard);
  const from = lookOf(looks);
  if (!from) return null;
  const undos = parts.flatMap((el, i) => { const l = looks[i]; return l ? [quietCard(el, l)] : []; });
  const frame = makeFrame(page.ownerDocument);
  drawFrame(frame, from);
  page.ownerDocument.documentElement.append(frame);
  return { from, frame, undo: () => { for (const u of undos) u(); } };
}

/** The card's box and corners, as the app's cover cuts it out (`Cover.cut`). */
export function coverBox(look: CardLook): Box & { radii: number[] } {
  return { left: round2(look.box.left), top: round2(look.box.top), width: round2(look.box.width), height: round2(look.box.height), radii: look.radii.map(round2) };
}

/**
 * A switch with its card's motion (the header has how it's drawn): null when it can't be (no card box; neither the app's
 * cover nor view transitions), nothing changed. Before the old theme is pictured: its card's border and own shadows left
 * to our frame (drawn at its look: nothing changes on screen). Then the new theme drawn (`draw`), its card quieted the
 * same, the circle set at its centre; each display frame the card in between: the frame, the picture's cut, and `frame`.
 * At the end (`done`), or at once (`finish`): the frame gone, both cards as their themes draw them, the picture gone.
 * The old theme's picture: the app's cover when it gives one (`cover.show()` true); none when the app has none now
 * ('none'); else (no cover from the app at all) the document's view transition.
 */
export function moveCard(win: Window, page: HTMLElement, hooks: MoveHooks, cover: Cover | null = null): MoveRun | null {
  const doc = win.document;
  const html = doc.documentElement;
  const transitions = typeof (doc as any).startViewTransition === 'function';
  if (!cover && !transitions) return null;
  const handed = handOver(page);
  if (!handed) return null;
  const { from, frame } = handed;
  const previousBar = readToolbar(page);
  // (The old card as its theme draws it again, once: as the new theme is drawn, it's pictured by then; a card the new
  // theme kept, the same element, is read as the new theme draws it.)
  let oldBack = false;
  const undoOld = () => { if (!oldBack) { oldBack = true; handed.undo(); } };
  const viewport = () => ({ width: win.innerWidth, height: win.innerHeight });
  const began = win.performance.now();
  let to: CardLook | null = null;
  let circle: { x: number, y: number, r0: number, r1: number } | null = null;
  const undoNew: (() => void)[] = [];
  let motion: ReturnType<typeof cardMotion> | null = null;
  let over = false;
  // (`finish` wakes what's waited for before the card moves, `settle`: a swipe begun meanwhile ends the motion at once,
  // never two frames' turns later, each up to 100 ms on a page given no frames.)
  let wake!: () => void;
  const finished = new Promise<void>((r) => { wake = r; });
  const settled = () => Promise.race([hooks.settle!().catch(() => {}), finished]);
  let frames = 0;
  let drawnMs = 0;
  let cut: Animation | null = null;
  // Margin's own pages in the new card, laid out at the card in between each frame (`followCard`).
  let follow: ReturnType<typeof followCard> | null = null;
  // How the old theme is pictured: the app's cover, the view transition, or (neither came) not at all.
  let picture: 'cover' | 'transition' | 'none' = 'none';
  let transition: any = null;
  const say = (look: CardLook, p: number) => {
    drawFrame(frame, look);
    const layout = hooks.layout?.(p);
    follow?.move(look.box, look.radii, layout, p);
    if (picture === 'cover') cover?.cut(coverBox(look));
    else if (picture === 'transition') {
      const path = cutAt(look, viewport());
      if (cut) { try { (cut.effect as KeyframeEffect).setKeyframes([{ clipPath: path }, { clipPath: path }]); } catch { cut.cancel(); cut = null; } }
      if (!cut) html.style.setProperty('--m-theme-cut', path);
    }
    frames++;
    hooks.frame?.(look, p, layout);
  };
  // The new theme drawn, under the picture.
  const update = async () => {
    const card = await hooks.draw();
    drawnMs = Math.round(win.performance.now() - began);
    undoOld();
    const parts = card ? cardParts(card) : [];
    const looks = parts.map(readCard);
    const next = lookOf(looks);
    const centre = (box: Box | null) => {
      const c = { left: viewport().width / 2, top: viewport().height / 2, width: 0, height: 0 };
      return revealCircle(from.box, box ?? c, viewport());
    };
    if (!card || !next || hooks.drawn?.(card, from, next) === false) {
      frame.remove();
      circle = centre(next?.box ?? null);
      if (picture === 'cover') cover?.cut(null);
      else if (picture === 'transition') {
        html.style.removeProperty('--m-theme-cut');
        circleAt(html, from.box, next?.box ?? null, viewport());
      }
      await hooks.unmoved?.();
      return;
    }
    to = next;
    parts.forEach((el, i) => { const l = looks[i]; if (l) undoNew.push(quietCard(el, l)); });
    follow = followCard(card, next, previousBar);
    circle = centre(next.box);
    if (picture === 'transition') circleAt(html, from.box, next.box, viewport());
    say(from, 0);
  };
  // ('absent': the app gives no cover, a view transition instead; 'none': none now, drawn without a picture.)
  const viaCover = async (): Promise<'cover' | 'none' | 'absent'> => {
    const shown = await cover!.show().catch(() => 'none' as const);
    if (shown !== true) return shown === 'none' ? 'none' : 'absent';
    picture = 'cover';
    cover!.cut(coverBox(from));
    await update();
    // (Still at its first frame, the old picture whole around it: what the card waits for before it moves, `settle`.)
    if (!over && to && hooks.settle) await settled();
    const end = to as CardLook | null;
    const c = circle as { x: number, y: number, r0: number, r1: number } | null;
    if (!over && c) {
      // (The circle once what's drawn under the picture is on screen, the card moving meanwhile. An effect takes the
      // picture apart for longer (0.85 to 1.9 s), from the picture as it is: the card keeps its place, the picture's
      // own, until the effect is under way (about half the picture come apart), then moves to its new size, its move
      // over before the effect ends, the effect cut around it as it goes. Moved at once, it took its new size before
      // the picture had visibly begun to go, which then went on around the old sidebar; moved once it had all gone, the
      // new theme was shown around a card not yet in its place: 2026-12-09, Tirth.)
      const style = cover!.pick?.() ?? 'circle';
      const grown = cover!.reveal(c, revealDuration(style, fadeMs()), style).catch(() => false);
      if (end) {
        if (style !== 'circle' && cover!.underway) await Promise.race([cover!.underway().catch(() => false), finished]);
        motion = cardMotion(win, from, end, say);
        if (over) motion.finish();
        await motion.done;
      }
      // A replacement theme or swipe ends the cover. Its native callbacks
      // can be late or lost when a window closes during presentation.
      await Promise.race([grown, finished]);
    } else if (end) {
      say(end, 1);
    }
    return 'cover';
  };
  const viaTransition = async () => {
    picture = 'transition';
    motionBegins(html);
    setVars(html, { '--m-theme-cut': cutAt(from, viewport()) });
    transition = (doc as any).startViewTransition(update);
    await transition.updateCallbackDone.catch(() => {});
    const end = to as CardLook | null;
    if (end && !over) {
      // (From the transition's first frame: the circle's start. Skipped, or over meanwhile: at once to the end.)
      const started = await transition.ready.then(() => true, () => false);
      if (started && !over) {
        try {
          const path = cutAt(from, viewport());
          cut = html.animate([{ clipPath: path }, { clipPath: path }], { duration: REVEAL_MS, fill: 'both', pseudoElement: PAIR });
          // (An engine that doesn't take the pseudo-element would clip the page itself: the variable instead.)
          if ((cut.effect as KeyframeEffect | null)?.pseudoElement !== PAIR) { cut.cancel(); cut = null; }
        } catch { cut = null; }
      }
      if (started && !over && hooks.settle) await settled();
      motion = cardMotion(win, from, end, say);
      if (!started || over) motion.finish();
      await motion.done;
    }
    await transition.finished.catch(() => {});
  };
  const done = (async () => {
    try {
      const via = cover ? await viaCover() : 'absent';
      if (via === 'absent' && transitions) await viaTransition();
      // (No picture: the new theme drawn as it is, no motion.)
      else if (via !== 'cover') { picture = 'none'; frame.remove(); await update(); }
      return { moved: !!to && picture !== 'none', frames, drawnMs, picture };
    } finally {
      (cut as Animation | null)?.cancel();
      frame.remove();
      (follow as ReturnType<typeof followCard> | null)?.undo();
      for (const undo of undoNew) undo();
      // (Read again: set in the steps above.)
      if ((picture as string) === 'cover') cover?.end();
      motionOver(html);
      // (Never drawn: the old card as it was.)
      undoOld();
    }
  })();
  return {
    finish() {
      if (over) return;
      over = true;
      wake();
      (motion as ReturnType<typeof cardMotion> | null)?.finish();
      if (picture === 'cover') cover?.end();
      try { transition?.skipTransition?.(); } catch { /* over already */ }
    },
    done,
  };
}

