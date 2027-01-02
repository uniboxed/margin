import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingsFields } from '../app/shared/ui/settings-form.ts';
import { findSettings } from '../app/shared/ui/settings/find.ts';
import { frontPage, results, searchable } from '../app/shared/ui/settings/page.ts';
import { changesPage, resetPatch } from '../app/shared/ui/settings/changes.ts';
import { checkAction, contextFromState } from '../app/shared/ui/actions.ts';
import { MAC_FEATURES, PAGE_BROWSERS } from './support/app-platform.ts';

const fixture = (name: string) => JSON.parse(readFileSync(new URL('./fixtures/' + name + '.json', import.meta.url), 'utf8'));
const features = { ...Object.fromEntries(MAC_FEATURES.map(k => [k, true])), appSearch: true, shortcuts: fixture('shortcut-defaults').mac,
  nestedTabs: true, history: true, openAtSignIn: true, blockGestures: true, ask: true };
const settings = { updates: { version: '0.2.0', state: 'newest', channel: 'stable', byItself: true }, errorReports: false, browserSetup: { chosen: 'safari', access: 'on', browsers: PAGE_BROWSERS.map(b => ({ ...b, installed: true })) } };
const all = settingsFields(settings, features, { includeInactive: true, browsers: PAGE_BROWSERS });
const rows = searchable(all, settings, features, 'safari');

test('every question has its setting among the first three', () => {
  const missed: string[] = [];
  for (const [id, questions] of Object.entries(fixture('settings-questions')) as [string,string[]][]) for (const q of questions) {
    const got = findSettings(rows, q).hits.slice(0, 3).map(f => f.id);
    if (!got.includes(id)) missed.push(q + ' → ' + id + ' (got ' + got.join(', ') + ')');
  }
  assert.equal(missed.join('\n'), '');
});

test('the front page and search use real controls, keep a stable order and never send to Ask automatically', () => {
  assert.deepEqual(frontPage(all, settings, [], []).filter(f => !f.isGroup).map(f => f.id),
    ['themeStore','webBrowser','archiveAfterHours','defaultBrowser','sidebarSide','searchWith']);
  const short = results(rows, 'tab', false, false).fields;
  assert.equal(short.at(-1)?.id, 'showMore');
  assert.equal(short.filter(f => !f.isGroup).length, 4);
  assert.ok(results(rows, 'tab', true, false).fields.length > short.length);
  assert.deepEqual(results(rows, 'weather', false, false).fields, []);
  assert.equal(results(rows, 'weather', false, true).fields[0].id, 'askSettings');
  for (const q of ['rss reader','vpn','printer','sync between Macs']) assert.deepEqual(results(rows, q, false, false).fields.map(f => f.kind), ['info']);
  assert.equal(findSettings([{id:'a',label:'paint'}, {id:'b',label:'lock'}], 'print dock').hits.length, 0);
});

test('only known settings and browsers are destinations', () => {
  const valid = (id: string) => checkAction('settings.show', { id }, contextFromState({ settings })).ok;
  for (const key of ['archiveAfterHours', 'browser:chrome', 'copyUrl']) assert.equal(valid(key), true);
  for (const key of ['__proto__', 'browser:anything', 'removeTheme', 'unknown']) assert.equal(valid(key), false);
});

test('changes give the previous and current values and resetting leaves system choices, themes and shortcuts alone', () => {
  const rows = changesPage([{ id: 'c1', at: Date.now(), on: true, name: 'Close unused tabs', parts: [{ what:'archiveAfterHours', was: null, to: 168, on:true }] }]);
  assert.match(rows[1].title, /7 days/);
  assert.match(rows[1].help, /12 hours/);
  assert.deepEqual(resetPatch({ defaultBrowser: true, openAtSignIn: true, shortcuts: {}, theme: 'a', nestAppTabs: false, archiveAfterHours: 168 }), { nestAppTabs: null, archiveAfterHours: null });
});

test('the login item is off by default and respects the system’s refusal, and asking leaves the last quit plan intact', () => {
  const fields = (settings: any) => settingsFields(settings, features, { os: 'mac', browsers: PAGE_BROWSERS });
  const login = (s: any) => fields(s).find(r => r.id === 'openAtSignIn')!;
  assert.equal(login({}).checked, false);
  assert.equal(login({ openAtSignIn: true }).checked, true);
  const off = { openAtSignIn: true, openAtSignInTurnedOff: true };
  assert.equal(login(off).checked, false);
  assert.equal(login(off).disabled, true);
  assert.ok(fields(off).some(r => r.id === 'loginItems' && r.label === 'Open Login Items'));
  assert.equal(fields({ askBeforeQuit: true, appsAtQuit: 'keep' }).find(r => r.id === 'whenQuit')?.value, 'ask');
});

test('an unavailable default needs attention even with only independent spaces, and a pending choice keeps its explanation', () => {
  const setup = { chosen: 'chrome', waitsFor: 'edge', browsers: [
    { id: 'chrome', name: 'Chrome', installed: false, state: 'gone' },
    { id: 'safari', name: 'Safari', installed: true, state: 'ready' },
    { id: 'edge', name: 'Edge', installed: true, state: 'new' },
  ] };
  const spaces = [{ name: 'Research', browser: 'safari', ownBrowser: true }];
  const s = { browserSetup: setup };
  const fields = settingsFields(s, features, { browsers: PAGE_BROWSERS, airTraffic: { spaces } });
  const front = frontPage(fields, s, spaces, []);
  assert.ok(front.some(f => f.id === 'browserSteps:chrome'));
  assert.match(front.find(f => f.id === 'webBrowser')?.help ?? '', /Edge takes over/);
  assert.equal(searchable(fields, s, features).find(f => f.id === 'browserSettings:chrome')?.label, 'Show Steps');
});
