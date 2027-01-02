// Settings for themes (ui/settings-form.ts, docs/phase6-themes.md §3): the
// theme choice with imported themes, Import Theme… and Remove (Margin.app
// only), the active theme's own settings from its theme.json (their words
// capped, with nothing that reorders or hides text), what each saves, and
// the prompt Remove asks first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsFields, saveThemeField, removePrompt, userThemeList, themeText, type SettingsField } from '../app/shared/ui/settings-form.ts';
import { PREVIEW_MS } from '../app/shared/ui/theme-preview.ts';
import { readFileSync } from 'node:fs';
import { sidebarMost, sidebarWithin, themeOwnSettings } from '../app/shared/ui/theme-schema.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';

const LIST = [{ id: 'mine', name: 'Mine', version: '1.2.0', author: 'Me', bytes: 9 }, { id: 'arcadia', name: 'Fake Arcadia' }, { id: '../x', name: 'Bad' }, { id: 'rtl', name: 'Safe‮txt.exe', version: '1.0.0', author: 'A​B' }];
const THEME = {
  id: 'mine', name: 'Mine⁦',
  settings: {
    accent: { type: 'color', default: '#ff3366', label: 'Accent colour' },
    width: { type: 'length', default: '252px', min: 200, max: 360, step: 4, label: 'Sidebar width' },
    dense: { type: 'toggle', default: false },
    rows: { type: 'number', default: 8, min: 4, max: 12 },
    shape: { type: 'choice', default: 'square', choices: ['square', 'round'], label: 'x'.repeat(60) },
  },
};
const byId = (fields: SettingsField[]) => Object.fromEntries(fields.map((f) => [f.id, f]));

test('the theme choice lists the built-ins, then the imported themes by name (only valid ids, never a built-in\'s twice)', () => {
  const f = byId(settingsFields({ theme: 'mine' }, { userThemes: LIST }));
  assert.deepEqual(f.theme.options.map((o) => o.id), [...PACKAGE_THEMES, 'mine', 'rtl']);
  assert.equal(f.theme.value, 'mine');
  assert.equal(f.theme.options.find((o) => o.id === 'rtl')!.label, 'Safetxt.exe', 'bidi controls out');
  assert.equal(byId(settingsFields({ theme: 'gone' }, { userThemes: LIST })).theme.value, 'arcadia', 'an id no longer listed: Arcadia');
});

test('Import Theme… and each imported theme with Remove: in Margin.app only', () => {
  assert.equal(byId(settingsFields({}, { userThemes: LIST })).themeImport, undefined, 'not in a page');
  const f = byId(settingsFields({}, { importThemes: true, userThemes: LIST }));
  assert.equal(f.themeImport.isButton, true);
  // What each does, on a line of its own under its button: a copy, or a folder followed.
  assert.match(f.themeImportAbout.label, /copy of a theme, from a \.margintheme file or a folder.*import it again to update it/);
  assert.match(f.themeLinkAbout.label, /making or editing a theme: links its folder instead of copying it/);
  assert.equal(f.themeImportAbout.isInfo, true);
  assert.equal(f.themeImport.status, '', 'the button\'s status is for what happened');
  assert.equal(f['userTheme:mine'].label, '“Mine” 1.2.0 · by Me · a copy');
  assert.equal(f['removeTheme:mine'].label, 'Remove “Mine”');
  assert.equal(f['userTheme:rtl'].label, '“Safetxt.exe” 1.0.0 · by AB · a copy');
  assert.equal(f['removeTheme:arcadia'], undefined, 'a built-in can\'t be removed');
  const status = byId(settingsFields({}, { importThemes: true }, { status: { themeImport: { text: 'Margin can’t use that theme: …', error: true }, theme: { text: 'Margin couldn’t draw…', error: true } } }));
  assert.equal(status.themeImport.error, true);
  assert.equal(status.theme.status, 'Margin couldn’t draw…', 'why Margin fell back, under the choice');
});

test('the active theme\'s own settings, from its theme.json: Margin\'s inputs, its labels capped and cleaned, marked as the theme\'s', () => {
  const fields = settingsFields({ themes: { mine: { width: '300px', accent: 'url(x)', dense: true } } }, {}, { theme: THEME });
  const f = byId(fields);
  assert.equal(f.themeSettings.isGroup, true);
  assert.equal(f.themeSettings.label, 'Settings of “Mine”');
  assert.equal(f['themeSetting:accent'].isColor, true);
  assert.equal(f['themeSetting:accent'].value, '#ff3366', 'a saved value its spec refuses: the default');
  assert.equal(f['themeSetting:width'].isNumber, true);
  assert.equal(f['themeSetting:width'].value, '300', 'a length shown as its number');
  assert.equal(f['themeSetting:width'].step, '4');
  assert.equal(f['themeSetting:dense'].checked, true);
  assert.equal(f['themeSetting:dense'].label, 'dense', 'no label: its name');
  assert.deepEqual(f['themeSetting:shape'].options.map((o) => o.id), ['square', 'round']);
  assert.equal(f['themeSetting:shape'].label.length, 40);
  assert.ok(fields.filter((x) => x.id.startsWith('themeSetting:')).every((x) => x.fromTheme));
  assert.equal(settingsFields({}, {}, { theme: { id: 'x', name: 'X', settings: {} } }).some((x) => x.id === 'themeSettings'), false, 'none: no heading');
});

