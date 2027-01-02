// The side that gives versions out (scripts/updates.mts, docs/UPDATES.md): a version's number the same to everybody who
// compares it, what the feed offers, and that nothing goes out that isn't signed with Margin's key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP, INFO, UPDATES, compareVersions, feedText, hardwareOf, infoPlist, isFeedSigned, isNightly, isSigned, nightlyVersion, pick, privateKey, publicHalf, readSig, readVersion, sigText, signArchive, signData, signFeed, storeOf, type Release } from '../scripts/updates.mts';
import { newsFor } from '../scripts/news.ts';

const ORDER = ['0.1.0', '0.1.1', '0.2.0', '0.2.0.1', '0.2.0.2', '0.2.0.14', '0.2.0.140', '0.2.0.65535', '0.2.1', '0.2.1.3', '0.2.10', '0.3.0', '1.0.0'];

// As each of them says it does: Chrome (and Safari, Firefox: number by number, one that's missing is 0), and the
// framework's own (SUStandardVersionComparator: the parts between the dots, a longer one newer when all before are equal).
const byNumbers = (a: string, b: string) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return Math.sign((x[i] ?? 0) - (y[i] ?? 0)); return 0; };
const byParts = (a: string, b: string) => { const [x, y] = [a, b].map((v) => v.split('.')); for (let i = 0; i < Math.min(x.length, y.length); i++) if (Number(x[i]) !== Number(y[i])) return Math.sign(Number(x[i]) - Number(y[i])); return Math.sign(x.length - y.length); };

test('a nightly lies between its stable version and whatever follows, for everybody who compares them', () => {
  for (const [i, a] of ORDER.entries()) for (const [j, b] of ORDER.entries()) for (const compare of [compareVersions, byNumbers, byParts]) assert.equal(Math.sign(compare(a, b)), Math.sign(i - j), `${a} ${b}`);
  for (const v of ORDER) assert.ok(/^\d+(\.\d+){0,3}$/.test(v) && v.split('.').every((n) => Number(n) <= 65535 && String(Number(n)) === n), `${v}: one an extension can have`);
});

test('nothing else is a version (as margin-core reads them)', () => {
  for (const text of ['', '0', '0.2', '0.2.0.0', '0.2.0.1.2', 'v0.2.0', '0.2.0-nightly', '0.2.00', '0.02.0', '0..2', '.0.2.0', '0.2.0.', '0.2.-1', ' 0.2.0', '0.2.70000', '0.2.0.123456', '0.2.٣', null, 2]) assert.equal(readVersion(text), null, String(text));
});

test('a nightly’s number: the changes since the last stable version', () => {
  assert.equal(nightlyVersion('v0.2.0', 14), '0.2.0.14');
  assert.equal(nightlyVersion('v0.2.0', 0), null, 'nothing changed: none');
  assert.throws(() => nightlyVersion('v0.2.0', 70_000), /stable version is due/);
  assert.throws(() => nightlyVersion('v0.2.0.3', 1));
  assert.throws(() => nightlyVersion('nightly', 1));
  assert.ok(isNightly('0.2.0.14') && !isNightly('0.2.0'));
});

const release = (tag: string, more: Partial<Release> = {}, versions = [tag.replace('v', '')], signed = true): Release => ({
  tag_name: tag, draft: false, prerelease: false, published_at: '2027-01-05T00:00:00Z', ...more,
  assets: versions.flatMap((v) => [{ name: `Margin-${v}-macOS.zip`, size: 9 }, ...(signed ? [{ name: `Margin-${v}-macOS.zip.sig`, size: 9 }] : []), { name: 'SHA256SUMS.txt', size: 9 }]),
});
const offers = (...all: Release[]) => pick(all).map((p) => p.version);

test('the feed offers the newest stable version, and the newest nightly while it’s newer', () => {
  assert.deepEqual(offers(), []);
  assert.deepEqual(offers(release('v0.1.0', {}, undefined, false)), [], 'one from before Margin updated itself');
  assert.deepEqual(offers(release('v0.2.0', { draft: true })), [], 'not out yet');
  assert.deepEqual(offers(release('v0.2.0', { prerelease: true })), [], 'a trial, or one taken back');
  assert.deepEqual(offers(release('v0.2.0'), release('v0.2.10'), release('v0.2.9')), ['0.2.10']);
  const nightly = release('nightly', { prerelease: true }, ['0.2.0.9', '0.2.0.14', '0.2.0.11']);
  assert.deepEqual(offers(release('v0.2.0'), nightly), ['0.2.0.14', '0.2.0']);
  assert.deepEqual(offers(release('v0.2.1'), nightly), ['0.2.1'], 'its nightlies are older now');
  assert.deepEqual(offers(release('v0.2.0', {}, ['0.3.0'])), [], 'not its tag’s');
  assert.deepEqual(offers(release('v0.2.0', {}, ['0.2.0.4'])), [], 'a nightly in a stable release');
  assert.deepEqual(offers(release('nightly', {}, ['0.2.0.4'])), [], 'the nightlies never the Latest release');
  assert.deepEqual(offers(release('nightly', { prerelease: true }, ['0.9.0'])), [], 'a stable version among the nightlies');
});

