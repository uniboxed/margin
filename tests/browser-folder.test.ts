import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { bundleBrowsers } from '../scripts/browser-folder.ts';
import { upgradeWhenIdle } from '../extension/background/upgrade.ts';

test('the folder and the running worker carry the same build, and only this version’s signed file is included', () => {
  const root = mkdtempSync(join(tmpdir(), 'margin-package-'));
  try {
    const out = join(root, 'resources'), folder = join(out, 'Browser', 'Margin');
    mkdirSync(join(root, 'chromium'));
    mkdirSync(join(root, 'signed'));
    writeFileSync(join(root, 'chromium', 'manifest.json'), JSON.stringify({ version: '7', background: { service_worker: 'background.bundle.js' } }));
    writeFileSync(join(root, 'chromium', 'background.bundle.js'), 'start();');
    // (As scripts/sign-firefox.sh names them.)
    const files = { 'margin-7.99-firefox.xpi': 'older', 'margin-7.100-firefox.xpi': 'signed', 'margin-7.1.200-firefox.xpi': 'another version', 'margin-70.300-firefox.xpi': 'another version' };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'signed', name), text);
    bundleBrowsers(root, out, 701);
    assert.equal(readFileSync(join(folder, 'margin-build.txt'), 'utf8'), '701');
    assert.equal(readFileSync(join(folder, 'background.bundle.js'), 'utf8'), 'globalThis.marginBuild = 701;\nstart();');
    assert.equal(readFileSync(join(out, 'Browser', 'Margin.xpi'), 'utf8'), 'signed');
    for (const name of ['margin-7.99-firefox.xpi', 'margin-7.100-firefox.xpi']) rmSync(join(root, 'signed', name));
    bundleBrowsers(root, out, 702);
    assert.equal(existsSync(join(out, 'Browser', 'Margin.xpi')), false);
    assert.equal(readFileSync(join(root, 'chromium', 'background.bundle.js'), 'utf8'), 'start();');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('an update waits until no page is in use, even across repeated requests', async () => {
  let change = () => {}, reloads = 0;
  const pages: {url?: string}[] = [{url:'https://example.com'}, {}];
  const upgrade = upgradeWhenIdle({ query: async () => pages, listen: fn => { change = fn; }, reload: () => { reloads++; } }, 701);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  assert.equal(upgrade(701), false);
  assert.equal(upgrade(702), true);
  assert.equal(upgrade(702), false);
  await tick();
  assert.equal(reloads, 0);
  pages.shift();
  change();
  await tick();
  assert.equal(reloads, 0);
  pages.shift();
  change();
  await tick();
  assert.equal(reloads, 1);
});
