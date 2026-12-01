// background/cut-off.ts: a page whose Margin world is still bound to a copy
// that's gone (Safari reloads Margin when it's updated or Margin.app opens,
// and keeps the world in open pages), told apart from one bound to this copy;
// whether it's in use; its dead Margin put out of sight; what's done with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cutOffAction, cutOffInPage, oldOwnPageAddress } from '../extension/background/cut-off.ts';
import { fakeBrowser } from './fake-browser.ts';

const OWN = 'safari-web-extension://NEW/';
const OLD = 'safari-web-extension://OLD/';

// Just what cutOffInPage looks at: Margin's hosts and other children of
// <html>, fields (by the selector that finds them), the body's style.
function style(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, [v, 'important']]));
  return {
    setProperty: (k: string, v: unknown, p = '') => values.set(k, [String(v), p]),
    removeProperty: (k: string) => values.delete(k),
    getPropertyValue: (k: string) => values.get(k)?.[0] ?? '',
    getPropertyPriority: (k: string) => values.get(k)?.[1] ?? '',
  };
}
function element(localName: string, extra: Record<string, unknown> = {}) {
  const attrs = new Map<string, string>();
  return { localName, style: style(), setAttribute: (k: string, v: string) => attrs.set(k, v), getAttribute: (k: string) => attrs.get(k), ...extra };
}
// `storage`: what the world's storage.local.get does: 'dead' (never settles, as
// in a world whose copy is gone), 'fails', or 'answers' (a copy still running).
// The page's document, as far as cutOffInPage reads it; a test may add dispatchEvent.
type FakeDoc = { hidden: boolean, activeElement: null, documentElement: { children: unknown[] }, body: ReturnType<typeof element>, querySelectorAll: (selector: string) => unknown[], dispatchEvent?: (event: { type: string, detail: unknown }) => boolean };
function page({ address = OLD, id = 'margin', fields = [], hidden = true, body = {}, throws = false, storage = 'dead' }: { address?: string, id?: string, fields?: { value: string }[], hidden?: boolean, body?: Record<string, string>, throws?: boolean, storage?: 'dead' | 'fails' | 'answers' } = {}) {
  const hosts = [element('margin-sidebar-host'), element('margin-palette-host')];
  const other = element('main');
  const doc: FakeDoc = {
    hidden,
    activeElement: null,
    documentElement: { children: [other, ...hosts] },
    body: element('body', { style: style(body) }),
    querySelectorAll: (selector: string) => (selector.startsWith('textarea, input') ? fields : []),
  };
  const runtime = { id, getURL: () => { if (throws) throw new Error('Extension context invalidated'); return address; } };
  const get = { dead: () => new Promise(() => {}), fails: () => Promise.reject(new Error('Extension context invalidated')), answers: async () => ({}) }[storage];
  // The page's globals: what the test puts there.
  return { doc, hosts, other, globals: { document: doc, navigator: {}, setTimeout, browser: { runtime, storage: { local: { get } } } } as Record<string, unknown> };
}
// cutOffInPage as executeScript runs it: its source alone, in a page's globals.
function run(p: ReturnType<typeof page>, quiet = false) {
  const context = vm.createContext({ ...p.globals });
  return vm.runInContext(`(${cutOffInPage.toString()})(${JSON.stringify(OWN)}, ${quiet})`, context);
}

test('cut off: a page whose world is this copy\'s isn\'t (and nothing in it is touched)', async () => {
  const p = page({ address: OWN });
  assert.deepEqual({ ...(await run(p, true)) }, { cutOff: false });
  assert.equal(p.hosts[0].style.getPropertyValue('display'), '');
});

