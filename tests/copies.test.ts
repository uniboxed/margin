// Two copies of Margin sharing one storage.local (Safari keeps an old copy
// running beside a newer one after an update or a rebuild): only the newest
// writes the state (background/store.ts, shared/owner.ts), and copies don't
// hear each other's writes (as in WebKit: no storage.onChanged across them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser, type FakeBrowserApi, type FakeStorageArea } from './fake-browser.ts';
import type { Settings, TabRecord } from '../types/margin.d.ts';
import { elapse } from './support/wait.ts';

// The store module, as each copy's own instance of it (imported with a query) is.
type Store = typeof import('../extension/background/store.ts');

const local = new Map<string, any>(); // shared by both copies: stored JSON
function fakeApi(origin: string): FakeBrowserApi {
  const session = new Map<string, any>();
  const area = (map: Map<string, any>): FakeStorageArea => ({
    get: async (keys) => {
      const list = keys == null ? [...map.keys()] : ([] as string[]).concat(keys);
      return Object.fromEntries(list.filter((k) => map.has(k)).map((k) => [k, structuredClone(map.get(k))]));
    },
    set: async (values) => { for (const [k, v] of Object.entries(values)) map.set(k, structuredClone(v)); },
    remove: async (keys) => { for (const k of ([] as string[]).concat(keys)) map.delete(k); },
  });
  return { runtime: { getURL: (path) => `${origin}${path}` }, storage: { local: area(local), session: area(session), onChanged: { addListener() {} } } };
}
// A copy of the background's store, started now.
async function startCopy(origin: string) {
  globalThis.chrome = fakeBrowser(fakeApi(origin));
  const store: Store = await import(`../extension/background/store.ts?copy=${encodeURIComponent(origin)}`);
  await store.decided();
  return store;
}
const storedTabs = () => local.get('openTabs');

test('copies: the newest owns the state; the older one stops writing as soon as it next writes', async () => {
  const older = await startCopy('safari-web-extension://OLD/');
  assert.equal(older.isOwner(), true);
  // Tab records with only what the test needs of them.
  await older.mutate((s) => ({ ...s, tabs: { 1: { id: 1, windowId: 9, url: 'https://a.test/', index: 0 } as TabRecord }, tabSpace: { 1: 'personal' } }));
  await older.markSynced();
  assert.equal(storedTabs().origin, 'safari-web-extension://OLD/');
  assert.equal(storedTabs().synced, true);

  await elapse(5, 'the newer copy starts later (a newer start time)'); // started later
  const newer = await startCopy('safari-web-extension://NEW/');
  assert.equal(newer.isOwner(), true);
  assert.equal(storedTabs().synced, false, 'its claim marks the stored tabs unmatched at once');

  // The older copy, still running, sees a tab event under its own ids.
  await assert.rejects(older.mutate((s) => ({ ...s, tabs: { 7: { id: 7, windowId: 9, url: 'https://old-ids.test/', index: 0 } as TabRecord } })), older.StaleError, 'the change fails (it wasn\'t written)');
  assert.equal(older.isOwner(), false, 'it found out at its write');
  assert.deepEqual(Object.keys(storedTabs().tabs), ['1'], 'and wrote nothing');

  await newer.mutate((s) => ({ ...s, tabs: { 42: { id: 42, windowId: 41, url: 'https://a.test/', index: 0 } as TabRecord }, tabSpace: { 42: 'personal' } }));
  await newer.markSynced();
  assert.equal(storedTabs().origin, 'safari-web-extension://NEW/');
  assert.equal(storedTabs().synced, true);
  assert.deepEqual(Object.keys(storedTabs().tabs), ['42']);
  // And it never claims back (a stale copy's changes aren't even made).
  await older.mutate((s) => ({ ...s, tabs: {} }));
  assert.equal(storedTabs().origin, 'safari-web-extension://NEW/');
  assert.equal((await older.recheck()), 'stale');
});

