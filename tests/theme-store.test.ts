// The theme store's list (docs/THEME-STORE.md; ui/theme-store/entries.ts, ui/space-theme.ts): every theme there is with
// only what's known of it, which spaces use each, search, groups and order; the theme new spaces are made with. The page
// itself, drawn: tests/theme/theme-store.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsOf, FROM_WORDS, peopleWords, shownThemes, sidesWords, spacesByTheme, STORE_GROUPS, STORE_SORTS, storeThemes } from '../app/shared/ui/theme-store/entries.ts';
import { ownLicence, sizeWords, themeFacts } from '../app/shared/ui/theme-store/facts.ts';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../app/shared/ui/themes/packages.ts';
import { newSpaceTheme } from '../app/shared/ui/space-theme.ts';
import { themeActs } from '../app/shared/ui/theme-store/acts.ts';
import { smallState } from './ui/fixtures.ts';

const ROWS = [
  { id: 'dusk', name: 'Dusk', description: 'Warm and dark', version: '1.2.0', author: 'Ana', authorKey: '0123abcd', state: 'install' },
  { id: 'paper', name: 'Paper', description: 'Cream and ink', version: '2.0.0', author: 'Bo', authorKey: 'ffffffff', state: 'update', installedVersion: '1.9.0' },
];
const FEATURES = { spaceThemes: true, importThemes: true, themeStore: { state: 'ready', rows: ROWS }, userThemes: [
  { id: 'mine', name: 'Mine', version: '3.0.0', author: 'Me' },
  { id: 'linked', name: '', version: '1.0.0', author: '', linked: true },
  { id: 'paper', name: 'Paper', version: '1.9.0', author: 'Bo', store: { version: '1.9.0', sha256: 'a'.repeat(64) } },
] };
const none = new Map<string, unknown[]>();

test('every theme once: Margin\'s own with all their facts and pictures, then the ones added, then the store\'s not here yet', () => {
  const list = storeThemes(FEATURES);
  assert.deepEqual(list.map((t) => t.id), [...PACKAGE_THEMES, 'mine', 'linked', 'paper', 'dusk']);
  for (const t of list.slice(0, PACKAGE_THEMES.length)) {
    // (The one place a built-in's name is kept: themes/packages.ts.)
    assert.equal(t.name, (PACKAGE_THEME_NAMES as Record<string, string>)[t.id]);
    assert.ok(t.tagline && t.description && t.author && t.version && t.facts && t.pictures && t.here && t.from === 'margin', t.id);
    assert.ok(STORE_GROUPS.some((g) => g.id === t.group), `${t.id}: in a group the store has`);
  }
  const by = Object.fromEntries(list.map((t) => [t.id, t]));
  assert.deepEqual([by.mine.from, by.linked.from, by.paper.from, by.dusk.from], ['copy', 'folder', 'store', 'store']);
  assert.deepEqual([by.linked.name, by.linked.author], ['linked', ''], 'nothing made up for one that doesn\'t say');
  assert.deepEqual([by.paper.version, by.paper.row?.version, by.paper.here, by.paper.description], ['1.9.0', '2.0.0', true, 'Cream and ink'], 'the one here, and the newer one there is');
  assert.deepEqual([by.dusk.here, by.dusk.pictures, by.dusk.facts], [false, null, null], 'no picture is claimed for one Margin didn\'t draw');
  // Where there's no store and nothing's added: Margin's own.
  assert.equal(storeThemes({}).length, PACKAGE_THEMES.length);
  assert.equal(storeThemes(null).length, PACKAGE_THEMES.length);
  // A copy of a theme with a store theme's id is the person's own: never the store's row.
  assert.equal(storeThemes({ userThemes: [{ id: 'dusk', name: 'My Dusk', version: '1.0.0' }], themeStore: FEATURES.themeStore }).find((t) => t.id === 'dusk')!.row, null);
});

