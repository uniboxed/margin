// A space's background, drawn by Margin under any theme (M2.9, docs/SPACE-BACKGROUNDS.md Part B §2). The theme keeps
// its own ground until the space shown has a background; then this layer is the ground, and the theme makes room for
// it (themes README, "A space's background").
//
// The layer: `<margin-background>`, in the container from the first time a background shows (before <body> in a
// document; after the theme's root in a shadow root, which stays its container's first element), fixed over the whole
// window, lowest of everything (z-index −2147483647: under every layer of the theme's, whatever its order), never
// taking the pointer, cut out of the page card's outer box (its rounded corners as drawn:
// `clip-path: path(evenodd, …)`), so the page shows through as it does through the theme's ground. In Margin.app's own
// window, cut at its holes instead (`holes`: where its hosted windows show through, each with its corners), so the page
// card's empty parts show the background too. Its content is in
// a closed shadow root and its host's style is pinned (`all: initial !important`, in its style attribute and from
// inside, `:host`), as ui/theme-preview.ts's bar: the theme's style sheet reaches every element of the overlay's
// document, never this. Whether it shows and its cut are set from inside too (a rule after the pin): an !important
// rule of the shadow tree's beats the host's own attribute, so the attribute can't carry them.
//
// What themes read: `--m-bg`, `--m-fg`, `--m-fg-2`, `--m-accent`, `--m-hover` and `--m-selected`, set on the container
// (the document's root element, or a shadow root's host) while a background shows (none otherwise), every value a plain
// colour ui/sanitize.ts checkCssValue passes; ui/runtime.ts puts `m-background` and `m-appearance` on the theme's root.
// Set in its style, never in a style sheet: a sheet's rules changed, WebKit works out every sheet's rules again (the
// theme's whole sheet), 5-16 ms at each space switch (2026-12-11, timed, as a swipe settled); a property set changes
// only what inherits it.
//
// A change of space with a background to another with one cross-fades (0.3 s; at once with reduced motion); the same
// space redrawn (an edit, a drag in the picker) changes in place. To or from none it's at once (the theme's own ground
// is above this layer: nothing to fade under).
//
// While a space slides in (a swipe, or a click's or key's switch with Arc's feel: ui/behaviors/swipe.ts), its background
// is drawn over the one shown as far as it has come (`blend`: its opacity the slide's progress, frame by frame), as Arc
// changes its colour with the slide (docs/ARC-SIDEBAR.md "The space's colour in a switch"); when it lands that set is
// the one shown (no cross-fade after it). From a space with none, it's drawn whole under the theme's ground, which
// gives way to it as far as it's come (the theme's, told by the root's `m-space-blend-background`: the runtime's
// blendSpace); to one with none, the theme's ground comes in over this layer the same way.
// Where Margin knows the theme's ground (ui/theme-grounds.ts) and the theme lets it go clear (`m-space-blend-drawn`), it's
// drawn here for the slide instead, a flat colour under the space coming in or over the one shown (`own`).
//
// A picture (M2.9 step 7): drawn where the host serves it (`picture`: Margin.app's `margin-app://app/background/<id>`;
// none in a browser's extension, which draws the background without it), as its fit and focus say (cover, contain,
// tile; `background-position` at the focus). It's loaded once per address, and a small copy of it laid out over the
// window as it's drawn (on the underlay) gives the samples the look reads its contrast against (`PictureSamples`);
// until then it's drawn as without, and `onChange` says when it's ready, to be drawn again.
//
// The sidebar out over the page (Tirth, 2026-11-25: a hidden sidebar brought out showed a flat colour, not the space's
// background with its grain): the layer is cut out where the page card is, and the panel floats there, over the page.
// The theme marks the panel `m-ground="float"`; while Margin's sidebar is hidden or out (`float`), a second copy of the
// layer is drawn inside it: the same parts, as large as the window and placed so they line up with the window's (its
// place in the window as laid out, its slide's translation taken off), under the panel's content (`z-index: -1`, the
// panel isolated), clipped to its corners, hidden with it. It moves with the panel, so its slide costs nothing more;
// it's placed again at each layout. A space sliding in (`blend`) is drawn over it as over the window's, the same
// progress, so the panel's colour changes with the slide too.
import { SAMPLES, appearanceOf, drawsBackdrop, groundAt, lookOf, underlayOf } from './background-look.ts';
import { artOf, artSvg, drawArt } from './ground-art.ts';
import type { Appearance, Backdrop, Look, PictureSamples } from './background-look.ts';
import { hexToRgb, lerp, rgbCss, rgbToHex, type Rgb } from './color.ts';
import { checkCssValue } from './sanitize.ts';
import { TILE_SIZE, tileUrl } from './textures.ts';
import type { TileTexture } from './textures.ts';
import type { SpaceBackground } from '../../../types/margin';
import type { CardGround, ThemeGround } from './theme-grounds.ts';

const TAG = 'margin-background';
// Over the whole window: in a shadow root, fixed; in a document (Margin's own page, app/shared/host/overlay.html, whose
// root never scrolls: html and body 100%, overflow hidden), absolute at inset 0, which is the window too. Fixed there
// cost two of the window's backing stores in WebKit (24 MB each at 1512 × 982 points on a Retina display): every
// `position: fixed` stacking context on screen gets a composited layer of its own (Web Inspector: "Element has
// “position: fixed” style"), and one under the root's content (z-index below everything) splits that content into a
// layer of its own above it (the root's foreground). Absolute, it's painted into the page's own tiles, under the rest;
// only its fades and a slide's blend are composited, while they run (`.set`'s transition, `blend`'s will-change).
const pinned = (position: 'fixed' | 'absolute') => `all:initial!important;position:${position}!important;inset:0!important;margin:0!important;padding:0!important;border:0!important;`
  + 'z-index:-2147483647!important;pointer-events:none!important;opacity:1!important;visibility:visible!important;overflow:hidden!important;'
  + 'transform:none!important;filter:none!important;contain:strict!important;';
const SETS_CSS = `.set{position:absolute;inset:0;opacity:1;transition:opacity .3s ease}
.set.entering{opacity:0}
.set>div{position:absolute;inset:0}
.texture{background-repeat:repeat}
@media (prefers-reduced-motion:reduce){.set{transition:none}}`;
const shadowCss = (position: 'fixed' | 'absolute') => `:host{${pinned(position)}}:host::before,:host::after{display:none!important;content:none!important}
${SETS_CSS}`;
// The copy in a panel out over the page: over its padding box, under its content, hidden when it is, its corners.
const FLOAT_PINNED = 'all:initial!important;display:block!important;position:absolute!important;inset:0!important;margin:0!important;padding:0!important;'
  + 'border:0!important;z-index:-1!important;pointer-events:none!important;opacity:1!important;visibility:inherit!important;overflow:hidden!important;'
  + 'border-radius:inherit!important;transform:none!important;filter:none!important;contain:strict!important;';
