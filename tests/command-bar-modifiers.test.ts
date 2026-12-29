// The command bar's ⏎ with modifiers (docs/ARC-COMMAND-BAR.md "Step 8", seen on Arc 1.174.3 on 2026-12-05): which keys
// open a row how (extension/shared/palette-ways.ts), and each way's request from each kind of row (ui/actions.ts
// paletteWayRequest). The core's side (newTab's `background` and `split`, search passing them on) is margin-core's
// tests (library/actions_tests.rs, session/routing_tests.rs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paletteWay, rowPage } from '../extension/shared/palette-ways.ts';
import { requestFor } from '../app/shared/ui/actions.ts';
import { paletteItems } from '../app/shared/ui/view-model.ts';
import { opensNewTab } from '../extension/shared/switching.ts';
import { smallState, W } from './ui/fixtures.ts';

const keys = (s: string) => ({ metaKey: s.includes('⌘'), ctrlKey: s.includes('⌃'), altKey: s.includes('⌥'), shiftKey: s.includes('⇧') });

test('the keys: Arc\'s ⏎, ⇧⏎ plain; ⌥⏎ (⇧ too) a split; ⌘⏎ behind; ⌥⌘⏎ the card; ⇧⌘⏎ a private window; ⌃ nothing', () => {
  const mac: [string, string][] = [
    ['', 'plain'], ['⇧', 'plain'], ['⌥', 'split'], ['⌥⇧', 'split'], ['⌘', 'background'], ['⌥⌘', 'card'],
    ['⇧⌘', 'private'], ['⌥⇧⌘', 'none'], ['⌃⇧⌘', 'none'], ['⌃', 'none'], ['⌃⌥', 'none'], ['⌃⌘', 'none'], ['⌃⇧', 'none'],
  ];
  for (const [held, way] of mac) assert.equal(paletteWay(keys(held), 'mac'), way, `the Mac: ${held || 'nothing'}⏎`);
  // (Windows: Ctrl is ⌘, the Windows key (⌘'s flag in a browser there) nothing.)
  const win: [string, string][] = [['', 'plain'], ['⌃', 'background'], ['⌃⌥', 'card'], ['⌥', 'split'], ['⌃⇧', 'none'], ['⌘', 'none']];
  for (const os of ['win', 'windows']) for (const [held, way] of win) assert.equal(paletteWay(keys(held), os), way, `${os}: ${held || 'nothing'}`);
  assert.equal(paletteWay(null, 'mac'), 'plain', 'no event: plain');
  assert.equal(paletteWay(keys('⌘'), undefined), 'background', 'no OS said: the Mac\'s');
});

