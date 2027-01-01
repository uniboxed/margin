// Margin's extension in the Chrome Web Store, by Google's own interface for it (docs/UPDATES.md "The Chrome Web Store").
//   node scripts/chrome-store.mts zip <chromium-extension.zip> <out.zip>   a release's build as the store takes it
//   node scripts/chrome-store.mts send <chromium-extension.zip>            there, and sent for Google's review. It never goes live by itself
//   node scripts/chrome-store.mts live                                     the approved one goes live, if its release is public (`gh`)
//   node scripts/chrome-store.mts status                                   what's live, and what's with Google
// The key of the store's service account is read from CHROME_STORE_KEY (its JSON), the publisher's id from CHROME_STORE_PUBLISHER.
// Without them nothing is done. The store's page (texts, pictures, answers on privacy) can only be changed by hand: docs/store-listing.md.
import { execFileSync } from 'node:child_process';
import { createHash, createSign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compareVersions, readVersion, REPO, type Release } from './updates.mts';

const API = 'https://chromewebstore.googleapis.com', TOKEN = 'https://oauth2.googleapis.com/token', SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
/** How long a version of the app is out before an extension that needs it goes live: time for a restart. */
export const APP_FIRST = 7 * 24 * 3600e3;

/** An extension's id, as Chrome makes it from the key in its manifest. */
export const idOf = (key: string) => [...createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
const OURS = idOf(JSON.parse(readFileSync(new URL('../extension/engines/chromium/manifest.json', import.meta.url), 'utf8')).key);

/** The release's Chromium build without the `key` in its manifest, which the store refuses (it has the key itself). Nothing else differs. */
export function storeZip(from: string, to: string): string {
  const work = mkdtempSync(join(tmpdir(), 'margin-store-'));
  try {
    execFileSync('unzip', ['-q', resolve(from), '-d', work]);
    const { key, ...manifest } = JSON.parse(readFileSync(join(work, 'manifest.json'), 'utf8'));
    if (!key || idOf(key) !== OURS) throw Error(`${from} isn’t Margin’s Chromium build`);
    if (readVersion(manifest.version)?.length !== 3) throw Error(`${from} is version ${manifest.version}: only a stable one goes to the store`);
    writeFileSync(join(work, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    rmSync(resolve(to), { force: true });
    execFileSync('zip', ['-qrX', resolve(to), '.'], { cwd: work });
    return manifest.version;
  } finally { rmSync(work, { recursive: true, force: true }); }
}

type Revision = { state: string, distributionChannels?: { crxVersion?: string }[] };
type Status = { publishedItemRevisionStatus?: Revision, submittedItemRevisionStatus?: Revision, lastAsyncUploadState?: string, takenDown?: boolean, warned?: boolean };
export type Store = { status(): Promise<Status>, upload(zip: Buffer): Promise<{ uploadState: string, crxVersion?: string }>, publish(type: 'STAGED_PUBLISH' | 'DEFAULT_PUBLISH'): Promise<{ state: string, warningInfo?: { warnings?: { reason?: string, description?: string }[] } }>, cancel(): Promise<unknown> };
const versionOf = (r?: Revision) => r?.distributionChannels?.map((c) => c.crxVersion).find(Boolean) ?? null;

/** What the service account proves itself with, for a token that lasts an hour. */
export function assertion(key: { client_email: string, private_key: string }, now = Date.now()): string {
  const part = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url'), at = Math.floor(now / 1000);
  const text = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: SCOPE, aud: TOKEN, iat: at, exp: at + 600 })}`;
  return `${text}.${createSign('RSA-SHA256').update(text).sign(key.private_key, 'base64url')}`;
}
export async function open(key: { client_email: string, private_key: string }, publisher: string, ask: typeof fetch = fetch): Promise<Store> {
  // (What Google answers with is said, what was asked with never is: the token and the key stay out of every message.)
  const read = async (what: string, r: Response) => {
    const text = await r.text(); let its: any = {}; try { its = text ? JSON.parse(text) : {}; } catch { /* (not JSON: said below) */ }
    if (!r.ok) throw Error(`The store, ${what}: ${r.status} ${its.error?.message ?? its.error_description ?? (text.slice(0, 200) || r.statusText)}`);
    return its;
  };
  const { access_token: token } = await read('signing in', await ask(TOKEN, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion(key) }) }));
  const item = `v2/publishers/${encodeURIComponent(publisher)}/items/${OURS}`, headers = { authorization: `Bearer ${token}` };
  const post = (what: string, body?: object) => ask(`${API}/${item}:${what}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) }).then((r) => read(what, r));
  return {
    status: () => ask(`${API}/${item}:fetchStatus`, { headers }).then((r) => read('its state', r)),
    upload: (zip) => ask(`${API}/upload/${item}:upload`, { method: 'POST', headers: { ...headers, 'content-type': 'application/zip' }, body: new Uint8Array(zip) }).then((r) => read('uploading', r)),
    publish: (publishType) => post('publish', { publishType }),
    cancel: () => post('cancelSubmission'),
  };
}

const WITH_GOOGLE: Record<string, string> = { PENDING_REVIEW: 'waits for Google’s review', STAGED: 'is approved and not live yet', REJECTED: 'was turned down by Google (their mail says why)', CANCELLED: 'was taken back' };
export const say = (s: Status) => [
  versionOf(s.publishedItemRevisionStatus) ? `${versionOf(s.publishedItemRevisionStatus)} is live` : 'nothing is live',
  ...(s.submittedItemRevisionStatus ? [`${versionOf(s.submittedItemRevisionStatus)} ${WITH_GOOGLE[s.submittedItemRevisionStatus.state] ?? s.submittedItemRevisionStatus.state}`] : []),
  ...(s.takenDown ? ['the store has taken Margin down (its mail says why)'] : []), ...(s.warned ? ['the store has a warning for Margin (its mail says which)'] : []),
].join('; ');

