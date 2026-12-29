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

test('a browser’s own settings can time out without changing where new pages open', () => {
  const open = (stage: string) => browserRows({browserSetup: { ...setup, browsers: setup.browsers.map(b => ({ ...b, stage })) }}, [], 'chrome')
    .find(r => r.id === 'browserSettings:chrome')!;
  assert.equal(open('opening').disabled, true);
  assert.equal(open('notOpened').label, 'Try Again');
  assert.match(open('notOpened').help, /didn’t open/);
});

import { keepThisSite } from '../app/shared/ui/browsers/places.ts';
test('Keep This Site Open uses the tab’s own browser and keeps earlier sites', () => {
  const state = {
    settings: { browserSetup: { browsers: [{ id: 'chrome', tabbed: false }, { id: 'safari', tabbed: true }] }, neverSleepSites: ['old.example'] },
    spaces: [{ id: 'a', browser: 'safari' }], tabSpace: { 1: 'a' },
    tabs: { 1: { url: 'https://news.example/games', target: { browser: 'chrome' } } },
  };
  assert.deepEqual(keepThisSite(state, 1), ['old.example', 'news.example']);
  state.settings.neverSleepSites.push('news.example');
  assert.equal(keepThisSite(state, 1), null);
  state.tabs[1].target.browser = 'safari';
  state.settings.neverSleepSites.pop();
  assert.equal(keepThisSite(state, 1), null);
});
