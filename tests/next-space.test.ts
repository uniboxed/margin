// The next space in its own theme (app/shared/ui/next-space.ts): the rules of it that need no page. What it draws and how
// it comes in: tests/theme/next-space.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bothAreas } from '../app/shared/ui/next-space.ts';
import { cssIn } from '../app/shared/ui/scheme-css.ts';
import { FADE_FULL, fadeAt } from '../app/shared/ui/swipe-slot.ts';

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

test('the ground is cut where both page areas are, as round as the rounder', () => {
  const a = { left: 260, top: 8, width: 1000, height: 700, radii: [6, 6, 6, 6] }, b = { left: 280, top: 60, width: 990, height: 640, radii: [24, 0, 24, 0] };
  assert.deepEqual(bothAreas(a, b), { left: 280, top: 60, width: 980, height: 640, radii: [24, 6, 24, 6] });
  assert.equal(bothAreas(a, { ...b, left: 1260 }), null);
});

test('it\'s in by two thirds of the way, never less further on', () => {
  assert.equal(fadeAt(0), 0);
  assert.equal(fadeAt(FADE_FULL), 1);
  assert.equal(fadeAt(1), 1);
  for (let q = 0; q < 1; q += 0.05) assert.ok(fadeAt(q + 0.05) >= fadeAt(q));
});
