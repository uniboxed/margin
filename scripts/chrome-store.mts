// Margin's extension in the Chrome Web Store, by Google's own interface for it (docs/UPDATES.md "The Chrome Web Store").
//   node scripts/chrome-store.mts zip <chromium-extension.zip> <out.zip>   a release's build as the store takes it
//   node scripts/chrome-store.mts next [<chromium-extension.zip>] [--now]  whatever is due: the approved one goes live once its release is
//                                                                          public, and the newest (that zip, else the newest release's) goes
//                                                                          to Google's review if its extension is another one. --now: a
//                                                                          running review makes way for it
//   node scripts/chrome-store.mts status                                   what's live, and what's with Google
//   node scripts/chrome-store.mts version                                  what browsers get from the store now (`none`: nothing). No key needed
// The key of the store's service account is read from CHROME_STORE_KEY (its JSON), the publisher's id from CHROME_STORE_PUBLISHER.
// Without them nothing is done. The store's page (texts, pictures, answers on privacy) can only be changed by hand: docs/store-listing.md.
import { execFileSync } from 'node:child_process';
import { createHash, createSign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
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

/** A version there and sent for review, marked not to go live by that. Nothing may be with Google as this is called. */
async function send(store: Store, zip: Buffer, version: string, pause: number): Promise<string> {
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

/** The stable versions anybody can download, the newest first. */
const stable = (releases: Release[]) => releases.filter((r) => !r.draft && !r.prerelease && r.published_at && r.tag_name[0] === 'v' && readVersion(r.tag_name.slice(1))?.length === 3)
  .sort((a, b) => compareVersions(b.tag_name.slice(1), a.tag_name.slice(1)));
const buildName = (version: string) => `margin-${version}-chromium-extension.zip`;

/** The oldest app an extension says it works with, from its source (extension/shared/oldest-app.ts). */
export function oldestApp(source: string): string | null {
  const its = source.match(/^export const OLDEST_APP: string \| null = (?:null|'([\d.]+)');/m);
  if (!its) throw Error('OLDEST_APP isn’t where it was: extension/shared/oldest-app.ts');
  return its[1] ?? null;
}
/** Why an approved version has to wait. Null: it can go live. Never before its release is public; and where it needs an app that
 *  has only just come out, a week after that one, so that the Margins people have are new enough when their browser brings it. */
export function waits(version: string, releases: Release[], needs: string | null, now = Date.now()): string | null {
  const out = stable(releases);
  if (!out.some((r) => r.tag_name === `v${version}`)) return `${version} is approved. It goes live once its release is public`;
  if (!needs || out.some((r) => compareVersions(r.tag_name.slice(1), needs) >= 0 && now - Date.parse(r.published_at!) >= APP_FIRST)) return null;
  return `${version} is approved and needs Margin ${needs}, which hasn’t been out for a week: it goes live then`;
}

/** Every file of a build by what's in it, its manifest without the version and the key: two builds of one extension are the same here. */
function filesOf(zip: string): Map<string, string> {
  const work = mkdtempSync(join(tmpdir(), 'margin-store-'));
  try {
    execFileSync('unzip', ['-q', resolve(zip), '-d', work]);
    const files = (readdirSync(work, { recursive: true }) as string[]).filter((f) => statSync(join(work, f)).isFile()).sort();
    return new Map(files.map((f) => {
      if (f !== 'manifest.json') return [f, createHash('sha256').update(readFileSync(join(work, f))).digest('hex')];
      const { version, key, ...rest } = JSON.parse(readFileSync(join(work, f), 'utf8')); return [f, JSON.stringify(rest)];
    }));
  } finally { rmSync(work, { recursive: true, force: true }); }
}
export const sameExtension = (a: string, b: string) => { const x = filesOf(a), y = filesOf(b); return x.size === y.size && [...x].every(([f, its]) => y.get(f) === its); };

/** What's on GitHub: its releases, the Chromium build of one anybody can download (a path; null: there is none), and the oldest app a
 *  version works with. */
export type GitHub = { releases(): Release[], build(version: string): string | null, needs(version: string): string | null };
/** One look at the store, and whatever is due there: what was done, or is waited for. Google looks at one version at a time, and its
 *  review is never stopped for a newer one, or versions every few days would never get through it. `now`, for an urgent fix: it is.
 *  `ours`: the version to send, whose release isn't public yet; else it's the newest that is. */
export async function next(store: Store, github: GitHub, { ours = null, now = false, at = Date.now(), pause = 5000 }: { ours?: string | null, now?: boolean, at?: number, pause?: number } = {}): Promise<string[]> {
  const releases = github.releases(), out = stable(releases), said: string[] = [];
  const newest = ours ?? out.find((r) => r.assets.some((a) => a.name === buildName(r.tag_name.slice(1))))?.tag_name.slice(1) ?? null;
  const before = await store.status(), sent = before.submittedItemRevisionStatus, its = versionOf(sent), state = sent?.state ?? '';
  let live = versionOf(before.publishedItemRevisionStatus), open = ['PENDING_REVIEW', 'STAGED'].includes(state);
  const newer = (than: string | null) => !!newest && (!than || compareVersions(newest, than) > 0);
  if ((open && !its) || (before.takenDown && !now)) return [say(before)]; // (Somebody has to look at that first.)

  if (state === 'STAGED' && its) {
    const why = waits(its, releases, github.needs(its), at);
    if (!why) {
      const went = (await store.publish('DEFAULT_PUBLISH')).state;
      if (!/^PUBLISHED/.test(went)) throw Error(`${its} was approved, but it isn’t live (${went})`);
      said.push(`${its} is live`); live = its; open = false;
    // (Its release never came out, and there's a newer version: it makes way.)
    } else if (!now && (out.some((r) => r.tag_name === `v${its}`) || !newer(its))) return [why];
  }
  if (!newer(live)) return said.length ? said : [say(before)];
  if (state === 'PENDING_REVIEW' && newer(its) && !now) return [`${say(before)}; ${newest} goes after it`];
  // (The one there already. Turned down or taken back, it's sent again only when somebody asks for it.)
  if (its && its !== live && !newer(its) && !(now && !open && its === newest)) return [say(before)];

  const build = github.build(newest!); if (!build) throw Error(`Margin ${newest} has no Chromium build`);
  const same = (other: string | null) => { const theirs = other && github.build(other); return !!theirs && sameExtension(build, theirs); };
  if (same(live)) return [...said, `${newest} has the same extension as ${live}, which is live: nothing to send`];
  if (state === 'REJECTED' && !now && same(its)) return [`${say(before)}; ${newest} has the same extension: not sent`];
  const work = mkdtempSync(join(tmpdir(), 'margin-store-'));
  try {
    const zip = join(work, 'margin.zip'), version = storeZip(build, zip);
    if (version !== newest) throw Error(`The build of ${newest} says it’s ${version}`);
    if (open) { await store.cancel(); said.push(`${its} makes way`); }
    return [...said, await send(store, readFileSync(zip), version, pause)];
  } finally { rmSync(work, { recursive: true, force: true }); }
}

/** What Chrome, Edge and Brave get from the store now, asked as they ask: Google's update address, for everybody. Null: nothing there. */
export async function inStore(ask: typeof fetch = fetch): Promise<string | null> {
  const r = await ask(`https://clients2.google.com/service/update2/crx?response=updatecheck&acceptformat=crx3&prodversion=150.0.0.0&x=id%3D${OURS}%26v%3D0.0.0%26uc`);
  const text = await r.text(), app = new RegExp(`<app [^>]*appid="${OURS}"[^>]*>`).exec(text)?.[0];
  const version = /<updatecheck [^>]*\bversion="([^"]*)"/.exec(text)?.[1];
  if (r.ok && app?.includes('status="ok"') && readVersion(version)?.length === 3) return version!;
  if (r.ok && app && (app.includes('status="error-unknownApplication"') || /<updatecheck [^>]*status="noupdate"/.test(text))) return null;
  throw Error(`Google’s update address answered something else (${r.status})`);
}

