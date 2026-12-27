// Firefox's new tabs from a page in one of Margin's windows (extension/engines/gecko/new-tabs.ts): which clicks and which
// `window.open`s are opened as popups, and what's left as the page and Firefox have it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksWindow, looksBare, opensFrom, popupOver, startNewTabs } from '../new-tabs.ts';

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
const OVER = 'popup=yes,left=10,top=20,outerWidth=800,outerHeight=633';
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
  assert.equal(popupOver({ ...w, screenX: NaN }), OVER.replace('10', '0'));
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
