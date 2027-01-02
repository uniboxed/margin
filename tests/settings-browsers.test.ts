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

import { stepsFor } from '../app/shared/ui/browsers/needs.ts';
test('Firefox’s add-on comes from this copy of Margin where it has the signed file, else from the release page', () => {
  const fox = (more: object) => stepsFor({ browsers: [{ id: 'firefox', name: 'Firefox', installed: true, state: 'new', extension: 'missing', fromFile: true, ...more }] }).find(s => s.id === 'extension')!;
  assert.deepEqual([fox({ way: 'file' }).button, fox({ way: 'file' }).how], ['Open Firefox', 'Firefox asks once. Press Add.']);
  assert.equal(fox({ way: 'absent' }).button, 'Get It in Firefox');
  assert.match(fox({ way: 'absent' }).how, /^Margin’s page on GitHub opens in Firefox\. .*firefox-extension\.xpi/);
  assert.match(fox({ way: 'absent', state: 'silent' }).how, /^If Margin is in Firefox’s add-ons, turn it on\./);
  assert.equal(fox({ way: 'absent' }).action, 'extensions');
});

test('Chrome, Edge and Brave get Margin from the Chrome Web Store where Margin.app says so, each by its own button, else from the folder', () => {
  const step = (more: object) => stepsFor({ browsers: [{ id: 'edge', name: 'Microsoft Edge', short: 'Edge', installed: true, state: 'new', extension: 'missing', corner: 'left', press: 'Press Get, then Add extension.', ...more }] })
    .find(s => s.id === 'extension')!;
  const { title, button, how, action, done } = step({ way: 'store' });
  assert.deepEqual([title, button, action, done], ['Add Margin to Edge', 'Open Chrome Web Store', 'extensions', false]);
  assert.equal(how, 'Press Get, then Add extension. If Edge asks about your new tab page, keep Margin’s.');
  assert.match(step({ way: 'store', state: 'silent' }).how, /^If Margin is in Edge’s extensions, turn it on there\. Otherwise, press Get, then/);
  assert.match(step({ way: 'store', stage: 'waiting' }).how, /Waiting for Edge…$/);
  assert.equal(step({ way: 'folder' }).button, 'Open Both');
  assert.match(step({ way: 'folder' }).how, /^Turn on Developer mode at the left\./);
  assert.doesNotMatch(step({ way: 'folder' }).how, /Press Get/);
});

test('Safari’s own settings that suit Margin are offered under it until they’re set', () => {
  const rows = (more: object) => browserRows({ browserSetup: { access: 'on', chosen: 'safari', browsers: [{ id: 'safari', name: 'Safari', installed: true, state: 'ready', tabbed: true, ...more }] } }, [], 'safari')
    .filter(r => /^browserFix:safari:(compact|newTabs)$/.test(r.id)).map(r => r.label);
  assert.deepEqual(rows({ compact: false, newTabs: false }), ['Use Compact', 'Use Margin']);
  assert.deepEqual(rows({ compact: true, newTabs: false }), ['Use Margin']);
  assert.deepEqual(rows({ compact: true, newTabs: true }), []);
  assert.deepEqual(rows({}), [], 'not said: not offered');
});