test('which spaces use each theme: its own, else the profile\'s', () => {
  const state = smallState();
  const [first, ...others] = state.spaces;
  const spaces = [{ ...first, theme: 'pixel' }, ...others.map((s: any) => ({ ...s, theme: undefined }))];
  const used = spacesByTheme({ ...state, spaces, settings: { theme: 'material' } }, FEATURES);
  assert.deepEqual([...used].map(([id, list]) => [id, list.map((s) => s.id)]), [['pixel', [first.id]], ['material', others.map((s) => s.id)]]);
  assert.equal(spacesByTheme(null, FEATURES).size, 0);
});

test('search finds a theme by its name, words, author, group or icons, accents or not; the name first', () => {
  const list = storeThemes(FEATURES);
  const ids = (find: string, more = {}) => shownThemes(list, { find, used: none, ...more }).map((t) => t.id);
  assert.equal(ids('8-b')[0], 'pixel');
  assert.equal(ids('windows xp')[0], 'luna');
  assert.equal(ids('xp')[0], 'luna', 'a word of its name, not its first');
  assert.equal(ids('pix')[0], 'pixel', 'by its id, the name it had');
  assert.equal(ids('  ARCADIA ')[0], 'arcadia');
  assert.deepEqual(ids('bo'), ids('bó'));
  assert.ok(ids('ana').includes('dusk') && ids('cream').includes('paper'));
  assert.ok(ids('linux').length >= 3, 'a group\'s name');
  assert.deepEqual(ids('dusk warm'), ['dusk'], 'every word');
  assert.deepEqual(ids('zzzz'), []);
  assert.equal(ids('').length, list.length);
});

test('groups and orders', () => {
  const list = storeThemes(FEATURES);
  const used = new Map([['pixel', [1]], ['mine', [1]]]);
  const ids = (more: object) => shownThemes(list, { used, ...more }).map((t) => t.id);
  assert.deepEqual(ids({ group: 'used' }), ['pixel', 'mine']);
  assert.deepEqual(ids({ group: 'people' }), ['mine', 'linked', 'paper', 'dusk']);
  assert.deepEqual(ids({ sort: 'used' }).slice(0, 2), ['pixel', 'mine']);
  assert.deepEqual(ids({ sort: 'used' }).slice(2), list.map((t) => t.id).filter((id) => !used.has(id)), 'the rest as they were');
  const named = shownThemes(list, { sort: 'name', used }).map((t) => t.name);
  assert.deepEqual(named, [...named].sort((a, b) => a.localeCompare(b, 'en')));
  // Every built-in is in one group besides All, and none of the groups is empty.
  const own = STORE_GROUPS.filter((g) => !['all', 'used', 'people'].includes(g.id));
  assert.equal(own.flatMap((g) => ids({ group: g.id })).length, PACKAGE_THEMES.length);
  for (const g of own) assert.ok(ids({ group: g.id }).length, g.name);
  assert.deepEqual(STORE_SORTS.map((s) => s.id), ['margin', 'name', 'used']);
});

test('what it says: where one comes from, its sides, and the community part while empty, loading, closed or out of reach', () => {
  const list = storeThemes(FEATURES);
  assert.ok(list.every((t) => FROM_WORDS[t.from]));
  for (const t of list) if (t.facts) assert.ok(['Left or right', 'Left only', 'Right only'].includes(sidesWords(t.facts)), t.id);
  assert.equal(peopleWords(FEATURES), '', 'there are some: nothing to say');
  assert.match(peopleWords({}), /aren’t offered here yet/);
  assert.match(peopleWords({ themeStore: {} }), /^Loading/);
  assert.match(peopleWords({ themeStore: { state: 'ready', rows: [] } }), /^Nobody has shared/);
  assert.match(peopleWords({ themeStore: { state: 'closed' } }), /isn’t open yet/);
  assert.match(peopleWords({ themeStore: { state: 'error', message: '<b>x</b>' } }), /couldn’t reach.*without a connection/);
});

