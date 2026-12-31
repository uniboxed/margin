// Margin for Windows, end to end (e2e/README.md): `margin.exe --hosted` driving real windows, checked from outside —
// its own window and its WebView2 page (the page's DevTools port), the windows it hosts (the probe's Win32 reads), what
// it says in its log. Its own test app (e2e/test_app.rs, renamed copies: other apps to the Start menu), never a
// person's; Edge with a throwaway profile and Margin's extension. Everything Margin keeps goes under a folder of the
// run's own (`MARGIN_DATA_ROOT`). Each wait is for evidence, capped, the caps times `MARGIN_E2E_SLOW` (1; CI: 3);
// timing budgets only said in the log. Prints `ok N - …` / `not ok N - …`; exits 1 when any failed.
//
// node app/platforms/windows/e2e/run.mts [--bin target/release] [--only edge|apps] [--keep]
//   --keep: the run's folder left for reading (its logs); CI uploads it when a check failed (MARGIN_E2E_OUT).

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { crc32, deflateSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const BIN = resolve(ROOT, opt('--bin') ?? 'target/release');
const ONLY = opt('--only');
// `--budgets`: only the budgets at rest, measured, said and checked against their lines (`budgets()`), none of the checks.
const BUDGETS = args.includes('--budgets');
const KEEP = args.includes('--keep');
const SLOW = Math.max(1, Number(process.env.MARGIN_E2E_SLOW ?? (process.env.CI ? 3 : 1)) || 1);
const CI = !!process.env.CI;
const PAGE_PORT = 9441;
const EDGE_PORT = 9442;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const MENU = join(process.env.APPDATA ?? '', 'Microsoft\\Windows\\Start Menu\\Programs\\Margin E2E');
const APPS = ['a', 'b', 'ask', 'slow', 'private', 'two', 'minimized', 'single', 'stays', 'fixed', 'pushy', 'found', 'hung'] as const;
const appName = (k: string) => `Margin Test App ${k.toUpperCase()}`;

// ---- the run's own folder ----

const run = process.env.MARGIN_E2E_OUT ? resolve(process.env.MARGIN_E2E_OUT) : mkdtempSync(join(tmpdir(), 'margin-e2e-'));
mkdirSync(run, { recursive: true });
const dataRoot = join(run, 'data');
// Opening at sign-in, registered under the run's own key (MARGIN_TEST_RUN_KEY), never the person's Run key.
const SIGN_IN_KEY = `Software\\Margin E2E\\${run.split(/[\\/]/).pop()}`;
const reg = (...a: string[]) => { try { return execFileSync('reg', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
// The Run value Margin wrote there (its command), or null.
const runValue = () => (reg('query', `HKCU\\${SIGN_IN_KEY}\\Run`, '/v', 'Margin') ?? '').match(/Margin\s+REG_SZ\s+(.+)/)?.[1]?.trim() ?? null;
const drawnSettings = async () => (await hello())?.state?.settings ?? {};
function removeSignInKey() {
  reg('delete', `HKCU\\${SIGN_IN_KEY}`, '/f');
  // (The parent too, once no run's key is left under it.)
  if (!(reg('query', 'HKCU\\Software\\Margin E2E') ?? '').includes('HKEY_CURRENT_USER\\Software\\Margin E2E\\')) reg('delete', 'HKCU\\Software\\Margin E2E', '/f');
}
// A picture of the run's own for a space's background (MARGIN_TEST_PICK_PICTURE answers the picture picker with it):
// a 40 × 30 PNG, built here.
const picturePath = join(run, 'picture-e2e.png');
function testPicture() {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const [w, h] = [40, 30];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set([x * 6, y * 8, 120, 200], y * (w * 4 + 1) + 1 + x * 4);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  writeFileSync(picturePath, png);
}
const picturesDir = () => join(dataRoot, 'Margin', 'data', 'app', 'backgrounds');
// Whether Margin's page loads a picture at that address (its size, or 'error').
const pictureLoads = (url: string) => inPage(`new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth + 'x' + i.naturalHeight); i.onerror = () => r('error'); i.src = ${JSON.stringify(url)}; })`);
const appsDir = join(run, 'apps');
const themeDir = join(run, 'theme-e2e');
const THEME_ID = 'e2e-test-theme';
const edgeData = join(run, 'edge');
const logFile = () => join(dataRoot, 'Margin', 'logs', 'hosted.log');

// ---- checks ----

let n = 0;
let failed = 0;
const timings: string[] = [];
async function check(name: string, fn: () => Promise<void> | void) {
  n++;
  const t0 = Date.now();
  try {
    await fn();
    // (Whatever the check did, no browser was started on the person's own data: the backstop, below.)
    strayBrowsersFail();
    console.log(`ok ${n} - ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    failed++;
    console.log(`not ok ${n} - ${name}`);
    console.log(`  # ${String((e as Error)?.message ?? e).split('\n').join('\n  # ')}`);
  }
}

// ---- the backstop: throwaway browsers only ----

// Edge's and Chrome's main processes (no `--type=`) now: their pids, parents and command lines. Every throwaway one
// seen is remembered: a process whose command line can't be read (one starting or ending) is judged by its parent.
const throwawayPids = new Set<number>();
function browserMains(): { pid: number, ppid: number, cmd: string }[] {
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      "@(Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' OR Name='chrome.exe'\" | Select-Object ProcessId, ParentProcessId, CommandLine) | ConvertTo-Json -Compress"], { encoding: 'utf8' }).trim();
    const list = (out ? [JSON.parse(out)].flat() : []).map((p: any) => ({ pid: Number(p?.ProcessId), ppid: Number(p?.ParentProcessId), cmd: String(p?.CommandLine ?? '') }));
    for (const p of list) if (p.cmd.toLowerCase().includes(`--user-data-dir=${edgeData}`.toLowerCase())) throwawayPids.add(p.pid);
    return list.filter((p) => p.pid && !/\s--type=/.test(p.cmd));
  } catch { return []; }
}
// Those running before the run (the person's own, never looked at again), by pid.
const browsersBefore = new Set(browserMains().map((p) => p.pid));
const strayReported = new Set<number>();
// A browser started during the run on anything but the run's throwaway folder: its user data not named, or named
// outside the run's folder, or in the browsers' own folders under %LOCALAPPDATA% (2026-12-04: Margin's starter had
// started the person's Edge profile). One the person opened while the run went is listed too: the run fails, said.
function strayBrowsers(): { pid: number, ppid: number, cmd: string }[] {
  const local = (process.env.LOCALAPPDATA ?? '').toLowerCase();
  const own = [join(local, 'microsoft', 'edge'), join(local, 'google', 'chrome')].filter(() => local);
  return browserMains().filter((p) => {
    if (browsersBefore.has(p.pid) || strayReported.has(p.pid)) return false;
    // (Unreadable: the run's own when its parent is the run's Edge or this harness.)
    if (!p.cmd) return !(throwawayPids.has(p.ppid) || p.ppid === process.pid || p.ppid === edgeProc?.pid);
    const cmd = p.cmd.toLowerCase();
    const dir = cmd.match(/--user-data-dir="?([^"]+?)"?(?:\s|$)/)?.[1] ?? '';
    return !dir || !dir.startsWith(run.toLowerCase()) || own.some((o) => cmd.includes(o));
  });
}
function strayBrowsersFail() {
  const stray = strayBrowsers();
  stray.forEach((p) => strayReported.add(p.pid));
  must(stray.length === 0, `a browser started on data that isn't the run's throwaway folder (never the person's): ${stray.map((p) => `pid ${p.pid} (parent ${p.ppid}): ${p.cmd.slice(0, 300) || 'its command line unreadable'}`).join('; ')}`);
}
// A check not run here, said with its reason (TAP's `# SKIP`).
function skip(name: string, why: string) {
  n++;
  console.log(`ok ${n} - ${name} # SKIP ${why}`);
}
function must(cond: unknown, why: string): asserts cond {
  if (!cond) throw new Error(why);
}
// A budget said, never failed on: the log's (CI's machines are slow and shared).
function budget(what: string, ms: number, within: number) {
  timings.push(`${what}: ${ms} ms${ms > within ? ` (over its ${within} ms budget)` : ''}`);
}

// Waits for `fn` to give a value (not undefined, null or false), every 100 ms, at most `cap` seconds times SLOW.
async function until<T>(what: string, fn: () => T | Promise<T>, cap = 10): Promise<NonNullable<T>> {
  const end = Date.now() + cap * 1000 * SLOW;
  let last: unknown;
  for (;;) {
    try {
      const v = await fn();
      if (v !== undefined && v !== null && v !== false) return v as NonNullable<T>;
    } catch (e) { last = e; }
    if (Date.now() > end) throw new Error(`${what}: not within ${cap * SLOW} s${last ? ` (${String((last as Error).message ?? last)})` : ''}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

// ---- the probe (Win32 reads, keys) ----

type Win = { hwnd: number, pid: number, class: string, title: string, minimized: boolean, maximized: boolean, cloaked: boolean, owner: number, frame: [number, number, number, number], z: number };
const probe = (...a: (string | number)[]): any => JSON.parse(execFileSync(join(BIN, 'margin-e2e-probe.exe'), a.map(String), { encoding: 'utf8' }));
const windows = (...a: (string | number)[]): Win[] => probe('windows', ...a);
const margin = () => windows('--class', 'MarginAppWindow')[0];
const testApp = (k: string) => windows('--class', 'MarginTestApp', '--title', `${appName(k)} [`)[0];
// Whether a test app's process runs (a window hidden by Margin is still running; closed, it isn't).
const running = (k: string) => instances(k) > 0;
// How many of a test app's processes run (an open starts it once: a second is a launch again, its window not found).
// (CSV: tasklist's table cuts an image name at 25 characters, `margin-test-app-private.exe` among them.)
const instances = (k: string) => execFileSync('tasklist', ['/FI', `IMAGENAME eq margin-test-app-${k}.exe`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).toLowerCase().split(`"margin-test-app-${k}.exe"`).length - 1;

// ---- Margin's log ----

let mark = 0;
const logNow = () => (existsSync(logFile()) ? readFileSync(logFile(), 'utf8') : '');
const markLog = () => { mark = logNow().length; };
const since = () => logNow().slice(mark);
const saidSince = (re: RegExp) => re.test(since());
const waitLog = (re: RegExp, cap = 10) => until(`the log saying ${re}`, () => saidSince(re), cap);
// The crash watchdog's own log (`margin.exe --watch`), and the crash marker it clears.
const watchLog = () => { const f = join(dataRoot, 'Margin', 'logs', 'watch.log'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };
const markerFile = () => join(dataRoot, 'Margin', 'hosted.json');
// The watchdogs this run's Margins started (each launch's line in Margin's log), and whether a pid is still one of
// them (a margin.exe: a pid used again by anything else isn't).
const watchdogs = new Set<number>();
const endedWatchdogs = new Set<number>();
const startedWatchdogs = () => [...logNow().matchAll(/the watchdog started: pid (\d+)/g)].map((m) => Number(m[1]));
const pidRuns = (pid: number) => execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FI', 'IMAGENAME eq margin.exe', '/NH'], { encoding: 'utf8' }).toLowerCase().includes('margin.exe');
// (Ended only while it's this build's margin.exe: never a person's Margin that got the same pid.)
const pathOf = (pid: number) => { try { return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid}).Path`], { encoding: 'utf8' }).trim().toLowerCase(); } catch { return ''; } };
const killPid = (pid: number) => { if (pidRuns(pid) && pathOf(pid) === join(BIN, 'margin.exe').toLowerCase()) { try { execFileSync('taskkill', ['/F', '/PID', String(pid)], { stdio: 'ignore' }); } catch { /* gone */ } } };

// ---- DevTools (Margin's page, Edge's copy) ----

async function targets(port: number): Promise<any[]> {
  return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
}
async function cdp(wsUrl: string, expression: string): Promise<any> {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  try {
    const msg: any = await new Promise((r) => {
      ws.onmessage = (m) => { const v = JSON.parse(String(m.data)); if (v.id === 1) r(v); };
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true, userGesture: true } }));
    });
    if (msg.result?.exceptionDetails) throw new Error(msg.result.exceptionDetails.exception?.description ?? 'an exception');
    return msg.result?.result?.value;
  } finally { ws.close(); }
}
// A DevTools session of several calls (one socket), closed by `close`.
// (`heard`: each event the target sends, a domain's once it's enabled.)
async function session(wsUrl: string, heard?: (event: { method: string, params: any }) => void) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const waiting = new Map<number, (v: any) => void>();
  ws.onmessage = (m) => {
    const v = JSON.parse(String(m.data));
    if (typeof v.id !== 'number') { if (typeof v.method === 'string') heard?.(v); return; }
    const done = waiting.get(v.id);
    if (typeof done === 'function') { waiting.delete(v.id); done(v); }
  };
  const call = (method: string, params: Record<string, unknown> = {}): Promise<any> => new Promise((r, j) => {
    const n = ++id;
    waiting.set(n, (v) => (v.error ? j(new Error(`${method}: ${v.error.message}`)) : r(v.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  return { call, close: () => ws.close() };
}
// A button of Margin's page pressed by its words, wherever it is (a closed shadow root too: DevTools sees into those),
// by a real press at its middle.
async function pressButton(words: string) {
  const s = await session(await page());
  try {
    const { root } = await s.call('DOM.getDocument', { depth: -1, pierce: true });
    const find = (n: any): any => {
      if (n.localName === 'button' && (n.children ?? []).some((c: any) => c.nodeType === 3 && String(c.nodeValue).trim() === words)) return n;
      for (const k of [...(n.children ?? []), ...(n.shadowRoots ?? []), ...(n.contentDocument ? [n.contentDocument] : [])]) {
        const f = find(k);
        if (f) return f;
      }
      return null;
    };
    const button = find(root);
    must(button, `no button "${words}"`);
    const { model } = await s.call('DOM.getBoxModel', { backendNodeId: button.backendNodeId });
    const q: number[] = model.content;
    const x = (q[0] + q[2] + q[4] + q[6]) / 4, y = (q[1] + q[3] + q[5] + q[7]) / 4;
    for (const type of ['mousePressed', 'mouseReleased']) await s.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  } finally { s.close(); }
}
// The minimized card drawn in each built-in theme (Tirth, 2026-12-03): the theme's words ("… is minimized.") seen,
// nothing over them (the launcher drew over every theme's card before 2026-12-03), and Margin's Show it here on top,
// under them; both inside Margin's window; a picture of each kept in the run's folder (`--keep`) for a look by eye. The
// theme in use before is used again after (Arcadia where none was ever chosen: never the last one looked at).
async function minimizedCardInEachTheme() {
  const before = (await drawnSettings()).theme ?? 'arcadia';
  // (The built-in themes, as the build bundles them: each folder of app/shared/ui/themes with its theme.json.)
  const themes = join(ROOT, 'app/shared/ui/themes');
  const ids = readdirSync(themes).filter((d) => existsSync(join(themes, d, 'theme.json')));
  must(ids.length >= 2, `themes listed: ${JSON.stringify(ids)}`);
  const said: string[] = [], failed: string[] = [];
  try {
    for (const id of ids) {
      await send('updateSettings', { patch: { theme: id } });
      await until(`${id} in use`, async () => ((await drawnSettings()).theme === id ? true : undefined), 10);
      const s = await session(await page());
      try {
        // (Drawn: two frames after the theme's in use, then its words and the button found and hit-tested.)
        let last = '';
        const picture = async () => writeFileSync(join(run, `minimized-card-${id}.png`), Buffer.from((await s.call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
        const seen = await until(`${id}: the card's words and Show it here, each on top`, async () => {
          await s.call('Runtime.evaluate', { expression: 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))', awaitPromise: true });
          const { root } = await s.call('DOM.getDocument', { depth: -1, pierce: true });
          let words: any = null, button: any = null;
          const walk = (n: any, parent: any) => {
            if (!words && n.nodeType === 3 && /is minimized\./.test(String(n.nodeValue))) words = { text: n, parent };
            if (!button && n.localName === 'button' && (n.attributes ?? []).includes('m-restore-action')) button = n;
            for (const k of [...(n.children ?? []), ...(n.shadowRoots ?? []), ...(n.contentDocument ? [n.contentDocument] : [])]) walk(k, n.nodeType === 1 ? n : parent);
          };
          walk(root, null);
          last = `words ${words ? 'found' : 'not found'}, Show it here ${button ? 'found' : 'not found'}`;
          if (!words || !button) return undefined;
          const middle = async (node: any) => {
            const { model } = await s.call('DOM.getBoxModel', { backendNodeId: node.backendNodeId });
            const q: number[] = model.border;
            return { x: (q[0] + q[2] + q[4] + q[6]) / 4, y: (q[1] + q[3] + q[5] + q[7]) / 4, w: model.width, h: model.height };
          };
          const at = async (p: { x: number, y: number }) => (await s.call('DOM.getNodeForLocation', { x: Math.round(p.x), y: Math.round(p.y), includeUserAgentShadowDOM: true, ignorePointerEventsNone: true })).backendNodeId;
          const wp = await middle(words.parent), bp = await middle(button);
          const { cssVisualViewport: v } = await s.call('Page.getLayoutMetrics');
          const inside = (p: { x: number, y: number, w: number, h: number }) => p.w > 0 && p.h > 0 && p.x > 0 && p.y > 0 && p.x < v.clientWidth && p.y < v.clientHeight;
          const atButton = await at(bp);
          const buttonOnTop = atButton === button.backendNodeId || (button.children ?? []).some((c: any) => c.backendNodeId === atButton);
          // The words seen: their opacity (theirs and every ancestor's) and visibility, and nothing over their middle
          // but their own ancestors (the card lets the pointer through, so the hit test can't say: every element
          // drawn there is listed, a theme's launcher among them, and only Margin's see-through layer of Show it here
          // is let pass).
          const { object } = await s.call('DOM.resolveNode', { backendNodeId: words.parent.backendNodeId });
          const look = (await s.call('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: `function () {
            const up = new Set(); let o = 1;
            for (let n = this; n && n.nodeType === 1; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) { up.add(n); o *= Number(getComputedStyle(n).opacity); }
            const c = getComputedStyle(this), r = this.getBoundingClientRect();
            const name = (e) => e.localName + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '');
            const over = this.getRootNode().elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)
              .filter((e) => !up.has(e) && e.localName !== 'm-page-restore' && e.localName !== 'html' && e.localName !== 'body').map(name).slice(0, 4);
            return { opacity: Math.round(o * 100) / 100, visibility: c.visibility, over, bottom: r.bottom };
          }` })).result.value;
          const buttonTop = bp.y - bp.h / 2;
          const seenWords = look.opacity >= 0.5 && look.visibility === 'visible' && look.over.length === 0;
          const under = buttonTop >= look.bottom + 8;
          last = `words <${words.parent.localName}> "${String(words.text.nodeValue).trim()}" at ${JSON.stringify(wp)}${inside(wp) ? '' : ' (outside)'}, opacity ${look.opacity} ${look.visibility}, over them: ${JSON.stringify(look.over)}; Show it here at ${JSON.stringify(bp)}${inside(bp) ? '' : ' (outside)'}, on top: ${buttonOnTop ? 'yes' : `no (${atButton})`}, ${Math.round(buttonTop - look.bottom)} px under the words; the view ${v.clientWidth}x${v.clientHeight}`;
          return inside(wp) && inside(bp) && seenWords && buttonOnTop && under ? { words: String(words.text.nodeValue).trim(), gap: Math.round(buttonTop - look.bottom) } : undefined;
        }, 10).catch(async (e) => { await picture().catch(() => {}); failed.push(`${id}: ${e.message}: ${last}`); return null; });
        if (!seen) continue;
        await picture();
        said.push(`${id}: "${seen.words}", Show it here ${seen.gap} px under them`);
      } finally { s.close(); }
    }
  } finally {
    if (typeof before === 'string') {
      await send('updateSettings', { patch: { theme: before } });
      // (Drawn, its switch over, before the card's button is pressed: pressed while the theme was swapped, the button
      // found was gone before its box was read, 2026-12-10.)
      await until(`${before} drawn again`, async () => {
        const st = JSON.parse(await inPage('JSON.stringify(window.marginApp.stats())'));
        return st?.themeDrawn === before && st.swapsPending === 0 ? true : undefined;
      }, 10);
    }
  }
  console.log(`  # the minimized card in each theme: ${said.join('; ') || 'none drawn right'}`);
  must(failed.length === 0, failed.join('\n'));
}
// Margin's first window's page: the one found first, kept while it's there (a second Margin window's page is another
// target on the same port, maybe listed first, maybe still loading); after a restart, the new first one.
let firstPage = '';
async function page(): Promise<string> {
  const list = (await targets(PAGE_PORT)).filter((t) => t.type === 'page' && String(t.url).includes('overlay.html'));
  const p = list.find((t) => t.id === firstPage) ?? list[0];
  must(p, 'no page of Margin\'s');
  firstPage = p.id;
  return p.webSocketDebuggerUrl;
}
const inPage = async (expression: string) => cdp(await page(), expression);
// A message to Margin from its page (`chrome.webview`), its reply's value.
async function post(m: Record<string, unknown>): Promise<any> {
  const v = await inPage(`(() => new Promise((resolve) => { const wv = window.chrome.webview; const id = Math.floor(Math.random() * 1e9);
    const on = (e) => { if (e.data && e.data.reply === id) { wv.removeEventListener('message', on); resolve(e.data.value ?? null); } };
    wv.addEventListener('message', on); wv.postMessage({ ...${JSON.stringify(m)}, rid: id }); }))()`);
  return typeof v === 'string' ? JSON.parse(v) : v;
}
const send = async (type: string, payload: Record<string, unknown> = {}) => post({ op: 'send', type, payload: { windowId: 1, ...payload } });
const hello = async () => post({ op: 'hello' });
// The library's items as the page has them (its open tabs and those kept: margin-core's state, `openTabs`).
// Each one's `id` the page's own (an open tab's number, as its row activates or closes it), `mid` the library's (`t-…`,
// as a split names its panes).
const items = async (): Promise<any[]> => {
  const o = (await hello())?.state?.openTabs ?? {};
  const open = Object.values(o.tabs ?? {}).map((t: any) => ({ ...t, mid: t?.mid ?? t?.id }));
  const kept = Object.values(o.keptTabs ?? {}).map((t: any) => ({ ...t, mid: t?.id }));
  return [...open, ...kept.filter((k: any) => !open.some((t: any) => t.mid === k.mid))];
};

// ---- setup ----

let marginProc: ChildProcess | null = null;
let edgeProc: ChildProcess | null = null;
let server: Server | null = null;
let serverPort = 0;

function testApps() {
  mkdirSync(appsDir, { recursive: true });
  mkdirSync(MENU, { recursive: true });
  for (const k of APPS) {
    const exe = join(appsDir, `margin-test-app-${k}.exe`);
    copyFileSync(join(BIN, 'margin-test-app.exe'), exe);
    const lnk = join(MENU, `${appName(k)}.lnk`);
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${lnk}'); $s.TargetPath = '${exe}'; $s.Save()`]);
  }
}
// The Start menu's apps (the AppsFolder Margin reads at its start) listing every test app: a new shortcut takes a few
// seconds to reach it.
async function menuListed() {
  // (Each name at this run's own copy: a run just before leaves its entries, at copies gone, until Windows reads the
  // folder again.)
  await until('the test apps in the Start menu, at this run\'s copies', () => {
    const listed = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      "(New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder').Items() | Where-Object { $_.Name -like 'Margin Test App *' } | ForEach-Object { $_.Name + '|' + $_.Path }"], { encoding: 'utf8' })
      .split(/\r?\n/).map((l) => l.trim().toLowerCase());
    return APPS.every((k) => listed.includes(`${appName(k)}|${join(appsDir, `margin-test-app-${k}.exe`)}`.toLowerCase()));
  }, 60);
}
// (The Start menu's folder removed whatever happened; Explorer may hold it a moment: tried again, then by PowerShell.)
// A theme to import, the run's own: the theme kit's example copied under another id and name (a built-in theme's folder
// has more files than an import takes, `MAX_FILES` in app/shared/core/src/data/themes.rs, with its icons in it).
function testTheme() {
  cpSync(join(ROOT, 'skills/margin-theme/template'), themeDir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(themeDir, 'theme.json'), 'utf8'));
  manifest.id = THEME_ID;
  manifest.name = 'E2E Theme';
  writeFileSync(join(themeDir, 'theme.json'), JSON.stringify(manifest, null, 2));
}
// A browser profile's lasting set as Margin keeps it (data\<browser>\<profile>\: set.json, items\spaces.json), written
// before Margin's first start: imported into the library then, once (the run's own, a profile no browser has).
function testProfileSet() {
  const dir = join(dataRoot, 'Margin', 'data', 'edge', 'p-e2e-import');
  mkdirSync(join(dir, 'items'), { recursive: true });
  const at = Date.now();
  const space = { name: 'E2E Imported', emoji: '', color: '#6c5ce7', order: 0 };
  writeFileSync(join(dir, 'items', 'spaces.json'), JSON.stringify({ collection: 'spaces', format: 1, items: { 'sp-e2e': { updatedAt: at, value: space } } }));
  writeFileSync(join(dir, 'set.json'), JSON.stringify({ acked: 0, browser: 'edge', format: 1, profile: 'p-e2e-import', rev: '1-e2e', savedAt: at }));
}
function removeMenu() {
  try {
    rmSync(MENU, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch {
    try {
      execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Remove-Item -Recurse -Force -LiteralPath '${MENU}'`]);
    } catch { console.log(`# the Start menu's folder not removed: ${MENU}`); }
  }
}

// Margin's environment in a run: its own data, no connector launch, the page's DevTools port, the picker's answer, its
// sign-in registration under the run's own key, and the run's throwaway Edge folder for any browser Margin starts
// itself (its starter: never the person's own Edge or Chrome data; before 2026-12-04 a start it made used the person's).
function marginEnv() {
  return {
    ...process.env,
    MARGIN_DATA_ROOT: dataRoot,
    MARGIN_TEST_BROWSER_DATA: edgeData,
    MARGIN_TEST_BROWSER_EXTENSION: join(ROOT, 'dist', 'chromium'),
    MARGIN_CONNECTOR_NO_LAUNCH: '1',
    MARGIN_TEST_DEVTOOLS_PORT: String(PAGE_PORT),
    MARGIN_TEST_PICK: themeDir,
    MARGIN_TEST_RUN_KEY: SIGN_IN_KEY,
    MARGIN_TEST_PICK_PICTURE: picturePath,
  };
}
function startMargin(args: string[] = []) {
  const exe = join(BIN, 'margin.exe');
  const app = join(BIN, 'app');
  if (!existsSync(join(app, 'overlay.html')) || readFileSync(join(app, 'overlay.js'), 'utf8') !== readFileSync(join(ROOT, 'dist/app/overlay.js'), 'utf8')) {
    cpSync(join(ROOT, 'dist/app'), app, { recursive: true });
  }
  markLog();
  // (No arguments: Margin's default launch, hosted.)
  marginProc = spawn(exe, args, { detached: false, stdio: 'ignore', env: marginEnv() });
}

async function quitMargin() {
  const m = margin();
  if (m) probe('close', m.hwnd);
  // (Its process ended too: a Margin started before the last one has let go of its single instance would exit.)
  await until('Margin gone', () => !windows('--class', 'MarginAppWindow').length && (!marginProc || marginProc.exitCode != null || marginProc.signalCode != null), 30);
  // (Its watchdog with it: a quit leaves none running, an update could replace margin.exe at once. One seen ended
  // isn't asked about again: a run of many starts would otherwise ask about every one at each quit.)
  await until('its watchdog ended with it', () => startedWatchdogs().filter((p) => !endedWatchdogs.has(p)).every((p) => {
    const ended = !pidRuns(p);
    if (ended) endedWatchdogs.add(p);
    return ended;
  }), 5);
}

function startEdge() {
  mkdirSync(edgeData, { recursive: true });
  edgeProc = spawn(EDGE, [`--user-data-dir=${edgeData}`, `--load-extension=${join(ROOT, 'dist', 'chromium')}`, '--no-first-run',
    '--no-default-browser-check', `--remote-debugging-port=${EDGE_PORT}`, 'about:blank'], {
    stdio: 'ignore',
    env: { ...process.env, MARGIN_CONNECTOR_NO_LAUNCH: '1' },
  });
}
// The throwaway Edge's processes ended (every one of its user data folder's).
function stopEdge() {
  try {
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${edgeData}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`]);
  } catch { /* none */ }
}
// How soon a connector ends once its browser's port closes (UNVERIFIED.md: "within a second").
const CONNECTOR_GONE_MS = 1000;
type Proc4 = { pid: number, ppid: number, name: string, cmd: string, path: string };
// The run's Edge's connectors, each with its parents (the connector first), up to Edge: never another Edge's.
function edgeConnectors(): Proc4[][] {
  const json = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
    `@(Get-CimInstance Win32_Process -Filter "Name='margin-connector.exe' OR Name='cmd.exe' OR Name='msedge.exe'" | ForEach-Object { @{ pid = $_.ProcessId; ppid = $_.ParentProcessId; name = $_.Name; cmd = [string]$_.CommandLine; path = [string]$_.ExecutablePath } }) | ConvertTo-Json -Compress`], { encoding: 'utf8' }).trim();
  const all: Proc4[] = json ? [].concat(JSON.parse(json)) : [];
  const chain = (p: Proc4) => {
    const out = [p];
    for (let c = all.find((x) => x.pid === p.ppid); c && out.length < 6; c = all.find((x) => x.pid === c!.ppid)) out.push(c);
    return out;
  };
  return all.filter((p) => p.name.toLowerCase() === 'margin-connector.exe').map(chain)
    .filter((ch) => ch.some((x) => x.name.toLowerCase() === 'msedge.exe' && x.cmd.includes(edgeData)));
}
async function copyWorker(): Promise<string> {
  return until('Margin\'s copy in Edge', async () => {
    for (const t of await targets(EDGE_PORT)) {
      if (t.type !== 'service_worker') continue;
      const name = await cdp(t.webSocketDebuggerUrl, 'chrome.runtime.getManifest().name').catch(() => '');
      if (/Margin/.test(String(name))) return t.webSocketDebuggerUrl as string;
    }
    return undefined;
  }, 30);
}

// Test pages on this machine (never the network): one with a link opening a new tab, one a card's page.
function serve(): Promise<void> {
  server = createServer((req, res) => {
    const pages: Record<string, string> = {
      '/one': `<title>E2E One</title><h1>One</h1><a id="new" href="/two" target="_blank">two</a>`,
      '/two': `<title>E2E Two</title><h1>Two</h1>`,
      '/card': `<title>E2E Card</title><h1>Card</h1>`,
    };
    // (By its path, its query aside; `/link/<name>`: a link's own page, titled by its name, so its window is told from
    // every other's: a link check once found an older "E2E One" window and passed or failed by where that one was.)
    const path = new URL(req.url ?? '/', 'http://e2e').pathname;
    const link = path.match(/^\/link\/([a-z0-9-]+)$/)?.[1];
    const body = link ? `<title>E2E Link ${link}</title><h1>${link}</h1>` : pages[path] ?? '<title>E2E</title>';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8">${body}`);
  });
  return new Promise((r) => server!.listen(0, '127.0.0.1', () => { serverPort = (server!.address() as any).port; r(); }));
}
const at = (path: string) => `http://127.0.0.1:${serverPort}${path}`;

// ---- what a check reads ----

// The hosted window's place: within Margin's window, under it in the z-order.
// Margin's and the test apps' windows front to back, for a failure's message: which was where.
function zOrder() {
  const all = [...windows('--class', 'MarginAppWindow'), ...windows('--class', 'MarginTestApp')].sort((x, y) => x.z - y.z);
  return all.map(w => `z ${w.z} ${w.class === 'MarginAppWindow' ? 'Margin' : w.title} (pid ${w.pid}) at ${w.frame}`).join('; ');
}
function hostedUnder(w: Win | undefined, m = margin()) {
  must(w, 'no window');
  must(!w.minimized && !w.cloaked, `not on screen: ${JSON.stringify(w)}`);
  must(w.z > m.z, `in front of Margin's window (z ${w.z}, Margin's ${m.z}): ${zOrder()}`);
  const [x, y, cw, ch] = w.frame, [mx, my, mw, mh] = m.frame;
  must(x >= mx - 2 && y >= my - 2 && x + cw <= mx + mw + 2 && y + ch <= my + mh + 2, `outside Margin's window: ${w.frame} in ${m.frame}`);
}
// A key chord pressed only into `hwnd`, once it has the keyboard (never into a window that isn't the run's own).
async function keysInto(hwnd: number, chord: string) {
  probe('front', hwnd);
  await until('it in front with the keys', () => probe('foreground').hwnd === hwnd, 5);
  probe('keys', chord);
}
// Waits for a test app's window hosted where it goes (its placing follows Margin's window a moment later).
const placed = (k: string, cap = 10) => until(`${appName(k)} at its place`, () => { try { hostedUnder(testApp(k)); return true; } catch { return false; } }, cap);
// A test app back at `frame`, shown and not minimized, waited for (it's shown before it's placed: a read between the two
// sees where it was); what it was last seen as said when it never is.
async function backAt(k: string, frame: number[], cap = 10) {
  let seen: Win | undefined;
  try {
    return await until(`${appName(k)} back at ${frame}`, () => {
      seen = testApp(k);
      return seen && !seen.minimized && JSON.stringify(seen.frame) === JSON.stringify(frame) ? seen : undefined;
    }, cap);
  } catch (e) {
    const last = seen ? JSON.stringify({ frame: seen.frame, minimized: seen.minimized, z: seen.z }) : 'not listed';
    throw new Error(`${(e as Error).message}; last seen: ${last}`);
  }
}
const appItem = async (k: string) => (await items()).find((t) => t?.title === appName(k));

async function openApp(k: string) {
  const a = await until(`${appName(k)} among Margin's apps`, async () => ((await hello())?.apps ?? []).find((x: any) => x?.name === appName(k)), 20);
  markLog();
  await send('app.open', { bundleId: a.bundleId });
}

// ---- the run ----

async function apps() {
  await check('Margin\'s window is up, its page drawn', async () => {
    await until('Margin\'s window', () => margin(), 30);
    await waitLog(/its page drawn/, 30);
    must(await inPage('!!document.querySelector("*")'), 'no page');
  });
  await check("the browsers' host files written at the start (Chrome's, Edge's and the rest: at least 4)", async () => {
    const written = await until('the line said', () => logNow().match(/the browsers' host files written: (\d+)/)?.[1], 10);
    must(Number(written) >= 4, `only ${written} written`);
    must(!/host files weren't written|no connector beside margin\.exe/.test(logNow()), 'a warning said');
  });
  await check("the page's script dialogs return at once (alert and confirm, no handler: none shown)", async () => {
    const asked = cdp(await page(), `(() => { const t = performance.now(); alert('Margin e2e'); const c = confirm('Margin e2e'); return { ms: Math.round(performance.now() - t), c }; })()`);
    const out: any = await Promise.race([asked, new Promise((r) => setTimeout(() => r('held'), 5000 * SLOW))]);
    if (out === 'held') {
      // (A dialog left up holds the page: dismissed so the run can go on, and the check fails.)
      const s = await session(await page());
      try { await s.call('Page.handleJavaScriptDialog', { accept: false }); } catch { /* none */ } finally { s.close(); }
      throw new Error(`a dialog held the page for ${5 * SLOW} s`);
    }
    must(out?.ms < 1000, `held ${out?.ms} ms`);
    must(out?.c === false, `confirm answered ${out?.c}`);
  });
  await check("the page can't reach the network: a fetch to the web refused by its policy (connect-src)", async () => {
    const out: any = await inPage(`new Promise((r) => {
      const said = (e) => r({ directive: e.effectiveDirective || e.violatedDirective, uri: e.blockedURI });
      document.addEventListener('securitypolicyviolation', said, { once: true });
      fetch('https://example.com/').then(() => r({ fetched: true }), () => setTimeout(() => r({ failed: true }), 1000));
    })`);
    must(!out?.fetched, 'fetched');
    must(out?.directive === 'connect-src', `not refused by the policy: ${JSON.stringify(out)}`);
  });
  await check('the test apps are among Margin\'s apps', async () => {
    const names = await until('the apps listed', async () => {
      const list: any[] = (await hello())?.apps ?? [];
      const have = list.map((x) => x?.name);
      return APPS.every((k) => have.includes(appName(k))) ? have : undefined;
    }, 20);
    must(names.length > 0, 'none');
  });
  await check("a browser profile's set imported into the library at the first start", async () => {
    must(/library: imported 1 profile set\(s\): .*spaces 1/.test(logNow()), 'the import not said');
    await until('its space on the page', async () => (JSON.stringify((await hello())?.state?.spaces ?? null).includes('E2E Imported') ? true : undefined), 10);
  });
  await check('an app opened: hosted at the page area, under Margin\'s window', async () => {
    const t0 = Date.now();
    await openApp('a');
    const w = await until('its window hosted', () => { const w = testApp('a'); return w && w.z > margin().z ? w : undefined; }, 20);
    hostedUnder(w);
    must(instances('a') === 1, `started ${instances('a')} times (Margin's log: launched again?)`);
    budget('open A', Date.now() - t0, 3000);
  });
  await check('another app opened: the first parked, the second hosted', async () => {
    await openApp('b');
    await until('B hosted', () => { const w = testApp('b'); return w && w.z > margin().z ? w : undefined; }, 20);
    await until('A parked', () => !testApp('a'), 10);
    hostedUnder(testApp('b'));
    must(instances('b') === 1, `started ${instances('b')} times (Margin's log: launched again?)`);
  });
  await check('back to the first: shown again, the second parked', async () => {
    const a = await appItem('a');
    must(a, 'no item of A');
    markLog();
    await send('activateTab', { tabId: a.id });
    await until('A back', () => testApp('a'), 10);
    await until('B parked', () => !testApp('b'), 10);
    hostedUnder(testApp('a'));
  });
  await check("New Window: a second Margin window on the space it came from (on another monitor where there is one), nothing taken from the first; the engine following the window that hosts; one closed while it hosts held while it parks, Margin running", async () => {
    const first = margin();
    markLog();
    const opened = await send('newWindow', { fromWindowId: 1 });
    must(opened?.ok === true, `refused: ${JSON.stringify(opened)}`);
    const second = await until('a second Margin window', () => windows('--class', 'MarginAppWindow').find((w) => w.hwnd !== first.hwnd), 20);
    await waitLog(/Margin's window 2: the space of window 1/, 10);
    await waitLog(/Margin's window 2 opened \(New Window\)/, 10);
    must(testApp('a'), 'A taken from the first window');
    // (On another monitor at another scale, where the PC has one: the engine's frame and placing follow the window.)
    const secondNow = () => windows('--class', 'MarginAppWindow').find((w) => w.hwnd === second.hwnd);
    const onFirst = (m: any) => first.frame[0] >= m.rect[0] && first.frame[0] < m.rect[0] + m.rect[2];
    const other = (probe('monitors').monitors ?? []).find((m: any) => !onFirst(m));
    if (other) {
      const [x, y, w, h] = other.work;
      probe('move', second.hwnd, x + Math.round(w / 8), y + Math.round(h / 8), Math.round((w * 3) / 4), Math.round((h * 3) / 4));
      await until('the second window on the other monitor', () => { const s = secondNow(); return s && s.frame[0] >= x ? s : undefined; }, 10);
    }
    console.log(`# New Window: the second window on ${other ? `another monitor (scale ${other.scale})` : 'the same monitor (one here)'}`);
    // B shown in the second window: the engine follows it (one Margin window hosts at a time), A parked, the first
    // window's card for it.
    const b = ((await hello())?.apps ?? []).find((x: any) => x?.name === appName('b'));
    markLog();
    await send('app.open', { bundleId: b.bundleId, windowId: 2 });
    await waitLog(/the engine hosts in Margin's window 2 now/, 10);
    await until('B hosted in the second, within it', () => { try { hostedUnder(testApp('b'), secondNow()); return true; } catch { return undefined; } }, 20);
    await until('A parked', () => !testApp('a'), 10);
    // (The first window's card for A with A's window's picture, taken by Windows from its surface before it parked.)
    await waitLog(/Margin's window 1: its item \S+ shown in another window now: its card with its page's picture/, 10);
    const took = /pictured from its own surface: taken in (\d+) ms/.exec(logNow().slice(mark));
    must(took, 'no picture taken of A\'s window');
    timings.push(`A's window pictured: ${took![1]} ms`);
    // The first window in front: A taken back there, B parked.
    markLog();
    probe('front', first.hwnd);
    await waitLog(/the engine hosts in Margin's window 1 now/, 10);
    await until('A back in the first', () => testApp('a'), 20);
    await until('B parked', () => !testApp('b'), 10);
    // The second in front again: B taken back there; closed while it hosts: held while B is parked, then gone.
    markLog();
    probe('front', second.hwnd);
    await waitLog(/the engine hosts in Margin's window 2 now/, 10);
    await until('B back in the second', () => testApp('b'), 20);
    markLog();
    probe('close', second.hwnd);
    await waitLog(/Margin's window 2 closing while it hosts: the one shown parked first/, 10);
    await until('one Margin window again', () => (windows('--class', 'MarginAppWindow').length === 1 ? true : undefined), 20);
    await waitLog(/Margin's window 2 closed \(1 open, Margin keeps running\)/, 10);
    must(!/its park took too long/.test(logNow()), 'held to its cap: the park never said done');
    must(logNow().slice(mark).match(/Margin's window 2 closing while it hosts/g)?.length === 1, 'held more than once');
    must(marginProc?.exitCode == null, 'Margin quit');
    await until('B parked', () => !testApp('b'), 10);
    // The first in front: A taken back.
    probe('front', margin().hwnd);
    await until('A hosted in the first again', () => { const w = testApp('a'); return w && w.z > margin().z ? w : undefined; }, 20);
  });
  await check('a window that refuses to be captured (SetWindowDisplayAffinity): its card alone, the move not held for it', async () => {
    await openApp('private');
    await until('PRIVATE hosted', () => { const w = testApp('private'); return w && w.z > margin().z ? w : undefined; }, 20);
    const first = margin();
    // (Its window parked, pictured first, as soon as the new window hosts: one showing its space's item, or B.)
    markLog();
    must((await send('newWindow', { fromWindowId: 1 }))?.ok === true, 'no new window');
    const second = await until('a second Margin window', () => windows('--class', 'MarginAppWindow').find((w) => w.hwnd !== first.hwnd), 20);
    await waitLog(/Margin's window \d+ opened \(New Window\)/, 10);
    const id = Number(/Margin's window (\d+) opened \(New Window\)/.exec(logNow().slice(mark))![1]);
    const b = ((await hello())?.apps ?? []).find((x: any) => x?.name === appName('b'));
    await send('app.open', { bundleId: b.bundleId, windowId: id });
    await waitLog(/Margin's window 1: its item \S+ shown in another window now: its card, until/, 10);
    const none = /pictured from its own surface: none in (\d+) ms/.exec(logNow().slice(mark));
    must(none, 'no picture asked of its window');
    must(Number(none![1]) < 600, `held ${none![1]} ms (its wait 400)`);
    timings.push(`a refusing window's picture given up: ${none![1]} ms`);
    await until('B hosted in the second', () => testApp('b'), 20);
    markLog();
    probe('close', second.hwnd);
    await until('one Margin window again', () => (windows('--class', 'MarginAppWindow').length === 1 ? true : undefined), 20);
    probe('front', first.hwnd);
    const item = await appItem('private');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('PRIVATE gone (its process ended)', () => !running('private'), 20);
    // (A in front again, as the checks after it have it.)
    const a = await appItem('a');
    must(a, 'no item of A');
    await send('activateTab', { tabId: a.id });
    await until('A hosted', () => { const w = testApp('a'); return w && w.z > margin().z ? w : undefined; }, 20);
  });
  await check("a Margin window closed while it hosts a window that refuses to hide: its close held only until the park is asked (its cap, said, is for a park never answered); the refusal the reconciler's: window mode, the window left on screen; Margin running", async () => {
    const first = margin();
    markLog();
    must((await send('newWindow', { fromWindowId: 1 }))?.ok === true, 'no new window');
    const second = await until('a second Margin window', () => windows('--class', 'MarginAppWindow').find((w) => w.hwnd !== first.hwnd), 20);
    await waitLog(/Margin's window \d+ opened \(New Window\)/, 10);
    const id = Number(/Margin's window (\d+) opened \(New Window\)/.exec(since())![1]);
    const stays = ((await hello())?.apps ?? []).find((x: any) => x?.name === appName('stays'));
    await send('app.open', { bundleId: stays.bundleId, windowId: id });
    const secondNow = () => windows('--class', 'MarginAppWindow').find((w) => w.hwnd === second.hwnd);
    await until('STAYS hosted in the second', () => { try { hostedUnder(testApp('stays'), secondNow()); return true; } catch { return undefined; } }, 20);
    markLog();
    const t0 = Date.now();
    probe('close', second.hwnd);
    const cap = Number((await until('the hold said with its cap', () => /Margin's window \d+: its close held at most (\d+) ms/.exec(since())?.[1], 10)));
    await until('one Margin window again', () => (windows('--class', 'MarginAppWindow').length === 1 ? true : undefined), (cap / 1000) + 10);
    const held = Date.now() - t0;
    // (The engine's park is answered as asked; Windows' refusal is the reconciler's to find after: the hold's cap is
    // for a park never answered, not reached here. DECISIONS.md, "Windows: the runs' reads checked".)
    must(!saidSince(/its park took too long/), `held to its cap: ${since().slice(-300)}`);
    must(held < cap, `closed ${held} ms after its close, its cap ${cap} ms`);
    timings.push(`a close held while a refusing window's park is asked: ${held} ms (cap ${cap})`);
    await waitLog(/stays\.exe: park again → Windows refused park again/, 10);
    must(testApp('stays') && !testApp('stays')!.minimized, 'its window not left on screen');
    must(marginProc?.exitCode == null, 'Margin quit');
    probe('front', first.hwnd);
    const item = await appItem('stays');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('STAYS gone (its process ended)', () => !running('stays'), 20);
    const a = await appItem('a');
    must(a, 'no item of A');
    await send('activateTab', { tabId: a.id });
    await until('A hosted', () => { const w = testApp('a'); return w && w.z > margin().z ? w : undefined; }, 20);
  });
  await check('Margin minimized by its title bar\'s command (SC_MINIMIZE): the app hidden with it; restored: back', async () => {
    const before = testApp('a')!.frame;
    const sent = probe('syscommand', margin().hwnd, 'minimize');
    await until(`Margin minimized (${JSON.stringify(sent)})`, () => margin()?.minimized, 10);
    await until('A hidden', () => !testApp('a'), 10);
    const back = probe('syscommand', margin().hwnd, 'restore');
    await backAt('a', before).catch((e) => { throw new Error(`${e.message} (restore: ${JSON.stringify(back)})`); });
  });
  await check('Margin minimized by Windows (ShowWindow): the app hidden with it; restored: back at its place', async () => {
    const before = testApp('a')!.frame;
    probe('minimize', margin().hwnd);
    await until('Margin minimized', () => margin()?.minimized, 10);
    await until(`A hidden (`+JSON.stringify(testApp('a'))+`)`, () => !testApp('a'), 10);
    probe('restore', margin().hwnd);
    await backAt('a', before);
  });
  // Windows' own window keys with the hosted app holding the keyboard (sent only once it has it; every modifier let go
  // after each chord, and again whatever happened).
  await check('Win+Down with the hosted app\'s keys: Margin minimized with it; restored: back at its place', async () => {
    const before = testApp('a')!.frame;
    try {
      await keysInto(testApp('a')!.hwnd, 'win+down');
      await until('Margin minimized', () => margin()?.minimized, 10);
      await until('A hidden', () => !testApp('a'), 10);
    } finally {
      probe('keys', 'release');
      if (margin()?.minimized) probe('restore', margin().hwnd);
    }
    await backAt('a', before);
  });
  await check('Win+Up with the hosted app\'s keys: Margin maximized, the app at its new page area; restored: both back', async () => {
    const before = margin().frame;
    const work: number[] = (probe('monitors').monitors ?? []).find((m: any) => before[0] >= m.rect[0] && before[0] < m.rect[0] + m.rect[2])?.work;
    must(work, 'Margin\'s monitor not read');
    markLog();
    try {
      await keysInto(testApp('a')!.hwnd, 'win+up');
      // (Maximized: its client the work area, its frame past it by the resize border on each side.)
      await until(`Margin maximized over ${work}`, () => { const f = margin()?.frame; return f && f[0] <= work[0] && f[1] <= work[1] && f[0] + f[2] >= work[0] + work[2] && f[1] + f[3] >= work[1] + work[3] ? true : undefined; }, 10);
      await placed('a');
    } finally {
      probe('keys', 'release');
      probe('restore', margin().hwnd);
    }
    await until(`its place back ${before}`, () => JSON.stringify(margin()?.frame) === JSON.stringify(before), 10);
    await placed('a');
  });
  await check('full screen: Margin\'s window over its monitor, the app at its page area; out again: its place back', async () => {
    const before = margin().frame;
    const monitor: number[] = probe('monitor', margin().hwnd).rect;
    await send('toggleFullscreen');
    await until(`over its monitor ${monitor}`, () => JSON.stringify(margin()?.frame) === JSON.stringify(monitor), 10);
    await placed('a');
    await send('toggleFullscreen');
    await until(`its place back ${before}`, () => JSON.stringify(margin()?.frame) === JSON.stringify(before), 10);
    await placed('a');
  });
  await check("a setting changed in Margin's Settings: kept in Margin's own store (seeded once at the first start)", async () => {
    // (From the profile set the run wrote before the first start, the one a window drew from: testProfileSet's.)
    must(/settings seeded into Margin's own store from edge's set/.test(logNow()), "the first start's seed not said");
    await send('updateSettings', { patch: { archiveAfterHours: 7 } });
    const file = join(dataRoot, 'Margin', 'data', 'app', 'items', 'settings.json');
    await until('archiveAfterHours kept in settings.json', () => {
      if (!existsSync(file)) return undefined;
      const items = JSON.parse(readFileSync(file, 'utf8')).items ?? {};
      return items.archiveAfterHours?.value === 7 ? true : undefined;
    }, 10);
    must(!existsSync(join(dataRoot, 'Margin', 'window-settings.json')) || !/archiveAfterHours/.test(readFileSync(join(dataRoot, 'Margin', 'window-settings.json'), 'utf8')), 'never in window-settings.json');
  });
  await check('auto-archive: a web item never shown, unused past archiveAfterHours, goes to the archive on the session\'s own deadline; the apps\' items stay', async () => {
    // (Here, before the Edge checks: the library has only the test apps' items, which are never archived.)
    const url = 'https://archive.e2e.test/';
    const made = await send('addItem', { url, title: 'E2E Archive', target: { kind: 'web', browser: 'edge', profile: null } });
    must(made?.ok !== false, `refused: ${JSON.stringify(made)}`);
    await until('the item in the library', async () => ((await items()).some((t) => t?.url === url) ? true : undefined), 10);
    // (2 s: the pass that the settings change runs finds it not due yet; the next, at its due time, archives it.)
    markLog();
    await send('updateSettings', { patch: { archiveAfterHours: 2 / 3600 } });
    await waitLog(/auto-archive: t-\S+ unused for more than/, 15);
    await until('gone from the library', async () => ((await items()).some((t) => t?.url === url) ? undefined : true), 10);
    must(!!(await appItem('a')) && !!(await appItem('b')), 'an app\'s item archived');
    await send('updateSettings', { patch: { archiveAfterHours: 7 } });
  });
  await check('opening at sign-in: registered at the first start; Settings\' switch turns it off and on; turned off in Windows\' Startup settings: said, never overridden', async () => {
    const here = `"${join(BIN, 'margin.exe')}" --login`;
    must(runValue() === here, `registered: ${runValue()}`);
    must(/Margin opens at sign-in now/.test(logNow()), 'not said');
    must((await drawnSettings()).openAtSignIn === true, 'the switch not on');
    await send('updateSettings', { patch: { openAtSignIn: false } });
    await until('the registration removed', () => (runValue() === null ? true : undefined), 10);
    must((await drawnSettings()).openAtSignIn === false, 'the switch not off');
    await send('updateSettings', { patch: { openAtSignIn: true } });
    await until('registered again', () => (runValue() === here ? true : undefined), 10);
    // Windows' own Startup switch turned off: the page says so; on asked again: left to Windows.
    reg('add', `HKCU\\${SIGN_IN_KEY}\\StartupApproved\\Run`, '/v', 'Margin', '/t', 'REG_BINARY', '/d', '030000000000000000000000', '/f');
    const off = await drawnSettings();
    must(off.openAtSignIn === false && off.openAtSignInTurnedOff === true, `drawn: ${JSON.stringify(off)}`);
    await send('updateSettings', { patch: { openAtSignIn: true } });
    await waitLog(/opening at sign-in left to Windows' Startup settings/, 10);
    must(runValue() === here, 'changed');
    reg('delete', `HKCU\\${SIGN_IN_KEY}\\StartupApproved\\Run`, '/v', 'Margin', '/f');
    must((await drawnSettings()).openAtSignIn === true, 'not on again once Windows\' switch is');
    // (Turned off for the sign-in check: a removed registration is never made again by itself.)
    await send('updateSettings', { patch: { openAtSignIn: false } });
    await until('the registration removed', () => (runValue() === null ? true : undefined), 10);
  });
  await check("a space's picture: chosen in its picker, made and kept by its bytes, served to the page by its id alone; one dropped the same", async () => {
    const chosen = await send('backgroundChoose');
    must(chosen?.ok === true && /^[0-9a-f]{64}$/.test(chosen?.result?.id ?? ''), `chosen: ${JSON.stringify(chosen)}`);
    const id: string = chosen.result.id;
    must(existsSync(join(picturesDir(), `${id}.png`)), 'not kept as a PNG (it has transparency)');
    must(await pictureLoads(`margin-app://app/background/${id}`) === '40x30', 'not served to the page');
    must(await pictureLoads(`margin-app://app/background/${'0'.repeat(64)}`) === 'error', 'a picture that isn\'t kept served');
    must(await pictureLoads('margin-app://app/overlay.html') === 'error', 'something else of the scheme served');
    const dropped = await send('backgroundAdd', { bytes: readFileSync(picturePath).toString('base64') });
    must(dropped?.ok === true && dropped?.result?.id === id, `dropped: ${JSON.stringify(dropped)} (the same picture: the same id)`);
    const junk = await send('backgroundAdd', { bytes: Buffer.from('<html>not a picture</html>').toString('base64') });
    must(junk?.ok === false && typeof junk?.error === 'string', `junk: ${JSON.stringify(junk)}`);
  });
  await check('Copy Link: the address on the clipboard', async () => {
    const url = `https://e2e.example/${Date.now()}`;
    await send('copyUrl', { url });
    await until('on the clipboard', () => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard'], { encoding: 'utf8' }).trim() === url, 10);
  });
  await check('a theme imported (its picker answered by the run), previewed, used, then removed', async () => {
    markLog();
    await post({ op: 'perform', name: 'theme.import', arg: null });
    await waitLog(/themes: a folder read/, 10);
    await until('Use Theme pressed', async () => { try { await pressButton('Use Theme'); return true; } catch { return false; } }, 10);
    await waitLog(/themes: one stored/, 10);
    await until('in the themes listed', async () => ((await hello())?.themes ?? []).some((t: any) => t?.id === THEME_ID), 10);
    markLog();
    await post({ op: 'perform', name: 'theme.remove', arg: { id: THEME_ID } });
    await waitLog(/themes: one removed/, 10);
    await until('gone from the themes listed', async () => !((await hello())?.themes ?? []).some((t: any) => t?.id === THEME_ID), 10);

  });
  await check('a split side by side: both apps at their panes', async () => {
    const [a, b] = [await appItem('a'), await appItem('b')];
    must(a && b, 'items');
    const made = await send('createSplit', { panes: [a.mid, b.mid], focus: b.mid });
    must(made?.ok !== false, `refused: ${JSON.stringify(made)}`);
    // (Waited for side by side, not just both shown: the app shown before keeps the whole page area until it's laid out
    // into its pane a moment after the other's, seen on GitHub's runner, 2026-12-04.)
    let seen = '';
    const [wa, wb] = await until('both hosted side by side', () => {
      const x = testApp('a'), y = testApp('b');
      seen = `${x?.frame} ${y?.frame}`;
      return x && y && x.frame[0] + x.frame[2] <= y.frame[0] + 2 ? [x, y] as const : undefined;
    }, 20).catch((e) => { throw new Error(`${(e as Error).message}: not side by side: ${seen}`); });
    hostedUnder(wa); hostedUnder(wb);
  });
  await check('the split stacked: one above the other', async () => {
    const split = ((await hello())?.state?.splits ?? [])[0];
    must(split?.id, 'no split');
    const turned = await send('toggleSplitAxis', { splitId: split.id });
    must(turned?.ok !== false, `refused: ${JSON.stringify(turned)}`);
    const [wa, wb] = await until('stacked', () => {
      const x = testApp('a'), y = testApp('b');
      return x && y && (x.frame[1] + x.frame[3] <= y.frame[1] + 2 || y.frame[1] + y.frame[3] <= x.frame[1] + 2) ? [x, y] as const : undefined;
    }, 20);
    hostedUnder(wa); hostedUnder(wb);
  });
  // (Tirth, 2026-12-06: Ctrl+W on a split closes all of it, decisions/2026-12-06-close-whole-split.md; a pane alone is
  // closed from its row.)
  await check('Ctrl+W in Margin\'s page with a split in front: its Close Tab closes the whole split, both its apps gone', async () => {
    const a = await appItem('a');
    must(a, 'no item of A');
    await send('activateTab', { tabId: a.id });
    markLog();
    await keysInto(margin().hwnd, 'ctrl+w');
    await waitLog(/Close Tab/, 10);
    await until('A and B closed (their processes ended)', () => !running('a') && !running('b'), 20);
    await until('neither of its items left in the tab list', async () => (!(await appItem('a')) && !(await appItem('b')) ? true : undefined), 10);
  });
  await check('a close that asks: the app shown to the person with its question, closed once answered', async () => {
    await openApp('ask');
    await until('ASK hosted', () => { const w = testApp('ask'); return w && w.z > margin().z ? w : undefined; }, 20);
    const item = await appItem('ask');
    must(item, 'no item');
    markLog();
    await send('closeTab', { tabId: item.id });
    const asking = await until('its question up', () => windows('--class', 'MarginTestApp', '--title', '[asking]')[0], 20);
    const owner = asking.hwnd;
    probe('button', owner, 'No');
    await until('ASK gone (its process ended)', () => !running('ask'), 20);
  });
  await check('an app slow to show its window (3 s): started once, hosted when its window comes', async () => {
    await openApp('slow');
    await until('SLOW hosted', () => { const w = testApp('slow'); return w && w.z > margin().z ? w : undefined; }, 20);
    must(instances('slow') === 1, `started ${instances('slow')} times (Windows' reopen launches it again)`);
    const item = await appItem('slow');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('SLOW gone (its process ended)', () => !running('slow'), 20);
  });
  await check("an app with two windows: one hosted (its frontmost, Windows' reading of the main window), the other left on screen as it was; closed: both gone", async () => {
    const both = () => windows('--class', 'MarginTestApp', '--title', `${appName('two')} [`);
    await openApp('two');
    const hosted = await until('one of its windows hosted', () => both().find((w) => { try { hostedUnder(w); return true; } catch { return false; } }), 20);
    const other = both().find((w) => w.hwnd !== hosted.hwnd);
    must(other && !other.minimized, `its other window hidden or minimized by Margin (${JSON.stringify(both())})`);
    console.log(`# two windows: hosted its ${/\[second\]/.test(hosted.title) ? 'second' : 'first'} (the frontmost as it opened)`);
    must(instances('two') === 1, `started ${instances('two')} times`);
    const item = await appItem('two');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('TWO gone (its process ended)', () => !running('two'), 20);
  });
  await check("an app whose only window opens minimized: its card says so with Show it here (Tirth, 2026-12-03), its window left minimized, its app never quit; Show it here: the same window restored and hosted", async () => {
    await openApp('minimized');
    const first = await until('its minimized window', () => { const w = testApp('minimized'); return w?.minimized ? w : undefined; }, 10);
    // (Watched until the card is up: never restored or hosted meanwhile; the open ends at its window wait, 12 s.)
    let seen: Win | undefined;
    await until('the card: minimized, a way back', async () => {
      const w = testApp('minimized');
      if (w && !w.minimized) seen = w;
      const h = await hello();
      return h?.pageState === 'minimized' && h?.pageRestorable === true ? true : undefined;
    }, 25).catch((e) => { throw new Error(`${e.message}: ${since().split('\n').filter((l) => !/asked for its state/.test(l)).join('\n').slice(-1200)}`); });
    must(!seen, `its window restored or hosted before the click: ${JSON.stringify(seen)}`);
    must(saidSince(/minimized\.exe: only minimized windows \(0x[0-9a-f]+, restorable\)/), `not said: ${since().slice(-600)}`);
    must(!saidSince(/minimized\.exe: pid \d+ asked to quit/), 'its app asked to quit');
    must(running('minimized'), 'its app ended');
    await minimizedCardInEachTheme();
    markLog();
    await pressButton('Show It Here');
    const w = await until('its window hosted', () => { const x = testApp('minimized'); return x && !x.minimized && x.z > margin().z ? x : undefined; }, 20)
      .catch((e) => { throw new Error(`${e.message}: ${since().slice(-800)}`); });
    hostedUnder(w);
    must(w.hwnd === first.hwnd, `another window hosted (${w.hwnd}, the minimized one ${first.hwnd})`);
    must(instances('minimized') === 1, `started ${instances('minimized')} times`);
    must(saidSince(/its minimized window 0x[0-9a-f]+ restored \(its card's click\)/), `the restore not said: ${since().slice(-600)}`);
    await until('the card gone, the item shown', async () => ((await hello())?.pageState === 'shown' ? true : undefined), 10);
    const item = await appItem('minimized');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('MINIMIZED gone (its process ended: Margin started it)', () => !running('minimized'), 20);
  });
  // ---- UNVERIFIED.md's hosted window, checked (2026-12-04) ----
  await check("a window that can't be resized (no sizing border): hosted at its own size, centred in the page area, never stretched to it", async () => {
    await openApp('a');
    await placed('a');
    const page = testApp('a').frame;
    await openApp('fixed');
    const f = await until('FIXED hosted', () => { try { const w = testApp('fixed'); hostedUnder(w); return w; } catch { return undefined; } }, 20);
    const [x, y, w, h] = f.frame;
    must(w < page[2] - 10 && h < page[3] - 10, `stretched to the page area: ${f.frame} in ${page}`);
    must(Math.abs(x + w / 2 - (page[0] + page[2] / 2)) <= 2 && Math.abs(y + h / 2 - (page[1] + page[3] / 2)) <= 2, `not centred: ${f.frame} in ${page}`);
    const item = await appItem('fixed');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('FIXED gone', () => !running('fixed'), 20);
  });
  await check("an app that raises its own window over Margin's again and again: put back under, then left in front after the third time within 5 s, said", async () => {
    markLog();
    await openApp('pushy');
    await waitLog(/pushy\.exe: restack \d+ times within [\d.]+ s: left in front/, 20)
      .catch((e) => { throw new Error(`${e.message}: ${since().split('\n').filter((l) => /pushy|restack/.test(l)).slice(-8).join('\n')}`); });
    // (The loop guard counts the restacks it made: the stop is said once, the restacks before it aren't.)
    const w = await until('PUSHY over Margin\'s window, left there', () => { const x = testApp('pushy'); return x && x.z < margin().z ? x : undefined; }, 5);
    must(!w.minimized, 'minimized');
    const item = await appItem('pushy');
    must(item, 'no item');
    await send('closeTab', { tabId: item.id });
    await until('PUSHY gone', () => !running('pushy'), 20);
  });
  const monitors: any[] = probe('monitors').monitors ?? [];
  const scales = new Set(monitors.map((m) => m.scale));
  if (monitors.length < 2 || scales.size < 2) {
    skip('Margin moved by the keyboard to a monitor at another scale and back', 'one monitor, or all at one scale, here');
  } else await check("Margin moved by the keyboard (Win+Shift+→, Win+Shift+←) to a monitor at another scale and back: the page area laid out again there, the hosted app at it each time", async () => {
    await openApp('a');
    await placed('a');
    const on = (f: number[]) => monitors.find((m) => f[0] + f[2] / 2 >= m.rect[0] && f[0] + f[2] / 2 < m.rect[0] + m.rect[2]);
    const start = on(margin().frame);
    must(start, 'Margin on no monitor');
    // (The app's share of Margin's window, kept across the move: the page area laid out again at the new scale.)
    const share = () => { const m = margin().frame, a = testApp('a').frame; return [a[2] / m[2], a[3] / m[3]]; };
    const before = share();
    const move = async (keys: string, want: (m: any) => boolean, what: string) => {
      await keysInto(margin().hwnd, keys);
      await until(`Margin's window ${what}`, () => { const m = on(margin().frame); return m && want(m) ? true : undefined; }, 10);
      await placed('a');
      const now = share();
      must(Math.abs(now[0] - before[0]) < 0.03 && Math.abs(now[1] - before[1]) < 0.03, `the app's share of Margin's window ${now} (was ${before})`);
    };
    const other = monitors.find((m) => m.scale !== start.scale)!;
    const toOther = other.rect[0] > start.rect[0] ? 'win+shift+right' : 'win+shift+left';
    const back = toOther === 'win+shift+right' ? 'win+shift+left' : 'win+shift+right';
    try {
      await move(toOther, (m) => m.scale === other.scale, `on the ${other.scale * 100} % monitor`);
    } finally {
      await move(back, (m) => m.scale === start.scale, `back on the ${start.scale * 100} % monitor`);
    }
  });
  await check("an app the person opened, maximized, hosted, then its item closed: given back as it was found, maximized where it was, its app left running", async () => {
    // (Started by the run as a person would, not by Margin.)
    const exe = join(appsDir, 'margin-test-app-found.exe');
    const person = spawn(exe, [], { detached: true, stdio: 'ignore' });
    person.unref();
    try {
      const w0 = await until('FOUND open', () => testApp('found'), 10);
      probe('maximize', w0.hwnd);
      const was = await until('FOUND maximized', () => { const x = testApp('found'); return x?.maximized ? x : undefined; }, 5);
      await openApp('found');
      await until('FOUND hosted', () => { try { const x = testApp('found'); hostedUnder(x); return x.hwnd === was.hwnd && !x.maximized ? x : undefined; } catch { return undefined; } }, 20);
      const item = await appItem('found');
      must(item, 'no item');
      await send('closeTab', { tabId: item.id });
      const back = await until('FOUND given back as found', () => { const x = testApp('found'); return x && x.maximized && JSON.stringify(x.frame) === JSON.stringify(was.frame) ? x : undefined; }, 10)
        .catch((e) => { throw new Error(`${e.message}: ${JSON.stringify(testApp('found'))}, was ${JSON.stringify(was)}`); });
      must(back.hwnd === was.hwnd && running('found'), 'not its own window, or its app ended');
    } finally {
      try { execFileSync('taskkill', ['/F', '/IM', 'margin-test-app-found.exe'], { stdio: 'ignore' }); } catch { /* gone */ }
    }
  });
  await check("the hole over the page's own composition: a point in the page area is the hosted app's, one in Margin's frame beside it Margin's", async () => {
    await openApp('a');
    // (Margin in front first, as a person's click in it does: on GitHub's runner the step before can leave the runner's
    // own console over Margin's window once the app it closed is gone, found 2026-12-04; the hole is read within Margin's.)
    probe('front', margin().hwnd);
    await until('Margin in front', () => probe('foreground').hwnd === margin()?.hwnd, 5);
    await placed('a');
    const a = testApp('a'), m = margin();
    const mid = probe('at', Math.round(a.frame[0] + a.frame[2] / 2), Math.round(a.frame[1] + a.frame[3] / 2));
    must(mid.hwnd === a.hwnd, `the page area's middle is ${mid.class} "${mid.title}", not A's`);
    // (Left of the page area, inside Margin's window: its sidebar, or its frame with the sidebar hidden.)
    const x = a.frame[0] - Math.max(4, Math.min(40, Math.round((a.frame[0] - m.frame[0]) / 2)));
    must(x > m.frame[0], `no room left of the page area: ${a.frame} in ${m.frame}`);
    const side = probe('at', x, Math.round(a.frame[1] + a.frame[3] / 2));
    must(side.hwnd === m.hwnd, `Margin's own place (${x}) is ${side.class} "${side.title}", not Margin's`);
  });
  await check("another virtual desktop made current (Win+Ctrl+D) while an app is hosted: the app hidden with Margin's window, said once (`OtherDesktop`), Margin's keys let go there; that desktop closed (Win+Ctrl+F4): Margin and its app back as they were", async () => {
    await openApp('a');
    // (Margin in front first: its keys held, so their letting go on the other desktop is the desktop's doing.)
    probe('front', margin().hwnd);
    await until('Margin in front', () => probe('foreground').hwnd === margin()?.hwnd, 5);
    await placed('a');
    markLog();
    probe('keys', 'win+ctrl+d');
    // (Only a desktop the run made is ever closed: Margin's window cloaked means the current desktop is another.)
    const moved = await until('Margin\'s window on another desktop (cloaked)', () => (margin()?.cloaked ? true : undefined), 5).catch(() => false);
    try {
      must(moved, 'no other desktop made current (Win+Ctrl+D did nothing)');
      // (The hosted app goes with Margin's window, never left on screen on the other desktop alone; hidden: the probe
      // lists visible windows only. Found on the PC, 2026-12-04: Windows shows a window with no taskbar button on every
      // desktop.)
      await until('A off the screen with Margin (hidden, cloaked or minimized)', () => { const w = testApp('a'); return !w || w.cloaked || w.minimized ? true : undefined; }, 5)
        .catch(() => { throw new Error(`A left on screen on the other desktop: ${JSON.stringify(testApp('a'))}, Margin ${JSON.stringify(margin())}`); });
      await waitLog(/is on another virtual desktop/, 10);
      await waitLog(/Margin's keys let go/, 10);
    } finally {
      if (moved) probe('keys', 'win+ctrl+f4');
      await until('Margin\'s window on the current desktop again', () => { const w = margin(); return w && !w.cloaked ? true : undefined; }, 10);
    }
    await placed('a');
    must((since().match(/is on another virtual desktop/g) ?? []).length === 1, `said ${(since().match(/is on another virtual desktop/g) ?? []).length} times`);
  });
  await check("a single-instance app's shown window closed by the person (its process left running): heard, its item closed (the core's: no other window of its app's to adopt); opened again, Windows' reopen starts a second process that hands over and exits, the first's new window hosted", async () => {
    await openApp('single');
    const w = await until('SINGLE hosted', () => { const w = testApp('single'); return w && w.z > margin().z ? w : undefined; }, 20);
    const item = await appItem('single');
    must(item, 'no item');
    markLog();
    probe('close', w.hwnd);
    await until('its window gone, its process running', () => (!testApp('single') && running('single') ? true : undefined), 10);
    await until('its item closed', async () => ((await items()).some((t) => t?.id === item.id) ? undefined : true), 10)
      .catch((e) => { throw new Error(`${e.message}: ${since().slice(-800)}`); });
    must(saidSince(/single\.exe: its window closed, its app running: told \(windowClosed\)/), `the close not said: ${since().slice(-500)}`);
    await openApp('single');
    const again = await until('its new window hosted', () => { const x = testApp('single'); return x && x.hwnd !== w.hwnd && x.z > margin().z ? x : undefined; }, 30);
    hostedUnder(again);
    must(again.pid === w.pid, `hosted another process's window (${again.pid}, the first ${w.pid})`);
    must(saidSince(/single\.exe: no window it can host → launched again/), 'not reopened by a launch');
    await until('the second process gone', () => (instances('single') === 1 ? true : undefined), 10);
    const now = await appItem('single');
    if (now) await send('closeTab', { tabId: now.id });
    try { execFileSync('taskkill', ['/F', '/IM', 'margin-test-app-single.exe'], { stdio: 'ignore' }); } catch { /* gone */ }
    await until('SINGLE gone', () => !running('single'), 10);
  });
  await check("a single-instance app's shown window closed by the person, picked again at once (within the grace): reopened (the core's bring-in: its window gone), the second process hands over, the first's new window adopted and hosted; never shown without a window", async () => {
    const app = ((await hello())?.apps ?? []).find((x: any) => x?.name === appName('single'));
    must(app, 'SINGLE not among the apps');
    await openApp('single');
    const w = await until('SINGLE hosted', () => { const w = testApp('single'); return w && w.z > margin().z ? w : undefined; }, 20);
    markLog();
    probe('close', w.hwnd);
    await until('its window gone', () => (!testApp('single') ? true : undefined), 10);
    const t0 = Date.now();
    await send('app.open', { bundleId: app.bundleId });
    const again = await until('its new window hosted', () => { const x = testApp('single'); return x && x.hwnd !== w.hwnd && x.z > margin().z ? x : undefined; }, 30);
    hostedUnder(again);
    must(again.pid === w.pid, `hosted another process's window (${again.pid}, the first ${w.pid})`);
    must(!saidSince(/single\.exe","placed":false/), `answered shown without its window: ${since().slice(-600)}`);
    const inGrace = saidSince(/single\.exe: its window gone, its app running: reopened/);
    // (On the PC the pick lands within the core's 1 s grace; CI's runner may be slower: a fresh open then, said.)
    if (CI && !inGrace) console.log(`# the pick came after the grace (${Date.now() - t0} ms to hosted): opened afresh`);
    else must(inGrace, `not reopened within the grace: ${since().slice(-600)}`);
    await until('the second process gone', () => (instances('single') === 1 ? true : undefined), 10);
    const now = await appItem('single');
    if (now) await send('closeTab', { tabId: now.id });
    try { execFileSync('taskkill', ['/F', '/IM', 'margin-test-app-single.exe'], { stdio: 'ignore' }); } catch { /* gone */ }
    await until('SINGLE gone', () => !running('single'), 10);
  });
  await check('Ctrl+F4 in a hosted app: Margin\'s Close Tab', async () => {
    await openApp('b');
    const w = await until('B hosted', () => { const w = testApp('b'); return w && w.z > margin().z ? w : undefined; }, 20);
    markLog();
    await keysInto(w.hwnd, 'ctrl+f4');
    await waitLog(/Ctrl\+F4 in the hosted app/, 10);
    await until('B closed (its process ended)', () => !running('b'), 20);
  });
  await check('a field of Margin\'s taking the keys from a hosted app: Ctrl+T with the app holding the keyboard opens the palette, Margin\'s window takes the keyboard and the keys typed go to its field', async () => {
    await openApp('b');
    const w = await until('B hosted', () => { const w = testApp('b'); return w && w.z > margin().z ? w : undefined; }, 20);
    // (The page's focused element, through its shadow roots: the palette's field once it has the keys.)
    const focused = async () => {
      const v = await inPage(`(() => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement;
        return JSON.stringify({ tag: e ? e.localName : null, input: e && e.getAttribute ? e.getAttribute('m-input') : null, value: e && 'value' in e ? String(e.value) : null, page: document.hasFocus() }); })()`);
      return JSON.parse(String(v)) as { tag: string | null, input: string | null, value: string | null, page: boolean };
    };
    try {
      await keysInto(w.hwnd, 'ctrl+t');
      await until('Margin\'s window in front with the keys', () => probe('foreground').hwnd === margin()?.hwnd, 5)
        .catch((e) => { throw new Error(`${(e as Error).message}: the foreground ${JSON.stringify(probe('foreground'))}`); });
      await until('the palette\'s field focused in the page', async () => { const f = await focused(); return f.page && f.tag === 'input' && f.input === 'palette' ? f : undefined; }, 5)
        .catch(async (e) => { throw new Error(`${(e as Error).message}: ${JSON.stringify(await focused())}`); });
      // (Typed only while Margin's window has the keyboard: the probe reads the foreground first.)
      await keysInto(margin().hwnd, 'q');
      await keysInto(margin().hwnd, 'z');
      await until('"qz" in the palette\'s field', async () => ((await focused()).value ?? '').endsWith('qz'), 5)
        .catch(async (e) => { throw new Error(`${(e as Error).message}: ${JSON.stringify(await focused())}`); });
    } finally {
      if (probe('foreground').hwnd === margin()?.hwnd) probe('keys', 'escape');
      const item = await appItem('b');
      if (item) await send('closeTab', { tabId: item.id });
      await until('B closed (its process ended)', () => !running('b'), 20);
    }
  });
  await check('Alt+F4 with a hosted app holding the keyboard: Margin\'s quit prompt, never the app\'s close; Escape cancels it, Margin and the app left as they were', async () => {
    // (Alt+F4 is Margin's only through its hot key: where another program holds it, said in the log at start, the app
    // would get its own Alt+F4: not pressed then.)
    const heldElsewhere = () => (logNow().match(/Alt\+\S+ didn't register[^\n]*/) ?? [])[0];
    if (heldElsewhere()) { console.log(`# Alt+F4 with a hosted app in front: not pressed, another program holds the hot key here (${heldElsewhere()})`); return; }
    await openApp('b');
    const w = await until('B hosted', () => { const w = testApp('b'); return w && w.z > margin().z ? w : undefined; }, 20);
    try {
      markLog();
      probe('front', w.hwnd);
      await until('B in front with the keys', () => probe('foreground').hwnd === w.hwnd, 5);
      // (Read again with B in front: the guard is registered as the front changes.)
      const held = heldElsewhere();
      if (held) { console.log(`# Alt+F4 with a hosted app in front: not pressed, another program holds the hot key here (${held})`); return; }
      await keysInto(w.hwnd, 'alt+f4');
      await waitLog(/Margin's quit prompt/, 10);
      const prompt = await until('the prompt in front', () => { const f = probe('foreground'); return f.pid === margin()?.pid && f.hwnd !== margin()?.hwnd ? f : undefined; }, 10);
      await keysInto(prompt.hwnd, 'escape');
      await waitLog(/Margin's quit prompt: Cancel/, 10);
      must(running('b'), 'B closed by the Alt+F4');
      must(margin(), 'Margin gone');
      await until('B hosted again', () => { try { hostedUnder(testApp('b')); return true; } catch { return undefined; } }, 10);
    } finally {
      const item = await appItem('b');
      if (item) await send('closeTab', { tabId: item.id });
      await until('B closed (its process ended)', () => !running('b'), 20);
    }
  });
  await check('a hosted app that stops responding: Margin answers all the while, another app shown over it at once (before Windows calls it hung) and again after, it shown again', async () => {
    // (Margin's page answering, timed: Margin's own thread stuck on the hung window would hold it.)
    const answers = async () => { const t = Date.now(); must(await hello(), 'no answer'); return Date.now() - t; };
    const slowest: number[] = [];
    try {
      await openApp('hung');
      await until('HUNG hosted', () => { const w = testApp('hung'); return w && w.z > margin().z ? w : undefined; }, 20);
      const item = await appItem('hung');
      must(item, 'no item');
      // (Its thread stops answering 2.5 s after its window shows, saying so in its title first; Windows calls it not
      // responding after 5 s more. Switched away at once, within those 5 s: the likeliest moment to leave a frozen app.)
      await until('HUNG not answering', () => (/\[hung\]/.test(String(testApp('hung')?.title ?? '')) ? true : undefined), 10);
      const hwnd = testApp('hung')!.hwnd;
      must(!probe('hung', hwnd).hung, 'Windows called it hung already: the first 5 s not checked');
      await openApp('a');
      await placed('a', 10);
      slowest.push(await answers());
      must(!probe('hung', hwnd).hung || slowest[0] < 2000 * SLOW, 'the switch waited for Windows to call it hung');
      // (Then after Windows calls it hung: shown again, and another shown over it again.)
      await until('HUNG not responding, as Windows says it', () => (probe('hung', hwnd).hung ? true : undefined), 15);
      slowest.push(await answers());
      await send('activateTab', { tabId: item.id });
      await until('HUNG shown again (or its card)', async () => ((await hello())?.pageState ? true : undefined), 10);
      slowest.push(await answers());
      const a = await appItem('a');
      must(a, 'no item of A');
      await send('activateTab', { tabId: a.id });
      await placed('a', 10);
      slowest.push(await answers());
      console.log(`# a hung app hosted: Margin's answers ${slowest.join(', ')} ms`);
      // (Said once for its window across the switches, not at every call: `Answers`.)
      const said = (logNow().match(new RegExp(`window 0x${hwnd.toString(16)} not responding`, 'g')) ?? []).length;
      must(said === 1, `its not responding said ${said} times`);
      must(Math.max(...slowest) < 2000 * SLOW, `Margin answered in ${slowest.join(', ')} ms`);
    } finally {
      // (Its item closed first, then the app ended: an item left open would have Margin start it again.)
      const hung = await appItem('hung');
      if (hung) await send('closeTab', { tabId: hung.id });
      try { execFileSync('taskkill', ['/F', '/IM', 'margin-test-app-hung.exe'], { stdio: 'ignore' }); } catch { /* gone */ }
      await until('HUNG gone, its item closed', async () => (!running('hung') && !(await appItem('hung')) ? true : undefined), 10);
      const a = await appItem('a');
      if (a) await send('closeTab', { tabId: a.id });
    }
  });
  await check('Margin\'s web view reached no network over the run so far: none of its WebView2 processes holds a connection to an address off this PC', async () => {
    const m = margin();
    must(m, 'no Margin');
    // (Margin's WebView2's processes: every descendant of margin.exe; their TCP connections, listeners aside, by remote
    // address: only loopback allowed. Its requests answered by Margin itself, its policy's connect-src 'none'.)
    const script = `$all = Get-CimInstance Win32_Process; $ids = @(${m.pid}); do { $n = $ids.Count; $ids = @($ids + @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { $_.ProcessId })) | Select-Object -Unique } while ($ids.Count -gt $n);`
      + ` $web = @($all | Where-Object { $ids -contains $_.ProcessId -and $_.Name -eq 'msedgewebview2.exe' } | ForEach-Object { $_.ProcessId });`
      + ` $c = @(Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $web -contains $_.OwningProcess -and $_.State -ne 'Listen' -and $_.RemoteAddress -notmatch '^(127\.|::1$|0\.0\.0\.0$|::$)' } | ForEach-Object { "$($_.OwningProcess) $($_.RemoteAddress):$($_.RemotePort) $($_.State)" });`
      + ` @{ web = $web.Count; off = $c } | ConvertTo-Json -Compress`;
    const out = JSON.parse(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim());
    must(out.web > 0, 'no WebView2 process of Margin\'s found');
    const off = [].concat(out.off ?? []);
    must(off.length === 0, `connections off this PC: ${off.join('; ')}`);
  });
  await check('margin.exe started as a browser starts a native host (an old registration naming it): exits at once, never a second Margin, the running one left alone', async () => {
    const before = windows('--class', 'MarginAppWindow').length;
    markLog();
    const t0 = Date.now();
    const host = spawn(join(BIN, 'margin.exe'), ['chrome-extension://njeebbcmlenfopaecfbphgcfihbdmkec/', '--parent-window=0'], { env: marginEnv(), stdio: ['pipe', 'ignore', 'ignore'] });
    await until('it exited', () => (host.exitCode != null ? true : undefined), 10);
    console.log(`  # exited in ${Date.now() - t0} ms, code ${host.exitCode}`);
    must(!saidSince(/another Margin is running|Margin opened again/), `it reached the running Margin: ${since().slice(-300)}`);
    must(windows('--class', 'MarginAppWindow').length === before, 'Margin\'s windows changed');
  });
  await frameHostRestart();
}

// ApplicationFrameHost's processes (it draws packaged apps' frames: Settings', Windows Security's).
const frameHosts = (): number[] => execFileSync('tasklist', ['/FI', 'IMAGENAME eq ApplicationFrameHost.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' })
  .split('\n').map((l) => l.split('","')[1]).filter(Boolean).map(Number);
// A packaged app among Margin's apps, by its package's name (its AppsFolder id's part before `_`). The page has the
// core's token for the id (margin-core `app_token`: `win.` and the id, `_` written `-5f`).
const packagedApp = (name: string) => until(`${name} among Margin's apps`, async () =>
  ((await hello())?.apps ?? []).find((x: any) => String(x?.bundleId ?? '').toLowerCase().startsWith(`win.${name}-5f`)), 20);
// A packaged app's frame (ApplicationFrameHost's ApplicationFrameWindow) hosted under Margin's window, waited for.
// (Margin's own word that it's shown first: a frame that comes up inside Margin's window and behind it looks hosted before
// Margin has it, and an item closed then has its open given up instead, seen on GitHub's runner, 2026-12-31.)
const hostedFrame = async (what: string) => {
  await waitLog(/the engine answered: \{"shown":"app:/, 30);
  return until(`${what}'s frame hosted`, () => windows('--class', 'ApplicationFrameWindow')
    .find((w) => { try { hostedUnder(w); return true; } catch { return false; } }), 30)
    .catch((e) => { throw new Error(`${e.message}: ${since().slice(-600)}`); });
};
const itemNamed = (name: string) => until(`${name}'s item`, async () => (await items()).find((t) => String(t?.title ?? '').includes(name)), 10);

// An open right after ApplicationFrameHost restarted: Margin keeps its pids between opens (hosted/frame_host.rs), read
// again at an open's start. GitHub's runner only: on the PC ApplicationFrameHost frames the person's own apps.
async function frameHostRestart() {
  const name = "an open right after ApplicationFrameHost restarted (Settings opened and closed, ApplicationFrameHost stopped, Windows Security opened): the new process's frame hosted, never the old one's pid";
  if (!CI) return skip(name, "on the PC ApplicationFrameHost frames the person's own apps: never stopped here (GitHub's runner only)");
  await check(name, async () => {
    const shown: string[] = [];
    try {
      const settings = await packagedApp('windows.immersivecontrolpanel');
      markLog();
      await send('app.open', { bundleId: settings.bundleId });
      shown.push(settings.name);
      const first = await hostedFrame('Settings');
      must(!saidSince(/"placed":false/), `Settings answered shown without its frame: ${since().slice(-600)}`);
      const old = first.pid;
      must(frameHosts().includes(old), `Settings' frame isn't ApplicationFrameHost's (pid ${old}; ApplicationFrameHost: ${frameHosts()})`);
      await send('closeTab', { tabId: (await itemNamed(settings.name)).id });
      // (Margin's own close ends the frame first: the restart is then the only thing tested.)
      await until("Settings' frame ended by Margin's close", () => !probe('exists', first.hwnd).exists, 20);
      shown.pop();
      execFileSync('taskkill', ['/F', '/PID', String(old)], { stdio: 'ignore' });
      await until(`ApplicationFrameHost (pid ${old}) gone`, () => !frameHosts().includes(old), 10);
      const security = await packagedApp('microsoft.sechealthui');
      markLog();
      await send('app.open', { bundleId: security.bundleId });
      shown.push(security.name);
      const second = await hostedFrame('Windows Security');
      must(!saidSince(/"placed":false/), `Windows Security answered shown without its frame: ${since().slice(-600)}`);
      const now = frameHosts();
      must(second.pid !== old, `Windows Security's frame has the stopped ApplicationFrameHost's pid ${old}`);
      must(now.includes(second.pid), `Windows Security's frame (pid ${second.pid}) isn't the new ApplicationFrameHost's (${now})`);
      console.log(`# ApplicationFrameHost: pid ${old} stopped; Windows Security's frame the new one's, pid ${second.pid}`);
      await send('closeTab', { tabId: (await itemNamed(security.name)).id });
      await until("Windows Security's frame ended by Margin's close", () => !probe('exists', second.hwnd).exists, 20);
      shown.pop();
    } finally {
      // (What the check opened closed, whatever happened: its items, then the apps themselves, on the runner only.)
      for (const s of shown) {
        const t = (await items()).find((x) => String(x?.title ?? '').includes(s));
        if (t) await send('closeTab', { tabId: t.id });
      }
      for (const exe of ['SystemSettings.exe', 'SecHealthUI.exe']) {
        try { execFileSync('taskkill', ['/F', '/IM', exe], { stdio: 'ignore' }); } catch { /* not running */ }
      }
    }
  });
}

async function edge() {
  let profile = '';
  await check('Edge\'s copy links to Margin', async () => {
    startEdge();
    const sw = await copyWorker();
    profile = await until('its profile', async () => {
      const p = await cdp(sw, 'chrome.storage.local.get(null).then((o) => Object.values(o).find((v) => v && typeof v.profile === "string")?.profile ?? "")');
      return p || undefined;
    }, 30);
    await waitLog(/links: linked: edge:/, 30);
  });
  await check('Edge\'s copy linked: its set asked for once for the import; a fresh profile\'s untouched defaults: nothing of the person\'s, no space added', async () => {
    await waitLog(new RegExp(`library: edge:${profile}: nothing of the person's`), 20);
    const spaces = ((await hello())?.state?.spaces ?? []) as { id?: string, name?: string }[];
    must(!spaces.some((s) => String(s.id ?? '').startsWith(`edge:${profile}:`)), `a space of its: ${JSON.stringify(spaces.map((s) => s.id))}`);
  });
  await check('a page-feature setting changed in Margin\'s Settings: Edge\'s copy told, kept where its pages read it', async () => {
    const sw = await copyWorker();
    const read = async () => cdp(sw, 'chrome.storage.local.get("settings").then((o) => JSON.stringify(o.settings ?? {}))');
    const before = JSON.parse(await read());
    const on = before.blockGestures !== true;
    await send('updateSettings', { patch: { blockGestures: on } });
    await until('the copy\'s setting', async () => (JSON.parse(await read()).blockGestures === on ? true : undefined), 10);
    await send('updateSettings', { patch: { blockGestures: !on } });
    await until('the copy\'s setting back', async () => (JSON.parse(await read()).blockGestures === !on ? true : undefined), 10);
  });
  await check('Edge\'s profile named on Margin\'s page (New Space\'s profiles, a space\'s tooltip)', async () => {
    const names = await until('its name told', async () => {
      const n = await inPage('JSON.stringify(window.marginApp.stats().profileNames?.names?.edge ?? null)');
      const o = typeof n === 'string' ? JSON.parse(n) : null;
      return o && typeof o[profile] === 'string' && o[profile] ? o : undefined;
    }, 20);
    must(/^Profile \d+$/.test(names[profile]), `named ${names[profile]}`);
  });
  await check('an Edge item: its own popup, hosted at the page area', async () => {
    must(profile, 'no profile');
    await send('createSpace', { name: 'E2E Edge', emoji: '', color: '', browser: 'edge', profile });
    markLog();
    await send('newTab', { url: at('/one') });
    await waitLog(/host: edge:\S+@t-\S+ opened/, 30);
    const w = await until('its popup', () => windows('--title', 'E2E One')[0], 20);
    hostedUnder(w);
  });
  await check('a hosted Edge item\'s row follows its page\'s title: its title once loaded, then as the page changes it', async () => {
    const one = (await targets(EDGE_PORT)).find((t) => t.type === 'page' && String(t.url).endsWith('/one'));
    must(one, 'no page of the item');
    const titled = (want: string) => until(`its row titled ${want}`, async () => {
      const row = (await items()).find((t) => String(t?.url ?? '').endsWith('/one'));
      return row?.title === want ? true : undefined;
    }, 10);
    await titled('E2E One');
    await cdp(one.webSocketDebuggerUrl, 'document.title = "E2E One Retitled"');
    await titled('E2E One Retitled');
    await cdp(one.webSocketDebuggerUrl, 'document.title = "E2E One"');
    await titled('E2E One');
  });
  await check('a link opening a new tab in it: a new item, shown in a popup of its own', async () => {
    const one = (await targets(EDGE_PORT)).find((t) => t.type === 'page' && String(t.url).endsWith('/one'));
    must(one, 'no page of the item');
    markLog();
    await cdp(one.webSocketDebuggerUrl, 'document.getElementById("new").click()');
    await until('the new item', async () => (await items()).find((t) => String(t?.url ?? '').endsWith('/two')), 20);
    const w = await until('its popup under Margin\'s window', () => { const w = windows('--title', 'E2E Two')[0]; return w && w.z > margin().z ? w : undefined; }, 20);
    hostedUnder(w);
  });
  await check('the two Edge items stacked: the band between them, both hosted', async () => {
    const list = await items();
    const one = list.find((t) => String(t?.url ?? '').endsWith('/one'));
    const two = list.find((t) => String(t?.url ?? '').endsWith('/two'));
    must(one && two, 'items');
    markLog();
    await send('createSplit', { panes: [one.mid, two.mid], focus: two.mid, axis: 'vertical' });
    await waitLog(/layout: 2 item\(s\) shown/, 30);
    const [a, b] = [windows('--title', 'E2E One')[0], windows('--title', 'E2E Two')[0]];
    hostedUnder(a); hostedUnder(b);
    must(a.frame[1] + a.frame[3] <= b.frame[1] + 2, `the lower pane's band over the upper: ${a.frame} ${b.frame}`);
  });
  await check('the card: from Quick Tab, in front of the split\'s panes; expanded in place; another closed', async () => {
    markLog();
    await post({ op: 'perform', name: 'peek.littleArc', arg: { spaceId: null } });
    await post({ op: 'perform', name: 'peek.go', arg: { url: at('/card'), spaceId: null } });
    await waitLog(/layout: \d item\(s\) shown in Margin's window 1, card:/, 30);
    const card = await until('the card\'s popup', () => windows('--title', 'E2E Card')[0], 20);
    hostedUnder(card);
    for (const t of ['E2E One', 'E2E Two']) {
      const pane = windows('--title', t)[0];
      must(!pane || card.z < pane.z, `the card behind ${t} (z ${card.z}, ${pane?.z})`);
    }
    markLog();
    await post({ op: 'perform', name: 'peek.expand', arg: { spaceId: null } });
    await waitLog(/the card's window is item \S+'s own now/, 20);
    await until('the card\'s page at the page area', () => { const w = windows('--title', 'E2E Card')[0]; return w && w.frame[2] > card.frame[2] ? w : undefined; }, 20);
    markLog();
    await post({ op: 'perform', name: 'peek.littleArc', arg: { spaceId: null } });
    await post({ op: 'perform', name: 'peek.go', arg: { url: at('/two'), spaceId: null } });
    await waitLog(/card:/, 30);
    await post({ op: 'perform', name: 'peek.close', arg: {} });
    await waitLog(/the card closed/, 20);
  });
  await check('an Edge item shown in Margin\'s window 1 while window 2 hosts: its card there with its page\'s picture', async () => {
    const cardPage = (await items()).find((t) => String(t?.url ?? '').endsWith('/card'));
    must(cardPage, 'no item of the card\'s page');
    await send('activateTab', { tabId: cardPage.id });
    await until('its popup hosted', () => { const w = windows('--title', 'E2E Card')[0]; return w && w.z > margin().z ? w : undefined; }, 20);
    const first = margin();
    markLog();
    must((await send('newWindow', { fromWindowId: 1 }))?.ok === true, 'no new window');
    const second = await until('a second Margin window', () => windows('--class', 'MarginAppWindow').find((w) => w.hwnd !== first.hwnd), 20);
    await waitLog(/Margin's window \d+ opened \(New Window\)/, 10);
    // (Its id the run's next: New Window's checks had theirs. The new window over the first covers Edge's: Chromium's
    // own capture waits for a frame then, Windows' from its surface doesn't.)
    const id = Number(/Margin's window (\d+) opened \(New Window\)/.exec(logNow().slice(mark))![1]);
    const b = ((await hello())?.apps ?? []).find((x: any) => x?.name === appName('b'));
    markLog();
    await send('app.open', { bundleId: b.bundleId, windowId: id });
    await waitLog(/Margin's window 1: its item \S+ shown in another window now: its card with its page's picture/, 10);
    const took = /pictured from its own surface: taken in (\d+) ms/.exec(logNow().slice(mark));
    must(took, 'not pictured by Windows');
    must(!/request \d+ \(hostPicture\)/.test(logNow().slice(mark)), 'the copy asked too');
    timings.push(`Edge's window pictured, covered: ${took![1]} ms`);
    await until('B hosted in the second', () => testApp('b'), 20);
    markLog();
    probe('close', second.hwnd);
    await until('one Margin window again', () => (windows('--class', 'MarginAppWindow').length === 1 ? true : undefined), 20);
    probe('front', margin().hwnd);
    await until('the Edge item back in the first', () => { const w = windows('--title', 'E2E Card')[0]; return w && w.z > margin().z ? w : undefined; }, 20);
  });
  await check('Ctrl+Alt+Down with a hosted Edge item in front: Margin\'s key, the next row of its space shown (the library\'s order), never the copy\'s own cycling', async () => {
    const page = (await items()).find((t) => String(t?.url ?? '').endsWith('/card'));
    must(page, 'no item of the card\'s page');
    await send('activateTab', { tabId: page.id });
    const card = await until('the Edge item hosted', () => { const w = windows('--title', 'E2E Card')[0]; return w && w.z > margin().z ? w : undefined; }, 20);
    markLog();
    await keysInto(card.hwnd, 'ctrl+alt+down');
    await waitLog(/the engine answered: \{"shown"|layout: \d item\(s\) shown/, 10);
    await until('the item parked, another shown', () => (!windows('--title', 'E2E Card')[0] ? true : undefined), 10);
  });
  await check('the link\'s socket turns away a request without the token, or with it from no extension: 403, said, no welcome; the copy still linked', async () => {
    const sw = await copyWorker();
    const kept = JSON.parse(await cdp(sw, 'chrome.storage.session.get("appLinkKept").then((o) => JSON.stringify(o.appLinkKept ?? null))'));
    must(kept?.port && kept?.token, `the copy's link not kept: ${JSON.stringify(kept)}`);
    markLog();
    const asks = [
      { token: '', origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/', why: 'wrong token' },
      { token: 'f'.repeat(String(kept.token).length), origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/', why: 'wrong token' },
      { token: String(kept.token), origin: 'https://example.test', why: 'not from Margin\'s extension' },
      { token: String(kept.token), origin: '', why: 'not from Margin\'s extension' },
    ];
    for (const a of asks) {
      const answer = await upgrade(Number(kept.port), a.token, a.origin);
      must(/^HTTP\/1\.1 403/.test(answer), `${a.why}: answered ${JSON.stringify(answer.slice(0, 60))}`);
      await waitLog(new RegExp(`socket refused: ${a.why}`), 5);
    }
    must(!saidSince(/welcome|link down/), `a refused socket welcomed, or the copy's link went: ${since().slice(0, 400)}`);
  });
  await linksFromOtherApps(profile);
  await check("the connector's version check: one of another version exits at Margin's welcome; one of Margin's own stays, its ping answered by Margin", async () => {
    const version = [...logNow().matchAll(/Margin (\S+) starting/g)].pop()?.[1];
    must(version, 'Margin\'s version not read from its log');
    // (A connector as a browser starts one, its version told by its test override: frames in, frames out.)
    const connector = (v: string) => {
      const c = spawn(join(BIN, 'margin-connector.exe'), [], {
        env: { ...process.env, MARGIN_CONNECTOR_VERSION: v, MARGIN_CONNECTOR_BROWSER: 'edge', MARGIN_CONNECTOR_NO_LAUNCH: '1' },
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      const replies: any[] = [];
      let buffer = Buffer.alloc(0);
      c.stdout!.on('data', (d: Buffer) => {
        buffer = Buffer.concat([buffer, d]);
        while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE(0)) {
          const n = buffer.readUInt32LE(0);
          try { replies.push(JSON.parse(buffer.subarray(4, 4 + n).toString('utf8'))); } catch { /* not ours */ }
          buffer = buffer.subarray(4 + n);
        }
      });
      const send = (m: unknown) => { const body = Buffer.from(JSON.stringify(m)); const head = Buffer.alloc(4); head.writeUInt32LE(body.length); c.stdin!.write(Buffer.concat([head, body])); };
      return { c, replies, send };
    };
    const other = connector('0.0.0-e2e-other');
    const own = connector(version);
    try {
      await until('the other version\'s connector gone at the welcome', () => (other.c.exitCode != null ? true : undefined), 10);
      must(other.c.exitCode === 0, `it ended with ${other.c.exitCode}`);
      // (Margin's own: linked, its ping answered by Margin, the app open; asked again until linked, as a copy does.)
      await until('its ping answered by Margin', () => {
        if (own.replies.some((r) => r?.appOpen === true)) return true;
        own.send({ type: 'ping' });
        return undefined;
      }, 10).catch((e) => { throw new Error(`${(e as Error).message}: replies ${JSON.stringify(own.replies).slice(0, 300)}`); });
      must(own.c.exitCode == null, 'Margin\'s own version\'s connector ended');
    } finally {
      for (const x of [other, own]) { try { x.c.stdin!.end(); } catch { /* gone */ } }
      await until('both connectors ended (their stdin closed)', () => (other.c.exitCode != null && own.c.exitCode != null ? true : undefined), 10)
        .catch(() => { for (const x of [other, own]) x.c.kill(); });
    }
  });
  const restarts = Math.max(1, Number(process.env.MARGIN_E2E_RESTARTS ?? 3) || 3);
  await check(`Margin quit and started again ${restarts} times with Edge open: its copy told goodbye at each quit, linking again each time, the pipe made each time`, async () => {
    const quits: number[] = [];
    // (Each quit says goodbye to the copy before the link goes: the copy's own words, "the app said goodbye: Margin
    // quit", never its link found gone by a timeout.)
    let byes = 0;
    const worker = await session(await copyWorker(), (e) => {
      if (e.method === 'Runtime.consoleAPICalled' && (e.params?.args ?? []).some((a: any) => /the app said goodbye/.test(String(a?.value)))) byes += 1;
    });
    await worker.call('Runtime.enable');
    try {
      for (let i = 0; i < restarts; i++) {
        const t0 = Date.now();
        const had = byes;
        await quitMargin();
        quits.push(Date.now() - t0);
        await until('the copy told goodbye as Margin quit', () => (byes > had ? true : undefined), 5);
        startMargin();
        await until('Margin\'s window', () => margin(), 30);
        await waitLog(/links: linked: edge:/, 30);
        await waitLog(/its page drawn/, 30);
        must(!saidSince(/the pipe couldn't be made|PIPE_BUSY/), `the pipe: ${since().slice(-300)}`);
      }
    } finally { worker.close(); }
    budget(`a quit with Edge's copy linked (${restarts} of them, slowest)`, Math.max(...quits), 2000);
    // (Left in front with its keys held, as the checks before left it: a fresh start isn't, the run's window is.)
    const keys = () => [...logNow().matchAll(/Margin's keys (held|let go)/g)].pop()?.[1];
    await until('Margin in front, its keys held', () => { probe('front', margin().hwnd); return keys() === 'held' ? true : undefined; }, 10);
  });
  await check("Edge's copy's connector: this build's, started by Edge's main process through cmd.exe /d … /c", async () => {
    const chains = await until('a connector of the run\'s Edge', () => { const c = edgeConnectors(); return c.length ? c : undefined; }, 10);
    for (const ch of chains) {
      const said = ch.map((p) => `${p.name} ${p.pid}`).join(' < ');
      must(ch[0].path.toLowerCase() === join(BIN, 'margin-connector.exe').toLowerCase(), `another connector: ${ch[0].path}`);
      must(ch[1]?.name === 'cmd.exe' && /\/d\b.*\/c\b/i.test(ch[1].cmd), `not started through cmd.exe /d … /c: ${said} (${ch[1]?.cmd})`);
      must(ch[2]?.name === 'msedge.exe' && !/--type=/.test(ch[2].cmd), `cmd.exe not started by Edge's main process: ${said}`);
    }
  });
  await check(`Edge's copy reloaded: its native port's connector gone within ${CONNECTOR_GONE_MS} ms of the port's close (Chrome's port holds no handle of Margin's); the copy links again`, async () => {
    const before = edgeConnectors().map((ch) => ch[0].pid);
    must(before.length, 'no connector to watch');
    // (Each connector's exit time read from its own process, opened before the port closes: never when it was looked at.)
    const waiter = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `$ps = @(${before.join(',')} | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }); $ps | ForEach-Object { $null = $_.Handle }; 'ready';`
      + ` $ps | ForEach-Object { $null = $_.WaitForExit(${10000 * SLOW}) }; ($ps | ForEach-Object { if ($_.HasExited) { ([DateTimeOffset]$_.ExitTime).ToUnixTimeMilliseconds() } else { -1 } }) -join ','`], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    waiter.stdout.on('data', (d) => { out += d; });
    await until('the connectors watched', () => out.includes('ready'), 10);
    markLog();
    // (The copy's worker reloads 200 ms after it answers: the port closes then, by the worker's clock, this PC's.)
    const closedAt = Number(await cdp(await copyWorker(), 'setTimeout(() => chrome.runtime.reload(), 200), Date.now() + 200'));
    await until('the watch ended', () => (waiter.exitCode != null ? true : undefined), 15);
    const exits = out.replace('ready', '').trim().split(',').map(Number);
    must(exits.length === before.length && exits.every((t) => t > 0), `a connector still running: ${out.trim()}`);
    const late = Math.max(...exits) - closedAt;
    budget('a connector gone after its port closed', late, CONNECTOR_GONE_MS);
    must(late <= CONNECTOR_GONE_MS * SLOW, `the last gone ${late} ms after the port closed`);
    await waitLog(/links: linked: edge:/, 30);
  });
  await check(`Margin ended by force and started again ${restarts} times with Edge open: its copy links again each time`, async () => {
    for (let i = 0; i < restarts; i++) {
      const pid = marginProc?.pid;
      must(pid, 'no Margin of the run\'s');
      killPid(pid);
      await until('Margin ended', () => !windows('--class', 'MarginAppWindow').length && !pidRuns(pid), 20);
      markLog();
      startMargin();
      await until('Margin\'s window', () => margin(), 30);
      await waitLog(/links: linked: edge:/, 30);
      await waitLog(/its page drawn/, 30);
      must(!saidSince(/the pipe couldn't be made|PIPE_BUSY/), `the pipe: ${since().slice(-300)}`);
    }
    const keys = () => [...logNow().matchAll(/Margin's keys (held|let go)/g)].pop()?.[1];
    await until('Margin in front, its keys held', () => { probe('front', margin().hwnd); return keys() === 'held' ? true : undefined; }, 10);
  });
  await check('every link the run made had Nagle turned off (never "a connection\'s Nagle couldn\'t be turned off")', () => {
    must(/links: linked: edge:/.test(logNow()), 'no link made');
    must(!/Nagle couldn't be turned off/.test(logNow()), 'said');
  });
  await chromiumHosting();
}

// ---- UNVERIFIED.md's Chrome and Edge for the hosted design, checked on the run's throwaway Edge (2026-12-04) ----

// (Margin starting Edge itself isn't checked here: Edge disables an unpacked copy loaded from the command line at its
// profile's next start (disable reason 1 << 24 in its Secure Preferences, seen 2026-12-04), so only a profile's first
// start, the run's own, can load the test's copy. docs/windows/UNVERIFIED.md says what's left for Tirth's own Edge.)
const titled = (title: string) => windows('--title', title)[0];

async function chromiumHosting() {
  const edgeSpace = ((await hello())?.state?.spaces ?? []).find((s: any) => s?.name === 'E2E Edge');
  // A link page shown as an Edge item, its popup hosted (the covered route: Edge's band under Margin's strip).
  const showItem = async (name: string) => {
    await send('newTab', { url: at(`/link/${name}`) });
    return until(`E2E Link ${name} hosted`, () => { try { const w = titled(`E2E Link ${name}`); hostedUnder(w); return w; } catch { return undefined; } }, 20);
  };
  // A point in the strip over Edge's band, inside the page area (a covered Edge window starts at Margin's own top, its
  // band above and under the strip): Margin's while an Edge item is shown.
  const stripPoint = (w: Win) => [Math.round(w.frame[0] + w.frame[2] / 2), w.frame[1] + 30] as const;
  const middle = (w: Win) => [Math.round(w.frame[0] + w.frame[2] / 2), Math.round(w.frame[1] + w.frame[3] / 2)] as const;
  await check("a covered Edge item, Margin's window maximized and restored: its window follows the page area, Margin's strip over its band each time", async () => {
    must(edgeSpace, 'no E2E Edge space');
    // (Margin's window first made three quarters of its monitor's work area, so maximizing grows its page area on any
    // screen: on GitHub's 1024x768 runner Margin's own size already fills the work area and its page area stays the same
    // maximized, found 2026-12-04. Its own frame put back after.)
    const was = margin().frame;
    const work: number[] = (probe('monitors').monitors ?? []).find((m: any) => was[0] + was[2] / 2 >= m.rect[0] && was[0] + was[2] / 2 < m.rect[0] + m.rect[2])?.work;
    must(work, 'Margin\'s monitor not read');
    const smaller = [work[0] + Math.round(work[2] / 8), work[1] + Math.round(work[3] / 8), Math.round((work[2] * 3) / 4), Math.round((work[3] * 3) / 4)];
    // (The probe moves the window's own rectangle, its frame read without the invisible resize border: near, not equal;
    // the border's difference then used to put its frame back exactly.)
    probe('move', margin().hwnd, ...smaller);
    const near = await until(`Margin at about ${smaller}`, () => { const f = margin()?.frame; return f && f.every((v, i) => Math.abs(v - smaller[i]) <= 24) ? f : undefined; }, 10);
    const border = smaller.map((v, i) => v - near[i]);
    try {
      await send('setSpace', { spaceId: edgeSpace.id });
      const w0 = await showItem('covered');
      const m0 = margin().frame;
      // (Followed: inside Margin's new frame, under it, its middle its own and the strip over its band Margin's.)
      const followed = async (what: string, want: (w: Win, m: Win) => boolean) => {
        const w = await until(`its window at the page area ${what}`, () => {
          const x = titled('E2E Link covered'), m = margin();
          if (!x || !m || !want(x, m)) return undefined;
          try { hostedUnder(x, m); } catch { return undefined; }
          return x;
        }, 10).catch((e) => { throw new Error(`${(e as Error).message}: Edge's window ${titled('E2E Link covered')?.frame}, Margin ${margin()?.frame}`); });
        const [mx, my] = middle(w), [sx, sy] = stripPoint(w);
        must(probe('at', mx, my).hwnd === w.hwnd, `its middle isn't its own ${what}`);
        must(probe('at', sx, sy).hwnd === margin().hwnd, `the strip over its band isn't Margin's ${what}`);
      };
      // (Maximized and restored by Margin's own keys, as a person does: Win+↑ and Win+↓ with Margin in front.)
      try {
        await keysInto(margin().hwnd, 'win+up');
        await until('Margin maximized', () => margin()?.maximized, 10);
        await followed('maximized', (x, m) => x.frame[2] > w0.frame[2] && m.frame[2] > m0[2]);
      } finally {
        if (margin()?.maximized) await keysInto(margin().hwnd, 'win+down');
        await until('Margin restored', () => (margin() && !margin().maximized ? true : undefined), 10);
      }
      await followed('restored', (x) => JSON.stringify(x.frame) === JSON.stringify(w0.frame));
    } finally {
      probe('move', margin().hwnd, ...was.map((v, i) => v + border[i]));
      await until(`Margin back at ${was}`, () => JSON.stringify(margin()?.frame) === JSON.stringify(was), 10);
    }
  });
  await check("from a covered Edge item to an app: the strip gone, the app's window at the whole page area (the strip's point the app's)", async () => {
    const w = await showItem('before-an-app');
    const [sx, sy] = stripPoint(w);
    must(probe('at', sx, sy).hwnd === margin().hwnd, 'no strip over the Edge item\'s band');
    // (Where Margin's rows over Edge's window end, down its middle: its frame's room above the page area, then the strip
    // Margin draws in the page area's top when Edge's band is taller than that room (host/layout.rs `covered_strip`).
    // At 100 % Edge's band fits in the room and there's no strip: GitHub's runner, 2026-12-04; at 200 % a strip of 42
    // px. Found as the first of Edge's own rows.)
    let edgeFrom = w.frame[1];
    while (edgeFrom < w.frame[1] + Math.min(w.frame[3], 200) && probe('at', sx, edgeFrom).hwnd !== w.hwnd) edgeFrom++;
    await openApp('a');
    await placed('a');
    const a = testApp('a');
    // (The strip's point: the page area's first row, Margin's strip while the Edge item was shown when there was one.)
    const py = a.frame[1] + 1;
    const strip = edgeFrom > py;
    console.log(`  # the covered strip here: ${strip ? `${edgeFrom - a.frame[1]} px` : 'none (Edge\'s band fits in the room above the page area)'}`);
    must(probe('at', sx, py).hwnd === a.hwnd, `the strip's point (${sx}, ${py}) is ${JSON.stringify(probe('at', sx, py))}, not A's; Edge's window ${w.frame} (its own rows from ${edgeFrom}), A ${a.frame}, Margin ${margin().frame}`);
    // (The page area's own top: below where the covered Edge window starts, its band above it under Margin's frame;
    // the same bottom.)
    must(a.frame[1] > w.frame[1] && Math.abs(a.frame[1] + a.frame[3] - (w.frame[1] + w.frame[3])) <= 2, `A ${a.frame}, Edge's covered window ${w.frame}`);
  });
  await check('two Edge items opened at once: each its own popup, never "not told apart"; each hosted when shown', async () => {
    must(edgeSpace, 'no E2E Edge space');
    await send('setSpace', { spaceId: edgeSpace.id });
    markLog();
    await Promise.all([send('newTab', { url: at('/link/together-one') }), send('newTab', { url: at('/link/together-two') })]);
    const one = await until('the first item', () => itemAt(at('/link/together-one')), 20);
    const two = await until('the second item', () => itemAt(at('/link/together-two')), 20);
    for (const [item, name] of [[one, 'together-one'], [two, 'together-two']] as const) {
      await send('activateTab', { tabId: item.id });
      await until(`E2E Link ${name} hosted`, () => { try { hostedUnder(titled(`E2E Link ${name}`)); return true; } catch { return undefined; } }, 20);
    }
    // (Each address one page of Edge's: a popup each, never one shared or made twice. A parked popup is hidden, so its
    // window isn't listed: its page is.)
    const pages = (await targets(EDGE_PORT)).filter((t) => t.type === 'page');
    for (const name of ['together-one', 'together-two']) {
      const n = pages.filter((t) => String(t.url).endsWith(`/link/${name}`)).length;
      must(n === 1, `${name}: ${n} pages`);
    }
    must(!saidSince(/not told apart/), `bound by a guess: ${since().split('\n').filter((l) => /candidates/.test(l)).join('\n')}`);
  });
  await check('a page opening tabs one right after another (window.open ×5, a gesture each): each a new item, none lost', async () => {
    const opener = await showItem('opener');
    must(opener, 'no opener');
    const page = (await targets(EDGE_PORT)).find((t) => t.type === 'page' && String(t.url).endsWith('/link/opener'));
    must(page, 'no page of the opener');
    // (Edge's popup blocker lets one `window.open` through per user gesture, as any page meets it: one gesture each,
    // back to back.)
    for (let i = 1; i <= 5; i++) await cdp(page.webSocketDebuggerUrl, `window.open('/link/many-${i}', '_blank')`);
    for (let i = 1; i <= 5; i++) await until(`item many-${i}`, () => itemAt(at(`/link/many-${i}`)), 20);
  });
}

// An HTTP upgrade to the link's socket as a copy would send it (`/?t=<token>`, an `Origin` when one is given), its
// answer as it came (the status line first), the connection's end awaited (a refusal closes it), at most 5 s.
// ---- links from other apps (docs/LINK-ROUTING.md, browser.rs) ----

// `margin.exe --link <address>` as Windows starts it for a link another app opened (the PC's default browser is never
// changed: the run calls margin.exe itself, with the command Margin registered under the run's own key). Its exit code.
function linkLaunch(rest: string): Promise<number | null> {
  // (Verbatim: the command line exactly as Windows makes it from `"<margin.exe>" --link %1`, the address unquoted.)
  const p = spawn(join(BIN, 'margin.exe'), [`--link ${rest}`], { stdio: 'ignore', env: marginEnv(), windowsVerbatimArguments: true });
  return new Promise((r) => { p.on('exit', (code) => r(code)); p.on('error', () => r(null)); });
}
// (An address as Margin may have it: Edge reports a tab's address back encoded (`"` and blanks as %22 and %20), and
// the item takes it, sooner or later: compared decoded.)
const decoded = (u: unknown) => { try { return decodeURIComponent(String(u ?? '')); } catch { return String(u ?? ''); } };
const itemAt = async (url: string) => (await items()).find((t) => decoded(t?.url) === decoded(url));
// (The space Margin's first window shows: the state's `openTabs.activeSpaceByWindow`.)
const windowSpace = async (): Promise<string | undefined> => (await hello())?.state?.openTabs?.activeSpaceByWindow?.['1'];
// (A link's address never in the log: only the link lines are read, the engine's own lines name its items' pages.)
const linkLinesSaid = (needle: string) => since().split('\n').filter((l) => /\blinks?\b/i.test(l) && !/host: edge/.test(l)).some((l) => l.includes(needle));

async function linksFromOtherApps(profile: string) {
  // Every link here opens in a space of the run's own Edge profile (E2E Edge and its sibling): never the person's.
  const spaces = async () => ((await hello())?.state?.spaces ?? []) as any[];
  const edgeSpace = (await spaces()).find((s) => s?.name === 'E2E Edge');
  await check("Margin registered as a browser Windows can choose, under the run's own key: its link class's command, http and https, Default apps' line", async () => {
    must(edgeSpace, 'no E2E Edge space');
    const read = (key: string, value: string | null) => {
      try {
        return execFileSync('reg', ['query', `HKCU\\${SIGN_IN_KEY}\\${key}`, ...(value ? ['/v', value] : ['/ve'])], { encoding: 'utf8' })
          .split(/\r?\n/).map((l) => l.trim()).find((l) => /REG_SZ/.test(l))?.replace(/^.*?REG_SZ\s+/, '') ?? null;
      } catch { return null; }
    };
    must(read('Classes\\MarginURL\\shell\\open\\command', null) === `"${join(BIN, 'margin.exe')}" --link %1`, `its command: ${read('Classes\\MarginURL\\shell\\open\\command', null)}`);
    const caps = `${SIGN_IN_KEY}\\Clients\\StartMenuInternet\\Margin\\Capabilities`;
    for (const scheme of ['http', 'https']) must(read('Clients\\StartMenuInternet\\Margin\\Capabilities\\URLAssociations', scheme) === 'MarginURL', `${scheme} not Margin's`);
    must(read('RegisteredApplications', 'Margin') === caps, `Default apps' line: ${read('RegisteredApplications', 'Margin')}`);
    must((await drawnSettings()).defaultBrowser === false, 'drawn as Windows says it: the PC\'s default browser isn\'t Margin');
  });
  await check('a link from another app (margin.exe --link, Margin running): handed to it, opened in the space it was opened from, its Edge item hosted; the second launch exits; the address never in the log', async () => {
    must(edgeSpace, 'no E2E Edge space');
    await send('setSpace', { spaceId: edgeSpace.id });
    await until('E2E Edge in front', async () => ((await windowSpace()) === edgeSpace.id ? true : undefined), 10);
    markLog();
    const url = at('/link/another-app');
    must(await linkLaunch(url) === 0, 'the second launch didn\'t exit cleanly');
    await waitLog(/another Margin is running: a link from another app handed to it, this one exits/, 10);
    await waitLog(/1 link\(s\) from another app: opened in Margin/, 10);
    const item = await until('its item', () => itemAt(url), 20);
    must(item.spaceId === undefined || item.spaceId === edgeSpace.id, `in another space: ${JSON.stringify(item)}`);
    await waitLog(/link: \S+ opened in Margin's window \d+, in the space it was opened from/, 10);
    // (Its own window, by its page's own title: no other window has it. Its title comes with its page, before it's
    // placed: waited for at its place, as the other links' are.)
    await until('its popup hosted', () => { try { hostedUnder(windows('--title', 'E2E Link another-app')[0]); return true; } catch { return undefined; } }, 20);
    must(!linkLinesSaid('another-app'), `the address logged: ${since().slice(-600)}`);
    await send('closeTab', { tabId: item.id });
  });
  await check('an address holding a quote and flags: one address, whole; never read as Margin\'s flags (no hidden window, no second Margin)', async () => {
    markLog();
    const url = `${at('/link/quoted')}?q="x" --login --watch 1 2`;
    must(await linkLaunch(url) === 0, 'the second launch didn\'t exit cleanly');
    await waitLog(/1 link\(s\) from another app: opened in Margin/, 10);
    // (Whole: the quote and the flags in its address, as given or as Edge reports it back, encoded.)
    const item = await until('its item, its address whole', async () => (await items()).find((t) => decoded(t?.url).endsWith('?q="x" --login --watch 1 2')), 20);
    must(margin() && !saidSince(/started at sign-in/), 'Margin hidden or started again');
    await send('closeTab', { tabId: item.id });
  });
  await check('a link that isn\'t a web address (javascript:, file:): refused, said without it, nothing opened', async () => {
    const before = (await items()).length;
    markLog();
    for (const bad of ['javascript:alert(1)', 'file:///C:/Windows/win.ini']) {
      must(await linkLaunch(bad) === 0, `${bad}: the second launch didn't exit cleanly`);
    }
    await until('both refused', () => (since().match(/link: refused \(not an http\(s\) address/g)?.length ?? 0) >= 2 ? true : undefined, 10);
    must((await items()).length === before, 'something opened');
    must(!/alert|win\.ini/.test(since()), 'the address logged');
  });
  await check("a link a rule sends to another space: opened there, said with Open Here Instead; Open Here Instead brings it to the space it was opened from", async () => {
    must(edgeSpace, 'no E2E Edge space');
    must(profile, 'no profile');
    await send('createSpace', { name: 'E2E Edge Links', emoji: '', color: '', browser: 'edge', profile });
    const here = await until('E2E Edge Links in front', async () => { const s = (await spaces()).find((x) => x?.name === 'E2E Edge Links'); return s && (await windowSpace()) === s.id ? s : undefined; }, 10);
    const rule = await send('addAirTrafficRule', { pattern: '127.0.0.1', spaceId: edgeSpace.id });
    const ruleId = rule?.result;
    must(typeof ruleId === 'string', `no rule: ${JSON.stringify(rule)}`);
    try {
      markLog();
      const url = at('/link/a-rule');
      must(await linkLaunch(url) === 0, 'the second launch didn\'t exit cleanly');
      const item = await until('its item', () => itemAt(url), 20);
      must(item.spaceId === undefined || item.spaceId === edgeSpace.id, `not in the rule's space: ${JSON.stringify(item)}`);
      await waitLog(/link: \S+ opened in \S+ \(its rule 127\.0\.0\.1\), not in \S+: said, with Open Here Instead/, 10);
      markLog();
      await send('linkHere');
      await waitLog(/link: \S+ moved to \S+ and shown there \(Open Here Instead\)/, 10);
      const moved = await until('in the space it was opened from', async () => { const t = await itemAt(url); return t && (t.spaceId === undefined || t.spaceId === here.id) ? t : undefined; }, 10);
      await send('closeTab', { tabId: moved.id });
    } finally {
      await send('removeAirTrafficRule', { ruleId });
      await send('setSpace', { spaceId: edgeSpace.id });
    }
  });
  await check('links while Margin starts: the one that started it and one handed over before its window takes messages (its ready event): both opened, no second Margin', async () => {
    must(edgeSpace, 'no E2E Edge space');
    await until('E2E Edge in front', async () => ((await windowSpace()) === edgeSpace.id ? true : undefined), 10);
    await quitMargin();
    const first = at('/link/started-it'), second = at('/link/while-starting');
    startMargin(['--link', first]);
    // (At once: Margin's message window isn't up yet; this launch waits for its ready event, never a second Margin.)
    must(await linkLaunch(second) === 0, 'the second launch didn\'t exit cleanly');
    await until('Margin\'s window', () => margin(), 30);
    await waitLog(/links: linked: edge:/, 30);
    const a = await until('the first link\'s item', () => itemAt(first), 30);
    const b = await until('the second link\'s item', () => itemAt(second), 30);
    must(windows('--class', 'MarginAppWindow').length === 1, 'a second Margin');
    must(!saidSince(/wasn't ready within/), `the wait ran out: ${since().slice(-600)}`);
    await send('closeTab', { tabId: a.id });
    await send('closeTab', { tabId: b.id });
  });
}

function upgrade(port: number, token: string, origin: string): Promise<string> {
  return new Promise((done, fail) => {
    let got = '';
    const s = connect(port, '127.0.0.1', () => {
      s.write(`GET /${token ? `?t=${token}` : ''} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
        + `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${origin ? `Origin: ${origin}\r\n` : ''}\r\n`);
    });
    s.on('data', (d) => { got += d.toString('latin1'); });
    s.on('close', () => done(got));
    s.on('error', (e) => (got ? done(got) : fail(e)));
    s.setTimeout(5000, () => { s.destroy(); done(got); });
  });
}

async function quitAndRecover() {
  await check('Alt+F4 in Margin\'s window: its quit prompt; Alt+F4 again quits, every window given back', async () => {
    markLog();
    await keysInto(margin().hwnd, 'alt+f4');
    await waitLog(/Margin's quit prompt/, 10);
    const prompt = await until('the prompt in front', () => { const f = probe('foreground'); return f.pid === margin()?.pid && f.hwnd !== margin()?.hwnd ? f : undefined; }, 10);
    probe('keys', 'alt+f4');
    await until('Margin gone', () => !windows('--class', 'MarginAppWindow').length && (marginProc?.exitCode != null || marginProc?.signalCode != null), 30);
    must(prompt.hwnd, 'no prompt');
    await until('the test apps given back (closed: Margin started them)', () => !windows('--class', 'MarginTestApp').some((w) => w.cloaked), 20);
  });
  await check('Margin quits by its window\'s close: Margin gone', async () => {
    startMargin();
    await until('Margin\'s window', () => margin(), 30);
    await waitLog(/its page drawn/, 30);
    const imports = (logNow().match(/library: imported/g) ?? []).length;
    must(imports === 1, `the import ran ${imports} times (once: at the first start)`);
    // (The picture no space names: removed as Margin started again.)
    must(/backgrounds: 1 picture file\(s\) no space names removed/.test(logNow()), 'the unnamed picture not removed at the start');
    must(!existsSync(picturesDir()) || !readdirSync(picturesDir()).some((f) => /^[0-9a-f]{64}\.png$/.test(f)), 'the unnamed picture still there');
    const seeds = (logNow().match(/settings seeded into Margin's own store/g) ?? []).length;
    must(seeds === 1, `the settings seeded ${seeds} times (once: at the first start)`);
    markLog();
    await quitMargin();
    await until('the test apps given back (closed: Margin started them)', () => !windows('--class', 'MarginTestApp').some((w) => w.cloaked), 20);
  });
  await check('at sign-in: Margin\'s window kept out of sight; opened again: shown; a registration removed not made again', async () => {
    startMargin(['--login']);
    await waitLog(/started at sign-in: Margin's window not shown/, 30);
    must(!margin(), 'its window shown at sign-in');
    must(runValue() === null, 'the registration made again');
    // The person opens Margin: a second launch asks the running one to show its window, then exits.
    markLog();
    const second = spawn(join(BIN, 'margin.exe'), [], { stdio: 'ignore', env: marginEnv() });
    await until('the second launch ended', () => (second.exitCode != null ? true : undefined), 20);
    await waitLog(/Margin opened again: its window shown/, 10);
    must((since().match(/another Margin is running/g) ?? []).length === 1, `the second launch's exit not said once: ${since().slice(-300)}`);
    await until('Margin\'s window shown', () => margin(), 20);
    await waitLog(/its page drawn/, 30);
    markLog();
    await quitMargin();
  });
  await check('a crash: its watchdog gives the hidden windows back at once, Margin not started again; it ends with them', async () => {
    const watchdog = await startWatched();
    await openApp('a');
    await until('A hosted', () => { const w = testApp('a'); return w && w.z > margin().z ? w : undefined; }, 20);
    await openApp('b');
    await until('B hosted', () => { const w = testApp('b'); return w && w.z > margin().z ? w : undefined; }, 20);
    await until('A parked (hidden)', () => !testApp('a'), 10);
    const crashed = marginProc;
    const before = watchLog().length;
    const at = Date.now();
    crashed?.kill('SIGKILL');
    await until('Margin ended', () => !windows('--class', 'MarginAppWindow').length && (crashed?.exitCode != null || crashed?.signalCode != null), 20);
    await until('A shown again by the watchdog', () => { const a = testApp('a'); return a && !a.cloaked ? true : undefined; }, 5);
    budget('a crash\'s hidden window given back by the watchdog', Date.now() - at, 1000);
    await until('the watchdog ended', () => !pidRuns(watchdog), 10);
    const said = watchLog().slice(before);
    must(/watch: Margin \d+ ended/.test(said) && /hosted: recovery: app:.*given back: true/.test(said), `the watchdog's recovery not said: ${said.slice(-400)}`);
    must(/left running/.test(said) && running('a') && running('b'), 'the apps Margin started not left running (on screen: the person\'s now)');
    must(!existsSync(markerFile()), 'the marker not cleared');
    for (const k of ['a', 'b']) { try { execFileSync('taskkill', ['/F', '/IM', `margin-test-app-${k}.exe`], { stdio: 'ignore' }); } catch { /* gone */ } }
    await until('the test apps closed', () => !running('a') && !running('b'), 10);
  });
  await check('a crash that takes its watchdog too: the next start gives its windows back', async () => {
    const watchdog = await startWatched();
    await openApp('a');
    await until('A hosted', () => { const w = testApp('a'); return w && w.z > margin().z ? w : undefined; }, 20);
    await openApp('b');
    await until('A parked (hidden)', () => !testApp('a'), 20);
    killPid(watchdog);
    await until('the watchdog ended', () => !pidRuns(watchdog), 10);
    const crashed = marginProc;
    crashed?.kill('SIGKILL');
    await until('Margin ended', () => !windows('--class', 'MarginAppWindow').length && (crashed?.exitCode != null || crashed?.signalCode != null), 20);
    must(!testApp('a'), 'A shown with no watchdog to give it back');
    startMargin();
    await waitLog(/hosted: recovery: app:.*given back: true/, 30);
    // (Then quit: the start's recovery quits the apps Margin started, hidden until then.)
    await waitLog(/hosted: recovery: the apps Margin started asked to quit/, 10);
    await until('A and B quit by the next start', () => !running('a') && !running('b'), 20);
    await until('Margin\'s window again', () => margin(), 30);
    await waitLog(/its page drawn/, 30);
    await quitMargin();
  });
}

// The crash checks' Margin, started with its watchdog: the watchdog's pid (its line in Margin's log).
async function startWatched(): Promise<number> {
  startMargin();
  await until('Margin\'s window', () => margin(), 30);
  await waitLog(/its page drawn/, 30);
  await waitLog(/the watchdog started: pid \d+/, 10);
  const pid = Number(since().match(/the watchdog started: pid (\d+)/)?.[1]);
  watchdogs.add(pid);
  must(pidRuns(pid), `the watchdog ${pid} not running`);
  return pid;
}

// ---- the budgets at rest (`--budgets`: docs/HOSTED-WINDOWS-CHROMIUM.md §5, step 6f) ----

// Margin's processes: margin.exe, every process under it (its WebView2's, its watchdog), each one's CPU time so far
// (ms) and private bytes, read by one PowerShell call.
type Proc = { pid: number, name: string, cpu: number, priv: number, ws: number };
function marginTree(): Proc[] {
  const root = marginProc?.pid;
  if (!root) return [];
  // (A WebView2 process named by its kind, from its command line's `--type=`: the browser process has none.)
  const script = `$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, CommandLine;
$ids = @(${root}); do { $n = $ids.Count; $ids = @($ids + @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { $_.ProcessId })) | Select-Object -Unique } while ($ids.Count -gt $n);
@($ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue } | ForEach-Object { $id = $_.Id; $line = ($all | Where-Object { $_.ProcessId -eq $id }).CommandLine; $kind = if ($line -match '--type=([a-z-]+)') { $matches[1] } elseif ($_.ProcessName -match 'webview') { 'browser' } else { '' }; [pscustomobject]@{ pid = $id; name = if ($kind) { "$($_.ProcessName) ($kind)" } else { $_.ProcessName }; cpu = $_.TotalProcessorTime.TotalMilliseconds; priv = $_.PrivateMemorySize64; ws = $_.WorkingSet64 } }) | ConvertTo-Json -Compress`;
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim();
  const list = out ? JSON.parse(out) : [];
  return Array.isArray(list) ? list : [list];
}
const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
const byName = (ps: Proc[]) => {
  const groups = new Map<string, { n: number, priv: number }>();
  for (const p of ps) { const g = groups.get(p.name) ?? { n: 0, priv: 0 }; g.n++; g.priv += p.priv; groups.set(p.name, g); }
  return [...groups].map(([name, g]) => `${name} ×${g.n} ${mb(g.priv)}`).join(', ');
};

// Margin's own share's budget, and WebView2's measured baseline held as a regression line (docs/HOSTED-WINDOWS-CHROMIUM.md
// §5): over either fails the run.
const MARGIN_MB = 150, MARGIN_CPU = 0.5;
const WEBVIEW_MB = 240, WEBVIEW_BEHIND_WS_MB = 30, WEBVIEW_CPU = 1.0;
const isMargin = (p: Proc) => /^margin$/i.test(p.name);
const isWebView = (p: Proc) => /^msedgewebview2( |$)/i.test(p.name);

// Three test apps hosted, then: CPU over 60 s at rest, 20 switches timed (the request sent to the window shown at its
// place, the other parked), private bytes after them, and the working set with another app in front. Margin's own share
// (margin.exe and its watchdog) checked against its budget, WebView2's processes against their baseline's line; the
// switch's time said (the run's own PC, its other load as it is).
async function budgets() {
  const REST_S = 60;
  const over: string[] = [];
  const line = (what: string, value: number, limit: number, unit: string) => {
    if (value >= limit) over.push(`${what} ${value.toFixed(unit === '%' ? 2 : 1)} ${unit}, its line ${limit} ${unit}`);
  };
  await check("the budgets at rest: three apps hosted, CPU over a minute, 20 switches, the memory after; Margin's own share within its budget, WebView2's within its baseline's line", async () => {
    await until('Margin\'s window', () => margin(), 30);
    await waitLog(/its page drawn/, 30);
    for (const k of ['a', 'b', 'private']) {
      await openApp(k);
      await until(`${appName(k)} hosted`, () => { const w = testApp(k); return w && w.z > margin().z ? w : undefined; }, 20);
    }
    // (Settled: what a start and three opens do is over.)
    await new Promise((r) => setTimeout(r, 10_000));
    // (Margin's own processes: margin.exe, its watchdog, its WebView2's; never the apps it started and hosts.)
    const ours = (ps: Proc[]) => ps.filter((p) => /^(margin|msedgewebview2)( |$)/i.test(p.name));
    const before = ours(marginTree());
    const t0 = Date.now();
    await new Promise((r) => setTimeout(r, REST_S * 1000));
    const after = ours(marginTree());
    const wall = Date.now() - t0;
    const cpu = (ps: Proc[]) => ps.reduce((s, p) => s + p.cpu, 0);
    const kept = new Set(after.map((p) => p.pid));
    const used = cpu(after) - cpu(before.filter((p) => kept.has(p.pid)));
    const each = after.map((p) => ({ ...p, used: p.cpu - (before.find((q) => q.pid === p.pid)?.cpu ?? 0) })).filter((p) => p.used > 0);
    const share = (f: (p: Proc) => boolean) => each.filter(f).reduce((s, p) => s + p.used, 0) / wall * 100;
    const marginCpu = share(isMargin), webviewCpu = share(isWebView);
    console.log(`# at rest (${(wall / 1000).toFixed(0)} s, 3 apps hosted): ${used.toFixed(0)} ms CPU = ${(used / wall * 100).toFixed(2)} % of one core; Margin's own ${marginCpu.toFixed(2)} % (budget < ${MARGIN_CPU} %), WebView2's ${webviewCpu.toFixed(2)} % (its line ${WEBVIEW_CPU} %); by process: ${each.map((p) => `${p.name} ${p.pid} ${p.used.toFixed(0)} ms`).join(', ') || 'none'}`);
    line("Margin's own CPU at rest", marginCpu, MARGIN_CPU, '%');
    line("WebView2's CPU at rest", webviewCpu, WEBVIEW_CPU, '%');
    // (What may keep Margin's page drawing at rest: its running animations, the element in focus (a caret blinks).)
    const awake = await inPage(`(() => {
      const running = document.getAnimations().filter((a) => a.playState === 'running').map((a) => {
        const t = a.effect && a.effect.target; return (a.animationName || a.transitionProperty || 'animation') + ' on ' + (t ? (t.tagName + (t.id ? '#' + t.id : '') + (t.className && typeof t.className === 'string' ? '.' + t.className.trim().split(/\\s+/).join('.') : '')) : '?');
      });
      const f = document.activeElement;
      return JSON.stringify({ running, focus: f ? f.tagName + (f.id ? '#' + f.id : '') : null, visibility: document.visibilityState });
    })()`);
    console.log(`# Margin's page at rest: ${awake}`);
    // Motion: an element the size of the page moved and faded for 2 s (what the compositor carries, as the page's own
    // motion does), its frames counted and the slow ones (over 20 ms) among them; then removed.
    const motion = await inPage(`(async () => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;background:linear-gradient(45deg,#345,#a63);z-index:2147483647;pointer-events:none;will-change:transform,opacity';
      document.body.appendChild(el);
      const anim = el.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(30%)', opacity: 0.4 }], { duration: 2000, iterations: 1 });
      const gaps = []; let last = performance.now();
      await new Promise((done) => { const f = (t) => { gaps.push(t - last); last = t; if (anim.playState === 'running') requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
      el.remove();
      const slow = gaps.filter((g) => g > 20).length;
      return JSON.stringify({ frames: gaps.length, fps: Math.round(gaps.length / 2), slow, worst: Math.round(Math.max(...gaps)) });
    })()`);
    console.log(`# motion (the page's size moved and faded for 2 s): ${motion}`);
    const a = await appItem('a'), b = await appItem('b');
    must(a && b, 'no items of A and B');
    // Each switch's time as the core says it (`switch: N ms`: the request's arrival to its item shown in its window), and
    // the window seen shown and the other parked from outside before the next.
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const [to, from, item] = i % 2 === 0 ? ['a', 'b', a] : ['b', 'a', b];
      markLog();
      await send('activateTab', { tabId: item.id });
      // (The page names the item by the UI's number, the log by its library id: one switch since the mark.)
      const said = /switch: (\d+) ms \(\S+ in Margin's window 1\)/;
      await waitLog(said, 10);
      times.push(Number(since().match(said)?.[1]));
      await until(`${appName(to)} shown, ${appName(from)} parked`, () => { const w = testApp(to); return w && w.z > margin().z && !testApp(from) ? true : undefined; }, 10);
    }
    const sorted = [...times].sort((x, y) => x - y);
    console.log(`# 20 switches, as the core says them (the request to its item shown): median ${sorted[10]} ms, fastest ${sorted[0]} ms, slowest ${sorted[19]} ms (budget < 16 ms of Margin's own work)`);
    // (Margin in front for the reading: the run's own window, a terminal, may have the front, and the memory target
    // follows it. Said by Margin's log's last word on its keys.)
    const keys = () => [...logNow().matchAll(/Margin's keys (held|let go)/g)].pop()?.[1];
    await until('Margin in front, its keys held', () => { probe('front', margin().hwnd); return keys() === 'held' ? true : undefined; }, 10);
    await new Promise((r) => setTimeout(r, 5_000));
    const mem = marginTree();
    const own = mem.filter((p) => p.pid === marginProc?.pid || isWebView(p));
    const total = own.reduce((s, p) => s + p.priv, 0);
    const watchdog = mem.filter((p) => isMargin(p) && p.pid !== marginProc?.pid);
    const marginMb = mem.filter(isMargin).reduce((s, p) => s + p.priv, 0) / 1048576;
    const webviewMb = mem.filter(isWebView).reduce((s, p) => s + p.priv, 0) / 1048576;
    console.log(`# private bytes after 20 switches: Margin and its WebView2 ${mb(total)}: ${byName(own)}; its watchdog ${watchdog.map((p) => mb(p.priv)).join(', ') || 'not found'}; Margin's own (margin.exe and its watchdog) ${marginMb.toFixed(1)} MB (budget < ${MARGIN_MB} MB), WebView2's ${webviewMb.toFixed(1)} MB (its line ${WEBVIEW_MB} MB)`);
    line("Margin's own private bytes", marginMb, MARGIN_MB, 'MB');
    line("WebView2's private bytes in front", webviewMb, WEBVIEW_MB, 'MB');
    // Another app in front (the build's own test app, started by the run, never Margin's): its web views' memory target
    // low; read again once WebView2 has trimmed. (Margin minimized instead left nothing else in front at times.)
    markLog();
    const other = spawn(join(BIN, 'margin-test-app.exe'), [], { stdio: 'ignore' });
    try {
      const w = await until('the other app\'s window', () => windows('--pid', other.pid ?? 0)[0], 10);
      await until('the other app in front, Margin\'s keys let go', () => { probe('front', w.hwnd); return keys() === 'let go' ? true : undefined; }, 10);
      await new Promise((r) => setTimeout(r, 30_000));
      const away = marginTree().filter((p) => p.pid === marginProc?.pid || isWebView(p));
      const behindWs = away.filter(isWebView).reduce((s, p) => s + p.ws, 0) / 1048576;
      console.log(`# private bytes with another app in front (30 s on): ${mb(away.reduce((s, p) => s + p.priv, 0))}: ${byName(away)}; working set ${mb(away.reduce((s, p) => s + p.ws, 0))} (in front: ${mb(own.reduce((s, p) => s + p.ws, 0))}), WebView2's ${behindWs.toFixed(1)} MB (its line ${WEBVIEW_BEHIND_WS_MB} MB)`);
      line("WebView2's working set behind another app", behindWs, WEBVIEW_BEHIND_WS_MB, 'MB');
    } finally {
      other.kill();
    }
    await quitMargin();
    must(over.length === 0, `over: ${over.join('; ')}`);
  });
}

async function main() {
  console.log(`# Margin for Windows end to end: ${BIN}, slow x${SLOW}, the run's folder ${run}`);
  must(existsSync(join(BIN, 'margin.exe')) && existsSync(join(BIN, 'margin-test-app.exe')) && existsSync(join(BIN, 'margin-e2e-probe.exe')), `no build in ${BIN} (cargo build --release -p margin-windows --features e2e)`);
  if (CI) execFileSync(join(BIN, 'margin-connector.exe'), ['--install']);
  try {
    testApps();
    testTheme();
    testPicture();
    testProfileSet();
    await menuListed();
    await serve();
    startMargin();
    if (BUDGETS) {
      await budgets();
      return;
    }
    if (ONLY !== 'edge') await apps();
    else await check('Margin\'s window is up, its page drawn', async () => { await until('Margin\'s window', () => margin(), 30); await waitLog(/its page drawn/, 30); });
    if (ONLY !== 'apps') await edge();
    // (The quit, sign-in and crash checks build on the apps part: its test apps, its picture, its sign-in registration.
    // `--only edge` ends with the Edge part.)
    if (ONLY !== 'edge') await quitAndRecover();
    // (The backstop once more at the end, the run's Edge still there: any browser it didn't start fails the run.)
    await check('every browser started during the run used the run\'s throwaway folder, never the person\'s own data', () => {});
  } finally {
    probe('keys', 'release');
    if (windows('--class', 'MarginAppWindow').length) await quitMargin().catch(() => marginProc?.kill('SIGKILL'));
    // (No watchdog of the run's left: each ends with its Margin; a failed check's, ended here, never another's.)
    for (const p of new Set([...watchdogs, ...startedWatchdogs()])) killPid(p);
    stopEdge();
    for (const k of APPS) { try { execFileSync('taskkill', ['/F', '/IM', `margin-test-app-${k}.exe`], { stdio: 'ignore' }); } catch { /* none */ } }
    removeMenu();
    removeSignInKey();
    server?.close();
    if (timings.length) console.log(`# timings (said, never failed on): ${timings.join('; ')}`);
    writeFileSync(join(run, 'summary.txt'), `${n - failed}/${n} ok\n`);
    if (!KEEP && !failed && !process.env.MARGIN_E2E_OUT) rmSync(run, { recursive: true, force: true });
  }
  console.log(`# ${n - failed}/${n} ok${failed ? `, ${failed} failed (the run's folder: ${run})` : ''}`);
  process.exit(failed ? 1 : 0);
}

await main();
