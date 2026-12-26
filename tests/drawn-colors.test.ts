// A page's toolbar colour as Safari draws it with its own dark mode for light pages (extension/background/drawn-colors.ts):
// looked at once for each site and colour, never another page's, nothing looked at where it can't be at work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawnColors, LOOK_AGAIN_MS, LOOKS_AFTER_MS } from '../extension/background/drawn-colors.ts';

type Tab = { id: number, windowId: number, url: string, active: boolean, incognito?: boolean };
const SPOT = [0.99, 0.01];
function setup(drawn: (tab: Tab, looks: number) => string | null) {
  const tab: Tab = { id: 1, windowId: 9, url: 'https://a.example/', active: true };
  const at = { tab, now: 0, looks: 0, item: true, during: () => {}, pushed: [] as (string | null)[], waits: [] as (() => void)[] };
  const c = createDrawnColors<Tab>({
    push: (_t, _u, color) => { if (at.item) at.pushed.push(color); return at.item; },
    tab: async () => ({ ...at.tab }),
    capture: async () => { at.looks++; at.during(); return 'picture'; },
    read: async () => drawn(at.tab, at.looks),
    now: () => at.now,
    wait: () => new Promise<void>((r) => { at.waits.push(r); }),
  });
  const settle = async () => { for (let i = 0; i < LOOKS_AFTER_MS.length + 1; i++) { at.waits.splice(0).forEach((r) => r()); await new Promise((r) => { setImmediate(r); }); } };
  return { c, at, settle, say: (color: string | null, spot: unknown = SPOT) => c.said(at.tab, at.tab.url, color, spot) };
}

test('drawn colours: a light page painted dark, seen once, then known for its site and guessed for others', async () => {
  const { c, at, settle, say } = setup(() => '#1a1a1a');
  assert.equal(say('#ffffff'), true);
  await settle();
  assert.deepEqual(at.pushed, ['#ffffff', '#1a1a1a']);
  assert.equal(at.looks, 1);
  assert.equal(c.drawn('https://a.example/other', '#ffffff'), '#1a1a1a');
  at.tab.url = 'https://a.example/two';
  say('#ffffff');
  await settle();
  assert.deepEqual([at.pushed.at(-1), at.looks], ['#1a1a1a', 1], 'its site: known, not looked at');
  at.tab.url = 'https://b.example/';
  say('#ffffff');
  assert.equal(at.pushed.at(-1), '#1a1a1a', 'another site: guessed at once');
  await settle();
  assert.deepEqual([at.pushed.length, at.looks], [4, 2], '...and looked at, right');
  at.now += LOOK_AGAIN_MS + 1;
  say('#ffffff');
  await settle();
  assert.equal(at.looks, 3, 'again after a while');
});

test('drawn colours: a page drawn as it says, or painted a moment late', async () => {
  const as = setup(() => '#fdfefe');
  as.say('#ffffff');
  await as.settle();
  assert.deepEqual([as.at.pushed, as.at.looks], [['#ffffff'], LOOKS_AFTER_MS.length], 'a picture\'s own small difference is none');
  const late = setup((_t, looks) => (looks > 1 ? '#202020' : '#ffffff'));
  late.say('#ffffff');
  await late.settle();
  assert.deepEqual(late.at.pushed, ['#ffffff', '#202020']);
});

test('drawn colours: a page with no colour of its own: only when it is painted dark', async () => {
  const dark = setup(() => '#1e1e1e'), light = setup(() => '#ffffff');
  for (const { say, settle } of [dark, light]) { say(null); await settle(); }
  assert.deepEqual([dark.at.pushed, light.at.pushed], [[null, '#1e1e1e'], [null]]);
});

test('drawn colours: a guess that was wrong is put right', async () => {
  const { at, settle, say } = setup((tab) => (tab.url.includes('a.') ? '#1a1a1a' : '#ffffff'));
  say('#ffffff');
  await settle();
  at.tab.url = 'https://light.example/';
  say('#ffffff');
  await settle();
  assert.deepEqual(at.pushed, ['#ffffff', '#1a1a1a', '#1a1a1a', '#ffffff']);
});

test('drawn colours: never another page\'s, a hidden tab\'s, or looked at with no need', async () => {
  const { at, settle, say } = setup(() => '#1a1a1a');
  for (const change of [() => { at.tab.url = 'https://gone.example/'; }, () => { at.tab.active = false; }]) {
    at.tab = { id: 1, windowId: 9, url: 'https://a.example/', active: true };
    at.during = change;
    say('#ffffff');
    await settle();
  }
  assert.deepEqual(at.pushed, ['#ffffff', '#ffffff'], 'gone as it was looked at');
  at.during = () => {};
  at.tab = { id: 1, windowId: 9, url: 'https://a.example/', active: true };
  const looks = at.looks;
  say('#ffffff', null);
  say(null, null);
  for (const bad of [[2, 0], ['a', 0], [0.5], 'x']) say('#ffffff', bad);
  at.item = false;
  assert.equal(say('#ffffff'), false, 'not an item yet: the page says it again');
  await settle();
  assert.equal(at.looks, looks);
  at.item = true;
  const n = at.pushed.length;
  say('#ffffff');
  say('#00ff00', null);
  await settle();
  assert.deepEqual(at.pushed.slice(n), ['#ffffff', '#00ff00'], 'a newer word ends the look');
});