const key = () => generateKeyPairSync('ed25519').privateKey;

test('the feed: this app’s, each version with its own channel, signed as a whole', () => {
  const k = key(), item = { version: '0.2.0', minimum: '27.0', hardware: 'arm64' as const, length: 12, signature: 'x', url: 'https://github.com/a"b&c', at: '2027-01-05T00:00:00Z' };
  const text = feedText([{ ...item, version: '0.2.0.14' }, item]);
  assert.equal(text.match(/<item>/g)!.length, 2);
  assert.equal(text.match(/<sparkle:channel>nightly</g)!.length, 1);
  assert.equal(text.match(/<sparkle:minimumSystemVersion>27\.0<\/sparkle:minimumSystemVersion>\n +<sparkle:hardwareRequirements>arm64<\/sparkle:hardwareRequirements>\n/g)!.length, 2, 'never offered to an older Mac');
  assert.ok(!feedText([{ ...item, hardware: '' }]).includes('hardwareRequirements'));
  assert.match(text, new RegExp(`<sparkle:bundleIdentifier>${APP}<`));
  assert.ok(!text.includes('a"b'), 'nothing breaks out of an attribute');
  const feed = signFeed(text, k);
  assert.ok(isFeedSigned(feed, publicHalf(k)));
  for (const other of [feed.replace('0.2.0.14', '9.9.9.14'), text, `${feed}`.replace(/length: \d+/, 'length: 3'), feed.replace(/edSignature: \S+/, 'edSignature: '), '']) assert.equal(isFeedSigned(other, publicHalf(k)), false);
  assert.equal(isFeedSigned(feed, publicHalf(key())), false, 'another key');
  assert.ok(isFeedSigned(signFeed(feedText([]), k), publicHalf(k)), 'one that offers nothing');
});

