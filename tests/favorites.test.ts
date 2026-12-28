// Favorites as the page draws them: global ones in every space, a profile's own, the column layout, a favorite's
// drifted tab never in Today, its menu, the favoritesScope setting and the drag rules. What adding, moving, renaming
// and closing a favorite does to the state (the cap of 12 per scope, a favorite's tab closed without archiving) is
// margin-core's library's, spec'd by tests/fixtures/library/cases/recorded-favorites.json and the core's own tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../extension/shared/view.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { menuItems } from '../app/shared/ui/behaviors/menu-items.ts';
import { dropAction, dropTarget } from '../app/shared/ui/behaviors/drop-rules.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { settingsFields, saveField } from '../app/shared/ui/settings-form.ts';
import { favoriteRefusal } from '../app/shared/ui/room.ts';
import { favoriteScopeOf } from '../extension/shared/pinned-rules.ts';
import { PERSONAL, plainState } from './ui/plain-state.ts';

const WORK = { id: 'work', name: 'Work', emoji: '💼', color: '#0984e3' };
const MAIL = { id: 'fav-1', scope: 'global', url: 'https://mail.example/', title: 'Mail', pos: 0 };
const NOTES = { id: 'fav-2', scope: 'global', url: 'app://com.apple.Notes', title: 'Notes', target: { kind: 'app', bundleId: 'com.apple.Notes', name: 'Notes' }, pos: 1 };
const sites = Array.from({ length: 10 }, (_, i) => ({ id: `fav-${i + 3}`, scope: 'global', url: `https://site${i + 3}.example/`, title: `Site ${i + 3}`, pos: i + 2 }));

test('M2.3 favorites: global by default across spaces, optional per-profile scope, column layout', () => {
  const spaces = [PERSONAL, WORK];
  // Visible in Personal AND Work when favoritesScope === 'global'.
  let s = plainState({ spaces, windows: { 1: 'personal' }, favorites: [MAIL, NOTES] });
  const vmPersonal = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.equal(vmPersonal.favorites.hasItems, true);
  assert.equal(vmPersonal.favorites.columns, 2);
  assert.deepEqual(vmPersonal.favorites.items.map((f) => f.id), ['fav-1', 'fav-2']);

  s = plainState({ spaces, windows: { 1: 'work' }, favorites: [MAIL, NOTES] });
  const vmWork = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.deepEqual(vmWork.favorites.items.map((f) => f.id), ['fav-1', 'fav-2'], 'global favorites persist across Space switches');

  // Twelve (the cap): four columns.
  s = plainState({ spaces, windows: { 1: 'work' }, favorites: [MAIL, NOTES, ...sites] });
  const vm12 = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.equal(vm12.favorites.columns, 4);

  // Per-profile scope isolates favorites from global.
  const settings = { favoritesScope: 'profile' };
  const profileScope = favoriteScopeOf(plainState({ spaces, settings }), 'work');
  s = plainState({ spaces, windows: { 1: 'work' }, settings, favorites: [MAIL, NOTES, ...sites, { id: 'fav-p1', scope: profileScope, url: 'https://work.example/', title: 'Work', pos: 0 }] });
  const vmProfile = buildViewModel({ state: s, ui: { windowId: 1 } });
  assert.deepEqual(vmProfile.favorites.items.map((f) => f.id), ['fav-p1']);
});

test('M2.3 favorites: sticky binding survives sub-navigation, marks drifted, excludes from Today, and resets cleanly', () => {
  const s = plainState({
    windows: { 1: 'personal' },
    favorites: [{ id: 'fav-gh', scope: 'global', url: 'https://github.com/', title: 'GitHub', pos: 0 }],
    tabs: [{ id: 20, url: 'https://github.com/pulls', title: 'Pull Requests', active: true, favoriteId: 'fav-gh' }],
  });

  const sb = V.sidebar(s, 1);
  assert.equal(sb.tabs.length, 0, 'favorite-bound tab never leaks into Today');
  assert.equal(sb.favorites[0].tabId, 20);
  assert.equal(sb.favorites[0].drifted, true);
  assert.equal(sb.favorites[0].rootUrl, 'https://github.com/');

  const vm = buildViewModel({ state: s, ui: { windowId: 1, tabId: 20 } });
  const menu = menuItems({ kind: 'favorite', id: 'fav-gh' }, { state: s, space: vm.space, favorites: vm.favorites });
  assert.equal(menu[0].label, 'Reset to Favorite URL');
  assert.equal(menu[0].action, 'favorite.reset');
  assert.equal(checkAction('favorite.reset', 'fav-gh', contextFromState(s)).ok, true);
  assert.deepEqual(requestFor('favorite.reset', 'fav-gh', { state: s, ui: { windowId: 1 } }), { kind: 'send', type: 'resetFavorite', payload: { favoriteId: 'fav-gh', windowId: 1 } });
});

