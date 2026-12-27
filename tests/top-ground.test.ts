// The strip of ground Margin.app draws above its window, beside the camera (app/shared/ui/top-ground.ts; a picture's part
// of it: ui/background.ts `pictureTop`): the page says its colours and textures, the app lays the textures over the colours.
// What a person sees there is worked out here from what's said, as the app draws it, and held against the window's own
// ground under it. The canvas is a stand-in that keeps what's drawn on it. (Which ground a page says, and when:
// tests/theme/hosted-ground.test.ts, in the browsers.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hexToRgb, lerp, type Rgb } from '../app/shared/ui/color.ts';
import { SAMPLES, layerAt, lookOf } from '../app/shared/ui/background-look.ts';
import { pictureTop } from '../app/shared/ui/background.ts';
import { groundAround, topColors, topTextures, type Ground } from '../app/shared/ui/top-ground.ts';
import { themeGround } from '../app/shared/ui/theme-grounds.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { backgroundOf } from '../extension/state/model.ts';
import type { SpaceBackground } from '../types/margin.d.ts';

const W = 1280, H = 800, ABOVE = 34, BELOW = 8;
const at = { w: W, h: H, above: ABOVE, below: BELOW };
const middle = (cols: number, rows: number, i: number) => ({ x: ((i % cols) + 0.5) / cols * W, y: -ABOVE + (Math.floor(i / cols) + 0.5) / rows * (ABOVE + BELOW) });
const off = (a: Rgb, b: Rgb) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) * 255;
const cell = ({ colors }: { colors: number[] }, i: number): Rgb => ({ r: colors[i * 3] / 255, g: colors[i * 3 + 1] / 255, b: colors[i * 3 + 2] / 255 });

// A page's document, as far as it's asked: canvases that keep each thing drawn, where it lands on them (`box`: left, top,
// right, bottom, in their own pixels).
type Drawn = { what: any, box: number[], over?: boolean };
function page() {
  const canvases: { width: number, height: number, drawn: Drawn[] }[] = [];
  const createElement = () => {
    const canvas = { width: 300, height: 150, drawn: [] as Drawn[], getContext: () => ctx, toDataURL: (type: string) => `data:${type};base64,${canvases.length}` };
    canvases.push(canvas);
    let sx = 1, sy = 1, tx = 0, ty = 0, fill: any = '#000000';
    const box = (x: number, y: number, w: number, h: number) => [tx + sx * x, ty + Math.min(sy * y, sy * (y + h)), tx + sx * (x + w), ty + Math.max(sy * y, sy * (y + h))];
    const ctx = {
      get fillStyle() { return fill; },
      set fillStyle(v: any) { if (v) fill = v; }, // (one a canvas can't read leaves it as it was: black)
      scale(x: number, y: number) { sx *= x; sy *= y; },
      translate(x: number, y: number) { tx += sx * x; ty += sy * y; },
      createRadialGradient: (...round: number[]) => { const stops: [number, string][] = []; return { round, stops, addColorStop: (o: number, c: string) => stops.push([o, c]) }; },
      createPattern: (img: any, repeat: string) => ({ img, repeat, from: [tx, ty] }),
      fillRect(x: number, y: number, w: number, h: number) { canvas.drawn.push({ what: fill, box: box(x, y, w, h) }); },
      drawImage(img: any, x: number, y: number, w: number, h: number) { canvas.drawn.push({ what: img, box: box(x, y, w, h), over: sy < 0 }); },
      getImageData: () => { const [r, g, b, a = 1] = (String(fill).match(/[\d.]+/g) ?? [0, 0, 0]).map(Number); return { data: [r, g, b, a * 255] }; },
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {}, beginPath() {}, arc() {}, ellipse() {}, fill() {},
    };
    return canvas;
  };
  return { doc: { createElement } as unknown as Document, canvases };
}

const bg = (v: Record<string, unknown>) => backgroundOf({ texture: 'grain', amount: 0, ...v }) as SpaceBackground;
const theme = (id: string, appearance: 'light' | 'dark' = 'light'): Ground => ({ ground: themeGround(id, '#3a7bd5', appearance)! });
const colours = (v: Record<string, unknown>, appearance: 'light' | 'dark' = 'light'): Ground => ({ look: lookOf(bg(v), appearance, { size: { width: W, height: H } }) });
// (A picture of one colour all over: `photos`, by its key.)
const photos: Record<string, Rgb> = { beach: { r: 0.9, g: 0.7, b: 0.2 }, night: { r: 0.05, g: 0.1, b: 0.4 } };
const picture = (key: string, v: Record<string, unknown>, appearance: 'light' | 'dark' = 'light'): Ground => ({
  look: lookOf(bg({ ...v, image: { id: '0'.repeat(64), fit: 'cover', focus: [0.5, 0.5] } }), appearance, { size: { width: W, height: H }, picture: Array(SAMPLES.cols * SAMPLES.rows).fill(photos[key]) }),
  picture: { key, url: `data:${key}` },
});

