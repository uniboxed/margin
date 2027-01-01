// A new version of the extension on its way through the Chrome Web Store (scripts/chrome-store.mts, docs/UPDATES.md "The Chrome
// Web Store"), against a stand-in for Google's side: sent once, never live before its release or before people's Margin can keep up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_FIRST, assertion, idOf, live, oldestApp, open, say, send, storeZip, waits, type Store } from '../scripts/chrome-store.mts';
import type { Release } from '../scripts/updates.mts';
import { OLDEST_APP } from '../extension/shared/oldest-app.ts';

const KEY = JSON.parse(readFileSync(new URL('../extension/engines/chromium/manifest.json', import.meta.url), 'utf8')).key as string;
const ID = 'njeebbcmlenfopaecfbphgcfihbdmkec', NOW = Date.parse('2027-03-10T12:00:00Z'), ZIP = Buffer.from('the zip');
const at = (state: string, crxVersion: string) => ({ state, distributionChannels: [{ crxVersion }] });
const release = (version: string, days: number, more: Partial<Release> = {}): Release => ({ tag_name: `v${version}`, draft: false, prerelease: false, published_at: new Date(NOW - days * 864e5).toISOString(), assets: [], ...more });
/** Google's side: what's live, what's with them, and all that was asked. */
function google(its: { live?: string, sent?: [string, string], uploads?: string[], reads?: string, answers?: string }) {
  const asked: string[] = [], uploads = [...its.uploads ?? ['SUCCEEDED']];
  const store: Store = {
    status: async () => ({ ...(its.live && { publishedItemRevisionStatus: at('PUBLISHED', its.live) }), ...(its.sent && { submittedItemRevisionStatus: at(...its.sent) }), ...(uploads[0] && asked.includes('upload') && { lastAsyncUploadState: uploads.length > 1 ? uploads.shift()! : uploads[0] }) }),
    upload: async (zip) => { assert.equal(zip, ZIP); asked.push('upload'); return { uploadState: uploads.length > 1 ? uploads.shift()! : uploads[0], ...(its.reads && { crxVersion: its.reads }) }; },
    publish: async (type) => { asked.push(type); return { state: its.answers ?? (type === 'STAGED_PUBLISH' ? 'PENDING_REVIEW' : 'PUBLISHED') }; },
    cancel: async () => { asked.push('cancel'); return {}; },
  };
  return { store, asked };
}

test('the store gets the release’s own build, without the key it has itself', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'margin-crx-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const build = (name: string, manifest: object) => {
    mkdirSync(join(dir, name, 'icons'), { recursive: true }); writeFileSync(join(dir, name, 'manifest.json'), JSON.stringify(manifest)); writeFileSync(join(dir, name, 'icons/a.png'), 'a');
    execFileSync('zip', ['-qr', join(dir, `${name}.zip`), '.'], { cwd: join(dir, name) }); return join(dir, `${name}.zip`);
  };
  const out = join(dir, 'out.zip');
  assert.equal(idOf(KEY), ID); // (the one people have, and Margin.app's connector lets in)
  assert.equal(storeZip(build('good', { name: 'Margin', version: '0.3.0', key: KEY }), out), '0.3.0');
  assert.deepEqual(JSON.parse(execFileSync('unzip', ['-p', out, 'manifest.json'], { encoding: 'utf8' })), { name: 'Margin', version: '0.3.0' });
  assert.equal(execFileSync('unzip', ['-p', out, 'icons/a.png'], { encoding: 'utf8' }), 'a');
  assert.throws(() => storeZip(build('other', { version: '0.3.0', key: 'AAAA' }), out), /isn’t Margin’s/);
  assert.throws(() => storeZip(build('nightly', { version: '0.3.0.4', key: KEY }), out), /only a stable one/);
});

test('a new version is sent for review, and never goes live by that', async () => {
  const g = google({ live: '0.2.0', reads: '0.3.0' });
  assert.equal(await send(g.store, ZIP, '0.3.0'), '0.3.0 waits for Google’s review');
  assert.deepEqual(g.asked, ['upload', 'STAGED_PUBLISH']);
});