test('the theme\'s own settings come after Margin\'s in Appearance, under a heading of their own: Margin\'s rows never sit under "Settings of …"', () => {
  const keys = JSON.parse(readFileSync(new URL('./fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).mac; // (the core's: drawn once it said them)
  const ids = settingsFields({}, { importThemes: true, userThemes: LIST, shortcuts: keys }, { theme: THEME }).map((x) => x.id);
  const heading = ids.indexOf('themeSettings');
  const next = ids.indexOf('themesGroup');
  assert.ok(heading > 0 && next > heading + 1, 'its heading, then the one of the themes added');
  assert.ok(ids.slice(heading + 1, next).every((id) => id.startsWith('themeSetting:')), 'only the theme\'s rows between the two headings');
  for (const id of ['theme', 'sidebarSide', 'frameWhenHidden', 'instantHighlights']) assert.ok(ids.indexOf(id) < heading, `${id} before the theme's own`);
  assert.deepEqual(ids.slice(next + 1, next + 5), ['themeImport', 'themeImportAbout', 'themeLink', 'themeLinkAbout'], 'adding one, then those added');
  assert.ok(ids.indexOf('removeTheme:mine') > next);
});

test('saving a theme\'s own setting: updateThemeSettings for that theme only, checked against its spec', () => {
  const f = byId(settingsFields({}, {}, { theme: THEME }));
  assert.deepEqual(saveThemeField(f['themeSetting:width'], '320', THEME), { type: 'updateThemeSettings', payload: { themeId: 'mine', patch: { width: '320px' } } });
  assert.equal(saveThemeField(f['themeSetting:width'], '999', THEME), null, 'over its max');
  // Each a valid value: saved (null only when refused).
  assert.deepEqual(saveThemeField(f['themeSetting:accent'], '#00ff00', THEME)!.payload.patch, { accent: '#00ff00' });
  assert.equal(saveThemeField(f['themeSetting:accent'], 'url(https://evil.test/)', THEME), null);
  assert.deepEqual(saveThemeField(f['themeSetting:rows'], '10', THEME)!.payload.patch, { rows: 10 });
  assert.deepEqual(saveThemeField(f['themeSetting:dense'], true, THEME)!.payload.patch, { dense: true });
  assert.deepEqual(saveThemeField(f['themeSetting:shape'], 'round', THEME)!.payload.patch, { shape: 'round' });
  assert.equal(saveThemeField(f['themeSetting:shape'], 'triangle', THEME), null);
  // A field of which only its id matters here.
  assert.equal(saveThemeField({ id: 'theme' } as SettingsField, 'x', THEME), null, 'not a theme setting');
  assert.equal(saveThemeField(f['themeSetting:width'], '320', null), null, 'no theme');
});

// Margin's one sidebar width (2026-12-09): a space with another theme keeps the sidebar as wide as the space before it.
test('the sidebar\'s width: Margin\'s one (sharedSidebarWidth), every theme\'s as near as it allows, over its own saved one', () => {
  const WIDE = { settings: { sidebarWidth: { type: 'number', default: 260, min: 160, max: 500 } }, layout: { sidebarMin: 160, sidebarMax: 500 } };
  const BOX = { settings: { sidebarWidth: { type: 'length', default: '252px', min: 200, max: 360 } }, layout: { sidebarMin: 200, sidebarMax: 360 } };
  const NONE = { settings: { dense: { type: 'toggle', default: false } } };
  const themes = { arcadia: { sidebarWidth: 330, tint: 'red' }, boxy: { sidebarWidth: '300px' }, none: { dense: true } };
  // None set yet: each theme's own as saved.
  assert.deepEqual(themeOwnSettings({ themes }, WIDE, 'arcadia'), { sidebarWidth: 330, tint: 'red' });
  assert.equal(themeOwnSettings({}, WIDE, 'arcadia'), null);
  // Set: over every theme's own, in its type, within its limits (the setting's and the layout's).
  assert.deepEqual(themeOwnSettings({ themes, sharedSidebarWidth: 280 }, WIDE, 'arcadia'), { sidebarWidth: 280, tint: 'red' });
  assert.deepEqual(themeOwnSettings({ themes, sharedSidebarWidth: 280 }, BOX, 'boxy'), { sidebarWidth: '280px' });
  assert.deepEqual(themeOwnSettings({ themes, sharedSidebarWidth: 480 }, BOX, 'boxy'), { sidebarWidth: '360px' }, 'past its max: its max');
  assert.deepEqual(themeOwnSettings({ themes, sharedSidebarWidth: 170 }, BOX, 'boxy'), { sidebarWidth: '200px' }, 'under its min: its min');
  assert.deepEqual(themeOwnSettings({ sharedSidebarWidth: 291.6 }, BOX, 'boxy'), { sidebarWidth: '292px' }, 'whole px; none saved of its own');
  assert.deepEqual(themeOwnSettings({ themes, sharedSidebarWidth: 280 }, NONE, 'none'), { dense: true }, 'a theme without the setting: its own');
  for (const bad of ['280', '280px', null, NaN, Infinity, {}]) assert.deepEqual(themeOwnSettings({ themes, sharedSidebarWidth: bad }, WIDE, 'arcadia'), { sidebarWidth: 330, tint: 'red' }, `not a width: ${String(bad)}`);
  // Settings has no field for it (2026-12-10: the sidebar's edge sets it); a theme's other settings still shown.
  const T = { id: 'boxy', name: 'Boxy', ...BOX, settings: { ...BOX.settings, dots: { type: 'toggle', default: true, label: 'Dots' } } };
  const f = byId(settingsFields({ themes, sharedSidebarWidth: 280 }, {}, { theme: T }));
  assert.equal(f['themeSetting:sidebarWidth'], undefined);
  assert.ok(f['themeSettings'] && f['themeSetting:dots'], 'its other settings, under its group');
  const A = { id: 'arcadia', name: 'Arcadia', ...WIDE };
  const fa = byId(settingsFields({}, {}, { theme: A }));
  assert.equal(fa['themeSetting:sidebarWidth'], undefined);
});

test('Remove asks first, in Margin\'s words around the theme\'s name', () => {
  const p = removePrompt('removeTheme:mine', LIST)!; // a listed theme: asked
  assert.equal(p.id, 'remove-theme:mine');
  assert.equal(p.text, 'Remove “Mine”? Windows using it go back to Arcadia.');
  assert.deepEqual(p.actions.map((a) => a.id), ['remove', 'cancel']);
  // (Margin.app's own window, a theme per space: which spaces change, to what, and what becomes of the theme.)
  const says = (names: string[], entry: object = {}) => removePrompt('removeTheme:mine', [{ ...LIST[0], ...entry }], { names, next: 'Material' })!.text;
  assert.equal(says(['Work']), 'Remove “Mine”? Work uses it and will change to Material. Margin’s copy is deleted.');
  assert.equal(says(['Work', 'Studio']), 'Remove “Mine”? Work and Studio use it and will change to Material. Margin’s copy is deleted.');
  assert.equal(says(['A', 'B', 'C'], { linked: true }), 'Remove “Mine”? A, B and C use it and will change to Material. Its folder stays where it is.');
  assert.equal(says([...'ABCDEF']), 'Remove “Mine”? 6 spaces use it and will change to Material. Margin’s copy is deleted.');
  assert.equal(says([], { store: {} }), 'Remove “Mine”? You can get it again from the theme store.');
  assert.equal(removePrompt('removeTheme:arcadia', LIST), null);
  assert.equal(removePrompt('removeTheme:nope', LIST), null);
  assert.equal(removePrompt('theme', LIST), null);
  assert.deepEqual(userThemeList('x'), []);
  assert.equal(themeText('a‮b', 10), 'ab');
  assert.equal(themeText('x'.repeat(50), 10), `${'x'.repeat(9)}…`);
});

test('a preview ends by itself after 30 s', () => { assert.equal(PREVIEW_MS, 30_000); });

test('a sidebar dragged wide is drawn within its part of a small window, and as wide as saved in a larger one', () => {
  const WIDE = { settings: { sidebarWidth: { type: 'number', default: 260, min: 160, max: 500 } }, layout: { sidebarMin: 160, sidebarMax: 500 } };
  const COLS = { settings: { sidebarWidth: { type: 'length', default: '252px', min: 198, max: 495, step: 9 } }, layout: { sidebarMin: 198, sidebarMax: 495 } };
  const own = { sidebarWidth: 500, tint: 'red' };
  assert.equal(sidebarWithin(own, WIDE, 1710), own, 'room for it: the same settings');
  assert.deepEqual(sidebarWithin(own, WIDE, 700), { sidebarWidth: 315, tint: 'red' });
  assert.deepEqual(own, { sidebarWidth: 500, tint: 'red' }, 'what\'s saved is as it was');
  assert.deepEqual(sidebarWithin({ sidebarWidth: '495px' }, COLS, 700), { sidebarWidth: '315px' }, 'on its own steps');
  assert.equal(sidebarMost(COLS, 710) % 9, 0);
  assert.deepEqual(sidebarWithin(null, WIDE, 500), { sidebarWidth: 225 }, 'its default too');
  assert.equal(sidebarMost(WIDE, 300), 160, 'never under the theme\'s least');
  assert.equal(sidebarWithin(own, WIDE, 0), own, 'no window yet');
  assert.equal(sidebarWithin(null, { settings: {} }, 500), null, 'a theme without the setting');
});
