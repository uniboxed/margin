// Margin's own updates, the side that gives them out (docs/UPDATES.md): the key, an archive's signature, the feed, a
// nightly's number. What the app does with them: app/platforms/macos/updates/.
//   node scripts/updates.mts key [--secret]    makes the key, into this Mac's Keychain, once. Prints the public half alone.
//                                              --secret: hands the key to `gh secret set` too, for the release workflows
//   node scripts/updates.mts app <Margin.app>  whether that app can go on updating itself, and is signed as it has to be (a Mac)
//   node scripts/updates.mts sign <zip>        → <zip>.sig beside it: its signature, length, version, oldest macOS and the Macs it's for (any
//                                              computer with Node and unzip)
//   node scripts/updates.mts feed <out.xml>    the feed of what's released on GitHub now (`--empty`: of nothing), signed. `--store=<version>`:
//                                              what the Chrome Web Store has (`none`: nothing); not said: as in the one there
//   node scripts/updates.mts store <feed.xml>  what that feed says the Chrome Web Store has (`none`: nothing)
//   node scripts/updates.mts check <feed.xml>  whether the app would take that feed, by the public key
//   node scripts/updates.mts info              what the app's Info.plist has for it (scripts/safari.sh)
//   node scripts/updates.mts nightly           the version a nightly of HEAD has; nothing if nothing changed since the last stable
// The private key is never printed, never on a command line and never in a file: MARGIN_UPDATE_KEY (the workflows'
// secret), else the Keychain.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign as edSign, verify as edVerify, type KeyObject } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const REPO = 'uniboxed/margin';
export const APP = 'com.unibox.margin';
/** Where the app looks, the key it goes by, and where an error's place goes if the person says so (cloud/errors). `feed` and
 *  `errors` can't change once a version is out that has them. */
export const UPDATES: { feed: string, elsewhere: string, key: string, errors: string } =
  JSON.parse(readFileSync(new URL('../app/platforms/macos/updates/updates.json', import.meta.url), 'utf8'));
const SERVICE = 'Margin updates', ACCOUNT = 'margin-update-key';

/** What an app that's given out has in its Info.plist: where it looks and what it goes by. Checked before anything is
 *  unpacked, the feed as well as the archive; nothing said about the Mac; when to look is Margin's own (margin-core). */
export const INFO: Record<string, string | boolean | number> = {
  SUFeedURL: UPDATES.feed, MarginUpdatesElsewhere: UPDATES.elsewhere, SUPublicEDKey: UPDATES.key,
  SUEnableAutomaticChecks: false, SUEnableSystemProfiling: false, SUAllowsAutomaticUpdates: false,
  SUVerifyUpdateBeforeExtraction: true, SURequireSignedFeed: true, SURequireFeedBundleIdentifier: true, SUSignedFeedFailureExpirationInterval: 0,
  SUAllowsPackageUpdates: false, SUAllowsKeyRotationBeforeExtraction: false,
  MarginErrors: UPDATES.errors,
};
export const infoPlist = (info = INFO) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${Object.entries(info).map(([k, v]) => `<key>${k}</key>${typeof v === 'string' ? `<string>${xml(v)}</string>` : typeof v === 'number' ? `<integer>${v}</integer>` : v ? '<true/>' : '<false/>'}`).join('\n')}
</dict></plist>`;

// ---- versions (as margin-core updates/version.rs reads them) ----

export function readVersion(text: unknown): number[] | null {
  if (typeof text !== 'string' || !/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2,3}$/.test(text)) return null;
  const n = text.split('.').map(Number);
  return n.some((v) => v > 65535) || n[3] === 0 ? null : n;
}
export const isNightly = (v: string) => readVersion(v)?.length === 4;
export function compareVersions(a: string, b: string) {
  const x = readVersion(a), y = readVersion(b);
  if (!x || !y) throw Error(`Not a version: ${x ? b : a}`);
  for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
/** `tag`: the last stable version's before HEAD; `changes`: the commits since. Null: nothing changed. */
export function nightlyVersion(tag: string, changes: number) {
  const stable = tag.replace(/^v/, '');
  if (readVersion(stable)?.length !== 3) throw Error(`Not a stable version: ${tag}`);
  if (!Number.isSafeInteger(changes) || changes < 0 || changes > 65535) throw Error(`${changes} changes since ${tag}: a version's number goes to 65535, so a stable version is due`);
  return changes ? `${stable}.${changes}` : null;
}

