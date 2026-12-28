// The next space in its own theme (app/shared/ui/next-space.ts): the rules of it that need no page. What it draws and how
// it comes in: tests/theme/next-space.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cssIn } from '../app/shared/ui/scheme-css.ts';
import { plateColor } from '../app/shared/ui/plate-color.ts';
import { createToolbarTints } from '../app/shared/ui/toolbar-tint.ts';
import { FADE_FULL, SHEET_ASK, SHEET_START, fadeAt, sheetCurve } from '../app/shared/ui/swipe-slot.ts';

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

test('a sheet\'s settle: from where it is to its place, never back nor past it, still at its end', () => {
  for (const [from, v, to] of [[0, SHEET_START, 1], [0, 0, 1], [0.4, 9, 1], [0.6, 0, 1], [-0.3, 0, -1], [-0.3, -40, -1], [0.45, 0, 0], [0.45, 3, 0]]) {
    const c = sheetCurve(from, v, to)!, { points } = c;
    assert.deepEqual([points[0], points.at(-1)], [0, 1]);
    for (let i = 1; i < points.length; i++) assert.ok(points[i] >= points[i - 1] && points[i] <= 1, `${from} to ${to}: ${points[i - 1]} then ${points[i]}`);
    assert.ok(c.duration >= 250 && c.duration <= 600, `${c.duration} ms`);
    // (Its last step of a window 1,700 px wide: under two pixels.)
    assert.ok((1 - points.at(-2)!) * 1700 < 2, `ends with a jump of ${(1 - points.at(-2)!) * 1700} px`);
  }
  // A click's is under way at once, and nearly there soon.
  const click = sheetCurve(0, SHEET_START, 1)!, at = (ms: number) => click.points[Math.round(ms / click.duration * (click.points.length - 1))];
  assert.ok(at(17) > 0.05 && at(250) > SHEET_ASK, `${at(17)} in its first frame, ${at(250)} after 250 ms`);
  assert.equal(sheetCurve(1, 0, 1), null);
});

test('a list\'s own drawing is in by two thirds of the way, never less further on', () => {
  assert.equal(fadeAt(0), 0);
  assert.equal(fadeAt(FADE_FULL), 1);
  assert.equal(fadeAt(1), 1);
  for (let q = 0; q < 1; q += 0.05) assert.ok(fadeAt(q + 0.05) >= fadeAt(q));
});

test('a window\'s plate while its space slides in: the colour seen there next, never the theme\'s white before a dark app', () => {
  const tints = createToolbarTints(), page = { id: 7, url: 'https://a.example/' }, app = { id: 3, url: 'app://com.apple.Dictionary' };
  const of = (tab: object | null, dark: boolean, engine = 'webkit') => plateColor(tab, { tints, dark, engine });
  assert.deepEqual([of(app, true), of(app, false)], ['#1e1e1e', '#ffffff']);
  assert.equal(of({ id: 4, url: '', target: { kind: 'app', bundleId: 'com.apple.Dictionary' } }, true), '#1e1e1e');
  // A page that hasn't said its colour: Safari's is empty and dark on a dark Mac; elsewhere the theme's loader's.
  assert.deepEqual([of(page, true), of(page, false), of(page, true, 'chromium')], ['#1e1e1e', null, null]);
  tints.receive({ tabId: 7, url: page.url, color: '#ff8800' });
  assert.deepEqual([of(page, true), of(page, false, 'chromium')], ['#ff8800', '#ff8800']);
  tints.receive({ tabId: 7, url: page.url, color: '' });
  assert.equal(of(page, true), null, 'it said it has none');
  // Not open (its loader comes first), a page of Margin's own.
  assert.deepEqual([of(null, true), of({ id: 5, url: 'margin://settings' }, true)], [null, null]);
});