test('the facts on a theme\'s page: all of Margin\'s own; of somebody else\'s what its theme.json and the store say, nothing guessed', () => {
  const facts = (id: string, features: any = FEATURES, used: string[] = []) => Object.fromEntries(themeFacts(storeThemes(features).find((t) => t.id === id)!, used, features));
  for (const id of PACKAGE_THEMES) {
    const f = facts(id);
    assert.deepEqual(Object.keys(f), ['Made by', 'Version', 'Comes from', 'Options', 'Works in', 'Sidebar', 'Icons', 'Letters', 'License', 'Used now in'], id);
    assert.match(f.License, /^GPL 3\.0 or later, as Margin(\. |$)/);
    assert.ok(!/\.txt|see /.test(f.License) && !Object.values(f).includes('Not said'), `${id}: ${f.License}`);
  }
  assert.equal(ownLicence('Fonts: OFL, see fonts/OFL-Doto.txt and fonts/OFL-Geist.txt. Icons: MIT, see icons/LICENSE-X.txt'), 'GPL 3.0 or later, as Margin. Fonts: OFL. Icons: MIT');
  // One stored with what it says of itself, and one Margin has no more than a name of.
  const at = Date.UTC(2026, 11, 27, 12);
  const said = { ...FEATURES, userThemes: [{ id: 'mine', name: 'Mine', version: '3.0.0', author: 'Me', tagline: 'Short', description: 'Long‮er', licence: '', sides: ['right', 'up'], bytes: 541_199, savedAt: at }, ...FEATURES.userThemes.slice(1)] };
  const mine = storeThemes(said).find((t) => t.id === 'mine')!;
  assert.deepEqual([mine.tagline, mine.description, mine.sides], ['Short', 'Longer', ['right']]);
  const f = facts('mine', said, ['Home', 'Work']);
  assert.deepEqual(f, { 'Made by': 'Me', Version: '3.0.0', 'Comes from': 'A file you imported', Added: 'Dec 27, 2026', Size: '541 KB', Options: f.Options, Sidebar: 'Right only', License: 'Not said', 'Used now in': 'Home, Work' });
  assert.deepEqual(Object.keys(facts('linked')), ['Made by', 'Version', 'Comes from', 'Options', 'Used now in'], 'not known: not there');
  // The store's: its key and dates; one not here yet, what it takes to download.
  const listed = { ...FEATURES, themeStore: { state: 'ready', rows: ROWS.map((r) => ({ ...r, size: 1_250_000, updated: at })) } };
  assert.deepEqual(facts('dusk', listed), { 'Made by': 'Ana', Version: '1.2.0', 'Comes from': 'The theme store', 'Author’s key': '0123abcd', 'Updated in the store': 'Dec 27, 2026', Size: '1.3 MB to download', 'Used now in': 'No space' });
  assert.deepEqual([sizeWords(12), sizeWords(999_400), sizeWords(1_000_000)], ['1 KB', '999 KB', '1.0 MB']);
});

test('the theme new spaces are made with: a theme that\'s there, in a window where each space has its own', () => {
  assert.equal(newSpaceTheme({ newSpaceTheme: 'pixel' }, FEATURES), 'pixel');
  assert.equal(newSpaceTheme({ newSpaceTheme: 'mine' }, FEATURES), 'mine');
  assert.equal(newSpaceTheme({ newSpaceTheme: 'gone' }, FEATURES), null, 'removed since: as before');
  assert.equal(newSpaceTheme({ newSpaceTheme: '' }, FEATURES), null);
  assert.equal(newSpaceTheme({ newSpaceTheme: 'pixel' }, {}), null);
  assert.equal(newSpaceTheme(undefined, FEATURES), null);
});

