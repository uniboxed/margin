// The palette's search suggestions in Margin.app's own window (ui/host-app.ts `suggest`, the `suggestions` push; the
// core's rules: core/session/suggest.rs): asked as the palette is typed in, kept as the state's `search`, drawn as
// search rows (shared/search.ts rankPalette), and a push for an older query dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppHost, suggestionsOf } from '../app/shared/ui/host-app.ts';
import { buildViewModel, type UiState } from '../app/shared/ui/view-model.ts';
import { categoryOf, saveField, settingsFields } from '../app/shared/ui/settings-form.ts';
import { rankPalette } from '../extension/shared/search.ts';
import { indexedHomepage } from '../extension/shared/websites.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { smallState, W } from './ui/fixtures.ts';
import type { State } from '../types/margin.d.ts';
import { tick } from './support/wait.ts';
import { MAC } from './support/app-platform.ts';

const ENGINE = { id: 'duckduckgo', name: 'DuckDuckGo' };

function appHost(answer: (payload: Record<string, any>) => unknown, appWindow = true) {
  const posts: Record<string, any>[] = [];
  const post = async (op: string, body: Record<string, any> = {}) => {
    posts.push({ op, ...body });
    return op === 'send' && body.type === 'search.suggest' ? JSON.stringify(answer(body.payload)) : null;
  };
  const stored = toStorage(smallState(), ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'safari-web-extension://margin', since: 1, synced: true });
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: MAC, state: stored, windows: [], theme: null, ...(appWindow ? { host: 'app-window' } : {}) };
  return { host: createAppHost({ hello, post, frame: (cb) => cb() }), posts };
}

test('the app host: each change typed asks the app; a known answer is drawn at once, a fetched one when pushed', async () => {
  const { host, posts } = appHost((p) => (p.query === 'we' ? { ok: true, result: { engine: ENGINE, on: true, query: 'we', items: ['web', 'weather'] } } : { ok: true, result: { engine: ENGINE, on: true } }));
  const drawn: any[] = [];
  host.onState((s) => drawn.push(s));
  host.suggest!('we');
  await tick();
  assert.deepEqual(posts.at(-1), { op: 'send', type: 'search.suggest', payload: { query: 'we', windowId: W } });
  assert.deepEqual(host.getState()!.search, { query: 'we', items: ['web', 'weather'], engine: ENGINE });
  assert.equal(drawn.length, 1);
  // Asked of the engine: nothing new drawn until the push; an older query's push dropped, this one's drawn.
  host.suggest!('weat');
  await tick();
  assert.equal(drawn.length, 1, 'the engine kept, nothing else changed');
  host.receive({ type: 'suggestions', query: 'we', items: ['old'], engine: ENGINE });
  assert.equal(drawn.length, 1, 'not what is typed now');
  host.receive({ type: 'suggestions', query: 'WEAT', items: ['weather', 'weather nyc', 7, 'x'.repeat(201), 'a\u0007b'], engine: ENGINE });
  assert.deepEqual(host.getState()!.search, { query: 'WEAT', items: ['weather', 'weather nyc'], engine: ENGINE }, 'checked: strings only, short, no control characters');
  // Its rows: "Search for" first (the engine's name), the suggestions after it as searches.
  const vm = buildViewModel({ state: host.getState() as State, now: 0, ui: { windowId: W, mode: 'fullscreen', palette: { open: true, query: 'weat', selected: 0 } } as UiState, platform: { browser: 'safari', os: 'mac' } }, null);
  assert.deepEqual(vm.palette.rows.slice(0, 3).map((r) => [r.kind, r.title, r.subtitle, r.isSearch]), [
    ['go', 'weat', '', true], ['suggestion', 'weather', '', true], ['suggestion', 'weather nyc', '', true],
  ]);
});

test('the app host: nothing asked outside Margin\'s own window; a bad answer ignored', async () => {
  const over = appHost(() => ({ ok: true, result: { items: ['x'] } }), false);
  over.host.suggest!('a');
  await tick();
  assert.equal(over.posts.length, 0);
  const bad = appHost(() => ({ ok: false, error: 'no' }));
  bad.host.suggest!('a');
  await tick();
  assert.equal(bad.host.getState()!.search, undefined);
  assert.equal(suggestionsOf(null), null);
  assert.equal(suggestionsOf({ query: 1, items: [] }), null);
  assert.deepEqual(suggestionsOf({ query: 'a', items: ['b'], engine: { id: 'Bad Id', name: 'x' } }), { query: 'a', items: ['b'], engine: null });
});