test('M2.3 favorites: the favoritesScope setting and the favorites\' drag rules', () => {
  const f1 = 'fav-f001', f2 = 'fav-f002';
  // Settings form exposes favoritesScope toggle.
  const fields = settingsFields({ favoritesScope: 'global' }, {});
  const scopeField = fields.find((f) => f.id === 'favoritesScope');
  assert.ok(scopeField);
  assert.deepEqual(saveField(scopeField, 'profile', {}), { type: 'updateSettings', payload: { patch: { favoritesScope: 'profile' } } });

  // Drag rules for favorites.
  assert.deepEqual(dropAction({ kind: 'tab', id: 5 }, dropTarget({ kind: 'tab', id: 5 }, { zone: 'favorites', rows: [f2, f1], favorite: null, x: 0 }, null)!), { name: 'favorite.addAt', arg: { tab: 5, before: null } });
  // (In the place pointed at: before the tile, or the one after it.)
  const place = (x: number, favorite: string) => dropAction({ kind: 'pin', id: 'p1' }, dropTarget({ kind: 'pin', id: 'p1' }, { zone: 'favorites', rows: [f2, f1], favorite, x }, null)!);
  assert.deepEqual(place(0.2, f2), { name: 'favorite.addPinAt', arg: { pin: 'p1', before: f2 } });
  assert.deepEqual(place(0.8, f2), { name: 'favorite.addPinAt', arg: { pin: 'p1', before: f1 } });
  assert.deepEqual(place(0.8, f1), { name: 'favorite.addPinAt', arg: { pin: 'p1', before: null } });
  assert.deepEqual(requestFor('favorite.addPinAt', { pin: 'p1', before: f1 }, { state: null, ui: { windowId: 1 } }), { kind: 'send', type: 'addFavorite', payload: { pinId: 'p1', beforeId: f1, windowId: 1 } });
  assert.deepEqual(dropAction({ kind: 'favorite', id: f1 }, dropTarget({ kind: 'favorite', id: f1 }, { zone: 'favorites', rows: [f2, f1], favorite: f2, x: 0.2 }, null)!), { name: 'favorite.move', arg: { favorite: f1, before: f2 } });
  assert.deepEqual(dropAction({ kind: 'favorite', id: f1 }, dropTarget({ kind: 'favorite', id: f1 }, { zone: 'tabs', rows: [], tab: null, y: 0 }, null)!), { name: 'favorite.toTabs', arg: f1 }, 'a tab from then on, open or not');
  assert.deepEqual(requestFor('favorite.toTabs', f1, { state: null, ui: { windowId: 1 } }), { kind: 'send', type: 'removeFavorite', payload: { favoriteId: f1, keep: true, windowId: 1 } });
  // On the pins: a pin there.
  const pinned = dropAction({ kind: 'favorite', id: f1 }, dropTarget({ kind: 'favorite', id: f1 }, { zone: 'pins', row: { kind: 'pin', id: 'p1', folder: null }, y: 0.2 }, null)!);
  assert.deepEqual(pinned, { name: 'favorite.pinAt', arg: { favorite: f1, folder: null, before: 'p1' } });
  assert.deepEqual(requestFor(pinned.name, pinned.arg, { state: null, ui: { windowId: 1 } }), { kind: 'send', type: 'pinFavorite', payload: { favoriteId: f1, folderId: null, beforeId: 'p1', windowId: 1 } });
  assert.equal(dropTarget({ kind: 'favorite', id: f1 }, { zone: 'space', spaceId: 'x' }, null), null, 'every space has it already');
});

test('favorites: a full grid, or a page there already, is said and not refused in silence', () => {
  const favorites = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `fav-${i}`, scope: 'global', url: `https://site${i}.example/`, title: `Site ${i}`, pos: i }));
  const s = plainState({ tabs: [{ id: 5, url: 'https://new.example/', title: 'New' }] });
  const item = (n: number, url?: string) => {
    const state = { ...s, favorites: favorites(n), ...(url ? { tabs: { 5: { ...s.tabs[5], url } } } : {}) } as typeof s;
    return menuItems({ kind: 'tab', id: 5 }, { state, space: buildViewModel({ state, ui: { windowId: 1 } }).space }).find((i) => i.label === 'Add to Favorites');
  };
  assert.deepEqual([item(11)?.inert, item(11)?.hint], [undefined, undefined]);
  assert.deepEqual([item(12)?.inert, item(12)?.hint], [true, 'Favorites Are Full (12)']);
  assert.deepEqual([item(12, 'https://site3.example/')?.inert, item(12, 'https://site3.example/')?.hint], [true, 'Already a Favorite']);
  assert.equal(favoriteRefusal({ ...s, favorites: favorites(12).map((f) => ({ ...f, scope: 'profile:x' })) } as typeof s, 'personal', 'https://new.example/'), null, 'each scope its own');
});