async function main(what?: string, ...args: string[]) {
  const now = args.includes('--now'), files = args.filter((a) => a !== '--now');
  if (what === 'zip' && args.length === 2) return console.log(`${args[1]}: version ${storeZip(args[0], args[1])}, as the store takes it`);
  if (what === 'version' && !args.length) return console.log(await inStore() ?? 'none');
  if (!(what === 'next' && files.length <= 1) && !(what === 'status' && !args.length)) throw Error('node scripts/chrome-store.mts zip <chromium.zip> <out.zip> | next [<chromium.zip>] [--now] | status | version');
  const { CHROME_STORE_KEY: key, CHROME_STORE_PUBLISHER: publisher } = process.env;
  if (!key || !publisher) return console.log('::notice::The Chrome Web Store isn’t set up for this (docs/UPDATES.md “The Chrome Web Store”): nothing done.');
  let account; try { account = JSON.parse(key); } catch { throw Error('CHROME_STORE_KEY isn’t a service account’s JSON key'); } // (Not with the parser's own words: they have a piece of it.)
  const store = await open(account, publisher);
  if (what === 'status') return console.log(say(await store.status()));
  const gh = (...a: string[]) => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 1 << 28 }), work = mkdtempSync(join(tmpdir(), 'margin-builds-'));
  try {
    const ours = files[0] ? /^margin-([\d.]+)-chromium-extension\.zip$/.exec(basename(files[0]))?.[1] : null;
    if (files[0] && !ours) throw Error(`${files[0]} isn’t named as a release’s Chromium build`);
    let all: Release[] | undefined;
    const releases = () => all ??= JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/releases?per_page=100`)).flat() as Release[];
    const build = (version: string) => {
      if (version === ours) return files[0];
      const name = buildName(version), to = join(work, name);
      if (!releases().some((r) => !r.draft && r.tag_name === `v${version}` && r.assets.some((a) => a.name === name))) return null;
      if (!existsSync(to)) gh('release', 'download', `v${version}`, '--repo', REPO, '--dir', work, '--pattern', name);
      return to;
    };
    const needs = (version: string) => oldestApp(gh('api', '-H', 'Accept: application/vnd.github.raw+json', `repos/${REPO}/contents/extension/shared/oldest-app.ts?ref=v${version}`));
    for (const line of await next(store, { releases, build, needs }, { ours, now })) console.log(line);
  } finally { rmSync(work, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(...process.argv.slice(2)); } catch (e) { console.error(`::error::${(e as Error).message}`); process.exit(1); }
}