test('Settings: the suggestions switch in Margin.app\'s window, on unless turned off; the engine searches use, Safari\'s or the one chosen', () => {
  const field = (settings: any, features: any) => settingsFields(settings, features).find((f) => f.id === 'searchSuggestions');
  assert.equal(field({}, { appSearch: true })!.checked, true);
  assert.equal(field({ searchSuggestions: false }, { appSearch: true })!.checked, false);
  assert.equal(field({}, {}), undefined, 'not over a browser');
  const engine = (features: any) => settingsFields({}, features).find((f) => f.id === 'engine')!.label;
  assert.match(engine({ search: 'browser' }), /Chrome/);
  assert.equal(engine({}), 'Searches use Google.');
  // Margin.app's: a choice, Safari's unless another is named (the core's list: tests/fixtures/search-engines.json).
  const choice = (settings: any, os = 'mac') => settingsFields(settings, { appSearch: true }, { os }).find((f) => f.id === 'searchWith')!;
  assert.ok(!settingsFields({}, { appSearch: true }).some((f) => f.id === 'engine'), 'one word on it, not two');
  assert.ok(!settingsFields({}, {}).some((f) => f.id === 'searchWith'), 'not over a browser');
  assert.deepEqual(choice({}).options.map((o) => o.label), ['Same as Safari', 'Google', 'Bing', 'DuckDuckGo', 'Ecosia', 'Yahoo', 'Brave Search']);
  assert.deepEqual([choice({}).value, choice({ searchWith: 'brave' }).value, choice({ searchWith: 'nobody' }).value], ['safari', 'brave', 'safari']);
  assert.match(choice({}).help!, /Safari › Settings › Search/);
  assert.equal(choice({}, 'win').options[0].label, 'Automatic');
  assert.doesNotMatch(choice({}, 'win').help!, /Safari/);
  assert.deepEqual((saveField(choice({}), 'brave', {}) as any).payload.patch, { searchWith: 'brave' });
  assert.deepEqual((saveField(choice({ searchWith: 'brave' }), 'safari', { searchWith: 'brave' }) as any).payload.patch, { searchWith: 'safari' });
  assert.equal(categoryOf('searchWith'), 'browsing');
});

test('a directory match uses the existing request, stays below personal results, and survives an engine push', async () => {
  const { host, posts } = appHost(() => ({ ok: true, result: { on: true, engine: ENGINE, website: 'www.tesla.com' } }));
  const rows = (query: string) => buildViewModel({ state: host.getState() as State, now: 0,
    ui: { windowId: W, mode: 'fullscreen', palette: { open: true, query } }, platform: { browser: 'safari', os: 'mac' } }).palette.rows;
  const websites = (q: string) => rows(q).filter((r) => r.badge === 'Website');
  host.suggest!('Tesla');
  await tick();
  assert.deepEqual(posts, [{ op: 'send', type: 'search.suggest', payload: { query: 'Tesla', windowId: W } }]);
  assert.equal(rows('Tesla')[0].isSearch, true);
  assert.deepEqual(websites('Tesla').map((r) => [r.title, r.completion, r.isOpen]), [['www.tesla.com', '.com', true]]);
  assert.deepEqual(websites('teslas'), [], 'previous answer is ineligible even before the next one arrives');
  const before = rows('Tesla').map((r) => r.id);
  const items = ['tesla car', 'tesla stock', 'tesla news', 'tesla model 3'];
  host.receive({ type: 'suggestions', query: 'tesla', engine: ENGINE, items, website: 'tesla.net' });
  const titles = rows('Tesla').map((r) => r.title);
  const at = titles.indexOf('www.tesla.com');
  assert.ok(at > 0 && at < 5, 'the directory result is still visible without scrolling');
  assert.deepEqual(rows('Tesla').slice(0, at + 1).map((r) => r.id), before.slice(0, at + 1), 'the push does not move the website');
  assert.deepEqual(rows('Tesla').filter((r) => r.kind === 'suggestion').map((r) => r.title), items);
  assert.ok(titles.includes('News (pinned)') && titles.indexOf('News (pinned)') < titles.indexOf('www.tesla.com'), 'the tab stays ahead');
  assert.deepEqual(websites('Tesla').map((r) => r.title), ['www.tesla.com']);
  assert.deepEqual(websites('tesla car'), []);
});

