// A new version of the extension on its way through the Chrome Web Store (scripts/chrome-store.mts, docs/UPDATES.md "The Chrome
// Web Store"), against a stand-in for Google's side: sent once, only if it's another extension, after the one Google is looking at, and never
// live before its release or before people's Margin can keep up.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_FIRST, assertion, idOf, inStore, next, oldestApp, open, sameExtension, say, storeZip, waits, type Store } from '../scripts/chrome-store.mts';
import type { Release } from '../scripts/updates.mts';
import { OLDEST_APP } from '../extension/shared/oldest-app.ts';

const KEY = JSON.parse(readFileSync(new URL('../extension/engines/chromium/manifest.json', import.meta.url), 'utf8')).key as string;
const ID = 'njeebbcmlenfopaecfbphgcfihbdmkec', NOW = Date.parse('2027-03-10T12:00:00Z');
const DIR = mkdtempSync(join(tmpdir(), 'margin-crx-')); after(() => rmSync(DIR, { recursive: true, force: true }));
const at = (state: string, crxVersion: string) => ({ state, distributionChannels: [{ crxVersion }] });
const release = (version: string, days: number, more: Partial<Release> = {}): Release => ({ tag_name: `v${version}`, draft: false, prerelease: false, published_at: new Date(NOW - days * 864e5).toISOString(), assets: [{ name: `margin-${version}-chromium-extension.zip`, size: 1 }], ...more });
/** A Chromium build, with `text` as all there is in it. */
function build(name: string, manifest: object, text = 'a') {
  const dir = join(DIR, name), zip = `${dir}.zip`; if (existsSync(zip)) return zip;
  mkdirSync(join(dir, 'icons'), { recursive: true }); writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest)); writeFileSync(join(dir, 'icons/a.png'), text);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: dir }); return zip;
}
/** GitHub's side: what's released, and what each version's extension has in it (none said: one of its own). */
const github = (releases: Release[], { has = {}, needs = null, ours = null }: { has?: Record<string, string>, needs?: string | null, ours?: string | null } = {}) => ({
  releases: () => releases, needs: () => needs,
  build: (v: string) => v === ours || releases.some((r) => !r.draft && r.tag_name === `v${v}`) ? build(`${v}-${has[v] ?? v}`, { name: 'Margin', version: v, key: KEY }, has[v] ?? v) : null,
});
/** Google's side: what's live, what's with them, and all that was asked. */
function google(its: { live?: string, sent?: [string, string], uploads?: string[], reads?: string, answers?: string, down?: boolean }) {
  const asked: string[] = [], uploads = [...its.uploads ?? ['SUCCEEDED']];
  const store: Store = {
    status: async () => ({ ...(its.down && { takenDown: true }), ...(its.live && { publishedItemRevisionStatus: at('PUBLISHED', its.live) }), ...(its.sent && { submittedItemRevisionStatus: at(...its.sent) }), ...(uploads[0] && asked.includes('upload') && { lastAsyncUploadState: uploads.length > 1 ? uploads.shift()! : uploads[0] }) }),
    upload: async (zip) => { assert.equal(zip.toString('latin1', 0, 2), 'PK'); asked.push('upload'); return { uploadState: uploads.length > 1 ? uploads.shift()! : uploads[0], ...(its.reads && { crxVersion: its.reads }) }; },
    publish: async (type) => { asked.push(type); return { state: its.answers ?? (type === 'STAGED_PUBLISH' ? 'PENDING_REVIEW' : 'PUBLISHED') }; },
    cancel: async () => { asked.push('cancel'); return {}; },
  };
  return { store, asked };
}

