// Show Toolbar and Hide Toolbar (app/shared/ui/toolbar-shown.ts): how a theme starts, what's chosen in it, where the address,
// Back, Forward and Reload are then, and what the button, the command and a private window ask the app for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownToolbar, toolbarPatch, toolbarPlace, toolbarShown, toolbarTitle } from '../app/shared/ui/toolbar-shown.ts';
import { keptValues } from '../app/shared/ui/theme-made.ts';
import { OWN_TOOLBAR, PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { requestFor } from '../app/shared/ui/actions.ts';
import { privateMay, privateRequest } from '../app/shared/ui/private-window.ts';

const theme = (id: string, worn?: string) => ({ id, ...(worn && { worn }) });
const chosen = (all: Record<string, boolean>, more = {}) => ({ themes: Object.fromEntries(Object.entries(all).map(([id, on]) => [id, toolbarPatch(on)])), ...more });

test('a theme starts as it was drawn: one with a bar of its own shown, the others hidden', () => {
  for (const id of PACKAGE_THEMES) assert.equal(toolbarShown({}, theme(id)), OWN_TOOLBAR.includes(id), id);
  assert.ok(OWN_TOOLBAR.every((id) => PACKAGE_THEMES.includes(id)));
  assert.equal(toolbarShown(null, theme('arcadia')), false);
});

test('what\'s chosen in a theme is that theme\'s alone, before the one switch there was for all of them', () => {
  const s = chosen({ luna: false, arcadia: true });
  assert.deepEqual(['luna', 'arcadia', 'fluent', 'dos'].map((id) => toolbarShown(s, theme(id))), [false, true, true, false]);
  const before = chosen({ luna: false }, { pageToolbar: true });
  assert.deepEqual(['luna', 'arcadia', 'dos'].map((id) => toolbarShown(before, theme(id))), [false, true, true]);
  assert.equal(toolbarShown({ themes: { luna: { marginToolbar: 'gone' } } }, theme('luna')), true, 'what isn\'t one: as it starts');
  // A theme made here: by its own name, not the one it's drawn with.
  assert.equal(toolbarShown(chosen({ luna: false }), theme('luna', 'made-12345678')), true);
  assert.equal(toolbarShown(chosen({ 'made-12345678': false }), theme('luna', 'made-12345678')), false);
});

test('a theme made from nothing has a bar of its own in a framed window', () => {
  const made = (window: string) => ({ themes: { 'made-12345678': keptValues({ window }) } });
  assert.equal(ownToolbar(theme('blank', 'made-12345678'), made('frame')), true);
  assert.equal(ownToolbar(theme('blank', 'made-12345678'), made('dock')), false);
});

test('never two bars: the theme\'s while its sidebar is docked, else Margin\'s; hidden, the sidebar', () => {
  const at = (shown: boolean, own: boolean, page: boolean) => [true, false].map((docked) => toolbarPlace({ shown, own, page }, docked));
  assert.deepEqual(at(true, true, true), ['theme', 'page']);
  assert.deepEqual(at(true, false, true), ['page', 'page']);
  assert.deepEqual(at(false, true, true), ['sidebar', 'sidebar']);
  assert.deepEqual(at(false, false, true), ['sidebar', 'sidebar']);
  assert.deepEqual(at(true, true, false), ['theme', 'sidebar'], 'Windows: none of Margin\'s');
});

test('one press: the other way, in the theme in front; its words say which', () => {
  const press = (toolbar: unknown) => requestFor('toolbar.toggle', undefined, { state: null, ui: { windowId: 1, toolbar } } as any) as any;
  for (const shown of [true, false]) {
    const r = press({ theme: 'luna', shown });
    assert.deepEqual([r.kind, r.type, r.payload.themeId, r.payload.patch], ['send', 'updateThemeSettings', 'luna', toolbarPatch(!shown)]);
  }
  assert.equal(press(null).kind, 'none', 'nothing to show or hide');
  assert.deepEqual([toolbarTitle(true), toolbarTitle(false)], ['Hide Toolbar', 'Show Toolbar']);
});

test('a private window shows and hides its own, and changes nothing else of a theme', () => {
  const ask = (payload: Record<string, unknown>) => privateRequest('updateThemeSettings', payload, { windowId: 2, rows: [] });
  assert.equal(privateMay('toolbar.toggle'), true);
  assert.deepEqual(ask({ themeId: 'luna', patch: toolbarPatch(false) }), { type: 'updateThemeSettings', payload: { windowId: 2, themeId: 'luna', patch: toolbarPatch(false) } });
  for (const bad of [{}, { themeId: 'luna' }, { themeId: '', patch: toolbarPatch(true) }, { themeId: 'luna', patch: { marginToolbar: null } },
    { themeId: 'luna', patch: { marginAccent: 'ice' } }, { themeId: 'luna', patch: { ...toolbarPatch(true), marginAccent: 'ice' } }]) assert.equal(ask(bad), null, JSON.stringify(bad));
});