// ---- the key (Ed25519: its 32-byte seed in base64, as the framework's own tools keep one) ----

const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex'), SPKI = Buffer.from('302a300506032b6570032100', 'hex');
export function privateKey(seed: string): KeyObject {
  const raw = Buffer.from(seed.trim(), 'base64');
  if (raw.length !== 32) throw Error('The update key isn’t one (32 bytes in base64)');
  return createPrivateKey({ key: Buffer.concat([PKCS8, raw]), format: 'der', type: 'pkcs8' });
}
export const publicHalf = (key: KeyObject) => createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(SPKI.length).toString('base64');
const publicKey = (half: string) => createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(half, 'base64')]), format: 'der', type: 'spki' });
export const signData = (data: Buffer, key: KeyObject) => edSign(null, data, key).toString('base64');
export const isSigned = (data: Buffer, signature: string, half = UPDATES.key) => {
  const raw = Buffer.from(signature, 'base64');
  return raw.length === 64 && edVerify(null, data, publicKey(half), raw);
};

/** The key itself, checked against the public half the app has: any other would sign what no Margin takes. */
function theKey(half = UPDATES.key) {
  const seed = process.env.MARGIN_UPDATE_KEY || fromKeychain();
  if (!seed) throw Error('No update key: MARGIN_UPDATE_KEY isn’t set, and this Mac’s Keychain has none');
  const key = privateKey(seed);
  if (publicHalf(key) !== half) throw Error('The update key isn’t the one Margin goes by (app/platforms/macos/updates/updates.json)');
  return key;
}
function fromKeychain() {
  if (process.platform !== 'darwin') return null;
  try {
    return execFileSync('/usr/bin/security', ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}
function makeKey(secret: boolean) {
  let seed = fromKeychain();
  if (!seed) {
    const der = generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' });
    seed = der.subarray(PKCS8.length).toString('base64');
    // (By its standard input: a command line can be read by every program while it runs.)
    execFileSync('/usr/bin/security', ['-i'], {
      input: `add-generic-password -s "${SERVICE}" -a "${ACCOUNT}" -l "Margin update key" -j "Signs Margin's updates. It can't be replaced: keep a copy in your password manager." -w "${seed}"\n`,
      stdio: ['pipe', 'ignore', 'inherit'],
    });
    if (fromKeychain() !== seed) throw Error('The Keychain didn’t take the key');
    console.error('Made, and kept in this Mac’s Keychain (“Margin update key”).');
  } else console.error('There is one already (“Margin update key” in this Mac’s Keychain): kept.');
  if (secret) {
    execFileSync('gh', ['secret', 'set', 'MARGIN_UPDATE_KEY', '--repo', REPO, '--env', 'updates'], { input: seed, stdio: ['pipe', 'ignore', 'inherit'] });
    console.error('Handed to GitHub (MARGIN_UPDATE_KEY, for the `updates` environment only).');
  }
  console.log(publicHalf(privateKey(seed)));
}

// ---- an archive ----

/** `hardware`: what it needs of the Mac beside the macOS (`minimum`): `arm64` (Apple silicon), or nothing. */
export type Signed = { version: string, minimum: string, hardware: '' | 'arm64', length: number, signature: string };
export const sigText = (s: Signed) => `version="${s.version}" minimumSystemVersion="${s.minimum}" hardwareRequirements="${s.hardware}" length="${s.length}" edSignature="${s.signature}"\n`;
export function readSig(text: string): Signed {
  const of = (name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(text)?.[1] ?? '';
  const [version, minimum, hardware, length, signature] = [of('version'), of('minimumSystemVersion'), of('hardwareRequirements'), Number(of('length')), of('edSignature')];
  if (!readVersion(version) || !/^\d{2}\.\d{1,2}(\.\d{1,2})?$/.test(minimum) || (hardware && hardware !== 'arm64') || !(length > 0) || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) throw Error('Not an archive’s signature');
  return { version, minimum, hardware: hardware as Signed['hardware'], length, signature };
}
/** The Macs a program is for, from its first bytes: Apple silicon alone, or the others too. */
export function hardwareOf(program: Buffer): Signed['hardware'] {
  const ARM = 0x0100000c, INTEL = 0x01000007;
  const kinds = program.length < 28 ? [] : program.readUInt32LE(0) === 0xfeedfacf ? [program.readUInt32LE(4)]
    : program.readUInt32BE(0) === 0xcafebabe ? Array.from({ length: Math.min(program.readUInt32BE(4), Math.floor((program.length - 8) / 20)) }, (_, i) => program.readUInt32BE(8 + i * 20)) : [];
  if (!kinds.includes(ARM)) throw Error('The app’s program isn’t one for Apple silicon');
  return kinds.includes(INTEL) ? '' : 'arm64';
}
// An Info.plist's plain entries. (As text: safari.sh leaves it so, and it can then be read on any computer.)
function readInfo(text: string, whose: string): Record<string, unknown> {
  if (!text.includes('<plist')) throw Error(`${whose}: its Info.plist isn’t text`);
  const plain = (v: string) => v.replace(/&(lt|gt|quot|apos|amp);/g, (_, n: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[n]!);
  return Object.fromEntries([...text.matchAll(/<key>([^<]*)<\/key>\s*(?:<string>([^<]*)<\/string>|<integer>(\d+)<\/integer>|<(true|false)\/>)/g)]
    .map(([, key, text, number, yes]) => [key, text !== undefined ? plain(text) : number !== undefined ? Number(number) : yes === 'true']));
}
/** An app that's given out and couldn't go on from there is refused: its version, and all it goes by. */
function goesOn(info: Record<string, unknown>, whose: string) {
  const must: [string, unknown, unknown][] = [
    ['CFBundleIdentifier', info.CFBundleIdentifier, APP], ...Object.entries(INFO).map(([k, v]): [string, unknown, unknown] => [k, info[k], v]),
    ['CFBundleShortVersionString', info.CFBundleShortVersionString, info.CFBundleVersion],
  ];
  for (const [key, is, wanted] of must) if (is !== wanted) throw Error(`${whose} has ${key} ${JSON.stringify(is)}, not ${JSON.stringify(wanted)}`);
  return { version: String(info.CFBundleVersion), minimum: String(info.LSMinimumSystemVersion) };
}
/** Margin.app as it's about to be given out, on the Mac that made it: it can update itself, and it's signed as the next has to be. */
function checkApp(app: string) {
  const { version } = goesOn(readInfo(readFileSync(join(app, 'Contents/Info.plist'), 'utf8'), app), app);
  const run = (path: string, ...args: string[]) => execFileSync(path, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!/@rpath\/Sparkle\.framework/.test(run('/usr/bin/otool', '-L', join(app, 'Contents/MacOS/Margin')))) throw Error(`${app} can’t update itself: built without the framework`);
  for (const part of ['', '/Versions/B/Autoupdate', '/Versions/B/Updater.app']) {
    const its = join(app, `Contents/Frameworks/Sparkle.framework${part}`);
    run('/usr/bin/codesign', '--verify', '--strict', '--test-requirement', DEVELOPER, its);
  }
  run('/usr/bin/codesign', '--verify', '--deep', '--strict', '--test-requirement', DEVELOPER, app);
  console.log(`${app} (${version}) can update itself`);
}
const DEVELOPER = '=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';

/** The archive's signature, beside it. On any computer, with nothing installed but `unzip`. */
export function signArchive(zip: string, key = theKey(), half = UPDATES.key) {
  const name = basename(zip);
  const { version, minimum } = goesOn(readInfo(execFileSync('unzip', ['-p', zip, 'Margin.app/Contents/Info.plist'], { encoding: 'utf8' }), name), `${name}: its Margin.app`);
  if (name !== `Margin-${version}-macOS.zip`) throw Error(`${name}: its Margin.app is ${version}`);
  const hardware = hardwareOf(execFileSync('unzip', ['-p', zip, 'Margin.app/Contents/MacOS/Margin'], { maxBuffer: 1 << 29 }));
  const data = readFileSync(zip);
  const text = sigText({ version, minimum, hardware, length: data.length, signature: signData(data, key) });
  // (By the half the app has, and as the feed reads it: a signature no Margin takes is none.)
  if (!isSigned(data, readSig(text).signature, half)) throw Error(`${name}: signed with a key that isn’t the one Margin goes by`);
  writeFileSync(`${zip}.sig`, text);
  return `${zip}.sig`;
}

// ---- the feed ----

export type Release = { tag_name: string, draft: boolean, prerelease: boolean, published_at: string | null, assets: { name: string, size: number }[] };
export type Item = Signed & { url: string, at: string };
export type Picked = { tag: string, name: string, version: string, at: string };
/** What the feed offers: the newest stable version, and the newest nightly if it's newer than that. A release taken back
 *  (deleted, or made a pre-release) is no longer offered; whoever has it keeps it until a newer one. */
export function pick(releases: Release[]): Picked[] {
  const all = releases.flatMap((r) => {
    const nightly = r.tag_name === 'nightly' && r.prerelease;
    if (r.draft || !r.published_at || !(nightly || (!r.prerelease && readVersion(r.tag_name.slice(1))?.length === 3 && r.tag_name[0] === 'v'))) return [];
    return r.assets.flatMap(({ name }) => {
      const version = /^Margin-([\d.]+)-macOS\.zip$/.exec(name)?.[1];
      if (!version || !readVersion(version) || isNightly(version) !== nightly || (!nightly && r.tag_name !== `v${version}`)) return [];
      // (No signature beside it: from before Margin updated itself, or not signed yet.)
      return r.assets.some((a) => a.name === `${name}.sig`) ? [{ tag: r.tag_name, name, version, at: r.published_at! }] : [];
    });
  }).sort((a, b) => compareVersions(b.version, a.version));
  const stable = all.find((r) => !isNightly(r.version)), nightly = all.find((r) => isNightly(r.version));
  return [nightly && (!stable || compareVersions(nightly.version, stable.version) > 0) ? nightly : null, stable].filter((r) => !!r);
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** `store`: the version of the extension the Chrome Web Store has, for the first steps in Chrome, Edge and Brave (margin-core updates/: from
 *  which one on they offer it). In each item, since that's all Sparkle hands on. A Margin that doesn't know the word passes over it. */
export function feedText(items: Item[], store: string | null = null) {
  const item = (i: Item) => `    <item>
      <title>Margin ${xml(i.version)}</title>
      <pubDate>${new Date(i.at).toUTCString()}</pubDate>
      <sparkle:version>${xml(i.version)}</sparkle:version>
      <sparkle:shortVersionString>${xml(i.version)}</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>${xml(i.minimum)}</sparkle:minimumSystemVersion>
${store ? `      <margin:chromeStore>${xml(store)}</margin:chromeStore>\n` : ''}${i.hardware ? `      <sparkle:hardwareRequirements>${i.hardware}</sparkle:hardwareRequirements>\n` : ''}${isNightly(i.version) ? '      <sparkle:channel>nightly</sparkle:channel>\n' : ''}      <enclosure url="${xml(i.url)}" length="${i.length}" type="application/octet-stream" sparkle:edSignature="${xml(i.signature)}"/>
    </item>
`;
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"${store ? ' xmlns:margin="https://margin.style/updates"' : ''}>
  <channel>
    <title>Margin</title>
    <sparkle:bundleIdentifier>${APP}</sparkle:bundleIdentifier>
${items.map(item).join('')}  </channel>
</rss>
`;
}
/** What a feed says the store has; null: nothing. */
export const storeOf = (feed: string) => { const its = /<margin:chromeStore>([^<]*)<\/margin:chromeStore>/.exec(feed)?.[1]; return readVersion(its)?.length === 3 ? its! : null; };
/** The feed with its own signature after it, as the app asks for: over everything before the comment. */
export function signFeed(text: string, key: KeyObject) {
  const data = Buffer.from(text);
  return `${text}<!-- sparkle-signatures:\nedSignature: ${signData(data, key)}\nlength: ${data.length}\n-->\n`;
}
export function isFeedSigned(feed: string, half = UPDATES.key) {
  const at = feed.lastIndexOf('<!-- sparkle-signatures:\n');
  if (at < 0) return false;
  const data = Buffer.from(feed.slice(0, at)), end = feed.slice(at);
  return Number(/\nlength: (\d+)\n/.exec(end)?.[1]) === data.length && isSigned(data, /\nedSignature: (\S+)\n/.exec(end)?.[1] ?? '', half);
}

const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
function makeFeed(out: string, empty: boolean, said: string | undefined) {
  if (said && said !== 'none' && readVersion(said)?.length !== 3) throw Error(`Not a version the store can have: ${said}`);
  const store = said ? (said === 'none' ? null : said) : existsSync(out) ? storeOf(readFileSync(out, 'utf8')) : null;
  const picked = empty ? [] : pick(JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/releases?per_page=100`)).flat());
  const work = mkdtempSync(join(tmpdir(), 'margin-feed-'));
  try {
    const items = picked.map((p): Item => {
      gh('release', 'download', p.tag, '--repo', REPO, '--dir', work, '--pattern', p.name, '--pattern', `${p.name}.sig`);
      const zip = join(work, p.name), bytes = readFileSync(zip), s = readSig(readFileSync(`${zip}.sig`, 'utf8'));
      // (What people would get is what was signed: looked at once more, as it's there now.)
      if (s.version !== p.version || s.length !== bytes.length || !isSigned(bytes, s.signature)) throw Error(`${p.name} on GitHub isn’t the archive that was signed`);
      console.error(`${p.version}: its signature is right`);
      return { ...s, url: `https://github.com/${REPO}/releases/download/${p.tag}/${p.name}`, at: p.at };
    });
    const feed = signFeed(feedText(items, store), theKey());
    if (!isFeedSigned(feed)) throw Error('The feed’s own signature came out wrong');
    writeFileSync(out, feed);
    console.error(`${out}: ${items.length ? items.map((i) => i.version).join(', ') : 'offers nothing'}; the Chrome Web Store has ${store ?? 'nothing'}`);
  } finally { rmSync(work, { recursive: true, force: true }); }
}

function main([what, ...rest]: string[]) {
  const [file] = rest.filter((a) => !a.startsWith('--'));
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  switch (what) {
    case 'key': return makeKey(rest.includes('--secret'));
    case 'app': return checkApp(file);
    case 'sign': return console.log(signArchive(file));
    case 'feed': return makeFeed(file, rest.includes('--empty'), rest.find((a) => a.startsWith('--store='))?.slice(8));
    case 'store': return console.log(storeOf(readFileSync(file, 'utf8')) ?? 'none');
    case 'check':
      if (!isFeedSigned(readFileSync(file, 'utf8'))) throw Error(`${file} isn’t signed with Margin’s key`);
      return console.log(`${file} is signed with Margin’s key`);
    case 'info': return console.log(infoPlist());
    case 'nightly': {
      const tag = git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*.[0-9]*.[0-9]*');
      const version = nightlyVersion(tag, Number(git('rev-list', '--count', `${tag}..HEAD`)));
      return version ? console.log(version) : undefined;
    }
    default: throw Error('key, app, sign, feed, store, check, info or nightly (the comment at the top of scripts/updates.mts)');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