test('the store gets the release’s own build, without the key it has itself', () => {
  const out = join(DIR, 'out.zip');
  assert.equal(idOf(KEY), ID); // (the one people have, and Margin.app's connector lets in)
  assert.equal(storeZip(build('good', { name: 'Margin', version: '0.3.0', key: KEY }), out), '0.3.0');
  assert.deepEqual(JSON.parse(execFileSync('unzip', ['-p', out, 'manifest.json'], { encoding: 'utf8' })), { name: 'Margin', version: '0.3.0' });
  assert.equal(execFileSync('unzip', ['-p', out, 'icons/a.png'], { encoding: 'utf8' }), 'a');
  assert.throws(() => storeZip(build('other', { version: '0.3.0', key: 'AAAA' }), out), /isn’t Margin’s/);
  assert.throws(() => storeZip(build('nightly', { version: '0.3.0.4', key: KEY }), out), /only a stable one/);
});

test('two builds are the same extension when nothing but the version differs', () => {
  const one = build('same-1', { name: 'Margin', version: '0.3.0', key: KEY });
  assert.ok(sameExtension(one, build('same-2', { name: 'Margin', version: '0.3.1', key: KEY })));
  assert.ok(sameExtension(one, build('same-3', { name: 'Margin', version: '0.3.1' })), 'as the store has it, without the key');
  assert.ok(!sameExtension(one, build('same-4', { name: 'Margin', version: '0.3.1', key: KEY, permissions: ['tabs'] })));
  assert.ok(!sameExtension(one, build('same-5', { name: 'Margin', version: '0.3.1', key: KEY }, 'b')));
  const more = join(DIR, 'same-5'); writeFileSync(join(more, 'icons/a.png'), 'a'); writeFileSync(join(more, 'b.js'), ''); execFileSync('zip', ['-qr', join(DIR, 'same-6.zip'), '.'], { cwd: more });
  assert.ok(!sameExtension(one, join(DIR, 'same-6.zip')) && !sameExtension(join(DIR, 'same-6.zip'), one), 'a file more');
});

/** One look, and what was asked of the store in it. */
async function look(its: Parameters<typeof google>[0], releases: Release[], more: Parameters<typeof github>[1] & { now?: boolean } = {}) {
  const g = google(its), said = await next(g.store, github(releases, more), { ours: more.ours, now: more.now, at: NOW, pause: 0 });
  return [said.join(' | '), g.asked] as const;
}
const SEND = ['upload', 'STAGED_PUBLISH'];

test('a new version is sent with its draft, for review only: it never goes live by that', async () => {
  const before = [release('0.2.0', 60)];
  assert.deepEqual(await look({ live: '0.2.0', reads: '0.3.0' }, before, { ours: '0.3.0' }), ['0.3.0 waits for Google’s review', SEND]);
  assert.deepEqual(await look({}, before, { ours: '0.3.0' }), ['0.3.0 waits for Google’s review', SEND], 'the first one ever');
  for (const state of ['PENDING_REVIEW', 'STAGED', 'REJECTED', 'CANCELLED']) assert.deepEqual((await look({ live: '0.2.0', sent: [state, '0.3.0'] }, before, { ours: '0.3.0' }))[1], [], `${state}: the same one twice is sent once`);
  for (const v of ['0.2.0', '0.1.9']) assert.deepEqual((await look({ live: '0.2.0' }, before, { ours: v }))[1], [], 'nothing newer');
});

test('the same extension under a new number isn’t sent', async () => {
  const has = { '0.3.0': 'x', '0.3.1': 'x', '0.3.2': 'y' };
  for (const ours of [null, '0.3.1']) {
    const [said, asked] = await look({ live: '0.3.0' }, [release('0.3.0', 9), ...(ours ? [] : [release('0.3.1', 1)])], { has, ours });
    assert.equal(said, '0.3.1 has the same extension as 0.3.0, which is live: nothing to send'); assert.deepEqual(asked, []);
  }
  assert.deepEqual((await look({ live: '0.3.0' }, [release('0.3.2', 0), release('0.3.1', 1), release('0.3.0', 9)], { has }))[1], SEND);
  assert.deepEqual((await look({ live: '0.3.0' }, [release('0.3.1', 1)], { has }))[1], SEND, 'what’s live isn’t on GitHub any more: nobody can say it’s the same');
});

