// Margin's own history in the command bar (docs/ARC-COMMAND-BAR.md Part 3 step 7; margin-core library/history.rs):
// the page never holds the history, it asks the core for what's typed (ui/host-app.ts `searchHistory`) and ranks the
// answer with its other rows by the core's rule (shared/ranking.ts); its rows ("History", the page's address, its ✕);
// the bar's own rows (an open tab, a pin, a favourite, an archived page) beat a history row of the same page; a late
// answer never moves the rows already shown (no jumping); a row deleted (palette.forget) and Settings' Keep history and
// Clear history…; the page's keys and the core's the same (tests/fixtures/history-pages.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankPalette, pageKey, historyRowsOf, isSearchPage, PALETTE_FOLD, HISTORY_BADGE, type HistoryRow } from '../extension/shared/search.ts';
import { buildViewModel, selectPaletteRow } from '../app/shared/ui/view-model.ts';
import { requestFor, checkAction } from '../app/shared/ui/actions.ts';
import { settingsFields, categoryOf, clearHistoryPrompt, clearedText, runField } from '../app/shared/ui/settings-form.ts';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { smallState, W } from './ui/fixtures.ts';
import type { State } from '../types/margin.d.ts';
import { tick } from './support/wait.ts';
import { MAC } from './support/app-platform.ts';

const PAGES = JSON.parse(readFileSync(new URL('./fixtures/history-pages.json', import.meta.url), 'utf8'));
const NOW = 1_764_590_400_000;
const palette = { windowId: W, tabId: 13, inNewTab: false, now: NOW };
const row = (url: string, title: string, key: string, extra: Partial<HistoryRow> = {}): HistoryRow => ({ url, title, key, visits: 1, last: NOW - 3_600_000, searchPage: false, ...extra });
const withHistory = (query: string, rows: HistoryRow[], fresh: string[] = [], extra: object = {}) => ({ ...smallState(), history: { query, rows, fresh }, ...extra }) as unknown as State;

test('a named website follows installed apps and history, with the ordinary search and its learning intact', () => {
  const pull = row('https://github.com/pulls', 'GitHub Pull Requests', 'hist:00000000000000a1', { visits: 12 });
  for (const fresh of [[], [pull.url]]) {
    const state = withHistory('github', [pull], fresh, { apps: [{ name: 'GitHub Desktop', bundleId: 'com.github.desktop' }] });
    const rows = rankPalette(state, ' GitHub ', palette);
    const at = rows.findIndex((r) => r.title === 'github.com');
    for (const kind of ['history', 'app']) {
      const index = rows.findIndex((r) => r.kind === kind);
      assert.ok(index >= 0 && index < at, kind);
    }
    assert.ok(rows.findIndex((r) => r.id === 'go') < at);
    assert.equal(rows.find((r) => r.id === 'go')?.search, true);
    const home = rows[at];
    assert.equal(home.key, undefined);
    assert.equal(home.search, false);
    assert.equal(home.badge, 'Website');
    assert.equal(home.forget, undefined);
    assert.deepEqual(home.action, { type: 'newTab', windowId: W, url: 'https://github.com/' });
    assert.deepEqual(rankPalette(state, 'github', palette, 1).map((r) => r.id), [rows[0].id]);
  }
});