test('only a checked, current directory answer supplies a website, independent of online suggestions', async () => {
  const { host } = appHost(({ query }) => ({ ok: true, result: { on: false, items: [], website: query === 'mit' ? 'www.mit.edu' : 'jupyter.org' } }));
  const sites = (q: string) => rankPalette(host.getState() as State, q, { windowId: W, tabId: 13, inNewTab: false })
    .filter((r) => r.badge === 'Website');
  host.suggest!('mit');
  host.suggest!('jupyter');
  await tick();
  assert.deepEqual(sites('mit'), []);
  assert.deepEqual(sites('jupyter').map((r) => r.action), [{ type: 'newTab', windowId: W, url: 'https://jupyter.org/' }]);
  host.suggest!('othername');
  await tick();
  assert.deepEqual(sites('othername'), []);
  assert.deepEqual(sites('jupyter'), []);
  host.receive({ type: 'suggestions', query: 'othername', engine: ENGINE, items: ['othername.com'], website: 'othername.com' });
  assert.deepEqual(sites('othername'), [], 'a push cannot inject a destination');
  for (const value of ['mit.net/path', 'mit.edu@other.com', 'mit.edu:90', 'mit.edu#abc', 'mit.other.example',
    'https://mit.edu', 'mit.edu?x', 'unrelated.org', 'www.mit.edu.', 'mit.edu\n', 123, null]) {
    assert.equal(indexedHomepage('mit', value), undefined, String(value));
  }
  assert.equal(indexedHomepage('example', 'www.example.co.uk'), 'www.example.co.uk');
  assert.equal(indexedHomepage('github', 'github.org'), undefined, 'curated names win');
});

test('a short site-search prefix offers one familiar home, with no arbitrary directory prefix matches', () => {
  const state = smallState() as unknown as State;
  const context = { windowId: W, tabId: 13, inNewTab: false };
  for (const q of ['git', 'jupyt', 'gith issues', 'https://github.com', 'gith.']) {
    assert.equal(rankPalette(state, q, context).some((r) => r.badge === 'Website'), false);
  }
  const rows = rankPalette(state, 'Gith', context);
  assert.ok(rows[0].id === 'go');
  assert.deepEqual(rows.filter((r) => r.badge === 'Website').map((r) => r.title), ['github.com']);
  assert.deepEqual(rankPalette(state, 'gith', { ...context, site: 'github' }).map((r) => r.id), ['site-go']);
});

test('a familiar prefix keeps its destination through the directory reply, distinct from typing a URL', () => {
  const context = { windowId: W, tabId: 13, inNewTab: false };
  const sites = (query: string, website?: string) => rankPalette(
    { ...smallState(), search: { query, website, items: [] } } as unknown as State, query, context,
  ).filter((r) => r.badge === 'Website').map((r) => r.url);
  assert.deepEqual(sites('yout'), ['https://youtube.com/']);
  assert.deepEqual(sites('Yout', 'yout.com'), ['https://youtube.com/']);
  assert.deepEqual(sites('yout.com'), []);
  assert.deepEqual(sites('Insta'), ['https://instagram.com/']);
  assert.deepEqual(sites('netfl'), ['https://netflix.com/']);
  assert.deepEqual(sites('audi', 'www.audi.com'), ['https://www.audi.com/']);
  assert.deepEqual(sites('jupyt', 'jupyter.org'), [], 'the full directory still requires the exact label');
});

test('a website is not repeated as a search for the same homepage, distinct engine terms keep their own actions', () => {
  const context = { windowId: W, tabId: 13, inNewTab: false };
  for (const items of [
    ['github.com', 'https://WWW.GITHUB.com/', 'github.com login', 'github.com/pulls'],
    ['www.github.com', 'Github.com/', 'docs.github.com', 'github.com/?tab=projects'],
  ]) {
    const state = { ...smallState(), search: { query: 'github', items } } as unknown as State;
    const rows = rankPalette(state, 'github', context);
    assert.deepEqual(rows.filter((r) => r.badge === 'Website').map((r) => r.url), ['https://github.com/']);
    assert.deepEqual(rows.filter((r) => r.kind === 'suggestion').map((r) => r.action),
      items.slice(2).map(query => ({ type: 'search', query, windowId: W })));
  }
});
