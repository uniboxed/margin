// Margin.app and its extension get their new versions by different clocks (docs/UPDATES.md "App and extension a version
// apart"): the browser brings the extension's, the person's restart the app's. So each has to go on with what the other
// was when it was given out: tests/link-versions/ has that for each version (scripts/link-record.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { linkNow, RECORDS, type LinkRecord } from '../scripts/link-record.mts';
import { compareVersions, readVersion } from '../scripts/updates.mts';
import { OLDEST_APP, withOldestApp } from '../extension/shared/oldest-app.ts';

const named = (dir: string, end: string) => readdirSync(dir).filter((f) => f.endsWith(end)).map((f) => f.slice(0, -end.length));
const records = named(RECORDS, '.json').map((version) => ({ version, ...JSON.parse(readFileSync(join(RECORDS, `${version}.json`), 'utf8')) as LinkRecord }));
const now = linkNow();
const gone = (before: string[], after: string[]) => before.filter((x) => !after.includes(x));

test('the newest extension still does all that the Margins people have ask of it', () => {
  for (const app of records) {
    if (OLDEST_APP && compareVersions(app.version, OLDEST_APP) < 0) continue;
    const lost = [...gone(app.requests, now.requests), ...gone(app.toExtension, now.toExtension), ...(app.link === now.link ? [] : [`link version ${app.link}`])];
    assert.deepEqual(lost, [], `Margin ${app.version} needs these of the extension. Keep them, or raise OLDEST_APP (extension/shared/oldest-app.ts) above ${app.version}: people on it are then told to update.`);
  }
});

test('the newest Margin still takes what the extensions people have send it', () => {
  for (const its of records) {
    assert.deepEqual(gone(its.toApp, now.toApp), [], `The extension of ${its.version} sends these. A store can take weeks to bring the next one: keep them as long as that one may be in use.`);
    assert.equal(its.link, now.link, `The extension of ${its.version} speaks link version ${its.link}: an app that only knows ${now.link} drops it. Take both, or add to version ${its.link} instead.`);
  }
});

test('each version given out from 0.2.0 on is written down', () => {
  const versions = records.map((r) => r.version);
  assert.ok(versions.includes('0.2.0') && versions.every((v) => readVersion(v)?.length === 3));
  assert.deepEqual(gone(named(join(import.meta.dirname, '../docs/releases'), '.md').filter((v) => readVersion(v)), versions), [], 'node scripts/link-record.mts <version>, with its release notes');
  for (const r of records) assert.ok(r.requests.length > 20 && r.toExtension.length >= 7 && r.toApp.length >= 11, `${r.version}: read whole`);
});

test('the oldest app is a version given out, and the hello has it only then', () => {
  assert.ok(OLDEST_APP === null || readVersion(OLDEST_APP)?.length === 3);
  assert.deepEqual(withOldestApp({ k: 'hello' }), OLDEST_APP === null ? { k: 'hello' } : { k: 'hello', needsApp: OLDEST_APP });
});
