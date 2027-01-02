// New tabs from a page in one of Margin's windows (extension/content/new-tabs.ts, with Firefox's and Chromium's own ways in
// extension/engines/): which clicks and which `window.open`s are opened as popups, and what's left as the page has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksWindow, opensFrom, startNewTabs as start } from '../extension/content/new-tabs.ts';
import { looksBare, ways as firefox } from '../extension/engines/gecko/new-tabs.ts';
import { looksBare as looksBareChromium, overPageOpen, reachPageOpen, ways as chromium } from '../extension/engines/chromium/new-tabs.ts';

const startNewTabs = (win: any, ends: Parameters<typeof start>[1]) => start(win, ends, firefox);

const link = (href: string, attrs: Record<string, string> = {}) => ({
  nodeType: 1, localName: 'a', href, hasAttribute: (k: string) => k === 'href' || k in attrs, getAttribute: (k: string) => attrs[k] ?? null,
});
const click = (a: object, how: object = {}) => ({ type: 'click', isTrusted: true, button: 0, composedPath: () => [{ nodeType: 3 }, a, {}], ...how });
const at = 'https://a.example/x';

test('a click that opens a new tab: which, in front or behind, with an opener or not', () => {
  const opens = (attrs: Record<string, string>, how: object = {}, href = at) => {
    const o = opensFrom(click(link(href, attrs), how));
    return o && [o.name, o.rest, o.active];
  };
  assert.deepEqual(opens({ target: '_blank' }), ['_blank', 'noopener', true], '_blank alone has no opener');
  assert.deepEqual(opens({ target: '_blank', rel: 'opener' }), ['_blank', '', true]);
  assert.deepEqual(opens({ target: '_blank', rel: 'noreferrer noopener' }), ['_blank', 'noreferrer', true]);
  assert.deepEqual(opens({ target: 'other' }), ['other', '', true], 'a window by its name');
  assert.deepEqual(opensFrom(click({ ...link(at, { target: 'other' }), referrerPolicy: 'no-referrer' }))?.rest, 'noreferrer', 'the page\'s own word on where it came from');
  assert.deepEqual(opens({}, { metaKey: true }), ['_blank', 'noopener', false], '⌘: behind');
  assert.deepEqual(opens({}, { metaKey: true, shiftKey: true }), ['_blank', 'noopener', true], '⇧⌘: in front');
  assert.deepEqual(opens({ target: '_blank' }, { type: 'auxclick', button: 1 }), ['_blank', 'noopener', false], 'the middle button');
  for (const [why, attrs, how, href] of [
    ['a plain link', {}, {}], ['in its own frame', { target: '_self' }, {}], ['its top', { target: '_top' }, {}], ['a download', { target: '_blank', download: '' }, {}],
    ['another scheme', { target: '_blank' }, {}, 'mailto:a@b.example'], ['the page handled it', { target: '_blank' }, { defaultPrevented: true }],
    ['a script\'s click', { target: '_blank' }, { isTrusted: false }], ['the menu', { target: '_blank' }, { type: 'auxclick', button: 2 }],
    ['⌃: the menu', { target: '_blank' }, { ctrlKey: true }], ['⌥: a download', {}, { altKey: true }], ['⇧: a window', {}, { shiftKey: true }],
  ] as [string, Record<string, string>, object, string?][]) assert.equal(opens(attrs, how, href), null, why);
  assert.equal(opensFrom(click({ nodeType: 1, localName: 'button', hasAttribute: () => false })), null, 'no link');
});

test('window.open: a window of its own size is a window, anything else a tab', () => {
  for (const f of [undefined, '', 'noopener', 'noopener,noreferrer', 'popup=no', 'popup=0', 'location,menubar,resizable,scrollbars,status']) assert.equal(asksWindow(f), false, String(f));
  for (const f of ['popup', 'popup=yes', 'width=500,height=600', 'noopener,width=500', 'location=no', 'toolbar,resizable=no']) assert.equal(asksWindow(f), true, f);
});

