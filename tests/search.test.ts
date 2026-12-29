import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, defaultState, normalizeState } from '../extension/state/model.ts';
import * as search from '../extension/shared/search.ts';
import { readFileSync } from 'node:fs';
import { PERSONAL, plainState, type PlainTab } from './ui/plain-state.ts';
import type { ArchiveEntry } from '../types/margin';

const { resolveInput, searchUrl, engineLabel } = search;

test('URLs pass through or get a scheme', () => {
  assert.deepEqual(resolveInput('https://a.com/x'), { kind: 'url', url: 'https://a.com/x' });
  assert.deepEqual(resolveInput('  example.com  '), { kind: 'url', url: 'https://example.com' });
  assert.deepEqual(resolveInput('news.ycombinator.com/item?id=1'), { kind: 'url', url: 'https://news.ycombinator.com/item?id=1' });
  assert.deepEqual(resolveInput('localhost:3000/app'), { kind: 'url', url: 'http://localhost:3000/app' });
  assert.deepEqual(resolveInput('192.168.1.1'), { kind: 'url', url: 'http://192.168.1.1' });
  assert.deepEqual(resolveInput('about:blank'), { kind: 'url', url: 'about:blank' });
});

test('everything else is a search, left to the browser\'s engine', () => {
  assert.deepEqual(resolveInput('  hello world '), { kind: 'search', query: 'hello world' });
  assert.equal(resolveInput('node.js tutorial')!.kind, 'search');
  assert.equal(resolveInput('   '), null);
});

test('an address or words to search: as the core takes them too; a file\'s name is words; one\'s own machines by http; a browser\'s own page neither', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/typed-addresses.json', import.meta.url), 'utf8')) as { address: string[], words: string[] };
  for (const typed of cases.address) assert.notEqual(resolveInput(typed)?.kind, 'search', typed);
  for (const typed of cases.words) assert.equal(resolveInput(typed)?.kind, 'search', typed);
  for (const typed of ['mybox:8080', 'app.localhost:3000', 'nas.local', 'site.test/x']) assert.deepEqual(resolveInput(typed), { kind: 'url', url: `http://${typed}` });
  for (const typed of ['müller.de', 'wiki.corp', 'readme.md']) assert.deepEqual(resolveInput(typed), { kind: 'url', url: `https://${typed}` });
  for (const typed of ['chrome://extensions', 'edge://settings', 'about:config', 'chrome-extension://abc/x.html']) assert.equal(resolveInput(typed), null, typed);
});

test('resolveInput: with a scheme only a whole address is one, the rest is searched', () => {
  for (const typed of ['https://', 'http://', 'https:///', 'https://exa mple.com', 'https://example.com great read', 'https://?', 'https://[x', 'file://']) {
    assert.deepEqual(resolveInput(typed), { kind: 'search', query: typed }, typed);
  }
  assert.deepEqual(resolveInput('https://example.com/a file.pdf'), { kind: 'url', url: 'https://example.com/a%20file.pdf' }, 'a space in its path is its own');
  assert.deepEqual(resolveInput('file:///Users/me/a.html'), { kind: 'url', url: 'file:///Users/me/a.html' });
  assert.deepEqual(resolveInput('http://localhost:3000'), { kind: 'url', url: 'http://localhost:3000' });
});

test('palette: an address that is as well a file\'s name, or a person\'s: opened first, its search second', () => {
  const rows = (q: string) => rankPalette(paletteState(), q, { windowId: 1, tabId: 11, inNewTab: false }).filter((r) => r.kind === 'go').map((r) => [r.id, r.title, r.search]);
  for (const q of ['readme.md', 'setup.py', 'main.rs', 'run.sh', 'archive.zip', 'Mr.Bean']) assert.deepEqual(rows(q), [['go', q, false], ['go-search', `Search for ${q}`, true]], q);
  for (const q of ['example.com', 'EXAMPLE.COM', 'readme.md/x', 'https://readme.md']) assert.deepEqual(rows(q).length, 1, q);
  assert.deepEqual(rows('U.S.'), [['go', 'U.S.', true]], 'letters with dots: words');
});

