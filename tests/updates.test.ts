// Margin's own updates as the page has them (app/shared/ui/updates.ts): the words for every state the core says
// (margin-core updates/), Settings' rows, the sidebar's card, the notices, and what's new, from the release's notes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UPDATE_ACTS, UPDATE_STATES, UPDATE_WHYS, checkedText, channelHelp, tooNewIn, updateWords, updatesOf } from '../app/shared/ui/updates.ts';
import { pageCard, paneCard } from '../app/shared/ui/page-card.ts';
import { saveField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { resetPatch } from '../app/shared/ui/settings/changes.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { NOTICES, fillNotice } from '../extension/shared/notices.ts';
import { newsFor, newsIn } from '../scripts/news.ts';
import { smallState, W } from './ui/fixtures.ts';

const NOW = new Date(2027, 0, 5, 12, 0), AT = new Date(2027, 0, 5, 9, 41).getTime();
const view = (more: object = {}) => updatesOf({ updates: { version: '0.2.0', state: 'newest', channel: 'stable', byItself: true, readAt: AT, ...more } })!;
const rows = (more: object, os = 'mac') => settingsFields({ updates: { version: '0.2.0', state: 'newest', channel: 'stable', byItself: true, ...more } }, { updates: true, appSearch: true }, { os })
  .filter((f) => ['updates', 'updateByHand', 'updateDownloads', 'updateChannel', 'news'].includes(f.id));

test('what the app says is checked before it’s drawn', () => {
  for (const settings of [null, {}, { updates: null }, { updates: { version: '0.2.0' } }, { updates: { version: '<b>', state: 'ready' } }, { updates: { version: '0.2.0', state: 'evil' } }]) assert.equal(updatesOf(settings), null, JSON.stringify(settings));
  assert.deepEqual(updatesOf({ updates: { version: '0.2.0', state: 'coming', channel: 'beta', next: '0.2.1<', part: 400, why: 'x', moved: 'y', readAt: 1e99, from: 3 } }),
    { version: '0.2.0', state: 'coming', channel: 'stable', byItself: true, nightly: false, part: 100 });
});

test('every state is said in plain words, with one thing to press at most', () => {
  for (const state of UPDATE_STATES) for (const why of state === 'failed' ? UPDATE_WHYS : [undefined]) for (const mac of [true, false]) {
    const w = updateWords(view({ state, why, next: '0.2.1', part: 47 }), { mac, now: NOW }), name = `${state} ${why ?? ''}`;
    assert.match(w.text, /^[A-Z].*[.…%]$/, name);
    assert.doesNotMatch(w.text, /undefined|NaN|null|error|feed|signature|appcast/i, name);
    assert.ok(!w.button || UPDATE_ACTS.includes(w.act!), name);
    if (!mac) assert.doesNotMatch(w.text, /macOS/, name);
  }
  const says = (more: object) => updateWords(view(more), { now: NOW });
  assert.match(says({}).text, /^You have the newest version\. Checked today at 9:41/);
  assert.match(says({ state: 'coming', next: '0.2.1', part: 47 }).text, /Margin 0\.2\.1: 40%/);
  assert.deepEqual([says({ state: 'ready', next: '0.2.1' }).button, says({ state: 'ready', next: '0.2.1' }).act], ['Restart to Update', 'restart']);
  assert.match(says({ state: 'there', next: '0.2.1', password: true }).text, /password/);
  assert.match(says({ state: 'failed', why: 'offline' }).text, /can’t reach the internet/);
  assert.match(says({ state: 'failed', why: 'space' }).text, /isn’t enough room/);
  assert.equal(says({ state: 'place' }).act, 'move');
  assert.match(says({ state: 'place', moved: 'taken' }).text, /Quit that one/);
  assert.equal(says({ state: 'own' }).button, undefined);
  // A nightly's reader back on Stable, whose newest is older: kept, and said so where they chose it too.
  assert.match(says({ version: '0.2.0.14', nightly: true }).text, /keep this nightly until a newer stable version/);
  assert.match(channelHelp(view({ version: '0.2.0.14', nightly: true })), /keep it until a newer stable version/);
  assert.doesNotMatch(channelHelp(view()), /keep it/);
});

test('a browser’s extension ahead of this Margin: one plain line before how the update stands, and on a page’s card', () => {
  const chrome = { id: 'chrome', name: 'Chrome' }, edge = { id: 'edge', name: 'Edge' }, brave = { id: 'brave', name: 'Brave' };
  const says = (more: object) => updateWords(view(more), { now: NOW });
  const line = 'Margin’s extension in Chrome is newer than this Margin, so some things there may not work until Margin is updated. ';
  assert.equal(says({ behind: [chrome], state: 'ready', next: '0.2.1' }).text, `${line}Margin 0.2.1 is ready. It’s put in place when you restart or quit Margin.`);
  assert.equal(says({ behind: [chrome], state: 'ready', next: '0.2.1' }).act, 'restart', 'its button stays');
  assert.equal(says({ behind: [chrome], state: 'own' }).text, `${line}This copy was built on this computer, so it doesn’t update itself.`);
  assert.match(says({ behind: [chrome] }).text, /The newer Margin isn’t out yet\. Checked today/, 'never “You have the newest version” beside it');
  assert.match(says({ behind: [chrome, edge, brave] }).text, /^Margin’s extension in Chrome, Edge and Brave is newer/);
  assert.equal(rows({ behind: [chrome] })[0].help!.startsWith(line), true);
  // Checked as the rest is: nothing that isn't a browser's name.
  for (const behind of [null, 'x', [], [{}], [{ id: '<b>', name: 'x' }], [{ id: 'chrome' }], [{ id: 'chrome', name: ' ' }], [null]]) assert.equal(view({ behind }).behind, undefined, JSON.stringify(behind));
  // The card of a page that can't come up, in that browser only.
  const settings = { updates: { version: '0.2.0', state: 'newest', behind: [chrome] } };
  assert.deepEqual([tooNewIn(settings, 'chrome'), tooNewIn(settings, 'edge'), tooNewIn(settings, null), tooNewIn({}, 'chrome')], [true, false, false, false]);
  const browser = { id: 'chrome', name: 'Chrome', engine: 'chromium', tabbed: false };
  const card = (tooNew: boolean, why = 'silent') => pageCard({ state: 'failed', name: 'News', browser, why, tooNew });
  assert.match(card(true).detail, /^Margin’s extension in Chrome is newer than this Margin\. Update Margin in Settings › Apps & Startup/);
  assert.match(card(false).detail, /didn’t answer/);
  assert.match(card(true, 'start').detail, /didn’t start/, 'another reason stays what it is');
  assert.equal(paneCard('News', browser, 'silent', true).detail, card(true).detail);
});

test('when it last looked, by the clock', () => {
  assert.match(checkedText(AT, NOW), /^Checked today at 9:41/);
  assert.match(checkedText(AT - 24 * 3600e3, NOW), /^Checked yesterday at/);
  assert.match(checkedText(AT - 72 * 3600e3, NOW), /^Checked on /);
  assert.equal(checkedText(undefined, NOW), '');
});

test('Settings: the version and how it stands, the channel, by itself or not, what’s new', () => {
  const [now, downloads, channel, news] = rows({});
  assert.deepEqual([now.id, now.title, now.label, now.disabled], ['updates', 'Margin 0.2.0', 'Check for Updates', false]);
  assert.deepEqual([downloads.id, downloads.checked, channel.id, channel.options.map((o) => `${o.label}${o.selected ? '*' : ''}`).join()], ['updateDownloads', true, 'updateChannel', 'Stable*,Nightly']);
  assert.equal(news.id, 'news');
  assert.match(channel.help, /^Stable: .+ Nightly: /);
  assert.equal(rows({ state: 'coming', next: '0.2.1', part: 3 })[0].disabled, true, 'under way: nothing to press');
  assert.equal(rows({ version: '0.2.0.14', nightly: true })[0].title, 'Margin 0.2.0.14, a nightly');
  assert.deepEqual(rows({ state: 'failed', why: 'signature' }).slice(0, 2).map((f) => f.id), ['updates', 'updateByHand']);
  assert.equal(rows({ state: 'failed', why: 'offline' })[1].id, 'updateDownloads');
  // Nothing to choose where nothing can be put in place.
  for (const state of ['own', 'place']) assert.deepEqual(rows({ state }).map((f) => f.id), ['updates', 'news'], state);
  assert.equal(rows({ state: 'own' })[0].kind, 'info');
  assert.deepEqual(settingsFields({}, { updates: true, appSearch: true }, { os: 'mac' }).filter((f) => f.id === 'updates'), [], 'an app that says nothing of them');
});

test('Settings: error reports, off until the person says so, and only where they can be sent', () => {
  const row = (settings: object, features: object = { errorReports: true, appSearch: true }) => settingsFields(settings, features, { os: 'mac' }).find((f) => f.id === 'errorReports');
  assert.equal(row({}), undefined, 'a Margin built on this computer');
  assert.equal(row({ errorReports: false }, { appSearch: true }), undefined);
  const off = row({ errorReports: false })!;
  assert.deepEqual([off.kind, off.checked, off.label, row({ errorReports: true })!.checked], ['toggle', false, 'Send error reports', true]);
  assert.deepEqual(saveField(off, true, {}), { type: 'updateSettings', payload: { patch: { errorReports: true } } });
  assert.equal('errorReports' in resetPatch({ errorReports: true, textSize: 15 }), false, 'Put Everything Back leaves the answer');
});

test('the sidebar’s card is there while a new version waits, never in a private window', () => {
  const card = (state: string, more: object = {}, features: object = { updates: true }) => buildViewModel({
    state: { ...smallState(), settings: { ...smallState().settings, updates: { version: '0.2.0', state, next: '0.2.1', ...more } } }, windowId: W, platform: { app: true, os: 'mac', features }, ui: { tabId: null } } as any).updateAvailable;
  assert.equal(card('ready'), true);
  assert.equal(card('restarting'), true);
  assert.equal(card('ready', { hidden: true }), false, 'put away with its cross');
  for (const state of ['idle', 'looking', 'newest', 'there', 'coming', 'checking', 'failed', 'own', 'place']) assert.equal(card(state), false, state);
  assert.equal(card('ready', {}, {}), false);
});

test('the notices: one calm line, the way out first, the version in it', () => {
  for (const kind of ['update-ready', 'update-there', 'update-private', 'updated', 'update-place'] as const) {
    const n = NOTICES[kind], text = fillNotice(n.text, { version: '0.2.1' });
    assert.doesNotMatch(text, /[{}]/, kind);
    assert.equal(n.actions.length, 2);
    assert.ok(!n.actions[0].primary && n.actions[1].primary, kind);
  }
  assert.equal(fillNotice(NOTICES['update-ready'].text, { version: '0.2.1' }).split('.')[0], 'Margin 0');
  assert.deepEqual(NOTICES['update-ready'].actions.map((a) => a.label), ['Later', 'Restart to Update']);
  assert.match(NOTICES['update-private'].text, /closes your private window/);
});

test('what’s new: the first list of the release’s own notes', () => {
  const notes = '# Margin 0.2.1\n\nWords.\n\n- not this\n\n<!--\n- nor this\n-->\n\n## New\n\n- **Spaces** open [faster](https://a.test) now,\n  and `all` of them.\n* Second.\n\n## Fixed\n\n- No.\n';
  assert.deepEqual(newsIn(notes, '0.2.1'), { version: '0.2.1', lines: ['Spaces open faster now, and all of them.', 'Second.'] });
  assert.equal(newsIn('# Nothing here\n', '0.2.1'), null);
  assert.equal(newsFor('9.9.9'), null);
});
