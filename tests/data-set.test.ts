// A copy's stored state as collections (shared/data-set.ts): what Margin.app's import reads of it (collectionFrom;
// tests/import-set.test.ts has the import's own answer, importSetFrom), and the converter and refill the Mac app's tests'
// stand-in copy still uses (dataSetFromStorage, stateFromDataSet: tools/app-tests/fake-extension.mts). The merge and its
// vectors (tests/fixtures/data-merge) are margin-core's (data/set.rs); the queue of changes went with the link's data
// sync (step f2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, collectionFrom, dataSetFrom, dataSetFromStorage, metaKey, stateFromDataSet } from '../extension/shared/data-set.ts';
import * as M from '../extension/state/model.ts';
import type { Space, State, TabRecord } from '../types/margin.d.ts';
import { keptTab, PERSONAL, plainState } from './ui/plain-state.ts';

// Every collection of a state: { collection: { id: value } }.
const itemsOf = (s: State) => Object.fromEntries(Object.keys(SOURCES).map((c) => [c, collectionFrom(s, c)]));
const COLLECTIONS = [...Object.keys(SOURCES), 'userThemes'];

test('a set\'s names never change an object\'s prototype: of the app\'s tabs kept by a copy (keptTabs), an id of __proto__ is no tab', () => {
  // Parsed, as the link gave them: JSON makes __proto__ an own key, which `x[key] = …` would turn into a prototype.
  const plain = (o: unknown) => Object.getPrototypeOf(o) === Object.prototype;
  const s = M.normalizeState({});
  const set = JSON.parse(`{"format":1,"items":{"tabs":{"__proto__":{"updatedAt":1,"value":{"url":"https://evil.test/","spaceId":"${s.spaces[0].id}","order":0}}}}}`);
  const next = stateFromDataSet(s, set);
  assert.ok(plain(next.keptTabs), 'keptTabs');
  assert.deepEqual(Object.keys(next.keptTabs), []);
});

// ---- the collections, from the state ----------------------------------------------------

// Personal and Work (window 1's): in Work, tab 1 (in front) and Margin's new-tab page open, b kept (its window
// closed), the pin p1 in the folder f1; an archived tab, a site icon, two settings changed.
const WORK: Space = { id: 'work', name: 'Work', emoji: '💼', color: '#0984e3' };
function sampleState(): State {
  return plainState({
    spaces: [PERSONAL, WORK],
    windows: { 1: 'work' },
    tabs: [
      { id: 1, index: 0, url: 'https://a.test/', title: 'A', active: true, lastActive: 100, space: 'work' },
      { id: 3, index: 2, url: 'safari-web-extension://x/newtab/newtab.html', title: 'New Tab', lastActive: 100, space: 'work' },
    ],
    kept: [keptTab({ id: 't-b', url: 'https://b.test/', title: 'B', spaceId: 'work', order: 1, lastActive: 100, wasActive: false, keptAt: 200, from: { key: '200:1', at: 200, size: 2, windowId: 1, index: 1 } })],
    pins: [{ id: 'p1', spaceId: 'work', url: 'https://pin.test/', title: 'Pin', pos: 0, folderId: 'f1' }],
    folders: [{ id: 'f1', spaceId: 'work', name: 'Read', open: true, pos: 0 }],
    archive: [{ id: 'a1', url: 'https://old.test/', title: 'Old', spaceId: 'work', favIconUrl: '', closedAt: 50 }],
    favicons: { 'https://a.test': { data: 'data:image/png;base64,AAAA', href: 'https://a.test/favicon.ico', at: 60 } },
    settings: { archiveAfterHours: 24, themes: { arcadia: { sidebarWidth: 300 } } },
  });
}

