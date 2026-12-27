// The system's light or dark as Margin.app says it (`systemAppearance`, MarginWindowController.saySystemAppearance):
// its web view draws in the shown space's own light or dark, so the page's media query isn't the system's. The app
// host keeps what's said (ui/host-app.ts `systemDark`) and draws again only when it changes; the runtime draws a
// space that follows the system (one sliding in, a Library card) in it (ui/runtime.ts systemDark).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppHost } from '../app/shared/ui/host-app.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { smallState, W } from './ui/fixtures.ts';
import { MAC } from './support/app-platform.ts';

test('the app host: the system\'s light or dark as said, none until it is; drawn again only as it changes', () => {
  const stored = toStorage(smallState(), ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'safari-web-extension://margin', since: 1, synced: true });
  const hello = { windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: MAC, state: stored, windows: [], theme: null, host: 'app-window' };
  const host = createAppHost({ hello, post: async () => ({ ok: true }) });
  let drawn = 0;
  host.onState(() => { drawn++; });
  assert.equal(host.systemDark, null, 'none said: the page\'s own media query');
  host.receive({ type: 'systemAppearance', dark: true });
  assert.deepEqual([host.systemDark, drawn], [true, 1]);
  host.receive({ type: 'systemAppearance', dark: true });
  assert.equal(drawn, 1, 'the same again: nothing drawn');
  host.receive({ type: 'systemAppearance', dark: false });
  assert.deepEqual([host.systemDark, drawn], [false, 2]);
  host.receive({ type: 'systemAppearance', dark: 'yes' });
  assert.deepEqual([host.systemDark, drawn], [null, 3], 'what isn\'t a yes or no: none');
  host.destroy();
});