test('a running review is never stopped: the newest goes after it, by a later look', async () => {
  const releases = [release('0.3.2', 0), release('0.3.1', 2), release('0.3.0', 4), release('0.2.0', 60)];
  const [said, asked] = await look({ live: '0.2.0', sent: ['PENDING_REVIEW', '0.3.0'] }, releases);
  assert.equal(said, '0.2.0 is live; 0.3.0 waits for Google’s review; 0.3.2 goes after it'); assert.deepEqual(asked, []);
  assert.deepEqual((await look({ live: '0.2.0', sent: ['PENDING_REVIEW', '0.3.0'] }, releases, { ours: '0.3.3' }))[1], [], 'nor by a new draft');
  assert.deepEqual(await look({ live: '0.2.0', sent: ['STAGED', '0.3.0'] }, releases), ['0.3.0 is live | 0.3.2 waits for Google’s review', ['DEFAULT_PUBLISH', ...SEND]], 'approved: live first, then the newest, the ones between left out');
  assert.deepEqual(await look({ live: '0.2.0', sent: ['STAGED', '0.3.0'] }, releases, { has: { '0.3.0': 'x', '0.3.2': 'x' } }), ['0.3.0 is live | 0.3.2 has the same extension as 0.3.0, which is live: nothing to send', ['DEFAULT_PUBLISH']]);
});

test('for an urgent fix, asked for by hand, the running review makes way', async () => {
  const releases = [release('0.3.1', 0), release('0.3.0', 4), release('0.2.0', 60)], now = true;
  for (const state of ['PENDING_REVIEW', 'STAGED']) assert.deepEqual((await look({ live: '0.2.0', sent: [state, '0.3.1'] }, releases.slice(0, 1).map((r) => ({ ...r, draft: true })), { now }))[1], [], `${state}: nothing newer to make way for`);
  assert.deepEqual(await look({ live: '0.2.0', sent: ['PENDING_REVIEW', '0.3.0'] }, releases, { now }), ['0.3.0 makes way | 0.3.1 waits for Google’s review', ['cancel', ...SEND]]);
  assert.deepEqual((await look({ live: '0.2.0', sent: ['PENDING_REVIEW', '0.3.0'] }, releases, { now, has: { '0.2.0': 'x', '0.3.1': 'x' } }))[1], [], 'not for one that’s live already');
  assert.deepEqual((await look({ live: '0.2.0', sent: ['REJECTED', '0.3.1'] }, releases, { now }))[1], SEND, 'one turned down, sent again once what Google asked for is put right');
});

test('an approved one goes live once its release is public; one whose release never came out makes way', async () => {
  const old = release('0.2.0', 60), at3 = { live: '0.2.0', sent: ['STAGED', '0.3.0'] as [string, string] };
  assert.deepEqual(await look(at3, [release('0.3.0', 0), old]), ['0.3.0 is live', ['DEFAULT_PUBLISH']]);
  for (const out of [[], [old], [release('0.3.0', 0, { draft: true, published_at: null }), old], [release('0.3.0', 0, { prerelease: true }), old]]) {
    const [said, asked] = await look(at3, out); assert.match(said, /once its release is public/); assert.deepEqual(asked, []);
  }
  assert.deepEqual(await look(at3, [release('0.3.1', 0), old]), ['0.3.0 makes way | 0.3.1 waits for Google’s review', ['cancel', ...SEND]]);
  assert.deepEqual((await look(at3, [old], { ours: '0.3.1' }))[1], ['cancel', ...SEND], 'for a newer draft too');
  const waiting = await look(at3, [release('0.3.1', 0), release('0.3.0', 1), old], { needs: '0.3.0' });
  assert.match(waiting[0], /needs Margin 0\.3\.0/); assert.deepEqual(waiting[1], [], 'out, and waiting for people’s Margin: the newer one waits too');
  await assert.rejects(look({ ...at3, answers: 'PENDING_REVIEW' }, [release('0.3.0', 1)]), /isn’t live/);
});

