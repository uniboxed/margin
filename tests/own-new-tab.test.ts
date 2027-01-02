// The browser's own new tab for a new tab Margin.app doesn't take (each engine's capabilities' `ownNewTab`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPABILITIES } from '../extension/shared/any-engine-capabilities.ts';

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

test('Safari\'s start page, Chrome\'s new tab, none for Edge, Brave or Firefox', (t) => {
  const as = (userAgent: string) => t.mock.getter(globalThis.navigator, 'userAgent', () => userAgent);
  assert.equal(CAPABILITIES.safari.ownNewTab(), 'favorites://');
  as(CHROME);
  assert.equal(CAPABILITIES.chrome.ownNewTab(), 'chrome://new-tab-page/');
  t.mock.restoreAll();
  as(`${CHROME} Edg/156.0.0.0`);
  assert.equal(CAPABILITIES.chrome.ownNewTab(), null, 'Edge: its own is Margin\'s page again; left blank');
  t.mock.restoreAll();
  as(CHROME);
  Object.defineProperty(globalThis.navigator, 'brave', { value: {}, configurable: true });
  t.after(() => { delete (globalThis.navigator as { brave?: unknown }).brave; });
  assert.equal(CAPABILITIES.chrome.ownNewTab(), null, 'Brave: Chrome\'s address shows Google\'s page there');
  assert.equal(CAPABILITIES.firefox.ownNewTab(), null);
});