test('the same version twice is sent once; a newer one takes the place of one still with Google', async () => {
  for (const state of ['PENDING_REVIEW', 'STAGED']) {
    const same = google({ live: '0.2.0', sent: [state, '0.3.0'] });
    assert.match(await send(same.store, ZIP, '0.3.0'), /^0\.3\.0 .* already: left as it is$/); assert.deepEqual(same.asked, []);
    const newer = google({ live: '0.2.0', sent: [state, '0.3.0'] });
    await send(newer.store, ZIP, '0.3.1'); assert.deepEqual(newer.asked, ['cancel', 'upload', 'STAGED_PUBLISH']);
  }
  const old = google({ live: '0.3.0' });
  assert.match(await send(old.store, ZIP, '0.3.0'), /isn’t newer/); assert.deepEqual(old.asked, []);
  const refused = google({ live: '0.2.0', sent: ['REJECTED', '0.3.0'] });
  await send(refused.store, ZIP, '0.3.1'); assert.deepEqual(refused.asked, ['upload', 'STAGED_PUBLISH']);
});

test('a slow upload is waited for; one that fails, or was read as something else, is never sent for review', async () => {
  const slow = google({ uploads: ['UPLOAD_IN_PROGRESS', 'IN_PROGRESS', 'SUCCEEDED'] });
  await send(slow.store, ZIP, '0.3.0', 0); assert.deepEqual(slow.asked, ['upload', 'STAGED_PUBLISH']);
  const failed = google({ uploads: ['FAILED'] });
  await assert.rejects(send(failed.store, ZIP, '0.3.0'), /didn’t take the file \(FAILED\)/); assert.deepEqual(failed.asked, ['upload']);
  const other = google({ reads: '0.2.9' });
  await assert.rejects(send(other.store, ZIP, '0.3.0'), /read version 0\.2\.9/); assert.deepEqual(other.asked, ['upload']);
  await assert.rejects(send(google({ answers: 'REJECTED' }).store, ZIP, '0.3.0'), /wasn’t sent for review/);
});

test('an approved one goes live once its release is public, and only an approved one', async () => {
  const go = async (sent: [string, string], releases: Release[], needs: string | null = null) => { const g = google({ live: '0.2.0', sent }); return [await live(g.store, () => releases, () => needs, NOW), g.asked] as const; };
  assert.deepEqual(await go(['STAGED', '0.3.0'], [release('0.3.0', 0), release('0.2.0', 60)]), ['0.3.0 is live', ['DEFAULT_PUBLISH']]);
  for (const out of [[], [release('0.2.0', 60)], [release('0.3.0', 0, { draft: true, published_at: null })], [release('0.3.0', 0, { prerelease: true })]]) {
    const [said, asked] = await go(['STAGED', '0.3.0'], out); assert.match(said, /once its release is public/); assert.deepEqual(asked, []);
  }
  for (const state of ['PENDING_REVIEW', 'REJECTED', 'CANCELLED']) { const [said, asked] = await go([state, '0.3.0'], [release('0.3.0', 9)]); assert.match(said, /^Nothing to do: 0\.2\.0 is live; 0\.3\.0 /); assert.deepEqual(asked, []); }
  await assert.rejects(live(google({ sent: ['STAGED', '0.3.0'], answers: 'PENDING_REVIEW' }).store, () => [release('0.3.0', 1)], () => null, NOW), /isn’t live/);
});

test('one that needs a new Margin waits until that has been out for a week', () => {
  const week = APP_FIRST / 864e5;
  assert.match(waits('0.3.0', [release('0.3.0', week - 1), release('0.2.0', 60)], '0.3.0', NOW)!, /needs Margin 0\.3\.0/);
  assert.equal(waits('0.3.0', [release('0.3.0', week), release('0.2.0', 60)], '0.3.0', NOW), null);
  assert.equal(waits('0.3.1', [release('0.3.1', 0), release('0.3.0', 20)], '0.3.0', NOW), null); // (people have had 0.3.0 long enough)
  assert.equal(oldestApp(readFileSync(new URL('../extension/shared/oldest-app.ts', import.meta.url), 'utf8')), OLDEST_APP);
  assert.equal(oldestApp("export const OLDEST_APP: string | null = '0.3.0';"), '0.3.0');
  assert.throws(() => oldestApp('export const OTHER = 1;'), /isn’t where it was/);
});