test('palette: the rows down to the one chosen stay where they were as answers come late', () => {
  const ctx = { windowId: 1, tabId: 11, inNewTab: false };
  const trips = paletteState({ tabs: [tab(5, 3, 'Lisbon trip', 'https://trip.example'), tab(6, 4, 'Flights to Lisbon', 'https://fly.example')] });
  const at = (items: string[], extra: object = {}) => rankPalette({ ...trips, search: { query: 'lis', items } } as never, 'lis', { ...ctx, ...extra });
  const before = at([]);
  assert.deepEqual(before.slice(0, 3).map((r) => r.id), ['tab:5', 'go', 'tab:6']);
  const kept = before.slice(0, 3).map(search.keptRow);
  const late = at(['lisbon weather', 'lisbon tram', 'lisa'], { kept });
  assert.deepEqual(late.slice(0, 3).map((r) => r.id), before.slice(0, 3).map((r) => r.id), 'the chosen one third still');
  assert.deepEqual(late.slice(3, 6).map((r) => r.title), ['lisbon weather', 'lisbon tram', 'lisa'], 'the answer below');
  assert.equal(new Set(late.map((r) => r.id)).size, late.length, 'each once');
  // A suggestion chosen that the next answer doesn't have: still there, at its place, and run by its own words.
  const seen = at(['lisbon weather', 'lisbon tram']);
  const i = seen.findIndex((r) => r.title === 'lisbon tram');
  const next = at(['lisa'], { kept: seen.slice(0, i + 1).map(search.keptRow) });
  assert.equal(next[i].title, 'lisbon tram');
  assert.equal((next[i].action as { query: string }).query, 'lisbon tram');
  assert.equal(new Set(next.map((r) => r.id)).size, next.length);
});

