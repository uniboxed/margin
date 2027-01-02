// A theme's two names (app/shared/ui/theme-names.ts): a theme made here is drawn with one of Margin's own and worn under
// its own name, and everything kept for a theme is looked up by the name worn. One made theme, walked through each lookup.
import { nameShown } from '../app/shared/ui/made-themes.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { madeThemes, wearing, wornId } from '../app/shared/ui/theme-names.ts';
import { chosenOf, schemeOf } from '../app/shared/ui/theme-options.ts';
import { spaceDark, spaceScheme, spaceThemeId, themeChoices } from '../app/shared/ui/space-theme.ts';
import { chosenSide } from '../app/shared/ui/sidebar-side.ts';
import { panelScheme } from '../app/shared/ui/easel-style.ts';
import { saveField, saveThemeField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { spacesByTheme } from '../app/shared/ui/theme-store/entries.ts';

const features = { spaceThemes: true, themeScheme: true, madeThemes: [{ id: 'made-rain', name: 'Rainy Evening', base: 'luna' }] };
const rain = wearing('made-rain', features);
const settings = {
  theme: 'arcadia',
  sidebarSides: { luna: 'left', 'made-rain': 'right' },
  themes: { luna: { marginScheme: 'light', marginTint: 'none', marginPalette: 'olive', blur: 1 }, 'made-rain': { marginScheme: 'dark', marginTint: 'most', blur: 3 } },
};
const state = { settings, spaces: [{ id: 'a', name: 'A', theme: 'luna' }, { id: 'b', name: 'B', theme: 'made-rain' }] };

test('a theme is worn under its own name; one made here is drawn with one of Margin\'s', () => {
  assert.deepEqual(rain, { id: 'luna', worn: 'made-rain' });
  assert.deepEqual([wornId(rain), wornId({ id: 'luna' }), wornId(wearing('luna', features)), wornId(wearing('theirs', null))], ['made-rain', 'luna', 'luna', 'theirs']);
  const odd = [{ id: 'made-x', name: 'X', base: 'theirs' }, { id: 'luna', name: 'X', base: 'luna' }, { id: 'made-', name: 'X', base: 'luna' }, { id: 'made-y', base: 'luna' }, 5, null];
  assert.deepEqual([madeThemes({ madeThemes: odd }), madeThemes({ madeThemes: 'x' }), madeThemes(null)], [[], [], []], 'only a made one, on one of Margin\'s own');
});

test('what\'s kept for a made theme is its own, never the one\'s it\'s drawn with', () => {
  assert.deepEqual([chosenOf(settings, rain).tint, chosenOf(settings, { id: 'luna' }).tint], ['most', 'none']);
  assert.deepEqual([schemeOf(settings, rain), schemeOf(settings, { id: 'luna' })], ['dark', 'light']);
  assert.deepEqual([chosenSide(settings, wornId(rain)), chosenSide(settings, 'luna')], ['right', 'left']);
  assert.notDeepEqual(panelScheme({ id: 'luna' }, settings), {}, 'Luna\'s panels in the palette chosen for it');
  assert.deepEqual(panelScheme(rain, settings), {}, 'not in the made one\'s');
});

test('a space has it, in its own light or dark', () => {
  assert.deepEqual(themeChoices(features).find((c) => c.id === 'made-rain'), { id: 'made-rain', name: 'Rainy Evening' });
  assert.equal(spaceThemeId(state.spaces[1], settings, features), 'made-rain');
  assert.deepEqual([spaceScheme(state, 'b', features), spaceScheme(state, 'a', features), spaceDark(state, 'b', features, false)], ['dark', 'light', true]);
  assert.deepEqual([...spacesByTheme(state, features)].map(([id, used]) => [id, used.map((s) => s.id)]), [['luna', ['a']], ['made-rain', ['b']]]);
  assert.equal(spaceThemeId(state.spaces[1], settings, { spaceThemes: true }), 'arcadia', 'gone: the profile\'s');
});

test('Settings shows and saves under the name worn', () => {
  const theme = { ...rain, name: 'Rainy Evening', settings: { blur: { type: 'number', default: 2, min: 0, max: 9, label: 'Blur' } }, layout: { sides: ['left', 'right'] } };
  const fields = settingsFields(settings, features, { theme, spaceTheme: 'made-rain' });
  const of = (id: string) => fields.find((f) => f.id === id)!;
  assert.match(of('themeStore').status, /This space uses Rainy Evening\./);
  assert.equal(of('themeSetting:blur').value, '3');
  assert.equal(of('sidebarSideOf:made-rain').value, 'right');
  assert.deepEqual(saveThemeField(of('themeSetting:blur'), '5', theme)?.payload, { themeId: 'made-rain', patch: { blur: 5 } });
  assert.deepEqual(saveField(of('sidebarSideOf:made-rain'), 'left', settings)?.payload, { patch: { sidebarSides: { luna: 'left', 'made-rain': 'left' } } });
});

test('a theme made here is called by its own name, any other by its package’s', () => {
  const features = { madeThemes: [{ id: 'made-abc12345', name: 'Winter hush', base: 'blank', at: 1, wish: '' }] };
  assert.equal(nameShown({ worn: 'made-abc12345', name: 'Blank' }, features), 'Winter hush');
  assert.equal(nameShown({ worn: 'arcadia', name: 'Arcadia' }, features), 'Arcadia');
  assert.equal(nameShown({ worn: 'made-gone1234', name: 'Blank' }, null), 'Blank');
});
