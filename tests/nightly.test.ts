// Whether a nightly is due, and which ones stay (scripts/nightly.mts, .github/workflows/nightly.yml).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { due, isPart, leaves, type Facts } from '../scripts/nightly.mts';
import type { Release } from '../scripts/updates.mts';

const zip = (v: string) => `Margin-${v}-macOS.zip`, pair = (v: string) => [zip(v), `${zip(v)}.sig`];
const release = (tag_name: string, names: string[], more: Partial<Release> = {}): Release => ({ tag_name, draft: false, prerelease: tag_name === 'nightly', published_at: '2027-01-05T00:00:00Z', assets: names.map((name) => ({ name, size: 9 })), ...more });
const facts = (more: Partial<Facts> = {}): Facts => ({ tag: 'v0.2.0', changes: 14, releases: [release('v0.2.0', pair('0.2.0'))], since: () => ['app/shared/ui/shell.ts'], checked: 'success', ...more });

test('a nightly is due: something new in Margin.app, and CI passed', () => {
  assert.deepEqual(due(facts()), { version: '0.2.0.14' });
  let from = '';
  due(facts({ since: (f) => { from = f; return []; } }));
  assert.equal(from, 'v0.2.0', 'the first: since the stable one');
  due(facts({ releases: [release('v0.2.0', pair('0.2.0')), release('nightly', pair('0.2.0.9'))], since: (f) => { from = f; return []; } }));
  assert.equal(from, 'nightly', 'then since the last');
});

test('none is, and why', () => {
  const why = (more: Partial<Facts>) => { const is = due(facts(more)); return 'why' in is ? is.why : is.version; };
  assert.match(why({ releases: [] }), /isn't out/);
  assert.match(why({ releases: [release('v0.2.0', pair('0.2.0'), { draft: true })] }), /isn't out/, 'a draft');
  assert.match(why({ tag: 'v0.1.0', releases: [release('v0.1.0', [zip('0.1.0')])] }), /can't update itself/, 'the version before Margin updated itself');
  assert.match(why({ changes: 0 }), /nothing since/);
  for (const checked of ['failure', 'cancelled', null]) assert.match(why({ checked }), /CI hasn't passed/);
  assert.match(why({ releases: [release('v0.2.0', pair('0.2.0')), release('nightly', pair('0.2.0.14'))] }), /is out already/);
  assert.match(why({ since: () => ['docs/UPDATES.md', 'app/platforms/macos/shell/tests/tests.swift', 'tests/nightly.test.ts', 'app/platforms/windows/src/main.rs', '.github/workflows/ci.yml'] }), /nothing in Margin.app/);
});

test('what Margin.app is made of', () => {
  for (const f of ['app/platforms/macos/updates/Updates.swift', 'extension/manifest.json', 'scripts/safari.sh', 'scripts/build.ts', 'Cargo.lock', 'package-lock.json', 'docs/releases/0.2.0.md']) assert.ok(isPart(f), f);
  for (const f of ['README.md', 'app/README.md', 'decisions/a.md', 'scripts/quick-test.mts', 'tools/app-tests/e2e.swift', 'cloud/updates/src/entry.ts']) assert.ok(!isPart(f), f);
});

test('the last three nightlies stay, each with its signature', () => {
  assert.deepEqual(leaves(['0.2.0.9', '0.2.0.14', '0.2.0.100'].flatMap(pair)), []);
  assert.deepEqual(leaves(['0.2.0.9', '0.2.0.14', '0.2.1.1', '0.2.0.100'].flatMap(pair)), pair('0.2.0.9'), 'by their numbers, not their letters');
  assert.deepEqual(leaves([zip('0.2.0.20'), ...pair('0.2.0.19'), ...pair('0.2.0.18'), ...pair('0.2.0.17')]), [zip('0.2.0.20')], 'one that never got its signature');
  assert.deepEqual(leaves([...pair('0.2.0.3'), 'something.txt']), ['something.txt']);
});

test('the key is only for the jobs that sign, from main or a version tag', () => {
  for (const name of ['updates', 'nightly']) {
    const text = readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), 'utf8');
    const jobs = text.slice(text.indexOf('\njobs:\n')).split(/\n(?=  [a-z]+:\n)/).filter((j) => j.includes('MARGIN_UPDATE_KEY: ${{'));
    assert.equal(jobs.length, 1, name);
    assert.match(jobs[0], /\n    environment: updates /);
    assert.doesNotMatch(jobs[0], /npm (ci|install)/, 'nothing of others’ code beside it');
    assert.doesNotMatch(text, /pull_request/);
  }
});
