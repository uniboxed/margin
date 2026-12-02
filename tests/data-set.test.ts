// Margin's lasting data set (docs/DATA.md): the merge (shared/data-merge.ts) on
// the JSON vectors Margin.app's Swift store runs too (tests/fixtures/
// data-merge), the data set from the state and back (shared/data-set.ts), the
// converter from today's extension storage, and the queue of changes made
// while the app isn't linked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FORMAT, isChange, mergeData } from '../extension/shared/data-merge.ts';
import { COLLECTIONS, SOURCES, TOMBSTONE_CAP, TOMBSTONE_MS, collectionFrom, dataSetFrom, dataSetFromStorage, fingerprint, itemsFrom, metaKey, pendingChanges, stateFromDataSet, track } from '../extension/shared/data-set.ts';
import * as M from '../extension/state/model.ts';
import type { Pin, Space, State, TabRecord } from '../types/margin.d.ts';
import { keptTab, PERSONAL, plainState } from './ui/plain-state.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const VECTORS = path.join(here, 'fixtures', 'data-merge');

// ---- the merge, on the shared vectors ----------------------------------------------

const vectors = fs.readdirSync(VECTORS).filter((f) => f.endsWith('.json')).sort();
test('the merge vectors are there (the Swift store runs the same files)', () => {
  assert.ok(vectors.length >= 8, vectors.join(', '));
});
for (const file of vectors) {
  const v = JSON.parse(fs.readFileSync(path.join(VECTORS, file), 'utf8'));
  test(`merge vector ${file}: ${v.description}`, () => {
    const before = JSON.stringify(v);
    assert.deepEqual(mergeData(v.base, v.changes), v.expected);
    assert.equal(JSON.stringify(v), before, 'its inputs untouched');
  });
}

test('merge: no name changes an object\'s prototype (__proto__ from the app or another copy, CodeQL js/remote-property-injection)', () => {
  // Parsed, as the link gives them: JSON makes __proto__ an own key, which `x[key] = …` would turn into a prototype.
  const v = JSON.parse(fs.readFileSync(path.join(VECTORS, '09-reserved-name.json'), 'utf8'));
  const plain = (o: unknown) => Object.getPrototypeOf(o) === Object.prototype;
  for (const set of [mergeData(v.base, v.changes)]) {
    assert.ok(plain(set.items), 'the collections');
    for (const [name, list] of Object.entries(set.items)) {
      assert.ok(plain(list), `${name}'s items`);
      assert.equal((list as Record<string, unknown>).polluted, undefined, `${name}: nothing inherited`);
    }
  }
  // The app's tabs kept by a copy (keptTabs): an id of __proto__ is no tab.
  const s = M.normalizeState({});
  const set = JSON.parse(`{"format":1,"items":{"tabs":{"__proto__":{"updatedAt":1,"value":{"url":"https://evil.test/","spaceId":"${s.spaces[0].id}","order":0}}}}}`);
  const next = stateFromDataSet(s, set);
  assert.ok(plain(next.keptTabs), 'keptTabs');
  assert.deepEqual(Object.keys(next.keptTabs), []);
});

test('merge: the set it makes is this format; a null value is a value', () => {
  assert.equal(mergeData({ format: 1, items: {} }, []).format, DATA_FORMAT);
  assert.equal(isChange({ collection: 'x', id: 'y', updatedAt: 1, value: null }), true);
});

// ---- the data set from the state ------------------------------------------------------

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
// A state's pins with p2 (Personal's) added, or with one taken out.
const withPin = (s: State, pin: Pin): State => ({ ...s, pins: [...s.pins, pin] });
const withoutPin = (s: State, id: string): State => ({ ...s, pins: s.pins.filter((p) => p.id !== id) });
const P2: Pin = { id: 'p2', spaceId: 'personal', url: 'https://two.test/', title: 'Two', pos: 0 };

test('the data set\'s items: spaces in order, pins by address, folders, Margin\'s tabs open or not (web pages only, by their own ids), the archive, settings, theme settings, site icons; nothing of the browser\'s ids', () => {
  const s = sampleState();
  const items = itemsFrom(s);
  assert.deepEqual(Object.keys(items), Object.keys(SOURCES));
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
  assert.deepEqual(COLLECTIONS, [...Object.keys(SOURCES), 'userThemes']);
});

test('the data set: a space\'s theme goes with it and comes back; none written for a space with none', () => {
  const state = plainState({ spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '✨', color: '#00b894', theme: 'pixel' }] });
  const spaces = collectionFrom(state, 'spaces');
  assert.equal(spaces.work.theme, 'pixel');
  assert.equal('theme' in spaces[state.spaces[0].id], false, 'a space with none: no field (its value as before)');
  const back = stateFromDataSet(M.defaultState(), dataSetFrom(state, { now: 1 }));
  assert.deepEqual(back.spaces.map((sp) => sp.theme ?? null), [null, 'pixel']);
});

test('the converter (first link): today\'s extension storage as a data set, user themes too, times from the queue\'s meta where it has them', () => {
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
  assert.deepEqual(Object.keys(set.items.tabs).sort(), Object.keys(itemsFrom(s).tabs).sort());
  assert.deepEqual(set.items.userThemes.mine.value.id, 'mine');
  assert.deepEqual(set.items.siteIcons['https://a.test'].value.at, 60);
  // An earlier build's storage (lost tabs, records without ids) converts too.
  const old = dataSetFromStorage({ spaces: s.spaces, tabs: { 9: { id: 9, windowId: 1, index: 0, url: 'https://x.test/', title: 'X' } }, tabSpace: { 9: 'work' }, lostTabs2: { windows: [{ key: 'k', at: 1, size: 1, tabs: [{ url: 'https://l.test/', spaceId: 'work', lastActive: 1, windowId: 3, index: 0 }] }] } }, { now: 9 });
  assert.deepEqual(Object.values(old.items.tabs as Record<string, { value: { url: string } }>).map((t) => t.value.url).sort(), ['https://l.test/', 'https://x.test/']);
});

