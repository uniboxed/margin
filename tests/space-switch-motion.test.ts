// A switch to a space with another theme (app/shared/ui/space-switch-motion.ts): the card's spring, the two looks mixed
// (colours, shadows, corners, borders), the layout said to the app in between, the circle the new theme shows in, and
// both pictures' cut at the card. The page's side (the frame, the view transition) is tests/theme/space-switch-motion.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_MS, FADE_MS, QUICK_MS, REVEAL_MS, fadeMs, cardProgress, revealDuration, cutAt, holeOf, isFill, keptSize, lookOf, mixColor, mixLayout, mixLook, mixShadows, parseColor,
  parseShadows, revealCircle, sharedCard, shadowText, type CardLook, type MotionLayout,
} from '../app/shared/ui/space-switch-motion.ts';

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const VIEW = { width: 1512, height: 982 };

test('the card\'s spring: 0 at its start, never past the new card (no overshoot), 1 from CARD_MS on; the circle a little longer', () => {
  assert.equal(cardProgress(0), 0);
  assert.equal(cardProgress(-5), 0);
  assert.equal(cardProgress(Number.NaN), 0);
  assert.equal(cardProgress(CARD_MS), 1);
  assert.equal(cardProgress(CARD_MS + 1000), 1);
  let last = 0;
  for (let ms = 1; ms < CARD_MS; ms += 4) {
    const p = cardProgress(ms);
    assert.ok(p >= last - 1e-9 && p <= 1, `${ms} ms: ${p} after ${last}`);
    last = p;
  }
  assert.ok(cardProgress(CARD_MS - 1) > 0.99, `${cardProgress(CARD_MS - 1)}`);
  assert.ok(CARD_MS >= 180 && CARD_MS <= 250, `${CARD_MS}`);
  assert.ok(cardProgress(120) > 0.9);
  assert.equal(revealDuration('fade'), FADE_MS);
  assert.ok(FADE_MS >= 280 && FADE_MS <= 360, `long enough to be seen as one, no wait: ${FADE_MS}`);
  assert.deepEqual([fadeMs(10_000), fadeMs(12_000), fadeMs(15_900), fadeMs(20_000)], [FADE_MS, QUICK_MS, QUICK_MS, FADE_MS], 'half as long for one after the other');
  assert.equal(revealDuration('circle'), REVEAL_MS);
  assert.ok(REVEAL_MS <= 300 && REVEAL_MS > CARD_MS, `${REVEAL_MS} after ${CARD_MS}`);
});

test('colours: rgb(), rgba(), color(srgb …) and transparent read; another kind not (null); mixed premultiplied', () => {
  assert.deepEqual(parseColor('rgb(10, 20, 30)'), [10, 20, 30, 1]);
  assert.deepEqual(parseColor('rgba(10, 20, 30, 0.5)'), [10, 20, 30, 0.5]);
  assert.deepEqual(parseColor('rgb(10 20 30 / 25%)'), [10, 20, 30, 0.25]);
  assert.deepEqual(parseColor('color(srgb 1 0.5 0 / 0.4)'), [255, 127.5, 0, 0.4]);
  assert.deepEqual(parseColor('transparent'), [0, 0, 0, 0]);
  assert.equal(parseColor('oklch(0.7 0.1 200)'), null);
  assert.equal(parseColor('rgb(1, 2)'), null);
  assert.equal(parseColor(''), null);
  assert.deepEqual(parseColor('rgb(300, -4, 20, 2)'), [255, 0, 20, 1]);
  // (A colour fading in keeps its own hue: half way to clear red is red at half alpha, never a grey.)
  assert.deepEqual(mixColor([255, 0, 0, 1], [0, 0, 0, 0], 0.5), [255, 0, 0, 0.5]);
  assert.deepEqual(mixColor([0, 0, 0, 0], [0, 0, 0, 0], 0.3), [0, 0, 0, 0]);
  const m = mixColor([0, 0, 0, 1], [200, 100, 50, 1], 0.25);
  assert.ok(near(m[0], 50) && near(m[1], 25) && near(m[2], 12.5) && m[3] === 1, `${m}`);
});