test('no search engine of Margin\'s own, none guessed: the old settings are gone, also from saved settings', () => {
  assert.equal('searchEngine' in DEFAULT_SETTINGS, false);
  assert.equal('safariSearch' in DEFAULT_SETTINGS, false);
  const s = normalizeState({ settings: { searchEngine: 'https://duckduckgo.com/?q=%s', safariSearch: { id: 'duckduckgo', name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s&t=osx&ia=web', at: 1 }, archiveAfterHours: 3 } });
  assert.equal('searchEngine' in s.settings, false);
  assert.equal('safariSearch' in s.settings, false, 'the engine an older Margin guessed: dropped');
  assert.equal(s.settings.archiveAfterHours, 3);
});

test('which engine\'s site a URL is on, Safari\'s parameters or not (for diagnostics)', () => {
  const { searchEngineOf } = search;
  assert.equal(searchEngineOf('https://search.yahoo.com/search;_ylt=x?p=monkey'), 'Yahoo');
  assert.equal(searchEngineOf('https://www.google.com/search?q=x'), 'Google');
  assert.equal(searchEngineOf('https://example.com/search?q=x'), null);
  assert.equal(searchEngineOf('nope'), null);
});

test('what a page of search results was searched for: the query, as Arc names such a tab; none on any other page', () => {
  const { searchQueryOf } = search;
  assert.equal(searchQueryOf('https://www.google.com/search?client=safari&rls=en&q=hello+world&ie=UTF-8&oe=UTF-8'), 'hello world');
  assert.equal(searchQueryOf('https://www.google.co.uk/search?q=c%2B%2B%20%26%20more'), 'c++ & more');
  assert.equal(searchQueryOf('https://www.bing.com/search?q=margin&form=APMCS1&PC=APMC'), 'margin');
  assert.equal(searchQueryOf('https://duckduckgo.com/?q=%20spaced%20%20out%20&t=osx&ia=web'), 'spaced out', 'trimmed, one space between words');
  assert.equal(searchQueryOf('https://www.ecosia.org/search?q=trees&tts=st_asaf_macos'), 'trees');
  assert.equal(searchQueryOf('https://search.yahoo.com/search;_ylt=x?ei=utf-8&fr=aaplw&p=monkey'), 'monkey', "Yahoo's `p`");
  assert.equal(searchQueryOf('https://www.google.com/search?q=%20'), null, 'no words: none');
  assert.equal(searchQueryOf('https://www.google.com/maps?q=paris'), null, 'not a results page');
  assert.equal(searchQueryOf('https://duckduckgo.com/about?q=x'), null);
  assert.equal(searchQueryOf('https://example.com/search?q=x'), null);
  assert.equal(searchQueryOf('nope'), null);
  assert.equal(searchQueryOf(undefined), null);
});

test('a search the extension makes itself in Safari: Safari\'s default (Google); in Chrome, Chrome\'s engine', () => {
  assert.equal(searchUrl('hello world'), 'https://www.google.com/search?client=safari&rls=en&q=hello%20world&ie=UTF-8&oe=UTF-8');
  assert.equal(searchUrl('c++ & more'), 'https://www.google.com/search?client=safari&rls=en&q=c%2B%2B%20%26%20more&ie=UTF-8&oe=UTF-8');
  assert.equal(engineLabel({ search: 'app' }), 'Google');
  assert.equal(engineLabel({ search: 'browser' }), 'Chrome’s search engine');
});

// ---- fuzzy + palette --------------------------------------------------------


const { fuzzyScore, rankPalette } = search;

test('fuzzyScore: substring > word-start subsequence > scattered; misses are -Infinity', () => {
  const sub = fuzzyScore('hub', 'GitHub');
  const prefix = fuzzyScore('git', 'GitHub');
  const scattered = fuzzyScore('gthb', 'GitHub');
  assert.ok(prefix > sub, 'prefix beats inner substring');
  assert.ok(sub > scattered, 'substring beats subsequence');
  assert.ok(scattered > -Infinity);
  assert.equal(fuzzyScore('xyz', 'GitHub'), -Infinity);
  assert.equal(fuzzyScore('', 'anything'), 0);
});

// An open tab of window 1 at `index` (its id), the `order`th in the list; `active` only when the test says.
const tab = (id: number, order: number, title: string, url: string, space = 'personal', extra: Partial<PlainTab> = {}): PlainTab =>
  ({ id, index: id, order, url, title, lastActive: id, space, ...extra });
// A page of Personal's archive (the newest first in it).
const archived = (id: string, url: string, title: string, closedAt: number): ArchiveEntry =>
  ({ id, url, title, spaceId: 'personal', favIconUrl: '', closedAt });
// Personal and Work; Gmail and the tab in front in Personal, GitHub in Work; a pin; an archived page. `tabs` after
// them, `archive` before (newer).
function paletteState({ tabs = [], archive = [] }: { tabs?: PlainTab[], archive?: ArchiveEntry[] } = {}) {
  return plainState({
    spaces: [PERSONAL, { id: 'work', name: 'Work', emoji: '💼', color: '#00b894' }],
    tabs: [
      tab(1, 0, 'GitHub Pull Requests', 'https://github.com/pulls', 'work'),
      tab(2, 1, 'Gmail Inbox', 'https://mail.google.com'),
      tab(3, 2, 'Current page', 'https://current.example', 'personal', { active: true }),
      ...tabs,
    ],
    pins: [{ id: 'p1', spaceId: 'personal', url: 'https://calendar.example', title: 'Calendar', pos: 0 }],
    archive: [...archive, archived('a1', 'https://old.example', 'Old GitHub issue', 5)],
  });
}
// The palette's context: what a test leaves out is off (the view model gives every field).
type Ctx = Parameters<typeof rankPalette>[2];
const ctx = { windowId: 1, tabId: 3, inNewTab: false } as Ctx;
// The core's commands for a library (tests/fixtures/commands.json: margin-core library/commands.rs's own, its Rust test
// checks it): Home, Work and Play; `t-a` in front, its row 7.
const COMMANDS = JSON.parse(readFileSync(new URL('./fixtures/commands.json', import.meta.url), 'utf8'));
const withCommands = <T extends object>(s: T) => ({ ...s, commands: COMMANDS }) as T;

test('palette: searches tabs in all spaces, pins, archive; current space ranks first', () => {
  const s = paletteState();
  const ids = rankPalette(s, 'g', ctx).map((i) => i.id);
  assert.ok(ids.indexOf('tab:2') < ids.indexOf('tab:1'), 'Gmail (current space) above GitHub (other space)');
  const gh = rankPalette(s, 'github', ctx).map((i) => i.id);
  assert.deepEqual(gh.slice(0, 2), ['tab:1', 'go'], 'a tab whose title starts with it: the top hit, above "Search for"');
  assert.equal(gh.at(-1), 'archive:a1', 'archived tabs come last');
  assert.equal(rankPalette(s, 'calendar', ctx)[0].id, 'pin:p1');
});

test('palette: multi-token queries need every token', () => {
  const ids = rankPalette(paletteState(), 'git pull', ctx).map((i) => i.id);
  assert.deepEqual(ids.slice(0, 2), ['tab:1', 'go'], 'each word the start of one of its title\'s: the top hit');
  assert.ok(!ids.includes('archive:a1'));
});

test('palette: Margin\'s actions are the core\'s commands, searchable, none before anything is typed', () => {
  const s = withCommands(paletteState());
  const empty = rankPalette(s, '', ctx).map((i) => i.id);
  assert.ok(!empty.some((id) => id.startsWith('cmd:')), 'nothing typed: no commands (the Actions scope lists them)');
  assert.ok(!empty.includes('tab:3'), 'the current tab is not suggested');
  assert.equal(rankPalette(s, 'switch work', ctx)[0].id, 'cmd:focus-space:work', 'an alias, the space\'s name in it');
  assert.equal(rankPalette(s, 'focus play', ctx)[0].id, 'cmd:focus-space:play');
  assert.ok(!rankPalette(s, 'focus home', ctx).some((i) => i.id === 'cmd:focus-space:home'), 'the space shown: none (the core\'s)');
  assert.ok(!rankPalette(paletteState(), 'switch work', ctx).some((i) => i.kind === 'command'), 'no commands said (a state from before): none');
});

test('palette: a file\'s name is searched, with Open as the second row; a browser\'s own page says it can\'t be opened, and is never searched', () => {
  const s = { ...paletteState(), search: { query: 'node.js', items: ['node.js download'], engine: null } };
  const rows = rankPalette(s, 'node.js', ctx);
  assert.deepEqual(rows.slice(0, 3).map((r) => [r.id, r.title]), [['go', 'node.js'], ['go-open', 'Open node.js'], ['suggest:0', 'node.js download']]);
  assert.deepEqual(rows[1].action, { type: 'newTab', windowId: 1, url: 'https://node.js' });
  assert.ok(!rankPalette(s, 'node.js tutorial', ctx).some((r) => r.id === 'go-open'));
  const own = rankPalette(s, 'chrome://extensions', ctx);
  assert.deepEqual(own.map((r) => [r.title, r.disabled, r.action.run]), [['Margin can’t open a browser’s own pages', true, []]]);
});

test('palette: URLs open first; in the new tab they navigate in place', () => {
  const s = paletteState();
  const [first] = rankPalette(s, 'example.com', ctx);
  assert.deepEqual(first.action, { type: 'newTab', windowId: 1, url: 'https://example.com' });
  const [inNewTab] = rankPalette(s, 'example.com', { ...ctx, inNewTab: true });
  assert.deepEqual(inNewTab.action, { local: 'navigate', url: 'https://example.com' });
});

test('palette: Settings and View Archive are the core\'s commands, their steps the UI\'s actions', () => {
  const s = withCommands(paletteState());
  assert.deepEqual(rankPalette(s, 'settings', ctx)[0].action, { run: [{ name: 'settings.open', arg: undefined }] });
  assert.deepEqual(rankPalette(s, 'margin://settings', ctx).map((i) => i.id), ['cmd:settings']);
  assert.deepEqual(rankPalette(s, 'view archive', ctx)[0].action, { run: [{ name: 'library.section', arg: 'archive' }, { name: 'library.open', arg: undefined }] });
});

test('Settings: the core\'s command, first for its name and for its internal address', () => {
  const s = withCommands(defaultState());
  const context = { windowId: 1, tabId: null, inNewTab: false };
  for (const query of ['settings', 'margin://settings', 'MARGIN://SETTINGS/']) {
    const first = search.rankPalette(s, query, context)[0];
    assert.equal(first.title, 'Settings');
    assert.deepEqual(first.action, { run: [{ name: 'settings.open', arg: undefined }] });
  }
});

test('Settings open in another space: not offered, the command opening this space\'s first; this space\'s own still offered', () => {
  const elsewhere = withCommands(paletteState({ tabs: [tab(20, 3, 'Settings', 'margin://settings', 'work')] }));
  const rows = rankPalette(elsewhere, 'settings', ctx);
  assert.ok(!rows.some((r) => r.id === 'tab:20'), 'Work\'s Settings tab: never a row, it would take you to Work');
  assert.equal(rows[0].id, 'cmd:settings');
  const kept = withCommands({ ...paletteState(), keptTabs: { k1: { id: 'k1', url: 'margin://settings', title: 'Settings', spaceId: 'work', lastActive: 9 } } } as any);
  assert.ok(!rankPalette(kept, 'settings', ctx).some((r) => r.id === 'tab:k1'), 'nor one kept there, not open');
  const brief = withCommands(paletteState({ tabs: [tab(22, 3, 'Brief', 'margin://brief', 'work'), tab(23, 3, 'Brief', 'margin://brief', 'personal')] }));
  assert.deepEqual(rankPalette(brief, 'brief', ctx).map((r) => r.id).filter((id) => id.startsWith('tab:')), ['tab:23'], 'a space\'s Brief: its own only');
  const here = withCommands(paletteState({ tabs: [tab(21, 3, 'Settings', 'margin://settings', 'personal')] }));
  assert.ok(rankPalette(here, 'settings', ctx).some((r) => r.id === 'tab:21'), 'this space\'s own Settings tab: offered');
});

// The palette's search (DECISIONS.md "The palette's search: the engine from macOS, its suggestions").
test('palette: past searches never crowd the top; "Search for" first, then the engine\'s suggestions', () => {
  const s = paletteState({
    tabs: [tab(9, 3, 'hello there - Google Search', 'https://www.google.com/search?q=hello+there')],
    archive: ['hello', 'hello world', 'hello kitty'].map((q, i) => archived(`g${i}`, `https://www.google.com/search?client=safari&rls=en&q=${encodeURIComponent(q)}&ie=UTF-8&oe=UTF-8`, `${q} - Google Search`, 10 + i)).reverse(),
  });
  const withSearch = { ...s, search: { query: 'hello', items: ['hello neighbor', 'Hello', 'hello song'], engine: { id: 'duckduckgo', name: 'DuckDuckGo' } } };
  const rows = rankPalette(withSearch as typeof s, 'hello', ctx);
  assert.deepEqual(rows.map((r) => r.id), ['go', 'suggest:0', 'suggest:1', 'tab:9'], 'the old search pages archived aren\'t offered; an open one comes after');
  assert.deepEqual([rows[0].title, rows[0].detail, rows[0].badge], ['hello', '', ''], 'the search: what\'s typed alone, as Arc\'s');
  assert.deepEqual(rows.slice(1, 3).map((r) => [r.kind, r.title, r.search]), [['suggestion', 'hello neighbor', true], ['suggestion', 'hello song', true]], 'never the typed text itself');
  assert.deepEqual(rows[1].action, { type: 'search', query: 'hello neighbor', windowId: 1 });
  assert.deepEqual(rankPalette(withSearch as typeof s, 'hello', { ...ctx, inNewTab: true })[1].action, { local: 'search', query: 'hello neighbor' });
});

test('palette: suggestions for what was typed a moment ago, while still the start of them; none for an address', () => {
  const s = { ...paletteState(), search: { query: 'wea', items: ['weather', 'weather nyc', 'wealth'], engine: null } };
  const ids = (q: string) => rankPalette(s as ReturnType<typeof paletteState>, q, ctx).filter((r) => r.kind === 'suggestion').map((r) => r.title);
  assert.deepEqual(ids('wea'), ['weather', 'weather nyc', 'wealth']);
  assert.deepEqual(ids('weat'), ['weather', 'weather nyc'], 'typed on: the ones it still starts');
  assert.deepEqual(ids('we'), [], 'typed back: not this query\'s');
  assert.deepEqual(ids('weather.com'), [], 'an address: none');
  const many = { ...s, search: { query: 'a', items: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], engine: null } };
  assert.equal(rankPalette(many as ReturnType<typeof paletteState>, 'a', ctx).filter((r) => r.kind === 'suggestion').length, 4, 'at most four');
});

test('palette: a top hit: a title or site typed from its start, an app, a command; never a search page', () => {
  const s = paletteState();
  assert.equal(rankPalette(s, 'gmail', ctx)[0].id, 'tab:2', 'its title');
  assert.equal(rankPalette(s, 'mail.goo', ctx)[0].id, 'go', 'an address typed: "Open" first');
  assert.equal(rankPalette(s, 'calen', ctx)[0].id, 'pin:p1', 'a pin');
  assert.equal(rankPalette(withCommands(s), 'switch work', ctx)[0].id, 'cmd:focus-space:work', 'a command, by its words');
  assert.equal(rankPalette(s, 'g', ctx)[0].id, 'go', 'one letter: no top hit');
  assert.equal(rankPalette(s, 'pull', ctx)[0].id, 'go', 'one word, inside a title: "Search for" first');
  assert.equal(rankPalette(s, 'pull inbox', ctx)[0].id, 'go', 'words of two titles: no top hit');
  assert.equal(rankPalette(s, 'gmail inb', ctx)[0].id, 'tab:2', 'each word a word\'s start of its title');
  const searched = paletteState({ tabs: [tab(8, 3, 'docs at DuckDuckGo', 'https://duckduckgo.com/?q=docs&t=osx')] });
  assert.equal(rankPalette(searched, 'docs', ctx)[0].id, 'go');
  // At most six of the person's own rows, three archived.
  const full = paletteState({
    tabs: Array.from({ length: 12 }, (_, i) => tab(100 + i, 3 + i, `Note ${i}`, `https://n${i}.example`)),
    archive: Array.from({ length: 6 }, (_, i) => archived(`n${i}`, `https://old${i}.example`, `Note old ${i}`, i)).reverse(),
  });
  const rows = rankPalette(full, 'note', ctx);
  assert.equal(rows.filter((r) => r.kind === 'tab').length, 6);
  assert.equal(rows.filter((r) => r.kind === 'archive').length, 3);
});

test('Safari\'s engines: the same search addresses as Margin.app\'s core (tests/fixtures/search-engines.json)', async () => {
  const { readFileSync } = await import('node:fs');
  const v = JSON.parse(readFileSync(new URL('./fixtures/search-engines.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.entries(search.SAFARI_ENGINES).map(([id, e]) => [id, e.template(v.engines.find((x: { id: string }) => x.id === id).host)]), v.engines.map((e: { id: string, search: string }) => [e.id, e.search]));
  // The ones Settings' "Search with" offers besides them, and all of them by name, Safari's first.
  const more: { id: string, name: string, search: string }[] = v.more;
  assert.deepEqual(Object.entries(search.MORE_ENGINES).map(([id, e]) => [id, e.name, e.template(new URL(more.find((x) => x.id === id)!.search).host)]), more.map((e) => [e.id, e.name, e.search]));
  assert.deepEqual(search.SEARCH_WITH.map((e) => e.id), [...v.engines, ...more].map((e: { id: string }) => e.id));
  assert.equal(search.searchQueryOf('https://search.brave.com/search?q=quiet+city&source=web'), 'quiet city', 'its results pages known as searches');
});