const FLOAT_CSS = `:host{${FLOAT_PINNED}}:host::before,:host::after{display:none!important;content:none!important}
.window{position:absolute}
${SETS_CSS}`;
const FADE_MS = 300;

/** The page card's outer box (its border's outer edge) in the window's pixels, and its corners' radii (top left, clockwise). */
export type PageBox = { left: number, top: number, width: number, height: number, radii: number[] };

export type BackgroundInput = {
  /** The space shown (a change of space cross-fades). */
  spaceId: string,
  background: Backdrop | null | undefined,
  /** The system's: dark appearance, more contrast, less motion. */
  systemDark: boolean,
  moreContrast: boolean,
  reducedMotion: boolean,
  /** Where the background's picture is served (the host's address for its id), or null: not drawn here. */
  picture?: string | null,
  /** A space sliding in with no background, drawn by another theme: that theme's ground (ui/theme-grounds.ts), drawn
   *  as a background would be (`blend`). */
  ground?: ThemeGround | null,
  /** The theme's ground is clear meanwhile, Margin drawing it: `ground` is this theme's own for the space sliding in, and `from`, for one shown
   *  with no background, the colour round the page card now. So a slide is one layer's opacity, nothing of the theme styled or painted anew. */
  own?: { from: string | null } | null,
};

// An address Margin made for a picture (its own scheme's, or a test's data: URL): nothing in it that ends a CSS string.
const PICTURE_URL = /^(margin-app:\/\/app\/background\/[0-9a-f]{64}(\?small)?|data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)$/;
/** How many cards past the window's edge are drawn in one go (`cards`). */
const CARDS_AT_ONCE = 4;

/** A picture's samples (`SAMPLES`), as it lies over a w × h window drawn so (its fit and focus), on the underlay. */
export function pictureSamples(doc: Document, img: HTMLImageElement, image: { fit: 'cover' | 'contain' | 'tile', focus: [number, number] }, w: number, h: number, underlay: string): PictureSamples | null {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih || w <= 0 || h <= 0) return null;
  const cw = 70, ch = Math.max(2, Math.round((70 * h) / w));
  const canvas = doc.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = underlay;
  g.fillRect(0, 0, cw, ch);
  if (image.fit === 'tile') {
    // (At its own size, the copy's pixels per the window's.)
    const tw = (iw * cw) / w, th = (ih * ch) / h;
    let n = 0;
    for (let y = 0; y < ch && n < 10_000; y += th) for (let x = 0; x < cw && n < 10_000; x += tw, n++) g.drawImage(img, x, y, tw, th);
  } else {
    // As CSS draws it: scaled to cover or to fit, and placed at the focus (`background-position` in percent). Against
    // the copy's own sides, not the window's scaled: its height is rounded, and a picture that just covers the window
    // would leave a sliver of underlay along an edge (the edge's samples then lighter than what's drawn).
    const scale = image.fit === 'cover' ? Math.max(cw / iw, ch / ih) : Math.min(cw / iw, ch / ih);
    const dw = iw * scale, dh = ih * scale;
    g.drawImage(img, (cw - dw) * image.focus[0], (ch - dh) * image.focus[1], dw, dh);
  }
  let data: Uint8ClampedArray;
  try { data = g.getImageData(0, 0, cw, ch).data; } catch { return null; } // (a picture from elsewhere: never drawn)
  const out: PictureSamples = [];
  for (let j = 0; j < SAMPLES.rows; j++) {
    for (let i = 0; i < SAMPLES.cols; i++) {
      // (Each sample the average of its 3 × 3 neighbourhood: a single pixel isn't what the eye sees there.)
      const cx = Math.round((i / (SAMPLES.cols - 1)) * (cw - 1)), cy = Math.round((j / (SAMPLES.rows - 1)) * (ch - 1));
      let r = 0, gr = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = Math.min(cw - 1, Math.max(0, cx + dx)), y = Math.min(ch - 1, Math.max(0, cy + dy));
        const o = (y * cw + x) * 4;
        r += data[o]; gr += data[o + 1]; b += data[o + 2]; n++;
      }
      out.push({ r: r / n / 255, g: gr / n / 255, b: b / n / 255 });
    }
  }
  return out;
}

/**
 * The picture `above` points over a w × h window and `below` into it, as it lies there, for the ground above Margin.app's
 * window (ui/top-ground.ts): a tiled one goes on, one that ends at the window's top is turned over there. Twice as fine.
 */
export function pictureTop(doc: Document, img: HTMLImageElement, image: { fit: 'cover' | 'contain' | 'tile', focus: [number, number] }, { w, h, above, below }: { w: number, h: number, above: number, below: number }, underlay: string): string | null {
  const iw = img.naturalWidth, ih = img.naturalHeight, canvas = doc.createElement('canvas');
  canvas.width = Math.round(w * 2);
  canvas.height = Math.round((above + below) * 2);
  const g = canvas.getContext('2d');
  if (!g || !iw || !ih) return null;
  g.scale(2, 2);
  g.translate(0, above);
  g.fillStyle = underlay;
  g.fillRect(0, -above, w, above + below);
  if (image.fit === 'tile') {
    g.fillStyle = g.createPattern(img, 'repeat') ?? underlay;
    g.fillRect(0, -above, w, above + below);
  } else {
    const scale = image.fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    const dw = iw * scale, dh = ih * scale, x = (w - dw) * image.focus[0], y = (h - dh) * image.focus[1];
    g.drawImage(img, x, y, dw, dh);
    if (y < 1) { g.translate(0, 2 * y); g.scale(1, -1); g.drawImage(img, x, y, dw, dh); }
  }
  try { return canvas.toDataURL('image/jpeg', 0.92); } catch { return null; }
}

/** The picture's CSS `background` as it's drawn (its fit and focus). */
export function pictureCss(url: string, image: { fit: 'cover' | 'contain' | 'tile', focus: [number, number] }): string {
  const at = `${Math.round(image.focus[0] * 1000) / 10}% ${Math.round(image.focus[1] * 1000) / 10}%`;
  if (image.fit === 'tile') return `url("${url}") 0 0 / auto repeat`;
  return `url("${url}") ${at} / ${image.fit} no-repeat`;
}

/** The page box's outside as an even-odd path over a w × h window: the whole window, and the box (its corners rounded) taken out. */
export function cutOut(w: number, h: number, box: PageBox | null): string {
  return cutOutAll(w, h, box ? [box] : []);
}

/**
 * The window less each box (each its corners rounded), as an even-odd path over a w × h window: Margin.app's holes, which
 * never overlap (the core's ground holes, `groundHoles`); a box with no size is left out.
 */
export function cutOutAll(w: number, h: number, boxes: readonly PageBox[]): string {
  const n = (v: number) => String(Math.round(v * 100) / 100);
  return `M0 0H${n(w)}V${n(h)}H0Z` + boxes.map(boxPath).join('');
}

