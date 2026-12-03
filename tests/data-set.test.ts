// A copy's stored state as collections (shared/data-set.ts collectionFrom): what Margin.app's import reads of it
// (tests/import-set.test.ts has the import's own answer, importSetFrom). The merge and its vectors
// (tests/fixtures/data-merge) are margin-core's (data/set.rs); the sync, the converter and the refill went (2026-12-02).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IMPORT_COLLECTIONS, collectionFrom } from '../extension/shared/data-set.ts';
import * as M from '../extension/state/model.ts';
import type { Space, State } from '../types/margin.d.ts';
import { keptTab, PERSONAL, plainState } from './ui/plain-state.ts';

// The import's collections of a state: { collection: { id: value } }.
const itemsOf = (s: State) => Object.fromEntries(IMPORT_COLLECTIONS.map((c) => [c, collectionFrom(s, c)]));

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

test('the collections: spaces in order, pins by address, folders, Margin\'s tabs open or not (web pages only, by their own ids), the archive; nothing of the browser\'s ids', () => {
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
  assert.deepEqual(Object.keys(items), ['spaces', 'pins', 'folders', 'tabs', 'archive'], 'nothing else: no settings, no icons (the app has its own)');
  const text = JSON.stringify(items);
  assert.equal(text.includes('"windowId"'), false);
  assert.equal(/"tabId"|"wasTab"|activeSpaceByWindow/.test(text), false);
});

test('a space\'s theme goes with it; none written for a space with none', () => {
  const state = plainState({ spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '✨', color: '#00b894', theme: 'pixel' }] });
  const spaces = collectionFrom(state, 'spaces');
  assert.equal(spaces.work.theme, 'pixel');
  assert.equal('theme' in spaces[state.spaces[0].id], false, 'a space with none: no field (its value as before)');
});





test('a space\'s background (M2.9) goes to the collections as the model reads it; none, no key', () => {
  const state = { ...M.defaultState(), spaces: [
    { id: 'a', name: 'A', emoji: '', color: '#abcdef', background: { colors: ['#ABCDEF'], amount: 0.47 } },
    { id: 'b', name: 'B', emoji: '', color: '', background: { colors: [] } },
  ] } as any;
  const values = collectionFrom(state, 'spaces');
  const read = { colors: ['#abcdef'], wheel: 'analogous', intensity: 0.5, texture: 'grain', amount: 0.45, appearance: 'auto' };
  assert.deepEqual(values.a.background, read);
  assert.equal('background' in values.b, false);
});