test('shadows: as computed styles give them, each layer read; a fill (the theme\'s colour around the card) told apart', () => {
  assert.deepEqual(parseShadows('none'), []);
  assert.deepEqual(parseShadows(''), []);
  const nb = parseShadows('rgb(17, 17, 17) 6px 6px 0px 0px, rgb(240, 200, 80) 0px 0px 0px 1512px');
  assert.deepEqual(nb, [
    { inset: false, x: 6, y: 6, blur: 0, spread: 0, color: [17, 17, 17, 1] },
    { inset: false, x: 0, y: 0, blur: 0, spread: 1512, color: [240, 200, 80, 1] },
  ]);
  assert.deepEqual(parseShadows('rgba(0, 0, 0, 0.25) 0px 1px 7px'), [{ inset: false, x: 0, y: 1, blur: 7, spread: 0, color: [0, 0, 0, 0.25] }]);
  assert.deepEqual(parseShadows('inset 0px 0px 0px 1px rgba(255, 255, 255, 0.1)'), [{ inset: true, x: 0, y: 0, blur: 0, spread: 1, color: [255, 255, 255, 0.1] }]);
  assert.equal(parseShadows('oklch(0.5 0.1 20) 1px 1px'), null);
  assert.equal(parseShadows('rgb(0, 0, 0) 1em 1px'), null);
  assert.ok(nb && !isFill(nb[0], VIEW) && isFill(nb[1], VIEW));
  assert.ok(!isFill({ inset: true, x: 0, y: 0, blur: 0, spread: 2000, color: [0, 0, 0, 1] }, VIEW));
  assert.equal(shadowText([]), 'none');
  assert.equal(shadowText(nb!.slice(0, 1)), '6px 6px 0px 0px rgba(17, 17, 17, 1)');
  // Mixed layer by layer; one the other hasn't fades (its colour clear), an inset against an outer one isn't mixed.
  const mixed = mixShadows([{ inset: false, x: 6, y: 6, blur: 0, spread: 0, color: [17, 17, 17, 1] }], [], 0.5)!;
  assert.deepEqual(mixed, [{ inset: false, x: 6, y: 6, blur: 0, spread: 0, color: [17, 17, 17, 0.5] }]);
  assert.equal(mixShadows([{ inset: true, x: 0, y: 0, blur: 0, spread: 1, color: [0, 0, 0, 1] }], [{ inset: false, x: 0, y: 0, blur: 0, spread: 1, color: [0, 0, 0, 1] }], 0.5), null);
});

const look = (over: Partial<CardLook>): CardLook => ({
  box: { left: 0, top: 0, width: 100, height: 100 }, radii: [0, 0, 0, 0], border: [0, 0, 0, 0], colors: [null, null, null, null],
  colorText: ['', '', '', ''], style: 'none', shadows: [], shadowText: 'none', fillText: 'none', ...over,
});
// (Arcadia draws no border, but its sides' colours are read as any element's: currentColor, its text's white.)
const arcadia = look({
  box: { left: 270, top: 41, width: 1234, height: 933 }, radii: [10, 10, 10, 10],
  colors: Array(4).fill([238, 237, 255, 1]), colorText: Array(4).fill('rgb(238, 237, 255)'),
  shadows: [{ inset: false, x: 0, y: 1, blur: 7, spread: 0, color: [0, 0, 0, 0.25] }], shadowText: '0px 1px 7px 0px rgba(0, 0, 0, 0.25)',
  fillText: '0px 0px 0px 1512px rgba(30, 30, 30, 1)',
});
const neo = look({
  box: { left: 300, top: 60, width: 1190, height: 900 }, radii: [4, 4, 4, 4], border: [3, 3, 3, 3],
  colors: Array(4).fill([17, 17, 17, 1]), colorText: Array(4).fill('rgb(17, 17, 17)'), style: 'solid',
  shadows: [{ inset: false, x: 6, y: 6, blur: 0, spread: 0, color: [17, 17, 17, 1] }], shadowText: '6px 6px 0px 0px rgba(17, 17, 17, 1)',
  fillText: '0px 0px 0px 1512px rgba(240, 200, 80, 1)',
});

