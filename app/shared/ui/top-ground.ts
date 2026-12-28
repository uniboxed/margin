// The ground above Margin.app's window, beside a display's camera (the window on the Desktop as if full screen): a window of
// the app's own over the menu bar, which shows the page's ground carried on upward, so Margin reaches the display's top.
// The page says what's in it and the app draws it: a few of the ground's colours (they change slowly across it, so what's
// between them is blended), and its texture's tile, which starts at the window's top left corner here too. A few numbers
// as something changes, frame by frame while a space slides in, and nothing at rest.
//
// It lies over the window's first points too (`below`), faded out: the menu bar, out of sight under it, still throws its
// shadow there.
import { hexToRgb, lerp, type Rgb } from './color.ts';
import { groundAt, layerAt, type Look } from './background-look.ts';
import { TILE_SIZE, tileUrl, type TileTexture } from './textures.ts';
import type { ThemeGround } from './theme-grounds.ts';

/** One ground: a space's background as it's drawn, or a theme's own. */
export type Ground = { look: Look, picture?: { key: string, url: string } | null } | { ground: ThemeGround, under?: boolean };
// (`under`: another theme's, drawn whole under the one on screen as it slides in: its lights with it.)

/** Where a theme's soft lights are (Liquid Glass's): beside the page card, so wide, on the sidebar's side; none with it hidden. */
export type Lights = { width: number, right: boolean };

/** A texture over the colours: its tile's picture (`key` names it), its side in points (0: no tile, a picture as large as the strip), how strong it is (0 to 1). */
export type TopTexture = { key: string, url: string, side: number, opacity: number };

export type TopGround = {
  /** The colours, row by row from the top: red, green and blue of each, 0 to 255. */
  cols: number, rows: number, colors: number[],
  textures: TopTexture[],
};

export const TOP_GRID = Object.freeze({ cols: 48, rows: 3 });
// (Lights end within a hundred points: finer, or where they do shows.)
const LIT_COLS = 192;

