// The behaviors' pure parts (app/shared/ui/behaviors/): where a dragged row
// goes (today's rules, themes/arcadia/sidebar.js dropTarget), the action a
// drop runs, where a moved tab lands in the window's order, and what each
// context menu holds; and how the view model shows menus and the space
// editor. The behaviors themselves run in real engines:
// tests/theme/behaviors.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropAction, dropTarget, levelIds, stays, type Drag, type Over, type Target } from '../app/shared/ui/behaviors/drop-rules.ts';
import { CONFIRM_LABEL, SPACE_COLORS, menuItems, type MenuItem, type MenuTarget } from '../app/shared/ui/behaviors/menu-items.ts';
import { buildViewModel, type UiState } from '../app/shared/ui/view-model.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { smallState, W } from './ui/fixtures.ts';
import { PACKAGE_THEME_NAMES } from '../app/shared/ui/themes/packages.ts';

const state = smallState();
const vm = (ui: UiState = {}) => buildViewModel({ state, ui: { windowId: W, ...ui } });
const space = vm().space;
// Drags (ui/behaviors/drop-rules.ts Drag), a pin's and a folder's also a row a drop names.
const tab = (id: number): { kind: 'tab', id: number } => ({ kind: 'tab', id });
const pin = (id: string): { kind: 'pin', id: string } => ({ kind: 'pin', id });
const folder = (id: string): { kind: 'folder', id: string } => ({ kind: 'folder', id });
const today = space.today.map((t) => t.id);
type PinsRow = Extract<Over, { zone: 'pins' }>['row'];
const pinsOver = (row: PinsRow, y: number): Over => ({ zone: 'pins', row, y });
const pinRow = (id: string, folderId: string | null = null): PinsRow => ({ kind: 'pin', id, folder: folderId });
const folderRow = (id: string): PinsRow => ({ kind: 'folder', id, folder: null });

test('the fixture: Home\'s pinned area and its tabs, as the sidebar shows them', () => {
  assert.deepEqual(levelIds(space, null), ['f1', 'pd', 'f2'], 'folders and the loose pin, in order');
  assert.deepEqual(levelIds(space, 'f1'), ['pa', 'pb']);
  assert.deepEqual(levelIds(space, 'f2'), ['pc']);
  assert.deepEqual(levelIds(space, 'gone'), []);
  assert.deepEqual(today, [15, 14, 12, 16], 'the tabs no pin shows, newest first (16: the other window\'s, the list is the space\'s)');
});

test('drop rules: selected pins move together even when the first pin is already beside the target', () => {
  const group = { ...pin('pd'), groupPins: new Set(['pd', 'pb']) };
  assert.deepEqual(dropTarget(group, pinsOver(pinRow('pa', 'f1'), 0.9), space), {
    folderId: 'f1', beforeId: null, row: pin('pa'), side: 'after',
  });
  assert.equal(dropTarget(group, pinsOver(pinRow('pb', 'f1'), 0.9), space), null);
  assert.deepEqual(dropTarget({ ...group, id: 'pb' }, pinsOver(folderRow('f1'), 0.5), space), { into: 'f1' });
  assert.deepEqual(dropTarget(group, pinsOver(folderRow('f2'), 0.1), space), {
    folderId: null, beforeId: 'f2', row: folder('f2'), side: 'before',
  });
});

test('drop rules: a tab on another space\'s chip moves there; nothing else drops on a chip', () => {
  assert.deepEqual(dropTarget(tab(14), { zone: 'space', spaceId: 'work' }, space), { space: 'work' });
  assert.equal(dropTarget(tab(14), { zone: 'space', spaceId: 'home' }, space), null, 'its own space');
  assert.deepEqual(dropTarget(pin('pa'), { zone: 'space', spaceId: 'work' }, space), { space: 'work' }, 'a pin and a folder go there as pins');
  assert.deepEqual(dropTarget(folder('f1'), { zone: 'space', spaceId: 'work' }, space), { space: 'work' });
  assert.equal(dropTarget(pin('pa'), { zone: 'space', spaceId: 'home' }, space), null);
});

test('drop rules: in the tabs, before or after the tab there, never where it is already; a pin there is unpinned', () => {
  // (The fixture's tabs are all open: their ids are numbers.)
  const over = (t: number | null, y: number): Over => ({ zone: 'tabs', rows: today as number[], tab: t, y });
  assert.deepEqual(dropTarget(tab(15), over(12, 0.7), space), { tab: 12, side: 'after' });
  assert.deepEqual(dropTarget(tab(15), over(12, 0.2), space), { tab: 12, side: 'before' });
  assert.deepEqual(dropTarget(tab(12), over(15, 0.2), space), { tab: 15, side: 'before' });
  assert.equal(dropTarget(tab(15), over(14, 0.2), space), null, 'just below itself: where it is');
  assert.equal(dropTarget(tab(12), over(14, 0.8), space), null, 'just above itself');
  assert.equal(dropTarget(tab(14), over(14, 0.5), space), null, 'on itself');
  assert.equal(dropTarget(tab(14), over(null, 0), space), null, 'no row at all');
  assert.deepEqual(dropTarget(pin('pa'), over(12, 0.6), space), { unpin: true, tab: 12, side: 'after' }, 'a pin goes between the tabs too');
  assert.deepEqual(dropTarget({ kind: 'favorite', id: 'fa' }, over(12, 0.2), space), { unfavorite: true, tab: 12, side: 'before' });
  assert.deepEqual(dropTarget(pin('pa'), over(null, 0), space), { unpin: true }, 'no tabs yet: the list itself');
  assert.equal(dropTarget(folder('f1'), over(12, 0.5), space), null, 'a folder never goes among the tabs');
});

