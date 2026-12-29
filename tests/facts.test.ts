// What Margin knows about itself (scripts/facts.ts → core/chat/facts.rs): what the build writes and the file the core's own
// tests read have one shape, and it's what the core reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FACTS_FILE, facts } from '../scripts/facts.ts';
import { APP_FILES } from '../scripts/build.ts';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the build’s facts and the core’s test file have the core’s shape, each id once', () => {
  const core = read('app/shared/core/src/chat/facts.rs');
  const kinds = [...core.matchAll(/"(\w+)" => Kind::/g)].map((m) => m[1]);
  assert.ok(kinds.length > 4 && kinds.includes('setting'), 'the core\'s kinds are found');
  for (const [of, file] of [['the build', facts()], ['the fixture', JSON.parse(read('tests/fixtures/facts.json'))]] as const) {
    assert.ok(file.v === 1 && file.lines.length, of);
    for (const line of file.lines) {
      assert.ok(kinds.includes(line.kind), `${of}: ${line.id} is a ${line.kind}, which the core passes over`);
      assert.ok(line.id && line.name && line.text && Array.isArray(line.words), `${of}: ${line.id}`);
    }
    assert.equal(new Set(file.lines.map((l: { id: string }) => l.id)).size, file.lines.length, of);
  }
  assert.ok(core.includes(`pub const FILE: &str = "${FACTS_FILE}";`) && APP_FILES.includes(FACTS_FILE));
});