test('the collections: spaces in order, pins by address, folders, Margin\'s tabs open or not (web pages only, by their own ids), the archive, settings, theme settings, site icons; nothing of the browser\'s ids', () => {
  const s = sampleState();
  const items = itemsOf(s);
  assert.deepEqual(items.spaces, { personal: { name: 'Personal', emoji: '🏠', color: '#6c5ce7', order: 0 }, work: { name: 'Work', emoji: '💼', color: '#0984e3', order: 1 } });
  assert.deepEqual(items.pins, { p1: { spaceId: 'work', url: 'https://pin.test/', title: 'Pin', folderId: 'f1', pos: 0 } });
  assert.deepEqual(items.folders, { f1: { spaceId: 'work', name: 'Read', open: true, pos: 0 } });
  const a = s.tabs[1];
  const b = Object.values(s.keptTabs)[0];
  assert.deepEqual(items.tabs, {
    [a.mid!]: { url: 'https://a.test/', title: 'A', icon: '', spaceId: 'work', order: a.order, lastUsed: a.lastActive, selected: !!a.active },
    [b.id]: { url: 'https://b.test/', title: 'B', icon: '', spaceId: 'work', order: b.order, lastUsed: b.lastActive, selected: !!b.wasActive },
  }, 'the new-tab page isn\'t a Margin tab worth keeping');
  assert.deepEqual(items.archive, { a1: { url: 'https://old.test/', title: 'Old', spaceId: 'work', icon: '', closedAt: 50 } });
  assert.equal(items.settings.archiveAfterHours, 24);
  assert.equal('themes' in items.settings, false, 'theme settings are their own collection');
  assert.deepEqual(items.themeSettings.arcadia, { sidebarWidth: 300 });
  assert.deepEqual(items.siteIcons, { 'https://a.test': { data: 'data:image/png;base64,AAAA', href: 'https://a.test/favicon.ico', at: 60 } });
  const text = JSON.stringify(items);
  assert.equal(text.includes('"windowId"'), false);
  assert.equal(/"tabId"|"wasTab"|activeSpaceByWindow/.test(text), false);
});

test('a space\'s theme goes with it and comes back; none written for a space with none', () => {
  const state = plainState({ spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '✨', color: '#00b894', theme: 'pixel' }] });
  const spaces = collectionFrom(state, 'spaces');
  assert.equal(spaces.work.theme, 'pixel');
  assert.equal('theme' in spaces[state.spaces[0].id], false, 'a space with none: no field (its value as before)');
  const back = stateFromDataSet(M.defaultState(), dataSetFrom(state, { now: 1 }));
  assert.deepEqual(back.spaces.map((sp) => sp.theme ?? null), [null, 'pixel']);
});

test('the converter (the Mac app tests\' stand-in copy): extension storage as a data set, user themes too, times from an older build\'s meta where it has them', () => {
  const s = sampleState();
  const raw = {
    spaces: s.spaces, pins: s.pins, folders: s.folders, archive: s.archive, settings: s.settings, favicons: s.favicons,
    openTabs: { origin: 'safari-web-extension://x/', synced: true, tabs: s.tabs, tabSpace: s.tabSpace, activeSpaceByWindow: s.activeSpaceByWindow, keptTabs: s.keptTabs },
    'userTheme:mine': { format: 2, id: 'mine', version: '1.0.0', manifest: {}, html: '', css: '', files: {} },
    userThemes: [{ id: 'mine' }],
    [metaKey('spaces')]: { items: { personal: [0, 'x'], work: [777, 'y'] }, gone: { old: 700 } },
    owner: { origin: 'x', since: 1 },
  };
  const set = dataSetFromStorage(raw, { now: 5000 });
  assert.equal(set.format, 1);
  assert.deepEqual(Object.keys(set.items).sort(), [...COLLECTIONS].sort());
  assert.deepEqual(set.items.spaces.work, { updatedAt: 777, value: { name: 'Work', emoji: '💼', color: '#0984e3', order: 1 } });
  assert.equal(set.items.spaces.personal.updatedAt, 0, 'from before: 0');
  assert.deepEqual(set.items.spaces.old, { updatedAt: 700, deleted: true }, 'a tombstone');
  assert.equal(set.items.pins.p1.updatedAt, 5000, 'no meta: now');
  assert.deepEqual(Object.keys(set.items.tabs).sort(), Object.keys(itemsOf(s).tabs).sort());
  assert.deepEqual(set.items.userThemes.mine.value.id, 'mine');
  assert.deepEqual(set.items.siteIcons['https://a.test'].value.at, 60);
  // An earlier build's storage (lost tabs, records without ids) converts too.
  const old = dataSetFromStorage({ spaces: s.spaces, tabs: { 9: { id: 9, windowId: 1, index: 0, url: 'https://x.test/', title: 'X' } }, tabSpace: { 9: 'work' }, lostTabs2: { windows: [{ key: 'k', at: 1, size: 1, tabs: [{ url: 'https://l.test/', spaceId: 'work', lastActive: 1, windowId: 3, index: 0 }] }] } }, { now: 9 });
  assert.deepEqual(Object.values(old.items.tabs as Record<string, { value: { url: string } }>).map((t) => t.value.url).sort(), ['https://l.test/', 'https://x.test/']);
});