test('one that was turned down or taken back isn’t sent again by itself; a newer one is, if it’s another extension', async () => {
  const releases = [release('0.3.1', 0), release('0.3.0', 4), release('0.2.0', 60)];
  for (const state of ['REJECTED', 'CANCELLED']) {
    const [said, asked] = await look({ live: '0.2.0', sent: [state, '0.3.0'] }, releases.slice(1)); assert.match(said, /^0\.2\.0 is live; 0\.3\.0 was /); assert.deepEqual(asked, []);
    assert.deepEqual((await look({ live: '0.2.0', sent: [state, '0.3.0'] }, releases))[1], SEND);
  }
  const [said, asked] = await look({ live: '0.2.0', sent: ['REJECTED', '0.3.0'] }, releases, { has: { '0.3.0': 'x', '0.3.1': 'x' } });
  assert.match(said, /turned down.*0\.3\.1 has the same extension: not sent$/); assert.deepEqual(asked, []);
  assert.match((await look({ live: '0.2.0', down: true }, releases))[0], /taken Margin down/);
  assert.deepEqual((await look({ live: '0.2.0', down: true }, releases))[1], [], 'somebody reads why first');
});

test('a slow upload is waited for; one that fails, or was read as something else, is never sent for review', async () => {
  const go = async (its: Parameters<typeof google>[0], fails?: RegExp) => { const g = google(its), going = next(g.store, github([], { ours: '0.3.0' }), { ours: '0.3.0', pause: 0 }); await (fails ? assert.rejects(going, fails) : going); return g.asked; };
  assert.deepEqual(await go({ uploads: ['UPLOAD_IN_PROGRESS', 'IN_PROGRESS', 'SUCCEEDED'] }), SEND);
  assert.deepEqual(await go({ uploads: ['FAILED'] }, /didn’t take the file \(FAILED\)/), ['upload']);
  assert.deepEqual(await go({ reads: '0.2.9' }, /read version 0\.2\.9/), ['upload']);
  assert.deepEqual(await go({ answers: 'REJECTED' }, /wasn’t sent for review/), SEND);
  const g = google({}); await assert.rejects(next(g.store, { ...github([]), build: () => build('wrong', { version: '0.2.0', key: KEY }) }, { ours: '0.3.0' }), /says it’s 0\.2\.0/); assert.deepEqual(g.asked, []);
});

test('what browsers get from the store is read where they ask', async () => {
  const ask = (text: string, status = 200) => inStore((async (url: string) => { assert.match(url, /^https:\/\/clients2\.google\.com\/service\/update2\/crx\?/); assert.ok(url.includes(ID)); return new Response(text, { status }); }) as typeof fetch);
  const app = (status: string, check = '') => `<?xml version="1.0"?><gupdate protocol="2.0"><daystart elapsed_days="1"/><app appid="${ID}" cohort="1::" status="${status}">${check}</app></gupdate>`;
  assert.equal(await ask(app('ok', '<updatecheck codebase="https://x.test/a.crx" fp="1.a" status="ok" version="0.3.0"/>')), '0.3.0');
  assert.equal(await ask(app('ok', '<updatecheck status="noupdate"/>')), null);
  assert.equal(await ask(app('error-unknownApplication')), null, 'not in the store, or taken down');
  for (const [text, status] of [['', 200], ['<html>Sorry</html>', 200], [app('ok', '<updatecheck status="ok" version="0.3.0"/>'), 503], [app('ok', '<updatecheck version="1.2"/>'), 200], [app('ok', '<updatecheck version="0.3.0"/>').replace(ID, 'a'.repeat(32)), 200]] as const) await assert.rejects(ask(text, status), /something else/);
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
  await store.upload(Buffer.from('the zip')); await store.publish('STAGED_PUBLISH'); await store.cancel();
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
