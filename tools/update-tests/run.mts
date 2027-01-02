// Margin's own updates for real, end to end (docs/UPDATES.md): a stand-in app (main.swift: Margin's own update code and
// Sparkle) in a folder of its own, a feed on this Mac, and one version put in place of another, or refused. Every app
// here has a bundle id, a folder and signing certificates of its own, made for the run and gone after it: Margin, its
// files and the person's Keychain are never touched, and nothing shows on screen.
//   node tools/update-tests/run.mts [a scenario's name …]       npm run test:updates
// `helper` only runs by its name: macOS tells the person that a login item was added (it's gone again at the end).
import { execFile, execFileSync } from 'node:child_process';
import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { feedText, infoPlist, INFO, publicHalf, signData, signFeed, type Item } from '../../scripts/updates.mts';

const run = promisify(execFile), root = new URL('../../', import.meta.url).pathname;
const work = realpathSync(mkdtempSync(join(tmpdir(), 'margin-updates-')));
const ID = `com.unibox.margin.updatetest.${process.pid}`;
// (What a version says it needs, as Margin's do: this Mac has it.)
const minimum = `${execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8' }).split('.')[0]}.0`, hardware = process.arch === 'arm64' ? 'arm64' as const : '';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- the stand-in and its signers ----

const program = execFileSync('sh', ['tools/update-tests/build.sh'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
// (The framework as Margin.app gets it, the parts left out and all. Each app here signs its own copy of it again.)
execFileSync('sh', ['scripts/sparkle.sh', 'embed', join(work, 'Embedded.app'), '-', '--timestamp=none'], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
const framework = join(work, 'Embedded.app/Contents/Frameworks/Sparkle.framework');
const [ours, theirs] = [generateKeyPairSync('ed25519').privateKey, generateKeyPairSync('ed25519').privateKey];
const keychain = join(work, 'signers.keychain-db');
/** Two signers, each a certificate of its own, in a keychain of this run's (never among the person's: named to codesign). */
function signer(name: string) {
  const f = (end: string) => join(work, `${name}.${end}`);
  const conf = `[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=Margin updates test ${name}\n[ext]\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\nbasicConstraints=critical,CA:false\n`;
  writeFileSync(f('conf'), conf);
  const quiet = { stdio: 'ignore' } as const;
  execFileSync('/usr/bin/openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-config', f('conf'), '-keyout', f('key'), '-out', f('crt')], quiet);
  execFileSync('/usr/bin/openssl', ['pkcs12', '-export', '-inkey', f('key'), '-in', f('crt'), '-out', f('p12'), '-passout', 'pass:x'], quiet);
  execFileSync('/usr/bin/security', ['import', f('p12'), '-k', keychain, '-P', 'x', '-T', '/usr/bin/codesign'], quiet);
  return execFileSync('/usr/bin/openssl', ['x509', '-in', f('crt'), '-noout', '-fingerprint', '-sha1'], { encoding: 'utf8' }).split('=')[1].replaceAll(':', '').trim();
}
execFileSync('/usr/bin/security', ['create-keychain', '-p', 'x', keychain]);
execFileSync('/usr/bin/security', ['unlock-keychain', '-p', 'x', keychain]);
execFileSync('/usr/bin/security', ['set-keychain-settings', keychain]);
const maker = signer('maker'), other = signer('other');
execFileSync('/usr/bin/security', ['set-key-partition-list', '-S', 'apple-tool:,apple:,codesign:', '-s', '-k', 'x', keychain], { stdio: 'ignore' });

/** A property list of true, numbers, texts, lists and groups. */
const plist = (of: unknown): string => {
  const as = (v: unknown): string => typeof v === 'boolean' ? `<${v}/>` : typeof v === 'number' ? `<integer>${v}</integer>` : Array.isArray(v) ? `<array>${v.map(as).join('')}</array>`
    : typeof v === 'object' ? `<dict>${Object.entries(v!).map(([k, x]) => `<key>${k}</key>${as(x)}`).join('')}</dict>` : `<string>${v}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">${as(of)}</plist>\n`;
};

// ---- a scenario ----

type Line = { what: string, version: string, pid: number, at: string, view?: any, kind?: string, next?: string, line?: string, from?: string | null, to?: string, arguments?: string[], under?: boolean };
type Say = (req: IncomingMessage, res: ServerResponse) => boolean | void;
type Made = { version: string, helper?: boolean, extension?: boolean, by?: string, quit?: number, key?: KeyObject, tag?: string, claims?: string, bytes?: number };

class Scenario {
  readonly name: string;
  readonly kind: string;
  readonly dir: string;
  readonly id: string;
  readonly app: string;
  port = 0;
  asked: string[] = [];
  heads: IncomingMessage['headers'][] = [];
  feed: () => string | Buffer = () => '';
  answers: Say = () => false; // what the server says instead, for a path
  store: string | null = null; // the extension its feed says the Chrome Web Store has
  private files = new Map<string, Buffer>();
  private server = createServer((q, r) => this.serve(q, r));
  private outcome: string[] = [];
  constructor(kind: string, turn = '') {
    this.kind = kind;
    const name = this.name = kind + turn;
    this.dir = join(work, name);
    this.id = `${ID}.${name}`;
    this.app = join(this.dir, 'Place', 'Margin Updates Test.app');
    mkdirSync(join(this.dir, 'Place'), { recursive: true });
  }
  async listen() {
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.port = (this.server.address() as AddressInfo).port;
  }
  private serve(q: IncomingMessage, r: ServerResponse) {
    const path = q.url!.split('?')[0];
    this.asked.push(q.url!);
    this.heads.push(q.headers);
    if (this.answers(q, r) === true) return;
    const body = path === '/mac.xml' ? this.feed() : this.files.get(path);
    if (body == null || body === '') { r.writeHead(404); return void r.end('no'); }
    r.writeHead(200, { 'content-length': Buffer.byteLength(body), 'content-type': 'application/octet-stream' });
    r.end(body);
  }
  /** An app of that version at `to`, signed (as Margin's: scripts/sparkle.sh). */
  async build(to: string, { version, by = maker, quit = 0.1, helper, extension }: Made) {
    const c = join(to, 'Contents');
    mkdirSync(join(c, 'MacOS'), { recursive: true });
    await run('/bin/cp', ['-c', program, join(c, 'MacOS/stand-in')]);
    const info = {
      ...INFO, SUFeedURL: `http://127.0.0.1:${this.port}/mac.xml`, MarginUpdatesElsewhere: `http://127.0.0.1:${this.port}/elsewhere.xml`, SUPublicEDKey: publicHalf(ours),
      CFBundleIdentifier: this.id, CFBundleExecutable: 'stand-in', CFBundleName: 'Margin Updates Test', CFBundlePackageType: 'APPL', CFBundleVersion: version, CFBundleShortVersionString: version,
      LSMinimumSystemVersion: minimum, LSUIElement: true, MarginTestFolder: this.dir, MarginErrors: '', NSAppTransportSecurity: '', MarginTestQuit: '',
    };
    writeFileSync(join(c, 'Info.plist'), infoPlist(info).replace('<key>NSAppTransportSecurity</key><string></string>', '<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>')
      .replace('<key>MarginTestQuit</key><string></string>', `<key>MarginTestQuit</key><real>${quit}</real>`));
    const at = join(c, 'Frameworks/Sparkle.framework');
    mkdirSync(join(c, 'Frameworks'), { recursive: true });
    await run('/usr/bin/ditto', [framework, at]);
    const its: string[] = [];
    if (helper) {
      // margin-helper itself, with a label of its own and no browser to start anything for.
      for (const d of ['Helpers', 'Library/LaunchAgents']) mkdirSync(join(c, d), { recursive: true });
      its.push(join(c, 'Helpers/margin-helper'));
      if (!existsSync(join(work, 'margin-helper'))) await run('/usr/bin/swiftc', ['-swift-version', '5', join(root, 'app/platforms/macos/helper/main.swift'), '-o', join(work, 'margin-helper')]);
      await run('/bin/cp', ['-c', join(work, 'margin-helper'), its[0]]);
      const agent = readFileSync(join(root, 'app/platforms/macos/helper/com.unibox.margin.helper.plist'), 'utf8');
      writeFileSync(join(c, `Library/LaunchAgents/${this.id}.helper.plist`), agent.replaceAll('>com.unibox.margin', `>${this.id}`)
        .replace('<key>RunAtLoad</key>', '<key>EnvironmentVariables</key><dict><key>MARGIN_HELPER_BROWSERS</key><string>none</string></dict>\n\t<key>RunAtLoad</key>'));
    }
    if (extension) {
      const plug = join(c, 'PlugIns/Extension.appex'), plugs = join(plug, 'Contents'), made = join(work, 'appex');
      mkdirSync(join(plugs, 'MacOS'), { recursive: true });
      if (!existsSync(made)) {
        writeFileSync(`${made}.m`, '#import <Foundation/Foundation.h>\n@interface Nothing : NSObject\n@end\n@implementation Nothing\n@end\n');
        // (macOS only takes an extension that is in the sandbox.)
        writeFileSync(`${made}.entitlements`, plist({ 'com.apple.security.app-sandbox': true }));
        await run('/usr/bin/clang', ['-fapplication-extension', '-e', '_NSExtensionMain', '-framework', 'Foundation', `${made}.m`, '-o', made]);
      }
      await run('/bin/cp', ['-c', made, join(plugs, 'MacOS/Extension')]);
      writeFileSync(join(plugs, 'Info.plist'), plist({
        CFBundleIdentifier: `${this.id}.Extension`, CFBundleExecutable: 'Extension', CFBundleName: 'Extension', CFBundlePackageType: 'XPC!', CFBundleVersion: version, CFBundleShortVersionString: version, LSMinimumSystemVersion: minimum,
        CFBundleSupportedPlatforms: ['MacOSX'],
        NSExtension: { NSExtensionPointIdentifier: 'com.apple.quicklook.thumbnail', NSExtensionPrincipalClass: 'Nothing', NSExtensionAttributes: { QLSupportedContentTypes: [`${this.id}.nothing`], QLThumbnailMinimumDimension: 0 } },
      }));
      await run('/usr/bin/codesign', ['--force', '--sign', by, '--keychain', keychain, '--timestamp=none', '--entitlements', `${made}.entitlements`, plug]);
    }
    for (const p of [...its, join(at, 'Versions/B/Autoupdate'), join(at, 'Versions/B/Updater.app'), at, to]) await run('/usr/bin/codesign', ['--force', '--sign', by, '--keychain', keychain, '--timestamp=none', p]);
  }
  /** Its archive, as the release's, on the server; the feed's item for it. */
  async archive(made: Made): Promise<Item> {
    const folder = mkdtempSync(join(this.dir, 'new-')), app = join(folder, 'Margin Updates Test.app'), zip = join(folder, 'x.zip');
    await this.build(app, made);
    await run('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip]);
    const data = readFileSync(zip), path = `/${made.tag ?? made.version}.zip`;
    this.files.set(path, data);
    return { version: made.claims ?? made.version, minimum, hardware, length: made.bytes ?? data.length, signature: signData(data, made.key ?? ours), url: `http://127.0.0.1:${this.port}${path}`, at: '2026-12-31T00:00:00Z' };
  }
  offer(...items: Item[]) { this.feed = () => this.signed(items); }
  signed(items: Item[], key = ours) { return signFeed(feedText(items, this.store).replace('com.unibox.margin<', `${this.id}<`), key); }
  open(app = this.app, ...args: string[]) { execFileSync('/usr/bin/open', ['-g', '-n', app, ...(args.length ? ['--args', ...args] : [])]); }
  // (A file for each, there only once it's whole: with one for all, the app read it just made and still empty, and took it away.)
  tell(what: string) {
    const file = join(this.dir, `cmd-${String(++this.told).padStart(4, '0')}`);
    writeFileSync(`${file}~`, what);
    renameSync(`${file}~`, file);
  }
  private told = 0;
  get log(): Line[] {
    const file = join(this.dir, 'log');
    return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : [];
  }
  views(state?: string) { return this.log.filter((l) => l.what === 'view' && (!state || l.view.state === state)); }
  async until(what: string, is: () => unknown, most = 25_000) {
    for (const end = Date.now() + most; Date.now() < end; await wait(40)) if (is()) return;
    throw Error(`${what}: not within ${most / 1000} s`);
  }
  state(state: string, most?: number) { return this.until(`"${state}"`, () => this.views().at(-1)?.view.state === state, most); }
  check(what: string, is: unknown, more: unknown = '') { this.outcome.push(`${is ? 'ok  ' : 'FAIL'} ${this.name}: ${what}${is ? '' : ` ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); }
  version(app = this.app) { return execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleVersion', 'raw', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim(); }
  /** What launchd says of its helper: whether it runs, how its last run ended, and the file it runs from. */
  helper() {
    let said = '';
    try { said = execFileSync('/bin/launchctl', ['print', `gui/${process.getuid!()}/${this.id}.helper`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return { there: false, runs: false, pid: 0, ended: '' }; }
    const pid = Number(/^\tpid = (\d+)$/m.exec(said)?.[1] ?? 0);
    return { there: true, runs: /^\tstate = running$/m.test(said), pid, ended: /^\tlast exit code = (.*)$/m.exec(said)?.[1] ?? '' };
  }
  running() { try { return execFileSync('/usr/bin/pgrep', ['-f', `${this.dir}/.*/MacOS/stand-in`], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number); } catch { return []; } }
  /** What macOS has registered of its extension: turned on (`+`) or off (`-`) by the person, the version, and in which app. */
  extensions() {
    const said = execFileSync('/usr/bin/pluginkit', ['-mADv', '-i', `${this.id}.Extension`], { encoding: 'utf8' });
    return said.split('\n').flatMap((l) => { const m = /^([-+!?]?)\s*\S+\(([^)]*)\)\t.*\t(\/.*)\/Contents\/PlugIns\//.exec(l); return m ? [{ turned: m[1], version: m[2], app: m[3] }] : []; });
  }
  /** The framework's own two programs, which put the new version in place: they run from inside the app (named with /var, not /private/var). */
  updaters(which = '(Autoupdate|Updater)') { try { return execFileSync('/usr/bin/pgrep', ['-f', `${this.dir.replace(/^\/private/, '')}/.*/Sparkle\\.framework/.*/${which}`], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number); } catch { return []; } }
  updater() { return this.updaters().length > 0; }
  /** Quit, and all of the update's work over. */
  async quits() {
    this.tell('quit');
    await this.until('its end', () => this.running().length === 0);
    await this.until('the updater’s end', () => !this.updater());
  }
  /** `why` it was refused, and the old version whole, still the one there after a quit and a start. */
  async refused(why: string) {
    await this.state('failed');
    this.check(`refused: ${why}`, this.views().at(-1)!.view.why === why, this.views().at(-1)!.view);
    this.check('nothing said to the person', !this.log.some((l) => l.what === 'say'));
    await this.quits();
    this.check('the old one still there, whole', this.version() === '0.9.0' && this.verifies());
  }
  verifies(app = this.app) { try { execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], { stdio: 'ignore' }); return true; } catch { return false; } }
  /**
   * It quit with nobody asking. Sparkle's Updater looks once whether the app it updates runs, and macOS 27 can
   * leave a running one out of that list for an instant while other apps start (Finder too: 22 of 1,257 looks with eight of these apps
   * starting at a time, none of 377 with the Mac at rest; 2027-01-01). It takes the app for gone then: the new version is put in place at
   * once and the old one asked to quit. It knows, and starts the new one (UpdateSwap.swift), which is looked at here. What the scenario
   * is about is played once more.
   */
  get takenForGone() { return this.log.some((l) => l.what === 'quits' && l.under); }
  private async cameBack() {
    const came = await this.until('the new one', () => this.log.some((l) => l.what === 'started' && l.version !== '0.9.0') && this.running().length === 1 && !this.updater(), 10_000).then(() => true, () => false);
    this.lost = !came || this.version() === '0.9.0' || !this.verifies();
    return `${this.lost ? 'FAIL' : 'ok  '} ${this.name}: taken for gone while it ran: the new one in its place, started by the old one${this.lost ? ` ${this.version()} ${this.log.slice(-8).map((l) => `${l.version} ${l.what}`).join(' | ')}` : ''}`;
  }
  lost = false;
  async play(does: (s: Scenario) => Promise<void>) {
    const began = Date.now();
    try {
      await this.listen();
      await this.build(this.app, { version: '0.9.0', ...before[this.kind] });
      await does(this);
    } catch (e) { this.check((e as Error).message, false, this.log.slice(-12).map((l) => l.line ?? (l.view ? `${l.view.state}${l.view.why ? `/${l.view.why}` : ''}` : l.what)).join(' | ')); }
    if (this.outcome.some((o) => o.startsWith('FAIL'))) this.outcome.push(`     ${this.name}, what its app said: ${this.log.map((l) => `${l.version} ${l.line ?? (l.view ? l.view.state : l.what)}`).join(' | ')}`);
    const gone = this.takenForGone ? await this.cameBack() : null;
    for (const pid of this.running()) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ }
    this.server.closeAllConnections();
    this.server.close();
    const good = !this.outcome.some((o) => o.startsWith('FAIL')), again = !good && this.takenForGone;
    console.log([...this.outcome.map((o) => again ? o.replace(/^FAIL/, '    ') : o), ...(gone ? [gone] : []), `     ${this.name}: ${((Date.now() - began) / 1000).toFixed(1)} s${again && !this.lost ? ': once more' : ''}`].join('\n'));
    return good && !this.lost;
  }
  clean() {
    try { execFileSync('/usr/bin/defaults', ['delete', this.id], { stdio: 'ignore' }); } catch { /* none kept */ }
    for (const p of [`Caches/${this.id}`, `Preferences/${this.id}.plist`, `HTTPStorages/${this.id}`, `Saved Application State/${this.id}.savedState`]) rmSync(join(homedir(), 'Library', p), { recursive: true, force: true });
  }
}

// ---- the scenarios ----

const before: Record<string, Partial<Made>> = { busy: { quit: 3 }, helper: { helper: true }, extension: { extension: true }, race: { quit: 0.2 }, quickrace: { quit: 0.2 }, nightlies: { version: '0.9.0' } };
const all: Record<string, (s: Scenario) => Promise<void>> = {
  // By itself while it's used, said once, in its place after a plain quit, and not started by that.
  async quit(s) {
    s.store = '0.8.0'; // (past STORE_FROM, margin-core updates)
    s.offer(await s.archive({ version: '0.9.1' }));
    s.open();
    await s.state('ready');
    const states = [...new Set(s.views().map((l) => l.view.state))];
    s.check('it came in by itself', ['looking', 'coming', 'ready'].every((x) => states.includes(x)), states);
    s.check('the Chrome Web Store is offered, by the feed’s word', s.views().at(-1)!.view.store === true && !s.views()[0].view.store, s.views().at(-1)!.view);
    s.check('said once', s.log.filter((l) => l.what === 'say').map((l) => `${l.kind} ${l.next}`).join() === 'update-ready 0.9.1');
    s.check('the old one runs on meanwhile', s.version() === '0.9.0' && s.running().length === 1);
    s.check('a request says nothing of the Mac or the person', s.asked.every((u) => !u.includes('?')) && s.heads.every((h) => h['user-agent'] === 'Margin' && h['accept-language'] === 'en' && !h.cookie), s.heads);
    await s.quits();
    s.check('in place after a quit', s.version() === '0.9.1' && s.verifies());
    await wait(1500);
    s.check('and not started by it', s.running().length === 0);
    s.open();
    await s.until('its start', () => s.log.some((l) => l.what === 'updated' && l.version === '0.9.1'));
    s.check('and still by the new one, before its first look', s.views().find((l) => l.version === '0.9.1')?.view.store === true);
    s.check('it knows what was before it', s.log.some((l) => l.what === 'updated' && l.from === '0.9.0'));
    s.tell('look'); // (by itself not within an hour of the last one, whichever start that was in: 36 s by its fast clock)
    await s.state('newest');
    s.check('and has the newest version', s.views().at(-1)!.version === '0.9.1');
    await s.quits();
    s.check('nothing more after that', s.version() === '0.9.1');
  },
  // Restart to Update: quit, in place, started.
  async restart(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    s.open();
    await s.state('ready');
    s.tell('restart');
    await s.until('the new one', () => s.log.some((l) => l.what === 'started' && l.version === '0.9.1'));
    s.check('the new one runs, in the same place', s.log.at(-1)!.at === s.app && s.version() === '0.9.1' && s.verifies());
    s.check('told that it was a restart', s.log.some((l: any) => l.what === 'quits' && l.restarting === true));
    await s.until('the old one’s end', () => s.running().length === 1);
    s.check('one of it runs', s.running().length === 1);
    await s.quits();
  },
  // A quit that takes its time (windows given back): waited for.
  async busy(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    s.open();
    await s.state('ready');
    s.tell('restart');
    await s.until('its quit', () => s.log.some((l) => l.what === 'quits'));
    await wait(2000);
    s.check('nothing replaced while it still runs', s.version() === '0.9.0' && s.running().length === 1);
    await s.until('the new one', () => s.log.some((l) => l.what === 'started' && l.version === '0.9.1'));
    s.check('in place once it’s gone', s.version() === '0.9.1');
    await s.quits();
  },
  // Started again right as it's being replaced (a browser's copy, the helper, the person): one of the new, never the old one.
  // The updater is held still meanwhile: the two change places in a few milliseconds, too soon to meet it.
  async race(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    s.open();
    await s.state('ready');
    const updater = s.updaters('Autoupdate');
    s.check('the updater is there, waiting for the quit', updater.length === 1);
    const old = () => s.log.filter((l) => l.what === 'started' && l.version === '0.9.0').length, before = old();
    for (const pid of updater) process.kill(pid, 'SIGSTOP');
    try {
      s.tell('quit');
      await s.until('its end', () => s.running().length === 0);
      s.open();
      await s.until('the old one, started again', () => s.log.some((l) => l.what === 'waits'));
      await wait(1500);
      s.check('it waits, with nothing of it started', s.running().length === 1 && old() === before && s.version() === '0.9.0', s.log.map((l) => l.what));
    } finally { for (const pid of updater) process.kill(pid, 'SIGCONT'); }
    await s.until('the new one', () => s.log.some((l) => l.what === 'started' && l.version === '0.9.1'));
    await s.until('only it', () => s.running().length === 1 && !s.updater());
    s.check('the new one runs, alone', s.version() === '0.9.1' && s.verifies() && old() === before, s.log.map((l) => l.what));
    await s.quits();
  },
  // The same with nobody held: whichever comes first, it ends the same.
  async quickrace(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    s.open();
    await s.state('ready');
    s.tell('quit');
    await s.until('its end', () => s.log.some((l) => l.what === 'gone'));
    // (Mid-swap there can be nothing to open for a moment, and macOS can lose a start that meets it: no line of it ever came on a busy Mac,
    // 2027-01-01. Opened again then, as the person would.)
    const came = () => s.log.some((l) => l.what === 'started' && l.version === '0.9.1'), since = Date.now(), old = s.log[0].pid;
    const runs = () => s.running().some((pid) => pid !== old);
    for (let tries = 1; !came() && Date.now() - since < 25_000; tries++) {
      let said = 'nothing came of it';
      try { s.open(); await s.until('its start', () => came() || runs(), 3000).catch(() => {}); } catch (e) { said = String((e as { stderr?: Buffer }).stderr || e).trim(); await wait(30); }
      if (runs() || came()) { await s.until('the new one', came); break; }
      console.log(`     quickrace: start ${tries}, ${Date.now() - since} ms after the quit: ${said}`);
    }
    s.check('the new one came', came());
    await s.until('only it', () => s.running().length === 1 && !s.updater());
    s.check('the new one runs, alone', s.version() === '0.9.1' && s.log.filter((l) => l.what === 'started' && l.version === '0.9.0').length <= 2, s.log.map((l) => l.what));
    await s.quits();
  },
  // A nightly only for who asked for them; the stable after it for both; back on Stable, never an older one.
  async nightlies(s) {
    const [n, stable] = [await s.archive({ version: '0.9.0.7' }), await s.archive({ version: '0.8.9' })];
    s.offer(n, stable);
    s.open();
    await s.state('newest');
    s.check('none by itself', !s.asked.includes('/0.9.0.7.zip'));
    s.tell('nightly');
    await s.state('ready');
    s.tell('restart');
    await s.until('the nightly', () => s.log.some((l) => l.what === 'started' && l.version === '0.9.0.7'));
    s.tell('stable');
    await s.until('a look as Stable', () => s.views('newest').some((l) => l.version === '0.9.0.7' && l.view.channel === 'stable'));
    await s.quits();
    s.check('Stable is older: the nightly stays', s.version() === '0.9.0.7');
    s.offer(await s.archive({ version: '0.9.1' }));
    s.open();
    await s.until('the next stable', () => s.views('ready').some((l) => l.view.next === '0.9.1'));
    await s.quits();
    s.check('until a newer stable is out', s.version() === '0.9.1');
  },
  // Turned off: said to be there, and only got when asked for.
  async byhand(s) {
    s.offer();
    s.open();
    await s.state('newest');
    s.tell('byItself off');
    s.offer(await s.archive({ version: '0.9.1' }));
    s.tell('look');
    await s.state('there');
    await wait(400);
    s.check('nothing downloaded', !s.asked.includes('/0.9.1.zip'), s.asked);
    s.tell('fetch');
    await s.state('ready');
    await s.quits();
    s.check('asked for, it’s there', s.version() === '0.9.1');
  },
  // Later on: a version that waited, with Margin killed before it could be put in place, is got again.
  async killed(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    let slow = true;
    s.answers = (q, r) => { if (slow && q.url === '/0.9.1.zip') { r.writeHead(200, { 'content-length': 50_000_000 }); r.write(Buffer.alloc(1000)); return true; } };
    s.open();
    await s.state('coming');
    for (const pid of s.running()) process.kill(pid, 'SIGKILL');
    await s.until('its end', () => s.running().length === 0);
    s.check('ended in the middle: the old one whole', s.version() === '0.9.0' && s.verifies());
    slow = false;
    s.open();
    await s.state('ready');
    await s.quits();
    s.check('and it came all the same', s.version() === '0.9.1');
  },
  async wrongkey(s) { s.offer(await s.archive({ version: '0.9.1', key: theirs })); s.open(); await s.refused('signature'); },
  async unsigned(s) { s.offer({ ...(await s.archive({ version: '0.9.1' })), signature: '' }); s.open(); await s.refused('signature'); },
  // The right key, another developer's app: the key alone isn't enough.
  async otherhand(s) {
    s.offer(await s.archive({ version: '0.9.1', by: other }));
    s.open();
    await s.refused('signature');
    s.offer();
    s.open();
    s.tell('look'); // (as above)
    await s.state('newest');
    await s.quits();
    s.check('and it’s not put in place later either', s.version() === '0.9.0');
  },
  async changed(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    s.answers = (q, r) => { if (q.url === '/0.9.1.zip') { r.writeHead(200); r.end(Buffer.alloc(300_000, 7)); return true; } };
    s.open();
    await s.refused('signature');
  },
  // An older app behind a newer number, and an older version in the feed.
  async older(s) {
    s.offer(await s.archive({ version: '0.8.0' }));
    s.open();
    await s.state('newest');
    s.check('an older version is none', !s.asked.includes('/0.8.0.zip'));
    s.offer(await s.archive({ version: '0.8.0', claims: '0.9.1' }));
    s.tell('look');
    await s.until('refused', () => s.views('failed').length);
    await s.quits();
    s.check('nor one that says it’s newer', s.version() === '0.9.0');
  },
  async cutoff(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    s.answers = (q, r) => { if (q.url === '/0.9.1.zip') { r.writeHead(200, { 'content-length': 5_000_000 }); r.write(Buffer.alloc(200_000)); setTimeout(() => r.destroy(), 200); return true; } };
    s.open();
    await s.refused('download');
  },
  async space(s) { s.offer(await s.archive({ version: '0.9.1', bytes: 2 ** 39 })); s.open(); await s.refused('space'); s.check('nothing was downloaded', !s.asked.includes('/0.9.1.zip')); },
  async newersystem(s) { s.offer({ ...(await s.archive({ version: '0.9.1' })), minimum: '99.0' }); s.open(); await s.state('system'); await s.quits(); s.check('one this Mac is too old for: said so', s.version() === '0.9.0' && !s.asked.includes('/0.9.1.zip')); },
  // The feed: gone, unsigned, signed by another, another app's, something else.
  async feeds(s) {
    s.store = '0.8.0'; // (past STORE_FROM, margin-core updates)
    const item = await s.archive({ version: '0.9.1' });
    s.open();
    await s.state('failed');
    const looks = async (what: string, feed: string) => {
      const n = s.views('failed').length;
      s.feed = () => feed;
      s.tell('look');
      await s.until(what, () => s.views('failed').length > n || s.views('coming').length || s.views('newest').length);
      s.check(`${what}: refused`, s.views().at(-1)!.view.state === 'failed' && s.views().at(-1)!.view.why === 'feed', s.views().at(-1)!.view);
    };
    s.check('gone: said so', s.views().at(-1)!.view.why === 'feed');
    await looks('unsigned', s.signed([item]).replace(/<!--[\s\S]*/, ''));
    await looks('signed by another', s.signed([item], theirs));
    await looks('changed after it was signed', s.signed([item]).replace('0.9.1', '0.9.9'));
    await looks('another app’s', s.signed([item]).replace(/[\s\S]*/, () => signFeed(feedText([item]), ours)));
    await looks('a web page', '<!doctype html><html><body>Please sign in to the Wi-Fi</body></html>');
    await looks('no version', signFeed(feedText([{ ...item, version: '9.9-evil' }]).replace('com.unibox.margin<', `${s.id}<`), ours));
    s.check('nothing downloaded from any', !s.asked.includes('/0.9.1.zip'));
    s.check('nor believed of the Chrome Web Store', s.views().every((l) => !l.view.store));
    await s.quits();
    s.check('the old one still there', s.version() === '0.9.0');
  },
  // Its address gone for good: the second one takes over.
  async elsewhere(s) {
    const feed = s.signed([await s.archive({ version: '0.9.1' })]);
    s.answers = (q, r) => { if (q.url === '/elsewhere.xml') { r.writeHead(200); r.end(feed); return true; } };
    s.open();
    for (let i = 0; i < 4 && !s.asked.includes('/elsewhere.xml'); i++) { await s.state('failed'); s.tell('look'); await wait(500); }
    await s.state('ready');
    await s.quits();
    s.check('got from there', s.version() === '0.9.1');
  },
  async offline(s) {
    s.answers = (q) => { q.socket.destroy(); return true; };
    s.open();
    await s.state('failed');
    s.check('said so', ['offline', 'feed'].includes(s.views().at(-1)!.view.why), s.views().at(-1)!.view);
    s.answers = () => false;
    s.offer(await s.archive({ version: '0.9.1' }));
    await s.state('ready'); // (looked for again by itself: half an hour later, by its fast clock)
    s.check('and it tries again by itself', true);
    await s.quits();
  },
  // margin-helper, a login item of its own: the new one runs after an update, and one macOS lost as the app was put in place
  // some other way (an install over it) is there again at the next start.
  async helper(s) {
    const care = async (how = '') => { const n = s.log.filter((l) => l.what === 'cared').length; s.tell(`care ${how}`); await s.until('looked after', () => s.log.filter((l) => l.what === 'cared').length > n); };
    s.offer(await s.archive({ version: '0.9.1', helper: true }));
    s.open();
    try {
      s.tell('helper on');
      await s.until('the helper running', () => s.helper().runs);
      const first = s.helper().pid;
      await s.state('ready');
      s.tell('restart');
      await s.until('the new one', () => s.log.some((l) => l.what === 'started' && l.version === '0.9.1'));
      console.log('     after the update, before it’s looked after:', JSON.stringify(s.helper()));
      await care('updated');
      await s.until('the helper after an update', () => s.helper().runs);
      s.check('after an update: the new one’s runs', s.helper().pid !== first, s.helper());
      // Put in place as scripts/safari.sh does: the old one moved away while it still runs, the new one there, the old one quit
      // and deleted. macOS notes where the app that asks it about its helper runs from, so what it notes is the old one's place.
      const [next, old] = [join(s.dir, 'next.app'), `${s.app}.old`];
      await s.build(next, { version: '0.9.2', helper: true });
      renameSync(s.app, old);
      renameSync(next, s.app);
      s.tell('helper ask');
      await s.until('its answer', () => s.log.filter((l) => l.what === 'helper').length > 1);
      await s.quits();
      rmSync(old, { recursive: true });
      try { execFileSync('/bin/launchctl', ['kickstart', '-k', `gui/${process.getuid!()}/${s.id}.helper`], { stdio: 'ignore' }); } catch { /* it can't */ }
      await wait(3000);
      const lost = s.helper();
      console.log('     after an install over it:', JSON.stringify(lost));
      s.check('an install over it: macOS lost the helper (else there’s nothing to repair)', !lost.runs, lost);
      s.open();
      await s.until('its start', () => s.log.some((l) => l.what === 'started' && l.version === '0.9.2'));
      await care();
      await s.until('the helper back', () => s.helper().runs);
      const back = s.helper().pid;
      await wait(12_000); // (longer than launchd waits before it tries one again)
      s.check('the next start: it runs again, and stays', s.helper().runs && s.helper().pid === back, s.helper());
    } finally {
      if (s.running().length) { s.tell('helper off'); await s.until('the helper’s end', () => !s.helper().there).catch(() => {}); }
      if (s.helper().there) try { execFileSync('/bin/launchctl', ['bootout', `gui/${process.getuid!()}/${s.id}.helper`], { stdio: 'ignore' }); } catch { /* gone */ }
    }
    s.check('taken away again', !s.helper().there);
    await s.quits();
  },
  // An extension in it, as Safari's is in Margin: what the person turned on stays on, and macOS never knows of a second one
  // (the new version unpacked beside the old, the old one taken out). That is what turns Safari's off.
  async extension(s) {
    const seen: string[] = [], look = () => { const now = JSON.stringify(s.extensions()); if (seen.at(-1) !== now) seen.push(now); return s.extensions(); };
    const one = (version: string) => { const all = look(); return all.length === 1 && all[0].version === version && all[0].turned === '+' && all[0].app === s.app; };
    try {
      s.open();
      await s.until('the extension known', () => look().length === 1);
      execFileSync('/usr/bin/pluginkit', ['-e', 'use', '-i', `${s.id}.Extension`]);
      await s.until('turned on', () => one('0.9.0'));
      s.offer(await s.archive({ version: '0.9.1', extension: true }));
      s.tell('look');
      await s.until('"ready"', () => { look(); return s.views().at(-1)?.view.state === 'ready'; });
      await wait(2000);
      s.check('a new version waits: still the one, on', one('0.9.0'), look());
      s.tell('restart');
      await s.until('the new one', () => { look(); return s.log.some((l) => l.what === 'started' && l.version === '0.9.1'); });
      await s.until('its extension', () => one('0.9.1')).catch(() => {});
      await wait(3000);
      s.check('after the update: the new one’s, still on, and no other', one('0.9.1'), look());
      s.check('never two of them', seen.every((x) => JSON.parse(x).length <= 1), seen);
      console.log('     what macOS had registered:', seen.map((x) => x.replaceAll(s.dir, '')).join(' -> '));
    } finally {
      await s.quits().catch(() => {});
      try { execFileSync('/usr/bin/pluginkit', ['-e', 'default', '-i', `${s.id}.Extension`]); execFileSync('/usr/bin/pluginkit', ['-r', join(s.app, 'Contents/PlugIns/Extension.appex')], { stdio: 'ignore' }); } catch { /* unknown to it */ }
    }
  },
  // Opened from a disk image: nothing can be put in its place, so it can move.
  async image(s) {
    s.offer(await s.archive({ version: '0.9.1' }));
    const image = join(s.dir, 'x.dmg'), at = join(s.dir, 'Volume');
    await run('/usr/bin/hdiutil', ['create', '-quiet', '-srcfolder', join(s.dir, 'Place'), '-format', 'UDRO', image]);
    await run('/usr/bin/hdiutil', ['attach', '-quiet', '-nobrowse', '-noautoopen', '-mountpoint', at, image]);
    try {
      s.open(join(at, 'Margin Updates Test.app'));
      await s.state('place');
      await wait(500);
      s.check('it doesn’t look for what it can’t put in place', s.asked.length === 0);
      s.tell('move');
      await s.until('moved', () => s.log.some((l) => l.what === 'moved'));
      await s.until('its end', () => s.running().length === 0);
      const there = join(s.dir, 'Applications/Margin Updates Test.app');
      s.check('a whole copy in Applications', s.version(there) === '0.9.0' && s.verifies(there));
      s.open(there);
      await s.state('ready');
      await s.quits();
      s.check('which updates itself', s.version(there) === '0.9.1');
    } finally { await run('/usr/bin/hdiutil', ['detach', '-quiet', '-force', at]).catch(() => {}); }
  },
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(all).filter((n) => n !== 'helper' && n !== 'extension');
const scenarios = names.map((n) => { if (!all[n]) throw Error(`No scenario ${n}: ${Object.keys(all).join(', ')}`); return new Scenario(n); });
let good = true;
try {
  // (A few at a time: each app, its feed and its bundle id are its own.)
  const left = [...scenarios];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let s = left.shift(); s; s = left.shift()) {
    let fine = await s.play(all[s.kind]);
    if (!fine && s.takenForGone && !s.lost && s.name === s.kind) {
      scenarios.push(s = new Scenario(s.kind, '-again'));
      fine = await s.play(all[s.kind]);
    }
    good = fine && good;
  } }));
} finally {
  for (const s of scenarios) s.clean();
  try { execFileSync('/usr/bin/security', ['delete-keychain', keychain], { stdio: 'ignore' }); } catch { /* gone */ }
  if (process.env.MARGIN_UPDATE_TESTS_KEEP) console.log(`kept: ${work}`);
  else {
    const lsregister = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
    for (const s of scenarios) try { execFileSync(lsregister, ['-u', s.app], { stdio: 'ignore' }); } catch { /* unknown to it */ }
    rmSync(work, { recursive: true, force: true });
  }
}

console.log(good ? 'updates: all good' : 'updates: FAILED');
process.exit(good ? 0 : 1);