test('cut off: the world bound to the copy that\'s gone, or to none, is', async () => {
  assert.deepEqual({ ...(await run(page())) }, { cutOff: true, busy: false, hidden: true });
  assert.deepEqual({ ...(await run(page({ hidden: false }))) }, { cutOff: true, busy: false, hidden: false }, 'in front');
  assert.equal((await run(page({ id: undefined }))).cutOff, true, 'no id: Chrome\'s copy that was reloaded');
  assert.equal((await run(page({ throws: true }))).cutOff, true, 'its address can\'t be had');
  assert.equal((await run(page({ storage: 'fails' }))).cutOff, true, 'its calls fail');
});

test('cut off: a world bound to another copy that still answers isn\'t (a copy Safari keeps running beside this one), and nothing in it is touched', async () => {
  const p = page({ storage: 'answers' });
  assert.deepEqual({ ...(await run(p, true)) }, { cutOff: false, otherCopy: true });
  assert.equal(p.hosts[0].style.getPropertyValue('display'), '', 'its sidebar left as that copy has it');
  const started = Date.now();
  assert.equal((await run(page())).cutOff, true);
  assert.ok(Date.now() - started < 1000, 'a dead world is waited for briefly');
});

test('cut off: something typed makes it busy (not loaded again)', async () => {
  assert.equal((await run(page({ fields: [{ value: '  ' }] }))).busy, false, 'only spaces');
  assert.equal((await run(page({ fields: [{ value: 'a draft' }] }))).busy, true);
  const playing = page();
  playing.globals.navigator = { mediaSession: { playbackState: 'playing' } };
  assert.equal((await run(playing)).busy, true, 'media playing');
});

test('cut off: quiet takes the dead Margin\'s box off (an older build\'s page box: the page has the window), and touches nothing else', async () => {
  const p = page({ body: { opacity: '0' } });
  const said: [string, unknown][] = [];
  p.doc.dispatchEvent = (event) => { said.push([event.type, event.detail]); return true; };
  p.globals.CustomEvent = class { declare type: string; declare detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } };
  await run(p);
  assert.deepEqual(said, [], 'only asked: nothing said');
  await run(p, true);
  assert.deepEqual(said, [['margin:box', 'off']]);
  assert.equal(p.other.style.getPropertyValue('display'), '', 'the page\'s own elements left alone');
  assert.equal(p.doc.body.style.getPropertyValue('opacity'), '0', 'and its body');
});

test('cut off: what\'s done with a page', () => {
  assert.equal(cutOffAction(null), 'none', 'no answer');
  assert.equal(cutOffAction({ cutOff: false }), 'none');
  assert.equal(cutOffAction({ cutOff: true, busy: false, hidden: true }), 'reload');
  assert.equal(cutOffAction({ cutOff: true, busy: false, hidden: false }), 'reload', 'in front too: its Margin can\'t work until then');
  assert.equal(cutOffAction({ cutOff: true, busy: true, hidden: true }), 'quiet');
});

test("a tab on Margin's new-tab page from a copy that's gone is sent to this copy's, the path and hash kept, marked as not a new tab", () => {
  assert.equal(oldOwnPageAddress(`${OLD}newtab/newtab.html#launcher`, OWN), `${OWN}newtab/newtab.html?again#launcher`);
  assert.equal(oldOwnPageAddress(`${OLD}newtab/newtab.html`, OWN), `${OWN}newtab/newtab.html?again`);
  assert.equal(oldOwnPageAddress(`${OLD}newtab/newtab.html?again`, OWN), `${OWN}newtab/newtab.html?again`);
});

test("this copy's own new-tab page, another of its files, web pages and other schemes are left alone", () => {
  assert.equal(oldOwnPageAddress(`${OWN}newtab/newtab.html`, OWN), null);
  assert.equal(oldOwnPageAddress(`${OLD}themes/arcadia/newtab.html`, OWN), null);
  assert.equal(oldOwnPageAddress('https://example.com/newtab/newtab.html', OWN), null);
  assert.equal(oldOwnPageAddress('chrome-extension://OLD/newtab/newtab.html', OWN), null);
  assert.equal(oldOwnPageAddress(undefined, OWN), null);
  assert.equal(oldOwnPageAddress('not a url', OWN), null);
});

