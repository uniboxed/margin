// The preview card out of the clicked link and back into it (app/shared/ui/card-motion.ts): Arc's Peek as measured on the
// real screen (docs/ARC-MOTION.md "The preview card (Arc's Peek)"): its spring, its uniform scale from the widths, its
// crop, its fade, as keyframes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_GONE_AT, CARD_NEAR, CARD_SPRING, cardAt, cardKeyframes, openProgress } from '../app/shared/ui/card-motion.ts';
import { springAt, springRest } from '../app/shared/ui/spring.ts';

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

test('Spring: from 0 at rest toward 1, its overshoot the damping ratio\'s, at rest in its time', () => {
  assert.equal(springAt(0.25, 0.9, 0), 0);
  assert.ok(near(springAt(0.25, 1, 2), 1, 1e-6) && near(springAt(0.25, 1.5, 3), 1, 1e-4));
  const peak = Math.max(...Array.from({ length: 600 }, (_, i) => springAt(0.25, 0.8, i / 1000)));
  assert.ok(near(peak - 1, Math.exp((-Math.PI * 0.8) / Math.sqrt(1 - 0.64)), 1e-3), `overshoot ${peak - 1}`);
  const rest = springRest(0.25, 0.9);
  assert.ok(rest > 0.2 && rest < 0.6, `${rest}`);
  for (let t = rest; t < 1.5; t += 0.01) assert.ok(Math.abs(1 - springAt(0.25, 0.9, t)) < 0.001, `at rest from ${rest} s (${t})`);
});

test('Card motion: Arc\'s Peek spring fits the frames measured on screen (the card\'s width, 60 fps, 2026-12-05)', () => {
  // (Arc 1.174.3, Shift+click on a 160 × 24 pt link, its card's width each frame as its progress from the link's to
  // its own; the open started 1471.0 ms into the recording: the fit's.)
  const frames: [number, number][] = [[1491.7, 0.100], [1508.3, 0.261], [1525.0, 0.431], [1541.7, 0.585], [1558.3, 0.710], [1575.0, 0.807],
    [1591.7, 0.879], [1608.3, 0.928], [1625.0, 0.961], [1641.7, 0.982], [1658.3, 0.993], [1675.0, 1.000], [1716.7, 1.005]];
  const errs = frames.map(([t, p]) => springAt(CARD_SPRING.response, CARD_SPRING.damping, (t - 1471.0) / 1000) - p);
  const rms = Math.sqrt(errs.reduce((a, e) => a + e * e, 0) / errs.length);
  assert.ok(rms < 0.005, `rms ${rms}`);
});

const card = { x: 200, y: 80, width: 1000, height: 800 };

test('Card motion: its first frame is the link\'s own box, its last its place; one scale (the widths), its centre carried, cropped from the bottom', () => {
  const wide = { x: 500, y: 600, width: 160, height: 24 };
  const at0 = cardAt(wide, card, 0);
  assert.ok(near(at0.scale, 0.16) && near(at0.x, 500) && near(at0.y, 600), JSON.stringify(at0));
  assert.ok(near(at0.scale * (card.height - at0.cut), 24), 'as tall as the link');
  assert.equal(at0.opacity, 0);
  const at1 = cardAt(wide, card, 1);
  assert.deepEqual([at1.scale, at1.x, at1.y, at1.cut, at1.opacity], [1, 200, 80, 0, 1]);
  const mid = cardAt(wide, card, 0.5);
  assert.ok(near(mid.scale, 0.58) && near(mid.x + (mid.scale * card.width) / 2, (580 + 700) / 2), 'centre halfway');
  assert.ok(mid.cut > 0 && near(card.height - mid.cut, (24 / 0.16 + 800) / 2), 'crop halfway between the link\'s and none');
  assert.ok(near(mid.opacity, 1 - 0.5 ** 3));
  // (A link taller than the card's shape: one scale, nothing cropped.)
  const square = cardAt({ x: 500, y: 600, width: 120, height: 120 }, card, 0);
  assert.equal(square.cut, 0);
  // (Past its place on the spring's overshoot: a touch bigger, still uncropped.)
  const over = cardAt(wide, card, 1.005);
  assert.ok(over.scale > 1 && over.cut === 0 && over.opacity === 1);
});