// (Over the page: 33 is Margin's window's title bar, 85 an ordinary window's tabs and toolbar.)
const page = (over = 33) => {
  const on: Record<string, ((e: any) => void)[]> = {}, opened: unknown[][] = [];
  const win = {
    on, opened, top: null as unknown, mozInnerScreenY: 20 + over, screenX: 10.4, screenY: 20, outerWidth: 800, outerHeight: 633,
    addEventListener(type: string, fn: (e: any) => void) { (on[type] ??= []).push(fn); },
    open(...a: unknown[]) { opened.push(a); return 'the window'; },
  };
  win.top = win;
  return win;
};
const OVER = 'popup=yes,left=10,top=20,outerWidth=800,outerHeight=627';
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('in a popup Margin hosts: a new tab opened over the window, as a popup, the background told first', async () => {
  const w = page(), said: boolean[] = [];
  const its = startNewTabs(w, { hosted: async () => true, says: (a) => { said.push(a); } });
  await settle();
  let stopped = 0;
  const go = (e: any) => w.on.click.forEach((fn) => fn({ ...e, preventDefault: () => { stopped++; } }));
  go(click(link(at, { target: '_blank' })));
  go(click(link(at), { metaKey: true }));
  go(click(link(at)));
  assert.deepEqual([stopped, said, w.opened], [2, [true, false], [[at, '_blank', `${OVER},noopener`], [at, '_blank', `${OVER},noopener`]]]);
  w.opened.length = said.length = 0;
  const plain = () => 'as asked';
  assert.equal(its.open(at, undefined, undefined, plain), 'the window');
  assert.equal(its.open(undefined, 'named', 'noreferrer', plain), 'the window');
  assert.deepEqual(w.opened, [[at, '_blank', OVER], ['', 'named', `${OVER},noreferrer`]]);
  for (const [name, features] of [['_self', ''], ['', 'width=400']]) assert.equal(its.open(at, name, features, plain), 'as asked');
  assert.deepEqual([w.opened.length, said], [2, [true, true]]);
  assert.equal(firefox.over({ ...w, screenX: NaN }), OVER.replace('10', '0'));
});

test('anywhere else a page is as it is; a window taken by Margin later is known at its next word', async () => {
  for (const [how, w] of [['a bare window', page()], ['an ordinary one', page(85)], ['a frame', { ...page(), top: {} }]] as const) {
    let yes = false, asked = 0;
    const its = startNewTabs(w, { hosted: async () => { asked++; return yes; }, says: () => assert.fail('said') });
    const comes = async (type: string) => { w.on[type]!.forEach((fn) => fn({})); await settle(); };
    await settle();
    assert.equal(looksBare(w), how === 'a bare window');
    assert.equal(asked, how === 'a bare window' ? 1 : 0, `${how}: asked at its start, or not before it's used`);
    await comes('pointerover');
    await comes('pointerover');
    assert.equal(asked, 1, `${how}: once by the pointer`);
    w.on.click!.forEach((fn) => fn({ ...click(link(at, { target: '_blank' })), preventDefault: () => assert.fail('stopped') }));
    assert.equal(its.open(at, '', '', () => 'as asked'), 'as asked');
    assert.equal(w.opened.length, 0);
    yes = true;
    await comes('resize');
    await comes('pointerdown');
    await comes('focus');
    assert.equal(asked, 2, `${how}: known, not asked again`);
  }
});

