// Chrome and Edge hosted like Safari (docs/HOSTED-WINDOWS-CHROMIUM.md §3.2), end to end: the real Chromium build in
// Chrome for Testing (headless), linked through the real connector to a stand-in app (as chromium-relay.test.ts), which
// asks the copy what Margin.app asks of a hosted window: a window made for it with a mark (its tab's title carries the
// mark), an item shown there (the marked page replaced), the item's picture, the window put in full screen by the app
// (and kept there: Chromium's own "Margin full screen" leaves a hosted window alone), its tab closed, the window closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildTo } from '../../scripts/build.ts';
import { startFakeApp } from '../fake-app.ts';
import { elapse, until } from '../support/wait.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ID = 'njeebbcmlenfopaecfbphgcfihbdmkec';

// Margin.app's connector socket (RelayLink.swift's words), as chromium-relay.test.ts has it.
function relaySocket(path: string, app: Awaited<ReturnType<typeof startFakeApp>>) {
  const relays = new Set<{ socket: import('node:net').Socket, send: (m: unknown) => void, hello: any }>();
  const server = createNetServer((socket) => {
    let buffer = '';
    let hello: any = null;
    const send = (m: unknown) => socket.write(`${JSON.stringify(m)}\n`);
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (!hello) {
          hello = line;
          relays.add({ socket, send, hello });
          send({ k: 'relayWelcome', v: 1, version: line.version });
          continue;
        }
        const msg = line.msg;
        send({ ok: true, appOpen: true, launching: false, browser: hello.browser, pid: hello.pid });
        if (msg?.type === 'wantLink') for (const r of relays) if (r.hello.pid === hello.pid) r.send(app.linkInfo(msg.nonce));
      }
    });
    socket.on('close', () => { for (const r of relays) if (r.socket === socket) relays.delete(r); });
    socket.on('error', () => {});
  });
  return new Promise<{ close: () => Promise<void> }>((resolve) => server.listen(path, () => resolve({
    close: () => new Promise((done) => { for (const r of relays) r.socket.destroy(); server.close(() => done()); }),
  })));
}

// One page to show as an item: a plain, opaque page.
async function site() {
  const server: Server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Item page</title><body style="background:#2a6;margin:0;height:100vh"><main><p>Orchard schedule</p><div hidden>hidden</div><form><textarea>draft</textarea></form><div contenteditable>private edit</div><div style="display:none">secret</div><p>Tuesday</p></main></body>'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/item`, close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }) };
}

