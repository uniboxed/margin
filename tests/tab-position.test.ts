import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsFields, saveField } from '../app/shared/ui/settings-form.ts';
import { checkManifest } from '../app/shared/ui/theme-schema.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { tabPosition as normalized } from '../app/shared/ui/tab-position.ts';
import { smallState } from './ui/fixtures.ts';

test('tab position is one checked preference across Spaces, sidebar sides and themes', () => {
  const state = smallState();
  const s = { sidebarSide: 'right', pageToolbar: true, tabPosition: 'constructor' } as const;
  const field = settingsFields(s).find(f => f.id === 'tabPosition')!;
  assert.equal(field.value, 'sidebar');
  assert.equal(saveField(field, 'left', s), null);
  assert.equal(saveField(field, 'sidebar', s), null);
  assert.equal(normalized(s.tabPosition), 'sidebar');
  for (const tabPosition of ['vertical', 'top', 'bottom'] as const) {
    assert.deepEqual(saveField(field, tabPosition, s), { type: 'updateSettings', payload: { patch: { tabPosition } } });
    const vm = buildViewModel({ state: { ...state, settings: { ...s, tabPosition } }, ui: { sidebarSide: 'right' } });
    assert.equal(vm.window.tabPosition, tabPosition);
    assert.equal(vm.window.side, 'right');
  }
});

test('a package can provide its own tab layout or opt into the shared strip and toolbar', () => {
  const check = (layout: object) => checkManifest(JSON.stringify({
    id: 'sample', name: 'Sample', version: '1.0.0', author: 'Test', layout,
  }), { files: [] });
  assert.equal(check({}).manifest.layout.tabStrip, undefined);
  for (const layout of [{ tabStrip: 'managed', toolbar: 'compact' }, { tabStrip: 'custom', toolbar: 'standard' }]) {
    const result = check(layout);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.manifest.layout, layout);
  }
  assert.ok(check({ tabStrip: 'unknown' }).errors.length);
  assert.ok(check({ toolbar: true }).errors.length);
});
