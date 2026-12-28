// The next space's own theme (app/shared/ui/next-space.ts): the rules of it that need no page. What it draws and how it
// comes in: tests/theme/next-space.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cssIn } from '../app/shared/ui/scheme-css.ts';
import { mixArea, sameArea, type Area } from '../app/shared/ui/space-switch-motion.ts';

test('a theme\'s CSS in one light or dark: what asks for the page\'s is answered', () => {
  const css = '@media (prefers-color-scheme: dark) { .a { color: red } } @media (prefers-color-scheme:light) and (min-width: 9px) { .b { color: blue } } .c { color-scheme: light dark } .d { color-scheme: dark light; } .e { color-scheme: dark }';
  assert.equal(cssIn(css, 'dark'), '@media (min-width: 0px) { .a { color: red } } @media (max-width: 0px) and (min-width: 9px) { .b { color: blue } } .c { color-scheme: dark } .d { color-scheme: dark; } .e { color-scheme: dark }');
  assert.equal(cssIn(css, 'light'), '@media (max-width: 0px) { .a { color: red } } @media (min-width: 0px) and (min-width: 9px) { .b { color: blue } } .c { color-scheme: light } .d { color-scheme: light; } .e { color-scheme: dark }');
});

test('light-dark(): the one asked for, whatever is in it', () => {
  const both = (css: string) => [cssIn(css, 'light'), cssIn(css, 'dark')];
  assert.deepEqual(both('--a: light-dark(#fff, #000);'), ['--a: #fff;', '--a: #000;']);
  assert.deepEqual(both('0 1px light-dark(rgba(0, 0, 0, .1), color-mix(in srgb, var(--b, red) 9%, #000)), 0 2px light-dark(red, blue)'),
    ['0 1px rgba(0, 0, 0, .1), 0 2px red', '0 1px color-mix(in srgb, var(--b, red) 9%, #000), 0 2px blue']);
  // One in another, and text with its signs in it.
  assert.deepEqual(both('light-dark(light-dark(a, b), c)'), ['a', 'c']);
  assert.deepEqual(both('content: "light, (dark"; color: light-dark(url("a),b"), x)'), ['content: "light, (dark"; color: url("a),b")', 'content: "light, (dark"; color: x']);
  // Not whole: left as it is.
  assert.deepEqual(both('light-dark(red'), ['light-dark(red', 'light-dark(red']);
  assert.deepEqual(both('light-dark(red) x'), ['light-dark(red) x', 'light-dark(red) x']);
});

const area = (left: number, top: number, radius: number, more: Partial<Area> = {}): Area => ({
  insets: { left, top, right: 8, bottom: 8 }, radius, radii: [radius, radius, radius, radius], outer: { left, top, right: 8, bottom: 8, radius }, container: { width: 1280, height: 720 }, ...more,
});

test('the page area on its way from one theme\'s card to the other\'s: whole points, never past either, its corners between', () => {
  const a = area(260, 8, 6, { fills: ['#111111'], under: '#eeeeee' }), b = area(246, 64, 0, { fills: ['#222222'], under: '#dddddd' });
  assert.deepEqual([mixArea(a, b, 0), mixArea(a, b, 1)], [a, b]);
  let last = a;
  for (let t = 0.05; t < 1; t += 0.05) {
    const m = mixArea(a, b, t);
    assert.ok(Number.isInteger(m.insets.left) && Number.isInteger(m.insets.top), `${m.insets.left}, ${m.insets.top}`);
    assert.ok(m.insets.left <= last.insets.left && m.insets.left >= 246 && m.insets.top >= last.insets.top && m.insets.top <= 64 && m.radii[0] <= last.radii[0]);
    // (It leaves some of its old place: the old theme's colour round it till it's there.)
    assert.deepEqual([m.fills, m.under], [a.fills, b.under]);
    last = m;
  }
  assert.deepEqual(mixArea(area(260, 8, 6), area(246, 8, 0, { fills: ['#222222'] }), 0.5).fills, ['#222222'], 'only growing: the new one\'s from the first');
  assert.deepEqual([sameArea(a, area(260, 8, 6)), sameArea(a, area(260, 8, 7)), sameArea(a, b)], [true, false, false]);
});

test('a split\'s panes each go to their own place, the line between them as wide', () => {
  const split = (left: number, top: number, ids = ['a', 'b']) => {
    const w = (1280 - left - 8 - 8) / 2, h = 720 - top - 8;
    return area(left, top, 0, { split: 's', panes: [{ id: ids[0], rect: [left, top, w, h] }, { id: ids[1], rect: [left + w + 8, top, w, h] }] });
  };
  const a = split(260, 8), b = split(246, 64);
  for (const t of [0.2, 0.5, 0.8]) {
    const [p, q] = mixArea(a, b, t).panes!;
    assert.ok(Math.abs(q.rect[0] - (p.rect[0] + p.rect[2]) - 8) <= 1, `${q.rect[0] - p.rect[0] - p.rect[2]} at ${t}`);
    assert.ok([...p.rect, ...q.rect].every(Number.isInteger));
  }
  // Panes the old one hasn't: in the card as it is on its way, not in the new one's place from the first.
  const single = area(260, 8, 6), m = mixArea(single, b, 0.25), [p, q] = m.panes!;
  assert.deepEqual([p.rect[0], p.rect[1], q.rect[0] + q.rect[2], q.rect[1] + q.rect[3]], [m.insets.left, m.insets.top, 1280 - m.insets.right, 720 - m.insets.bottom]);
  assert.ok(m.insets.top < 40 && Math.abs(q.rect[0] - p.rect[0] - p.rect[2] - 8) <= 1);
  assert.deepEqual([sameArea(a, split(246, 64, ['a', 'c'])), sameArea(a, split(260, 8))], [false, true]);
});