test('Chrome hosted: a marked window, an item shown in it, its picture, full screen kept, its tab and window closed', { timeout: 180_000, skip: process.platform !== 'darwin' && 'the Mac only (the build links where its user agent says Mac or Windows)' }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'margin-hosted-'));
  const app = await startFakeApp();
  const page = await site();
  let context: any = null;
  let relay: { close: () => Promise<void> } | null = null;
  try {
    const ext = join(root, 'ext');
    buildTo(ext, { profile: 'chrome', manifest: 'chrome' });
    const cargo = process.env.CARGO ?? (existsSync(join(homedir(), '.cargo/bin/cargo')) ? join(homedir(), '.cargo/bin/cargo') : 'cargo');
    execFileSync(cargo, ['build', '-q', '--release', '-p', 'margin-connector', '--manifest-path', join(ROOT, 'Cargo.toml')], { stdio: 'ignore' });
    // (A copy outside the checkout: run by Chrome from the Documents folder, macOS asks the person and it waits.)
    const binary = join(root, 'margin-connector');
    copyFileSync(join(ROOT, 'target/release/margin-connector'), binary);
    const socketPath = join(root, 'r.sock');
    relay = await relaySocket(socketPath, app);
    const userData = join(root, 'profile');
    mkdirSync(join(userData, 'NativeMessagingHosts'), { recursive: true });
    const host = join(root, 'host.sh');
    writeFileSync(host, `#!/bin/sh\nMARGIN_CONNECTOR_SOCKET="${socketPath}" MARGIN_CONNECTOR_NO_LAUNCH=1 exec "${binary}" "$@"\n`);
    chmodSync(host, 0o755);
    writeFileSync(join(userData, 'NativeMessagingHosts', 'com.unibox.margin.json'), JSON.stringify({
      name: 'com.unibox.margin', description: 'Margin e2e connector', path: host, type: 'stdio', allowed_origins: [`chrome-extension://${ID}/`],
    }));
    context = await chromium.launchPersistentContext(userData, {
      headless: false,
      viewport: null,
      args: ['--headless=new', '--window-size=1280,800', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    });
    let worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const first = await app.next('hello', { ms: 20_000 });
    assert.ok(first, 'linked');
    let hello = first;
    assert.equal(hello.browser, 'chrome');

    // The app's requests and their replies.
    let id = 0;
    const ask = async (type: string, payload: Record<string, unknown>, windowId: number | null = null) => {
      const n = ++id;
      const from = app.received.length;
      app.send({ k: 'req', id: n, epoch: hello.epoch, windowId, type, payload });
      const reply = await app.next('reply', { from, test: (m) => m.id === n, ms: 10_000 });
      assert.ok(reply, `${type}: answered`);
      assert.equal(reply.ok, true, `${type}: ${reply.error ?? ''}`);
      return reply.result;
    };
    const tabsOf = (windowId: number) => worker.evaluate((w: number) => chrome.tabs.query({ windowId: w }).then((ts) => ts.map((t) => ({ id: t.id, status: t.status, url: t.url || t.pendingUrl || '', title: t.title ?? '' }))), windowId);
    const stateOf = (windowId: number) => worker.evaluate((w: number) => chrome.windows.get(w).then((x) => x.state), windowId);

    // A window made for the app, marked: its tab's title carries the mark (what Windows finds it by).
    const mark = 'e2eMark1234';
    const made = await ask('newWindow', { fullscreen: false, hosted: true, mark });
    assert.ok(Number.isInteger(made?.windowId), JSON.stringify(made));
    const win = made.windowId as number;
    const marked = await until(async () => (await tabsOf(win)).find((t: any) => t.title === `Margin ${mark}`), { timeout: 10_000, interval: 50, what: 'the marked page\'s title' });
    assert.match(marked.url, /\/newtab\/newtab\.html\?mark=e2eMark1234$/);
    assert.equal((await tabsOf(win)).length, 1, 'one tab, the marked page: never handed off as a ⌘T tab');

    // The item shown there: the marked page replaced by the item's tab.
    const shown = await ask('hostShow', { windowId: win, itemId: 't-e2eitem', url: page.url });
    assert.equal(shown.created, true);
    await until(async () => { const ts = await tabsOf(win); return ts.length === 1 && ts[0].url === page.url && ts[0].id === shown.tabId; }, { timeout: 10_000, interval: 50, what: 'the item\'s page alone in the window' });
    await until(async () => (await tabsOf(win))[0].title === 'Item page', { timeout: 10_000, interval: 50, what: 'the item\'s page loaded' });

    // Where the page can go, said through the copy as it comes: nowhere at first, back after a same-page navigation.
    const said = async (url: string, back: boolean, what: string) => {
      const m = await app.next('push', { ms: 8000, test: (p) => p.msg?.type === 'pageHistory' && p.msg.url === url && p.msg.back === back });
      assert.ok(m, what);
      assert.deepEqual([m.windowId, m.msg.itemId, m.msg.tabId, m.msg.forward], [win, 't-e2eitem', shown.tabId, false], what);
    };
    await said(page.url, false, 'a new page: nowhere to go');
    await context.pages().find((p: any) => p.url() === page.url).evaluate(() => { history.pushState(null, '', '#two'); });
    await said(page.url + '#two', true, 'gone on in the page: back there is');
    await context.pages().find((p: any) => p.url() === page.url + '#two').evaluate(() => { history.replaceState(null, '', location.pathname); });

    // The window into full screen by the app; Chromium's own "Margin full screen" leaves it there: every windows call
    // the copy makes is recorded from here (the background's `api.windows` is this object), and its bounds changes.
    await worker.evaluate(() => {
      const g = globalThis as any;
      g.__updates = [];
      g.__bounds = 0;
      const update = chrome.windows.update.bind(chrome.windows);
      (chrome.windows as any).update = (windowId: number, props: object) => { g.__updates.push([windowId, props]); return update(windowId, props); };
      chrome.windows.onBoundsChanged?.addListener(() => { g.__bounds++; });
    });
    await ask('setWindowState', { windowId: win, state: 'fullscreen', land: false });
    await until(async () => (await stateOf(win)) === 'fullscreen', { timeout: 10_000, interval: 50, what: 'full screen' });
    await until(() => worker.evaluate(() => (globalThis as any).__bounds > 0), { timeout: 10_000, interval: 50, what: 'its bounds change heard' });
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) { seen.add(await stateOf(win)); await elapse(50, 'watched for a second: never taken out of full screen (a negative check)'); }
    assert.deepEqual([...seen], ['fullscreen'], 'never taken out of full screen by the copy');
    assert.deepEqual(await worker.evaluate(() => (globalThis as any).__updates), [[win, { state: 'fullscreen' }]], 'the app\'s one call, nothing of the copy\'s own');

    // Its picture, for a card in another Margin window.
    const picture = await ask('hostPicture', { windowId: win, itemId: 't-e2eitem' });
    assert.match(String(picture?.data ?? ''), /^data:image\/(jpeg|png);base64,/, 'a picture of the page');

    // Ask reads only the chosen page, even when text is selected or an editor has focus.
    const chat = (page: boolean) => ask('hostChatText', { itemId: 't-e2eitem', page });
    assert.deepEqual(await chat(false), { text: null });
    assert.deepEqual(await chat(true), { text: 'Orchard schedule Tuesday' });
    const article = context.pages().find((p: import('playwright').Page) => p.url() === page.url);
    await article.evaluate(() => {
      const text = document.querySelector('p')!.firstChild!;
      getSelection()!.setBaseAndExtent(text, 0, text, 7);
    });
    assert.deepEqual(await chat(false), { text: null });
    await article.evaluate(() => { document.querySelector('p')!.textContent = 'Updated schedule'; });
    await article.locator('[contenteditable]').focus();
    await article.locator('[contenteditable]').fill('New draft');
    assert.deepEqual(await ask('hostChatText', { itemId: 't-e2eitem', page: true, compare: 'editor' }), { text: null });
    assert.deepEqual(await chat(true), { text: 'Updated schedule Tuesday' }, 'the editor is omitted');
    await article.evaluate(() => { document.querySelector('form')!.append(document.activeElement!); });
    await article.locator('form [contenteditable]').focus();
    assert.deepEqual(await chat(true), { text: 'Updated schedule Tuesday' }, 'form editors are excluded');

    // A second item, then the first again: a tab switch only.
    const second = await ask('hostShow', { windowId: win, itemId: 't-e2eitem2', url: 'about:blank' });
    assert.notEqual(second.tabId, shown.tabId);
    assert.deepEqual(await chat(true), { text: null }, 'a background item never contributes text');
    const again = await ask('hostShow', { windowId: win, itemId: 't-e2eitem', url: page.url });
    assert.deepEqual({ tabId: again.tabId, created: again.created }, { tabId: shown.tabId, created: false });
    assert.deepEqual(Object.keys(again).filter((k) => k !== 'color'), ['tabId', 'created'], 'nothing else');
    // Its page's colour (content/page-color.ts: said by the page, in a window Margin.app draws, as it changes): given
    // with its show, for the app's quiet loader (issue #43). The page says it on its own time: waited for.
    await until(async () => (await ask('hostShow', { windowId: win, itemId: 't-e2eitem', url: page.url }))?.color === '#22aa66',
      { timeout: 10_000, interval: 100, what: 'its page\'s colour given with its show' });

    // Real page, extension, connector and hosted item. Neither activity report needs the target or player URL.
    const item = context.pages().find((p: import('playwright').Page) => p.url() === page.url);
    assert.ok(item);
    await item.evaluate(async () => {
      const link = document.createElement('a');
      link.download = 'sample.txt';
      link.href = 'data:text/plain,sample';
      link.textContent = 'Download sample';
      const player = document.createElement('audio');
      document.body.append(link, player);
      const audio = new AudioContext();
      const output = audio.createMediaStreamDestination();
      const source = audio.createConstantSource();
      source.offset.value = 0;
      source.connect(output);
      source.start();
      player.srcObject = output.stream;
      await audio.resume();
      await player.play();
    });
    const reported = async (activity: string) => {
      const result = await app.next('push', { ms: 8000, test: m => m.msg?.type === 'visit' && m.msg.activity === activity });
      assert.deepEqual(result?.msg, { type: 'visit', itemId: 't-e2eitem', tabId: shown.tabId, url: page.url, activity, load: false });
    };
    await reported('audio');
    await item.getByText('Download sample').click();
    await reported('download');

    // The browser's toolbar in the item's window for a moment, for an extension's panel (`hostToolbar`): another window
    // around the same tab, its page never loaded again, and back.
    const typeOf = (windowId: number) => worker.evaluate((w: number) => chrome.windows.get(w).then((x) => x.type), windowId);
    const all = () => worker.evaluate(() => chrome.windows.getAll().then((ws) => ws.map((w) => w.id!)));
    await item.evaluate(() => { (window as any).kept = 'kept'; });
    const plain = await ask('hostToolbar', { itemId: 't-e2eitem', on: false });
    assert.equal(await typeOf(plain.windowId), 'popup');
    assert.equal((await ask('hostToolbar', { itemId: 't-e2eitem' })).color, '#22aa66', 'its page\'s colour, for the cover while its window is made again');
    const at = { left: 40, top: 60, width: 900, height: 600 };
    const lent = await ask('hostToolbar', { itemId: 't-e2eitem', on: true, bounds: at });
    assert.notEqual(lent.windowId, plain.windowId);
    assert.equal(await typeOf(lent.windowId), 'normal');
    assert.deepEqual((await tabsOf(lent.windowId)).map((t: any) => t.id), [shown.tabId], 'the item\'s tab alone in it');
    assert.equal(await item.evaluate(() => (window as any).kept), 'kept', 'its page never loaded again');
    assert.equal((await ask('hostToolbar', { itemId: 't-e2eitem', on: true })).windowId, lent.windowId, 'there already: as it is');
    assert.equal((await ask('hostToolbar', { itemId: 't-e2eitem' })).behind, undefined, 'its tab in front');

    // What's on it held in its place as its box shrinks from the top, and let go again (`hostHold`).
    const size = (height: number) => item.setViewportSize({ width: 900, height });
    await size(600);
    const scrolled = () => item.evaluate(() => ({ at: scrollY, tall: innerHeight }));
    await item.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="tall" style="height:4000px"></div>'); scrollTo(0, 300); });
    const top = await scrolled();
    assert.deepEqual(await ask('hostHold', { windowId: lent.windowId, on: true }), { held: true });
    await size(550);
    await until(async () => (await scrolled()).tall === top.tall - 50 && (await scrolled()).at === top.at + 50, { timeout: 5000, interval: 50, what: 'scrolled by as much as its box starts lower' });
    assert.deepEqual(await ask('hostHold', { windowId: lent.windowId, on: false }), { held: true });
    await size(600);
    await until(async () => (await scrolled()).tall === top.tall && (await scrolled()).at === top.at, { timeout: 5000, interval: 50, what: 'back where it was' });
    await size(550);
    await until(async () => (await scrolled()).tall === top.tall - 50, { timeout: 5000, interval: 50, what: 'smaller again' });
    await size(600);
    // (Its height is said a moment top it hears of it.)
    await until(async () => (await scrolled()).tall === top.tall && (await scrolled()).at === top.at, { timeout: 5000, interval: 50, what: 'let go: where it was' });
    await item.evaluate(() => { document.getElementById('tall')!.remove(); });
    assert.deepEqual(await ask('hostHold', { windowId: 999_999, on: true }), { held: false }, 'no window of the app\'s');

    // The browser's own page about the item's site, and its extensions' page: one window, over the item's.
    const its = await ask('hostBrowserPage', { itemId: 't-e2eitem', page: 'site' });
    await until(async () => String((await tabsOf(its.windowId))[0]?.url).startsWith('chrome://settings/content/siteDetails?site=' + encodeURIComponent(new URL(page.url).origin)),
      { timeout: 10_000, interval: 50, what: 'the site\'s settings' });
    const list = await ask('hostBrowserPage', { itemId: 't-e2eitem', page: 'extensions' });
    await until(async () => String((await tabsOf(list.windowId))[0]?.url).startsWith('chrome://extensions') && !(await all()).includes(its.windowId), { timeout: 10_000, interval: 50, what: 'the extensions\' page in its place' });
    await worker.evaluate((w: number) => chrome.windows.remove(w), list.windowId);

    // (The browser's settings, opened there meanwhile: in a window of their own then, and closed again. Brave went down at that,
    // their tab moved: extension/engines/chromium/capabilities.ts `ownPageMoves`.)
    await worker.evaluate((w: number) => chrome.tabs.create({ windowId: w, url: 'chrome://settings/' }), lent.windowId);
    const back = await ask('hostToolbar', { itemId: 't-e2eitem', on: false, bounds: at });
    assert.equal(await typeOf(back.windowId), 'popup');
    const settings = await worker.evaluate(async () => (await chrome.tabs.query({})).filter((t) => /^chrome:\/\/settings/.test(t.pendingUrl || t.url || '')).map((t) => t.windowId));
    assert.equal(settings.length, 1, 'there once');
    assert.equal(await typeOf(settings[0]), 'popup');
    await worker.evaluate((w: number) => chrome.windows.remove(w), settings[0]);
    await until(async () => !(await all()).includes(settings[0]), { timeout: 5000, interval: 50, what: 'closed, the browser there still' });
    assert.equal(await item.evaluate(() => (window as any).kept), 'kept');
    await until(async () => !(await all()).includes(lent.windowId), { timeout: 10_000, interval: 50, what: 'the emptied window gone by itself' });
    assert.equal((await ask('hostShow', { windowId: back.windowId, itemId: 't-e2eitem', url: page.url })).tabId, shown.tabId, 'shown there from then on');

    // A new tab its page asks for: a popup from the start, said to the app as a tab, and an ordinary window never made (it
    // would be seen, and bring the last session's windows back where the browser is set to: content/new-tabs.ts).
    await worker.evaluate(() => { const g = globalThis as any; g.__made = []; chrome.windows.onCreated.addListener((w) => { g.__made.push(w.type); }); });
    await item.evaluate((url: string) => {
      document.body.insertAdjacentHTML('afterbegin', `<a id="blank" target="_blank" href="${url}?blank">blank</a> <a id="plain" href="${url}?aside">plain</a>
        <button id="open">open</button> <button id="sized">sized</button> <iframe id="frame" srcdoc='<base href="${url}"><a id="inner" target="_blank" href="${url}?frame">inner</a>'></iframe>`);
      const by = (id: string) => document.getElementById(id)!;
      by('open').onclick = () => { (window as any).got = window.open(`${url}?open`); };
      by('sized').onclick = () => { window.open(`${url}?sized`, 'sign-in', 'width=400,height=300'); };
    }, page.url);
    const opens = async (what: string, click: () => Promise<void>, said: { active: boolean, windowType: string }) => {
      const from = app.received.length;
      await click();
      const m = await app.next('push', { from, ms: 8000, test: (p) => p.msg?.type === 'hostTabOpened' });
      assert.ok(m, `${what}: said`);
      assert.deepEqual({ url: m.msg.url, opener: m.msg.openerItemId, active: m.msg.active, windowType: m.msg.windowType }, { url: `${page.url}?${what}`, opener: 't-e2eitem', ...said }, what);
      return m.msg.tabId as number;
    };
    const tab = { active: true, windowType: 'normal' };
    const blank = await opens('blank', () => item.click('#blank'), tab);
    await opens('aside', () => item.click('#plain', { modifiers: ['Meta'] }), { ...tab, active: false });
    await opens('open', () => item.click('#open'), tab);
    assert.equal(await item.evaluate(() => (window as any).got?.closed), false, 'the page has the window it opened');
    await opens('frame', () => item.frameLocator('#frame').locator('#inner').click(), tab);
    await opens('sized', () => item.click('#sized'), { active: true, windowType: 'popup' });
    assert.deepEqual([...new Set(await worker.evaluate(() => (globalThis as any).__made))], ['popup'], 'no ordinary window at any time');
    // (Its new item's window: the one made round it already, its page never loaded again.)
    assert.deepEqual(await ask('hostAdoptTab', { tabId: blank, itemId: 't-e2eblank' }), { ok: true });
    const its2 = await ask('newWindow', { itemId: 't-e2eblank', windowType: 'popup', url: `${page.url}?blank`, hosted: true });
    assert.deepEqual((await tabsOf(its2.windowId)).map((t: any) => t.id), [blank]);
    assert.equal(its2.there, true);

    // Through the built extension's isolated world and the real app link.
    const expected = 'https://menu.example/options';
    await context.route('https://menu.example/**', (r: import('playwright').Route) => r.fulfill({ contentType: 'text/html',
      body: '<main><h1>Menu</h1><table><tr><td>Lunch</td><td>$12</td></tr></table><input type="search" aria-label="Filter"><a href="/next">Next page</a></main>' }));
    await item.goto(expected);
    await until(async () => (await tabsOf(back.windowId)).some((t: any) => t.id === shown.tabId && t.status === 'complete' && t.url === expected),
      { timeout: 8000, interval: 50, what: 'the chosen page loaded' });
    const work = (job: object) => ask('hostChatText', { itemId: 't-e2eitem', expected, page: true, job });
    assert.match((await work({ mode: 'table' })).text, /row 1 cell 2 .*12/);
    const controls = await work({ mode: 'controls' });
    assert.match(controls.text, /r1 fill/);
    const fill = { mode: 'act', op: 'fill', ref: 'r1', value: 'pie', view: controls.view };
    assert.match((await work(fill)).text, /entered/);
    assert.ok((await work(fill)).error);
    assert.equal(await item.locator('input').inputValue(), 'pie');
    await item.locator('input').evaluate((e: Element) => e.remove());
    const captured = await work({ mode: 'picture' });
    assert.match(captured.picture?.slice(0, 28) ?? '', /^data:image\/jpeg;base64,/);
    assert.equal(captured.text, undefined);
    const links = await work({ mode: 'controls' });
    assert.match(links.text, /r1 press .*Next page/);
    const next = 'https://menu.example/next';
    await Promise.all([item.waitForURL(next, { timeout: 8000 }), work({ mode: 'act', op: 'press', ref: 'r1', view: links.view })]);
    assert.equal((await work({ mode: 'text' })).text, null, 'the previous address cannot read the next page');
    await until(async () => (await tabsOf(back.windowId)).some((t: any) => t.id === shown.tabId && t.status === 'complete' && t.url === next),
      { timeout: 8000, interval: 50, what: 'next page loaded' });
    const newExcerpt = await ask('hostChatText', { itemId: 't-e2eitem', expected: next, page: true, job: { mode: 'outline' } });
    assert.equal(newExcerpt.text, 'Menu');
    assert.notEqual(newExcerpt.documentToken, links.documentToken);

    // A version the store has for the copy: said to the app, and taken in as the app says. The copy starts again and links
    // again; the window and the page in it are as they were, and the item is found in it again.
    await item.evaluate(() => { (window as any).kept = 'kept'; document.body.insertAdjacentHTML('beforeend', '<textarea id="words"></textarea>'); });
    await item.locator('#words').fill('Half a sentence');
    // (Chromium starts a copy loaded from a folder again only with its developer mode on.)
    const extensions = await context.newPage();
    await extensions.goto('chrome://extensions');
    await extensions.evaluate(() => (chrome as any).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    await extensions.close();
    const waits = app.received.length;
    await worker.evaluate(() => (chrome.runtime.onUpdateAvailable as any).dispatch({ version: '99.0.0' }));
    const waiting = await app.next('push', { from: waits, ms: 8000, test: (m) => m.msg?.type === 'extensionUpdate' });
    assert.deepEqual(waiting?.msg, { type: 'extensionUpdate', version: '99.0.0' });
    await worker.evaluate(() => { (globalThis as any).before = true; });
    assert.equal(await ask('hostTakeUpdate', {}), true);
    const relinked = await app.next('hello', { from: waits, ms: 20_000 });
    assert.ok(relinked, 'linked again, by itself');
    hello = relinked;
    worker = await until(async () => { for (const w of context.serviceWorkers()) if (!await w.evaluate(() => (globalThis as any).before).catch(() => true)) return w; }, { timeout: 10_000, interval: 50, what: 'its background started again' });
    const there = (await ask('hostWindows', {})).windows.find((w: any) => w.windowId === back.windowId);
    assert.deepEqual(there?.urls, [next], 'the same window, its page still there');
    const tags = await ask('hostTags', { windows: [
      { windowId: back.windowId, role: 'main', front: 't-e2eitem', items: [{ itemId: 't-e2eitem', url: next }] },
      { windowId: win, role: 'main', front: 't-e2eitem2', items: [{ itemId: 't-e2eitem2', url: 'about:blank' }] },
    ] });
    assert.deepEqual(tags.tags.map((t: any) => [t.itemId, t.tabId]), [['t-e2eitem', shown.tabId], ['t-e2eitem2', second.tabId]], 'each item found in its window');
    const after = await ask('hostShow', { windowId: back.windowId, itemId: 't-e2eitem', url: next });
    assert.deepEqual({ tabId: after.tabId, created: after.created }, { tabId: shown.tabId, created: false }, 'shown as before, nothing opened');
    assert.deepEqual(await item.evaluate(() => [(window as any).kept, (document.getElementById('words') as HTMLTextAreaElement).value]), ['kept', 'Half a sentence'], 'never loaded again, what was typed still in it');

    // Closed from Margin's sidebar, then the window let go.
    assert.deepEqual(await ask('hostClose', { itemId: 't-e2eitem2' }), { closed: true });
    await until(async () => !(await tabsOf(win)).some((t: any) => t.id === second.tabId), { timeout: 10_000, interval: 50, what: 'its tab gone' });
    await ask('closeWindow', { windowId: back.windowId });
    await until(async () => !(await worker.evaluate((w: number) => chrome.windows.getAll().then((all) => all.some((x) => x.id === w)), back.windowId)), { timeout: 10_000, interval: 50, what: 'the window gone' });
  } finally {
    await context?.close().catch(() => {});
    await relay?.close();
    await app.close();
    await page.close();
    rmSync(root, { recursive: true, force: true });
  }
});
