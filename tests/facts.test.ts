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
  const asked = /pub struct Line \{([^}]*)\}/.exec(core)![1].match(/pub (\w+):/g)!.map((m) => m.slice(4, -1));
  for (const [of, file] of [['the build', facts()], ['the fixture', JSON.parse(read('tests/fixtures/facts.json'))]] as const) {
    assert.deepEqual(Object.keys(file), ['v', 'lines'], of);
    assert.ok(file.lines.length, of);
    for (const line of file.lines) {
      assert.deepEqual(Object.keys(line), asked, `${of}: ${line.id}`);
      assert.ok(line.name && line.text && Array.isArray(line.words), `${of}: ${line.id}`);
    }
    assert.equal(new Set(file.lines.map((l: { id: string }) => l.id)).size, file.lines.length, of);
  }
  assert.ok(core.includes(`pub const FILE: &str = "${FACTS_FILE}";`) && APP_FILES.includes(FACTS_FILE));
});