test('what the Chrome Web Store has is in each version of the feed, where Sparkle hands it on', () => {
  const item = { version: '0.2.0', minimum: '27.0', hardware: 'arm64' as const, length: 12, signature: 'x', url: 'https://github.com/a', at: '2027-01-05T00:00:00Z' };
  const text = feedText([{ ...item, version: '0.2.0.14' }, item], '0.2.0');
  assert.equal(text.match(/^ {6}<margin:chromeStore>0\.2\.0<\/margin:chromeStore>$/gm)!.length, 2); assert.match(text, /<rss [^>]*xmlns:margin="/);
  assert.equal(storeOf(signFeed(text, key())), '0.2.0');
  for (const none of [feedText([item]), feedText([], '0.2.0'), '', text.replaceAll('>0.2.0</margin', '>0.2.0.4</margin')]) assert.equal(storeOf(none), null);
  assert.ok(!feedText([item]).includes('margin:'), 'nothing in the store: the feed as ever');
});

test('an archive’s signature, as it lies beside it', () => {
  const k = key(), data = Buffer.from('an archive'), s = { version: '0.2.1', minimum: '27.0', hardware: 'arm64' as const, length: data.length, signature: signData(data, k) };
  assert.deepEqual(readSig(sigText(s)), s);
  assert.ok(isSigned(data, s.signature, publicHalf(k)) && !isSigned(Buffer.from('another'), s.signature, publicHalf(k)) && !isSigned(data, 'AAAA', publicHalf(k)));
  for (const bad of ['', sigText({ ...s, version: 'x' }), sigText({ ...s, length: 0 }), sigText({ ...s, minimum: '' }), sigText({ ...s, hardware: 'ppc' as 'arm64' }), sigText({ ...s, signature: 'short' })]) assert.throws(() => readSig(bad));
  const seed = Buffer.alloc(32, 7).toString('base64');
  assert.equal(publicHalf(privateKey(` ${seed}\n`)), publicHalf(privateKey(seed)));
  assert.throws(() => privateKey('nope'));
});

test('what the app is told: HTTPS alone, both signatures asked for, nothing said about the Mac', () => {
  for (const url of [UPDATES.feed, UPDATES.elsewhere]) assert.match(url, /^https:\/\/[a-z.]+\/[\w/.-]+$/);
  assert.equal(Buffer.from(UPDATES.key, 'base64').length, 32);
  assert.deepEqual([INFO.SURequireSignedFeed, INFO.SUVerifyUpdateBeforeExtraction, INFO.SURequireFeedBundleIdentifier, INFO.SUSignedFeedFailureExpirationInterval], [true, true, true, 0]);
  assert.deepEqual([INFO.SUEnableSystemProfiling, INFO.SUEnableAutomaticChecks, INFO.SUAllowsKeyRotationBeforeExtraction], [false, false, false]);
  assert.match(infoPlist(), /<key>SUPublicEDKey<\/key><string>[^<]{44}<\/string>/);
});

test('the version being built has its news, once its notes are written', () => {
  const news = newsFor('0.2.0');
  if (news) assert.ok(news.lines.length && news.lines.every((l) => l.length < 200 && !/[*_`\]]/.test(l)), JSON.stringify(news.lines));
});

// The start of a program for those Macs.
const [ARM, INTEL] = [0x0100000c, 0x01000007];
function program(...kinds: number[]) {
  const b = Buffer.alloc(200);
  if (kinds.length === 1) { b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(kinds[0], 4); return b; }
  b.writeUInt32BE(0xcafebabe, 0); b.writeUInt32BE(kinds.length, 4);
  kinds.forEach((k, i) => b.writeUInt32BE(k, 8 + i * 20));
  return b;
}
test('the Macs a version is for are read from its program', () => {
  assert.equal(hardwareOf(program(ARM)), 'arm64');
  assert.equal(hardwareOf(program(INTEL, ARM)), '');
  for (const none of [program(INTEL), Buffer.from('#!/bin/sh'), Buffer.alloc(200)]) assert.throws(() => hardwareOf(none), /Apple silicon/);
});

// An archive as the release has it, with nothing in its app but what's read of it.
function archive(work: string, version: string, change: (plist: string) => string = (p) => p) {
  mkdirSync(join(work, 'Margin.app/Contents/MacOS'), { recursive: true });
  writeFileSync(join(work, 'Margin.app/Contents/MacOS/Margin'), program(ARM));
  const its = { CFBundleIdentifier: APP, CFBundleVersion: version, CFBundleShortVersionString: version, LSMinimumSystemVersion: '27.0', ...INFO };
  writeFileSync(join(work, 'Margin.app/Contents/Info.plist'), change(infoPlist(its)));
  const zip = join(work, `Margin-${version}-macOS.zip`);
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', zip, 'Margin.app'], { cwd: work });
  return zip;
}

test('an archive is signed beside it, anywhere, when the app in it can go on from there', () => {
  const work = mkdtempSync(join(tmpdir(), 'margin-sign-test-')), k = key(), half = publicHalf(k);
  try {
    const zip = archive(work, '0.2.0');
    assert.equal(signArchive(zip, k, half), `${zip}.sig`);
    const said = readSig(readFileSync(`${zip}.sig`, 'utf8')), data = readFileSync(zip);
    assert.deepEqual([said.version, said.minimum, said.hardware, said.length], ['0.2.0', '27.0', 'arm64', data.length]);
    assert.ok(isSigned(data, said.signature, half));
    rmSync(`${zip}.sig`);
    assert.throws(() => signArchive(zip, key(), half), /isn’t the one Margin goes by/, 'another key');
    assert.throws(() => readFileSync(`${zip}.sig`), 'and nothing left beside it');
    for (const [change, why] of [
      [(p: string) => p.replace(UPDATES.key, half), /SUPublicEDKey/], [(p: string) => p.replace(UPDATES.feed, 'https://elsewhere.test/'), /SUFeedURL/],
      [(p: string) => p.replace(APP, 'com.example.other'), /CFBundleIdentifier/], [(p: string) => p.replace('<key>SURequireSignedFeed</key><true/>', '<key>SURequireSignedFeed</key><false/>'), /SURequireSignedFeed/],
      [() => 'bplist00…', /isn’t text/],
    ] as const) assert.throws(() => signArchive(archive(work, '0.2.0', change), k, half), why);
    const other = archive(work, '0.2.1');
    renameSync(other, zip);
    assert.throws(() => signArchive(zip, k, half), /is 0\.2\.1/, 'named as another version');
  } finally { rmSync(work, { recursive: true, force: true }); }
});
