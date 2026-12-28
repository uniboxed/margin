// The command bar's rows and field as Arc's (docs/ARC-COMMAND-BAR.md steps 2 and 3): a tab's row its title alone with
// "Switch to Tab" (its space's name in another space) and the arrow; a past page's with its address after it and no
// arrow; the search what's typed alone; the field completing what's typed with the selected row's site or words, its
// icon the row's, nothing after a Backspace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptTab, PERSONAL, plainState, type PlainTab } from './ui/plain-state.ts';
import { rankPalette } from '../extension/shared/search.ts';
import { buildViewModel, type UiState } from '../app/shared/ui/view-model.ts';
import type { State } from '../types/margin.d.ts';

const ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
function state() {
  const tab = (id: number, title: string, url: string, space: string, extra: Partial<PlainTab> = {}): PlainTab =>
    ({ id, index: id, order: id - 1, url, title, favIconUrl: ICON, lastActive: id, space, ...extra });
  return plainState({
    spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '💼', color: '#00b894' }],
    tabs: [
      tab(1, 'GitHub Pull Requests', 'https://github.com/pulls', 'personal'),
      tab(2, 'Gmail Inbox', 'https://mail.google.com/mail/u/0/', 'work'),
      tab(3, 'Current page', 'https://current.example', 'personal', { active: true }),
    ],
    archive: [{ id: 'a1', url: 'https://www.youtube.com/watch?v=abc', title: 'Lofi beats', spaceId: 'personal', favIconUrl: '', closedAt: 5 }],
  });
}
const ctx = { windowId: 1, tabId: 3, inNewTab: false, canToggleSidebar: true, canFullscreen: false };

test('rows as Arc\'s: a tab\'s title alone, "Switch to Tab" in its space, its space\'s name in another; a past page\'s address after it; the search what\'s typed', () => {
  const s = state();
  const gh = rankPalette(s, 'github', ctx).find((r) => r.id === 'tab:1')!;
  assert.deepEqual([gh.detail, gh.badge, gh.completion], ['', 'Switch to Tab', 'github.com']);
  const gm = rankPalette(s, 'gmail', ctx).find((r) => r.id === 'tab:2')!;
  assert.deepEqual([gm.detail, gm.badge, gm.completion], ['', 'Work', 'mail.google.com'], 'in another space: its name');
  const past = rankPalette(s, 'lofi', ctx).find((r) => r.id === 'archive:a1')!;
  assert.deepEqual([past.detail, past.badge, past.completion], ['youtube.com/watch?v=abc', '', 'youtube.com'], 'no scheme, no www.');
  const go = rankPalette(s, 'lofi beats', ctx).find((r) => r.id === 'go')!;
  assert.deepEqual([go.title, go.detail, go.badge], ['lofi beats', '', '']);
  const open = rankPalette(s, 'example.org', ctx)[0];
  assert.deepEqual([open.id, open.title], ['go', 'example.org'], 'an address: as typed');
});

const vm = (query: string, extra: Partial<NonNullable<UiState['palette']>> = {}, s: State = state() as State) =>
  buildViewModel({ state: s, now: 0, ui: { windowId: 1, tabId: 3, mode: 'fullscreen', palette: { open: true, query, selected: 0, ...extra } } as UiState, platform: { browser: 'safari', os: 'mac' } }, null).palette;

test('the field as Arc\'s: what\'s typed completed with the selected row\'s site, its icon the row\'s; none after a Backspace', () => {
  const p = vm('git');
  assert.equal(p.selected, 'tab:1');
  assert.equal(p.completion, 'hub.com', 'github.com after "git"');
  assert.equal(p.fieldIcon, ICON, 'the tab\'s icon in the field');
  assert.equal(vm('git', { noComplete: true }).completion, '', 'just after a Backspace: none');
  assert.equal(vm('GIT').completion, 'hub.com', 'any case');
  // The search selected: what's typed alone, the magnifier.
  const search = vm('git', { selected: 1 });
  assert.equal(search.selected, 'go');
  assert.deepEqual([search.completion, search.fieldIcon], ['', null]);
  // A row whose site doesn't start with what's typed: no completion (Arc's: a tab found by its title).
  const pulls = vm('pull req');
  assert.equal(pulls.rows[0].id === 'tab:1' ? pulls.completion : '', '');
  // A suggestion selected: its words.
  const withSuggestions = { ...state(), search: { query: 'wea', items: ['weather nyc'], engine: null } } as unknown as State;
  const sug = vm('wea', {}, withSuggestions);
  const at = sug.rows.findIndex((r) => r.kind === 'suggestion');
  assert.equal(vm('wea', { selected: at }, withSuggestions).completion, 'ther nyc');
});

test('the arrow box only on rows that switch to something (a tab, a pin, an app): none on a past page or a search', () => {
  const rows = vm('lofi').rows;
  const goes = Object.fromEntries(rows.map((r) => [r.kind, r.goes]));
  assert.equal(goes.archive, false);
  assert.equal(goes.go, false);
  assert.equal(vm('github').rows.find((r) => r.id === 'tab:1')!.goes, true);
});