// ---- 2026-11-04: the old copy's keys, its proof, and never a reload in front --

test('cut off: a page found so is told in its world (its old listener for the navigation keys steps aside: shared/shortcuts.ts); one bound to this copy, or to another still running, isn\'t', async () => {
  const dead = page();
  const deadWorld = vm.createContext({ ...dead.globals });
  await vm.runInContext(`(${cutOffInPage.toString()})(${JSON.stringify(OWN)}, false)`, deadWorld);
  assert.equal(vm.runInContext('globalThis.Margin?.cutOff', deadWorld), true);
  for (const p of [page({ address: OWN }), page({ storage: 'answers' })]) {
    const world = vm.createContext({ ...p.globals });
    await vm.runInContext(`(${cutOffInPage.toString()})(${JSON.stringify(OWN)}, false)`, world);
    assert.equal(vm.runInContext('globalThis.Margin?.cutOff', world), undefined);
  }
});

test('cut off: a world found so gets a listener (once) that keeps the commands\' keys from the page\'s own listeners, not turned down, so Safari\'s command (this copy\'s) runs: the way out by keys of a page that eats arrows (review, 2026-11-04)', async () => {
  const p = page();
  const listeners: { type: string, fn: (e: unknown) => void, capture: boolean }[] = [];
  const world = vm.createContext({ ...p.globals, addEventListener: (type: string, fn: (e: unknown) => void, capture: boolean) => listeners.push({ type, fn, capture }) });
  const keys = ['Ctrl+Meta+ArrowDown', 'Ctrl+Meta+ArrowUp'];
  for (let i = 0; i < 2; i++) await vm.runInContext(`(${cutOffInPage.toString()})(${JSON.stringify(OWN)}, false, ${JSON.stringify(keys)})`, world);
  assert.equal(listeners.length, 1, 'once per world');
  assert.equal(listeners[0].type, 'keydown');
  assert.equal(listeners[0].capture, true);
  const press = (code: string, mods: Record<string, unknown>) => {
    // A keydown as the listener reads it, which it may stop.
    const e: { code: string, stopped: boolean, prevented: boolean, stopImmediatePropagation?: () => void, preventDefault?: () => void, [key: string]: unknown } = { code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods, stopped: false, prevented: false };
    e.stopImmediatePropagation = () => { e.stopped = true; };
    e.preventDefault = () => { e.prevented = true; };
    listeners[0].fn(e);
    return e;
  };
  const down = press('ArrowDown', { ctrlKey: true, metaKey: true });
  assert.deepEqual([down.stopped, down.prevented], [true, false]);
  assert.equal(press('ArrowDown', {}).stopped, false, 'a bare arrow is the page\'s');
  assert.equal(press('ArrowDown', { altKey: true, metaKey: true }).stopped, false, 'another combination is the page\'s');
  assert.equal(press('ArrowLeft', { ctrlKey: true, metaKey: true }).stopped, false, 'a key no command has');
  const live = page({ address: OWN });
  const liveListeners: unknown[][] = [];
  await vm.runInContext(`(${cutOffInPage.toString()})(${JSON.stringify(OWN)}, false, ${JSON.stringify(keys)})`, vm.createContext({ ...live.globals, addEventListener: (...a: unknown[]) => liveListeners.push(a) }));
  assert.equal(liveListeners.length, 0, 'none in a page that isn\'t cut off');
});