/** A split pane's box as drawn (`<m-pane>`'s border box, in the window's pixels), its corners' radii, and whether its bar is above it. */
export type PaneCorners = PageBox & { tools: boolean };

/**
 * Margin.app's holes, each split pane's window's rounded where its pane is (`roundAtPanes`): the core rounds a hole's
 * corners only on the page card's corners (margin-core page/holes.rs `hole_radii`), so a pane's inner corners (where it
 * meets another pane) would be square. The theme rounds them in its ground (`--m-pane-ground`, a flat colour); while a
 * space's background shows, that colour is off (ui/render.ts) and the layer rounds them itself, so the background's
 * colour, grain and picture show there as in the gaps. A hole is a pane's when that pane covers most of it (a window
 * that lags a drag by a frame is still its pane's); each corner the core left square takes the pane's radius, but for
 * the upper ones under the pane's own bar (its card goes on up). A hole no pane covers keeps its corners: a preview's card,
 * in pieces round the panes under it. A piece's corner is square where the next piece of its pane goes on, or the card: only
 * a pane's own is round (specks of the background stood on the card's page, and at each piece's corner, 2026-12-24).
 */
export function roundAtPanes(holes: readonly PageBox[], panes: readonly PaneCorners[]): PageBox[] {
  if (!panes.length) return holes.map((h) => ({ ...h, radii: [...h.radii] }));
  const overlap = (a: PageBox, b: PageBox) => Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  const its = holes.map((h) => {
    const area = h.width * h.height;
    let best: PaneCorners | null = null;
    let most = 0;
    for (const p of panes) {
      const o = overlap(h, p);
      if (o > most) { most = o; best = p; }
    }
    // (One that reaches well into a second pane is no pane's window: a preview's card.)
    const into = panes.filter((p) => Math.min(h.left + h.width, p.left + p.width) - Math.max(h.left, p.left) > 40
      && Math.min(h.top + h.height, p.top + p.height) - Math.max(h.top, p.top) > 40).length;
    return best && area > 0 && most >= area / 2 && into < 2 ? best : null;
  });
  const open = (k: number, x: number, y: number) => holes.some((r, i) => i !== k && (!its[i] || its[i] === its[k])
    && x > r.left && x < r.left + r.width && y > r.top && y < r.top + r.height);
  return holes.map((h, k) => {
    const pane = its[k];
    if (!pane) return { ...h, radii: [...h.radii] };
    const radii = [0, 1, 2, 3].map((i) => {
      const own = h.radii?.[i] ?? 0;
      if (own > 0) return own;
      if (pane.tools && i < 2) return 0;
      const right = i === 1 || i === 2, foot = i > 1;
      const x = right ? h.left + h.width : h.left, y = foot ? h.top + h.height : h.top, dx = right ? 1 : -1, dy = foot ? 1 : -1;
      // (Where it goes on past that corner, along either edge: into another piece of this pane, or the card.)
      if (open(k, x + dx, y - dy) || open(k, x - dx, y + dy)) return 0;
      return Math.max(0, pane.radii[i] ?? 0);
    });
    return { ...h, radii };
  });
}

function boxPath(box: PageBox): string {
  const n = (v: number) => String(Math.round(v * 100) / 100);
  if (!(box.width > 0 && box.height > 0)) return '';
  const { left: x, top: y, width: bw, height: bh } = box;
  // Each radius at most half the box's shorter side (as CSS draws a border that can't fit its radii).
  const most = Math.min(bw, bh) / 2;
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((i) => Math.max(0, Math.min(most, box.radii?.[i] ?? 0)));
  const arc = (r: number, ex: number, ey: number) => (r > 0 ? `A${n(r)} ${n(r)} 0 0 1 ${n(ex)} ${n(ey)}` : `L${n(ex)} ${n(ey)}`);
  return `M${n(x + tl)} ${n(y)}H${n(x + bw - tr)}${arc(tr, x + bw, y + tr)}V${n(y + bh - br)}${arc(br, x + bw - br, y + bh)}H${n(x + bl)}${arc(bl, x, y + bh - bl)}V${n(y + tl)}${arc(tl, x + tl, y)}Z`;
}

/** The variables set on the container: Margin's names only, each value checked again (as theme settings are). */
export function backgroundVars(vars: Record<string, string> | null): [string, string][] {
  if (!vars) return [];
  return Object.entries(vars).filter(([k, v]) => /^--m-[a-z0-9-]+$/.test(k) && checkCssValue(v));
}