test('a homepage stays visible with four engine suggestions, personal matches and a full result limit', () => {
  const items = ['github desktop', 'github login', 'github copilot', 'github status'];
  const search = { query: 'github', items };
  const empty = withHistory('github', [], [], { search });
  assert.deepEqual(rankPalette(empty, 'github', palette, 5).map((r) => r.title), ['github', 'github.com', ...items.slice(0, 3)]);

  const pages = Array.from({ length: 8 }, (_, i) =>
    row('https://github.com/project/' + i, 'GitHub project ' + i, 'hist:000000000000000' + i, { visits: 20 - i }));
  const state = withHistory('github', pages, [], { apps: [{ name: 'GitHub Desktop', bundleId: 'com.github.desktop' }] });
  const before = rankPalette(state, 'github', palette);
  const withEngine = { ...state, search } as State;
  const rows = rankPalette(withEngine, 'github', palette);
  const at = rows.findIndex((r) => r.badge === 'Website');
  assert.ok(at > 0 && at < 5);
  assert.deepEqual(rows.slice(0, at + 1).map((r) => r.id), before.slice(0, at + 1).map((r) => r.id));
  assert.deepEqual(rows.filter((r) => r.kind === 'suggestion').map((r) => r.title), items);
  for (const limit of [1, 2, 3, 4, 5]) {
    const clipped = rankPalette(withEngine, 'github', palette, limit);
    assert.equal(clipped.length, limit);
    assert.equal(clipped[0].id, before[0].id);
    if (limit >= 3) assert.ok(clipped.some((r) => r.badge === 'Website'));
  }
});

test('the homepage is represented once, even on a late history reply or a low-ranked existing result', () => {
  const search = { query: 'github', items: ['github desktop', 'github login', 'github copilot', 'github status'] };
  const url = 'https://github.com/';
  const home = row(url, 'GitHub', 'hist:0000000000000001');
  const results = (s: State) => rankPalette(s, 'github', palette, 5).filter((r) => r.url === url);
  const before = results(withHistory('github', [], [], { search }));
  assert.deepEqual(before.map((r) => r.badge), ['Website']);
  assert.deepEqual(results(withHistory('github', [home], [url], { search })), before, 'keep the chosen destination');
  assert.deepEqual(results(withHistory('github', [home], [], { search })).map((r) => r.forget), [url]);
  const archived = withHistory('github', [], [], { search, archive: [{ id: 'a', title: 'GitHub', url, spaceId: 'home', closedAt: 10 }] });
  assert.deepEqual(results(archived).map((r) => r.id), ['archive:a']);
  const tab = withHistory('github', [], [], { search });
  tab.tabs[11] = { ...tab.tabs[11], title: 'My dashboard', url };
  assert.deepEqual(results(tab).map((r) => [r.id, r.detail, r.action]), [['tab:11', 'github.com', { type: 'activateTab', tabId: 11 }]]);
});

test('website results work with no visits, keep scopes separate and never invent a domain for arbitrary words', () => {
  const state = smallState() as unknown as State;
  for (const [typed, domain] of [['github', 'github.com'], ['wikipedia', 'wikipedia.org'], ['linear', 'linear.app'],
    ['gmail', 'mail.google.com'], ['npm', 'npmjs.com'], ['x', 'x.com']]) {
    const rows = rankPalette(state, typed, { ...palette, inNewTab: true });
    const homes = rows.filter((r) => r.badge === 'Website');
    assert.deepEqual(homes.map((r) => r.title), [domain]);
    assert.deepEqual(homes[0].action, { local: 'navigate', url: `https://${domain}/` });
    assert.notEqual(rows[0].id, homes[0].id);
  }
  for (const q of ['', 'github.com', 'github issues', 'https://github.com/', 'localhost', 'github:', '127.0.0.1', 'randomwordxyz', '42']) {
    assert.ok(!rankPalette(state, q, palette).some((r) => r.badge === 'Website'), q);
  }
  for (const site of ['github', 'actions']) assert.ok(!rankPalette(state, 'github', { ...palette, site }).some((r) => r.badge === 'Website'));
});

test('a homepage already offered wins, a deeper local HTTPS page can supply an uncommon site', () => {
  const home = (q: string, url: string, off = false) => {
    const state = withHistory(q, [row(url, q, 'hist:00000000000000a1')]);
    if (off) state.settings = { ...state.settings, keepHistory: false } as State['settings'];
    return rankPalette(state, q, palette).find((r) => r.badge === 'Website')?.title;
  };
  for (const url of ['https://github.com/', 'https://www.github.com/#top', 'http://github.com']) assert.equal(home('github', url), undefined);
  assert.equal(home('github', 'https://github.com/?tab=repositories'), 'github.com');
  assert.equal(home('unlisted', 'https://www.unlisted.example/articles'), 'www.unlisted.example');
  assert.equal(home('unlisted', 'https://unlisted.example/articles', true), undefined);
  for (const url of ['https://unlisted.example/', 'https://unlisted.other.example/a', 'https://unlisted.example:8000/a',
    'http://unlisted.example/path', 'https://other.example/unlisted']) assert.equal(home('unlisted', url), undefined, url);
});