test('drop rules: a split goes as one row among the tabs and to another space, nowhere else; a tab beside it names one of its panes', () => {
  // (Its row by the split's id, the move by one of its panes: `tab`, `beside`.)
  const split: Drag = { kind: 'split', id: 'sp', tab: 14 };
  const over = (row: number | string | null, y: number, beside?: number): Over => ({ zone: 'tabs', rows: [15, 'sp', 12], tab: row, y, ...(beside == null ? {} : { beside }) });
  assert.deepEqual(dropTarget(split, over(12, 0.7), space), { tab: 12, side: 'after' });
  assert.equal(dropTarget(split, over(15, 0.7), space), null, 'just below it: where it is');
  assert.equal(dropTarget(split, over('sp', 0.2, 14), space), null, 'on itself');
  assert.deepEqual(dropTarget(tab(12), over('sp', 0.2, 14), space), { tab: 14, side: 'before' });
  assert.equal(dropTarget(tab(12), over('sp', 0.8, 14), space), null, 'just below it already');
  assert.deepEqual(dropTarget(split, { zone: 'space', spaceId: 'work' }, space), { space: 'work' });
  assert.equal(dropTarget(split, { zone: 'space', spaceId: 'home' }, space), null, 'its own space');
  for (const where of [pinsOver(null, 0), pinsOver(folderRow('f1'), 0.6), { zone: 'folder', folder: 'f1' }, { zone: 'favorites', rows: [], favorite: null, x: 0 }] as Over[]) {
    assert.equal(dropTarget(split, where, space), null, where.zone);
  }
  assert.deepEqual(dropAction(split, { tab: 12, side: 'after' }), { name: 'tab.move', arg: { tab: 14, nextTo: 12, side: 'after' } });
  assert.deepEqual(dropAction(split, { space: 'work' }), { name: 'tab.moveToSpace', arg: { tab: 14, space: 'work' } });
});

test('drop rules: on a folder\'s row, its top quarter is before it and the rest into it', () => {
  assert.deepEqual(dropTarget(tab(14), pinsOver(folderRow('f1'), 0.1), space), { folderId: null, beforeId: 'f1', row: folder('f1'), side: 'before' });
  assert.deepEqual(dropTarget(tab(14), pinsOver(folderRow('f1'), 0.6), space), { into: 'f1' });
  assert.deepEqual(dropTarget(pin('pa'), pinsOver(folderRow('f2'), 0.6), space), { into: 'f2' });
  assert.equal(dropTarget(pin('pa'), pinsOver(folderRow('f1'), 0.6), space), null, 'already in it');
  assert.equal(dropTarget(pin('pd'), pinsOver(folderRow('f2'), 0.1), space), null, 'just before the folder after it: where it is');
  // In a folder's own drop area, between its rows: into it (including nesting another folder).
  assert.deepEqual(dropTarget(pin('pd'), { zone: 'folder', folder: 'f1' }, space), { into: 'f1' });
  assert.deepEqual(dropTarget(folder('f2'), { zone: 'folder', folder: 'f1' }, space), { into: 'f1' }, 'folders can nest into another folder');
  assert.equal(dropTarget(folder('f1'), { zone: 'folder', folder: 'f1' }, space), null, 'a folder cannot nest into itself');
});

test('drop rules: a folder dragged goes before (top edge), into (middle), or after (bottom edge) another folder', () => {
  assert.deepEqual(dropTarget(folder('f2'), pinsOver(folderRow('f1'), 0.1), space), { folderId: null, beforeId: 'f1', row: folder('f1'), side: 'before' });
  assert.deepEqual(dropTarget(folder('f2'), pinsOver(folderRow('f1'), 0.5), space), { into: 'f1' }, 'middle nests into f1');
  assert.equal(dropTarget(folder('f2'), pinsOver(folderRow('f2'), 0.3), space), null, 'on itself');
  assert.deepEqual(dropTarget(folder('f2'), pinsOver(folderRow('f1'), 0.9), space), { folderId: null, beforeId: 'pd', row: folder('f1'), side: 'after' }, 'after f1 and its pins');
  assert.equal(dropTarget(folder('f1'), pinsOver(pinRow('pd'), 0.3), space), null, 'before the row after it: where it is');
  assert.deepEqual(dropTarget(folder('f1'), pinsOver(pinRow('pd'), 0.7), space), { folderId: null, beforeId: 'f2', row: pin('pd'), side: 'after' });
  assert.equal(dropTarget(folder('f1'), pinsOver(pinRow('pa', 'f1'), 0.3), space), null, 'not inside itself');
});

