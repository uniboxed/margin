// Stage the bundled UI with five local documents. No installed data or network.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stored } from '../../tests/theme/overlay-fixture.ts';
import { W } from '../../tests/ui/fixtures.ts';

const out = process.argv[2];
const state = stored(false);
const { openTabs } = state;
openTabs.tabs = {};
openTabs.tabSpace = {};
openTabs.activeSpaceByWindow = { [W]: 'home' };
state.spaces = state.spaces.slice(0, 1);
state.settings.toolbarPins = [];
state.pins = [];
state.folders = [];
state.archive = [];
state.favicons = {};
for (let i = 0; i < 5; i++) {
  const bundleId = 'test.margin.doc' + (i + 1), id = i + 11;
  openTabs.tabs[id] = {
    id, index: i, windowId: W, active: i === 4, lastActive: i, title: 'Document ' + (i + 1),
    target: { kind: 'app', bundleId }, url: 'app://' + bundleId, favIconUrl: '',
  };
  openTabs.tabSpace[id] = 'home';
}
const hello = {
  host: 'app-window', windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen',
  platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, nestedTabs: true, sleepTabs: 'close' } },
  state, windows: [{ windowId: W, state: 'fullscreen', focused: true }],
  pageHosted: true, pageState: 'shown', marginPage: null, hostedFrame: [260, 40, 1132, 852],
};
const root = 'dist/app';
const policy = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:;";
const html = readFileSync(join(root, 'overlay.html'), 'utf8');
if (!html.includes('<head>')) throw new Error('Missing head for the fixture network policy');
writeFileSync(join(out, 'fixture.json'), JSON.stringify(hello));
writeFileSync(join(out, 'overlay.html'), html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">'));
for (const file of ['overlay.js', 'arcadia.js']) copyFileSync(join(root, file), join(out, file));