test('the page\'s address edited (⌘L): ⏎ there in its own tab; ⇧⏎, ⌥⏎, ⌥⇧⏎ a new tab in front; ⌘⏎ and ⌥⌘⏎ as in ⌘T\'s bar', () => {
  const held: [string, string][] = [['', 'plain'], ['⇧', 'tab'], ['⌥', 'tab'], ['⌥⇧', 'tab'], ['⌘', 'background'], ['⌥⌘', 'card'], ['⇧⌘', 'private'], ['⌃', 'none']];
  for (const [keysHeld, way] of held) assert.equal(paletteWay(keys(keysHeld), 'mac', true), way, `${keysHeld || 'nothing'}⏎`);
  const state = { ...smallState(), history: { query: 'old', rows: [{ url: 'https://past.example/old', title: 'Old notes', key: 'hist:00000000000000a1', visits: 3, last: Date.now(), searchPage: false }] } } as any;
  const rows = (query: string, inPlace: number | null = 13) => paletteItems(state, { windowId: W, tabId: 13, palette: { open: true, query, inPlace } } as any, { browser: 'safari', os: 'mac', features: { history: true } } as any);
  const run = (row: any, way: any) => requestFor('palette.run', row?.id, { state, ui: { windowId: W, tabId: 13 }, row, way });
  const row = (query: string, id: string) => rows(query).find((i) => i.id === id || i.id.startsWith(id));
  // What's typed, a search, a page of the history: the tab in front goes there.
  const go = row('example.org', 'go');
  assert.deepEqual(run(go, 'plain'), { kind: 'send', type: 'navigateTab', payload: { tabId: 13, windowId: W, url: 'https://example.org' } });
  assert.deepEqual(run(row('cats and dogs', 'go'), 'plain'), { kind: 'send', type: 'navigateTab', payload: { tabId: 13, windowId: W, query: 'cats and dogs' } });
  assert.deepEqual(run(rows('old').find((i) => i.kind === 'history'), 'plain'), { kind: 'send', type: 'navigateTab', payload: { tabId: 13, windowId: W, url: 'https://past.example/old' } });
  // …or a new tab has it, in front, behind or as the card, the page kept.
  assert.deepEqual(run(go, 'tab'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://example.org' } });
  assert.deepEqual(run(row('cats and dogs', 'go'), 'tab'), { kind: 'send', type: 'search', payload: { windowId: W, query: 'cats and dogs' } });
  assert.deepEqual(run(go, 'background'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://example.org', background: true } });
  assert.deepEqual(run(go, 'card'), { kind: 'local', name: 'palette.card', arg: { url: 'https://example.org' } });
  // An open tab: switched to, as ever. The page's own row: none, its address is in the field.
  const other = rows('mail').find((i) => i.id === 'tab:12');
  assert.deepEqual(run(other, 'plain'), { kind: 'send', type: 'activateTab', payload: { tabId: 12 } });
  assert.deepEqual(run(other, 'tab'), { kind: 'send', type: 'activateTab', payload: { tabId: 12 } });
  assert.ok(!rows('docs').some((i) => i.id === 'tab:13') && rows('docs', null).some((i) => i.id === 'tab:13'));
});

test('a row\'s page: an address or a search, a tab\'s, a pin\'s, an archived or past page\'s; never an app, a command, Margin\'s own page', () => {
  assert.deepEqual(rowPage({ action: { type: 'newTab', url: 'https://a.example/' } }), { url: 'https://a.example/' });
  assert.deepEqual(rowPage({ action: { local: 'navigate', url: 'https://a.example/' } }), { url: 'https://a.example/' });
  assert.deepEqual(rowPage({ action: { type: 'search', query: ' cats ' } }), { query: 'cats' });
  assert.deepEqual(rowPage({ action: { local: 'search', query: 'cats' } }), { query: 'cats' });
  assert.deepEqual(rowPage({ url: 'https://t.example/', action: { type: 'activateTab', tabId: 3 } }), { url: 'https://t.example/' });
  assert.deepEqual(rowPage({ url: 'https://p.example/', action: { type: 'openPin', pinId: 'p' } }), { url: 'https://p.example/' });
  assert.deepEqual(rowPage({ url: 'https://g.example/', action: { type: 'restoreArchive', archiveId: 'a' } }), { url: 'https://g.example/' });
  assert.equal(rowPage({ url: 'margin://settings', action: { type: 'activateTab', tabId: 3 } }), null);
  assert.equal(rowPage({ url: 'app://com.apple.Notes', action: { type: 'activateTab', tabId: 3 } }), null);
  assert.equal(rowPage({ action: { perform: 'app.open', arg: { bundleId: 'com.apple.Notes' } } }), null);
  assert.equal(rowPage({ action: { run: [{ name: 'sidebar.toggle' }] } }), null);
  assert.equal(rowPage({ action: { type: 'search', query: '  ' } }), null);
  assert.equal(rowPage(null), null);
});

test('each way\'s request, from each kind of row', () => {
  const state = smallState() as any;
  const pui = { windowId: W, tabId: 13, palette: { open: true, query: '' } };
  const rows = (query: string) => paletteItems(state, { ...pui, palette: { open: true, query } }, {});
  const run = (row: any, way: any, front: number | null = 13, st: any = state) => requestFor('palette.run', row?.id, { state: st, ui: { windowId: W, tabId: front }, row, way });
  const tab12 = rows('').find((i) => i.id === 'tab:12');
  // (The tab in front isn't offered with nothing typed: its row as the bar makes it.)
  const tab13 = { id: 'tab:13', kind: 'tab', url: 'https://docs.example/x', action: { type: 'activateTab', tabId: 13 } };
  // A tab's row: into the split (Arc moves an open tab in); the tab in front: as ⏎ alone.
  assert.deepEqual(run(tab12, 'split'), { kind: 'send', type: 'addToSplit', payload: { tabId: 12, windowId: W } });
  assert.deepEqual(run(tab13, 'split'), { kind: 'send', type: 'activateTab', payload: { tabId: 13 } }, 'the tab in front: switched to, as ⏎');
  // …behind, or in the card: its page (Arc's ⌘⏎ on a Switch to Tab row opens the page again behind).
  assert.deepEqual(run(tab12, 'background'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://mail.example/', background: true } });
  assert.deepEqual(run(tab12, 'card'), { kind: 'local', name: 'palette.card', arg: { url: 'https://mail.example/' } });
  assert.deepEqual(run(tab12, 'none'), { kind: 'none', reason: 'palette.run: nothing for these keys' });
  // An address typed: a new item in the split, behind, or the card.
  const go = rows('example.org').find((i) => i.id === 'go');
  assert.deepEqual(run(go, 'split'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://example.org', split: true } });
  assert.deepEqual(run(go, 'background'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://example.org', background: true } });
  assert.deepEqual(run(go, 'card'), { kind: 'local', name: 'palette.card', arg: { url: 'https://example.org' } });
  assert.deepEqual(run(go, 'plain'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://example.org' } });
  // A search: the session's search with the flag (its address from the engine), or the card's own search.
  const search = rows('cats and dogs').find((i) => i.id === 'go');
  assert.deepEqual(run(search, 'split'), { kind: 'send', type: 'search', payload: { windowId: W, query: 'cats and dogs', split: true } });
  assert.deepEqual(run(search, 'background'), { kind: 'send', type: 'search', payload: { windowId: W, query: 'cats and dogs', background: true } });
  assert.deepEqual(run(search, 'card'), { kind: 'local', name: 'palette.card', arg: { query: 'cats and dogs' } });
  // A pin: its own tab into the split when it has one (open in this window, or kept), else its page as a new item.
  // (One open is offered as its tab's row: the pin's own row, as the bar makes it for one that isn't.)
  const pinA = { id: 'pin:pa', kind: 'pin', url: 'https://news.example/a', action: { type: 'openPin', pinId: 'pa', windowId: W } };
  const pinD = rows('').find((i) => i.id === 'pin:pd');
  const bound = { ...state, tabs: { ...state.tabs, 11: { ...state.tabs[11], pinnedBy: 'pa' } } };
  assert.deepEqual(run(pinA, 'split', 13, bound), { kind: 'send', type: 'addToSplit', payload: { tabId: 11, windowId: W } });
  const kept = { ...state, keptTabs: { 't-cal': { id: 't-cal', url: 'https://cal.example/', title: 'Calendar', spaceId: 'home', pinnedBy: 'pd' } } };
  assert.deepEqual(run(pinD, 'split', 13, kept), { kind: 'send', type: 'addToSplit', payload: { tabId: 't-cal', windowId: W } });
  assert.deepEqual(run(pinD, 'split'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://cal.example/', split: true } });
  // A favorite: the same.
  const withFavorite = { ...state, favorites: [{ id: 'fv', scope: 'global', url: 'https://draw.example/', title: 'Draw' }] };
  const fav = paletteItems(withFavorite, { ...pui, palette: { open: true, query: 'draw' } }, {}).find((i) => i.id === 'fav:fv');
  assert.deepEqual(run(fav, 'plain', 13, withFavorite), { kind: 'send', type: 'openFavorite', payload: { favoriteId: 'fv', windowId: W } });
  assert.deepEqual(run(fav, 'split', 13, withFavorite), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://draw.example/', split: true } });
  assert.deepEqual(run(fav, 'background', 13, withFavorite), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://draw.example/', background: true } });
  const favOpen = { ...withFavorite, keptTabs: { 't-draw': { id: 't-draw', url: 'https://draw.example/board', title: 'A board', spaceId: 'work', favoriteId: 'fv' } } };
  assert.deepEqual(run(fav, 'split', 13, favOpen), { kind: 'send', type: 'addToSplit', payload: { tabId: 't-draw', windowId: W } });
  // An archived page: its page (not restored in its place).
  const gone = rows('gone page').find((i) => i.id === 'archive:ar1');
  assert.deepEqual(run(gone, 'background'), { kind: 'send', type: 'newTab', payload: { windowId: W, url: 'https://gone.example/', background: true } });
  // A row of no page (a command, an app): as ⏎ alone, whatever the keys (but the keys that open nothing).
  const command = { id: 'cmd:toggle-sidebar', action: { run: [{ name: 'sidebar.toggle' }] } };
  assert.deepEqual(run(command, 'background'), { kind: 'local', name: 'palette.command', arg: [{ name: 'sidebar.toggle' }] });
  const app = { id: 'app:com.apple.Notes', action: { perform: 'app.open', arg: { bundleId: 'com.apple.Notes', name: 'Notes' } } };
  assert.deepEqual(run(app, 'card'), { kind: 'host', name: 'app.open', arg: { bundleId: 'com.apple.Notes', name: 'Notes' } });
  assert.equal(run(app, 'none').kind, 'none');
});

test('behind or into a split: no new tab comes to the front, so no switch is drawn for one', () => {
  assert.equal(opensNewTab('newTab', { url: 'https://a.example/' }), true);
  assert.equal(opensNewTab('search', { query: 'a' }), true);
  for (const flag of [{ background: true }, { split: true }]) {
    assert.equal(opensNewTab('newTab', { url: 'https://a.example/', ...flag }), false, JSON.stringify(flag));
    assert.equal(opensNewTab('search', { query: 'a', ...flag }), false, JSON.stringify(flag));
  }
});