// Chromium: a window's sizes as it says them (33 over the page: Margin's), and the page's own `window.open` in the page's world.
const OVER_CHROMIUM = 'popup=yes,left=10,top=20,width=800,height=627';
test('Chromium: the same, its popup as big as the window it is over; a tab behind once its click is over', async () => {
  const w = Object.assign(page(), { innerHeight: 600 }), said: boolean[] = [], later: (() => void)[] = [];
  assert.equal(looksBareChromium(w), true);
  assert.equal(looksBareChromium({ ...w, innerHeight: 520 }), false, 'an ordinary window, or a frame\'s');
  start(w, { hosted: async () => true, says: (a) => { said.push(a); } }, { ...chromium, after: (open) => { later.push(open); } });
  await settle();
  const go = (e: any) => w.on.click!.forEach((fn) => fn({ ...e, preventDefault: () => {} }));
  go(click(link(at, { target: '_blank' })));
  assert.deepEqual([said, w.opened, later.length], [[true], [[at, '_blank', `${OVER_CHROMIUM},noopener`]], 0]);
  go(click(link(at), { metaKey: true }));
  go(click(link(at), { metaKey: true, shiftKey: true }));
  assert.deepEqual([said.length, w.opened.length, later.length], [1, 1, 2], 'during a ⌘ click Chromium opens a tab behind, whatever is asked');
  for (const open of later) open();
  assert.deepEqual([said, w.opened.length], [[true, false, true], 3]);
});

test('Chromium: a tab behind made by the background, the page\'s own way only where that says no', async () => {
  for (const done of [true, false]) {
    const w = Object.assign(page(), { innerHeight: 600 }), said: boolean[] = [], asked: string[] = [];
    start(w, { hosted: async () => true, says: (a) => { said.push(a); }, behind: async (url) => { asked.push(url); return done; } }, { ...chromium, after: (open) => open() });
    await settle();
    let stopped = 0;
    const go = (e: any) => w.on[e.type]!.forEach((fn) => fn({ ...e, preventDefault: () => { stopped++; } }));
    go(click(link(at), { metaKey: true }));
    go(click(link(at), { type: 'auxclick', button: 1 }));
    await settle();
    assert.deepEqual([stopped, asked, said, w.opened.length], [2, [at, at], done ? [] : [false, false], done ? 0 : 2]);
    go(click(link(at, { target: '_blank' })));
    go(click(link(at), { metaKey: true, shiftKey: true }));
    assert.deepEqual([asked.length, said.slice(-2)], [2, [true, true]], 'one in front: the page\'s');
  }
});

test('Chromium: a page\'s own window.open asks its page\'s end in the same call; no answer: as the page asked', async () => {
  const w = Object.assign(new EventTarget(), { opened: [] as unknown[][], CustomEvent, String, open(...a: unknown[]) { w.opened.push(a); return 'the window'; } }) as any;
  const world = globalThis as any, before = world.window;
  const says = '0123456789abcdef0123456789abcdef';
  world.window = w;
  try { overPageOpen(says); } finally { world.window = before; }
  assert.equal(w.open(at, '', 'noopener'), 'the window');
  assert.deepEqual(w.opened, [[at, '', 'noopener']], 'nothing there to ask');
  w.opened.length = 0;
  const asked: unknown[] = [];
  w.addEventListener(says, (e: CustomEvent) => { asked.push(JSON.parse(e.detail)); if (asked.length < 3) w.dispatchEvent(new CustomEvent(`${says}-as`, { detail: OVER_CHROMIUM })); });
  w.open(at);
  w.open(undefined, 'named');
  w.open(at, '_self');
  assert.deepEqual(asked, [['', ''], ['named', ''], ['_self', '']]);
  assert.deepEqual(w.opened, [[at, '_blank', OVER_CHROMIUM], ['', 'named', OVER_CHROMIUM], [at, '_self']], 'an answer is for one call');

  const ran: any[] = [];
  const api = { scripting: { executeScript: async (how: unknown) => { ran.push(how); } } };
  assert.equal(await reachPageOpen(api, 7, 3, says), true);
  assert.equal(await reachPageOpen(api, 7, 0, 'a name of the page\'s'), false);
  assert.deepEqual(ran.map((r) => [r.target, r.world, r.func, r.args]), [[{ tabId: 7, frameIds: [3] }, 'MAIN', overPageOpen, [says]]]);
});
