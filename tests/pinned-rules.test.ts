// shared/pinned-rules.ts, the pinned area's and the favorites' rules the pages read: the caps, a folder's depth, a
// space's favorites, an address's key. Literal answers (the library's own rules are margin-core's, spec'd by
// tests/fixtures/library/cases).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../extension/shared/pinned-rules.ts';
import { normalizeUrl } from '../extension/shared/view.ts';
import { defaultState } from '../extension/state/model.ts';
import { PERSONAL } from './ui/plain-state.ts';
import type { Folder, Settings } from '../types/margin.d.ts';

const folder = (id: string, parentId?: string, spaceId = 'personal'): Folder => ({ id, spaceId, name: id.toUpperCase(), open: true, pos: 0, ...(parentId ? { parentId } : {}) });

test('the pages\' rules: the caps, a folder\'s depth, a space\'s favorites, an address\'s key', () => {
  assert.equal(R.FAVORITES_CAP, 12);
  assert.equal(R.MAX_FOLDER_DEPTH, 16);
  // a ⊃ b ⊃ c, and a cycle in stored data (x in y, y in x); w is another space's, in c.
  const folders = [folder('a'), folder('b', 'a'), folder('c', 'b'), folder('x', 'y'), folder('y', 'x'), folder('w', 'c', 'work')];
  const depths: [string | null, number][] = [['a', 0], ['b', 1], ['c', 2], ['x', 2], ['nope', 0], [null, 0]];
  for (const [id, depth] of depths) assert.equal(R.folderDepth({ folders }, id, 'personal'), depth, String(id));
  assert.equal(R.folderDepth({ folders }, 'w', 'work'), 0, 'its own space\'s folders only');
  const spaces = [PERSONAL, { ...PERSONAL, id: 'w', name: 'W', profile: 'p-1' }];
  const defaults = defaultState().settings;
  const scopes: [Settings, string[]][] = [
    [defaults, ['global', 'global', 'global']],
    [{ ...defaults, favoritesScope: 'profile' }, ['profile:default', 'profile:p-1', 'profile:default']],
  ];
  for (const [settings, expected] of scopes) assert.deepEqual(['personal', 'w', null].map((space) => R.favoriteScopeOf({ settings, spaces }, space)), expected, String(settings.favoritesScope));
  const urls: [string | null, string][] = [['https://a.example/', 'https://a.example'], ['https://a.example/x?y=1#z', 'https://a.example/x?y=1'], ['not a url', 'not a url'], ['', ''], [null, '']];
  for (const [url, key] of urls) assert.equal(normalizeUrl(url), key, String(url));
});