/** A version there and sent for review. Said twice, it's sent once. One still under review makes way for a newer one. */
export async function send(store: Store, zip: Buffer, version: string, pause = 5000): Promise<string> {
  const before = await store.status(), live = versionOf(before.publishedItemRevisionStatus), sent = before.submittedItemRevisionStatus, its = versionOf(sent);
  if (live && compareVersions(version, live) <= 0) return `${version} isn’t newer than ${live}, which is live: left as it is`;
  const open = sent && ['PENDING_REVIEW', 'STAGED'].includes(sent.state);
  if (open && its && compareVersions(version, its) <= 0) return `${its} ${WITH_GOOGLE[sent.state]} already: left as it is`;
  if (open) await store.cancel();
  let { uploadState: state, crxVersion } = await store.upload(zip);
  for (let i = 0; /IN_PROGRESS$/.test(state); i++) {
    if (i === 60) throw Error('The store hasn’t taken the file in yet. Once it has: send it again');
    await new Promise((go) => setTimeout(go, pause)); state = (await store.status()).lastAsyncUploadState ?? state;
  }
  if (state !== 'SUCCEEDED') throw Error(`The store didn’t take the file (${state})`);
  if (crxVersion && crxVersion !== version) throw Error(`The store read version ${crxVersion}, not ${version}`);
  const { state: now, warningInfo } = await store.publish('STAGED_PUBLISH');
  for (const w of warningInfo?.warnings ?? []) console.error(`The store says: ${w.reason ?? ''} ${w.description ?? ''}`.trim());
  if (!['PENDING_REVIEW', 'STAGED'].includes(now)) throw Error(`${version} is there, but it wasn’t sent for review (${now})`);
  return `${version} ${WITH_GOOGLE[now]}`;
}

/** The oldest app an extension says it works with, from its source (extension/shared/oldest-app.ts). */
export function oldestApp(source: string): string | null {
  const its = source.match(/^export const OLDEST_APP: string \| null = (?:null|'([\d.]+)');/m);
  if (!its) throw Error('OLDEST_APP isn’t where it was: extension/shared/oldest-app.ts');
  return its[1] ?? null;
}
/** Why an approved version has to wait. Null: it can go live. Never before its release is public; and where it needs an app that
 *  has only just come out, a week after that one, so that the Margins people have are new enough when their browser brings it. */
export function waits(version: string, releases: Release[], needs: string | null, now = Date.now()): string | null {
  const out = releases.filter((r) => !r.draft && !r.prerelease && r.published_at && r.tag_name[0] === 'v' && readVersion(r.tag_name.slice(1))?.length === 3);
  if (!out.some((r) => r.tag_name === `v${version}`)) return `${version} is approved. It goes live once its release is public`;
  if (!needs || out.some((r) => compareVersions(r.tag_name.slice(1), needs) >= 0 && now - Date.parse(r.published_at!) >= APP_FIRST)) return null;
  return `${version} is approved and needs Margin ${needs}, which hasn’t been out for a week: it goes live then`;
}
export async function live(store: Store, releases: () => Release[], needs: (version: string) => string | null, now = Date.now()): Promise<string> {
  const before = await store.status(), its = before.submittedItemRevisionStatus, version = versionOf(its);
  if (its?.state !== 'STAGED' || !version) return `Nothing to do: ${say(before)}`;
  const why = waits(version, releases(), needs(version), now); if (why) return why;
  const { state } = await store.publish('DEFAULT_PUBLISH');
  if (!/^PUBLISHED/.test(state)) throw Error(`${version} was approved, but it isn’t live (${state})`);
  return `${version} is live`;
}

async function main(what?: string, ...args: string[]) {
  if (what === 'zip' && args.length === 2) return console.log(`${args[1]}: version ${storeZip(args[0], args[1])}, as the store takes it`);
  if (!['send', 'live', 'status'].includes(what ?? '') || (what === 'send') !== (args.length === 1)) throw Error('node scripts/chrome-store.mts zip <chromium.zip> <out.zip> | send <chromium.zip> | live | status');
  const { CHROME_STORE_KEY: key, CHROME_STORE_PUBLISHER: publisher } = process.env;
  if (!key || !publisher) return console.log('::notice::The Chrome Web Store isn’t set up for this (docs/UPDATES.md “The Chrome Web Store”): nothing done.');
  let account; try { account = JSON.parse(key); } catch { throw Error('CHROME_STORE_KEY isn’t a service account’s JSON key'); } // (Not with the parser's own words: they have a piece of it.)
  const store = await open(account, publisher), gh = (...a: string[]) => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (what === 'status') return console.log(say(await store.status()));
  if (what === 'live') return console.log(await live(store, () => JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/releases?per_page=100`)).flat(),
    (version) => oldestApp(gh('api', '-H', 'Accept: application/vnd.github.raw+json', `repos/${REPO}/contents/extension/shared/oldest-app.ts?ref=v${version}`))));
  const work = mkdtempSync(join(tmpdir(), 'margin-store-'));
  try { const zip = join(work, 'margin.zip'), version = storeZip(args[0], zip); console.log(await send(store, readFileSync(zip), version)); } finally { rmSync(work, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(...process.argv.slice(2)); } catch (e) { console.error(`::error::${(e as Error).message}`); process.exit(1); }
}