test('moving the selection matches a full render and reuses everything outside the highlights and field', () => {
  const state = withHistory('github', [row('https://github.com/pulls', 'GitHub Pull Requests', 'hist:00000000000000a1')]);
  for (const noComplete of [true, false]) {
    const model = (selected: number) => buildViewModel({ state, now: NOW,
      ui: { windowId: W, tabId: 13, palette: { open: true, query: 'github', selected, noComplete } },
      platform: { browser: 'safari', os: 'mac' } } as never);
    let vm = model(0);
    for (const i of [...vm.palette.rows.keys(), 0]) {
      const next = selectPaletteRow(vm, i);
      assert.deepEqual(next, model(i));
      assert.ok(Object.isFrozen(next.palette.rows) && Object.isFrozen(next.palette.rows[i]));
      assert.equal(next.space, vm.space);
      for (const [j, r] of vm.palette.rows.entries()) if (j !== i && !r.selected) assert.equal(next.palette.rows[j], r);
      vm = next;
    }
  }
});

test('a page\'s key and a search\'s results: the core\'s (tests/fixtures/history-pages.json)', () => {
  assert.ok(PAGES.cases.length >= 20);
  for (const c of PAGES.cases) {
    assert.equal(pageKey(c.url), c.key, c.url);
    assert.equal(pageKey(c.url) != null && isSearchPage(c.url), c.searchPage, `${c.url}: a search's results`);
  }
});

test('the core\'s answer checked: web pages with a key the core makes, at most sixteen', () => {
  const good = { url: 'https://a.example/', title: 'A', key: 'hist:00000000000000a1', visits: 3, last: 5, searchPage: false };
  assert.deepEqual(historyRowsOf([good]), [good]);
  assert.deepEqual(historyRowsOf([
    { ...good, url: 'javascript:alert(1)' }, { ...good, url: 'data:text/html,x' }, { ...good, key: 'tab:t-1' },
    { ...good, key: 'hist:XYZ' }, null, 'x', { ...good, title: 7, visits: -2, last: Infinity, searchPage: 'yes' },
  ]), [{ ...good, title: '', visits: 0, last: 0 }]);
  assert.deepEqual(historyRowsOf('nope'), []);
  assert.equal(historyRowsOf(Array.from({ length: 40 }, (_, i) => ({ ...good, key: `hist:${String(i).padStart(16, '0')}` }))).length, 16);
});

