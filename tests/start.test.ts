import { test } from 'node:test';
import assert from 'node:assert/strict';
import { face, pageOf } from '../app/shared/ui/start/faces.ts';
import type { Here } from '../app/shared/ui/start/messages.ts';
import { counts, explain, failure, works } from '../app/shared/ui/start/words.ts';
import { stepsFor } from '../app/shared/ui/browsers/steps.ts';

test('Set Up follows the library, this visit and what the browser still needs', () => {
  const here = {} as Here;
  for (const is of ['before', 'waiting', 'open', 'skipped', 'done'] as const) for (const picked of [undefined, 'empty', 'file']) {
    for (const view of ['first', 'setup', 'import'] as const) for (const missing of [0, 1, 4]) {
      const mark = { is, picked }, page = { mark, view, missing };
      const newHere = is === 'open' && !picked, asked = newHere && view === 'first' ? 'hello' : 'where';
      const after = missing && (is !== 'skipped' || view === 'setup') ? 'steps' : 'ready';
      assert.equal(face(page), newHere ? asked : view === 'import' ? 'where' : after);
      assert.equal(face({ ...page, just: {} }), newHere ? asked : 'looks');
      assert.equal(face({ ...page, just: { goneOn: true } }), newHere ? asked : after);
      assert.equal(face({ ...page, just: { here } }), newHere ? asked : 'here');
      assert.equal(face({ ...page, just: { here }, seen: true }), newHere ? asked : view === 'import' ? 'here' : 'looks');
      if (newHere) assert.equal(face({ ...page, begun: true }), 'where', 'the welcome is left once');
    }
  }
  for (const f of ['hello', 'where', 'here'] as const) assert.equal(pageOf(f), 0);
  assert.deepEqual((['looks', 'steps', 'ready'] as const).map(pageOf), [1, 2, 3]);
});

test('counts, failures and the three ways a browser can give its bookmarks', () => {
  assert.equal(counts({ pins: 5, folders: 1 }, false, true), '5 pinned tabs and 1 folder');
  assert.equal(counts({ spaces: 25, pins: 310, folders: 40, favorites: 12, archive: 1 }), '25 spaces, 310 pinned tabs, 40 folders, 12 favorites');
  for (const why of ['blocked', 'broken', 'unknown', 'empty', 'wrongFolder', 'noBookmarks', 'save', 'offline', 'busy', 'notNew'] as const)
    assert.doesNotMatch(failure(why, 'Example'), /!|Accessibility|\bOK\b/);
  const source = { name: 'Chrome', id: 'chrome', brings: 'bookmarks', profiles: true } as const;
  assert.match(explain({ ...source, way: 'folder' }), /Press Allow/);
  assert.match(explain({ ...source, way: 'browser' }), /gives the permission back/);
  assert.match(explain({ ...source, way: 'none' }), /Export Bookmarks/);
  assert.match(explain({ ...source, id: 'file', name: 'a bookmarks file', way: 'none' }), /^In your browser, .*Export Bookmarks\. Then choose that file here\.$/);
  assert.equal(works([]), 'This works with any browser that can save its bookmarks to a file.');
  assert.match(works(['One', 'Two', 'Three', 'Four', 'Five', 'Six']), /with One, Two, Three, Four, Five and any other browser/);
});

test('the browser, then the permission, and only then a warning before quitting a browser', () => {
  const b = { id: 'safari', name: 'Safari', installed: true, extension: 'off', sites: false, outside: true };
  const list = (access: string) => stepsFor({ browsers: [b], access, accessName: 'System & App Protection Override' });
  assert.deepEqual(list('off').map(s => s.id), ['extension', 'sites', 'access']);
  b.extension = 'on'; b.sites = true;
  assert.match(list('some').at(-1)!.how, /some apps/);
  assert.equal(list('again').at(-1)!.button, 'Open Margin Again');
  assert.equal(list('on').at(-1)!.title, 'Quit Safari once');
  assert.match(list('on').at(-1)!.how, /private windows/);
  b.outside = false;
  assert.ok(list('on').every(s => s.done));
});

test('setup uses the remembered connection and shows no registration step on success', async () => {
  const { browserState, browserWords, browserList } = await import('../app/shared/ui/browsers/needs.ts');
  const setup = { browsers: [{ id: 'edge', name: 'Edge', installed: true, hostFile: 'ok', linked: false, extension: 'on', running: false }] };
  const b = browserList(setup)[0];
  assert.equal(browserState(b), 'ready');
  assert.equal(browserWords(b, ['Work']).note, 'Used in Work');
  assert.deepEqual(stepsFor(setup).map(s => [s.id, s.done]), [['extension', true]]);
  assert.equal(stepsFor({ browsers: [{ ...b, state: 'silent' }] })[0].done, false);
});
