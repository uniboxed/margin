// Margin's download, a disk image (scripts/disk-image.sh): what the Finder, the picture and Margin's own window for the
// same step each say about where things stand, and the one name everybody links to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISK } from '../scripts/disk-picture.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bytes = (name: string) => readFileSync(new URL(`../app/platforms/macos/disk-image/${name}`, import.meta.url));
const numbers = (text: string, pattern: RegExp) => { const found = pattern.exec(text); assert.ok(found, String(pattern)); return found.slice(1).map(Number); };
const size = (name: string) => [bytes(name).readUInt32BE(16), bytes(name).readUInt32BE(20)];

test('the app and the folder stand in the same places for the Finder, in the picture, and in Margin', () => {
  const finder = read('app/platforms/macos/disk-image/settings.py'), margin = read('app/platforms/macos/updates/MoveIn.swift');
  assert.deepEqual(numbers(finder, /"Margin\.app": \((\d+), (\d+)\)/), DISK.app);
  assert.deepEqual(numbers(finder, /"Applications": \((\d+), (\d+)\)/), DISK.folder);
  const [wide, high] = numbers(finder, /window_rect = \(\(\d+, \d+\), \((\d+), (\d+)\)\)/);
  assert.deepEqual([wide, high! - 28], DISK.size, 'the picture, and a title bar over it');
  assert.deepEqual(numbers(margin, /static let size = NSSize\(width: (\d+), height: (\d+)\)/), DISK.size);
  assert.deepEqual(numbers(margin, /places = \(app: CGPoint\(x: (\d+), y: (\d+)\)/), DISK.app);
  assert.deepEqual(numbers(margin, /folder: CGPoint\(x: (\d+), y: (\d+)\)\)/), DISK.folder);
  assert.equal(numbers(finder, /icon_size = (\d+)/)[0], 128);
});

test('its pictures are there, in the size of the window', () => {
  assert.deepEqual(size('picture.png'), DISK.size);
  assert.deepEqual(size('picture@2x.png'), DISK.size.map((n) => n * 2));
  assert.equal(bytes('move-in.webp').subarray(8, 12).toString(), 'WEBP');
  assert.equal(bytes('volume.icns').subarray(0, 4).toString(), 'icns');
});

test('what makes it is fetched by its hash only', () => {
  const wants = read('app/platforms/macos/disk-image/requirements.txt').split('\n').filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(wants.map((line) => line.split('==')[0]), ['dmgbuild', 'ds_store', 'mac_alias']);
  for (const line of wants) assert.match(line, /^\w+==[\d.]+ --hash=sha256:[0-9a-f]{64}$/);
  assert.match(read('scripts/disk-image.sh'), /--require-hashes --only-binary :all:/);
});

test('a release has it under the name everybody links to, signed, notarized and stapled; a nightly has none', () => {
  const release = read('.github/workflows/release.yml'), at = release.indexOf('- name: The disk image people download');
  const step = release.slice(at, release.indexOf('\n      - name:', at + 1));
  assert.match(step, /if: inputs\.version == ''/);
  const order = ['disk-image.sh "$APP" out/Margin.dmg', 'notarize.sh out/Margin.dmg', 'staple out/Margin.dmg', 'spctl --assess'].map((part) => step.indexOf(part));
  assert.ok(order.every((n, i) => n > (order[i - 1] ?? -1)), String(order));
  assert.ok(release.indexOf('xcrun stapler staple "$APP"') < at, 'the app in it has its own ticket already');
  for (const doc of ['README.md', 'docs/INSTALL.md']) assert.ok(read(doc).includes('https://github.com/uniboxed/margin/releases/latest/download/Margin.dmg'), doc);
});