// The background's side (background/tabs.ts repairCutOff), against a fake
// Safari: tabs, their pages' answer to the probe, the loads it asks for.
// What a page answers the probe (cutOffInPage), given its arguments.
type Probe = (tabId: number, args: any[]) => { cutOff: boolean, busy?: boolean, hidden?: boolean, proven?: boolean, quiet?: boolean };
// session, local: stored JSON.
const fake = { tabs: new Map(), updates: [] as { id: number, change: Parameters<MarginBrowserApi['tabs']['update']>[1] & { reload?: boolean }, at: number }[], removed: [] as (number | number[])[], scripts: [] as { tabId: number, func?: (...args: any[]) => unknown, args?: any[] }[], session: {} as Record<string, any>, local: {} as Record<string, any>, probe: (() => ({ cutOff: false })) as Probe, hold: null as null | ((id: number, change: any) => unknown) };
async function background() {
  globalThis.chrome = fakeBrowser({
    runtime: { id: 'x', getURL: (path) => `${OWN}${path}`, getManifest: () => ({ version: '0', content_scripts: [{ js: ['content/main.ts'] }] }) },
    permissions: { contains: async () => true },
    // Its updates' answers unread.
    windows: { get: async (id) => ({ id, focused: true }), update: async () => {} },
    tabs: {
      get: async (id) => { const t = fake.tabs.get(id); if (!t) throw new Error('no tab'); return { ...t }; },
      query: async ({ active, windowId } = {}) => [...fake.tabs.values()].filter((t) => (active == null || t.active === active) && (windowId == null || t.windowId === windowId)).map((t) => ({ ...t })),
      // (`hold`: Safari carrying a change out late; an activation makes the tab the one in front of its window.)
      update: async (id, change) => {
        fake.updates.push({ id, change, at: Date.now() });
        await fake.hold?.(id, change);
        if (change?.active) for (const t of fake.tabs.values()) if (t.windowId === fake.tabs.get(id)?.windowId) t.active = t.id === id;
        return { ...fake.tabs.get(id) };
      },
      reload: async (id) => { fake.updates.push({ id, change: { reload: true }, at: Date.now() }); },
      remove: async (id) => { fake.removed.push(id); fake.tabs.delete(id); },
      sendMessage: async () => null,
    },
    scripting: {
      executeScript: async ({ target, func, args }) => {
        fake.scripts.push({ tabId: target.tabId, func, args });
        return [{ result: func?.name === 'cutOffInPage' ? fake.probe(target.tabId, args!) : true }]; // (asked with its arguments)
      },
    },
    storage: {
      local: { get: async (k) => Object.fromEntries(([] as string[]).concat(k ?? Object.keys(fake.local)).filter((x) => x in fake.local).map((x) => [x, structuredClone(fake.local[x])])), set: async (v) => { Object.assign(fake.local, structuredClone(v)); }, remove: async () => {} },
      // (Session storage asked by key here.)
      session: { get: async (k) => Object.fromEntries(([] as string[]).concat(k as string | string[]).filter((x) => x in fake.session).map((x) => [x, structuredClone(fake.session[x])])), set: async (v) => { Object.assign(fake.session, structuredClone(v)); } },
      onChanged: { addListener() {} },
    },
  });
  const tabs = await import('../extension/background/tabs.ts');
  const store = await import('../extension/background/store.ts');
  await store.decided();
  return tabs;
}
const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const loadsOf = (id: number) => fake.updates.filter((u) => u.id === id && (u.change.url || u.change.reload));

test('cut off, in front: put out of sight at once, not loaded again in front; loaded again once it\'s left, behind', async () => {
  const tabs = await background();
  fake.tabs = new Map([[1, { id: 1, windowId: 1, url: 'https://front.test/a', active: true, status: 'complete' }], [2, { id: 2, windowId: 1, url: 'https://other.test/', active: false, status: 'complete' }]]);
  fake.probe = (id, [, quiet]) => (id === 1 ? { cutOff: true, busy: false, hidden: false, proven: true, quiet } : { cutOff: false });
  assert.equal(await tabs.repairCutOff({ ...fake.tabs.get(1) }), 'quiet');
  assert.deepEqual(loadsOf(1), [], 'not loaded again in front');
  // (Each script in that tab a function's: the probe.)
  assert.ok(fake.scripts.some((x) => x.tabId === 1 && x.func!.name === 'cutOffInPage' && x.args![1] === true), 'its dead sidebar put out of sight');
  // Left (the user's switch to tab 2): loaded again, behind.
  fake.tabs.get(1).active = false;
  fake.tabs.get(2).active = true;
  tabs.tabLeft(1);
  await sleepMs(250);
  assert.deepEqual(loadsOf(1), [], 'not at once: once the switch away has landed');
  await sleepMs(400);
  assert.equal(loadsOf(1).length, 1, `loaded again once behind: ${JSON.stringify(fake.updates)}`);
  assert.equal(loadsOf(1)[0].change.url, 'https://front.test/a');
});

