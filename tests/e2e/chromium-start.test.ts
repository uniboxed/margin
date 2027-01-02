// The Chrome build as the Chrome Web Store gives it (packed, without its key), in a browser started as Margin.app starts
// one: with no window (ChromiumSetup.swift `--no-startup-window`). Nothing in Chrome happens then but its start, so the
// copy's background has to listen for that (capabilities.ts `listensForStart`), or it never links and no page opens.
// A copy loaded from a folder can't show it: Chrome starts that one's background at every start, as if just installed,
// so this one is put in as another program puts one in (a file in "External Extensions"), and approved on the browser's own
// extensions page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { buildTo } from '../../scripts/build.ts';

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const until = async (is: () => unknown, ms: number) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (is()) return true; return !!is(); };
const gone = async (p: ChildProcess) => { if (p.exitCode !== null || p.signalCode) return; const end = new Promise<void>((done) => p.once('exit', () => done())); p.kill('SIGTERM'); await Promise.race([end, wait(8000).then(() => p.kill('SIGKILL'))]); };

// (The Mac's: the Chrome build links to Margin.app only on the Mac, by its user agent; CI's Linux runner skips it.)
test('Chrome on the Mac, started with no window: the store\'s copy starts with it, and asks for the app', { timeout: 120_000, skip: process.platform !== 'darwin' && 'the Mac only' }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'margin-start-')), bin = chromium.executablePath(), profile = join(root, 'profile');
  const base = [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--headless=new'];
  const running = new Set<ChildProcess>();
  const start = (...args: string[]) => { const p = spawn(bin, [...base, ...args], { stdio: 'ignore' }); running.add(p); return p; };
  try {
    const ext = join(root, 'ext'), packed = `${ext}.crx`;
    buildTo(ext, { profile: 'chrome', manifest: 'chrome' });
    const { key: _, ...manifest } = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
    writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest));
    execFileSync(bin, [`--user-data-dir=${join(root, 'packer')}`, '--use-mock-keychain', '--headless=new', `--pack-extension=${ext}`], { stdio: 'ignore', timeout: 30_000 });
    assert.ok(existsSync(packed), 'packed');
    // Its id: the key's hash, in letters.
    const key = execFileSync('openssl', ['rsa', '-in', `${ext}.pem`, '-pubout', '-outform', 'DER'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const id = [...createHash('sha256').update(key).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');

    // What Chrome starts when the copy asks for the app: a stand-in that only says it was started.
    const asked = join(root, 'asked'), host = join(root, 'host.sh');
    writeFileSync(host, `#!/bin/sh\necho "$1" >> "${asked}"\nexec cat > /dev/null\n`);
    chmodSync(host, 0o755);
    mkdirSync(join(profile, 'NativeMessagingHosts'), { recursive: true });
    writeFileSync(join(profile, 'NativeMessagingHosts', 'com.unibox.margin.json'), JSON.stringify({ name: 'com.unibox.margin', description: 'Margin e2e', path: host, type: 'stdio', allowed_origins: [`chrome-extension://${id}/`] }));
    mkdirSync(join(profile, 'External Extensions'));
    writeFileSync(join(profile, 'External Extensions', `${id}.json`), JSON.stringify({ external_crx: packed, external_version: manifest.version }));

    // Put in, and approved.
    const port = join(profile, 'DevToolsActivePort');
    const first = start('--remote-debugging-port=0');
    assert.ok(await until(() => existsSync(port) && readFileSync(port, 'utf8').includes('\n'), 20_000), 'the browser is up');
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}`);
    const page = await browser.contexts()[0].newPage();
    await page.goto('chrome://extensions/');
    const on = () => page.evaluate((its) => new Promise<boolean>((done) => { const c = (globalThis as any).chrome; c.management.setEnabled(its, true, () => c.management.get(its, (e: any) => done(!!e?.enabled && !c.runtime.lastError))); }), id);
    let approved = false;
    for (let i = 0; i < 40 && !approved; i++, await wait(250)) approved = await on().catch(() => false);
    assert.ok(approved, 'the copy is in the browser, and on');
    await page.goto('about:blank');
    assert.ok(await until(() => existsSync(asked), 15_000), 'it asks for the app as it\'s put in');
    await browser.close().catch(() => {});
    await gone(first);

    // And each time Margin starts the browser.
    for (const time of ['first', 'second']) {
      rmSync(asked, { force: true });
      const p = start('--no-startup-window');
      assert.ok(await until(() => existsSync(asked), 15_000), `the ${time} start with no window: its background runs, and asks for the app`);
      assert.match(readFileSync(asked, 'utf8'), new RegExp(`^chrome-extension://${id}/`));
      await gone(p);
    }
  } finally {
    await Promise.all([...running].map(gone));
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