/** A theme's lights over its colour (theme-grounds.ts `lights`), carried on over the window's top, faded toward the page card as it fades them; `k`: how strong. */
function lightsAt(css: string, at: Lights, w: number, h: number, k = 1): (x: number, y: number, under: Rgb) => Rgb {
  const each = [...css.matchAll(/radial-gradient\(([\d.]+)% ([\d.]+)% at ([\d.]+)% ([\d.]+)%, (#[0-9a-f]{6}) 0, transparent ([\d.]+)%\)/g)]
    .map((m) => ({ rx: +m[1], ry: +m[2], cx: +m[3], cy: +m[4], color: hexToRgb(m[5])!, end: +m[6] / 100 })).reverse(); // (the first painted last)
  return (x, y, under) => {
    const u = (at.right ? w - x : x) / at.width;
    if (u >= 1) return under;
    let c = under;
    for (const l of each) c = lerp(c, l.color, Math.max(0, 1 - Math.hypot((u * 100 - l.cx) / l.rx, ((y / h) * 100 - l.cy) / l.ry) / l.end));
    return lerp(under, c, k * Math.min(1, (1 - u) / 0.38));
  };
}

/** How much of a ground its colours are: all, but with a picture, which lies over them (`topTextures`) as strong as its wash and colours leave it. */
const share = (g: Ground) => ('look' in g && g.picture ? 1 - (1 - g.look.wash) * (1 - g.look.alpha) : 1);

/** The colours `above` points over a w × h window and `below` into it; `next` over `now` as far as `p`. */
export function topColors(now: Ground, next: Ground | null, p: number, { w, h, above, below, lights = null }: { w: number, h: number, above: number, below: number, lights?: Lights | null }): { cols: number, rows: number, colors: number[] } {
  const lit = (g: Ground | null) => (g && 'ground' in g && lights && lights.width > 0 ? g.ground.lights : null);
  const { rows } = TOP_GRID, cols = lit(now) || lit(next) ? LIT_COLS : TOP_GRID.cols;
  const read = (g: Ground): ((x: number, y: number) => Rgb) => {
    if ('look' in g) {
      const { look } = g, s = share(g);
      // (With its picture over them: its wash and its colours alone.)
      return g.picture && s > 0 ? (x, y) => lerp(look.underlay, layerAt(look.colors, x, y, w, h) ?? look.underlay, look.alpha / s) : (x, y) => groundAt(look, x, y, w, h);
    }
    const flat = hexToRgb(g.ground.color) ?? { r: 0, g: 0, b: 0 }, css = g.under ? lit(g) : null, over = css ? lightsAt(css, lights!, w, h) : null;
    return over ? (x, y) => over(x, y, flat) : () => flat;
  };
  const from = read(now), to = next && p > 0 ? read(next) : null;
  const t = Math.min(1, p), a0 = share(now) * (1 - t), b0 = next ? share(next) * t : 0, part = a0 + b0 > 0 ? b0 / (a0 + b0) : t;
  // (The theme's own lights over both grounds, this space's going as the other's come: as it draws them.)
  const glow = (g: Ground | null, k: number) => { const css = g && 'ground' in g && !g.under && k > 0 ? lit(g) : null; return css ? lightsAt(css, lights!, w, h, k) : null; };
  const going = glow(now, next ? 1 - t : 1), coming = glow(next, t);
  const out: number[] = [];
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      // (Each at the middle of its part: what's between two is blended, past the last ones it stays.)
      const x = ((i + 0.5) / cols) * w, y = -above + ((j + 0.5) / rows) * (above + below);
      const a = from(x, y);
      let c = to ? lerp(a, to(x, y), part) : a;
      if (going) c = going(x, y, c);
      if (coming) c = coming(x, y, c);
      out.push(byte(c.r), byte(c.g), byte(c.b));
    }
  }
  return { cols, rows, colors: out };
}

const solids = new Map<string, string | null>();
/** A computed colour (`rgb(…)`, `color(srgb …)`) as `#rrggbb`; null: see-through, or none (an element no longer in the page). */
function solid(doc: Document, css: string): string | null {
  if (!css) return null; // (a canvas would take it as black)
  if (solids.has(css)) return solids.get(css)!;
  const g = doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = css;
  g.fillRect(0, 0, 1, 1);
  const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data, out = a === 255 ? `#${[r, gr, b].map((v) => v.toString(16).padStart(2, '0')).join('')}` : null;
  if (solids.size > 200) solids.clear();
  solids.set(css, out);
  return out;
}
/** The colour a theme Margin doesn't know (an imported one) draws round its page card: the card's spread shadow's, as the themes README asks, else the nearest background behind it; null: neither, or see-through (a slide's). */
export function groundAround(card: Element | null | undefined): string | null {
  const doc = card?.ownerDocument, win = doc?.defaultView;
  if (!card || !doc || !win) return null;
  for (const m of win.getComputedStyle(card).boxShadow.matchAll(/([a-z]+\([^)]*\)|#[0-9a-f]{3,8}) \S+ \S+ \S+ ([\d.]+)px(?! inset)/gi)) if (Number(m[2]) >= 100) return solid(doc, m[1]);
  for (let up = card.parentElement; up; up = up.parentElement) { const c = solid(doc, win.getComputedStyle(up).backgroundColor); if (c) return c; }
  return null;
}

const drawn = new WeakMap<Document, Map<string, string>>();
/** A small tile drawn once and kept, twice as fine as it's shown. */
function drawnTile(doc: Document, key: string, side: number, draw: (ctx: CanvasRenderingContext2D) => void): string | null {
  let mine = drawn.get(doc);
  if (!mine) { mine = new Map(); drawn.set(doc, mine); }
  const kept = mine.get(key);
  if (kept) return kept;
  const canvas = doc.createElement('canvas');
  canvas.width = canvas.height = side * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(2, 2);
  draw(ctx);
  const url = canvas.toDataURL('image/png');
  mine.set(key, url);
  // (A colour picker's drag changes the dots' colour with every move: a few kept.)
  if (mine.size > 12) mine.delete(mine.keys().next().value!);
  return url;
}
/** A dot in the middle of each cell, solid to `solid` points and gone at `edge` (CSS `radial-gradient(color solid, transparent edge)`). */
const dot = (color: string, side: number, solid: number, edge: number) => (ctx: CanvasRenderingContext2D) => {
  const g = ctx.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, edge);
  g.addColorStop(0, color);
  g.addColorStop(solid / edge, color);
  g.addColorStop(1, 'transparent');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, side, side);
};

function textureOf(doc: Document, g: Ground): TopTexture | null {
  if ('ground' in g) {
    // (The themes' own are dots, or lines: theme-grounds.ts `dots`.)
    const lines = /^linear-gradient\((.+?) 1px, transparent 1px\) 0 0 \/ (\d+)px \2px, linear-gradient\(90deg, /.exec(g.ground.texture ?? '');
    if (lines) {
      const color = lines[1], cell = Number(lines[2]), name = `lines ${color} ${cell}`;
      const tile = drawnTile(doc, name, cell, (ctx) => { ctx.fillStyle = color; ctx.fillRect(0, 0, cell, 1); ctx.fillRect(0, 1, 1, cell - 1); });
      return tile ? { key: name, url: tile, side: cell, opacity: 1 } : null;
    }
    const m = /^radial-gradient\((.+) 1px, transparent ([\d.]+)px\) 0 0 \/ (\d+)px \3px$/.exec(g.ground.texture ?? '');
    if (!m) return null;
    const side = Number(m[3]), key = `dots ${m[1]} ${m[2]} ${side}`;
    const url = drawnTile(doc, key, side, dot(m[1], side, 1, Number(m[2])));
    return url ? { key, url, side, opacity: 1 } : null;
  }
  const { kind, opacity } = g.look.texture, fg = g.look.vars['--m-fg'];
  if (!(opacity > 0)) return null;
  if (kind === 'dots' || kind === 'grid') {
    const side = kind === 'dots' ? 16 : 22, key = `${kind} ${fg}`;
    const url = drawnTile(doc, key, side, kind === 'dots' ? dot(fg, side, 1.15, 1.65) : (ctx) => { ctx.fillStyle = fg; ctx.fillRect(0, 0, side, 1); ctx.fillRect(0, 1, 1, side - 1); });
    return url ? { key, url, side, opacity } : null;
  }
  const url = tileUrl(doc, kind as TileTexture);
  return url ? { key: kind, url, side: TILE_SIZE[kind as TileTexture], opacity } : null;
}

/** Its textures: `now`'s and `next`'s, each as strong as it is there (the same one once, in between). */
export function topTextures(doc: Document, now: Ground, next: Ground | null, p: number): TopTexture[] {
  const a = textureOf(doc, now), b = next && p > 0 ? textureOf(doc, next) : null;
  const t = next ? Math.min(1, Math.max(0, p)) : 0;
  // (Their pictures first, under the textures: each as strong as its wash and colours, and the slide, leave it.)
  const pictured = (g: Ground | null, k: number) => (g && 'look' in g && g.picture ? { ...g.picture, side: 0, opacity: (1 - share(g)) * k } : null);
  const under = pictured(now, 1 - t), on = pictured(next, t), out: TopTexture[] = [];
  if (under && on && under.key === on.key) out.push({ ...on, opacity: under.opacity + on.opacity });
  else {
    if (under && under.opacity > 0) out.push({ ...under, opacity: under.opacity / (1 - (on?.opacity ?? 0) || 1) });
    if (on && on.opacity > 0) out.push(on);
  }
  if (a && b && a.key === b.key) return [...out, { ...a, opacity: a.opacity + (b.opacity - a.opacity) * t }];
  if (a && t < 1) out.push({ ...a, opacity: a.opacity * (1 - t) });
  if (b) out.push({ ...b, opacity: b.opacity * t });
  return out;
}