test('drop rules: on a pin\'s row, before or after it at its level; below the last row, the end', () => {
  assert.deepEqual(dropTarget(pin('pb'), pinsOver(pinRow('pa', 'f1'), 0.3), space), { folderId: 'f1', beforeId: 'pa', row: pin('pa'), side: 'before' });
  assert.equal(dropTarget(pin('pb'), pinsOver(pinRow('pa', 'f1'), 0.7), space), null, 'after pa is where pb is');
  assert.equal(dropTarget(pin('pb'), pinsOver(pinRow('pb', 'f1'), 0.3), space), null, 'on itself');
  assert.deepEqual(dropTarget(pin('pa'), pinsOver(pinRow('pd'), 0.7), space), { folderId: null, beforeId: 'f2', row: pin('pd'), side: 'after' }, 'out of its folder');
  assert.deepEqual(dropTarget(tab(14), pinsOver(pinRow('pb', 'f1'), 0.7), space), { folderId: 'f1', beforeId: null, row: pin('pb'), side: 'after' }, 'a tab pinned at the end of a folder');
  assert.deepEqual(dropTarget(tab(14), pinsOver(null, 0), space), { folderId: null, beforeId: null }, 'below the last row: the end of the top level');
  assert.equal(dropTarget({ kind: 'space', id: 'work' }, pinsOver(null, 0), space), null, 'spaces don\'t move');
  assert.equal(dropTarget(tab(14), null, space), null, 'nothing under the pointer');
  assert.equal(stays(space, pin('pd'), null, 'f2'), true);
  assert.equal(stays(space, tab(14), null, null), false, 'a tab never "stays" in the pinned area');
});

test('a drop\'s action: the background\'s message today\'s sidebar sends', () => {
  assert.deepEqual(dropAction(tab(14), { space: 'work' }), { name: 'tab.moveToSpace', arg: { tab: 14, space: 'work' } });
  assert.deepEqual(dropAction(pin('pa'), { unpin: true }), { name: 'pin.toTabs', arg: 'pa' });
  assert.deepEqual(dropAction(pin('pa'), { unpin: true, tab: 12, side: 'after' }), { name: 'pin.toTabsAt', arg: { pin: 'pa', nextTo: 12, side: 'after' } });
  assert.deepEqual(dropAction({ kind: 'favorite', id: 'fa' }, { unfavorite: true, tab: 12, side: 'before' }), { name: 'favorite.toTabsAt', arg: { favorite: 'fa', nextTo: 12, side: 'before' } });
  assert.deepEqual(dropAction(pin('pa'), { space: 'work' }), { name: 'pin.moveToSpace', arg: { pin: 'pa', space: 'work' } });
  assert.deepEqual(dropAction(folder('f1'), { space: 'work' }), { name: 'folder.moveToSpace', arg: { folder: 'f1', space: 'work' } });
  assert.deepEqual(dropAction(tab(12), { tab: 15, side: 'after' }), { name: 'tab.move', arg: { tab: 12, nextTo: 15, side: 'after' } });
  assert.deepEqual(dropAction(tab(14), { into: 'f1' }), { name: 'tab.pinAt', arg: { tab: 14, folder: 'f1', before: null } });
  assert.deepEqual(dropAction(tab(14), { folderId: null, beforeId: 'f1', row: folder('f1'), side: 'before' }), { name: 'tab.pinAt', arg: { tab: 14, folder: null, before: 'f1' } });
  assert.deepEqual(dropAction(pin('pd'), { into: 'f2' }), { name: 'pin.move', arg: { pin: 'pd', folder: 'f2', before: null } });
  assert.deepEqual(dropAction(pin('pb'), { folderId: 'f1', beforeId: 'pa' }), { name: 'pin.move', arg: { pin: 'pb', folder: 'f1', before: 'pa' } });
  assert.deepEqual(dropAction(folder('f2'), { folderId: null, beforeId: 'f1' }), { name: 'folder.move', arg: { folder: 'f2', before: 'f1' } });
  // Each one passes the action checks against the state.
  const ctx = contextFromState(state);
  for (const [drag, where] of [[tab(14), { space: 'work' }], [pin('pa'), { unpin: true }], [pin('pa'), { space: 'work' }], [folder('f1'), { space: 'work' }], [tab(12), { tab: 15, side: 'after' }], [tab(14), { into: 'f1' }], [pin('pd'), { into: 'f2' }], [folder('f2'), { folderId: null, beforeId: 'f1' }]] as [Drag, Target][]) {
    const { name, arg } = dropAction(drag, where);
    assert.equal(checkAction(name, arg, ctx).ok, true, name);
  }
});

const labels = (items: MenuItem[]) => items.map((i) => (i.separator ? '—' : i.label));
const run = (items: MenuItem[]) => items.filter((i) => !i.separator).map((i) => [i.action, i.arg]);

