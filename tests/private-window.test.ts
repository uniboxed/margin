// Private windows (⇧⌘N; margin-core session/private.rs, whose own tests are the core's): what the add-on does as one is asked of
// it, the row and its menu, its turn among the tabs, the keys, Settings and the cards. **A normal window is never made where a
// private one was asked for**, and nothing of one is in the list of windows, the command bar or a page's menus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPrivateWindow, privateRefusal } from '../extension/background/private.ts';
import { createHostedTabs } from '../extension/background/hosted.ts';
import { tabLine, stopAt, stepLine } from '../extension/shared/view.ts';
import { litRows } from '../app/shared/ui/behaviors/tab-keys.ts';
import { requestFor } from '../app/shared/ui/actions.ts';
import { menuItems, type MenuTarget } from '../app/shared/ui/behaviors/menu-items.ts';
import { pageCard, paneCard, WHY_CODE } from '../app/shared/ui/page-card.ts';
import { browsersOf } from '../app/shared/ui/platform.ts';
import { fieldsIn, runField, saveField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { builtinThemeHtml } from '../scripts/build.ts';
import { buildViewModel, paletteItems } from '../app/shared/ui/view-model.ts';
import { smallState, W } from './ui/fixtures.ts';

const SECRET = 'https://secret.example/?q=surprise';

// ---- the add-on ----

const browserThat = (answer: (props: Record<string, unknown>, n: number) => unknown) => {
  const asked: Record<string, unknown>[] = [];
  return { asked, create: async (props: Record<string, unknown>) => { asked.push(props); return answer(props, asked.length); } };
};
const PLACE = { left: 100, top: 60, width: 900, height: 700 };

test('the add-on: asked once, private, at its place; an empty answer (it isn\'t allowed in private windows) means it was made', async () => {
  for (const answer of [undefined, null, { id: 7, incognito: true }]) {
    const b = browserThat(() => answer);
    assert.deepEqual(await openPrivateWindow({ ...PLACE, url: SECRET }, b.create), { made: true });
    assert.deepEqual(b.asked, [{ incognito: true, type: 'normal', focused: true, url: SECRET, ...PLACE }]);
  }
  const b = browserThat(() => null);
  assert.deepEqual(await openPrivateWindow({}, b.create), { made: true });
  assert.deepEqual(b.asked, [{ incognito: true, type: 'normal', focused: true }], 'no address: the browser\'s own private page');
});

test('the add-on: an error is said by a word of ours, and never followed by a normal window', async () => {
  const normal = browserThat(() => ({ id: 7, incognito: false }));
  assert.deepEqual(await openPrivateWindow(PLACE, normal.create), { why: 'off' });
  assert.equal(normal.asked.length, 1);
  const says: [string, string][] = [
    ['Incognito mode is disabled.', 'off'], ['Incognito mode is forced. Cannot open normal windows.', 'off'],
    [`Cannot open URL "${SECRET}" in an incognito window.`, 'address'], ['Something else', 'failed'],
    // (Firefox, not let into private windows: no window at all, where Chromium makes one and says nothing.)
    ['Extension does not have permission for incognito mode', 'notAllowed'],
  ];
  for (const [error, why] of says) {
    const b = browserThat(() => { throw new Error(error); });
    const answer = await openPrivateWindow({ ...PLACE, url: SECRET }, b.create);
    assert.deepEqual(answer, { why }, error);
    assert.ok(!JSON.stringify(answer).includes('secret'), 'never its address');
    assert.equal(b.asked.length, 1, `${error}: not asked again`);
  }
  // A place the browser refuses: once more without it, private all the same.
  const place = browserThat((_, n) => { if (n === 1) throw new Error('Invalid value for bounds. Bounds must be at least 50% within visible screen space.'); return null; });
  assert.deepEqual(await openPrivateWindow({ ...PLACE }, place.create), { made: true });
  const never = browserThat(() => { throw new Error('Invalid value for bounds.'); });
  assert.deepEqual(await openPrivateWindow({ ...PLACE }, never.create), { why: 'failed' });
  assert.equal(never.asked.length, 2);
  for (const b of [place, never]) assert.ok(b.asked.every((p) => p.incognito === true), 'each one asked for private');
  assert.equal(privateRefusal(null), 'failed');
});

test('the add-on: only a web address is opened, refused before the browser is asked', async () => {
  for (const url of ['chrome://settings', 'file:///etc/hosts', 'javascript:alert(1)', 7, `https://long.example/${'x'.repeat(9000)}`]) {
    const b = browserThat(() => null);
    assert.deepEqual(await openPrivateWindow({ url }, b.create), { why: 'address' }, String(url).slice(0, 40));
    assert.deepEqual(b.asked, []);
  }
  // Its source: `incognito` is never left out, and nothing else in the add-on makes a window for it.
  const src = readFileSync(new URL('../extension/background/private.ts', import.meta.url), 'utf8');
  assert.ok(!/incognito: false/.test(src));
  assert.equal(src.match(/await create\(/g)?.length, 2);
  assert.match(src, /const props = \{ incognito: true, /);
});

test('the windows an add-on lists for Margin.app: where each stands; a private one is never among them, tabs or place', async () => {
  const at = (left: number) => ({ left, top: 20, width: 800, height: 600 });
  const tabs = [
    { id: 1, windowId: 5, url: 'https://a.example/', active: true },
    { id: 2, windowId: 6, url: SECRET, active: true, incognito: true },
  ];
  const windows = [{ id: 5, type: 'normal', ...at(0) }, { id: 6, type: 'normal', incognito: true, ...at(100) }, { id: 9, type: 'devtools', ...at(200) }];
  const h = createHostedTabs(() => ({ query: async () => tabs }) as any);
  const listed = await h.windows({ getAll: async () => windows } as any);
  assert.deepEqual(listed, { windows: [{ windowId: 5, urls: ['https://a.example/'], ...at(0) }], others: [at(200)] });
  assert.ok(!JSON.stringify(listed).includes('secret') && !JSON.stringify(listed).includes('100'));
  // (A browser whose windows can't be read: its tabs' alone.)
  assert.deepEqual(await h.windows({ getAll: async () => { throw new Error('no'); } } as any), { windows: [{ windowId: 5, urls: ['https://a.example/'] }] });
});

// ---- the row ----

const PRIVATES = [
  { id: 'private-1', name: 'Private Window', browser: 'Chrome', app: 'com.google.Chrome', spaceId: 'home', active: true, private: true },
  { id: 'private-2', name: 'Safari Window', browser: 'Safari', app: 'com.apple.Safari', spaceId: 'home', active: false, private: false },
  { id: 'private-3', name: 'Private Window', browser: 'Chrome', app: 'com.google.Chrome', spaceId: 'work', active: false, private: true },
];
const withPrivates = () => {
  const s = smallState() as any;
  for (const t of Object.values(s.tabs) as any[]) t.active = false;
  return { ...s, private: PRIVATES };
};
const build = (state: any, features: Record<string, unknown> = { privateWindows: true }) => buildViewModel({ state, ui: { windowId: W }, platform: { browser: 'safari', os: 'mac', features } as any });

test('its row: the space\'s own only, by its name and browser alone; a window nobody asked for has its browser\'s icon in place of the mark', () => {
  const vm = build(withPrivates());
  assert.equal(vm.space.hasPrivates, true);
  assert.deepEqual(vm.space.privates.map((p) => [p.id, p.title, p.active, p.isPrivate, p.hint, p.close]), [
    ['private-1', 'Private Window', true, true, 'Private Window in Chrome. Margin keeps nothing of it.', 'Close Private Window'],
    ['private-2', 'Safari Window', false, false, 'A window Safari opened. Margin keeps nothing of it.', 'Close Window'],
  ]);
  assert.deepEqual([vm.space.privates[0].url, vm.space.privates[0].host, vm.space.privates[0].icon], ['', '', null], 'no page of its');
  assert.ok(!vm.space.privates.some((p) => /https?:/.test(p.url)), 'nor of the other');
  const ids = JSON.stringify([vm.space.rows, vm.space.today, vm.space.pinned, vm.space.splits, vm.favorites]);
  assert.ok(!ids.includes('private-'), 'no tab, pin, split or favorite');
  assert.equal(vm.space.newTab.active, false);
  assert.deepEqual(build(smallState()).space.privates, []);
  for (const odd of [null, 'x', [null, { id: 7, spaceId: 'home' }]]) assert.deepEqual(build({ ...withPrivates(), private: odd }).space.privates, []);
});

test('its menu: another one, or closing it; nothing to pin, rename, split or copy', () => {
  const state = withPrivates(), features = { privateWindows: true };
  const vm = build(state);
  const menu = (target: MenuTarget, f: Record<string, unknown> = features) => menuItems(target, { state, space: vm.space, favorites: vm.favorites, features: f });
  assert.deepEqual(menu({ kind: 'private', id: 'private-1' }).filter((i) => !i.separator).map((i) => [i.label, i.action, i.arg]), [
    ['New Private Window', 'private.new', undefined], ['Close Private Window', 'private.close', 'private-1'],
  ]);
  assert.deepEqual(menu({ kind: 'private', id: 'private-9' }), [], 'gone: nothing');
  // A page's: opened in one, by its address; not where there are none (another OS, a browser's own overlay), nor for an app.
  const offers = (target: MenuTarget, f = features) => menu(target, f).filter((i) => i.action?.startsWith('private.')).map((i) => [i.label, i.action, i.arg]);
  assert.deepEqual(offers({ kind: 'tab', id: 12 }), [['Open in Private Window', 'private.tab', 12]]);
  assert.deepEqual(offers({ kind: 'pin', id: 'pd' }), [['Open in Private Window', 'private.pin', 'pd']]);
  assert.deepEqual(offers({ kind: 'add' }), [['New Private Window', 'private.new', undefined]]);
  for (const target of [{ kind: 'tab', id: 12 }, { kind: 'pin', id: 'pd' }, { kind: 'add' }] as MenuTarget[]) assert.deepEqual(offers(target, {} as any), [], target.kind);
  const app = { ...state, tabs: { ...state.tabs, 12: { ...state.tabs[12], url: 'app://com.apple.Notes', target: { kind: 'app', bundleId: 'com.apple.Notes' } } } };
  assert.ok(!menuItems({ kind: 'tab', id: 12 }, { state: app, space: build(app).space, features }).some((i) => i.action?.startsWith('private.')), 'an app has no page');
});

test('what each asks of the core: its window, and the address alone', () => {
  const state = withPrivates(), ui = { windowId: W };
  const send = (name: string, arg?: unknown) => requestFor(name, arg, { state, ui }) as any;
  assert.deepEqual(send('private.new'), { kind: 'send', type: 'private.open', payload: { windowId: W } });
  assert.deepEqual(send('private.show', 'private-1'), { kind: 'send', type: 'private.show', payload: { windowId: W, id: 'private-1' } });
  assert.deepEqual(send('private.close', 'private-1'), { kind: 'send', type: 'private.close', payload: { windowId: W, id: 'private-1' } });
  assert.deepEqual(send('private.tab', 12), { kind: 'send', type: 'private.open', payload: { windowId: W, url: 'https://mail.example/' } });
  assert.deepEqual(send('private.pin', 'pd'), { kind: 'send', type: 'private.open', payload: { windowId: W, url: 'https://cal.example/' } });
  assert.deepEqual(send('private.archived', 'ar1'), { kind: 'send', type: 'private.open', payload: { windowId: W, url: 'https://gone.example/' } });
});

test('next and previous tab pass through its row, above the tabs, by the keys that stay Margin\'s', () => {
  const state = withPrivates();
  const line = tabLine(state, W, null);
  const [front] = litRows(build(state), state);
  assert.equal(front.key, 'private:private-1');
  const first = stopAt(line, front.id);
  assert.equal(line[first]?.kind, 'private');
  assert.equal(line[first + 1]?.kind, 'private');
  assert.equal(line[first + 2]?.kind, 'tab');
  assert.equal(stepLine(line, first, 1)?.id, 'private-2');
  assert.equal(stepLine(line, first + 1, -1)?.id, 'private-1');
  assert.deepEqual(line.filter((r) => r.kind === 'private').map((r) => r.id), ['private-1', 'private-2']);
});

test('the command bar: ⇧⌘⏎ opens a row\'s page or search in one; one that\'s open is offered nowhere', () => {
  const state = withPrivates();
  const rows = (query: string) => paletteItems(state, { windowId: W, palette: { open: true, query } } as any, { browser: 'safari', os: 'mac', features: { privateWindows: true } } as any);
  const run = (row: any) => requestFor('palette.run', row?.id, { state, ui: { windowId: W, tabId: null }, row, way: 'private' } as any);
  const open = (page: object) => ({ kind: 'send', type: 'private.open', payload: { windowId: W, ...page } });
  assert.deepEqual(run(rows('example.org').find((i) => i.id === 'go')), open({ url: 'https://example.org' }));
  assert.deepEqual(run(rows('cats and dogs').find((i) => i.id === 'go')), open({ query: 'cats and dogs' }));
  assert.deepEqual(run(rows('mail').find((i) => i.id === 'tab:12')), open({ url: 'https://mail.example/' }));
  const app = { id: 'app:notes', action: { perform: 'app.open', arg: { bundleId: 'com.apple.Notes' } } };
  assert.deepEqual(run(app), { kind: 'none', reason: 'palette.run: nothing for these keys' });
  const command = { id: 'cmd:new-window', action: { run: [{ name: 'window.new' }] } };
  assert.deepEqual(run(command), { kind: 'none', reason: 'palette.run: nothing for these keys' });
  for (const query of ['', 'private', 'safari window']) assert.ok(!rows(query).some((i) => JSON.stringify(i).includes('private-')), `"${query}"`);
});

// ---- Settings and the cards ----

test('Settings › Browsers: which browser they open in, of the ones set up; the same as web pages unless chosen', () => {
  const mac = { browser: 'safari', browserChoice: true, privateWindows: true } as any;
  const ready = { installed: true, running: true, linked: true, extension: 'on', profiles: 1, hostFile: 'ok' };
  const setup = { chosen: 'safari', browsers: [{ id: 'safari', name: 'Safari', short: 'Safari', installed: true }, { id: 'chrome', name: 'Google Chrome', short: 'Chrome', ...ready }, { id: 'edge', name: 'Microsoft Edge', short: 'Edge', installed: false }] };
  const its = (saved: object, features = mac) => fieldsIn(settingsFields({ browserSetup: setup, ...saved }, features), 'browser').find((f) => f.id === 'privateBrowser');
  const f = its({})!;
  assert.deepEqual([f.label, f.help], ['Open private windows in', 'Private windows open inside Margin. Margin keeps nothing of them.']);
  assert.deepEqual(f.options.map((o) => [o.id, o.selected]), [['same', true], ['safari', false], ['chrome', false]], 'one that isn\'t there isn\'t offered');
  assert.deepEqual(saveField(f, 'chrome', {} as any), { type: 'updateSettings', payload: { patch: { privateBrowser: 'chrome' } } });
  assert.equal(saveField(f, 'edge', {} as any), null);
  const chrome = its({ privateBrowser: 'chrome' })!;
  assert.deepEqual(saveField(chrome, 'same', {} as any), { type: 'updateSettings', payload: { patch: { privateBrowser: null } } });
  assert.equal(its({ privateBrowser: 'edge' })!.value, 'edge', 'one chosen and gone since: still said, never another in its place');
  assert.equal(its({}, { ...mac, privateWindows: false }), undefined);
  assert.equal(runField(f, null), null, 'nothing pressed by itself');
});

test('the cards: why none opened, whose button never opens a normal window or another browser', () => {
  const [safari, chrome] = browsersOf([
    { id: 'safari', name: 'Safari', engine: 'webkit', tabbed: true, bundle: 'com.apple.Safari' },
    { id: 'chrome', name: 'Chrome', engine: 'chromium', tabbed: false, bundle: 'com.google.Chrome' },
  ]);
  const card = (why: string, browser = chrome) => { const c = pageCard({ state: 'failed', name: 'Private Window', browser, why }); return [c.label, c.button, c.action, c.other?.label ?? '', c.other?.action ?? '']; };
  assert.deepEqual(card('privateOff'), ['Private windows are turned off in Chrome.', 'OK', 'dismiss', '', '']);
  assert.deepEqual(card('privateLimited', safari), ['Safari doesn’t allow private windows now.', 'Open Screen Time', 'fix', 'OK', 'dismiss']);
  assert.deepEqual(card('privateAddress'), ['This page can’t open in a private window.', 'OK', 'dismiss', '', '']);
  assert.deepEqual(card('privateNone'), ['Chrome didn’t open a private window.', 'Try Again', 'retry', '', '']);
  assert.deepEqual(card('privateSetUp'), ['Chrome needs one step first.', 'Show in Settings', 'setup', '', '']);
  assert.deepEqual(card('privateOutside'), ['Chrome is open outside Margin', 'Open in Chrome', 'outside', 'Quit Chrome and Try Again', 'quit']);
  assert.ok(paneCard('Private Window', chrome, 'privateNone').label);
});

// ---- the themes ----

test('every theme draws the rows above the space\'s tabs, with a mark of its own and a close button', () => {
  const marks = new Map<string, string>();
  for (const id of PACKAGE_THEMES) {
    const html = builtinThemeHtml(id);
    const at = html.indexOf('each="space.privates"');
    assert.ok(at > 0, id);
    const row = html.slice(at, html.indexOf('</a>', at));
    assert.match(row, /m-action="private\.show" m-arg="{{w\.id}}"/, id);
    assert.match(row, /m-action="private\.close" m-arg="{{w\.id}}"/, id);
    assert.match(row, /data-help="{{w\.hint}}"/, id);
    const mark = /private-mark[^>]*>(?:<!--.*?-->)?\s*(<svg[\s\S]*?<\/svg>)/.exec(row)?.[1];
    assert.ok(mark, `${id}: its mark`);
    marks.set(id, mark);
    const tabs = html.indexOf('each="space.rows"', at) >= 0 ? html.indexOf('each="space.rows"', at) : html.indexOf('each="space.today"', at);
    assert.ok(tabs > at, `${id}: above the tabs`);
  }
  assert.ok(new Set(marks.values()).size >= 10, `drawn for each look, not one mark in all: ${new Set(marks.values()).size}`);
});

test('every reason a private window has none reaches its card', () => {
  const codes = [...readFileSync(new URL('../app/shared/core/src/session/private.rs', import.meta.url), 'utf8').matchAll(/pub const [A-Z_]+: &str = "(private[A-Z][A-Za-z]*)"/g)].map((m) => m[1]!);
  assert.ok(codes.length >= 6);
  for (const code of codes) assert.match(code, WHY_CODE);
});
