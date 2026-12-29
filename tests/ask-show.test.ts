import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showFromAsk } from '../app/shared/host/ask-show.ts';

test('Ask shows a place through its own button, with the search words or real setting label', () => {
  const run = (place: string, words?: string, setting?: string, id?: string) => {
    const presses: unknown[] = [];
    showFromAsk({ place, words, setting, id }, (...args) => presses.push(args), (id) => id === 'keepHistory' ? 'Keep history' : undefined);
    return presses;
  };
  assert.deepEqual(run('settings', undefined, 'keepHistory'), [['settings.open', undefined, 'Keep history']]);
  assert.deepEqual(run('history', '  fruit  '), [['activity.history', undefined, 'fruit']]);
  assert.deepEqual(run('downloads', 'a'.repeat(200)), [['activity.downloads', undefined, 'a'.repeat(100)]]);
  assert.deepEqual(run('themes', 'Quiet'), [['themes.open', undefined, 'Quiet']]);
  assert.deepEqual(run('spaces', 'work'), [['library.open', 'spaces', 'work']]);
  assert.deepEqual(run('easels', 'plans'), [['library.open', 'easels', 'plans']]);
  assert.deepEqual(run('easels', undefined, undefined, 'board'), [['easel.open', 'board']]);
  assert.deepEqual(run('site_looks'), [['library.open', 'boosts', '']]);
  assert.deepEqual(run('link_rules'), [['library.open', 'routing', '']]);
  assert.deepEqual(run('deleteSpace', 'work'), []);
});