test('the data set back into the state (the cache refilled): spaces, pins, folders, the archive, settings, icons; open tabs keep their browser tabs and take their space and place; the rest are kept tabs', () => {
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
  assert.deepEqual(itemsFrom(refilled), itemsFrom(s), 'the same data set');
  // A deleted item isn't brought back.
  const without = mergeData(set, [{ collection: 'pins', id: 'p1', updatedAt: 2, deleted: true }]);
  assert.deepEqual(stateFromDataSet(s, without).pins, []);
});

test('the data set\'s spaces in place of the copy\'s: a tab in a space the set took away joins its window\'s space, or the first', () => {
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

// ---- the queue -------------------------------------------------------------------------

test('the queue: the first look starts every item at 0 (not queued); changes, new items and deletions get their times; the same values again change nothing', () => {
  const s = sampleState();
  const base = track(null, collectionFrom(s, 'pins'), 1000);
  assert.deepEqual(base.items.p1, [0, fingerprint(collectionFrom(s, 'pins').p1)]);
  assert.deepEqual(base.gone, {});
  assert.equal(track(base, collectionFrom(s, 'pins'), 2000), base, 'nothing changed: the same object (nothing written)');
  let next = withPin(s, P2);
  next = { ...next, pins: next.pins.map((p) => (p.id === 'p1' ? { ...p, title: 'Pin!' } : p)) };
  const changed = track(base, collectionFrom(next, 'pins'), 3000);
  assert.equal(changed.items.p1[0], 3000);
  assert.equal(changed.items.p2[0], 3000);
  const deleted = track(changed, collectionFrom(withoutPin(next, 'p1'), 'pins'), 4000);
  assert.deepEqual(deleted.gone, { p1: 4000 });
  assert.equal(deleted.items.p1, undefined);
  const back = track(deleted, collectionFrom(next, 'pins'), 5000);
  assert.deepEqual(back.gone, {}, 'made again: no longer a tombstone');
  assert.equal(back.items.p1[0], 5000);
  const metas = { pins: deleted };
  const items = { pins: collectionFrom(withoutPin(next, 'p1'), 'pins') };
  assert.deepEqual(pendingChanges(metas, items, 0), [
    { collection: 'pins', id: 'p2', updatedAt: 3000, value: items.pins.p2 },
    { collection: 'pins', id: 'p1', updatedAt: 4000, deleted: true },
  ], 'oldest first, the values as they are now');
  assert.deepEqual(pendingChanges(metas, items, 3000).map((c) => c.id), ['p1'], 'since the last change the app took');
});

test('the queue: a change in the same millisecond as the item\'s last time (or after a time ahead of this clock) still gets a newer one', () => {
  const s = sampleState();
  const base = track(null, collectionFrom(s, 'pins'), 1000);
  const renamed = (title: string) => collectionFrom({ ...s, pins: s.pins.map((p) => (p.id === 'p1' ? { ...p, title } : p)) }, 'pins');
  const first = track(base, renamed('One'), 3000);
  assert.equal(first.items.p1[0], 3000);
  assert.equal(track(first, renamed('Two'), 3000).items.p1[0], 3001, 'the same millisecond: just after');
  const ahead = { items: { ...first.items, p1: [9000, first.items.p1[1]] }, gone: {} };
  assert.equal(track(ahead, renamed('Three'), 3000).items.p1[0], 9001, 'after a time ahead of now');
  assert.equal(track(ahead, collectionFrom(withoutPin(s, 'p1'), 'pins'), 3000).gone.p1, 9001, 'a deletion too');
});

test('the queue\'s tombstones are kept TOMBSTONE_MS, at most TOMBSTONE_CAP per collection', () => {
  const gone: Record<string, number> = {};
  for (let i = 0; i < TOMBSTONE_CAP + 5; i++) gone[`x${i}`] = 10_000 + i;
  const meta = track({ items: {}, gone }, {}, 20_000);
  assert.equal(Object.keys(meta.gone).length, TOMBSTONE_CAP);
  assert.equal('x0' in meta.gone, false, 'the oldest go first');
  const later = track(meta, {}, 10_000 + TOMBSTONE_MS + 2003);
  assert.deepEqual(Object.keys(later.gone).sort(), ['x2003', 'x2004'].sort(), 'older than TOMBSTONE_MS: gone');
});

test('a wiped cache merged with the app\'s data: the app\'s data stays, the changes made since are taken (no defaults over the user\'s spaces)', () => {
  const app = { format: 1, items: { spaces: { personal: { updatedAt: 1_700_000_000_000, value: { name: 'Me', emoji: '🙂', color: '#e84393', order: 0 } } } } };
  const fresh = M.defaultState();
  const metas = Object.fromEntries(Object.keys(SOURCES).map((c) => [c, track(null, collectionFrom(fresh, c), 1)]));
  const queue = pendingChanges(metas, itemsFrom(fresh), 0);
  assert.deepEqual(queue, [], 'its defaults aren\'t changes');
  const merged = mergeData(app, queue);
  assert.equal(stateFromDataSet(fresh, merged).spaces[0].name, 'Me');
});

test('a wiped extension cache recovers the highlighted saved tab from app data, even with tied recency', () => {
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

test('a space\'s background (M2.9) goes to the set and back as the model reads it; none, no key', () => {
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