test('cut off, in front and in use (something typed): put out of sight, not loaded again when it\'s left either', async () => {
  const tabs = await background();
  fake.updates = [];
  fake.tabs = new Map([[5, { id: 5, windowId: 2, url: 'https://draft.test/', active: true, status: 'complete' }], [6, { id: 6, windowId: 2, url: 'https://b.test/', active: false, status: 'complete' }]]);
  fake.probe = (id) => (id === 5 ? { cutOff: true, busy: true, hidden: false, proven: false } : { cutOff: false });
  assert.equal(await tabs.repairCutOff({ ...fake.tabs.get(5) }), 'quiet');
  fake.tabs.get(5).active = false;
  fake.tabs.get(6).active = true;
  tabs.tabLeft(5);
  await sleepMs(500);
  assert.deepEqual(loadsOf(5), []);
});

test('cut off, with a switch to it under way (behind still): put out of sight in one probe, not loaded again; loaded again once it\'s left', async () => {
  const tabs = await background();
  fake.updates = [];
  fake.scripts = [];
  fake.tabs = new Map([[7, { id: 7, windowId: 3, url: 'https://next.test/', active: false, status: 'complete' }], [8, { id: 8, windowId: 3, url: 'https://front.test/', active: true, status: 'complete' }]]);
  fake.probe = (id) => (id === 7 ? { cutOff: true, busy: false, hidden: true, proven: false } : { cutOff: false });
  assert.equal(await tabs.repairCutOff({ ...fake.tabs.get(7) }, { forSwitch: true }), 'quiet');
  assert.deepEqual(loadsOf(7), []);
  const probes = fake.scripts.filter((x) => x.tabId === 7 && x.func!.name === 'cutOffInPage');
  assert.equal(probes.length, 1, 'one script');
  assert.equal(probes[0].args![1], true, 'which puts it out of sight');
  // Shown, then left.
  fake.tabs.get(7).active = true;
  fake.tabs.get(8).active = false;
  fake.tabs.get(7).active = false;
  fake.tabs.get(8).active = true;
  tabs.tabLeft(7);
  await sleepMs(700);
  assert.equal(loadsOf(7).length, 1);
});

// The cleanup reload after an update (repairCutOff) of a tab behind waits its turn (one load
// every CUT_OFF_GAP_MS). A tab selected while its load waits isn't loaded then: the load would
// commit in front (the WebKit host's `update` checked this until 2026-12-01, where it raced).
// Two hidden cut-off tabs: the first one's load goes at once and holds the queue for its gap;
// the second's waits behind it, and the second is selected meanwhile.
async function queuedBehind(tabs: Awaited<ReturnType<typeof background>>, ids: [number, number, number], windowId: number) {
  const [first, second, front] = ids;
  fake.updates = [];
  fake.hold = null;
  fake.tabs = new Map([[first, { id: first, windowId, url: `https://first${first}.test/`, active: false, status: 'complete' }], [second, { id: second, windowId, url: `https://second${second}.test/`, active: false, status: 'complete' }], [front, { id: front, windowId, url: `https://front${front}.test/`, active: true, status: 'complete' }]]);
  fake.probe = (id) => (id === first || id === second ? { cutOff: true, busy: false, hidden: true, proven: true } : { cutOff: false });
  const repairs = [tabs.repairCutOff({ ...fake.tabs.get(first) }), tabs.repairCutOff({ ...fake.tabs.get(second) })];
  // The first's load is out (its gap running), the second's waits behind it.
  while (!loadsOf(first).length) await sleepMs(5);
  assert.deepEqual(loadsOf(second), [], 'the second waits its turn');
  return repairs;
}

