// A theme's options (docs/THEME-STORE.md §4; ui/theme-options.ts): which each theme has, what's taken from its saved
// settings and what isn't, a sheet with nothing chosen the very same text, and what's put back. Drawn in every theme:
// tests/theme/theme-options.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chosenFor, chosenOf, heldColor, optionKey, pageAccent, resetPatch, roomRoundPage, schemeOf, themeOptions, tintShare, tunedCss } from '../app/shared/ui/theme-options.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { contrast, hexToRgb, oklchOf } from '../app/shared/ui/color.ts';
import { fieldsFor } from '../app/shared/ui/theme-fields.ts';
import { ownOptions, painted, paintText } from '../app/shared/ui/theme-own-options.ts';
import { themeGround } from '../app/shared/ui/theme-grounds.ts';
import { panelScheme } from '../app/shared/ui/easel-style.ts';
import { builtinThemeCss } from '../scripts/build.ts';
import { optionCount } from '../app/shared/ui/theme-store/options.ts';
import { storeThemes } from '../app/shared/ui/theme-store/entries.ts';

test('each built-in theme has the ones that work in it, each with its own value to go back to', () => {
  for (const id of PACKAGE_THEMES) {
    const list = themeOptions(id, { scheme: true }), ids = list.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length, id);
    // (MS-DOS is in cells, in one size of letters, and a space's color is one of eight papers: no more or less of either.)
    for (const need of ['scheme', 'accent', 'tint', 'font', 'text'] as const) assert.equal(ids.includes(need), id !== 'dos' || !['tint', 'text'].includes(need), `${id}: ${need}`);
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

test('a page with no room round it has no frame: with the room at 0, and in the themes drawn that way', () => {
  for (const [id, saved, want] of [['arcadia', undefined, true], ['arcadia', { marginGap: 0 }, false], ['arcadia', { marginGap: 0.4 }, false], ['arcadia', { marginGap: 900 }, true], ['arcadia', { marginGap: '0' }, true],
    ['crowd', undefined, false], ['crowd', { marginGap: 20 }, true], ['metro', {}, false], ['metro', { marginGap: 4 }, true], ['platinum', { marginGap: 0 }, true],
    ['omarchy', { marginGap: 0 }, true], ['vercel', undefined, false], ['blocks', { marginGap: 0 }, true], ['mine', undefined, true]] as const) assert.equal(roomRoundPage({ id }, { themes: { [id]: saved } }), want, `${id} ${JSON.stringify(saved)}`);
  assert.equal(roomRoundPage({ id: 'arcadia', worn: 'made-1' }, { themes: { arcadia: { marginGap: 0 }, 'made-1': { marginGap: 12 } } }), true, 'as its own options have it');
  for (const none of [null, undefined]) assert.equal(roomRoundPage(none, none), true);
});

test('put back: every option it has, as nothing', () => {
  for (const id of PACKAGE_THEMES) {
    const patch = resetPatch(id);
    assert.deepEqual(new Set(Object.keys(patch)), new Set([...themeOptions(id, { scheme: true }), ...fieldsFor(id)].map((o) => o.key)));
    assert.ok(Object.values(patch).every((v) => v === null));
  }
});

test('light or dark, and how much of a space\'s color, by the theme', () => {
  const settings = { themes: { luna: { marginScheme: 'dark', marginTint: 'most' }, mine: { marginScheme: 'dark' }, gray: { marginScheme: 'dim' } } };
  assert.deepEqual(['luna', 'mine', 'gray', 'arcadia', null].map((id) => schemeOf(settings, id === null ? null : { id })), ['dark', null, null, null, null]);
  assert.equal(schemeOf(null, { id: 'luna' }), null);
  assert.deepEqual([chosenOf(settings, { id: 'luna' }).tint, chosenOf(settings, { id: 'arcadia' }).tint, chosenOf(null, { id: 'luna' }).tint], ['most', undefined, undefined]);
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

test('a color scheme: every way a color is written, painted; words on it as easy to read; the same one on what Margin draws', () => {
  const paint = painted('luna', { palette: 'olive' })!;
  assert.equal(painted('luna', {}), null);
  assert.equal(painted('arcadia', { palette: 'olive' }), null, 'a scheme it doesn\'t have');
  assert.equal(painted('luna', { palette: 'toString' }), null);
  const [l, , h] = oklchOf(hexToRgb('#0053ee')!), [l2, , h2] = oklchOf(hexToRgb(paint('#0053ee'))!);
  assert.ok(Math.abs(l - l2) < 0.02 && Math.abs(h - h2) > 90, 'as light, another hue');
  assert.equal(paint('#ffffff'), '#ffffff');
  const css = paintText('linear-gradient(#0053ee 9%, #06f, #0053ee80), rgb(0 83 238 / 13%), rgba(0, 83, 238, .5), #fff', paint), to = paint('#0053ee'), c = hexToRgb(to)!, n = [c.r, c.g, c.b].map((x) => Math.round(x * 255));
  assert.equal(css, `linear-gradient(${to} 9%, ${paint('#0066ff')}, ${to}80), rgb(${n.join(' ')} / 13%), rgba(${n.join(', ')}, .5), #fff`);
  for (const id of PACKAGE_THEMES) for (const x of ownOptions(id).find((o) => o.id === 'palette')?.choices ?? []) {
    if (!x.paint) continue;
    const p = painted(id, { palette: x.value! })!;
    for (const a of themeGround(id, null, 'light') ? ['light', 'dark'] as const : []) {
      const before = themeGround(id, '#2a9d8f', a)!, after = themeGround(id, '#2a9d8f', a, { palette: x.value! })!;
      const by = oklchOf(hexToRgb(after.color)!)[0] - oklchOf(hexToRgb(before.color)!)[0];
      assert.ok(Math.abs(by) < 0.12 || (id === 'dos' && a === 'dark' && by < 0), `${id} ${x.value} ${a}: as light or dark as it was`); // (MS-DOS's screens of one ink are black in the dark, not blue.)
      assert.match(p(before.color), /^#[0-9a-f]{6}$/);
    }
  }
});

test('Macintosh on another screen: every filter that draws its icons in its two values is as dim', () => {
  const sheet = builtinThemeCss('macintosh'), filters = (css: string) => css.match(/--bit[\w-]*:[^;{}]*/g)!;
  assert.ok(filters(sheet).length >= 2);
  const screens = ownOptions('macintosh').find((o) => o.id === 'palette')!.choices.filter((c) => c.value !== null);
  assert.equal(screens.length, 2);
  for (const c of screens) for (const f of filters(c.css!(sheet))) assert.match(f, /invert\(1\) brightness\(\.\d+\)$/, `${c.name}: ${f}`);
});

test('one theme\'s own options: each named, none twice, none of the shared ones\', and the person\'s own accent over a scheme', () => {
  for (const id of PACKAGE_THEMES) {
    const list = ownOptions(id);
    assert.ok(list.length >= 1, `${id} has one of its own`);
    for (const o of list) {
      assert.equal(new Set(o.choices.map((c) => c.value)).size, o.choices.length);
      assert.ok(o.name.length <= 28 && o.choices.every((c) => c.name.length <= 24), `${id}: ${o.name}`);
      assert.doesNotMatch(o.name + o.choices.map((c) => c.name).join(), /[a-z]'/, 'curly apostrophes');
      for (const c of o.choices) if (c.value !== null) assert.deepEqual(chosenFor(id, { [optionKey(o.id)]: c.value }), { [o.id]: c.value });
    }
  }
  assert.deepEqual(ownOptions('mine'), []);
  assert.deepEqual(chosenFor('luna', { marginPalette: 'graphite' }), {}, 'another theme\'s');
  assert.deepEqual(chosenFor('dots', { marginDot: '#00AA88' }), { dot: '#00aa88' });
  const css = '.arcadia.luna{--k-active:light-dark(#316ac5,#3a6fc8);--k-accent:#0a64d8;}';
  assert.match(tunedCss(css, 'luna', { palette: 'olive', accent: '#3366ff' }), /--k-accent:#3366ff/);
  assert.doesNotMatch(tunedCss(css, 'luna', { palette: 'olive' }), /316ac5/);
});

test('Margin\'s own page and panels in a theme\'s color scheme: none chosen, their rules alone; else its colors, all of them read', () => {
  const at = (id: string, palette?: string) => panelScheme({ id }, { themes: { [id]: palette ? { marginPalette: palette } : {} } });
  assert.deepEqual([at('luna'), at('arcadia', 'olive'), at('material', 'vibrant'), panelScheme({ id: 'luna' }, null)], [{}, {}, {}, {}]);
  const two = (v: string) => { const [, a, b] = /light-dark\((#\w+),(#\w+)\)/.exec(v)!; return [a, b].map((x) => hexToRgb(x.length === 4 ? x.replace(/\w/g, '$&$&') : x)!); };
  for (const id of PACKAGE_THEMES) for (const c of ownOptions(id).find((o) => o.id === 'palette')?.choices ?? []) {
    if (!c.paint) continue;
    const p = at(id, c.value!), [paper, ink, surface, key] = [p['--m-paper'], p['--m-ink'], p['--m-surface'], p['--m-key']].map((v) => two(v!));
    for (const [i, mode] of ['light', 'dark'].entries()) {
      for (const on of [paper[i], surface[i]]) {
        assert.ok(contrast(ink[i], on) >= 7, `${id} ${c.value} ${mode}: words ${contrast(ink[i], on)}`);
        assert.ok(contrast(key[i], on) >= 4.5, `${id} ${c.value} ${mode}: the key color ${contrast(key[i], on)}`);
      }
    }
  }
});