export function createBackground({ doc, container, onChange, panes }: {
  doc: Document, container: ShadowRoot | Document,
  /** A picture came (loaded, or failed): to be drawn again. */
  onChange?: () => void,
  /** A split's panes as drawn, their windows' holes rounded there (`roundAtPanes`); none: holes cut as said. */
  panes?: () => readonly PaneCorners[],
}) {
  const win = doc.defaultView!; // (a page that draws a theme has a window)
  // The element the variables are set on, and those set (each changed only where it differs).
  const varsOn = (container.nodeType === 9 ? doc.documentElement : (container as ShadowRoot).host) as HTMLElement;
  let varsSet = new Map<string, string>();
  function writeVars(list: [string, string][]) {
    const next = new Map(list);
    for (const k of varsSet.keys()) if (!next.has(k)) varsOn.style.removeProperty(k);
    for (const [k, v] of next) if (varsSet.get(k) !== v) varsOn.style.setProperty(k, v);
    varsSet = next;
  }
  const position = container.nodeType === 9 ? 'absolute' : 'fixed';
  const host = doc.createElement(TAG);
  host.setAttribute('aria-hidden', 'true');
  host.setAttribute('style', pinned(position));
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = doc.createElement('style');
  style.textContent = shadowCss(position);
  // (What changes: shown or not, and the cut; after the pin, so it wins over `all: initial`.)
  const state = doc.createElement('style');
  state.textContent = ':host{display:none!important}';
  shadow.append(style, state);
  let shown = false;
  let concealed = false;
  let cut = '';
  // (Put in its container the first time one shows: the runtime's first render has drawn the theme by then.)
  const attach = () => {
    if (host.isConnected) return;
    if (container.nodeType === 9) doc.documentElement.insertBefore(host, doc.body ?? null);
    else (container as ShadowRoot).append(host);
  };

  let look: Look | null = null;
  // A look's picture, as it's drawn over the window's top (`pictureTop`), made once and a few kept; null: none, or not loaded.
  type Pictured = { url: string, image: NonNullable<SpaceBackground['image']> } | null;
  let lookPicture: Pictured = null;
  const tops = new Map<string, string | null>();
  function topOf(l: Look | null, from: Pictured, above: number, below: number): { key: string, url: string } | null {
    const art = l?.art, pic = !art && l?.samples && from ? pictures.get(from.url) : null;
    const at = { w: win.innerWidth, h: win.innerHeight, above, below };
    if (art) {
      // (A theme's own drawing goes on above the window: the folds are drawn there too.)
      const key = JSON.stringify(['art', art.appearance, art.right, art.folds.map((f) => rgbToHex(f.light)), at]);
      if (!tops.has(key)) {
        const canvas = doc.createElement('canvas'), g = canvas.getContext('2d');
        canvas.width = Math.round(at.w * 2);
        canvas.height = Math.round((above + below) * 2);
        let url: string | null = null;
        if (g) { g.scale(2, 2); g.translate(0, above); drawArt(g, art, at.w, at.h, above, art.right); try { url = canvas.toDataURL('image/png'); } catch { /* none */ } }
        tops.set(key, url);
        if (tops.size > 4) tops.delete(tops.keys().next().value!);
      }
      const url = tops.get(key);
      return url ? { key, url } : null;
    }
    if (!pic || pic.state !== 'ready') return null;
    const underlay = rgbToHex(l!.underlay), key = JSON.stringify(['picture', from!.url, from!.image.fit, from!.image.focus, at, underlay]);
    if (!tops.has(key)) {
      tops.set(key, pictureTop(doc, pic.img, from!.image, at, underlay));
      if (tops.size > 4) tops.delete(tops.keys().next().value!);
    }
    const url = tops.get(key);
    return url ? { key, url } : null;
  }
  let lastKey = '';
  let revision = 0; // what's drawn: one more at each change (shown, changed, gone)
  let shownId: string | null = null;
  // The space the last `update` was for, a background or none (`shownId`: only one with a background).
  let updatedId: string | null = null;
  let box: PageBox | null = null;
  // Margin.app's holes (`holes`): where its hosted windows show through; the layer cut there only, so the page card's
  // empty parts show the background too. Null: none said (a browser's page, or before the first): the page card cut out.
  let holes: PageBox[] | null = null;
  let moving = false;
  let size = { width: 0, height: 0 };
  // Where the layer's sets are drawn: the window's (`main`), and the panel out over the page's copy (`float`).
  type Surface = { holder: ParentNode, current: HTMLElement | null };
  const main: Surface = { holder: shadow, current: null };
  let float: (Surface & { el: HTMLElement, host: HTMLElement, frame: HTMLElement, isolation: string }) | null = null;
  const surfaces = (): Surface[] => (float ? [main, float] : [main]);
  let pictureBgNow = 'none';
  const leaving = new Set<HTMLElement>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  // The pictures loaded (or loading, or failed), by address; the one drawn now.
  const pictures = new Map<string, { img: HTMLImageElement, state: 'loading' | 'ready' | 'failed' }>();
  let pictureUrl: string | null = null;
  // The samples read last, and what they were read from (a drag of the intensity or the colours leaves them as they are);
  // a few kept (the space shown's and the one sliding in).
  const sampled = new Map<string, PictureSamples | null>();
  let gone = false;
  // The cards' (small ones, `cards`): kept apart and all of them, for as long as there are cards. Among the few below, more
  // cards with a picture than those would each load again as the next came, for ever.
  const cardPictures: typeof pictures = new Map();
  function picture(url: string, kept = pictures) {
    let p = kept.get(url);
    // (The one used last kept last: the first is the one gone longest.)
    if (p) { kept.delete(url); kept.set(url, p); return p; }
    const img = new win.Image();
    p = { img, state: 'loading' };
    kept.set(url, p);
    const entry = p;
    img.decoding = 'async';
    img.onload = () => { entry.state = 'ready'; if (!gone) onChange?.(); };
    img.onerror = () => { entry.state = 'failed'; if (!gone) onChange?.(); };
    img.src = url;
    // (A few kept: the spaces' pictures switched between.)
    if (kept === pictures && pictures.size > 8) { const first = pictures.keys().next().value; if (first !== undefined && first !== url) pictures.delete(first); }
    return p;
  }

  /** A space's look as it's drawn now (its picture's samples once it's loaded), its picture's CSS and its appearance. */
  function lookFor(input: BackgroundInput, bg: Backdrop) {
    const appearance = appearanceOf(bg, input.systemDark);
    // The picture: where the host serves it, once it's loaded (its samples read as it lies over the window now).
    const url = bg.image && typeof input.picture === 'string' && PICTURE_URL.test(input.picture) ? input.picture : null;
    const pic = url ? picture(url) : null;
    const key = JSON.stringify([input.spaceId, bg, appearance, input.moreContrast, win.innerWidth, win.innerHeight, url, pic?.state ?? null]);
    return {
      appearance, url, pic, key,
      draw() {
        size = { width: win.innerWidth, height: win.innerHeight };
        let samples: PictureSamples | null = null;
        if (pic?.state === 'ready' && bg.image) {
          const underlay = rgbToHex(underlayOf(bg, appearance));
          const at = JSON.stringify([url, bg.image.fit, bg.image.focus, size.width, size.height, underlay]);
          if (!sampled.has(at)) {
            sampled.set(at, pictureSamples(doc, pic.img, bg.image, size.width, size.height, underlay));
            if (sampled.size > 4) sampled.delete(sampled.keys().next().value!);
          }
          samples = sampled.get(at) ?? null;
        }
        return { look: lookOf(bg, appearance, { moreContrast: input.moreContrast, size, picture: samples }), pictureBg: url && bg.image ? pictureCss(url, bg.image) : 'none' };
      },
    };
  }

  // Each space's own background in the theme's elements marked `m-ground="space"` (`cards`), by element.
  const cardGrounds = new Map<HTMLElement, { host: HTMLElement, set: HTMLElement, key: string, space: string | null, isolation: string }>();
  function written(el: HTMLElement, vars: Record<string, string>, dark: boolean | null) {
    for (const [k, v] of Object.entries(vars)) if (checkCssValue(v)) el.style.setProperty(k, v);
    if (dark !== null) el.style.colorScheme = dark ? 'dark' : 'light';
    el.setAttribute('m-grounded', '');
  }
  function letGoCard(el: HTMLElement, card: { host: HTMLElement, isolation: string }) {
    card.host.remove();
    el.style.isolation = card.isolation;
    el.style.removeProperty('color-scheme');
    for (const k of ['--m-bg', '--m-fg', '--m-fg-2', '--m-accent', '--m-hover', '--m-selected']) el.style.removeProperty(k);
    el.removeAttribute('m-grounded');
  }

  // The space sliding in, drawn over the one shown (`blend`): its set, and what it was drawn from.
  // (One set on each surface: the window's, and the panel's copy while the sidebar floats.)
  // (`vars`: its palette, `--m-bg` and the rest, for the theme to draw its copy in.)
  // (`ground`: another theme's ground, not a background: ui/theme-grounds.ts.)
  // (`look`: what it's drawn from, for the ground above Margin.app's window: ui/top-ground.ts.)
  // (`own`: this theme's ground drawn here too: the colour under the set, and the set's, each where it isn't a background.)
  type Own = { from: Rgb | null, to: Rgb | null, p: number, under: HTMLElement | null };
  let preview: { spaceId: string, sets: Map<object, HTMLElement>, key: string, vars: Record<string, string>, ground: boolean, own: Own | null, look: Look | null, picture: Pictured } | null = null;
  // Its opacity as the system plays it with the slide (`play`), over the one written frame by frame.
  let playing: Animation[] = [];
  function unplay() { for (const a of playing) a.cancel(); playing = []; }
  function dropPreview() {
    if (!preview) return;
    unplay();
    for (const set of preview.sets.values()) set.remove();
    preview.own?.under?.remove();
    preview = null;
    // (Drawn under the theme's ground with none shown: the layer hidden again.)
    if (!look) show(false);
  }

  function makeSet() {
    const set = doc.createElement('div');
    set.className = 'set';
    for (const part of ['underlay', 'picture', 'wash', 'colors', 'texture']) {
      const el = doc.createElement('div');
      el.className = part;
      set.append(el);
    }
    return set;
  }

  /** One flat colour: a layer with nothing painted in it (its colour is its own background, WebKit's to fill in). */
  function flatSet(color: string) {
    const set = doc.createElement('div');
    set.className = 'set';
    Object.assign(set.style, { backgroundColor: color, transition: 'none', willChange: 'opacity' });
    return set;
  }

  /** Writes a look into a set, each part only where it changed (a picker's drag redraws it every frame). */
  function paint(set: HTMLElement, l: Look, pictureBg: string) {
    const [underlay, pic, wash, colors, texture] = [...set.children] as HTMLElement[];
    const put = (el: HTMLElement, key: string, apply: () => void) => { if (el.dataset.k !== key) { el.dataset.k = key; apply(); } };
    put(underlay, rgbToHex(l.underlay), () => { underlay.style.background = rgbToHex(l.underlay); });
    put(pic, l.samples ? pictureBg : 'none', () => { pic.style.background = l.samples ? pictureBg : 'none'; });
    put(wash, `${rgbToHex(l.underlay)}|${l.samples ? l.wash : 0}`, () => { wash.style.background = rgbToHex(l.underlay); wash.style.opacity = String(l.samples ? l.wash : 0); });
    put(colors, l.art ? `art|${l.art.right}|${[l.art.base, ...l.art.folds.map((f) => f.light)].map(rgbToHex)}` : `${l.layer}|${l.alpha}`, () => {
      colors.replaceChildren();
      colors.style.background = l.art ? 'none' : l.layer;
      colors.style.opacity = l.art ? '1' : String(l.alpha);
      if (l.art) colors.innerHTML = artSvg(l.art, l.art.right);
    });
    const fg = l.vars['--m-fg'];
    const kind = l.texture.kind;
    put(texture, `${kind}|${l.texture.opacity}|${kind === 'dots' || kind === 'grid' ? fg : ''}`, () => {
      texture.style.opacity = String(l.texture.opacity);
      if (l.texture.opacity <= 0) { texture.style.background = 'none'; return; }
      if (kind === 'dots') texture.style.background = `radial-gradient(circle, ${fg} 1.15px, transparent 1.65px) 0 0 / 16px 16px`;
      else if (kind === 'grid') texture.style.background = `linear-gradient(${fg} 1px, transparent 1px) 0 0 / 22px 22px, linear-gradient(90deg, ${fg} 1px, transparent 1px) 0 0 / 22px 22px`;
      else {
        const url = tileUrl(doc, kind as TileTexture);
        texture.style.background = url ? `url("${url}") 0 0 / ${TILE_SIZE[kind as TileTexture]}px ${TILE_SIZE[kind as TileTexture]}px repeat` : 'none';
      }
    });
  }

  /** Another theme's ground written into a set: its colour under, and what it paints left of the page card (as wide as
   *  the card's left edge), or its drawing over the whole window. */
  function paintGround(set: HTMLElement, g: ThemeGround) {
    const [underlay, pic, wash, colors, texture] = [...set.children] as HTMLElement[];
    underlay.style.background = g.color;
    for (const el of [pic, wash]) { el.style.background = 'none'; el.style.opacity = '0'; }
    colors.style.background = g.under ?? 'none';
    colors.style.opacity = g.under || g.art ? '1' : '0';
    // (The sidebar on the right, more of the window right of the card than left of it: painted there, as the theme
    // draws them on its sidebar's side, turned round, ui/sidebar-side.ts.)
    const width = size.width || (doc.defaultView?.innerWidth ?? 0);
    const right = !!box && width - (box.left + box.width) > box.left + 0.5;
    colors.style.left = right && !g.art ? 'auto' : '';
    colors.style.right = g.art ? '' : right ? '0' : 'auto';
    colors.style.transform = right && !g.art ? 'scaleX(-1)' : '';
    colors.style.width = g.art ? '' : `${Math.max(0, Math.round(right ? width - (box!.left + box!.width) : box?.left ?? 0))}px`;
    colors.innerHTML = g.art ? artSvg(artOf(g.art, g.art.dark ? 'dark' : 'light'), right) : '';
    texture.style.background = 'none';
    texture.style.opacity = '0';
  }

  /** A look drawn on a surface: cross-faded from what it showed (a change of space), else in place. */
  function drawInto(sf: Surface, next: Look, pictureBg: string, fade: boolean) {
    if (fade && sf.current) {
      const old = sf.current;
      leaving.add(old);
      const set = makeSet();
      set.classList.add('entering');
      paint(set, next, pictureBg);
      sf.holder.append(set);
      sf.current = set;
      set.getBoundingClientRect(); // (its opacity 0 laid out first, so the change is a transition)
      set.classList.remove('entering');
      const t = setTimeout(() => { timers.delete(t); old.remove(); leaving.delete(old); }, FADE_MS + 50);
      timers.add(t);
    } else {
      if (!sf.current) { sf.current = makeSet(); sf.holder.append(sf.current); }
      paint(sf.current, next, pictureBg);
    }
  }

  /** The panel's copy lined up with the window's: the window's size, at the panel's place as laid out (its slide's
   *  translation taken off, its border's width added: the copy lies over its padding box). */
  function placeFloat() {
    if (!float) return;
    const el = float.el;
    const r = el.getBoundingClientRect();
    const m = /^matrix(3d)?\(([^)]+)\)$/.exec(win.getComputedStyle(el).transform);
    const v = m ? m[2].split(',').map(Number) : null;
    const tx = v ? (m![1] ? v[12] : v[4]) : 0, ty = v ? (m![1] ? v[13] : v[5]) : 0;
    const x = r.left - (Number.isFinite(tx) ? tx : 0) + el.clientLeft, y = r.top - (Number.isFinite(ty) ? ty : 0) + el.clientTop;
    const st = float.frame.style;
    st.left = `${Math.round(-x * 100) / 100}px`;
    st.top = `${Math.round(-y * 100) / 100}px`;
    st.width = `${win.innerWidth}px`;
    st.height = `${win.innerHeight}px`;
  }

  function writeState() {
    const text = shown ? `:host{display:block!important;clip-path:path(evenodd, "${cut}")!important${concealed ? ';opacity:0!important' : ''}}` : ':host{display:none!important}';
    if (state.textContent !== text) state.textContent = text;
  }

  function clip() {
    size = { width: win.innerWidth, height: win.innerHeight };
    const split = holes?.length && panes ? panes() : [];
    // (This theme's two colours go where its own ground does, all round the page card, but as that moves to another theme's place.)
    cut = holes && (moving || !(preview?.own?.from && preview.own.to)) ? cutOutAll(size.width, size.height, split.length ? roundAtPanes(holes, split) : holes) : cutOut(size.width, size.height, box);
    writeState();
  }

  function show(on: boolean) {
    if (on) attach();
    shown = on;
    writeState();
  }

  function clearLeaving() {
    for (const t of timers) clearTimeout(t);
    timers.clear();
    for (const el of leaving) el.remove();
    leaving.clear();
  }

  return {
    /**
     * The space shown and its background: drawn (or hidden: none, the theme's own). The appearance it's drawn in, or
     * null with none.
     */
    update(input: BackgroundInput): Appearance | null {
      // (A light or dark alone draws nothing: the space's appearance is the window's, Margin.app's web view's.)
      const bg = drawsBackdrop(input.background) ? input.background : null;
      const another = input.spaceId !== updatedId;
      updatedId = input.spaceId;
      if (!bg) {
        if (look) revision++;
        // (Another space shown: one sliding in goes; the same one drawn again mid-slide keeps it, under its ground. One on
        // another theme's ground that's landed keeps it till that theme is drawn: the runtime's `held`, which lets it go.)
        look = null;
        if (preview?.ground ? preview.spaceId !== input.spaceId && another : another || preview?.spaceId === input.spaceId) dropPreview();
        clearLeaving();
        for (const sf of surfaces()) { sf.current?.remove(); sf.current = null; }
        shownId = null;
        lastKey = '';
        show(!!preview);
        writeVars([]);
        return null;
      }
      const at = lookFor(input, bg);
      const { appearance, url } = at;
      pictureUrl = url;
      // (Called after every render: drawn again only when something it's drawn from changed.)
      if (look && at.key === lastKey) return appearance;
      lastKey = at.key;
      const { look: next, pictureBg } = at.draw();
      // The space that slid in, its sets drawn over this one (or under the theme's ground) already (`blend`): those are
      // the ones shown now, at once. (The same space drawn again mid-slide keeps the one sliding in.)
      const landed = !!preview && preview.spaceId === input.spaceId && shownId !== input.spaceId;
      if (preview && !landed && another) dropPreview();
      const fade = !landed && !!main.current && shownId !== null && shownId !== input.spaceId && !input.reducedMotion;
      if (landed) {
        clearLeaving();
        unplay();
        for (const sf of surfaces()) {
          const set = preview!.sets.get(sf);
          if (!set) { drawInto(sf, next, pictureBg, false); continue; }
          sf.current?.remove();
          sf.current = set;
          set.style.opacity = '';
          set.style.transition = '';
          set.style.willChange = '';
          paint(set, next, pictureBg);
        }
        preview!.own?.under?.remove();
        preview = null;
      } else {
        // (Another space shown at once: what was still fading out goes; the same space redrawn lets a fade finish.)
        if (!fade && shownId !== input.spaceId) clearLeaving();
        for (const sf of surfaces()) drawInto(sf, next, pictureBg, fade);
      }
      pictureBgNow = pictureBg;
      look = next;
      lookPicture = url && bg.image ? { url, image: bg.image } : null;
      revision++;
      shownId = input.spaceId;
      writeVars(backgroundVars(next.vars));
      clip();
      show(true);
      return appearance;
    },
    /**
     * The space sliding in (null: none) with a background drawn, `progress` (0 to 1) of the way: over the one shown,
     * that far (its opacity); with none shown, whole, under the theme's ground, which gives way to it as far as it's
     * come (the theme's). Its palette (`--m-bg` and the rest), or null when nothing's drawn (none sliding in, or one
     * with no background). The space it lands on takes that set (`update`); one that doesn't land goes with
     * `blend(null)`.
     */
    blend(input: BackgroundInput | null, progress: number): Record<string, string> | null {
      const bg = drawsBackdrop(input?.background) ? input!.background! : null;
      const ground = !bg && input?.ground ? input.ground : null;
      if (!input || (!bg && !ground) || input.spaceId === shownId) { dropPreview(); return null; }
      // (Another theme's ground: drawn as it is, its key what it's drawn from and where the page card's edge is.)
      const from = (!look && input.own?.from) || null, flat = !!input.own && !!ground;
      const at = bg ? lookFor(input, bg) : {
        key: JSON.stringify(['ground', input.spaceId, ground, from, Math.round(box?.left ?? 0), Math.round((box?.left ?? 0) + (box?.width ?? 0))]),
        draw: () => null,
      };
      if (!preview || preview.spaceId !== input.spaceId || preview.ground !== !!ground || !preview.own !== !input.own) {
        dropPreview();
        preview = { spaceId: input.spaceId, sets: new Map(), key: '', vars: {}, ground: !!ground, own: null, look: null, picture: null };
        if (input.own) {
          preview.own = { from: from ? hexToRgb(from) : null, to: ground ? hexToRgb(ground.color) : null, p: 0, under: from ? flatSet(from) : null };
          if (preview.own.under) main.holder.append(preview.own.under);
        }
      }
      const under = !look && !from;
      const on = input.own ? [main] : surfaces();
      // (A surface gone since (the sidebar docked mid-slide): its set went with it.)
      for (const [sf, set] of preview.sets) if (!on.includes(sf as Surface)) { set.remove(); preview.sets.delete(sf); }
      let drawn: ReturnType<typeof at.draw> | null = null;
      for (const sf of on) {
        let set = preview.sets.get(sf);
        const fresh = !set;
        if (!set) {
          set = flat ? flatSet(ground!.color) : makeSet();
          // (Its opacity is the slide's, frame by frame: never a transition of its own. A layer of its own while it
          // slides, so a frame changes only how it's composited, never the page's tiles under the sidebar. Under the
          // theme's ground, whole: nothing of it changes as it slides, the ground over it does.)
          set.style.transition = 'none';
          if (!under) set.style.willChange = 'opacity';
          sf.holder.append(set);
          preview.sets.set(sf, set);
        }
        if (fresh || preview.key !== at.key) {
          if (flat) { set.style.backgroundColor = ground!.color; continue; }
          if (ground) { paintGround(set, ground); continue; }
          drawn ??= at.draw();
          if (drawn) paint(set, drawn.look, drawn.pictureBg);
        }
      }
      if (ground) preview.vars = { ...ground.vars };
      else if (drawn) { preview.vars = { ...drawn.look.vars }; preview.look = drawn.look; preview.picture = bg?.image && 'url' in at && at.url ? { url: at.url, image: bg.image } : null; }
      preview.key = at.key;
      const p = under ? 1 : Math.round(Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0)) * 1000) / 1000;
      const will = under ? '' : 'opacity';
      for (const set of preview.sets.values()) {
        if (set.style.opacity !== String(p)) set.style.opacity = String(p);
        if (set.style.willChange !== will) set.style.willChange = will;
      }
      if (preview.own) preview.own.p = p;
      if (!shown) { clip(); show(true); }
      return preview.vars;
    },
    /** The space sliding in goes on to `to` (0 or 1) by itself, as the slide does: the system plays it, so its colour keeps to the slide
     *  while the page is busy (drawing the space's own theme, it stood still for five frames, then came on at once, 2026-12-29).
     *  `blend` writes on under it. Null: as that has it again. */
    play(run: { ms: number, easing: string, to: number } | null) {
      unplay();
      if (!run || !preview) return;
      for (const set of preview.sets.values()) {
        if (set.style.willChange !== 'opacity') continue; // (whole, under the theme's ground: that gives way to it)
        const { ms: duration, easing, to } = run;
        try { playing.push(set.animate([{ opacity: Number(set.style.opacity) }, { opacity: to }], { duration, easing, fill: 'both' })); } catch { /* frame by frame, then */ }
      }
    },
    /** Out of sight as it stays, or back (another drawing of the whole window over it: ui/next-space.ts). */
    conceal(on: boolean) {
      if (on === concealed) return;
      concealed = on;
      writeState();
    },
    /** Whether a space sliding in has its background drawn (`blend`). */
    sliding: () => !!preview,
    /** Whether it's the space `id` whose background is drawn sliding in. */
    slides: (id: string) => preview?.spaceId === id,
    // The toolbar can belong to the next Space before the sidebar does.
    // Use the palette we already drew, including any sampled picture.
    paletteFor: (id: string) => id === shownId ? look?.vars ?? null
      : preview?.spaceId === id && !preview.ground ? preview.vars : null,
    /** Whether a space sliding in has another theme's ground drawn (`blend` with `ground`). */
    groundSliding: () => !!preview?.ground && !preview.own,
    /** The picture of the background shown, still on its way from the host: done once it's drawn, or not to be had. Null: none is. */
    pictureComing(): Promise<void> | null {
      const p = pictureUrl ? pictures.get(pictureUrl) : null;
      if (p?.state !== 'loading') return null;
      return new Promise((done) => { for (const over of ['load', 'error']) p.img.addEventListener(over, () => done(), { once: true }); });
    },
    /**
     * Margin.app's holes, as it cuts them in its own ground (its `groundHoles`, in the window's pixels; [] none: the
     * whole window drawn), the layer cut there in place of the page card: around a window-mode app's window smaller than
     * the page area, and in an empty card, the space's background shows rather than Margin's flat ground colour; never
     * over a hosted window. Null: the page card cut out, as in a browser's page. `onItsWay`: at the card on its way to
     * another theme's place (ui/next-space.ts).
     */
    holes(list: readonly PageBox[] | null, onItsWay = false) {
      moving = onItsWay;
      holes = list ? list.map((b) => ({ ...b, radii: [...b.radii] })) : null;
      if (look || preview) clip();
    },
    /** Where the page card is (null: no page area: nothing cut out). */
    place(page: PageBox | null) {
      box = page;
      if (look || preview) clip();
      placeFloat();
    },
    /**
     * The panel out over the page that Margin's sidebar is drawn in while it's hidden or out (the theme's
     * `m-ground="float"`), the background drawn in it too; null: none (the sidebar docked, no background, no such
     * panel). The same panel again: nothing to do (placed again at each layout, `place`).
     */
    float(el: HTMLElement | null) {
      if (float && float.el === el && el.isConnected) return;
      if (float) {
        float.host.remove();
        float.el.style.isolation = float.isolation;
        preview?.sets.delete(float);
        float = null;
      }
      if (!el || !el.isConnected) return;
      const host = doc.createElement(TAG);
      host.setAttribute('aria-hidden', 'true');
      host.setAttribute('style', FLOAT_PINNED);
      const inner = host.attachShadow({ mode: 'closed' });
      const sheetEl = doc.createElement('style');
      sheetEl.textContent = FLOAT_CSS;
      const frame = doc.createElement('div');
      frame.className = 'window';
      inner.append(sheetEl, frame);
      // (Isolated, so its copy under the content stays inside it whatever the theme's stacking.)
      float = { el, host, frame, holder: frame, current: null, isolation: el.style.isolation };
      el.style.isolation = 'isolate';
      el.append(host);
      placeFloat();
      if (look) drawInto(float, look, pictureBgNow, false);
    },
    /**
     * Each space's own background drawn in an element of the theme's (`m-ground="space"`, its `data-space-id`: the
     * Library's Spaces cards, as Arc's draws each its space's colours and grain): the whole look laid out at the
     * element's own size (its gradient across the card, not the window), its texture, its picture once loaded, under
     * the element's content, clipped to its corners, the element isolated. None for a space with no background (the
     * theme's own colour there). Each drawn again only when its space's background, the appearance or its size
     * changed; elements no longer listed let go. `picture`: the host's address of its picture (Margin.app's).
     * One that's another space's now (the page area's, in a switch) cross-fades, as the window's does.
     * `ground`: its theme's own instead, for one with no background (ui/theme-grounds.ts cardGround). `scheme`: the element
     * is in the light or dark its ground is, whatever the window round it is. A page of many spaces opens with the ones in
     * the window drawn; those past its edge come a few at a time: true while some are left (call it again, a frame on).
     */
    cards(list: { el: HTMLElement, space?: string | null, background: Backdrop | null, picture: string | null, dark?: boolean, ground?: CardGround | null, scheme?: boolean }[], opts: { systemDark: boolean, moreContrast: boolean, reducedMotion?: boolean }) {
      const seen = new Set<HTMLElement>();
      // (Their sizes read together, before any is drawn: one after another, each was laid out anew.)
      const edge = win.innerWidth;
      const sizes = list.map(({ el, scheme }) => {
        const at = scheme && !cardGrounds.get(el)?.key ? el.getBoundingClientRect() : null;
        return { width: el.clientWidth, height: el.clientHeight, past: !!at && (at.right < 0 || at.left > edge) };
      });
      let fresh = 0, left = false;
      for (const [i, { el, space = null, background: bg, picture: pictureAddress, dark, ground = null, scheme }] of list.entries()) {
        const drawn = drawsBackdrop(bg);
        if (!drawn && !ground || !el.isConnected) continue;
        seen.add(el);
        let card = cardGrounds.get(el);
        if (!card?.key) {
          if (sizes[i].past && fresh >= CARDS_AT_ONCE) { left = true; continue; }
          fresh++;
        }
        if (!card) {
          const host = doc.createElement(TAG);
          host.setAttribute('aria-hidden', 'true');
          host.setAttribute('style', FLOAT_PINNED);
          const inner = host.attachShadow({ mode: 'closed' });
          const sheetEl = doc.createElement('style');
          sheetEl.textContent = FLOAT_CSS;
          const set = makeSet();
          inner.append(sheetEl, set);
          card = { host, set, key: '', space, isolation: el.style.isolation };
          el.style.isolation = 'isolate';
          el.append(host);
          cardGrounds.set(el, card);
        }
        const { width, height } = sizes[i];
        if (!(width > 0 && height > 0)) continue;
        if (!drawn) {
          const key = JSON.stringify(ground);
          if (card.key === key) continue;
          card.key = key;
          card.space = space;
          const [underlay, pic, wash, colors, texture] = [...card.set.children] as HTMLElement[];
          underlay.style.background = ground!.color;
          for (const layer of [pic, wash, texture]) { layer.style.background = 'none'; layer.style.opacity = '0'; }
          colors.replaceChildren();
          colors.style.background = ground!.paint ?? 'none';
          colors.style.opacity = '1';
          written(el, ground!.vars, scheme ? ground!.dark : null);
          continue;
        }
        const appearance = appearanceOf(bg, dark ?? opts.systemDark);
        const url = bg.image && typeof pictureAddress === 'string' && PICTURE_URL.test(pictureAddress) ? pictureAddress : null;
        const pic = url ? picture(url, scheme ? cardPictures : pictures) : null;
        const key = JSON.stringify([bg, appearance, opts.moreContrast, width, height, url, pic?.state ?? null]);
        if (card.key === key) continue;
        card.key = key;
        let samples: PictureSamples | null = null;
        if (pic?.state === 'ready' && bg.image) samples = pictureSamples(doc, pic.img, bg.image, width, height, rgbToHex(underlayOf(bg, appearance)));
        const l = lookOf(bg, appearance, { moreContrast: opts.moreContrast, quiet: scheme ? 0.75 : 0, size: { width, height }, picture: samples });
        if (card.space !== space) {
          card.space = space;
          if (!opts.reducedMotion) {
            const old = card.set, set = makeSet();
            set.classList.add('entering');
            old.after(set);
            card.set = set;
            setTimeout(() => old.remove(), FADE_MS + 50); // (not with the window's own: a slide that lands ends those)
          }
        }
        paint(card.set, l, url && bg.image ? pictureCss(url, bg.image) : 'none');
        if (card.set.classList.contains('entering')) { card.set.getBoundingClientRect(); card.set.classList.remove('entering'); }
        // (Its space's own text colours on it (light on a dark space), for the theme to read: `m-grounded`.)
        written(el, l.vars, scheme ? appearance === 'dark' : null);
      }
      for (const [el, card] of cardGrounds) {
        if (seen.has(el)) continue;
        letGoCard(el, card);
        cardGrounds.delete(el);
      }
      if (!list.some((c) => c.scheme)) cardPictures.clear();
      return left;
    },
    /** The ground's colour at a point of the window (`rgb(r, g, b)`: as Margin.app reads it), null while none shows. */
    colorAt(x: number, y: number): string | null {
      const w = win.innerWidth || size.width, h = win.innerHeight || size.height;
      const at = (l: Look | null | undefined) => (l ? groundAt(l, x, y, w, h) : null);
      const own = preview?.own, now = at(look) ?? own?.from, next = own && (at(preview!.look) ?? own.to);
      return now ? rgbCss(next ? lerp(now, next, own.p) : now) : null;
    },
    /** Whether a background shows. */
    active: () => !!look,
    /**
     * What's drawn: the space's shown, and the one's sliding in (null: none, or no background of its own); the page card's
     * top. (Their pictures reach all of `below`, wherever the card starts: the app lays each over its whole strip.)
     */
    looks: (above: number, below: number) => {
      const next = preview && !preview.ground ? preview.look : null;
      return { now: look, nowPicture: topOf(look, lookPicture, above, below), next, nextPicture: topOf(next, preview?.picture ?? null, above, below), top: box?.top ?? null };
    },
    /** One more each time what's drawn changes (shown, changed, gone). */
    revision: () => revision,
    /** What's drawn, read back from the layer itself (for the tests): shown, its cut, each set's parts, the variables. */
    drawn() {
      const read = (root: ParentNode) => [...root.querySelectorAll('.set')].map((set) => {
        const flat = set as HTMLElement;
        const [underlay = flat, pic = flat, wash = flat, colors = flat, texture = flat] = [...set.children] as HTMLElement[];
        return {
          entering: set.classList.contains('entering'), sliding: !!preview && [...preview.sets.values()].includes(set as HTMLElement), setOpacity: (set as HTMLElement).style.opacity,
          willChange: (set as HTMLElement).style.willChange,
          underlay: underlay.style.background || underlay.style.backgroundColor, picture: pic.style.background, wash: wash.style.opacity,
          colors: colors.style.background, opacity: colors.style.opacity,
          art: [...colors.querySelectorAll('linearGradient')].map((g) => g.firstElementChild!.getAttribute('stop-color')), // (a theme's drawing: its folds)
          texture: texture.style.background, textureOpacity: texture.style.opacity,
        };
      });
      const computed = win.getComputedStyle(host);
      // (The panel's copy: what it's in, where its window-sized frame lies, its sets.)
      const floated = float && float.host.isConnected
        ? { in: typeof float.el.className === 'string' ? float.el.className : '', left: float.frame.style.left, top: float.frame.style.top, width: float.frame.style.width, height: float.frame.style.height, sets: read(float.frame) }
        : null;
      const box = host.getBoundingClientRect();
      return { shown: host.isConnected && computed.display !== 'none', clip: computed.clipPath, position: computed.position, box: [box.left, box.top, box.width, box.height], sets: read(shadow), css: [...varsSet].map(([k, v]) => `${k}:${v}`).join(';'), picture: pictureUrl, pictureState: pictureUrl ? pictures.get(pictureUrl)?.state ?? null : null, float: floated };
    },
    destroy() {
      gone = true;
      pictures.clear();
      cardPictures.clear();
      sampled.clear();
      dropPreview();
      clearLeaving();
      host.remove();
      if (float) { float.host.remove(); float.el.style.isolation = float.isolation; float = null; }
      for (const [el, card] of cardGrounds) letGoCard(el, card);
      cardGrounds.clear();
      look = null;
      writeVars([]);
    },
  };
}
