// A page's toolbar colour as Safari draws it with its own dark mode for light pages (extension/background/drawn-colors.ts):
// looked at once for each site and colour, never another page's, nothing looked at where it can't be at work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawnColors, LOOK_AGAIN_MS, LOOKS_AFTER_MS, paintedDark } from '../extension/background/drawn-colors.ts';

type Tab = { id: number, windowId: number, url: string, active: boolean, incognito?: boolean };
const SPOT = [0.99, 0.01];
function setup(drawn: (tab: Tab, looks: number) => string | null, was: boolean | null = null) {
  const tab: Tab = { id: 1, windowId: 9, url: 'https://a.example/', active: true };
  const at = { tab, now: 0, looks: 0, item: true, during: () => {}, pushed: [] as (string | null)[], waits: [] as (() => void)[], kept: [] as boolean[] };
  const c = createDrawnColors<Tab>({
    push: (_t, _u, color) => { if (at.item) at.pushed.push(color); return at.item; },
    tab: async () => ({ ...at.tab }),
    capture: async () => { at.looks++; at.during(); return 'picture'; },
    read: async () => drawn(at.tab, at.looks),
    now: () => at.now,
    remembered: async () => was,
    remember: (on) => { at.kept.push(on); },
    wait: () => new Promise<void>((r) => { at.waits.push(r); }),
  });
  const settle = async () => { for (let i = 0; i < LOOKS_AFTER_MS.length + 1; i++) { at.waits.splice(0).forEach((r) => r()); await new Promise((r) => { setImmediate(r); }); } };
  return { c, at, settle, say: (color: string | null, spot: unknown = SPOT, pictured = false) => c.said(at.tab, at.tab.url, color, spot, pictured) };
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

test('drawn colours: a corner that is a picture or a gradient: told as it is seen, teaching nothing', async () => {
  const { at, c, settle, say } = setup((tab, looks) => (tab.url.includes('blind') ? null : looks > 1 ? '#101010' : '#ffffff'), true);
  await c.ready;
  assert.equal(say(null, SPOT, true), true);
  assert.deepEqual(at.pushed, [], 'no word before it is seen');
  await settle();
  assert.deepEqual([at.pushed, at.looks, at.kept], [['#ffffff', '#101010'], 2, []], 'drawn a moment late');
  say(null, SPOT, true);
  await settle();
  assert.deepEqual([at.pushed.slice(2), at.looks], [['#101010'], 2], 'known: at once, not looked at');
  at.tab.url = 'https://a.example/other';
  say('#eeeeee');
  assert.equal(at.pushed.at(-1), paintedDark('#eeeeee'), 'another page of the site goes by its own colour');
  at.tab.url = 'https://blind.example/';
  say(null, SPOT, true);
  await settle();
  assert.equal(at.pushed.at(-1), null, 'never seen: none');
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

test('drawn colours: seen at work once, the first word is right on a site never seen', async () => {
  const { at, c, settle, say } = setup((tab) => (tab.url.includes('left-out') ? '#ffffff' : '#1e1e1e'), true);
  await c.ready;
  say('#ffffff');
  assert.deepEqual(at.pushed, ['#1f1f1f'], 'at once, as it will be painted');
  await settle();
  assert.deepEqual([at.pushed, at.looks], [['#1f1f1f'], 1], '...looked at, and no second word for so small a difference');
  at.tab.url = 'https://none.example/';
  say(null);
  assert.equal(at.pushed.at(-1), '#1e1e1e', 'a page with no colour of its own too');
  at.tab.url = 'https://left-out.example/';
  say('#ffffff');
  await settle();
  assert.deepEqual(at.pushed.slice(2), ['#1e1e1e', '#ffffff'], 'a site left out of it: put right');
  at.tab.url = 'https://b.example/';
  say('#ffffff');
  assert.equal(at.pushed.at(-1), '#1e1e1e', '...and the next one still guessed');
  assert.deepEqual(at.kept, [], 'nothing new to keep');
});

test('drawn colours: whether it is at work is learned and kept, never a site', async () => {
  let dark = true;
  const { at, settle, say } = setup(() => (dark ? '#1f1f1f' : '#ffffff'));
  let n = 0;
  const visit = async () => { at.tab.url = `https://${n++}.example/`; say('#ffffff'); await settle(); };
  await visit();
  assert.deepEqual([at.pushed, at.kept], [['#ffffff', '#1f1f1f'], [true]], 'the very first one: seen, then known');
  dark = false;
  for (let i = 0; i < 3; i++) await visit();
  assert.deepEqual(at.kept, [true, false], 'switched off: after three pages left as they are');
  at.pushed.length = 0;
  await visit();
  assert.deepEqual(at.pushed, ['#ffffff']);
});

test('drawn colours: a light colour painted dark, as Safari 27.3 painted it', () => {
  const near = (a: string, b: string) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 10);
  for (const [own, drawn] of Object.entries({
    '#ffffff': '#1f1f1f', '#fafafa': '#232323', '#f0f0f0': '#2c2c2c', '#dcdcdc': '#3d3d3d', '#c8c8c8': '#4f4f4f', '#aaaaaa': '#696969',
    '#ebeff1': '#2b2f30', '#fff8e7': '#322c1d', '#ffe0e0': '#391e1e', '#e0ffe0': '#1d381d', '#e0e0ff': '#21213d', '#f6f8fa': '#222527',
    '#e8f0fe': '#212834', '#fef7e0': '#38311e', '#d2e3fc': '#243349', '#fce8e6': '#342220', '#b0c4de': '#3e5067', '#add8e6': '#375d69',
    '#ffc0c0': '#541d1d', '#c0c0ff': '#24245c', '#d8bfd8': '#584258', '#e0f7fa': '#24373a', '#f6f6ef': '#2c2c26', '#cc9999': '#774a4a',
  })) assert.ok(near(paintedDark(own)!, drawn), `${own}: ${paintedDark(own)} for ${drawn}`);
  for (const left of ['#a0a0a0', '#888888', '#333333', '#000000', '#ff0000', '#ff6600', '#1a73e8']) assert.equal(paintedDark(left), null, left);
});
