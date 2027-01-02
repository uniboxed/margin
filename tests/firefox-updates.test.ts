// How Margin's add-on for Firefox finds a newer one (docs/UPDATES.md): the address in its manifest, which can't change once a
// signed one is out, and the list there, made from the releases on GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILES } from '../cloud/updates/src/entry.ts';
import { listText, offer, withAddOn } from '../scripts/firefox-updates.mts';
import type { Release } from '../scripts/updates.mts';

const ID = 'margin@com.unibox.margin';
const release = (tag_name: string, more: Partial<Release> = {}): Release => ({
  tag_name, draft: false, prerelease: false, published_at: '2027-01-02T10:00:00Z', assets: [{ name: `margin-${tag_name.slice(1)}-firefox-extension.xpi`, size: 1 }], ...more,
});

test('the add-on looks at the address that’s handed on, and says nothing in it', () => {
  const { gecko } = JSON.parse(readFileSync(new URL('../extension/engines/gecko/manifest.json', import.meta.url), 'utf8')).browser_specific_settings;
  // (Copies out there ask here: the address stays. Firefox would fill in a %…% with the version, the system or the language.)
  assert.equal(gecko.update_url, 'https://updates.margin.style/firefox.json');
  assert.ok(FILES[new URL(gecko.update_url).pathname].whole(listText(null)));
});

test('the newest release with an add-on first; no draft, nightly or other release', () => {
  const found = withAddOn([
    release('v0.2.1'), release('v0.10.0'), release('v0.2.0', { assets: [] }), release('v0.11.0', { draft: true, published_at: null }),
    release('v0.12.0', { prerelease: true }), release('nightly', { prerelease: true }), release('v0.3'), release('x0.4.0'),
  ]);
  assert.deepEqual(found.map((r) => r.tag), ['v0.10.0', 'v0.2.1']);
});

test('only a signed one is offered, by its own version and what it needs, with its hash', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'margin-xpi-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const of = { tag: 'v0.2.0', version: '0.2.0', name: 'margin-0.2.0-firefox-extension.xpi' };
  let n = 0;
  const xpi = (signed: boolean, version = '0.2.0.5099', id = ID) => {
    const src = join(dir, String(++n));
    mkdirSync(join(src, 'META-INF'), { recursive: true });
    writeFileSync(join(src, 'manifest.json'), JSON.stringify({ version, browser_specific_settings: { gecko: { id, strict_min_version: '140.0' } } }));
    if (signed) writeFileSync(join(src, 'META-INF/mozilla.rsa'), 'x');
    execFileSync('zip', ['-qr', join(dir, `${n}.xpi`), '.'], { cwd: src });
    return join(dir, `${n}.xpi`);
  };
  assert.equal(offer(xpi(false), of), null);
  const { addons } = JSON.parse(listText(offer(xpi(true), of)));
  const [{ update_hash, ...rest }] = addons[ID].updates;
  assert.match(update_hash, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(rest, {
    version: '0.2.0.5099', applications: { gecko: { strict_min_version: '140.0' } },
    update_link: 'https://github.com/uniboxed/margin/releases/download/v0.2.0/margin-0.2.0-firefox-extension.xpi',
  });
  assert.throws(() => offer(xpi(true, '0.2.1.5100'), of), /version 0\.2\.1/);
  assert.throws(() => offer(xpi(true, '0.2.0.5099', 'someone@else'), of), /someone@else/);
  assert.deepEqual(JSON.parse(listText(null)), { addons: { [ID]: { updates: [] } } });
});
