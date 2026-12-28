// The command bar's ranking (docs/ARC-COMMAND-BAR.md step 6): the page's ranker (extension/shared/ranking.ts) is
// margin-core's rule (library/ranking.rs). The core writes and checks tests/fixtures/ranking.json (its weights and its
// answer for every case); here every case runs through the TypeScript and must come out the same: the same rows, in
// the same order, with the same scores, and the same weights. So the two can't drift: either changed alone fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WEIGHTS, rankCandidates, learnedOf, typedText, type RankInput } from '../extension/shared/ranking.ts';
import { tick } from './support/wait.ts';

const VECTORS = JSON.parse(readFileSync(new URL('./fixtures/ranking.json', import.meta.url), 'utf8'));

test('the weights are the core\'s', () => {
  assert.deepEqual({ ...WEIGHTS }, VECTORS.weights);
});

test('every case of the core\'s vectors: the same rows, in the same order, with the same scores', () => {
  assert.ok(VECTORS.cases.length >= 30, 'the vectors read');
  for (const c of VECTORS.cases) {
    const got = rankCandidates(c.input as RankInput);
    assert.deepEqual(got.map((r) => r.key), c.expect.map((r: { key: string }) => r.key), c.about);
    got.forEach((r, i) => {
      const want = c.expect[i].score;
      if (want === undefined) assert.equal(r.score, undefined, `${c.about}: ${r.key} has no score`);
      else assert.ok(Math.abs((r.score as number) - want) < 1e-9, `${c.about}: ${r.key} ${r.score} ≠ ${want}`);
    });
  }
});

test('what\'s typed as both sides read it; the state\'s learned picks checked', () => {
  assert.equal(typedText('  GitHub   PULL　x '), 'github pull x');
  const l = learnedOf({ learned: { picks: [['gi', 'pin:p', 1], ['x', 3, 1], 'no', ['y', 'tab:t', Infinity]], often: { 'pin:p': 0.25, bad: 'x' } } })!;
  assert.deepEqual([l.picks, { ...l.often }], [[['gi', 'pin:p', 1]], { 'pin:p': 0.25 }]);
  assert.equal(learnedOf({}), null);
  assert.equal(learnedOf({ learned: 'x' }), null);
});

// ---- the palette ranked by it (shared/search.ts rankPalette), with what the core learned ----

import { rankPalette } from '../extension/shared/search.ts';
import { buildViewModel } from '../app/shared/ui/view-model.ts';
import { settingsFields, runField } from '../app/shared/ui/settings-form.ts';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { smallState, W } from './ui/fixtures.ts';
import type { State } from '../types/margin.d.ts';
import { MAC } from './support/app-platform.ts';

const COMMANDS = JSON.parse(readFileSync(new URL('./fixtures/commands.json', import.meta.url), 'utf8'));
const palette = { windowId: W, tabId: 11, inNewTab: false };
const learnedState = (picks: [string, string, number][], extra: object = {}) => ({ ...smallState(), commands: COMMANDS, learned: { picks, often: {} }, ...extra }) as unknown as State;

test('each row\'s key: what a pick of it is learned by (a tab\'s item, open or not; a pin; the search)', () => {
  const s = { ...smallState(), tabs: { ...smallState().tabs, 12: { ...smallState().tabs[12], mid: 't-mail' } } } as unknown as State;
  const rows = rankPalette(s, 'ma', palette);
  assert.equal(rows.find((r) => r.id === 'tab:12')?.key, 'tab:t-mail', 'an open tab: its item');
  assert.equal(rows.find((r) => r.id === 'go')?.key, 'go');
  assert.ok(!rows.some((r) => 'rank' in r), 'the ranking\'s row left behind');
  assert.equal(rankPalette(s, 'cal', palette)[0].key, 'pin:pd');
});

test('a pick learned: the same text again puts it first; typed further too; another text\'s pick, nothing', () => {
  // Without learning, "wo": the Work board tab (its title's start) is the top hit.
  assert.equal(rankPalette(learnedState([]), 'wo', palette)[0].id, 'tab:21');
  // The Wiki pin (work.example/wiki) picked for "wo" a moment ago: first.
  const s = learnedState([['wo', 'pin:pw', 1]]);
  assert.equal(rankPalette(s, 'wo', palette)[0].id, 'pin:pw');
  assert.equal(rankPalette(s, 'wor', palette)[0].id, 'pin:pw', 'typed further than then');
  assert.equal(rankPalette(learnedState([['xy', 'pin:pw', 1]]), 'wo', palette)[0].id, 'tab:21');
  // Decayed by the core: back as it was.
  assert.equal(rankPalette(learnedState([['wo', 'pin:pw', 0.05]]), 'wo', palette)[0].id, 'tab:21');
  // A command picked for a text (the Actions scope and the bar both).
  const cmd = learnedState([['new', 'cmd:quick-tab', 1]]);
  assert.equal(rankPalette(cmd, 'new', { ...palette, site: 'actions' })[0].id, 'cmd:quick-tab');
  assert.equal(rankPalette(learnedState([]), 'new', { ...palette, site: 'actions' })[0].id, 'cmd:new-window');
  // The view model draws it so (no badge: no visual change).
  const vm = buildViewModel({ state: s, ui: { windowId: W, tabId: 11, palette: { open: true, query: 'wo' } }, platform: { browser: 'safari', os: 'mac' } } as never);
  assert.equal(vm.palette.rows[0].id, 'pin:pw');
});

test('Settings: "Clear what the command bar learned" in Margin.app\'s window, asking the core to forget', () => {
  const field = (features: object) => settingsFields({}, features).find((f) => f.id === 'forgetPalette');
  const f = field({ appSearch: true })!;
  assert.deepEqual([f.isButton, f.title, f.label], [true, 'What the command bar learned', 'Clear What It Learned']);
  assert.match(f.status, /on this computer only/);
  assert.deepEqual(runField(f), { type: 'paletteForget', payload: {} });
  assert.equal(field({}), undefined, 'not over a browser: nothing learned there');
});

test('the app host tells the core a pick (palettePicked), only in Margin\'s own window, only with something typed', async () => {
  const make = (appWindow: boolean) => {
    const posts: Record<string, any>[] = [];
    const post = async (op: string, body: Record<string, any> = {}) => { posts.push({ op, ...body }); return JSON.stringify({ ok: true, result: true }); };
    const stored = toStorage(smallState(), ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'safari-web-extension://margin', since: 1, synced: true });
    const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: MAC, state: stored, windows: [], theme: null, ...(appWindow ? { host: 'app-window' } : {}) };
    return { host: createAppHost({ hello, post }), posts };
  };
  const { host, posts } = make(true);
  host.picked!('  do ', 'pin:pc');
  host.picked!('   ', 'pin:pc');
  host.picked!('do', '');
  host.picked!('x'.repeat(65), 'pin:pc');
  await tick();
  assert.deepEqual(posts.filter((p) => p.op === 'send').map((p) => [p.type, p.payload]), [['palettePicked', { query: 'do', key: 'pin:pc' }]]);
  const over = make(false);
  over.host.picked!('do', 'pin:pc');
  await tick();
  assert.equal(over.posts.length, 0, 'over a browser\'s page: nothing learned');
});