test('history rows: "History", the address after the title, the site\'s icon when known, opened in a new tab, deletable', () => {
  const s = withHistory('rust', [
    row('https://www.rust-lang.org/learn', 'Learn Rust', 'hist:00000000000000a1', { visits: 6 }),
    row('https://crates.io/crates/serde', '', 'hist:00000000000000a2'),
  ]);
  const rows = rankPalette(s, 'rust', palette);
  const learn = rows.find((r) => r.id === 'history:00000000000000a1')!;
  assert.equal(learn.kind, 'history');
  assert.deepEqual([learn.title, learn.detail, learn.badge, learn.completion], ['Learn Rust', 'rust-lang.org/learn', HISTORY_BADGE, 'rust-lang.org']);
  assert.deepEqual(learn.action, { type: 'newTab', windowId: W, url: 'https://www.rust-lang.org/learn' });
  assert.equal(learn.key, 'hist:00000000000000a1', 'what a pick of it is learned by');
  assert.equal(learn.forget, 'https://www.rust-lang.org/learn');
  const serde = rankPalette(s, 'crates', palette).find((r) => r.id === 'history:00000000000000a2')!;
  assert.deepEqual([serde.title, serde.detail], ['crates.io/crates/serde', ''], 'no title: its address, once');
  // Over Margin's new-tab page: in that tab.
  assert.deepEqual(rankPalette(s, 'rust', { ...palette, inNewTab: true }).find((r) => r.kind === 'history')!.action, { local: 'navigate', url: 'https://www.rust-lang.org/learn' });
  // The site's icon, when Margin knows it.
  const docs = rankPalette(withHistory('docs', [row('https://docs.example/guide', 'Guide to docs', 'hist:00000000000000a3')]), 'docs', palette).find((r) => r.kind === 'history')!;
  assert.match(String(docs.favIconUrl), /^data:image\//);
  // Nothing typed: none (the bar's empty state is the person's tabs and pins).
  assert.ok(!rankPalette(s, '', palette).some((r) => r.kind === 'history'));
  // The view model: a history row, deletable; the others not.
  const vm = buildViewModel({ state: s, ui: { windowId: W, tabId: 13, palette: { open: true, query: 'rust' } }, platform: { browser: 'safari', os: 'mac' } } as never);
  const drawn = vm.palette.rows.find((r) => r.id === 'history:00000000000000a1')!;
  assert.deepEqual([drawn.isHistory, drawn.deletable, drawn.badge, drawn.subtitle], [true, true, 'History', 'rust-lang.org/learn']);
  assert.ok(vm.palette.rows.filter((r) => r.kind !== 'history').every((r) => !r.deletable && !r.isHistory));
});

test('"Keep history" off: no History rows, whatever the page kept', () => {
  const rows = [row('https://www.rust-lang.org/', 'Rust', 'hist:00000000000000a1')];
  const on = withHistory('rust', rows);
  assert.ok(rankPalette(on, 'rust', palette).some((r) => r.kind === 'history'));
  const off = { ...on, settings: { ...on.settings, keepHistory: false } } as State;
  assert.ok(!rankPalette(off, 'rust', palette).some((r) => r.kind === 'history'));
});

test('an open tab beats its history row (Switch to Tab); a pin, a favourite and an archived page too', () => {
  const pages = [
    row('https://mail.example/', 'Mail', 'hist:0000000000000001'),           // tab 12, open
    row('https://mail.example', 'Mail', 'hist:0000000000000002'),            // the same page, no last slash
    row('https://cal.example/#week', 'Calendar', 'hist:0000000000000003'),   // pin pd (a fragment: the same page)
    row('https://gone.example/', 'Gone page', 'hist:0000000000000004'),      // archived ar1
    row('https://fav.example/', 'Favourite', 'hist:0000000000000005'),       // a favourite
    row('https://mail.example/inbox', 'Mail inbox', 'hist:0000000000000006'),
  ];
  const s = withHistory('m', pages, [], { favorites: [{ id: 'fv', url: 'https://fav.example/', title: 'Fav' }] });
  const ids = (q: string) => rankPalette(s, q, palette).map((r) => r.id);
  assert.ok(ids('mail').includes('tab:12') && !ids('mail').includes('history:0000000000000001') && !ids('mail').includes('history:0000000000000002'));
  assert.ok(ids('mail').includes('history:0000000000000006'), 'another page of the site: its own row');
  assert.equal(rankPalette(s, 'mail', palette).find((r) => r.id === 'tab:12')!.badge, 'Switch to Tab');
  assert.ok(!ids('calendar').includes('history:0000000000000003'));
  assert.ok(!ids('gone').includes('history:0000000000000004'));
  assert.ok(!ids('favourite').includes('history:0000000000000005'));
});

test('a late answer never moves the rows already shown: its new pages go below them; the next key ranks freely', () => {
  // The rows shown for "do" before the core answered.
  const before = rankPalette(withHistory('d', []), 'do', palette).map((r) => r.id);
  assert.ok(before.length >= 3, 'some rows shown');
  // Its answer: a page that, ranked freely, would be the top hit (visited often, its title typed from its start).
  const hot = row('https://dogs.example/', 'Dogs', 'hist:00000000000000d0', { visits: 40, last: NOW });
  const free = rankPalette(withHistory('do', [hot]), 'do', palette).map((r) => r.id);
  assert.equal(free[0], 'history:00000000000000d0', 'ranked freely: first');
  const late = rankPalette(withHistory('do', [hot], [hot.url]), 'do', palette).map((r) => r.id);
  const shown = Math.min(PALETTE_FOLD, before.length);
  assert.deepEqual(late.slice(0, shown), before.slice(0, shown), 'the rows already shown, where they were');
  assert.ok(late.indexOf('history:00000000000000d0') >= shown, 'the late page below them');
  // Typed on ("dog"): `fresh` was for "do": ranked freely.
  assert.equal(rankPalette(withHistory('do', [hot], [hot.url]), 'dog', palette)[0].id, 'history:00000000000000d0');
});

test('a history row deleted: its ✕ or ⇧⌫ (palette.forget), only on a history row; the host forgets it', () => {
  const s = withHistory('rust', [row('https://www.rust-lang.org/', 'Rust', 'hist:00000000000000a1')]);
  const items = rankPalette(s, 'rust', palette);
  const hist = items.find((r) => r.kind === 'history')!;
  const ui = { windowId: W };
  assert.deepEqual(requestFor('palette.forget', hist.id, { state: s, ui, row: hist }), { kind: 'local', name: 'palette.forget', arg: 'https://www.rust-lang.org/' });
  const go = items.find((r) => r.id === 'go')!;
  assert.equal(requestFor('palette.forget', 'go', { state: s, ui, row: go }).kind, 'none', 'any other row: nothing');
  const ctx = { hasTab: () => false, hasSpace: () => false, hasFolder: () => false, hasPin: () => false, hasArchived: () => false, hasPaletteRow: (id: unknown) => id === hist.id };
  assert.equal(checkAction('palette.forget', hist.id, ctx).ok, true);
  assert.equal(checkAction('palette.forget', 'history:nope', ctx).ok, false);
});

test('the app host asks the core for what\'s typed, keeps its answer (the new pages `fresh`), forgets a row, clears a range', async () => {
  const posts: Record<string, any>[] = [];
  // (The core's answer for each text asked.)
  const answers: Record<string, unknown> = {};
  const post = async (op: string, body: Record<string, any> = {}) => {
    posts.push({ op, ...body });
    if (body.type === 'history.search') return JSON.stringify({ ok: true, result: answers[body.payload.query] ?? { rows: [] } });
    if (body.type === 'historyClear') return JSON.stringify({ ok: true, result: { removed: 4 } });
    return JSON.stringify({ ok: true, result: true });
  };
  const stored = toStorage(smallState(), ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'safari-web-extension://margin', since: 1, synced: true });
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: MAC, state: stored, windows: [], theme: null, host: 'app-window' };
  const host = createAppHost({ hello, post });
  const history = () => (host.getState() as { history?: any })?.history;
  assert.equal(host.platform.features.history, true, 'Margin.app\'s window offers it');
  const a = row('https://www.rust-lang.org/', 'Rust', 'hist:00000000000000a1');
  const b = row('https://doc.rust-lang.org/book/', 'The Book', 'hist:00000000000000a2');
  answers.ru = { query: 'ru', rows: [a] };
  host.searchHistory!('ru');
  await tick();
  assert.deepEqual(posts.filter((p) => p.type === 'history.search').map((p) => p.payload), [{ query: 'ru', windowId: W }]);
  assert.deepEqual(history(), { query: 'ru', rows: [a], fresh: [a.url] }, 'new: fresh');
  // Typed on: `fresh` cleared at once; the answer's new page fresh, the one before kept (it may still match).
  answers.rus = { query: 'rus', rows: [b] };
  host.searchHistory!('rus');
  assert.deepEqual(history().fresh, [], 'a new text: every row ranks freely');
  await tick();
  assert.deepEqual(history(), { query: 'rus', rows: [b, a], fresh: [b.url] });
  // An answer for an older text: dropped.
  answers.rust = { query: 'rust', rows: [row('https://old.example/', 'Old', 'hist:00000000000000ff')] };
  answers.rusty = { query: 'rusty', rows: [] };
  host.searchHistory!('rust');
  host.searchHistory!('rusty');
  await tick();
  assert.ok(!history().rows.some((r: HistoryRow) => r.url === 'https://old.example/'));
  // A row's ✕: gone at once, and the core told.
  host.forgetHistory!(a.url);
  assert.ok(!history().rows.some((r: HistoryRow) => r.url === a.url));
  await tick();
  assert.deepEqual(posts.filter((p) => p.type === 'historyDelete').map((p) => p.payload), [{ url: a.url }]);
  // Clear: today since this computer's midnight; the rows kept dropped; how many went.
  assert.equal(await host.clearHistory!('today'), 4);
  const clear = posts.filter((p) => p.type === 'historyClear').map((p) => p.payload);
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  assert.deepEqual(clear, [{ range: 'today', since: midnight.getTime() }]);
  assert.equal(history(), null);
  await host.clearHistory!('all');
  assert.deepEqual(posts.filter((p) => p.type === 'historyClear').at(-1)!.payload, { range: 'all' });
  assert.equal(await host.clearHistory!('everything' as never), undefined, 'no such range: nothing asked');
  // "Keep history" off (the core's answer says so): the rows kept dropped.
  answers.ru = { query: 'ru', rows: [b] };
  host.searchHistory!('ru');
  await tick();
  assert.ok(history()?.rows.length);
  answers.rub = { query: 'rub', rows: [], off: true };
  host.searchHistory!('rub');
  await tick();
  assert.equal(history(), null, 'off: nothing kept on the page');
  // Never a visit: that's the core's own, from the copies (its request is refused there anyway).
  assert.ok(!posts.some((p) => p.type === 'historyVisit'));
  // A browser's overlay (not Margin.app's window): no history.
  const over = createAppHost({ hello: { ...hello, host: undefined }, post });
  const n = posts.length;
  over.searchHistory!('ru');
  await tick();
  assert.equal(posts.length, n);
  assert.equal(over.platform.features.history, false);
});

