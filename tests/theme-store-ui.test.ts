// The theme store's requests and words (docs/THEME-STORE.md; ui/settings-form.ts storeRows, storePrompt, storeWords;
// ui/host-app.ts what goes to the app and what comes back): the store's rows as Margin takes them, Report and Share asked
// about first, only an id ever sent. The store itself: tests/theme-store.test.ts and tests/theme/theme-store.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsFields, fieldsIn, storePrompt, storeRows, storeWords, storeKey, type SettingsField } from '../app/shared/ui/settings-form.ts';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { W } from './ui/fixtures.ts';
import { tick } from './support/wait.ts';
import { MAC } from './support/app-platform.ts';

const byId = (fields: SettingsField[]) => Object.fromEntries(fields.map((f) => [f.id, f]));
const ROWS = [
  { id: 'dusk', name: 'Dusk', description: 'Warm‮ and dark', version: '1.2.0', author: 'Ana', authorKey: '0123abcd', state: 'install' },
  { id: 'paper', name: 'Paper', description: '', version: '2.0.0', author: 'Bo', authorKey: 'ffffffff', state: 'update', installedVersion: '1.9.0' },
  { id: 'kept', name: 'Kept', description: '', version: '1.0.0', author: 'Cy', authorKey: '00000000', state: 'installed', installedVersion: '1.0.0' },
  { id: 'mine', name: 'Mine', description: '', version: '3.0.0', author: 'Me', authorKey: '11111111', state: 'yours' },
  { id: 'arcadia', name: 'Fake', version: '1.0.0', author: 'X', authorKey: '22222222', state: 'install' },
  { id: '../x', name: 'Bad', version: '1.0.0', author: 'X', authorKey: '22222222', state: 'install' },
  { id: 'odd', name: 'Odd', version: '1.0.0', author: 'X', authorKey: 'nothex!!', state: 'stolen' },
];
const FEATURES = { importThemes: true, themeStore: { state: 'ready', rows: ROWS }, userThemes: [
  { id: 'mine', name: 'Mine', version: '3.0.0', author: 'Me' },
  { id: 'linked', name: 'Linked', version: '1.0.0', author: 'Me', linked: true },
  { id: 'paper', name: 'Paper', version: '1.9.0', author: 'Bo', store: { version: '1.9.0', sha256: 'a'.repeat(64) } },
] };

test('the store\'s rows: a built-in\'s id, a bad id or a state no store gives left out; the words cleaned', () => {
  const rows = storeRows(FEATURES.themeStore);
  assert.deepEqual(rows.map((r) => r.id), ['dusk', 'paper', 'kept', 'mine']);
  assert.equal(rows[0].description, 'Warm and dark', 'no bidi marks');
});

test('Appearance: Share on the person\'s own (a copy, linked), never on one from the store; a store one says so, and an update in Themes', () => {
  const f = byId(fieldsIn(settingsFields({}, FEATURES), 'appearance'));
  assert.equal(f['themeShare:mine'].label, 'Share “Mine”…');
  assert.equal(f['themeShare:linked'].label, 'Share “Linked”…');
  assert.equal(f['themeShare:paper'], undefined);
  assert.equal(f['userTheme:paper'].label, '“Paper” 1.9.0 · by Bo · from the theme store, 2.0.0 is in Themes');
  assert.equal(byId(settingsFields({}, { ...FEATURES, themeStore: false }))['themeShare:mine'], undefined, 'no store: no Share');
});

test('Report and Share ask first: a report\'s reasons as the store takes them; Share says what goes with it', () => {
  const report = storePrompt('storeReport:dusk', FEATURES)!;
  assert.equal(report.id, 'report-theme:dusk');
  assert.deepEqual(report.actions.map((a) => a.id), ['broken', 'offensive', 'impersonation', 'copied', 'cancel']);
  assert.equal(storePrompt('storeReport:nope', FEATURES), null);
  const share = storePrompt('themeShare:mine', FEATURES)!;
  assert.equal(share.id, 'share-theme:mine');
  assert.match(share.text, /its author, “Me”, from its theme\.json and an anonymous key of this Mac’s\. It’s reviewed before others can find it\./);
  assert.equal(storePrompt('themeShare:paper', FEATURES), null, 'one from the store: not the person\'s to share');
  assert.equal(storePrompt('removeTheme:mine', FEATURES), null);
});

