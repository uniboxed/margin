// Installed apps in the palette (Margin.app's: docs/MARGIN-APP.md, phase 4): what the app
// sends checked (shared/apps.ts), their rows ranked among Margin's own (shared/search.ts), drawn (ui/view-model.ts),
// what picking one asks for (ui/actions.ts: `app.open`, the app's), and the app host taking the list and passing
// the ask on. The app's catalog is tested in Swift against fake bundles (app/platforms/macos/shell/tests/apps-tests.swift).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appAddress, appsOf, MAX_APPS, type InstalledApp } from '../extension/shared/apps.ts';
import { rankPalette, resolveInput } from '../extension/shared/search.ts';
import { buildViewModel, type UiState } from '../app/shared/ui/view-model.ts';
import { checkAction, contextFromState, requestFor } from '../app/shared/ui/actions.ts';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { smallState, W } from './ui/fixtures.ts';
import type { State } from '../types/margin.d.ts';
import { MAC } from './support/app-platform.ts';

const ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
const APPS: InstalledApp[] = [
  { bundleId: 'com.apple.mail', name: 'Mail', icon: ICON },
  { bundleId: 'com.apple.Maps', name: 'Maps', icon: ICON },
  { bundleId: 'com.microsoft.VSCode', name: 'Visual Studio Code', icon: ICON },
  { bundleId: 'com.apple.dt.Xcode', name: 'Xcode', icon: ICON },
  { bundleId: 'com.apple.Notes', name: 'Notes', icon: null },
  { bundleId: 'com.apple.TextEdit', name: 'TextEdit', icon: ICON },
];
const ctx = { windowId: W, tabId: 13, inNewTab: false, canToggleSidebar: true, canFullscreen: false };
const withApps = (apps: InstalledApp[] | null = APPS) => ({ ...smallState(), apps }) as unknown as State;
const kinds = (rows: { kind: string }[]) => rows.map((r) => r.kind);

test('local addresses round trip through the installed catalogue, including Unicode and bundle ids', () => {
  const apps = [...APPS, { bundleId: 'com.example.music', name: 'Mu\u0301sica & 音楽', icon: null },
    { bundleId: 'com.example.symbol', name: '📐', icon: null }];
  const state = withApps(apps);
  assert.equal(appAddress(apps, 'COM.APPLE.NOTES'), 'app://notes');
  assert.equal(appAddress(apps, 'com.microsoft.VSCode'), 'app://visual-studio-code');
  assert.equal(appAddress(apps, 'com.example.music'), 'app://música-音楽');
  for (const app of apps) {
    const url = appAddress(apps, app.bundleId);
    for (const input of [url, url.toUpperCase() + '/', 'app://' + app.bundleId]) {
      const rows = rankPalette(state, input, ctx);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].detail, url);
      assert.deepEqual(rows[0].action, { perform: 'app.open', arg: { bundleId: app.bundleId, name: app.name } });
    }
  }
});

test("the page toolbar's address while something opens: a page's own, never the browser it opens in; an app's at once", () => {
  const state = withApps([...APPS, { bundleId: 'com.google.Chrome', name: 'Google Chrome', icon: null }]);
  const opening = (name: string, bundleId: string | null) => buildViewModel({
    state, ui: { windowId: W, appWindow: true, pageOpening: { name, bundleId } }, platform: { browser: 'safari', os: 'mac' },
  });
  const page = opening('GitHub', 'com.google.Chrome');
  assert.match(page.tab?.url ?? '', /^https:/, 'a page in front');
  assert.equal(page.localAddress, '', "a page: the web address its toolbar shows, not the browser's");
  assert.ok(page.pageLoader, 'its loader as it was');
  const app = Object.values(state.tabs).find((t) => t.windowId === W && t.active)!;
  Object.assign(app, { url: 'app://com.apple.Notes', title: 'Notes', target: { kind: 'app', bundleId: 'com.apple.Notes', name: 'Notes' } });
  assert.equal(opening('Notes', 'com.apple.Notes').localAddress, 'app://notes', 'an app');
  assert.equal(opening('Code', 'com.microsoft.VSCode').localAddress, 'app://visual-studio-code', 'an app opened from another');
});

test('duplicate app names require a choice, and their full addresses survive reordering and removal', () => {
  const other = { bundleId: 'org.test.Notes', name: 'Notes!', icon: null };
  const apps = [...APPS, other];
  const state = withApps(apps);
  const palette = buildViewModel({ state, ui: { windowId: W, palette: { open: true, query: 'app://notes' } } }, null).palette;
  assert.equal(palette.selected, null);
  assert.deepEqual(palette.rows.map(r => r.subtitle), ['app://notes/com.apple.notes', 'app://notes/org.test.notes']);
  assert.deepEqual(rankPalette(state, 'notes', ctx).filter(r => r.kind === 'app').map(r => r.detail).sort(),
    ['app://notes/com.apple.notes', 'app://notes/org.test.notes']);
  for (const app of [other, APPS[4]]) {
    const url = appAddress(apps, app.bundleId);
    for (const list of [[app], [...apps].reverse()]) {
      const [row] = rankPalette(withApps(list), url, ctx);
      assert.equal(row.action.arg.bundleId, app.bundleId);
    }
    assert.deepEqual(rankPalette(withApps(apps.filter(a => a !== app)), url, ctx), []);
  }
});

