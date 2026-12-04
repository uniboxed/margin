// Decisions, one file each (decisions/README.md): DECISIONS.md is closed and stays as written, every decision since
// 2026-12-04 is its own file in decisions/, named and headed the one way, so two pull requests never edit the same lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// DECISIONS.md as it was closed (line endings as LF, so a Windows checkout reads the same). A change to it is a new file
// in decisions/ instead; only a deliberate fix of DECISIONS.md itself updates this.
const CLOSED = 'a105129c2769cabb4488440374cbf0b800d093fc8b00bdeb68b903206bc5121a';
const NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
const HEAD = /^# .+ \(`[^`]+`, \d{4}-\d{2}-\d{2}\)$|^# .+ \(\d{4}-\d{2}-\d{2}\)$/;
const OWN = new Set(['README.md', 'follow-ups.md']);

const text = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

test('DECISIONS.md stays as it was closed: new decisions go in decisions/, one file each', () => {
  const hash = createHash('sha256').update(text('DECISIONS.md')).digest('hex');
  assert.equal(hash, CLOSED, 'DECISIONS.md changed: put the decision in its own file in decisions/ (decisions/README.md says how), not in DECISIONS.md');
});

test('each decision file: named YYYY-MM-DD-short-name.md, its first line the decision with its date', () => {
  const files = readdirSync(join(ROOT, 'decisions')).filter((n) => !OWN.has(n));
  for (const n of files) {
    assert.match(n, NAME, `decisions/${n}: name it YYYY-MM-DD-short-name.md (lower case, words joined by -)`);
    const first = text(`decisions/${n}`).split('\n')[0];
    assert.match(first, HEAD, `decisions/${n}: its first line is "# <decision> (\`<branch>\`, YYYY-MM-DD)"`);
    assert.ok(first.includes(n.slice(0, 10)), `decisions/${n}: the date in its first line is the one in its name`);
  }
});

test('the open follow-ups and the folder\'s own guide are there', () => {
  assert.match(text('decisions/follow-ups.md').split('\n')[0], /^# Follow-ups/);
  assert.match(text('decisions/README.md'), /one file each/i);
});
