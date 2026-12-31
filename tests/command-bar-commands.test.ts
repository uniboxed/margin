// The command bar's commands (docs/ARC-COMMAND-BAR.md step 5): the core says which there are, their words, whether
// they can run and what they run (margin-core library/commands.rs; tests/fixtures/commands.json is its own text, its
// Rust test checks it); the page draws them as Arc's rows (an icon in a box, a title of words and capsules, the key
// caps, greyed when they can't run) and ranks them among its rows (basic: exact alias first, below a clear match of a
// tab or pin, from two characters typed), and the Actions scope lists them alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PERSONAL, plainState } from './ui/plain-state.ts';
import { ACTIONS_SCOPE, commandMatch, commandsOf, rankPalette } from '../extension/shared/search.ts';
import { buildViewModel, paletteItems, type UiState } from '../app/shared/ui/view-model.ts';
import { COMMAND_ICONS, commandIcon, commandKeys } from '../app/shared/ui/command-view.ts';
import { commandGlyphs, menuGlyphs } from '../app/shared/ui/compact-glyphs.ts';
import { checkIconUrl } from '../app/shared/ui/sanitize.ts';
import type { State } from '../types/margin.d.ts';

const COMMANDS = JSON.parse(readFileSync(new URL('./fixtures/commands.json', import.meta.url), 'utf8'));
const MAC_KEYS = JSON.parse(readFileSync(new URL('./fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).mac;

function state(extra: Record<string, unknown> = {}) {
  const s = plainState({
    spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '💼', color: '#00b894' }],
    tabs: [
      { id: 7, index: 0, url: 'https://a.example/', title: 'Settled article', active: true, lastActive: 7 },
      { id: 8, index: 1, url: 'https://pinterest.example/', title: 'Pinterest board', lastActive: 8 },
    ],
  });
  return { ...s, commands: COMMANDS, ...extra } as unknown as State;
}
const ctx = { windowId: 1, tabId: null, inNewTab: false };
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const platform = { browser: 'safari', os: 'mac', app: true, features: { shortcuts: MAC_KEYS, themeStore: true } };
const vm = (s: State, palette: UiState['palette'], ui: Partial<UiState> = {}) =>
  buildViewModel({ state: s, now: 0, ui: { windowId: 1, mode: 'fullscreen', palette: { open: true, selected: 0, ...palette }, ...ui } as UiState, platform }, null);

test('the core\'s word read as it is: its list, each one\'s shape checked; nothing said, none', () => {
  const said = commandsOf({ commands: COMMANDS })!;
  assert.equal(said.item, 't-a');
  assert.equal(said.row, 7);
  assert.ok(said.list.length > 30);
  assert.equal(commandsOf({}), null);
  assert.equal(commandsOf({ commands: { list: 'x' } }), null);
  const odd = commandsOf({ commands: { item: 1, row: 'x', list: [{ id: 'bad id!', title: [], words: [], run: [], on: true }, null, { id: 'ok', title: [], words: [], run: [], on: true }] } })!;
  assert.deepEqual([odd.item, odd.row, ids(odd.list)], [null, null, ['ok']], 'an id an action can\'t name, or no shape: left out');
});

test('matching: each typed word the start of a word of the title or an alias (capsules\' names in them), three letters inside one; an alias typed in full is exact', () => {
  const words = ['focus on work', 'switch to work', 'go to work'];
  assert.ok(commandMatch('swi wo', words).score > -Infinity);
  assert.ok(commandMatch('work', words).score > -Infinity, 'the space\'s name alone');
  assert.equal(commandMatch('xo', words).score, -Infinity, 'two letters inside a word: no');
  assert.ok(commandMatch('ork', words).score > -Infinity, 'three letters inside one: yes');
  assert.ok(commandMatch('focus work', words).score > commandMatch('ork', words).score, 'word starts score more');
  assert.equal(commandMatch('Switch  to Work', words).exact, true, 'any case, any spaces');
  assert.equal(commandMatch('switch to', words).exact, false);
});

test('ranked among the rows: a command typed in full by its own name first of all, by another of its names right below the search; otherwise below a tab or pin that\'s a clear match; never for one letter', () => {
  const s = state();
  assert.equal(rankPalette(s, 'pin', ctx)[0].id, 'cmd:pin', 'an alias typed in full ("Pin"): first, above the tab it starts');
  assert.equal(rankPalette(s, 'pin', ctx)[1].id, 'tab:8', 'then the tab, the top hit');
  const pint = rankPalette(s, 'pint', ctx);
  assert.equal(pint[0].id, 'tab:8', 'a tab\'s title typed from its start: the top hit');
  assert.ok(!ids(pint).includes('cmd:pin'), 'Pin Tab has those letters in order, but not each at a word\'s start');
  assert.ok(ids(rankPalette(s, 'nqt', ctx)).includes('cmd:quick-tab'), 'each letter starts one of its words');
  for (const [typed, id] of [['print', 'cmd:pip'], ['find', 'cmd:pip'], ['quit', 'cmd:quick-tab'], ['news', 'cmd:add-split']]) {
    assert.ok(!ids(rankPalette(s, typed, ctx)).includes(id), `${typed}: nothing to do with ${id}`);
  }
  // Its own name: Return runs it. An everyday word it's also known by, or the start of its name, is searched, the command
  // right below: Return never opens Settings, or mutes every tab, for a word that was meant to be searched.
  for (const [typed, id] of [['reload', 'cmd:reload'], ['settings', 'cmd:settings'], ['theme', 'cmd:settings-themes'], ['new space', 'cmd:new-space'], ['new sp', 'cmd:new-space'], ['full screen', 'cmd:full-page'], ['change theme', 'cmd:settings-themes'], ['smart intelligence', 'cmd:settings-brief']]) {
    assert.equal(rankPalette(s, typed, ctx)[0].id, id, typed);
  }
  for (const [typed, id] of [['refresh', 'cmd:reload'], ['back', 'cmd:go-back'], ['forward', 'cmd:go-forward'], ['browser', 'cmd:settings-browsing'], ['smart', 'cmd:settings-brief'], ['brief', 'cmd:settings-brief'],
    ['quit', 'cmd:settings-apps'], ['ask', 'cmd:settings-apps'], ['apps', 'cmd:settings-apps'], ['the', 'cmd:settings-themes'], ['change', 'cmd:settings-themes'], ['memory', 'cmd:settings-tabs'], ['search', 'cmd:settings-browsing'],
    ['default', 'cmd:settings-browsing'], ['archive', 'cmd:archive'], ['new tab', 'cmd:quick-tab']]) {
    assert.deepEqual(ids(rankPalette(s, typed, ctx)).slice(0, 2), ['go', id], typed);
  }
  // A space's or folder's name alone is searched too, of one word or more (Return pinned the page in front into the folder
  // Machine Learning); its verb and some of the name run it.
  const named = (id: string, name: string, title: object[], ...words: string[]) => ({ ...COMMANDS.list[0], id, key: null, front: false, run: [['space.switch', id]], title, words: words.map((w) => w.replace('{}', name.toLowerCase())) });
  const people = state({ commands: { ...COMMANDS, list: [...COMMANDS.list,
    named('focus-space:ny', 'New York', [{ text: 'Focus on' }, { space: { name: 'New York', emoji: '', color: '#22aa55' } }], 'focus on {}', 'switch to {}', 'go to {}', 'open {}', '{} space'),
    named('pin-to-folder:ml', 'Machine Learning', [{ text: 'Pin to' }, { folder: { name: 'Machine Learning' } }], 'pin to {}', 'move to {}', 'add to {}', 'pin in {}')] } });
  for (const [typed, id] of [['work', 'cmd:focus-space:work'], ['reading', 'cmd:pin-to-folder:f-read'], ['new york', 'cmd:focus-space:ny'], ['New  York', 'cmd:focus-space:ny'], ['machine learning', 'cmd:pin-to-folder:ml'], ['in machine learning', 'cmd:pin-to-folder:ml'], ['new york spa', 'cmd:focus-space:ny']]) {
    assert.deepEqual(ids(rankPalette(people, typed, ctx)).slice(0, 2), ['go', id], typed);
  }
  for (const [typed, id] of [['go to work', 'cmd:focus-space:work'], ['work space', 'cmd:focus-space:work'], ['focus new york', 'cmd:focus-space:ny'], ['new york space', 'cmd:focus-space:ny'], ['pin to reading', 'cmd:pin-to-folder:f-read'], ['add machine learning', 'cmd:pin-to-folder:ml']]) {
    assert.equal(rankPalette(people, typed, ctx)[0].id, id, typed);
  }
  for (const typed of ['space', 'page', 'icon', 'open', 'show', 'tabs', 'video']) {
    const [first, ...rest] = rankPalette(s, typed, ctx);
    assert.ok(first.kind !== 'command' && rest.some((r) => r.kind === 'command'), `${typed}: ${first.id}`);
  }
  const settled = rankPalette(s, 'set', ctx);
  assert.equal(settled[0].id, 'tab:7', 'a tab typed from its title\'s start stays first');
  assert.ok(ids(settled).includes('cmd:settings'), 'Settings below it');
  assert.ok(!rankPalette(s, 's', ctx).some((r) => r.kind === 'command'), 'one letter: no commands');
  assert.equal(rankPalette(s, 'toggle side', ctx)[0].id, 'cmd:toggle-sidebar', 'each word starting one of its words: the top hit');
  // A greyed one never comes first; it's drawn below the ones that run.
  const flip = rankPalette(s, 'flip split', ctx);
  assert.notEqual(flip[0].id, 'cmd:flip-split');
  assert.equal(flip.find((r) => r.id === 'cmd:flip-split')!.disabled, true);
  // One that closes something: first with its words in full only, never for a few letters and Return.
  for (const typed of ['cl', 'cle', 'clear', 'exit']) {
    const rows = ids(rankPalette(s, typed, ctx));
    assert.equal(rows[0], 'go', typed);
    assert.ok(rows.includes('cmd:close-tab') || rows.includes('cmd:clear-today'), `${typed}: still listed`);
  }
  assert.equal(rankPalette(s, 'close', ctx)[0].id, 'cmd:close-tab');
  assert.equal(rankPalette(s, 'clear tabs', ctx)[0].id, 'cmd:clear-today');
  const close = rankPalette(s, 'close', ctx).filter((r) => r.kind === 'command').map((r) => [r.id, r.disabled]);
  assert.deepEqual(close.slice(0, 1), [['cmd:close-tab', false]], 'the ones that run first: Close Tab');
});

test('the Actions scope: commands only, all of them in the core\'s order with nothing typed; typed, the best first', () => {
  const s = state();
  // The full catalogue includes the commands for first start, importing and the toolbar, when the app has them.
  const all = rankPalette(s, '', { ...ctx, site: ACTIONS_SCOPE, importing: true, firstStart: true, toolbar: false });
  const common = rankPalette(s, '', { ...ctx, site: ACTIONS_SCOPE });
  assert.deepEqual(ids(common), ids(all).filter(id => !['cmd:import-browser', 'cmd:set-up', 'cmd:toggle-toolbar'].includes(id)));
  assert.ok(all.every((r) => r.kind === 'command'));
  assert.deepEqual(ids(all).slice(0, 3), ['cmd:focus-space:work', 'cmd:focus-space:play', 'cmd:move-to-space:work']);
  assert.equal(all.length, COMMANDS.list.filter((c: { category?: string }) => !c.category).length + 7, 'every Settings category without a list of drawn ones');
  const typed = rankPalette(s, 'f', { ...ctx, site: ACTIONS_SCOPE });
  assert.ok(typed.length && typed.every((r) => r.kind === 'command'), 'one letter is enough there');
  assert.equal(rankPalette(s, 'new quick tab', { ...ctx, site: ACTIONS_SCOPE })[0].id, 'cmd:quick-tab');
  assert.deepEqual(rankPalette(s, 'zzz', { ...ctx, site: ACTIONS_SCOPE }), []);
});

test('Show Toolbar while it is hidden in the theme drawn, Hide Toolbar while it is shown, none where there is no toolbar', () => {
  const row = (toolbar: boolean | null | undefined, query = 'toolbar') => rankPalette(state(), query, { ...ctx, toolbar }).find((r) => r.id === 'cmd:toggle-toolbar');
  assert.deepEqual([row(false)?.title, row(true)?.title, row(null), row(undefined)], ['Show Toolbar', 'Hide Toolbar', undefined, undefined]);
  assert.deepEqual(row(true)?.parts, [{ text: 'Hide Toolbar' }]);
  assert.deepEqual(row(true)?.action, { run: [{ name: 'toolbar.toggle', arg: undefined }] });
  // (Found by either word whichever it says now, first in the list.)
  for (const shown of [true, false]) for (const query of ['hide toolbar', 'show toolbar']) assert.equal(rankPalette(state(), query, { ...ctx, toolbar: shown })[0].id, 'cmd:toggle-toolbar', `${shown} ${query}`);
});

test('the page draws what the core says: Favorite Tab by the favorites setting; the item\'s commands wait for a switch drawn ahead; Settings categories this platform draws', () => {
  const list = COMMANDS.list.map((c: any) => (c.id === 'favorite' ? { ...c, on: false, onPerProfile: true } : c));
  const s = state({ commands: { ...COMMANDS, list } });
  const fav = (settings: object, extra = {}) => rankPalette({ ...s, settings: { ...(s as any).settings, ...settings } } as State, 'favorite tab', { ...ctx, ...extra }).find((r) => r.id === 'cmd:favorite')!;
  assert.equal(fav({}).disabled, true, 'favorites everyone\'s: the core\'s `on`');
  assert.equal(fav({ favoritesScope: 'profile' }).disabled, false, 'per profile: its `onPerProfile`');
  const close = (switching: number | null) => rankPalette(state(), 'close tab', { ...ctx, switching }).find((r) => r.id === 'cmd:close-tab')!;
  assert.equal(close(null).disabled, false);
  assert.equal(close(7).disabled, false, 'switching to the core\'s own row');
  assert.equal(close(8).disabled, true, 'a switch to another row drawn ahead of the core: the item\'s commands wait');
  assert.equal(close(8).action.disabled, true);
  const rows = (categories: string[] | null) => ids(rankPalette(state(), '', { ...ctx, site: ACTIONS_SCOPE, categories }));
  assert.ok(!rows(['appearance', 'tabs']).includes('cmd:settings-apps'), 'none for a category Settings doesn\'t draw');
  assert.ok(rows(['appearance', 'apps']).includes('cmd:settings-apps'));
  // (The theme store: a page of Margin's own, whatever Settings draws.)
  const themes = rankPalette(state(), 'themes', { ...ctx, categories: ['appearance'] }).find((r) => r.id === 'cmd:settings-themes')!;
  assert.deepEqual([themes.title, (themes.action.run as { name: string }[]).map((r) => r.name)], ['Themes', ['themes.open']]);
  assert.ok(rows(['appearance']).includes('cmd:settings'), 'Settings itself always');
});

test('the view model\'s rows: the icon in its box, the title\'s words and capsules, the key caps, greyed', () => {
  const s = state();
  const v = vm(s, { query: 'switch to work' });
  const work = v.palette.rows[0];
  assert.equal(work.id, 'cmd:focus-space:work');
  assert.deepEqual([work.isCommand, work.glyph, work.hasKeys, work.keys, work.disabled, work.goes, work.isSearch], [true, 'space', true, '⌃2', false, false, false]);
  assert.ok(checkIconUrl(work.icon), 'its icon: a data: image Margin\'s view takes');
  assert.deepEqual(work.parts.map((p) => [p.text, p.isText, p.isSpace, p.emoji, p.color]), [['Focus on', true, false, '', ''], ['Work', false, true, '💼', '#ff6633']]);
  const folder = vm(s, { query: 'pin to reading' }).palette.rows.find((r) => r.id === 'cmd:pin-to-folder:f-read')!;
  assert.deepEqual(folder.parts.map((p) => [p.text, p.isFolder]), [['Pin to', false], ['Reading', true]]);
  const pin = vm(s, { query: 'pin tab' }).palette.rows.find((r) => r.id === 'cmd:pin')!;
  assert.deepEqual([pin.keys, pin.title, pin.parts.length], ['⌘D', 'Pin Tab', 1]);
  assert.deepEqual(pin.keyCaps.map((k) => k.label), ['⌘', 'D'], 'a cap each');
  const quick = vm(s, { query: 'new quick tab' }).palette.rows.find((r) => r.id === 'cmd:quick-tab')!;
  assert.deepEqual(quick.keyCaps.map((k) => k.label), ['⌥', '⌘', 'N']);
  const flip = vm(s, { query: 'flip split view', site: ACTIONS_SCOPE }).palette.rows.find((r) => r.id === 'cmd:flip-split')!;
  assert.equal(flip.disabled, true);
  // A tab's row: none of a command's.
  const tab = vm(s, { query: 'pinterest' }).palette.rows.find((r) => r.id === 'tab:8')!;
  assert.deepEqual([tab.isCommand, tab.parts.length, tab.hasKeys, tab.keyCaps.length, tab.disabled], [false, 0, false, 0, false]);
});

test('the key caps: Margin\'s shortcut settings over the core\'s defaults; none turned off; none before the core said them', () => {
  assert.equal(commandKeys('toggle-pin', {}, MAC_KEYS), '⌘D');
  assert.equal(commandKeys('toggle-pin', { appKeys: { togglePin: 'Shift+Meta+KeyP' } }, MAC_KEYS), '⇧⌘P');
  assert.equal(commandKeys('toggle-pin', { appKeys: { togglePin: '' } }, MAC_KEYS), '', 'turned off');
  assert.equal(commandKeys('toggle-sidebar', { sidebarShortcut: 'Ctrl+KeyB' }, MAC_KEYS), '⌃B');
  assert.equal(commandKeys('space-3', {}, MAC_KEYS), '⌃3');
  assert.equal(commandKeys('space-3', { appKeys: { spaceDigits: 'Alt+Digit1' } }, MAC_KEYS), '⌥3');
  assert.equal(commandKeys('new-window', {}, MAC_KEYS), '⌘N', 'no setting: the core\'s default');
  assert.equal(commandKeys('little-arc', {}, MAC_KEYS), '⌥⌘N');
  assert.equal(commandKeys('toggle-pin', {}, null), '', 'not said yet');
  const win = JSON.parse(readFileSync(new URL('./fixtures/shortcut-defaults.json', import.meta.url), 'utf8')).windows;
  assert.equal(commandKeys('toggle-pin', {}, win), '', 'a key Windows hasn\'t');
});

test('compact command icons share the menu drawings, with independent caches by ink and theme', () => {
  const s = state(), query = 'switch to work';
  const theme = { id: 'arcadia', name: 'Compact', settings: {} };
  const first = vm(s, { query }, { theme }).palette.rows[0];
  assert.equal(first.glyph, 'space');
  assert.equal(first.icon, commandIcon('space', false, true));
  assert.equal(first.iconLight, commandIcon('space', true, true));
  assert.equal(vm(s, { query }).palette.rows[0].icon, commandIcon('space'));
  assert.deepEqual(Object.keys(commandGlyphs).sort(), [...COMMAND_ICONS].sort());
  for (const name of COMMAND_ICONS) {
    for (const light of [false, true]) {
      const compact = commandIcon(name, light, true);
      assert.notEqual(compact, commandIcon(name, light), name);
      assert.ok(checkIconUrl(compact), name);
      const svg = atob(compact.split(',')[1]);
      assert.ok(svg.includes(commandGlyphs[name].d));
      assert.ok(svg.includes(light ? '#fff' : '#000'));
    }
  }
  assert.equal(commandGlyphs.pin, menuGlyphs.pin);
  assert.equal(commandIcon('__proto__', false, true), commandIcon('unknown'));
});

test('every icon the core names is drawn', () => {
  const named = new Set(COMMANDS.list.map((c: { icon: string }) => c.icon));
  for (const icon of ['unpin', 'star-off', 'flip', 'close-pane', 'separate', 'unmute']) named.add(icon);
  for (const icon of named) assert.ok(COMMAND_ICONS.includes(icon as string), `${icon} drawn`);
  assert.ok(checkIconUrl(commandIcon('pin')) && checkIconUrl(commandIcon('nope')), 'an unknown one: a plain square');
  assert.notEqual(commandIcon('pin'), commandIcon('nope'));
});

test('the Actions scope in the view: its pill in the space\'s colour, "Search…", No matches when nothing matches', () => {
  const s = state();
  const v = vm(s, { query: '', site: ACTIONS_SCOPE });
  assert.equal(v.palette.site?.name, 'Actions');
  assert.equal(v.palette.site?.verb, 'Search');
  assert.match(v.palette.site!.color, /^#/);
  // Its words white on a dark colour, dark on a light one (a yellow space's).
  const space = (color: string) => vm({ ...s, spaces: s.spaces.map((sp: { id: string }) => (sp.id === 'personal' ? { ...sp, color } : sp)) } as State, { query: '', site: ACTIONS_SCOPE }).palette.site!;
  assert.deepEqual([space('#1d4ed8').color, space('#1d4ed8').ink], ['#1d4ed8', '#ffffff']);
  assert.deepEqual([space('#ffd23f').ink, space('').color], ['#111111', '#6e6e73'], 'a space with no colour: grey');
  assert.equal(v.palette.siteHint, null);
  assert.ok(v.palette.rows.length > 20 && v.palette.rows.every((r) => r.isCommand));
  assert.equal(vm(s, { query: 'zzz', site: ACTIONS_SCOPE }).palette.noMatches, true);
  // The rows the runtime runs are the same ones (ui/view-model.ts paletteItems).
  assert.deepEqual(ids(paletteItems(s, { windowId: 1, palette: { open: true, query: 'new quick', site: ACTIONS_SCOPE } } as UiState, platform)), ['cmd:quick-tab']);
});