test('what a store request came to, in Margin\'s words', () => {
  assert.deepEqual(storeWords({ key: 'themeShare:mine', ok: true, data: { status: 'review', version: '1.0.0' } }), { text: 'Shared 1.0.0: it’s waiting for review before others can find it.', error: false });
  assert.match(storeWords({ key: 'themeShare:mine', ok: true, data: { status: 'published', version: '1.0.0' } }).text, /others can find it in Themes now/);
  assert.equal(storeWords({ key: 'themeShare:mine', ok: true, data: { status: 'rejected' } }).error, true);
  assert.equal(storeWords({ key: 'themeShare:mine', ok: true, data: { status: 'review', version: '<b>' } }).text, 'Shared: it’s waiting for review before others can find it.', 'a version not of its shape: left out');
  assert.equal(storeWords({ key: 'storeReport:dusk', ok: true, data: { reported: true, again: true } }).text, 'You reported it already.');
  assert.deepEqual(storeWords({ key: 'storeTry:dusk', ok: false, message: 'The theme store doesn’t have that.' }), { text: 'The theme store doesn’t have that.', error: true });
  assert.equal(storeWords({ key: 'storeTry:dusk', ok: false }).text, 'The theme store didn’t answer: try again later.');
  assert.deepEqual(storeWords({ key: 'themeExport:mine', ok: true, data: { saved: true } }), { text: 'Saved. Import Theme… reads that file back.', error: false });
  assert.deepEqual(storeWords({ key: 'themeExport:mine', ok: true, data: { saved: false } }), { text: '', error: false }, 'the save panel closed: nothing to say');
  assert.deepEqual(storeWords({ key: 'themeImport', ok: true }), { text: '', error: false }, 'its picker closed with nothing chosen: “Choose a theme’s folder…” goes');
  assert.deepEqual(storeWords({ key: 'themeExport:mine', ok: false }), { text: 'Margin couldn’t save a copy.', error: true });
  assert.ok(storeKey('storeTry:dusk') && storeKey('themeExport:dusk') && storeKey('themeShare:mine') && storeKey('themeImport') && storeKey('themeLink') && !storeKey('themeImport:x') && !storeKey('storeTry:../x') && !storeKey('theme:dusk'));
});

test('the app host: the store\'s requests carry a theme\'s id only, in Margin\'s own window; its answers kept and passed on', async () => {
  const posts: Record<string, any>[] = [];
  const got: any[] = [];
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', host: 'app-window', platform: MAC, state: null, windows: [], theme: null, themes: [] };
  const host = createAppHost({ hello, post: async (op: string, body: Record<string, any> = {}) => { posts.push({ op, ...body }); return null; }, onMessage: (m) => got.push(m) });
  const told = (): any => host.themeStore;
  assert.deepEqual(told(), {}, 'offered, nothing told yet');
  assert.equal(host.perform('theme.store.open'), true);
  assert.equal(host.perform('theme.store.try', { id: 'dusk', url: 'https://evil.example/x', sha256: 'f'.repeat(64) }), true);
  assert.equal(host.perform('theme.store.try', { id: '../x' }), false);
  assert.equal(host.perform('theme.share', { id: 'mine' }), true);
  assert.equal(host.perform('theme.export', { id: 'mine', path: '/etc/x' }), true);
  assert.equal(host.perform('theme.export', { id: '../x' }), false);
  assert.equal(host.perform('theme.save', { value: { format: 2, id: 'dusk' }, store: true }), true);
  host.perform('prompt', { id: 'report-theme:dusk', action: 'cancel' });
  host.perform('prompt', { id: 'report-theme:dusk', action: 'boring' });
  host.perform('prompt', { id: 'report-theme:dusk', action: 'broken' });
  host.perform('prompt', { id: 'share-theme:mine', action: 'cancel' });
  host.perform('prompt', { id: 'share-theme:mine', action: 'share' });
  await tick();
  assert.deepEqual(posts.filter((p) => p.op === 'perform').map((p) => [p.name, p.arg]), [
    ['theme.store.open', null], ['theme.store.try', { id: 'dusk' }], ['theme.share', { id: 'mine' }], ['theme.export', { id: 'mine' }],
    ['theme.save', { value: { format: 2, id: 'dusk' }, store: true }],
    ['theme.store.report', { id: 'dusk', reason: 'broken' }], ['theme.share', { id: 'mine' }],
  ]);
  assert.deepEqual(got.map((m) => [m.type, m.key]), [['themeStoreBusy', 'storeReport:dusk'], ['themeStoreBusy', 'themeShare:mine']]);
  host.receive({ type: 'themeStore', state: 'ready', rows: ROWS });
  assert.equal(told().state, 'ready');
  assert.equal(told().rows.length, ROWS.length);
  assert.equal(got.at(-1).type, 'themeStore', 'the overlay hears it too');
  host.receive({ type: 'themeStore', state: 'hacked' });
  assert.equal(told().state, 'ready', 'a state no app sends: ignored');
  host.destroy();
  // Over a browser (a copy's overlay): no store.
  const over = createAppHost({ hello: { ...hello, host: undefined }, post: async () => null });
  assert.equal(over.themePackage, undefined);
  assert.equal(over.themeStore, false);
  assert.equal(over.perform('theme.store.open'), false);
  over.destroy();
});

test('a kept theme\'s package, for the store to draw: asked for by its id, never by a path; nothing kept: nothing', async () => {
  const asked: any[] = [];
  const kept: Record<string, string> = { mine: '{"id":"mine"}', gone: '' };
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', host: 'app-window', platform: MAC, state: null, windows: [], theme: null, themes: [] };
  const host = createAppHost({ hello, post: async (op: string, body: Record<string, any> = {}) => { asked.push([op, body.type, body.payload]); return { ok: true, result: kept[body.payload?.id] ?? null }; } });
  assert.equal(await host.themePackage!('mine'), '{"id":"mine"}');
  assert.equal(await host.themePackage!('gone'), undefined);
  asked.length = 0;
  for (const id of ['../x', 'A B', '']) assert.equal(await host.themePackage!(id), undefined);
  assert.deepEqual(asked, []);
  host.destroy();
});