test('local routes never become browser navigations or searches', () => {
  for (const input of ['app://not-installed', 'app://notes/com.apple.mail', 'app://notes?open=file', 'app://notes/../mail',
    'app://user@notes', 'app://notes#fragment', 'margin://unknown', 'margin://settings?query=bad']) {
    assert.equal(resolveInput(input), null);
    assert.deepEqual(rankPalette(withApps(), input, ctx), []);
  }
  assert.deepEqual(rankPalette(withApps(null), 'app://notes', ctx), []);
  const other = withApps([{ bundleId: 'org.notespro', name: 'Notes Pro', icon: null }]);
  assert.equal(rankPalette(other, 'app://notes', ctx)[0].requiresChoice, true);
  assert.deepEqual(rankPalette(withApps(), 'margin://newtab', ctx)[0].action, { type: 'openLauncher', windowId: W });
  assert.equal(rankPalette(withApps(), 'margin://newspace', ctx)[0].action.run[0].name, 'newSpace.open');
});

test('appsOf: the app\'s list checked: bad bundle ids, empty names and odd icons left out, one per bundle id, capped', () => {
  assert.equal(appsOf(null), null);
  assert.equal(appsOf({ apps: [] }), null, 'not a list: nothing');
  const got = appsOf([
    { bundleId: 'com.apple.mail', name: ' Mail\u0007 ', icon: ICON },
    { bundleId: 'COM.APPLE.MAIL', name: 'Mail again', icon: ICON },
    { bundleId: '../evil', name: 'Evil' },
    { bundleId: 'com.example.noname', name: '  ' },
    { bundleId: 'com.example.svg', name: 'Svg', icon: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { bundleId: 'com.example.js', name: 'Js', icon: 'javascript:alert(1)' },
    { bundleId: 'com.example.big', name: 'Big', icon: `data:image/png;base64,${'A'.repeat(70_000)}` },
    { bundleId: 'org.old_style.App', name: 'Old' },
    null, 'x',
  ])!;
  assert.deepEqual(got.map((a) => [a.bundleId, a.name, !!a.icon]), [
    ['com.apple.mail', 'Mail', true], ['com.example.svg', 'Svg', false], ['com.example.js', 'Js', false], ['com.example.big', 'Big', false], ['org.old_style.App', 'Old', false],
  ]);
  const many = Array.from({ length: MAX_APPS + 3 }, (_, i) => ({ bundleId: `com.example.a${i}`, name: `A ${i}` }));
  assert.equal(appsOf(many)!.length, MAX_APPS);
});

test('the palette: no apps before typing, for one letter, or with hosting off', () => {
  assert.equal(kinds(rankPalette(withApps(), '', ctx)).includes('app'), false);
  assert.equal(kinds(rankPalette(withApps(), 'm', ctx)).includes('app'), false);
  assert.equal(kinds(rankPalette(withApps(null), 'mail', ctx)).includes('app'), false, 'no list (hosting off): none');
  assert.equal(kinds(rankPalette(smallState() as unknown as State, 'mail', ctx)).includes('app'), false);
});

test('the palette: an app named in full ranks first, above a tab of the same name; its row', () => {
  const rows = rankPalette(withApps(), 'mail', ctx);
  assert.equal(rows[0].id, 'app:com:apple:mail');
  assert.ok(rows.some((r) => r.kind === 'tab' && r.title === 'Mail'), 'the tab is still offered');
  assert.equal(rows[1].kind, 'go', 'the search right after the top hit');
  const { boost: _boost, ...row } = rows[0];
  assert.deepEqual(row, {
    id: 'app:com:apple:mail', kind: 'app', title: 'Mail', subtitle: '', favIconUrl: ICON, badge: 'App', key: 'app:com:apple:mail',
    action: { perform: 'app.open', arg: { bundleId: 'com.apple.mail', name: 'Mail' } }, detail: '', completion: 'Mail',
  });
  // Case and spaces as typed don't matter.
  assert.equal(rankPalette(withApps(), '  VISUAL   studio code ', ctx)[0].id, 'app:com:microsoft:VSCode');
});

test('the palette: typed from a name\'s start, an app comes after a matching tab of this space but before other rows', () => {
  const rows = rankPalette(withApps(), 'ma', ctx);
  const at = (id: string) => rows.findIndex((r) => r.id === id);
  assert.ok(at('tab:12') >= 0 && at('app:com:apple:mail') > at('tab:12'), `the tab "Mail" first: ${rows.map((r) => r.id).join(', ')}`);
  assert.ok(at('app:com:apple:Maps') > 0);
});

test('the palette: only words of a name\'s start match, so ordinary queries aren\'t swamped; several words each one', () => {
  const ids = (q: string) => rankPalette(withApps(), q, ctx).filter((r) => r.kind === 'app').map((r) => r.id);
  assert.deepEqual(ids('code'), ['app:com:microsoft:VSCode'], 'Visual Studio Code by its word, not Xcode by its middle');
  assert.deepEqual(ids('xcode'), ['app:com:apple:dt:Xcode']);
  assert.deepEqual(ids('vis code'), ['app:com:microsoft:VSCode']);
  assert.deepEqual(ids('vis notes'), [], 'every word must match');
  assert.deepEqual(ids('ext'), [], 'not inside a word (TextEdit)');
  assert.deepEqual(ids('docs'), [], 'a tab\'s word: no app');
  assert.deepEqual(ids('nts'), [], 'no scattered letters');
  // At most five, the best first.
  const many = Array.from({ length: 12 }, (_, i) => ({ bundleId: `com.example.s${i}`, name: `Studio ${String.fromCharCode(65 + i)}`, icon: null }));
  const found = rankPalette(withApps(many), 'studio', ctx).filter((r) => r.kind === 'app');
  assert.equal(found.length, 5);
  // An address typed: "Open …" stays first.
  assert.equal(rankPalette(withApps([{ bundleId: 'com.example.ex', name: 'Example', icon: null }]), 'example.com', ctx)[0].kind, 'go');
});

test('the view model: an app\'s row has its icon, isApp and the go arrow; a row with no icon its letter', () => {
  const vm = buildViewModel({ state: withApps(), now: 0, ui: { windowId: W, mode: 'fullscreen', palette: { open: true, query: 'notes', selected: 0 } } as UiState, platform: { browser: 'safari', os: 'mac' } }, null);
  const notes = vm.palette.rows.find((r) => r.id === 'app:com:apple:Notes')!;
  assert.deepEqual([notes.isApp, notes.goes, notes.icon, notes.letter, notes.badge], [true, true, null, 'N', 'App']);
  const mail = buildViewModel({ state: withApps(), now: 0, ui: { windowId: W, mode: 'fullscreen', palette: { open: true, query: 'mail', selected: 0 } } as UiState, platform: { browser: 'safari', os: 'mac' } }, null).palette.rows[0];
  assert.equal(mail.icon, ICON);
  assert.equal(mail.isApp, true);
  assert.ok(vm.palette.rows.filter((r) => r.kind !== 'app').every((r) => r.isApp === false));
});

test('picking an app\'s row asks the app (app.open), checked like any row', () => {
  const state = withApps();
  const row = rankPalette(state, 'xcode', ctx).find((r) => r.kind === 'app')!;
  assert.equal(checkAction('palette.run', row.id, contextFromState(state, [row.id])).ok, true);
  assert.equal(row.id, 'app:com:apple:dt:Xcode', 'an id an action can take (no dots)');
  const long = `com.example.${'x'.repeat(80)}`;
  const longRow = rankPalette(withApps([{ bundleId: long, name: 'Long One', icon: null }]), 'long', ctx).find((r) => r.kind === 'app')!;
  assert.equal(checkAction('palette.run', longRow.id, contextFromState(state, [longRow.id])).ok, true, 'a bundle id too long for an id: hashed');
  assert.equal(longRow.action.arg.bundleId, long);
  assert.deepEqual(requestFor('palette.run', row.id, { state, ui: { windowId: W }, row }), { kind: 'host', name: 'app.open', arg: { bundleId: 'com.apple.dt.Xcode', name: 'Xcode' } });
});

test('the app host: the apps from the hello and as they change, the state\'s apps; app.open goes to the app with the bundle id only', () => {
  const posts: Record<string, any>[] = [];
  const post = async (op: string, body: Record<string, any> = {}) => { posts.push({ op, ...body }); return null; };
  const stored = toStorage(smallState(), ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'safari-web-extension://margin', since: 1, synced: true });
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: MAC, state: stored, windows: [], theme: null };
  assert.equal(createAppHost({ hello, post }).getState()!.apps, undefined, 'none sent (hosting off): none');
  assert.equal(createAppHost({ hello: { ...hello, apps: null }, post }).getState()!.apps, undefined);
  const host = createAppHost({ hello: { ...hello, apps: APPS }, post });
  assert.deepEqual(host.getState()!.apps.map((a: InstalledApp) => a.name), APPS.map((a) => a.name));
  const drawn: { apps?: InstalledApp[] }[] = [];
  host.onState((s) => drawn.push(s));
  host.receive({ type: 'apps', apps: [APPS[0]] });
  assert.equal(drawn.length, 1);
  assert.deepEqual(drawn[0].apps!.map((a) => a.bundleId), ['com.apple.mail']);
  host.receive({ type: 'apps', apps: null });
  assert.equal(host.getState()!.apps, undefined, 'hosting turned off: gone');
  assert.equal(host.perform('app.open', { bundleId: 'com.apple.mail', name: 'Mail' }), true);
  assert.equal(host.perform('app.open', { bundleId: '../x' }), false);
  assert.equal(host.perform('app.open', null), false);
  assert.deepEqual(posts.filter((p) => p.op === 'perform'), [{ op: 'perform', name: 'app.open', arg: { bundleId: 'com.apple.mail' } }]);
});