test('the ground above the window is the window\'s own carried on: a theme\'s, a space\'s colours, a picture under its colours; and halfway into the next space as the window is', () => {
  // The window's, as its layers lie there (ui/background.ts): a picture, its wash, the colours over it.
  const inWindow = (g: Ground, x: number, y: number): Rgb => {
    if ('ground' in g) return hexToRgb(g.ground.color)!;
    const { look } = g, layer = layerAt(look.colors, x, y, W, H);
    const base = g.picture ? lerp(photos[g.picture.key], look.underlay, look.wash) : look.underlay;
    return layer ? lerp(base, layer, look.alpha) : base;
  };
  const two = colours({ colors: ['#f7c7d3', '#3a7bd5'], intensity: 1 }), three = colours({ colors: ['#ff0000', '#00ff00', '#0000ff'], intensity: 0.5 }, 'dark');
  const beach = picture('beach', { colors: ['#3a7bd5'], intensity: 0.4 }), night = picture('night', { colors: ['#f7c7d3', '#ffd23f'], intensity: 0.9 }, 'dark');
  const bare = picture('beach', { colors: [], intensity: 0 });
  const slides: [string, Ground, Ground | null][] = [
    ['a theme\'s own', theme('arcadia'), null], ['a space\'s colours', two, null], ['a picture', beach, null], ['a picture with no colours', bare, null],
    ['a theme\'s to a space\'s colours', theme('material'), three], ['colours to colours', two, three], ['colours to a picture', two, night],
    ['a picture to a theme\'s', night, theme('arcadia')], ['a picture to another', beach, night], ['the same picture, other colours', beach, bare],
  ];
  for (const [name, now, next] of slides) for (const p of next ? [0, 0.25, 0.5, 0.9, 1] : [0]) {
    const said = topColors(now, next, p, at), over = topTextures(page().doc, now, next, p);
    assert.equal(said.colors.length, said.cols * said.rows * 3);
    for (let i = 0; i < said.cols * said.rows; i++) {
      const { x, y } = middle(said.cols, said.rows, i);
      const seen = over.filter((t) => t.side === 0).reduce((c, t) => lerp(c, photos[t.key], t.opacity), cell(said, i));
      const want = next ? lerp(inWindow(now, x, y), inWindow(next, x, y), p) : inWindow(now, x, y);
      assert.ok(off(seen, want) <= 1, `${name}, ${p} of the way: at ${Math.round(x)},${Math.round(y)} ${JSON.stringify(seen)}, the window's ${JSON.stringify(want)}`);
    }
  }
});

test('Liquid Glass\'s lights go on over the sidebar and end where the page card starts; on the right with the sidebar there; none with it hidden', () => {
  const glass = theme('liquid-glass') as { ground: { color: string } }, flat = hexToRgb(glass.ground.color)!, width = 240;
  const lit = (right: boolean) => topColors(glass as Ground, null, 0, { ...at, lights: { width, right } });
  const left = lit(false), right = lit(true), { cols, rows } = left;
  for (let i = 0; i < cols * rows; i++) {
    const { x } = middle(cols, rows, i);
    if (x > width) assert.ok(off(cell(left, i), flat) <= 0.5, `past the sidebar the plain ground, at ${x}`);
    else if (x < width / 2) assert.ok(off(cell(left, i), flat) > 8, `lit over the sidebar, at ${x}: ${off(cell(left, i), flat)}`);
    assert.ok(off(cell(right, i - (i % cols) + (cols - 1 - (i % cols))), cell(left, i)) <= 1, 'the other way round with the sidebar on the right');
  }
  const hidden = topColors(glass as Ground, null, 0, at);
  assert.ok(Array.from({ length: hidden.cols * hidden.rows }, (_, i) => off(cell(hidden, i), flat)).every((d) => d <= 0.5), 'the sidebar hidden: no lights');
});