test('cleanup reload after an update: a hidden tab selected while its load waits its turn, the switch still under way at that turn, isn\'t loaded again (in front)', async () => {
  const tabs = await background();
  const [first, second] = [41, 42];
  const repairs = await queuedBehind(tabs, [first, second, 43], 9);
  // Safari slow to carry the activation out: the switch is under way when the second's turn comes.
  fake.hold = (id, change) => (id === second && change?.active ? sleepMs(400) : undefined);
  const switching = tabs.focusTab(second, { source: 'test' });
  const [, secondRepair] = await Promise.all(repairs);
  await switching;
  await sleepMs(300);
  assert.equal(fake.tabs.get(second).active, true, 'selected');
  assert.deepEqual(loadsOf(second), [], `not loaded again: ${JSON.stringify(fake.updates)}`);
  assert.equal(secondRepair, 'quiet', 'put out of sight instead (loaded again once it\'s left)');
  fake.hold = null;
});

// TODO (product, awaiting Tirth): fails today. The queued load checks only showing() (forSwitch or isFocusing), so a
// switch that has landed before the load's turn leaves the tab, now in front, loaded again there. Checking the tab's
// own `active` at its turn (as reloadBehind does) makes it pass.
test('cleanup reload after an update: a hidden tab selected while its load waits its turn, the switch landed before that turn, isn\'t loaded again in front either', { todo: 'product gap: repairCutOff\'s queued load doesn\'t check the tab is in front by then' }, async () => {
  const tabs = await background();
  const [first, second] = [51, 52];
  const repairs = await queuedBehind(tabs, [first, second, 53], 10);
  // Safari answers the activation at once: the switch is done well before the first's gap is over.
  await tabs.focusTab(second, { source: 'test' });
  assert.equal(fake.tabs.get(second).active, true, 'selected, the switch done');
  await Promise.all(repairs);
  await sleepMs(300);
  assert.deepEqual(loadsOf(second), [], `the tab in front not loaded again: ${JSON.stringify(fake.updates)}`);
});

// Margin 2 Phase 3: Margin's sleep page is gone. A tab an earlier build left
// there (its address no longer opens) is handled once, as Margin starts after
// the update (the open-tab repair) or as the tab comes to the front.
test('a tab an earlier build left on Margin\'s sleep page: hidden, closed as Margin\'s own close and kept, asleep; in front, loaded at its page\'s address; one naming no web page left as it is', async () => {
  const tabs = await background();
  const { takeClosing } = await import('../extension/background/closing.ts');
  fake.updates = [];
  fake.removed = [];
  const asleep = (u: string) => `${OLD}sleep/sleep.html?${new URLSearchParams({ u, t: 'Title', k: 'k1' })}`;
  const tab = (id: number, url: string, active = false) => [id, { id, windowId: 4, url, active, status: 'complete' }] as const;
  fake.tabs = new Map([tab(11, asleep('https://hidden.test/a')), tab(12, asleep('https://front.test/x?y=1'), true), tab(13, asleep('javascript:alert(1)')), tab(14, 'https://awake.test/')]);
  for (const id of [11, 12, 13, 14]) await tabs.ensureCurrent(id);
  assert.deepEqual(fake.removed, [11], 'the hidden one closed');
  assert.deepEqual(takeClosing(11), { how: 'keep', why: 'sleep' }, 'to be kept as its Margin tab, asleep (state/model.ts closedTab)');
  assert.deepEqual(loadsOf(12).map((u) => u.change.url), ['https://front.test/x?y=1'], 'the one in front at its page\'s address');
  assert.deepEqual([loadsOf(13), loadsOf(14)], [[], []], 'no web address: left; a web page: not this');
});
