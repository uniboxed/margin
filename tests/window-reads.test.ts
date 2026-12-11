// A window's outer size and its screen's, as Margin's pages read them: WebKit asks its app for each and the page waits
// for the answer (Margin.app's main thread, busiest as a space is switched). Read once and kept till the window's size
// changes (ui/behaviors/peek.ts `zonePx`), never at each drawing or pointer position: read so, they held the page
// 4-42 ms each, three or four times a space switch (2026-12-11, timed: a swipe's settle stalled).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const READS = /\b(outerWidth|outerHeight|screenX|screenY|screenLeft|screenTop)\b|\bscreen\??\.(width|height|availWidth|availHeight|availLeft|availTop)\b/;
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.ts$/.test(name) ? [path] : [];
});

test('a window\'s outer size and its screen\'s are read in one place, kept till the window resizes', () => {
  const found = ['app/shared', 'extension/shared'].flatMap(files).flatMap((path) =>
    readFileSync(path, 'utf8').split('\n').map((line, i) => ({ path, line: i + 1, text: line })).filter(({ text }) => READS.test(text) && !/^\s*(\/\/|\*)/.test(text)));
  // (extension/shared/view.ts revealZone: the rule, taking the sizes as arguments.)
  const reads = found.filter(({ path }) => !path.endsWith('extension/shared/view.ts'));
  assert.deepEqual(reads.map(({ path }) => path), ['app/shared/ui/behaviors/peek.ts'], JSON.stringify(reads));
  assert.match(reads[0].text, /zone \?\?=/, 'kept once read');
  const peek = readFileSync('app/shared/ui/behaviors/peek.ts', 'utf8');
  assert.match(peek, /rt\.listen\(win, 'resize', \(\) => \{ zone = null; \}\)/, 'read again once the window resizes');
});
