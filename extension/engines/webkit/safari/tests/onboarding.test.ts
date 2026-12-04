// extension/engines/webkit/safari/onboarding.ts: what the extension tells Margin's Mac app (its
// set-up window), against a fake browser API (Safari's profile).
import { test } from 'node:test';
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
  // Asked by origin (onboarding.ts).
  permissions: { contains: async ({ origins }) => (origins![0] === '<all_urls>' ? allSites : false) },
  storage: { local: { get: async () => ({}), set: async () => {} } },
});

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
});
