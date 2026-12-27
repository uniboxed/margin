// A theme's options (docs/THEME-STORE.md §4; ui/theme-options.ts): which each theme has, what's taken from its saved
// settings and what isn't, a sheet with nothing chosen the very same text, and what's put back. Drawn in every theme:
// tests/theme/theme-options.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chosenFor, heldColor, optionKey, pageAccent, resetPatch, schemeOf, themeOptions, tintOf, tintShare, tunedCss } from '../app/shared/ui/theme-options.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { contrast, hexToRgb, oklchOf } from '../app/shared/ui/color.ts';
import { optionCount } from '../app/shared/ui/theme-store/options.ts';
import { storeThemes } from '../app/shared/ui/theme-store/entries.ts';

test('each built-in theme has the ones that work in it, each with its own value to go back to', () => {
  for (const id of PACKAGE_THEMES) {
    const list = themeOptions(id, { scheme: true }), ids = list.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length, id);
    for (const need of ['scheme', 'accent', 'tint', 'font', 'text'] as const) assert.ok(ids.includes(need), `${id}: ${need}`);
    for (const o of list) {
      assert.equal(o.key, optionKey(o.id));
      assert.match(o.key, /^margin[A-Z][a-z]+$/, 'a name of Margin\'s: never a theme\'s own setting');
      if (o.kind === 'px') assert.ok(o.min! >= 0 && o.min! <= o.own! && o.own! < o.max!, `${id} ${o.id}`);
      else assert.equal(o.choices!.filter((c) => c.value === null).length, 1, `${id} ${o.id}: the theme's own among them, once`);
    }
    assert.deepEqual(themeOptions(id).map((o) => o.id), ids.filter((x) => x !== 'scheme'), 'light or dark only where the app can');
  }
  // A theme square all through has no corners to round, one with a line round its page no shadow to soften.
  assert.ok(!themeOptions('pixel').some((o) => o.id === 'corners' || o.id === 'shadow'));
  // Another's numbers aren't known: its type alone.
  assert.deepEqual(themeOptions('mine', { scheme: true }).map((o) => o.id), ['text']);
});

test('how many options the store says a theme has is how many its page shows', () => {
  const list = storeThemes({ themeStore: null, userThemes: [{ id: 'mine', name: 'Mine', version: '1.0.0', author: 'Me' }] });
  const luna = list.find((t) => t.id === 'luna')!, mine = list.find((t) => t.id === 'mine')!;
  assert.equal(optionCount(luna, { themeScheme: true }), themeOptions('luna', { scheme: true }).length + 2, 'and its sidebar\'s side and width');
  assert.equal(optionCount(luna, {}), optionCount(luna, { themeScheme: true }) - 1);
  assert.equal(optionCount(mine, { themeScheme: true }), 1);
});

test('only what a theme offers is taken from its settings, and only values it has', () => {
  assert.deepEqual(chosenFor('arcadia', { marginText: 'large', marginAccent: '#AA3366', marginGap: 14.4, marginScheme: 'dark', sidebarWidth: 300, tint: 'x' }), { text: 'large', accent: '#aa3366', gap: 14, scheme: 'dark' });
  assert.deepEqual(chosenFor('arcadia', { marginText: 'huge', marginAccent: 'red;}', marginGap: 900, marginTint: null, marginFont: 'Comic Sans', marginRows: true, marginCorners: '__proto__' }), {});
  assert.deepEqual(chosenFor('arcadia', { marginGap: 8, marginAccent: 'space' }), { accent: 'space' }, 'its own room: nothing chosen');
  assert.deepEqual(chosenFor('luna', { marginAccent: 'space', marginCorners: 'more', marginGap: 12 }), {}, 'not offered in it');
  assert.deepEqual(chosenFor('mine', { marginText: 'larger', marginTint: 'most' }), { text: 'larger' });
  for (const odd of [null, undefined, 'x', 4, []]) assert.deepEqual(chosenFor('arcadia', odd), {});
});