test('copies: a new owner invalidates old tab ids in its one claim, without overwriting a newer claim on failure', async () => {
  for (const outcome of ['ok', 'tabs refused', 'clock corrected', 'newer owner']) {
    local.clear();
    const old = { origin: 'old', since: outcome === 'clock corrected' ? Date.now() + 120_000 : 1 };
    local.set('owner', old);
    local.set('openTabs', { ...old, synced: true, tabs: {} });
    globalThis.chrome = fakeBrowser(fakeApi('safari-web-extension://CLAIM/'));
    const set = chrome.storage.local.set;
    const writes: string[][] = [];
    chrome.storage.local.set = async (values) => {
      writes.push(Object.keys(values).sort());
      if ('openTabs' in values && outcome !== 'ok') {
        if (outcome === 'newer owner') local.set('owner', { origin: 'newest', since: Date.now() + 1000 });
        throw new Error('old tabs refused');
      }
      return set(values);
    };
    const store: Store = await import(`../extension/background/store.ts?claim=${encodeURIComponent(outcome)}`);
    await store.decided();
    const fallback = outcome === 'tabs refused' || outcome === 'clock corrected';
    assert.deepEqual(writes, fallback ? [['openTabs', 'owner'], ['owner']] : [['openTabs', 'owner']]);
    assert.equal(store.isOwner(), outcome !== 'newer owner');
    if (outcome === 'ok') assert.equal(storedTabs().synced, false);
    if (outcome === 'newer owner') assert.equal(local.get('owner').origin, 'newest');
  }
});

test('copies: a copy\'s background starting again keeps what it owns, matched', async () => {
  local.clear();
  const copy = await startCopy('safari-web-extension://SAME/');
  await copy.mutate((s) => ({ ...s, tabs: { 3: { id: 3, windowId: 1, url: 'https://c.test/', index: 0 } as TabRecord } }));
  await copy.markSynced();
  const writes = JSON.stringify(storedTabs());
  // The same copy (same address, same storage.session) after its worker was unloaded:
  // a new module instance, the session kept.
  const session = new Map([['since', (await chrome.storage.session.get('since')).since]]);
  globalThis.chrome = fakeBrowser({ ...fakeApi('safari-web-extension://SAME/'), storage: { ...fakeApi('safari-web-extension://SAME/').storage, session: { get: async (k) => ({ since: session.get('since') }), set: async () => {} } } });
  // A new instance of the module (the query): typed as the module, its address not one tsc resolves.
  const again: Store = await import('../extension/background/store.ts?copy=same-again' as string);
  await again.decided();
  assert.equal(again.isOwner(), true);
  assert.equal(again.isSynced(), true, 'its tabs are still its own and matched: nothing to wait for');
  await again.load();
  const set = chrome.storage.local.set;
  let sets = 0;
  chrome.storage.local.set = async (values) => { sets++; return set(values); };
  await again.markSynced();
  chrome.storage.local.set = set;
  assert.equal(sets, 0, 'no rewrite');
  assert.equal(JSON.stringify(storedTabs()), writes, 'pages keep trusting them');
});

test('copies: a storage error while deciding who owns the state isn\'t kept: it\'s tried again', async () => {
  local.clear();
  globalThis.chrome = fakeBrowser(fakeApi('safari-web-extension://FLAKY/'));
  const get = chrome.storage.local.get;
  let failures = 1;
  chrome.storage.local.get = async (keys) => {
    if (failures-- > 0) throw new Error('SQLite error 5');
    return get(keys);
  };
  const store: Store = await import('../extension/background/store.ts?copy=flaky' as string); // a new instance, as above
  await store.decided();
  assert.equal(store.isOwner(), true);
});