test('Card motion: the open as keyframes from the link to its place, the crop only where there is one', () => {
  const link = { x: 500, y: 600, width: 160, height: 24 };
  const kf = cardKeyframes(link, card, { radius: 12 })!;
  assert.ok(kf.ms >= 250 && kf.ms <= 500, `${kf.ms} ms`);
  assert.equal(kf.frames[0].offset, 0);
  assert.equal(kf.frames.at(-1)!.offset, 1);
  assert.ok(kf.frames.every((f, i) => i === 0 || (f.offset as number) > (kf.frames[i - 1].offset as number)));
  assert.equal(kf.frames[0].transform, 'translate(300px, 520px) scale(0.16)');
  assert.equal(kf.frames[0].transformOrigin, '0 0');
  assert.equal(kf.frames[0].opacity, 0);
  assert.equal(kf.frames.at(-1)!.transform, 'translate(0px, 0px) scale(1)');
  assert.equal(kf.frames.at(-1)!.opacity, 1);
  assert.match(String(kf.frames[0].clipPath), /^path\("M -200 -200 H 1200 V 138 H 1000 A 12 12 0 0 1 988 150 H 12 A 12 12 0 0 1 0 138 H -200 Z"\)$/);
  assert.match(String(kf.frames.at(-1)!.clipPath), /V 788 H 1000 A 12 12 0 0 1 988 800 /, 'the card whole at the end');
  // (Near enough its place for its window to come under it from about 200 ms, for good: never short of it by more than
  // CARD_NEAR after, its overshoot the card a little bigger.)
  assert.ok(kf.nearMs > 150 && kf.nearMs < kf.ms, `${kf.nearMs} of ${kf.ms} ms`);
  for (let t = kf.nearMs; t <= kf.ms; t += 1) assert.ok(openProgress(t) >= 1 - CARD_NEAR - 1e-9, `at ${t} ms`);
  assert.ok(openProgress(kf.nearMs - 10) < 1 - CARD_NEAR);
  const tall = cardKeyframes({ x: 500, y: 600, width: 120, height: 120 }, card)!;
  assert.ok(tall.frames.every((f) => !('clipPath' in f)), 'no crop: no clip');
  for (const bad of [{ ...link, x: Number.NaN }, { ...link, width: -1 }]) assert.equal(cardKeyframes(bad, card), null);
  assert.equal(cardKeyframes(link, { ...card, width: 0 }), null);
});

test('Card motion: the close back into the link, gone once it\'s nearly there; from where an open got to', () => {
  const link = { x: 500, y: 600, width: 160, height: 24 };
  const kf = cardKeyframes(link, card, { close: true, radius: 12 })!;
  assert.equal(kf.frames[0].transform, 'translate(0px, 0px) scale(1)');
  assert.equal(kf.frames[0].opacity, 1);
  const last = kf.frames.at(-1)!;
  const end = cardAt(link, card, CARD_GONE_AT);
  assert.ok(Math.abs(Number(last.opacity) - end.opacity) < 0.05, `${last.opacity} vs ${end.opacity}`);
  assert.ok(kf.ms > 80 && kf.ms < 200, `${kf.ms} ms`);
  const mid = cardKeyframes(link, card, { close: true, from: openProgress(60) })!;
  const at = cardAt(link, card, openProgress(60));
  assert.equal(mid.frames[0].opacity, Math.round(at.opacity * 1000) / 1000, 'from where the open was');
  assert.ok(mid.ms < kf.ms);
  assert.ok(near(openProgress(0), 0) && openProgress(2000) === 1);
});
