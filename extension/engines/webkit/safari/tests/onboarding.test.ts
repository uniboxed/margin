// extension/engines/webkit/safari/onboarding.ts: what the extension tells Margin's Mac app (its
// set-up window), against a fake browser API (Safari's profile).
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { fakeBrowser } from '../../../../../tests/fake-browser.ts';
import { elapse } from '../../../../../tests/support/wait.ts';

// What was sent to the app: Margin's own messages (any, as types/browser.d.ts has them), each with the app it went to.
const sent: Record<string, any>[] = [];
let allSites = false;
let appOpen = true;
let failing = false;
globalThis.chrome = fakeBrowser({
  runtime: {
    getURL: (path) => `safari-web-extension://test/${path}`,
    getManifest: () => ({}),
    sendNativeMessage: async (app, message) => {
      if (failing) throw new Error('no native app');
      sent.push({ app, ...message });
      return { ok: true, appOpen };
    },
  },
  // As Safari answers: its "every website" grants *://*/*, and '<all_urls>' stays not granted (2026-12-31).
  permissions: { contains: async ({ origins }) => origins!.every((o) => o !== '<all_urls>') && allSites },
  storage: { local: { get: async () => ({}), set: async () => {} } },
});

let silent = false; // Safari never answering a message of the copy's
const answers = chrome.runtime.sendNativeMessage;
chrome.runtime.sendNativeMessage = ((app: string, message: object) => (silent ? new Promise(() => {}) : answers(app, message))) as typeof answers;

const onboarding = await import('../onboarding.ts');
const types = () => sent.map((m) => (m.type === 'status' ? `status:${m.allSites}` : m.name));


test('onboarding: access is reported when it changes (first at start), events as they happen (once for two reports)', async () => {
  await onboarding.reportAccess();
  await onboarding.reportAccess();
  allSites = true;
  await onboarding.reportAccess();
  assert.deepEqual(types(), ['status:false', 'status:true'], 'only changes');
  assert.ok(sent.every((m) => m.app === 'com.unibox.margin' && m.v === 1 && Number.isFinite(m.at)));
  onboarding.reportEvent('marginNewTabPage');
  onboarding.reportEvent('marginNewTabPage'); // the same tab, from its page too
  onboarding.reportEvent('cmdTKey');
  await elapse(5, 'unexamined: was a fixed wait');
  assert.deepEqual(types().slice(2), ['marginNewTabPage', 'cmdTKey']);
});

test('onboarding: the app closed (or none: a temporary extension) → access is tried again later, and at once when an event finds it open', async () => {
  sent.length = 0;
  appOpen = false;
  allSites = false;
  await onboarding.reportAccess();
  await onboarding.reportAccess();
  assert.deepEqual(types(), ['status:false'], 'not heard: waits before trying again');
  onboarding.reportEvent('safariNewTab');
  await elapse(5, 'unexamined: was a fixed wait');
  assert.deepEqual(types(), ['status:false', 'safariNewTab'], 'events still go: the app may have opened since');
  appOpen = true;
  onboarding.reportEvent('marginNewWindowPage');
  await elapse(5, 'unexamined: was a fixed wait');
  await elapse(5, 'unexamined: was a fixed wait');
  assert.deepEqual(types(), ['status:false', 'safariNewTab', 'marginNewWindowPage', 'status:false'], 'the app is open now: access again');
  await onboarding.reportAccess();
  assert.equal(sent.length, 4, 'heard: no more until it changes');
  appOpen = false;
  allSites = true;
  await onboarding.reportAccess();
  appOpen = true;
  allSites = false;
  await onboarding.reportAccess();
  assert.deepEqual(types().slice(4), ['status:true', 'status:false'], 'not heard, but changed since: sent at once');
  failing = true;
  allSites = true;
  await onboarding.reportAccess(); // no app at all: fails quietly
  failing = false;
  await onboarding.reportAccess({ force: true }); // (heard: nothing left to look at)
});

test('onboarding: allowed in Safari’s settings, which says nothing of it: seen within seconds, with no page loading, and looked at no longer', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 60 * 60_000 });
  const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 500) { mock.timers.tick(500); await new Promise((r) => setImmediate(r)); } };
  // (A background of its own: the one above looks by the real clock.)
  const fresh = '../onboarding.ts?fresh', onboarding = await import(fresh) as typeof import('../onboarding.ts');
  try {
    appOpen = true;
    allSites = false;
    await onboarding.reportAccess();
    sent.length = 0;
    onboarding.watchAccess();
    await pass(20_000);
    assert.deepEqual(types(), [], 'heard already, and nothing changed: nothing said');
    allSites = true;
    await pass(2500);
    assert.deepEqual(types(), ['status:true']);
    await pass(60_000);
    assert.deepEqual(types(), ['status:true'], 'said once');
    // Taken back (the browser says so), then allowed again: looked at again.
    allSites = false;
    await onboarding.reportAccess();
    allSites = true;
    await pass(2500);
    assert.deepEqual(types(), ['status:true', 'status:false', 'status:true']);
    // A message Safari never answers: not waited for for good.
    allSites = false;
    silent = true;
    void onboarding.reportAccess();
    await pass(4000);
    silent = false;
    allSites = true;
    await pass(20_000);
    assert.equal(types().at(-1), 'status:true');
  } finally {
    silent = false;
    mock.timers.reset();
  }
});
