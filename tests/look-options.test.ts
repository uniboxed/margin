// A built-in theme's options (ui/theme-options.ts) find what they change by name, so a part a look draws itself keeps those
// names (ui/themes/README.md "A built-in's options"). Here: every theme keeps them, and one that lost a name is told which, in
// which file, and which option it was for (scripts/look-options.ts). What each option draws: tests/theme/theme-options.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { themeOptions } from '../app/shared/ui/theme-options.ts';
import { ownOptions } from '../app/shared/ui/theme-own-options.ts';
import { builtinThemeCss } from '../scripts/build.ts';
import { OPTION_FINDS, declarations, findsFor, optionsLostBy, partsLost, sheetLost } from '../scripts/look-options.ts';
import { templateParts, themeText, type OwnParts } from '../scripts/look-parts.ts';

const sheets = new Map(PACKAGE_THEMES.map((id) => [id, builtinThemeCss(id)]));
const owns = (css: Record<string, string>, html: Record<string, string> = {}): OwnParts => ({ html: new Map(Object.entries(html)), css: new Map(Object.entries(css)) });
/** What theme `id` lost with these parts of its own, and nothing else changed. */
const says = (id: string, css: Record<string, string>, html: Record<string, string> = {}, look?: string) => partsLost(id, owns(css, html), look).join('\n');

for (const id of PACKAGE_THEMES) {
  test(`${id}: its options find what they change`, () => assert.deepEqual(optionsLostBy(id, sheets.get(id)!), [], `ui/themes/README.md "A built-in's options"; node scripts/look-part.ts --check ${id}`));
}