const row = (s: State, query: string, id: string) => rankPalette(s, query, ctx).find((r) => r.id === id);
const ids = (s: State, query: string) => rankPalette(s, query, ctx).map((r) => r.id);

test('a tab, a pin or a favorite renamed: its own name on the row, found by that and by its page\'s title', () => {
  const s = plainState({
    spaces: [PERSONAL],
    tabs: [{ id: 1, url: 'https://docs.example/1', title: 'Untitled document', customTitle: 'Wedding plan' }],
    kept: [keptTab({ id: 't-k', url: 'https://docs.example/2', title: 'Sheet 2', customTitle: 'Budget', spaceId: 'personal' })],
    pins: [{ id: 'p1', spaceId: 'personal', url: 'https://tickets.example/', title: 'Home', customTitle: 'Shows' }],
    favorites: [{ id: 'f1', scope: 'global', url: 'https://figma.example/', title: 'Home page', customTitle: 'Designs' }],
  });
  for (const [own, page, id] of [['wedding', 'untitled', 'tab:1'], ['budget', 'sheet', 'tab:t-k'], ['shows', 'home', 'pin:p1'], ['designs', 'home', 'fav:f1']]) {
    assert.ok(row(s, own, id), `${id} by its given name`);
    assert.ok(row(s, page, id), `${id} by its page's title`);
  }
  assert.deepEqual([row(s, 'untitled', 'tab:1')!.title, row(s, 'home', 'pin:p1')!.title], ['Wedding plan', 'Shows'], 'the name shown is the given one');
});

test('a favorite that isn\'t open has its row: this space\'s only, first of all as a pin is', () => {
  const s = plainState({
    spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '💼', color: '#00b894', profile: 'p2' } as never],
    windows: { 1: 'personal' },
    favorites: [
      { id: 'f1', scope: 'profile:default', url: 'https://draw.example/', title: 'Draw' },
      { id: 'f2', scope: 'profile:p2', url: 'https://draw.example/work', title: 'Draw at work' },
    ],
    settings: { favoritesScope: 'profile' },
  });
  const f = rankPalette(s, 'draw', ctx)[0];
  assert.deepEqual([f.id, f.title, f.badge, f.key], ['fav:f1', 'Draw', 'Favorite', 'fav:f1']);
  assert.deepEqual(f.action, { type: 'openFavorite', favoriteId: 'f1', windowId: 1 });
  assert.equal(row(s, 'draw', 'fav:f2'), undefined, 'another profile\'s favorite');
  assert.ok(ids(s, '').includes('fav:f1'), 'with nothing typed, among the pins');
});

test('a pin or a favorite and the tab it\'s open in are one row; none for the one in front', () => {
  const pins = [{ id: 'p1', spaceId: 'personal', url: 'https://issues.example/', title: 'Issues' }];
  const favorites = [{ id: 'f1', scope: 'global', url: 'https://mail.example/', title: 'Mail' }];
  const tabs = [
    { id: 1, url: 'https://issues.example/42', title: 'Bug 42', pinnedBy: 'p1' },
    { id: 2, url: 'https://mail.example/', title: 'Inbox (3)', favoriteId: 'f1' },
    { id: 3, url: 'https://current.example/', title: 'Current', active: true },
  ];
  const s = plainState({ spaces: [PERSONAL], tabs, pins, favorites });
  assert.deepEqual(ids(s, ''), ['tab:1', 'tab:2'], 'one row each');
  const pin = row(s, 'issues', 'tab:1')!;
  assert.deepEqual([pin.title, pin.badge, pin.key, pin.action], ['Bug 42', 'Switch to Tab', 'pin:p1', { type: 'activateTab', tabId: 1 }], 'the tab\'s row, learned as the pin');
  assert.equal(row(s, 'issues', 'pin:p1'), undefined);
  const mail = rankPalette(s, 'mail', ctx)[0];
  assert.deepEqual([mail.id, mail.title, mail.badge, mail.key, mail.action], ['tab:2', 'Mail', 'Switch to Tab', 'fav:f1', { type: 'openFavorite', favoriteId: 'f1', windowId: 1 }], 'before the search, by the favorite\'s name');
  // The pin in front: not offered with nothing typed, and never the first row.
  const front = { ...ctx, tabId: 1 };
  assert.ok(!rankPalette(s, '', front).some((r) => r.key === 'pin:p1'));
  assert.deepEqual(rankPalette(s, 'issues', front).filter((r) => r.key === 'pin:p1').map((r) => r.id), ['tab:1']);
  // Not open but kept: its item's row too.
  const kept = plainState({ spaces: [PERSONAL], pins, kept: [keptTab({ id: 't-k', url: 'https://issues.example/', title: 'Issues', spaceId: 'personal', pinnedBy: 'p1' })] });
  assert.deepEqual(ids(kept, ''), ['tab:t-k']);
});