test('two looks mixed: box, corners and border widths in between, a border coming in keeps its colour fading in, its style the one drawn', () => {
  assert.deepEqual(mixLook(arcadia, neo, 0).box, arcadia.box);
  assert.deepEqual(mixLook(arcadia, neo, 1).box, neo.box);
  const half = mixLook(arcadia, neo, 0.5);
  // (In between, each edge at a whole point, as the hosted window moving with it can only be: 50.5 → 51, 967.)
  assert.deepEqual(half.box, { left: 285, top: 51, width: 1212, height: 916 });
  for (let t = 0.01; t < 1; t += 0.01) {
    const b = mixLook(arcadia, neo, t).box;
    assert.ok([b.left, b.top, b.left + b.width, b.top + b.height].every(Number.isInteger), `whole points at ${t}`);
  }
  // (At either end exactly its own, a fraction of a point kept.)
  const fine = { ...neo, box: { left: 300.5, top: 60.25, width: 1189.5, height: 900 } };
  assert.deepEqual(mixLook(arcadia, fine, 1).box, fine.box);
  assert.deepEqual(mixLook(fine, arcadia, 0).box, fine.box);
  assert.deepEqual(half.radii, [7, 7, 7, 7]);
  assert.deepEqual(half.border, [1.5, 1.5, 1.5, 1.5]);
  assert.equal(half.style, 'solid');
  // (Arcadia draws no border: the other's colour fades in, never Arcadia's own text colour mixed in.)
  assert.deepEqual(half.colorText, Array(4).fill('rgba(17, 17, 17, 0.5)'));
  assert.deepEqual(mixLook(arcadia, neo, 0.4).colorText, Array(4).fill('rgba(17, 17, 17, 0.4)'));
  assert.equal(half.shadowText, '3px 3.5px 3.5px 0px rgba(14, 14, 14, 0.63)');
  assert.equal(half.fillText, neo.fillText);
  assert.equal(mixLook(arcadia, neo, 0.49).fillText, arcadia.fillText);
  // A look whose shadows weren't read: its text steps half way.
  const unread = { ...neo, shadows: null, shadowText: 'oklch(0.5 0.1 20) 2px 2px' };
  assert.equal(mixLook(arcadia, unread, 0.3).shadowText, arcadia.shadowText);
  assert.equal(mixLook(arcadia, unread, 0.6).shadowText, unread.shadowText);
  // The other way: a border going keeps its own style and colour to the end, fading out.
  assert.equal(mixLook(neo, arcadia, 0.9).style, 'solid');
  for (const t of [0, 0.25, 0.5, 0.9, 0.99, 1]) {
    const going = mixLook(neo, arcadia, t);
    assert.deepEqual(going.colorText, Array(4).fill(`rgba(17, 17, 17, ${Math.round((1 - t) * 100) / 100})`), `going, at ${t}: the border's colour fading`);
    assert.ok(going.colorText.every((c) => !c.startsWith('rgba(238')), 'never the white Arcadia reads');
  }
  // One side drawn by both, one by neither: mixed, and clear.
  const top = look({ border: [2, 0, 0, 0], colors: [[255, 0, 0, 1], [9, 9, 9, 1], null, null], colorText: ['rgb(255, 0, 0)', 'rgb(9, 9, 9)', '', ''], style: 'solid' });
  const blue = look({ border: [2, 0, 0, 0], colors: [[0, 0, 255, 1], [9, 9, 9, 1], null, null], colorText: ['rgb(0, 0, 255)', 'rgb(9, 9, 9)', '', ''], style: 'solid' });
  const both = mixLook(top, blue, 0.5);
  assert.equal(both.colorText[0], 'rgba(128, 0, 128, 1)');
  assert.deepEqual(both.colorText.slice(1), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
  // A colour not read on a side only one draws: its own to half way, then clear (never the other's own colour).
  const unreadEdge = { ...neo, colors: [null, null, null, null], colorText: Array(4).fill('color(display-p3 0 0 0)') };
  assert.deepEqual(mixLook(unreadEdge, arcadia, 0.4).colorText, unreadEdge.colorText);
  assert.deepEqual(mixLook(unreadEdge, arcadia, 0.6).colorText, Array(4).fill('transparent'));
  assert.deepEqual(mixLook(arcadia, unreadEdge, 0.4).colorText, Array(4).fill('transparent'));
  assert.deepEqual(mixLook(arcadia, unreadEdge, 0.6).colorText, unreadEdge.colorText);
});

test('the card\'s parts as one look: the card\'s box and fill, the first border drawn, every part\'s shadows', () => {
  const edge = look({ box: arcadia.box, shadows: [{ inset: false, x: 0, y: 1, blur: 7, spread: 0, color: [0, 0, 0, 0.25] }], shadowText: 'x' });
  const card = look({ box: arcadia.box, radii: [10, 10, 10, 10], fillText: arcadia.fillText });
  const both = lookOf([card, edge])!;
  assert.deepEqual(both.box, arcadia.box);
  assert.equal(both.fillText, arcadia.fillText);
  assert.equal(both.shadowText, '0px 1px 7px 0px rgba(0, 0, 0, 0.25)');
  assert.equal(lookOf([null, edge]), null);
  assert.equal(lookOf([neo, null])!.style, 'solid');
  assert.equal(lookOf([card, { ...edge, style: 'solid', border: [2, 2, 2, 2] }])!.border.join(), '2,2,2,2');
  assert.equal(lookOf([card, { ...edge, shadows: null, shadowText: 'odd 1px' }])!.shadows, null);
});

const layout = (l: number, t: number, r: number, b: number, radius: number): MotionLayout => ({
  insets: { left: l, top: t, right: r, bottom: b }, radius, radii: [radius, radius, radius, radius],
  outer: { left: l - 1, top: t - 1, right: r - 1, bottom: b - 1, radius: radius + 1 }, container: { width: 1512, height: 982 },
});

test('the size the hosted window keeps while the card moves: the larger page area each way, never smaller than any frame\'s', () => {
  // (Pixel's card to Material's (seen 2026-12-10): it grows, left 280 → 246, right 10 → 3.)
  const a = layout(280, 41, 10, 8, 10), b = layout(246, 38, 3, 8, 16);
  assert.deepEqual(keptSize(a, b), { width: 1512 - 246 - 3, height: 982 - 38 - 8 });
  assert.deepEqual(keptSize(b, a), keptSize(a, b), 'the same either way');
  // (Wider one way, taller the other: each the larger.)
  const c = layout(200, 60, 10, 30, 0);
  assert.deepEqual(keptSize(a, c), { width: 1512 - 200 - 10, height: 982 - 41 - 8 });
  for (let t = 0; t <= 1; t += 0.05) {
    const m = mixLayout(a, c, t), k = keptSize(a, c)!;
    assert.ok(holeOf(m).width <= k.width + 1e-9 && holeOf(m).height <= k.height + 1e-9, `the card at ${t} within it`);
  }
  assert.equal(keptSize(layout(2000, 0, 0, 0, 0), layout(1600, 0, 0, 0, 0)), null, 'no page area either way: none');
});

test('the layout said in between: each inset and corner part way, the window\'s size the new one\'s; its hole the page area', () => {
  const a = layout(270, 41, 8, 8, 10), b = layout(303, 63, 22, 22, 1);
  assert.deepEqual(mixLayout(a, b, 0).insets, a.insets);
  assert.deepEqual(mixLayout(a, b, 1).insets, b.insets);
  const half = mixLayout(a, b, 0.5);
  // (Each edge at a whole point in between, the far ones rounded as the edges they make: 286.5 → 287.)
  assert.deepEqual(half.insets, { left: 287, top: 52, right: 15, bottom: 15 });
  const odd = mixLayout(layout(270, 41, 8, 8, 10), layout(271, 41, 9, 9, 10), 0.5);
  assert.deepEqual(odd.insets, { left: 271, top: 41, right: 8, bottom: 8 }, 'a half point: the left edge and the right edge both rounded up');
  for (let t = 0.01; t < 1; t += 0.01) {
    const m = mixLayout(a, b, t), look = mixLook({ ...arcadia, box: { left: 270, top: 41, width: 1512 - 270 - 8, height: 982 - 41 - 8 } }, { ...arcadia, box: { left: 303, top: 63, width: 1512 - 303 - 22, height: 982 - 63 - 22 } }, t);
    assert.deepEqual(holeOf(m), { ...look.box, radii: m.radii }, `the layout said is the card's box at ${t}`);
  }
  assert.equal(half.radius, 5.5);
  assert.deepEqual(half.radii, [5.5, 5.5, 5.5, 5.5]);
  assert.equal(half.outer.radius, 6.5);
  assert.deepEqual(half.container, b.container);
  assert.notEqual(half.container, b.container);
  assert.deepEqual(holeOf(half), { left: 287, top: 52, width: 1512 - 287 - 15, height: 982 - 52 - 15, radii: [5.5, 5.5, 5.5, 5.5] });
  assert.deepEqual(holeOf({ ...half, insets: { left: 2000, top: 0, right: 0, bottom: 0 } }).width, 0);
});

test('the circle: from the new card\'s centre, inside both cards at its start, past the window\'s farthest corner at its end', () => {
  const c = revealCircle(arcadia.box, neo.box, VIEW);
  assert.deepEqual([c.x, c.y], [300 + 1190 / 2, 60 + 900 / 2]);
  // (The biggest circle there inside the old card: its bottom edge the nearest, 974 - 510.)
  assert.equal(c.r0, 41 + 933 - (60 + 900 / 2));
  assert.equal(revealCircle(neo.box, neo.box, VIEW).r0, 450);
  assert.equal(revealCircle({ left: 0, top: 0, width: 100, height: 100 }, neo.box, VIEW).r0, 0, 'its centre outside the old card');
  const far = Math.max(Math.hypot(c.x, c.y), Math.hypot(VIEW.width - c.x, c.y), Math.hypot(c.x, VIEW.height - c.y), Math.hypot(VIEW.width - c.x, VIEW.height - c.y));
  assert.ok(c.r1 >= far + 2 && c.r1 < far + 4, `${c.r1} for ${far}`);
  assert.equal(revealCircle({ left: 0, top: 0, width: 0, height: 0 }, neo.box, VIEW).r0, 0);
});

test('both pictures\' cut: the window less the card\'s border box, evenodd, its corners rounded as the card\'s', () => {
  const cut = cutAt(neo, VIEW);
  assert.ok(cut.startsWith('path(evenodd, "M0 0H1512V982H0Z'), cut);
  assert.match(cut, /M304 60H1486A4 4 0 0 1 1490 64V956A4 4 0 0 1 1486 960H304A4 4 0 0 1 300 956V64A4 4 0 0 1 304 60Z"\)$/);
  assert.ok(!cutAt(look({ box: { left: 0, top: 0, width: 0, height: 10 } }), VIEW).includes('Z M'));
});

test('the circle alone cuts the old picture where both themes draw the card (never over the card): their overlap, the rounder corners', () => {
  const arcadia = { left: 250, top: 8, width: 1254, height: 933, radii: [12, 12, 12, 12] };
  const neo = { left: 280, top: 4, width: 1220, height: 933, radii: [0, 0, 0, 0] };
  assert.deepEqual(sharedCard(arcadia, neo), { left: 280, top: 8, width: 1220, height: 929, radii: [12, 12, 12, 12] });
  assert.deepEqual(sharedCard(neo, arcadia), sharedCard(arcadia, neo), 'either way round');
  assert.deepEqual(sharedCard(arcadia, arcadia), { ...arcadia });
  assert.equal(sharedCard(arcadia, { left: 0, top: 0, width: 200, height: 900 }), null, 'apart: no cut, the circle over everything');
  assert.deepEqual(sharedCard({ left: 0, top: 0, width: 10, height: 10 }, { left: 5, top: 5, width: 10, height: 10 })?.radii, [0, 0, 0, 0], 'no corners given: square');
});