test('menus: a folder\'s, a pin\'s, a tab\'s, as today\'s right-click menu', () => {
  assert.deepEqual(labels(menuItems({ kind: 'folder', id: 'f1' }, { state, space })), ['Rename Folder', 'Change Icon…', 'Close Folder', 'New Subfolder', '—', 'Move to 💼 Deep Work', 'Move to 🎨 Side', '—', 'Copy All Links', 'New Easel from Folder', '—', 'Delete Folder (pins stay)']);
  assert.deepEqual(run(menuItems({ kind: 'folder', id: 'f2' }, { state, space })), [['folder.rename', 'f2'], ['folder.icon', 'f2'], ['folder.toggle', 'f2'], ['folder.newIn', 'f2'], ['folder.moveToSpace', { folder: 'f2', space: 'work' }], ['folder.moveToSpace', { folder: 'f2', space: 'side' }], ['folder.copyLinks', 'f2'], ['folder.easel', 'f2'], ['folder.delete', 'f2']]);
  assert.equal(menuItems({ kind: 'folder', id: 'f2' }, { state, space })[2].label, 'Open Folder', 'a closed one opens');
  // (Where a menu opens another beside it: the spaces are in one row's.)
  const short = labels(menuItems({ kind: 'folder', id: 'f1', look: 'compact' }, { state, space }));
  assert.deepEqual([short.filter((l) => l === 'Move to Space').length, short.some((l) => l.startsWith('Move to 💼'))], [1, false]);
  // A pin in a folder, its tab open; a loose pin not open.
  const pa = menuItems({ kind: 'pin', id: 'pa' }, { state, space });
  assert.deepEqual(labels(pa), ['Unpin', 'Add to Favorites', 'Rename Pin', 'Copy URL', 'Add to Split View', '—', 'Move to Projects', 'Remove from Folder', 'New Folder with Pin', '—', 'Move to 💼 Deep Work', 'Move to 🎨 Side', '—', 'Mute Tab', 'Sleep Tab', 'Close Tab']);
  assert.deepEqual(run(pa), [['tab.unpin', 'pa'], ['favorite.addPin', 'pa'], ['pin.rename', 'pa'], ['pin.copyUrl', 'pa'], ['split.addPin', 'pa'], ['pin.move', { pin: 'pa', folder: 'f2', before: null }], ['pin.move', { pin: 'pa', folder: null, before: null }], ['folder.newWithPin', 'pa'],
    ['pin.moveToSpace', { pin: 'pa', space: 'work' }], ['pin.moveToSpace', { pin: 'pa', space: 'side' }], ['tab.mute', 11], ['tab.unload', 11], ['tab.close', 11]]);
  assert.deepEqual(labels(menuItems({ kind: 'pin', id: 'pd' }, { state, space })), ['Unpin', 'Add to Favorites', 'Rename Pin', 'Copy URL', 'Add to Split View', '—', 'Move to Reading', 'Move to Projects', 'New Folder with Pin', '—', 'Move to 💼 Deep Work', 'Move to 🎨 Side']);
  const t = menuItems({ kind: 'tab', id: 14 }, { state, space });
  assert.deepEqual(labels(t), ['Pin Tab', 'Add to Favorites', 'Add to Split View', 'Pin to Reading', 'Pin to Projects', 'New Folder with Tab', 'Rename Tab', '—', 'Copy URL', 'Copy as Markdown', 'Preview Tab', 'New Easel from Tab', 'Duplicate Tab', 'Mute Tab', 'Always Open nofav.example in This Space', '—', 'Move to 💼 Deep Work', 'Move to 🎨 Side', '—', 'Sleep Tab', 'Close Tab']);
  assert.deepEqual(run(t), [['tab.pin', 14], ['favorite.add', 14], ['split.add', 14], ['tab.pinAt', { tab: 14, folder: 'f1', before: null }], ['tab.pinAt', { tab: 14, folder: 'f2', before: null }], ['folder.newWithTab', 14], ['tab.rename', 14],
    ['tab.copyUrl', 14], ['tab.markdown', 14], ['tab.preview', 14], ['tab.easel', 14], ['tab.duplicate', 14], ['tab.mute', 14], ['linkRules.addHost', 14],
    ['tab.moveToSpace', { tab: 14, space: 'work' }], ['tab.moveToSpace', { tab: 14, space: 'side' }], ['tab.unload', 14], ['tab.close', 14]]);
  // A name that isn't on screen can't be edited in place: no item for it (a favorite's tile, in most themes).
  assert.deepEqual(labels(menuItems({ kind: 'tab', id: 14, named: false }, { state, space })), labels(t).filter((l) => l !== 'Rename Tab'));
  const favorites = { ...state, favorites: [{ id: 'fa', url: 'https://mail.example/', rootUrl: 'https://mail.example/', title: 'Mail', scope: 'global' }] } as typeof state;
  assert.deepEqual([undefined, true, false].map((named) => labels(menuItems({ kind: 'favorite', id: 'fa', named }, { state: favorites, space })).includes('Rename Favorite')), [true, true, false]);
  // Every item's action passes the checks.
  const ctx = contextFromState(state);
  for (const item of [...pa, ...t, ...menuItems({ kind: 'folder', id: 'f1' }, { state, space })]) if (!item.separator) assert.equal(checkAction(item.action!, item.arg, ctx).ok, true, item.label); // an item: its action
});

test('More Actions keeps the full site name in the hint for a shortened address', () => {
  const state = smallState();
  const host = 'www.mammoth-workshop.example';
  state.tabs[14].url = `https://${host}/`;
  const space = buildViewModel({ state, ui: { windowId: W } }).space;
  const rule = menuItems({ kind: 'tab', id: 14, look: 'compact', group: 'more' }, { state, space }).find((i) => i.action === 'linkRules.addHost')!;
  assert.match(rule.label, /^Always Open mammoth-.*….*example in This Space$/);
  assert.equal(rule.hint, `Always Open ${host} in This Space`);
});