test('Settings › Browsing: Keep history (on unless turned off) and Clear history… (its ranges in Margin\'s prompt)', () => {
  const field = (settings: object, features: object, id: string) => settingsFields(settings, features).find((f) => f.id === id);
  const keep = field({}, { history: true }, 'keepHistory')!;
  assert.deepEqual([keep.kind, keep.label, keep.checked], ['toggle', 'Keep history', true]);
  assert.match(keep.help, /on this computer only/);
  assert.match(keep.help, /Your browser’s own history is never read/);
  assert.equal(field({ keepHistory: false }, { history: true }, 'keepHistory')!.checked, false);
  const clear = field({}, { history: true }, 'clearHistory')!;
  assert.deepEqual([clear.isButton, clear.label], [true, 'Clear History…']);
  assert.equal(runField(clear), null, 'a question first, not a request');
  assert.equal(field({}, {}, 'keepHistory'), undefined, 'not over a browser');
  assert.deepEqual([categoryOf('keepHistory'), categoryOf('clearHistory')], ['browsing', 'browsing']);
  const forget = field({}, { history: true, appSearch: true }, 'forgetPalette')!;
  assert.equal(forget.group, 'Search');
  assert.deepEqual(runField(forget), { type: 'paletteForget', payload: {} }, 'clear learned picks without clearing history');
  assert.match(clearHistoryPrompt().text, /Everything also clears what the command bar learned/);
  const p = clearHistoryPrompt();
  assert.deepEqual(p.actions.map((x) => x.id), ['hour', 'today', 'all', 'cancel']);
  assert.equal(p.actions.find((x) => x.id === 'all')!.danger, true);
  assert.match(clearHistoryPrompt(true).text, /won’t keep/);
  assert.deepEqual([clearedText(3), clearedText(1), clearedText(0), clearedText(undefined)], ['Cleared 3 visits.', 'Cleared 1 visit.', 'Nothing to clear.', 'Couldn’t reach Margin.']);
});
