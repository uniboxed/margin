// Pages no script of Margin's runs in: Safari's errors and PDFs (background/silent-pages.ts: their colour and history read
// from outside), and its own warnings (app/shared/ui/own-warnings.ts: asked of Margin.app while a page loads).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elapse, until } from './support/wait.ts';
import { createSilentPages } from '../extension/background/silent-pages.ts';
import { createOwnWarnings, warningColor } from '../app/shared/ui/own-warnings.ts';

const URL = 'https://a.example/none';
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
type T = { id: number, windowId: number, url: string, active: boolean, incognito?: boolean };

function rig({ before = false, picture = 'pic' as string | null, colors = ['#1e1e1e'] as (string | null)[] } = {}) {
  let clock = 10_000;
  const waits: (() => void)[] = [], said: unknown[][] = [];
  const tab: T = { id: 7, windowId: 3, url: URL, active: true };
  let taken = 0;
  const pages = createSilentPages<T>({
    ours: (t) => t.windowId === 3,
    tab: async () => ({ ...tab }),
    capture: async () => { taken++; return picture; },
    read: async () => colors[Math.min(taken, colors.length) - 1],
    color: (_t, url, color) => said.push(['color', url, color]),
    history: (_t, url, ends) => said.push(['history', url, ends.back, ends.forward]),
    spokeBefore: () => before,
    now: () => clock,
    wait: () => new Promise((done) => { waits.push(() => done(null)); }),
  });
  const after = async () => { waits.shift()?.(); await settle(); };
  return { pages, tab, said, after, taken: () => taken, waiting: () => waits.length, tick: (ms: number) => { clock += ms; } };
}

test('a page that says nothing: its colour from its own picture, nowhere to go in a tab made for it', async () => {
  const r = rig();
  r.pages.made(r.tab);
  r.pages.loads(7);
  r.pages.there(r.tab);
  await settle();
  assert.equal(r.taken(), 0, 'given its time to speak');
  await r.after();
  assert.deepEqual(r.said, [['history', URL, false, false], ['color', URL, '#1e1e1e']]);
  await r.after();
  assert.equal(r.taken(), 2, 'looked at once more, for one drawn late');
  await r.after();
  assert.equal(r.waiting(), 0, 'and never again');
});

test('a page that speaks is never looked at, before or after its tab is said to be done', async () => {
  for (const late of [false, true]) {
    const r = rig();
    r.pages.loads(7);
    if (!late) r.pages.spoke(r.tab, URL + '#part');
    r.pages.there(r.tab);
    if (late) r.pages.spoke(r.tab, URL);
    await settle();
    await r.after();
    assert.deepEqual([r.said, r.taken()], [[], 0]);
  }
});

test('the same address again: what the page said before was another load\'s', async () => {
  const r = rig({ before: true });
  r.pages.spoke(r.tab, URL);
  r.tick(5000);
  r.pages.loads(7);
  r.pages.there(r.tab);
  await r.after();
  assert.deepEqual(r.said, [['history', URL, true, null], ['color', URL, '#1e1e1e']], 'back to the page before it');
});

test('not looked at: another window\'s tab, one behind, a private one, one that has gone on', async () => {
  for (const change of [{ windowId: 9 }, { active: false }, { incognito: true }, { url: 'about:blank' }]) {
    const r = rig();
    r.pages.there({ ...r.tab, ...change });
    await settle();
    assert.equal(r.waiting(), 0, JSON.stringify(change));
  }
  for (const change of [{ url: 'https://b.example/' }, { active: false }, { windowId: 9 }]) {
    const r = rig();
    r.pages.there({ ...r.tab });
    Object.assign(r.tab, change);
    await settle();
    await r.after();
    assert.deepEqual([r.said, r.taken()], [[], 0], JSON.stringify(change));
  }
  const gone = rig();
  gone.pages.there(gone.tab);
  gone.pages.loads(7);
  await gone.after();
  assert.equal(gone.taken(), 0, 'loading again');
});

test('no picture, or nothing to read in it: no colour said, asked for once more', async () => {
  for (const how of [{ picture: null }, { colors: [null] }, { colors: ['red'] }]) {
    const r = rig(how);
    r.pages.there(r.tab);
    await r.after();
    await r.after();
    assert.deepEqual([r.said, r.taken()], [[], 2], JSON.stringify(how));
  }
});

const ms = (n: number) => elapse(n, 'several of its 5 ms looks');
// (Each stopped however its test ends: one left looking kept the whole run open, and a busy Mac can miss 30 ms of looks.)
test('Safari\'s own warning: asked for while a page loads, and until it has gone', async (t) => {
  let warns = false, asked = 0;
  const changes: number[] = [];
  const w = createOwnWarnings({ ask: async () => { asked++; return warns; }, changed: (id) => { changes.push(id); }, every: 5 });
  t.after(() => w.stop());
  const page = (loading: boolean, more = {}) => w.show([{ id: 7, url: URL, loading, ...more }]);
  page(false);
  await ms(30);
  assert.equal(asked, 0, 'a page that has loaded and spoken');
  page(true);
  await until(() => asked > 1);
  assert.equal(w.has(7), false);
  warns = true;
  await until(() => w.has(7));
  assert.deepEqual([w.has(7), changes], [true, [7]]);
  page(false);
  const then = asked;
  await until(() => asked > then + 1, { what: 'still asked though the tab is no longer said to load' });
  assert.equal(w.has(7), true);
  warns = false;
  await until(() => !w.has(7));
  assert.deepEqual([w.has(7), changes], [false, [7, 7]]);
  const last = asked;
  await ms(30);
  assert.equal(asked, last, 'nothing asked once it has gone');
});

test('Safari\'s own warning: another page or tab ends it, a silent page is asked about once, an app that can\'t say has none', async (t) => {
  let asked = 0;
  const w = createOwnWarnings({ ask: async () => { asked++; return true; }, changed: () => {}, every: 5 });
  t.after(() => w.stop());
  w.show([{ id: 7, url: URL, loading: false, silent: true }]);
  await until(() => w.has(7), { what: 'its warning, shown again after its load was said to be over' });
  w.show([{ id: 7, url: 'https://b.example/', loading: false }]);
  assert.equal(w.has(7), false);
  w.show([]);
  await ms(10);
  const last = asked;
  await ms(20);
  assert.equal(asked, last);
  let tries = 0;
  const none = createOwnWarnings({ ask: async () => { tries++; throw new Error('unknown request'); }, changed: () => assert.fail('changed'), every: 5 });
  t.after(() => none.stop());
  none.show([{ id: 7, url: URL, loading: false, silent: true }]);
  await until(() => tries > 0);
  await ms(30);
  assert.deepEqual([tries, none.has(7)], [1, false]);
  assert.deepEqual([warningColor(true), warningColor(false)], ['#1e1e1e', '#f6f6f6']);
});