test('menus: a folder or a space has the icon it was given beside its name, and none for one without, never a folder\'s emoji', () => {
  const own = smallState();
  Object.assign(own.folders[0], { emoji: '⭐' });
  own.spaces[1].emoji = '';
  delete (own.spaces[2] as { emoji?: string }).emoji;
  const there = buildViewModel({ state: own, ui: { windowId: W } }).space;
  const places = (target: MenuTarget) => menuItems(target, { state: own, space: there }).filter((i) => i.mark !== undefined).map((i) => [i.label, i.plain, i.mark]);
  assert.deepEqual(places({ kind: 'tab', id: 14 }), [['Pin to ⭐ Reading', 'Pin to Reading', '⭐'], ['Pin to Projects', 'Pin to Projects', ''], ['Move to Deep Work', 'Move to Deep Work', ''], ['Move to Side', 'Move to Side', '']]);
  // Where Margin draws the items' icons, theirs are among them, out of the words.
  const menu = (target: MenuTarget, id = 'arcadia') => buildViewModel({ state: own, ui: { windowId: W, menu: target, theme: { id } } as unknown as UiState }).menu!;
  const drawn = (m: ReturnType<typeof menu>) => m.panels.at(-1)!.items.filter((i) => i.mark !== null).map((i) => [i.label, i.mark, i.keys]);
  assert.deepEqual(drawn(menu({ kind: 'tab', id: 14, look: 'compact', group: 'folders' })), [['Reading', '⭐', ''], ['Projects', '', '']]);
  assert.deepEqual(drawn(menu({ kind: 'tab', id: 14 }, 'my-theme'))[0], ['Pin to ⭐ Reading', '⭐', ''], 'a theme that draws its own menu: in the words');
});

test('only the active tab offers Ask Smart Intelligence in the Mac app', () => {
  const state = smallState();
  for (const t of Object.values(state.tabs)) t.active = t.id === 14;
  const space = buildViewModel({ state, ui: { windowId: W } }).space;
  const ask = (id: number, enabled: boolean) => menuItems(tab(id), { state, space, features: { briefAi: enabled ? {} : false } }).find((i) => i.action === 'tab.ask');
  assert.equal(ask(14, true)?.arg, 14);
  assert.equal(ask(12, true), undefined);
  assert.equal(ask(14, false), undefined);
});

test('the shown pin or favorite offers Ask Smart Intelligence as a tab does, and none of them while Ask is off', () => {
  const state = smallState();
  Object.assign(state, { favorites: [{ id: 'fa', url: 'https://mail.example/', rootUrl: 'https://mail.example/', title: 'Mail', scope: 'global' }] });
  const at = (shown: number, settings: Record<string, unknown> = {}) => {
    for (const t of Object.values(state.tabs)) t.active = t.id === shown;
    Object.assign(state.settings, { smartIntelligence: true, smartAsk: true }, settings);
    const { space, favorites } = buildViewModel({ state, ui: { windowId: W }, platform: { browser: 'safari', os: 'mac', features: { briefAi: {} } } });
    return (target: MenuTarget) => menuItems(target, { state, space, favorites, features: { briefAi: {} } })[0];
  };
  const pinTab = space.pinnedFlat.find((p) => !p.isFolder && p.id === 'pa');
  assert.ok(pinTab && !pinTab.isFolder && pinTab.tabId != null, 'the fixture: its page is open');
  assert.deepEqual([at(pinTab.tabId!)(pin('pa')).action, at(pinTab.tabId!)(pin('pa')).arg], ['tab.ask', pinTab.tabId]);
  assert.equal(at(14)(pin('pa')).label, 'Unpin', 'open, not the one shown');
  assert.equal(at(pinTab.tabId!)(pin('pd')).label, 'Unpin', 'not open');
  const fav = buildViewModel({ state, ui: { windowId: W } }).favorites.items.find((f) => f.id === 'fa')!;
  assert.ok(fav.tabId != null, 'the favorite\'s page is open');
  const favorite: MenuTarget = { kind: 'favorite', id: 'fa' };
  assert.deepEqual([at(fav.tabId!)(favorite).action, at(fav.tabId!)(favorite).arg], ['tab.ask', fav.tabId]);
  assert.notEqual(at(pinTab.tabId!)(favorite).action, 'tab.ask');
  for (const off of [{ smartAsk: false }, { smartIntelligence: false }]) {
    assert.notEqual(at(pinTab.tabId!, off)(pin('pa')).action, 'tab.ask');
    assert.notEqual(at(fav.tabId!, off)(favorite).action, 'tab.ask');
  }
});

test('nested rows: an existing tab can join an active app, its ancestors cannot, and a child can leave', () => {
  const state = smallState();
  for (const t of Object.values(state.tabs)) t.active = t.id === 12;
  Object.assign(state.tabs[15], { mid: 't-parent' });
  Object.assign(state.tabs[14], { mid: 't-child', openerId: 't-parent' });
  Object.assign(state.tabs[12], { url: 'app://com.example.notes', mid: 't-notes', openerId: 't-child' });
  const features = { nestedTabs: true };
  const { space } = buildViewModel({ state, ui: { windowId: W }, platform: { browser: 'safari', os: 'mac', features } });
  const items = (id: number) => menuItems(tab(id), { state, space, features });
  assert.deepEqual(items(12).find((i) => i.label === 'Move to Top Level')?.arg, { tab: 12, nextTo: 15, side: 'before' });
  for (const id of [15, 14, 12]) assert.equal(items(id).some((i) => i.action === 'tab.nest'), false);
  assert.deepEqual(items(16).find((i) => i.action === 'tab.nest')?.arg, { tab: 16, nextTo: 12 });
});