test('copies: a storage error that outlasts deciding leaves the copy unknown, not stale; the next caller tries again', async () => {
  local.clear();
  globalThis.chrome = fakeBrowser(fakeApi('safari-web-extension://DOWN/'));
  const get = chrome.storage.local.get;
  let failures = 4; // all of decide()'s tries
  chrome.storage.local.get = async (keys) => {
    if (failures-- > 0) throw new Error('SQLite error 5');
    return get(keys);
  };
  const store: Store = await import('../extension/background/store.ts?copy=down' as string); // a new instance, as above
  await assert.rejects(store.decided());
  assert.equal(store.isOwner(), false);
  assert.equal(store.isStale(), false, 'its pages aren\'t told to stand down');
  await store.decided();
  assert.equal(store.isOwner(), true);
});

test('copies: an older copy claiming over a newer one is claimed back, with the newer one\'s tabs written again at once', async () => {
  local.clear();
  const newer = await startCopy('safari-web-extension://NEWER/');
  await newer.mutate((s) => ({ ...s, tabs: { 5: { id: 5, windowId: 1, url: 'https://n.test/', index: 0 } as TabRecord } }));
  await newer.markSynced();
  // An older copy's record over it (they started together; it read before the newer one wrote).
  local.set('owner', { origin: 'safari-web-extension://OLDER/', since: 1 });
  local.set('openTabs', { ...storedTabs(), origin: 'safari-web-extension://OLDER/', since: 1, tabs: { 99: { id: 99 } } });
  assert.equal(await newer.recheck(), 'owner');
  assert.equal(newer.isSynced(), true);
  await elapse(20, 'unexamined: was a fixed wait');
  assert.equal(storedTabs().origin, 'safari-web-extension://NEWER/');
  assert.equal(storedTabs().synced, true);
  assert.deepEqual(Object.keys(storedTabs().tabs), ['5']);
});

test('store: a change with nothing new isn\'t written; a real one is, with the tabs\' whole value; a failed write is still retried', async () => {
  local.clear();
  const copy = await startCopy('safari-web-extension://NOOP/');
  await copy.mutate((s) => ({ ...s, tabs: { 5: { id: 5, windowId: 1, url: 'https://e.test/', index: 0, title: 'E' } as TabRecord }, tabSpace: { 5: 'personal' } }));
  const set = chrome.storage.local.set;
  const written: string[][] = [];
  chrome.storage.local.set = async (values) => { written.push(Object.keys(values)); return set(values); };
  // Rebuilt as a tab event does, nothing new in it.
  await copy.mutate((s) => ({ ...s, tabs: { ...s.tabs, 5: { ...s.tabs[5] } }, tabSpace: { ...s.tabSpace } }));
  await copy.mutate((s) => s);
  assert.deepEqual(written, [], 'not written');
  await copy.mutate((s) => ({ ...s, tabs: { ...s.tabs, 5: { ...s.tabs[5], title: 'E2' } } }));
  assert.deepEqual(written, [['openTabs']], 'a new title: written');
  assert.equal(storedTabs().tabs[5].title, 'E2');
  assert.deepEqual(storedTabs().tabSpace, { 5: 'personal' }, 'with the tabs\' spaces');

  let fail = true;
  chrome.storage.local.set = async (values) => {
    if (fail) { fail = false; throw new Error('busy'); }
    // `as`: assert.deepEqual(written, []) above narrowed it to never[] (the strict assert's `asserts actual is T`).
    (written as string[][]).push(Object.keys(values));
    return set(values);
  };
  written.length = 0;
  // Any change to settings (`sidebarWidth` isn't one of Margin's own any more: a theme's now; still a change).
  await copy.mutate((s) => ({ ...s, settings: { ...s.settings, sidebarWidth: 301 } as Settings }));
  await copy.mutate((s) => ({ ...s, settings: { ...s.settings } })); // nothing new: the failed write still goes
  assert.deepEqual(written, [['settings']]);
  assert.equal(local.get('settings').sidebarWidth, 301);
  // No times for Margin.app's queue written after it (the data set's sync went, step f2).
  written.length = 0;
  await elapse(1700, 'a negative check: nothing more written');
  assert.deepEqual(written, [], 'nothing more');
  assert.equal(local.get('dataMeta:settings'), undefined);
  chrome.storage.local.set = set;
});