test('a data set back into the state: spaces, pins, folders, the archive, settings, icons; open tabs keep their browser tabs and take their space and place; the rest are kept tabs', () => {
  const s = sampleState();
  const set = dataSetFrom(s, { now: 1 });
  const wiped = M.defaultState();
  const refilled = stateFromDataSet({ ...wiped, tabs: { 1: s.tabs[1] }, tabSpace: { 1: 'personal' } }, set);
  assert.deepEqual(refilled.spaces, s.spaces);
  assert.deepEqual(refilled.pins.map((p) => [p.id, p.folderId]), [['p1', 'f1']]);
  assert.deepEqual(refilled.folders, [{ id: 'f1', spaceId: 'work', name: 'Read', open: true, pos: 0 }]);
  assert.deepEqual(refilled.archive, s.archive);
  assert.equal(refilled.settings.archiveAfterHours, 24);
  assert.deepEqual(refilled.settings.themes.arcadia, { sidebarWidth: 300 });
  assert.deepEqual(refilled.favicons, s.favicons);
  assert.equal(refilled.tabSpace[1], 'work', 'its Margin tab\'s space');
  assert.deepEqual(Object.keys(refilled.keptTabs), Object.keys(s.keptTabs), 'b, not open');
  assert.deepEqual(itemsOf(refilled), itemsOf(s), 'the same collections');
  // A deleted item (a tombstone) isn't brought back.
  const without = { ...set, items: { ...set.items, pins: { p1: { updatedAt: 2, deleted: true } } } };
  assert.deepEqual(stateFromDataSet(s, without).pins, []);
});

test('a data set\'s spaces in place of the copy\'s: a tab in a space the set took away joins its window\'s space, or the first', () => {
  const wiped = M.defaultState();
  const set = { format: 1, items: { spaces: {
    home: { updatedAt: 1, value: { name: 'Home', emoji: '', color: '#000', order: 0 } },
    work: { updatedAt: 1, value: { name: 'Work', emoji: '', color: '#111', order: 1 } },
  } } };
  // Tab records with only what the test needs of them.
  const early = { ...wiped, tabs: { 5: { id: 5, windowId: 1, url: 'https://a.test/' } as TabRecord, 6: { id: 6, windowId: 2, url: 'https://b.test/' } as TabRecord }, tabSpace: { 5: 'personal', 6: 'personal' }, activeSpaceByWindow: { 2: 'work' } };
  const next = stateFromDataSet(early, set);
  assert.deepEqual(next.spaces.map((x) => x.id), ['home', 'work']);
  assert.equal(next.tabSpace[5], 'home', 'its window has no space of the set\'s: the first');
  assert.equal(next.tabSpace[6], 'work', 'its window\'s space');
  assert.equal(stateFromDataSet(next, { items: { pins: {} } }).tabSpace, next.tabSpace, 'spaces untouched: tabs untouched');
});

test('a wiped extension cache recovers the highlighted saved tab from a data set, even with tied recency', () => {
  // Tab 1, in front (used at 500), kept as its window closed (at 501): b's order before it, and used before it.
  const sample = sampleState();
  const chosen = sample.tabs[1];
  const s: State = {
    ...sample, tabs: { 3: sample.tabs[3] }, tabSpace: { 3: 'work' },
    keptTabs: { ...sample.keptTabs, [chosen.mid!]: keptTab({ id: chosen.mid!, url: 'https://a.test/', title: 'A', spaceId: 'work', order: 0, lastActive: 500, wasActive: true, keptAt: 501, why: 'window' }) },
  };
  const set = dataSetFrom(s, { now: 502 });
  const refilled = stateFromDataSet(M.defaultState(), set);
  assert.equal(refilled.keptTabs[chosen.mid!].wasActive, true);
});

test('a space\'s background (M2.9) goes to the collections and back as the model reads it; none, no key', () => {
  const state = { ...M.defaultState(), spaces: [
    { id: 'a', name: 'A', emoji: '', color: '#abcdef', background: { colors: ['#ABCDEF'], amount: 0.47 } },
    { id: 'b', name: 'B', emoji: '', color: '', background: { colors: [] } },
  ] } as any;
  const values = collectionFrom(state, 'spaces');
  const read = { colors: ['#abcdef'], wheel: 'analogous', intensity: 0.5, texture: 'grain', amount: 0.45, appearance: 'auto' };
  assert.deepEqual(values.a.background, read);
  assert.equal('background' in values.b, false);
  const items = { spaces: Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { updatedAt: 1, value }])) };
  const back = stateFromDataSet(M.defaultState(), { items });
  assert.deepEqual(back.spaces.map((s) => s.background ?? null), [read, null]);
});