test('menus: a space\'s, the "+" menu, and nothing for what isn\'t there', () => {
  const s = menuItems({ kind: 'space', id: 'work' }, { state, space });
  assert.deepEqual(labels(s), ['Edit Space…', 'Rename Space', 'Change Icon…', 'Edit Theme Color…', '—', 'Move Left', 'Move Right', '—', 'New Space', '—', 'Delete Space'], 'where each space\'s theme isn\'t drawn: no themes');
  assert.deepEqual(s.at(-1), { id: 'i7', label: 'Delete Space', separator: false, danger: true, confirm: false, action: 'space.delete', arg: 'work' }, 'deleted at once: the toast has Undo');
  // Its place among the spaces: before the one at its left, or past the one at its right; neither past an end.
  const at = state.spaces.map((x) => x.id), i = at.indexOf('work');
  assert.deepEqual(s.filter((x) => x.action === 'space.move').map((x) => x.arg), [{ space: 'work', before: at[i - 1] }, { space: 'work', before: at[i + 2] ?? null }]);
  assert.deepEqual(labels(menuItems({ kind: 'space', id: at[0] }, { state, space })).filter((l) => l.startsWith('Move')), ['Move Right'], 'the first: only right');
  assert.deepEqual(labels(menuItems({ kind: 'space', id: at.at(-1)! }, { state, space })).filter((l) => l.startsWith('Move')), ['Move Left'], 'the last: only left');
  // Its icon, picked in Margin's panel (No Icon there too: tests/theme/space-editor.test.ts); a folder's the same way.
  assert.deepEqual(run(s).slice(2, 3), [['space.icon', 'work']]);
  assert.equal(checkAction('space.icon', 'work', contextFromState(state)).ok, true, 'its action passes the checks');
  // New Space: the theme's Create a Space where it draws one (nothing made until its Create Space).
  assert.equal(s.find((i) => i.label === 'New Space')!.action, 'space.new');
  for (const kind of ['space', 'add'] as const) assert.equal(menuItems({ kind, id: 'work', creates: true }, { state, space }).find((i) => i.label === 'New Space')!.action, 'newSpace.open');
  const one = { ...state, spaces: state.spaces.slice(0, 1) };
  assert.deepEqual(labels(menuItems({ kind: 'space', id: 'home' }, { state: one, space })), ['Edit Space…', 'Rename Space', 'Change Icon…', 'Edit Theme Color…', '—', 'New Space'], 'the last space can\'t be deleted');
  // Its theme (Margin.app's window: `spaceThemes`): the theme store, for this space. No list of them here.
  const t = menuItems({ kind: 'space', id: 'work' }, { state, space, features: { spaceThemes: true } });
  assert.deepEqual(labels(t), ['Edit Space…', 'Rename Space', 'Change Icon…', 'Edit Theme Color…', 'Change Theme…', '—', 'Move Left', 'Move Right', '—', 'New Space', '—', 'Delete Space']);
  assert.deepEqual(t.find((i) => i.label === 'Change Theme…'), { id: 'i4', label: 'Change Theme…', separator: false, danger: false, confirm: false, action: 'themes.open', arg: 'work' });
  assert.deepEqual(run(menuItems({ kind: 'add' }, { state, space })), [['folder.new', undefined], ['space.new', undefined], ['easel.new', undefined], ['easel.open', undefined], ['boost.open', undefined], ['quickTab.open', undefined], ['settings.open', undefined]]);
  for (const target of [{ kind: 'tab', id: 99 }, { kind: 'tab', id: '14' }, { kind: 'pin', id: 'zz' }, { kind: 'folder', id: 'f9' }, { kind: 'space', id: 'nope' }, { kind: 'eval', id: 1 }, null]) {
    assert.deepEqual(menuItems((target as any), { state, space }), [], JSON.stringify(target));
  }
  // Item ids are unique; separators never lead, trail or double.
  for (const items of [s, menuItems({ kind: 'tab', id: 14 }, { state, space })]) {
    assert.equal(new Set(items.map((i) => i.id)).size, items.length);
    assert.equal(items[0].separator || items.at(-1)!.separator, false);
    assert.equal(items.some((i, k) => i.separator && items[k + 1]?.separator), false);
  }
});

test('an archived tab\'s menu: back, gone, or the whole archive gone, which asks first; none for an entry that isn\'t there', () => {
  const entry = state.archive[0].id, items = menuItems({ kind: 'archived', id: entry }, { state, space });
  assert.deepEqual(labels(items), ['Restore Tab', 'Delete', '—', 'Clear Archive']);
  assert.deepEqual(run(items.filter((x) => !x.separator)), [['archive.restore', entry], ['archive.remove', entry], ['archive.clear', undefined]]);
  assert.equal(items.at(-1)!.confirm, true);
  assert.deepEqual(menuItems({ kind: 'archived', id: 'gone' }, { state, space }), []);
});

test('view model: a menu shows its labels, not what they run; a confirming item asks', () => {
  // Each asked for, of something there: shown.
  const m = vm({ menu: { kind: 'space', id: 'work', x: 30, y: 40 } }).menu!;
  assert.deepEqual(m.items.map((i) => i.label), ['Edit Space…', 'Rename Space', 'Change Icon…', 'Edit Theme Color…', '', 'Move Left', 'Move Right', '', 'New Space', '', 'Delete Space']);
  assert.deepEqual(Object.keys(m.items[0]).sort(), ['confirming', 'danger', 'hasKeys', 'hint', 'icon', 'id', 'inert', 'keys', 'label', 'mark', 'separator'], 'no action, no argument');
  assert.deepEqual([m.kind, m.id, m.x, m.y, m.hasItems], ['space', 'work', 30, 40, true]);
  assert.equal(vm({ menu: { kind: 'archived', id: state.archive[0].id, x: 30, y: 40 } }).menu!.items.at(-1)!.label, 'Clear Archive');
  const asked = vm({ menu: { kind: 'archived', id: state.archive[0].id, x: 30, y: 40, confirming: 'i2' } }).menu!;
  assert.deepEqual(asked.items.at(-1), { id: 'i2', label: CONFIRM_LABEL, separator: false, danger: true, confirming: true, inert: false, hint: '', keys: '', hasKeys: false, icon: '', mark: null });
  const themed = buildViewModel({ state, ui: { windowId: W, menu: { kind: 'space', id: 'work', x: 30, y: 40 } }, platform: { features: { spaceThemes: true } } }).menu!;
  assert.ok(themed.items.some((i) => i.label === 'Change Theme…'), 'Margin.app\'s window: the theme store');
  assert.equal(vm({ menu: { kind: 'tab', id: 99 } }).menu, null, 'its tab is gone: no menu');
});

