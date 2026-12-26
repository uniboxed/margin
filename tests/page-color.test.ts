// A page's background colour for Margin.app's quiet loader (content/page-color.ts, issue #43).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageColor, rgb } from '../extension/content/page-color.ts';

const s = (backgroundColor: string, backgroundImage = 'none', colorScheme = 'normal') => ({ backgroundColor, backgroundImage, colorScheme });
const CLEAR = 'rgba(0, 0, 0, 0)';

// (One part of 255 off is the browsers' own difference.)
const near = (a: string | null | undefined, b: string) => typeof a === 'string' && [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 1);

test('rgb: an opaque colour as #rrggbb; transparent none; see-through or unread: undefined', () => {
  assert.equal(rgb('rgb(255, 255, 255)'), '#ffffff');
  assert.equal(rgb('rgb(26, 43, 60)'), '#1a2b3c');
  assert.equal(rgb('rgba(26, 43, 60, 1)'), '#1a2b3c');
  assert.equal(rgb('rgb(26 43 60)'), '#1a2b3c', 'the space form');
  assert.equal(rgb('rgb(26 43 60 / 100%)'), '#1a2b3c');
  assert.equal(rgb('rgb(10.4, 10.6, 0)'), '#0a0b00', 'rounded');
  assert.equal(rgb(CLEAR), null);
  assert.equal(rgb('transparent'), null);
  assert.equal(rgb('rgba(26, 43, 60, 0.5)'), undefined, 'see-through: never guessed');
  assert.equal(rgb('rgb(26 43 60 / 50%)'), undefined);
  for (const [form, is] of [
    ['color(srgb 1 1 1)', '#ffffff'], ['color(srgb 0.2 0.4 0.6 / 1)', '#336699'], ['oklch(1 0 0)', '#ffffff'], ['oklch(0 0 none)', '#000000'],
    ['oklch(0.628 0.2577 29.23)', '#ff0000'], ['oklch(0.208 0.042 265.755)', '#0f172b'], ['oklab(0.45201 -0.03246 -0.31153)', '#0000ff'],
    ['lab(100 0 0)', '#ffffff'], ['lab(54.29 80.81 69.89)', '#ff0000'], ['lch(54.29 106.84 40.86)', '#ff0000'], ['color(display-p3 1 1 1)', '#ffffff'], ['color(display-p3 0 1 0)', '#00ff00'],
  ]) assert.ok(near(rgb(form), is), `${form}: ${rgb(form)}, ${is}`);
  assert.equal(rgb('oklch(0.5 0.1 200 / 0)'), null);
  assert.equal(rgb('oklch(0.5 0.1 200 / 0.4)'), undefined, 'see-through');
  for (const odd of ['color(rec2020 1 1 1)', 'color(srgb 1 1)', 'oklch(0.5 x 200)', '#fff', '', 'rgb(300, 0, 0)', 'rgb(1, 2)']) assert.equal(rgb(odd), undefined, odd);
});

test('pageColor: the root\'s colour, else the body\'s, else the browser\'s white canvas', () => {
  assert.equal(pageColor(s('rgb(1, 2, 3)'), s('rgb(9, 9, 9)'), false), '#010203', 'the root\'s first');
  assert.equal(pageColor(s(CLEAR), s('rgb(9, 9, 9)'), false), '#090909', 'the body\'s when the root has none');
  assert.equal(pageColor(s(CLEAR), s(CLEAR), false), '#ffffff', 'neither: the white canvas');
  assert.equal(pageColor(s(CLEAR), null, false), '#ffffff', 'no body yet');
  assert.equal(pageColor(null, null, false), '#ffffff');
});

test('pageColor: nothing said for an image or gradient, a see-through colour, or a page in the browser\'s dark colours', () => {
  assert.equal(pageColor(s('rgb(1, 2, 3)', 'linear-gradient(red, blue)'), null, false), null, 'the root\'s image');
  assert.equal(pageColor(s(CLEAR), s('rgb(1, 2, 3)', 'url("x.png")'), false), null, 'the body\'s image');
  assert.equal(pageColor(s('rgba(1, 2, 3, 0.5)'), s('rgb(9, 9, 9)'), false), null, 'see-through: never guessed');
  assert.equal(pageColor(s(CLEAR, 'none', 'dark'), s(CLEAR), false), null, 'dark only: the browser\'s dark canvas, not readable');
  assert.equal(pageColor(s(CLEAR, 'none', 'light dark'), s(CLEAR), true), null, 'light or dark, the system dark: dark');
  assert.equal(pageColor(s(CLEAR, 'none', 'light dark'), s(CLEAR), false), '#ffffff', 'light or dark, the system light: white');
  assert.equal(pageColor(s(CLEAR, 'none', 'normal'), s(CLEAR), true), '#ffffff', 'a page that asks for no dark colours: white');
  assert.equal(pageColor(s('rgb(0, 0, 0)', 'none', 'dark'), s(CLEAR), true), '#000000', 'its own colour said, dark or not');
});