test('it signs in as the service account, asks at Google’s addresses only, and no message has the key or the token', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const key = { client_email: 'store@example.iam.gserviceaccount.com', private_key: privateKey }, asked: [string, string, unknown][] = [];
  let answer = () => Response.json({ publishedItemRevisionStatus: at('PUBLISHED', '0.2.0') });
  const store = await open(key, 'pub-1', (async (url: string, init: RequestInit = {}) => {
    asked.push([init.method ?? 'GET', String(url), init.body]);
    if (String(url).endsWith('/token')) return Response.json({ access_token: 'the-token' });
    assert.equal((init.headers as Record<string, string>).authorization, 'Bearer the-token'); return answer();
  }) as typeof fetch);
  const jwt = new URLSearchParams(asked[0][2] as URLSearchParams).get('assertion')!, [head, claims, sig] = jwt.split('.');
  assert.ok(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, sig, 'base64url'));
  const { iss, scope, aud, exp, iat } = JSON.parse(Buffer.from(claims, 'base64url').toString());
  assert.deepEqual([iss, scope, aud, exp - iat], [key.client_email, 'https://www.googleapis.com/auth/chromewebstore', 'https://oauth2.googleapis.com/token', 600]);
  assert.equal(say(await store.status()), '0.2.0 is live');
  await store.upload(ZIP); await store.publish('STAGED_PUBLISH'); await store.cancel();
  const item = `v2/publishers/pub-1/items/${ID}`, api = 'https://chromewebstore.googleapis.com';
  assert.deepEqual(asked.map(([method, url]) => `${method} ${url}`), ['POST https://oauth2.googleapis.com/token', `GET ${api}/${item}:fetchStatus`, `POST ${api}/upload/${item}:upload`, `POST ${api}/${item}:publish`, `POST ${api}/${item}:cancelSubmission`]);
  assert.equal(asked[3][2], '{"publishType":"STAGED_PUBLISH"}');
  answer = () => Response.json({ error: { message: 'Not yours' } }, { status: 403 });
  await assert.rejects(store.status(), (e: Error) => /403 Not yours/.test(e.message) && !e.message.includes('the-token'));
  assert.notEqual(assertion(key, NOW), assertion(key, NOW + 1e6));
});

test('not set up, it does nothing and nothing fails; a broken key isn’t shown', () => {
  const run = (env: Record<string, string>) => spawnSync(process.execPath, [new URL('../scripts/chrome-store.mts', import.meta.url).pathname, 'status'], { encoding: 'utf8', env: { PATH: process.env.PATH!, ...env } });
  const none = run({}); assert.equal(none.status, 0); assert.match(none.stdout, /isn’t set up/);
  const broken = run({ CHROME_STORE_KEY: 'not-json-secret', CHROME_STORE_PUBLISHER: 'p' }); assert.equal(broken.status, 1); assert.ok(!(broken.stdout + broken.stderr).includes('not-json'));
});

test('the store’s key is only in jobs that main or a version tag runs, with nobody else’s code beside it', () => {
  for (const name of ['store', 'release']) {
    const text = readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), 'utf8');
    const jobs = text.slice(text.indexOf('\njobs:\n')).split(/\n(?=  [a-z]+:\n)/).filter((j) => j.includes('CHROME_STORE_KEY: ${{'));
    assert.equal(jobs.length, 1, name);
    assert.match(jobs[0], /\n    environment: updates\b/);
    assert.doesNotMatch(jobs[0], /npm (ci|install)/);
    assert.doesNotMatch(text, /pull_request/);
  }
});