test('what an option finds is said for every one there is, and for no other', () => {
  const used = new Set<string>();
  for (const id of PACKAGE_THEMES) for (const { id: o } of themeOptions(id)) {
    assert.ok(findsFor(id, o), `${id}: ${o}`);
    used.add(Object.hasOwn(OPTION_FINDS, `${id}.${o}`) ? `${id}.${o}` : o);
  }
  assert.deepEqual(Object.keys(OPTION_FINDS).filter((k) => !used.has(k)), []);
  // (A scheme that swaps a theme's own colors finds just those: named, so they aren't changed without it.)
  for (const id of ['blocks', 'carbon']) for (const hex of findsFor(id, 'palette').match(/#\w{6}/g)!) {
    assert.ok(ownOptions(id).some((o) => o.choices.some((c) => typeof c.paint?.(0, 0, 0, hex) === 'string')), `${id}: ${hex}`);
  }
});

test('rows and favorites that lost their height are named, whatever way they say it', () => {
  assert.equal(says('pixel', { rows: '.pixel .tab { height: var(--k-row); }', favorites: '.pixel .favorite-tile { height: var(--k-tile); }' }), '');
  assert.equal(says('pixel', { rows: '.pixel { --rh: round(var(--k-row), 2px); } .pixel .tab { height: calc(var(--rh) + 1px); }' }), '', 'by way of a variable of its own');
  assert.equal(says('pixel', { rows: '.pixel .tab { height: 32px; }' }), 'pixel/parts/rows.css: no height in it is var(--k-row). “Row height” finds a row\'s height as var(--k-row)');
  assert.match(says('pixel', { favorites: '.pixel .favorite-tile { height: 44px; width: var(--k-tile); }' }), /^pixel\/parts\/favorites\.css: no height in it is var\(--k-tile\)\. “Favorites” finds /);
  assert.match(says('luna', { favorites: '.luna .favorite-tile { height: 27px; }' }), /^luna\/parts\/favorites\.css: favorites here are rows, .*var\(--k-row\)/);
  assert.equal(says('blocks', { rows: '.blocks .tab { height: 34px; }' }), '', 'an option it doesn\'t have');
  assert.match(says('pixel', {}, {}, '.arcadia.pixel { --k-row: 2rem; }'), /^pixel\/look\.css: --k-row: 2rem \(\.arcadia\.pixel\): 2rem isn't in px\. “Row height”/);
});

test('type, corners and colors an option can\'t change are named, with the rule they\'re in', () => {
  const menu = (css: string, id = 'one-ui') => says(id, { menu: css });
  assert.equal(menu('.x { font: 700 14px/1.2 var(--k-font); font-size: var(--k-size); border-radius: 12px 0 50% var(--k-r); } .y { font: inherit; font-size: .9em; border-radius: max(0px, var(--k-r-card) - 4px); }'), '');
  assert.match(menu('@media (hover) { .x .menu-item { font-size: 1.1rem; } }'), /^one-ui\/parts\/menu\.css: font-size: 1\.1rem \(\.x \.menu-item\): 1\.1rem isn't in px\. “Text size” finds type sizes in px/);
  assert.match(menu('.x { font-size: larger; }'), /larger isn't in px/);
  assert.match(menu('.x { font: 700 calc(12px + 1px)/1 var(--k-font); }'), /say it in font-size/);
  assert.match(menu('.x { --big: 15px; } .x b { font-size: var(--big); }'), /font-size: var\(--big\) \(\.x b\): --big holds 15px, which no option changes/);
  assert.match(menu('.x { --round: 9px; border-radius: var(--round); }'), /“Corners” finds border-radius in px/);
  assert.equal(menu('.x { --round: 9px; border-radius: var(--round); }', 'luna'), '', 'square: no such option');
  // A color scheme paints every color that's written out.
  assert.equal(menu('.x { color: #0053ee; background: linear-gradient(rgb(0 83 238 / 40%), var(--navy)), url("red.png"); border: 1px solid color-mix(in oklab, #fff 20%, transparent); fill: oklch(from var(--accent) l c h); transition: color .2s; }', 'luna'), '');
  assert.match(menu('.x { box-shadow: inset 0 1px navy; }', 'luna'), /^luna\/parts\/menu\.css: box-shadow: inset 0 1px navy \(\.x\): navy isn't written out\. “Color scheme” finds colors written out/);
  assert.match(menu('.x { color: hsl(220 90% 40%); }', 'luna'), /hsl\(220 90% 40%\) isn't written out/);
  assert.equal(menu('.x { color: navy; }'), '', 'no schemes to paint it in');
});

test('the elements an option\'s own rules are for are named when they\'re gone', () => {
  const [favorites, page] = ['favorites', 'window'].map((p) => templateParts(themeText('arcadia/theme.html')).get(p)!);
  assert.equal(says('pixel', {}, { favorites, window: page }), '');
  assert.match(says('pixel', {}, { favorites: favorites.replaceAll('favorite-tile', 'token') }), /^pixel\/parts\/favorites\.html: no class="favorite-tile" in it\. “Favorites”/);
  assert.match(says('one-ui', {}, { window: page.replace('class="card-edge"', 'class="edge"') }), /^one-ui\/parts\/window\.html: no class="card-edge" in it\. “Shadow around the page”/);
});

test('an option that changes nothing in a whole sheet is named', () => {
  const without = (id: string, from: string | RegExp, to: string) => sheetLost(id, sheets.get(id)!.replaceAll(from, to)).join('\n');
  assert.match(without('adwaita', '--header:', '--head:'), /^adwaita\/theme\.css: nothing in it changes with “Header bar”\. .*finds the header bar's ground as --header$/);
  assert.match(without('metro', /--tile:/g, '--tint:'), /“Tiles” finds a tile's color as --tile/);
});

test('a sheet\'s declarations, each with its rule: a picture\'s address and a comment are one with theirs', () => {
  assert.deepEqual(declarations('/* .a { b: c } */ @media (hover) { .a,\n  .b { color : red ; --x:url("data:a;b,c)") !important } }'), [{ at: '.a, .b', name: 'color', value: 'red' }, { at: '.a, .b', name: '--x', value: 'url("data:a;b,c)")' }]);
});