test('a theme\'s actions: each asks the app for one thing with the theme\'s id, says so on its own line, and asks first where it can\'t be undone', () => {
  const asked: [string, unknown][] = [];
  const ui: any = {};
  const rt = {
    ui, vm: { space: { id: 'home' } }, view: { rootElement: () => null },
    setUi: (patch: object) => { Object.assign(ui, patch); },
    host: { userThemes: FEATURES.userThemes, themeStore: FEATURES.themeStore, perform: (name: string, arg?: unknown) => { asked.push([name, arg]); return true; } },
  };
  const acts = themeActs(rt as any);
  const run = (key: string, there = true) => acts.run(key, () => there);
  for (const key of ['themeImport', 'themeLink', 'storeRefresh', 'storeTry:dusk', 'unlinkTheme:linked', 'themeExport:paper']) assert.equal(run(key), true, key);
  assert.deepEqual(asked, [['theme.import', undefined], ['theme.link', undefined], ['theme.store.open', undefined], ['theme.store.try', { id: 'dusk' }], ['theme.unlink', { id: 'linked' }], ['theme.export', { id: 'paper' }]]);
  assert.match(ui.settingsStatus['storeTry:dusk'].text, /Downloading/);
  assert.match(ui.settingsStatus.themeLink.text, /^Unlinked/);
  assert.equal(ui.prompt, undefined);
  for (const [key, id] of [['removeTheme:mine', 'remove-theme:mine'], ['storeReport:dusk', 'report-theme:dusk'], ['themeShare:mine', 'share-theme:mine']]) {
    assert.equal(run(key), true);
    assert.equal(ui.prompt.id, id, 'asked first');
  }
  // Remove, where each space has a theme: the ones drawn in it (the profile's for one with none), and what they'd have.
  Object.assign(rt, { state: { settings: { theme: 'mine' }, spaces: [{ id: 'a', name: 'Home' }, { id: 'b', name: 'Work', theme: 'pixel' }, { id: 'c', name: 'Studio', theme: 'mine' }] } });
  Object.assign(rt.host, { platform: { features: { ...FEATURES, spaceThemes: true } } });
  run('removeTheme:mine');
  assert.match(ui.prompt.text, /Home and Studio use it and will change to Arcadia\./, 'the profile\'s goes with it');
  Object.assign((rt as any).state.settings, { theme: 'metro' });
  run('removeTheme:mine');
  assert.ok(ui.prompt.text.includes(`Studio uses it and will change to ${PACKAGE_THEME_NAMES.metro}.`), ui.prompt.text);
  const before = asked.length;
  assert.equal(run('storeTry:dusk', false), null, 'no longer there to be asked about');
  for (const key of ['removeTheme:pixel', 'removeTheme:gone', 'themeShare:paper', 'nothing']) assert.equal(run(key), null, key);
  assert.equal(asked.length, before);
});

test('themes made here: first in the list, the last one made before the others, with what was asked for; a group of their own once there is one', () => {
  const made = [
    { id: 'made-1a2b3c4d', name: 'Sunday Kitchen', base: 'blank', at: 100, wish: 'a sunny kitchen' }, { id: 'made-green', name: 'Green Hills', base: 'luna', at: 200 },
    { id: 'made-odd', name: '', base: 'blank' }, { id: 'made-lost', name: 'Lost', base: 'gone' }, { id: 'mine', name: 'Mine', base: 'blank' }, null,
  ];
  const list = storeThemes({ madeThemes: made });
  assert.deepEqual(list.slice(0, 3).map((t) => [t.id, t.name, t.from, t.base]), [['made-green', 'Green Hills', 'made', 'luna'], ['made-1a2b3c4d', 'Sunday Kitchen', 'made', 'blank'], ['arcadia', 'Arcadia', 'margin', undefined]]);
  assert.equal(list[1].tagline, 'a sunny kitchen');
  assert.equal(storeThemes(null).some((t) => t.from === 'made' || t.id === 'blank'), false);
  assert.deepEqual([groupsOf(list), groupsOf(storeThemes(null))].map((g) => g.some((x) => x.name === 'Yours')), [true, false]);
  assert.deepEqual(shownThemes(list, { group: 'yours', used: new Map() }).map((t) => t.id), ['made-green', 'made-1a2b3c4d']);
  assert.deepEqual(themeFacts(list[1], [], null).map(([k]) => k), ['Made by', 'Made', 'Sidebar', 'Used now in']);
});
