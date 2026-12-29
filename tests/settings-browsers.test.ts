import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserRows } from '../app/shared/ui/browsers/list.ts';
import { placePatch, spacePlaces, SAME } from '../app/shared/ui/browsers/places.ts';

const setup = { access: 'on', chosen: 'safari', waitsFor: 'edge', browsers: [
  { id: 'edge', name: 'Edge', installed: true, state: 'new', extension: 'missing', way: 'folder' },
  { id: 'brave', name: 'Brave', installed: false, state: 'gone' },
  { id: 'chrome', name: 'Chrome', installed: true, state: 'ready', names: [{ id: 'p', name: 'Home' }, { id: 'w', name: 'Work' }] },
  { id: 'safari', name: 'Safari', installed: true, state: 'ready', tabbed: true },
] };
test('the chosen browser stays until setup ends, and missing choices stay visible', () => {
  const list = browserRows({ browserSetup: setup, privateBrowser: 'edge' }, [{ name: 'Study', browser: 'brave' }], 'brave');
  assert.deepEqual(list.filter(r => r.id.startsWith('browserSteps:')).map(r => r.title), ['Safari','Brave','Chrome','Edge']);
  assert.equal(list.find(r => r.id === 'webBrowser')?.value, 'safari');
  assert.match(list.find(r => r.id === 'webBrowser')?.help ?? '', /Still Safari/);
  assert.ok(list.some(r => r.id === 'replaceBrowser:brave'));
  assert.equal(list.find(r => r.id === 'privateBrowser')?.value, 'edge');
  assert.ok(browserRows({ browserSetup: setup }, [], 'edge').some(r => r.label === 'Open Both'));
});
test('a space can follow Settings or choose the same browser explicitly, including a particular profile', () => {
  assert.deepEqual(spacePlaces(setup)?.list.map(p => p.name), ['Same as Settings (Safari)', 'Chrome · Home', 'Chrome · Work', 'Safari']);
  assert.deepEqual(placePatch(setup, null, SAME), { browser: 'safari', profile: null, ownBrowser: false });
  assert.deepEqual(placePatch(setup, null, 'safari'), { browser: 'safari', profile: null, ownBrowser: true });
  assert.deepEqual(placePatch(setup, null, 'chrome:w'), { browser: 'chrome', profile: 'w', ownBrowser: true });
  const gone = { browser: 'chrome', profile: 'old', ownBrowser: true };
  assert.equal(spacePlaces(setup, gone)?.name, 'Chrome (not connected)');
  for (const id of ['@gone', 'chrome:old', 'edge']) assert.equal(placePatch(setup, gone, id), null);
});