test('the ground\'s texture goes on above the window: every theme\'s own, a space\'s as strong as in the window; one two spaces share is drawn once as they slide', () => {
  const { doc, canvases } = page();
  const said = (now: Ground, next: Ground | null = null, p = 0) => topTextures(doc, now, next, p).map(({ url, ...t }) => { assert.match(url, /^data:image\//); return t; });
  for (const id of PACKAGE_THEMES) for (const appearance of ['light', 'dark'] as const) {
    const g = theme(id, appearance) as { ground: { texture: string | null } };
    assert.equal(said(g as Ground).length, g.ground.texture ? 1 : 0, `${id} in ${appearance}: ${g.ground.texture}`);
  }
  // Neubrutalism's dots: 18 pt apart, 1.2 pt round, drawn twice as fine as shown.
  const before = canvases.length, [dots] = said(theme('neubrutalism')), tile = canvases.find((c) => c.width === 36)!;
  assert.deepEqual([dots.side, dots.opacity, tile.height, tile.drawn[0].box, tile.drawn[0].what.round], [18, 1, 36, [0, 0, 36, 36], [9, 9, 0, 9, 9, 1.2]]);
  assert.equal(canvases.length, before, 'drawn once and kept');
  // A space's own.
  const look = (texture: string, amount: number) => colours({ colors: ['#3a7bd5'], intensity: 1, texture, amount }) as { look: { texture: { opacity: number } } };
  for (const [texture, side] of [['grain', 120], ['sand', 120], ['denim', 120], ['tweed', 160], ['dots', 16], ['grid', 22]] as const) {
    const g = look(texture, 0.6);
    assert.deepEqual(said(g as unknown as Ground).map((t) => [t.side, t.opacity]), [[side, g.look.texture.opacity]], texture);
  }
  assert.deepEqual(said(look('grain', 0) as unknown as Ground), [], 'the dial at none');
  const some = look('grain', 0.2) as unknown as Ground, more = look('grain', 1) as unknown as Ground, other = look('tweed', 1) as unknown as Ground;
  const strengths = (now: Ground, next: Ground, p: number) => said(now, next, p).map((t) => [t.key, Math.round(t.opacity * 1000) / 1000]);
  const [[, a]] = strengths(some, some, 0), [[, b]] = strengths(more, more, 0);
  assert.deepEqual(strengths(some, more, 0.5), [['grain', (Number(a) + Number(b)) / 2]], 'the same one in both: once, between the two');
  assert.deepEqual(strengths(more, other, 0.25), [['grain', 0.75 * Number(b)], ['tweed', 0.25 * Number(b)]], 'another: this one going as that one comes');
  assert.deepEqual(strengths(more, other, 1).map(([key]) => key), ['tweed'], 'there: the next one\'s alone');
});

test('a theme Margin doesn\'t know: the colour it draws round its page card; nothing to read there: none, never black', () => {
  // Elements from the card up, each with its computed style. (One that isn't in the page any more has none: every value empty.)
  const around = (...styles: { boxShadow?: string, backgroundColor?: string }[]) => {
    const { doc } = page(), defaultView = { getComputedStyle: (el: any) => ({ boxShadow: 'none', backgroundColor: 'rgba(0, 0, 0, 0)', ...el.style }) };
    let parentElement: any = null;
    for (const style of [...styles].reverse()) parentElement = { style, parentElement, ownerDocument: Object.assign(doc, { defaultView }) };
    return groundAround(parentElement);
  };
  const soft = 'rgba(0, 0, 0, 0.3) 0px 4px 20px 0px', gone = { boxShadow: '', backgroundColor: '' };
  for (const [name, styles, want] of [
    ['its shadow spread over the window', [{ boxShadow: `${soft}, rgb(40, 50, 60) 0px 0px 0px 1512px` }, { backgroundColor: 'rgb(9, 9, 9)' }], '#28323c'],
    ['a soft shadow only: what is behind the card', [{ boxShadow: soft }, {}, { backgroundColor: 'rgb(255, 210, 63)' }], '#ffd23f'],
    ['a ring inside the card is no ground', [{ boxShadow: 'rgb(255, 0, 0) 0px 0px 0px 200px inset' }, { backgroundColor: 'rgb(1, 2, 3)' }], '#010203'],
    ['see-through, as a space slides in under it', [{}, { backgroundColor: 'rgba(255, 210, 63, 0.5)' }], null],
    ['a card no longer in the page', [gone, gone, gone], null],
    ['no card', [], null],
  ] as const) assert.equal(around(...styles), want, name);
});

test('a space\'s picture goes on above the window: turned over at its top edge where it ends there, on as it is where it doesn\'t, tiled on where it repeats', () => {
  const top = (size: [number, number], fit: 'cover' | 'contain' | 'tile', focus: [number, number] = [0.5, 0.5]) => {
    const { doc, canvases } = page(), img = { naturalWidth: size[0], naturalHeight: size[1] };
    assert.match(pictureTop(doc, img as HTMLImageElement, { fit, focus }, at, '#eeeeee') ?? '', /^data:image\/jpeg/);
    const [{ width, height, drawn: [under, ...drawn] }] = canvases, whole = [0, 0, 2 * W, 2 * (ABOVE + BELOW)];
    assert.deepEqual([width, height, under], [whole[2], whole[3], { what: '#eeeeee', box: whole }], 'as wide as the window, twice as fine, the space\'s own ground under it');
    return drawn.map(({ box, over, what }) => ({ box, over, tiled: what.repeat ? what.from : undefined }));
  };
  const edge = 2 * ABOVE; // (the window's top, in the canvas's pixels)
  assert.deepEqual(top([W, H], 'cover'), [
    { box: [0, edge, 2 * W, edge + 2 * H], over: false, tiled: undefined }, { box: [0, edge - 2 * H, 2 * W, edge], over: true, tiled: undefined },
  ], 'as large as the window: turned over above it, edge to edge');
  const tall = top([W, 2 * H], 'cover')[0];
  assert.ok(!tall.over && tall.box[1] <= 0, 'a taller one, the window showing its middle: the part above it is there');
  assert.equal(top([W, H / 2], 'contain').length, 1, 'one that starts lower: the ground alone over it, as in the window');
  assert.deepEqual(top([64, 64], 'tile'), [{ box: [0, 0, 2 * W, edge + 2 * BELOW], over: undefined, tiled: [0, edge] }], 'its tiles from the window\'s top left corner');
});
