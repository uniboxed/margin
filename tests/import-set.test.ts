// A copy's set for Margin.app's import (shared/data-set.ts `importSetFrom`, the copy's `importSet` answer): the five
// collections the import reads, read only; and the extension's own set as a fresh install makes it, kept as
// tests/fixtures/extension-default-set.json for margin-core's rule of a set that's only the extension's untouched defaults
// (library/import.rs `untouched`, object_tests.rs). `UPDATE_FIXTURES=1` writes it again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { IMPORT_COLLECTIONS, importSetFrom } from '../extension/shared/data-set.ts';

const FIXTURE = fileURLToPath(new URL('./fixtures/extension-default-set.json', import.meta.url));

test('a fresh install\'s set (storage empty): the extension\'s default space, nothing else; as the fixture margin-core reads', () => {
  const fresh = importSetFrom({});
  assert.deepEqual(Object.keys(fresh.values), [...IMPORT_COLLECTIONS]);
  assert.deepEqual(Object.keys(fresh.values.spaces), ['personal']);
  for (const c of ['pins', 'folders', 'tabs', 'archive']) assert.deepEqual(fresh.values[c], {}, c);
  const text = `${JSON.stringify({ about: 'The extension\'s own set as a fresh install makes it (tests/import-set.test.ts, shared/data-set.ts importSetFrom of empty storage): margin-core\'s untouched defaults (library/import.rs `untouched`).', values: fresh.values }, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) writeFileSync(FIXTURE, text);
  assert.equal(readFileSync(FIXTURE, 'utf8'), text, 'the fixture is what the extension makes (UPDATE_FIXTURES=1 to write it)');
});

test('a copy\'s set for the import: only the five collections, its spaces, pins, folders, Margin tabs and archive as stored', () => {
  const raw = {
    spaces: [{ id: 'work', name: 'Work', emoji: '💼', color: '#123456' }],
    pins: [{ id: 'p1', spaceId: 'work', url: 'https://p.example/', title: 'P' }],
    folders: [{ id: 'f1', spaceId: 'work', name: 'F' }],
    favicons: { 'https://p.example': { data: 'data:image/png;base64,QQ', href: '', at: 1 } },
    settings: { theme: 'arcadia' },
  };
  const set = importSetFrom(raw);
  assert.deepEqual(Object.keys(set.values), [...IMPORT_COLLECTIONS]);
  assert.equal(set.values.spaces.work.name, 'Work');
  assert.equal(set.values.pins.p1.url, 'https://p.example/');
  assert.equal(set.values.folders.f1.name, 'F');
  assert.ok(!('siteIcons' in set.values) && !('settings' in set.values), 'no icons, no settings');
  assert.deepEqual(raw.spaces[0], { id: 'work', name: 'Work', emoji: '💼', color: '#123456' }, 'nothing written');
});