test('menus: the browser profiles of a space being made and of one being edited, the one it has marked', () => {
  const features = { profileNames: { names: { safari: { a: 'Personal', b: 'Work' }, chrome: { c: 'Me' } }, fallback: { safari: 'a' } } };
  const rows = (target: object, spaces = state.spaces) => menuItems({ kind: 'profile', ...target }, { state: { ...state, spaces }, space, features }).map((i) => [i.label, i.action, i.arg]);
  assert.deepEqual(rows({}), [['Personal  ✓', 'newSpace.profile', { profile: 'a' }], ['Work', 'newSpace.profile', { profile: 'b' }]], 'none of its own: the browser\'s default');
  assert.deepEqual(rows({ profile: 'b' }).map(([label]) => label), ['Personal', 'Work  ✓'], 'the one picked');
  const own = state.spaces.map((s) => (s.id === 'work' ? { ...s, profile: 'b' } : s)) as typeof state.spaces;
  assert.deepEqual(rows({ id: 'work' }, own), [['Personal', 'editor.profile', { profile: 'a' }], ['Work  ✓', 'editor.profile', { profile: 'b' }]]);
  const edited = (more: object) => buildViewModel({ state: { ...state, spaces: own }, platform: { features } as any, ui: { windowId: W, editor: { spaceId: 'work', name: 'W', emoji: '', color: '', ...more } } }).editor!;
  assert.deepEqual([edited({}).hasProfiles, edited({}).profileLabel, edited({ profile: 'a' }).profileLabel], [true, 'Profile: Work', 'Profile: Personal']);
  const one = own.map((s) => (s.id === 'work' ? { ...s, browser: 'chrome' } : s)) as typeof state.spaces;
  assert.equal(buildViewModel({ state: { ...state, spaces: one }, platform: { features } as any, ui: { windowId: W, editor: { spaceId: 'work', name: 'W', emoji: '', color: '' } } }).editor!.hasProfiles, false, 'only one: nothing to choose');
});