test('a sheet with nothing chosen is the same text; what\'s chosen changes its numbers and nothing else', () => {
  const css = '.arcadia{--row-h:36px;--frame-inset:8px;font:13px/36px -apple-system,sans-serif;}.tab{border-radius:10px;font-size:13px;width:13px;}.big{font-size:28px;}';
  assert.equal(tunedCss(css, 'arcadia', {}), css);
  assert.equal(tunedCss(css, 'arcadia', { scheme: 'dark' }), css, 'light or dark is the window\'s, not the sheet\'s');
  assert.equal(tunedCss(css, 'arcadia', { text: 'larger' }), css.replace('font:13px/36px', 'font:15.6px/36px').replace('font-size:13px', 'font-size:15.6px'), 'words, never a title or a width');
  assert.equal(tunedCss(css, 'arcadia', { rows: 'compact', gap: 0 }), css.replace('--row-h:36px', '--row-h:31px').replace('--frame-inset:8px', '--frame-inset:0px'));
  assert.match(tunedCss(css, 'arcadia', { font: 'serif' }), /font:13px\/36px ui-serif,/);
  assert.match(tunedCss(css, 'arcadia', { corners: 'square' }), /border-radius:0px/);
});

test('put back: every option it has, as nothing', () => {
  for (const id of PACKAGE_THEMES) {
    const patch = resetPatch(id);
    assert.deepEqual(Object.keys(patch), themeOptions(id, { scheme: true }).map((o) => o.key));
    assert.ok(Object.values(patch).every((v) => v === null));
  }
});

test('light or dark, and how much of a space\'s color, by the theme', () => {
  const settings = { themes: { luna: { marginScheme: 'dark', marginTint: 'most' }, mine: { marginScheme: 'dark' }, gray: { marginScheme: 'dim' } } };
  assert.deepEqual(['luna', 'mine', 'gray', 'arcadia', null].map((id) => schemeOf(settings, id)), ['dark', null, null, null, null]);
  assert.equal(schemeOf(null, 'luna'), null);
  assert.deepEqual([tintOf(settings, 'luna'), tintOf(settings, 'arcadia'), tintOf(null, 'luna')], ['most', undefined, undefined]);
  assert.deepEqual([tintShare(0.3, 'none'), tintShare(0.3, undefined)], [0, 0.3]);
  assert.ok(tintShare(0.3, 'more') > 0.3 && tintShare(0.3, 'most') > tintShare(0.3, 'more'));
  // More of a color never takes a light ground dark, or a dark one light.
  for (const c of ['#ffd23f', '#1b2a6b', '#e84393', '#101010', '#fafafa']) {
    assert.ok(oklchOf(heldColor(hexToRgb(c)!, 'most', false))[0] >= 0.79, c);
    assert.ok(oklchOf(heldColor(hexToRgb(c)!, 'most', true))[0] <= 0.41, c);
  }
});

test('the accent on Margin\'s own page is read on its light and its dark', () => {
  assert.equal(pageAccent('luna', {}, '#123456'), null);
  assert.equal(pageAccent('arcadia', { marginAccent: 'space' }, null), null);
  for (const accent of ['#fdcb6e', '#ffffff', '#000000', '#6c5ce7', '#00b894']) {
    const [light, dark] = /^light-dark\((#\w{6}),(#\w{6})\)$/.exec(pageAccent('arcadia', { marginAccent: accent }, null)!)!.slice(1).map((x) => hexToRgb(x)!);
    assert.ok(contrast(light, hexToRgb('#f7f7f9')!) >= 4.5 && contrast(dark, hexToRgb('#23232a')!) >= 4.5, accent);
  }
  assert.equal(pageAccent('arcadia', { marginAccent: 'space' }, '#e84393'), pageAccent('arcadia', { marginAccent: '#e84393' }, null));
});