test('view model: the space editor, its swatches and its delete rule', () => {
  const e = vm({ editor: { spaceId: 'work', name: 'Deep W', emoji: '💼', color: SPACE_COLORS[2] } }).editor!; // a space there: shown
  assert.deepEqual([e.id, e.name, e.emoji, e.color, e.canDelete, e.cannotDelete, e.deleteLabel], ['work', 'Deep W', '💼', '#00b894', true, false, 'Delete']);
  assert.deepEqual(e.colors.map((c) => c.id), ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']);
  assert.deepEqual(e.colors.filter((c) => c.selected).map((c) => [c.color, c.label]), [['#00b894', 'Green']]);
  // A swatch pressed is shown at once, and only then: the space's colour, its chip's.
  const shows = (colored: boolean) => { const v = vm({ editor: { spaceId: 'home', name: 'H', emoji: '', color: SPACE_COLORS[2], colored } }); return [v.space.color, v.spaces.find((s) => s.id === 'home')!.color]; };
  assert.deepEqual(shows(true), ['#00b894', '#00b894']);
  assert.notEqual(shows(false)[0], '#00b894');
  assert.deepEqual([e.confirmDelete, e.deleteTitle], [false, 'Its tabs and pins move to Home. You can undo it.'], 'deleted at once, and what becomes of its tabs');
  // A space's own color that isn't one of the eight is shown as the one chosen, in the place of the nearest.
  const mint = state.spaces.map((s) => (s.id === 'work' ? { ...s, color: '#00c08a' } : s));
  const own = buildViewModel({ state: { ...state, spaces: mint }, ui: { windowId: W, editor: { spaceId: 'work', name: 'Work', emoji: '', color: '#00c08a' } } }).editor!.colors;
  assert.deepEqual([own.length, own.filter((c) => c.selected).map((c) => [c.id, c.color, c.label])], [8, [['c2', '#00c08a', 'Its own color']]]);
  assert.equal(vm({ editor: { spaceId: 'gone', name: '', emoji: '', color: '' } }).editor, null);
  const only = buildViewModel({ state: { ...state, spaces: state.spaces.slice(0, 1) }, ui: { windowId: W, editor: { spaceId: 'home', name: 'Home', emoji: '', color: '' } } }).editor!;
  assert.deepEqual([only.canDelete, only.cannotDelete, only.deleteTitle], [false, true, 'The last space can’t be deleted']);
});

test('view model: the space editor\'s themes: the space\'s own, else the profile\'s; the one picked; imported ones too', () => {
  const at = (theme?: string, extra: any = {}, settings: any = {}) => buildViewModel({
    state: { ...state, settings: { ...state.settings, ...settings }, spaces: state.spaces.map((sp) => (sp.id === 'work' ? { ...sp, ...(theme ? { theme } : {}) } : sp)) },
    ui: { windowId: W, editor: { spaceId: 'work', name: 'W', emoji: '', color: '', ...extra } },
    platform: { features: { spaceThemes: true, userThemes: [{ id: 'my-theme', name: 'Mine' }] } },
  }).editor!;
  const picked = (e: any) => e.themes.filter((t: any) => t.selected).map((t: any) => t.id);
  assert.deepEqual(at('pixel').themes.map((t: any) => [t.id, t.name]), [...Object.entries(PACKAGE_THEME_NAMES), ['my-theme', 'Mine']]);
  assert.deepEqual([picked(at('pixel')), at('pixel').theme], [['pixel'], 'pixel'], 'its own');
  assert.deepEqual(picked(at(undefined, {}, { theme: 'material' })), ['material'], 'none of its own: the profile\'s');
  assert.deepEqual(picked(at('gone', {}, { theme: 'material' })), ['material'], 'its own removed since: the profile\'s');
  assert.deepEqual(picked(at('pixel', { theme: 'my-theme' })), ['my-theme'], 'picked in the editor');
  assert.deepEqual(picked(at('pixel', { theme: 'gone' })), ['pixel'], 'a pick that isn\'t there: its own');
  assert.equal(at('pixel').hasThemes, true);
  const elsewhere = buildViewModel({ state, ui: { windowId: W, editor: { spaceId: 'work', name: 'W', emoji: '', color: '' } } }).editor!;
  assert.deepEqual([elsewhere.themes, elsewhere.hasThemes], [[], false], 'where each space\'s theme isn\'t drawn: none offered');
});

// Whether a bar's items fit (ui/behaviors/fit.ts, M2.10): crowded only when its roomy layout overflows, never when it
// isn't laid out. (In real engines, Arc's switcher's numbers: tests/theme/arcadia.test.ts.)
test('m-fit: a bar is crowded only while its items overflow it laid out roomy', async () => {
  const { overflows } = await import('../app/shared/ui/behaviors/fit.ts');
  assert.equal(overflows({ scrollWidth: 222, clientWidth: 222 }), false, 'exactly fits');
  assert.equal(overflows({ scrollWidth: 223, clientWidth: 222 }), true);
  assert.equal(overflows({ scrollWidth: 0, clientWidth: 0 }), false, 'not laid out');
  assert.equal(overflows({ scrollWidth: 40, clientWidth: 0 }), false, 'hidden');
  // A column (a dock): its height.
  assert.deepEqual([200, 201].map((scrollHeight) => overflows({ scrollWidth: 50, clientWidth: 40, scrollHeight, clientHeight: 200 }, true)), [false, true]);
});

test('a pin\'s or favorite\'s page beside the one in front, open or not, from its menu or dropped there; none where it can\'t', () => {
  const state = smallState();
  for (const t of Object.values(state.tabs)) t.active = t.id === 14;
  Object.assign(state, { favorites: [{ id: 'fa', url: 'https://cal.example/', title: 'Calendar', scope: 'global', target: { kind: 'web', browser: 'safari', profile: null } }] });
  Object.assign(state.tabs[11], { pinnedBy: 'pa' });
  const request = (name: string, id: string, s = state) => requestFor(name, id, { state: s, ui: { windowId: W } });
  // (Open or not, the library's to find: margin-core library/actions.rs kept_into_split.)
  for (const id of ['pa', 'pd']) {
    const { url, title } = state.pins.find((p) => p.id === id)!;
    assert.deepEqual(request('split.addPin', id), { kind: 'send', type: 'newTab', payload: { windowId: W, url, title, split: true, pinId: id } });
  }
  const { url, title } = state.pins.find((p) => p.id === 'pd')!;
  const web = { kind: 'web', browser: 'safari', profile: null };
  assert.deepEqual(request('split.addFavorite', 'fa'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://cal.example/', title: 'Calendar', target: web, split: true, favoriteId: 'fa' } });
  // Dropped on the page: the same, at its place.
  const dropped = requestFor('split.dropPin', { pin: 'pd', split: null, nextTo: 14, pane: null, side: 'top' }, { state, ui: { windowId: W } });
  assert.deepEqual(dropped, { kind: 'send', type: 'newTab', payload: { windowId: W, url, title, split: true, pinId: 'pd', nextTo: 14, axis: 'vertical', at: 0 } });
  // The menu's: not for the page in front itself, nor beside one of Margin's own pages, nor with nothing in front.
  const offers = (front: number | null, url?: string) => {
    const s = structuredClone(state);
    for (const t of Object.values(s.tabs)) { t.active = t.id === front; if (t.active && url) t.url = url; }
    const vm = buildViewModel({ state: s, ui: { windowId: W } });
    return menuItems(pin('pa'), { state: s, space: vm.space, favorites: vm.favorites }).some((i) => i.label === 'Add to Split View');
  };
  assert.deepEqual([offers(14), offers(11), offers(14, 'margin://settings'), offers(null)], [true, false, false, false]);
});

test('a page pinned in a space already isn\'t offered that space, and the menu says why', () => {
  const state = smallState();
  const { url } = state.pins.find((p) => p.id === 'pd')!;
  state.pins.push({ ...state.pins[0], id: 'pw', spaceId: 'work', url });
  const { space } = buildViewModel({ state, ui: { windowId: W } });
  const to = menuItems(pin('pd'), { state, space }).filter((i) => i.action === 'pin.moveToSpace');
  assert.deepEqual(to.map((i) => [i.arg.space, !!i.inert, i.hint ?? '']), [['work', true, 'Already Pinned'], ['side', false, '']]);
});
