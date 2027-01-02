// A stand-in for Margin's extension copies on the link (docs/PROTOCOL.md), for
// e2e.swift, which runs Margin.app's real end (app/platforms/macos/shell/) against it:
//   node fake-extension.mts
// It does what the host tells it on stdin, one JSON object a line, and says
// what happened on stdout the same way. Several copies (profiles) at once,
// each its own socket (`id`).
//
//   { do: 'wantLink' } → { ev: 'wantLink', nonce } (the host passes it on as
//     the extension handler's notification would);
//   { native: { name, info } } (what the app dispatched into the extension)
//     → { ev: 'link', port } | { ev: 'appUp' } | { ev: 'native', name };
//   { do: 'connect', id, profile, token?, origin?, owner?, windows?, theme?,
//     chunkBytes?, kept? } → a socket to the linked port with the link's
//     token (or `token`) and a Safari extension's Origin (or `origin`):
//     { ev: 'open' | 'welcome' (ok) | 'close' (code, reason) | 'error', id };
//     welcomed, it says hello (version 2, `profile`, as `owner`, default
//     true), sends the state (tests/ui/fixtures.ts smallState, Keep open on)
//     with `windows`, then the theme (`theme`: a built-in theme's id, sent in
//     pieces of `chunkBytes`, default 512 KB) → { ev: 'sent', id, what };
//   { do: 'delta', id, changes, favicons?, skip? } → a delta numbered next
//     (`skip`: one number missed, as a lost message would);
//   { do: 'windows', id, list } → a window list numbered next;
//   { do: 'retitle', id, tabId, title } → a delta of the open tabs with that
//     tab's title changed (how a copy stores tabs: `openTabs`);
//   { do: 'theme', id, theme, chunkBytes?, corrupt?, edit? } → a theme again (`edit`: { manifest?, html?, css? } in place of its own)
//     (`corrupt`: one piece's bytes changed);
//   { do: 'send', id, msg } → msg as is, its epoch filled in;
//   { do: 'mute', id, on } → ticks no longer answered; { do: 'close', id };
//   { do: 'stall', id, ms } → { ev: 'stalled' }: from now on each message read is handled `ms` after it was read, in
//     order (a copy whose event loop runs late: docs/LINK-RESILIENCE.md), while what the host tells it to send
//     (`windows`, `send`) still goes at once; its acks and tocks come late with the rest. `ms: 0` ends it once what's
//     held has run ({ ev: 'drained', id } then: caught up). A `cancel` read while its req is held drops it (never acked or answered) → { ev: 'cancel', id,
//     reqId, started: false }; one already handled → started: true (its reply, if it comes, isn't sent);
//   { do: 'lose', id, n } → { ev: 'losing', id, n } at once; the next `n` reqs handled are left, as a copy that read
//     past them: no ack, no reply → { ev: 'lost', id, reqId, type }.
// As a copy of today's extension: each req is acked before it runs (`ack { id }`), an id seen this epoch runs once
// (running: left, { ev: 'again', answered: false }; answered: its reply again, answered: true), and a tick's `seq` is
// echoed in its tock.
//   { do: 'play', id, play } → connect's `play` changed (below).
// A socket done by hand (node:net), for what a page's WebSocket can't send (a close of 1001, an
// empty close, a TCP end with no close frame, a socket that never says hello):
//   { do: 'rawConnect', id, profile?, upgrade? (default true), hello? (default true) } → a TCP
//     connection to the linked port, the WebSocket handshake with the link's token (unless
//     `upgrade` false), then hello as `profile` (unless `hello` false) → { ev: 'rawUpgraded', id },
//     { ev: 'rawClosed', id };
//   { do: 'rawClose', id, payload } → a close frame with that payload (an array of bytes, maybe
//     empty); { do: 'rawEnd', id } → the TCP connection ended, no close frame.
// Connect's `spaces` replaces the fixture's spaces (and puts its tabs in the first), and `newWindow` (bounds)
// makes it play its window requests as Safari would (ids from 90): closeWindow takes the window out, sends the list
// and says { ev: 'closed', id, windowId }; setWindowState, with connect's `play` ({ enterMs, exitMs, listLagMs, normal }: how long Safari takes to
// enter and leave full screen, how much later the copy's list says so, and a normal window's bounds), refuses past
// `notAfter` and answers `busy` while another windows call for that window is under way, else lands the state after
// its time, says { ev: 'landed', id, windowId, state }, sends the list (`listLagMs` later) and answers { windowId,
// state, landedAt }. Each says { ev: 'req', … } first, as any req.
// Margin.app hosting (e2e-glue.swift): with `newWindow`, newWindow adds a window with those bounds (normal, or
// full screen if asked), sends the list, says { ev: 'made', id, windowId } and answers { windowId, state, bounds };
// hostShow { windowId, itemId, url } answers { tabId, created } (the item's tab kept, ids from 700) and hostClose
// { itemId } { closed }, each said as { ev: 'hostShow' | 'hostClose', id, payload } after its req.
// Private pages (e2e-glue.swift), with connect's `privately` (whether it's let into its browser's private windows; its hello
// says so): privateAccess answers it; privatePage { id, url?, left, … } a window of its own at that place (ids from 900), said
// as { ev: 'privateMade', id, windowId, item, payload }, or { why: 'notAllowed' }; privateAct is said ({ ev: 'privateAct', id,
// payload }) and answered; privatePages closes what isn't kept ({ ev: 'privateLeft', id, windowId }); hostWindows says how
// many there are. { do: 'privateGone', id, item }: that page's window is gone, by the person (its push).
// What the app sends: tick → { ev: 'tick' } and tock (unless muted); req →
// { ev: 'req', msg } and its reply ({ ok: true, result: { type, windowId,
// payload } }); drawn → { ev: 'drawn', id, windowId, on, msg }; resync →
// { ev: 'resync' } and the state again; bye → { ev: 'bye', why }; anything
// else → { ev: 'message', msg }. Every message from the app is checked to be
// under 1 MB ({ ev: 'tooBig' } if not).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { connect as tcpConnect } from 'node:net';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { smallState } from '../../tests/ui/fixtures.ts';
import { toStorage } from '../../extension/shared/stored.ts';
import { readThemePackage } from '../../extension/background/theme-package.ts';
import { builtinThemeCss, builtinThemeHtml } from '../../scripts/build.ts';

// What the host and the app send, and a copy's storage: parsed JSON, read field by field where it's used.
type Msg = Record<string, any>;
type Bounds = { left: number, top: number, width: number, height: number };
type Win = Bounds & { windowId: number, state: string, focused?: boolean, focusedAt?: number };
// A copy on the link (connect).
type Sock = {
  id: string, ws: WebSocket, profile: string, epoch: string, seq: number, muted: boolean, welcomed: boolean, raw: Msg,
  windows: Win[], newWindow: Bounds | null, nextWindow: number,
  play: { enterMs?: number, exitMs?: number, listLagMs?: number, normal?: Bounds },
  calling: Set<number>, send: (m: Msg) => void, snapshot: () => void, hosted?: Map<string, number>, nextTab?: number,
  // `stall`: each message read is held `stallMs` before it's handled (in order); `lose`: that many reqs read and left.
  stallMs: number, held: { m: Msg, due: number }[], drainTimer: ReturnType<typeof setTimeout> | null, lose: number,
  // This epoch's reqs: running, or their reply (sent again for a repeated id); and the ids the app cancelled.
  answered: Map<number, Msg | 'running'>, cancelled: Set<number>,
  privately: boolean | null, privates: Map<string, number>, // (its private pages' windows, by the app's item)
};
// Node's WebSocket (undici's) takes the request's headers; the DOM's type doesn't say so.
type NodeWebSocket = new (url: string, init: { headers: Record<string, string> }) => WebSocket;

// The host gone (it quit): nothing more to say.
process.stdout.on('error', () => process.exit(0));
const say = (event: Msg) => process.stdout.write(JSON.stringify(event) + '\n');
const ORIGIN = 'safari-web-extension://12345678-ABCD-4321-DCBA-0123456789AB';
let nonce: string | null = null;
type Link = { port: number, token: string, key: string };
let link: Link | null = null; // as the app sent it
let kept: Link | null = null; // the one before
const sockets = new Map<string, Sock>(); // id → { ws, epoch, seq, muted, raw }

// The fixture's state as a copy stores it (shared/stored.ts toStorage), with Keep open on.
function storedState(): Msg {
  const s: Msg = smallState();
  s.settings = { ...s.settings, sidebarPinnedOpen: true };
  const keys = Object.keys(s).filter((k) => k !== 'openTabsBy');
  return toStorage(s, keys, { origin: ORIGIN, since: 1, synced: true });
}

const themes = new Map<string, Msg>();
async function themeMessage(id: string) {
  if (!themes.has(id)) {
    const dir = fileURLToPath(new URL(`../../app/shared/ui/themes/${id}/`, import.meta.url));
    // As the extension reads it (background/theme-package.ts ThemeMessage: the files' bytes as base64), from disk: its
    // style sheet as the build ships it (scripts/build.ts builtinThemeCss: minified, as the size limit measures it).
    themes.set(id, await readThemePackage(id, { fetchFile: async (p: string) => new Response(p === 'theme.css' ? builtinThemeCss(id) : p === 'theme.html' ? builtinThemeHtml(id) : readFileSync(dir + p)) }));
  }
  return themes.get(id);
}

// `edit`: changes to the package before it's sent ({ manifest, html, css }: text put in their place;
// a broken theme for the overlay's fallback to Arcadia).
async function sendTheme(s: Sock, id: string, chunkBytes = 512 * 1024, corrupt = false, edit: Msg | null = null) {
  const whole = Buffer.from(JSON.stringify({ ...(await themeMessage(id)), ...(edit ?? {}) }), 'utf8');
  const transfer = createHash('sha256').update(whole).digest('hex');
  const parts = Math.max(1, Math.ceil(whole.length / chunkBytes));
  for (let part = 0; part < parts; part++) {
    let piece = whole.subarray(part * chunkBytes, (part + 1) * chunkBytes);
    if (corrupt && part === parts - 1) { piece = Buffer.from(piece); piece[0] ^= 0xff; }
    s.send({ k: 'theme', id, transfer, part, parts, size: whole.length, data: piece.toString('base64') });
  }
  say({ ev: 'sent', id: s.id, what: 'theme', parts, bytes: whole.length });
}

// The converter's set in `parts`: every collection named in part 0, the items dealt out in turn.

// Margin.app hosting this copy's window (above): an item's tab shown or closed; null: not one of these.
function playHosted(s: Sock, m: Msg) {
  if (m.type !== 'hostShow' && m.type !== 'hostClose') return null;
  s.hosted ??= new Map();
  const item = m.payload?.itemId;
  say({ ev: m.type, id: s.id, payload: m.payload });
  if (m.type === 'hostClose') { const had = s.hosted.delete(item); return { closed: had }; }
  const had = s.hosted.get(item);
  if (had != null) return { tabId: had, created: false };
  s.nextTab = (s.nextTab ?? 700) + 1;
  s.hosted.set(item, s.nextTab);
  return { tabId: s.nextTab, created: true };
}

// A private page's request (above); null: not one of these.
function playPrivate(s: Sock, m: Msg) {
  if (s.privately === null) return null;
  const at = m.payload ?? {};
  switch (m.type) {
    case 'privateAccess':
      return { allowed: s.privately };
    case 'privatePage': {
      if (!s.privately) return { why: 'notAllowed' };
      const windowId = 900 + ++nextPrivate;
      s.privates.set(at.id, windowId);
      say({ ev: 'privateMade', id: s.id, windowId, item: at.id, payload: at });
      return { windowId, tabId: windowId + 1000, left: at.left, top: at.top, width: at.width, height: at.height };
    }
    case 'privateAct':
      say({ ev: 'privateAct', id: s.id, payload: at });
      return { done: s.privates.has(at.id) };
    case 'privatePages': {
      for (const [item, windowId] of s.privates) {
        if (at.keep?.includes(item)) continue;
        s.privates.delete(item);
        say({ ev: 'privateLeft', id: s.id, windowId });
      }
      return { ids: [...s.privates.keys()] };
    }
    case 'hostWindows':
      return { windows: s.windows, others: [], private: s.privates.size };
    default:
      return null;
  }
}
let nextPrivate = 0;

// A window request played as Safari would (above); null: the usual echo. A promise: answered when it settles.
function playWindow(s: Sock, m: Msg) {
  const hosted = playHosted(s, m) ?? playPrivate(s, m);
  if (hosted) return hosted;
  if (!s.newWindow) return null;
  const sendWindows = () => s.send({ k: 'windows', seq: ++s.seq, list: s.windows });
  const windowId = m.payload?.windowId;
  // One windows call per window, never late (background/handoff.ts windowCall).
  const windowCall = ['setWindowState', 'closeWindow'].includes(m.type);
  if (windowCall && typeof m.payload?.notAfter === 'number' && Date.now() > m.payload.notAfter) return { refused: 'late', pastMs: Date.now() - m.payload.notAfter };
  if (windowCall && s.calling.has(windowId)) return { busy: true };
  switch (m.type) {
    case 'newWindow': {
      const id = s.nextWindow++;
      const b = s.newWindow;
      const state = m.payload?.fullscreen ? 'fullscreen' : 'normal';
      s.windows = [...s.windows, { windowId: id, left: b.left, top: b.top, width: b.width, height: b.height, state, focused: true, focusedAt: Date.now() }];
      say({ ev: 'made', id: s.id, windowId: id });
      sendWindows();
      return { windowId: id, state, bounds: b };
    }
    case 'closeWindow':
      s.windows = s.windows.filter((w) => w.windowId !== windowId);
      say({ ev: 'closed', id: s.id, windowId });
      sendWindows();
      return {};
    case 'setWindowState': {
      const w = s.windows.find((x) => x.windowId === windowId);
      const state = m.payload?.state;
      if (!w) return { windowId, state, timedOut: true };
      const same = w.state === state;
      s.calling.add(windowId);
      return new Promise((done) => setTimeout(() => {
        s.calling.delete(windowId);
        // (`s.newWindow!`: played only with one, above.)
        const b = state === 'fullscreen' ? s.newWindow! : (s.play.normal ?? { left: s.newWindow!.left + 100, top: s.newWindow!.top + 80, width: s.newWindow!.width - 200, height: s.newWindow!.height - 160 });
        s.windows = s.windows.map((x) => (x.windowId !== windowId ? (m.payload?.focused ? { ...x, focused: false } : x)
          : { ...x, state, left: b.left, top: b.top, width: b.width, height: b.height, ...(m.payload?.focused ? { focused: true, focusedAt: Date.now() } : {}) }));
        say({ ev: 'landed', id: s.id, windowId, state });
        if (s.play.listLagMs) setTimeout(sendWindows, s.play.listLagMs); else sendWindows();
        done({ windowId, state, landedAt: Date.now() });
      }, same ? 0 : (state === 'fullscreen' ? s.play.enterMs ?? 300 : s.play.exitMs ?? 100)));
    }
    default:
      return null;
  }
}
function connect({ id, profile = 'P1', token, origin = ORIGIN, owner = true, windows = [], theme = 'arcadia', chunkBytes, kept: old = false, spaces = null, newWindow = null, instanceId = null, play = {}, nextWindow = 90, privately = null }: Msg) {
  const to = (old ? kept : link)!; // (connect: once linked)
  const ws = new (WebSocket as unknown as NodeWebSocket)(`ws://127.0.0.1:${to.port}/?t=${encodeURIComponent(token ?? to.token)}`, { headers: { Origin: origin } });
  const raw = storedState();
  if (spaces) {
    raw.spaces = spaces;
    const open = structuredClone(raw.openTabs);
    open.tabSpace = Object.fromEntries(Object.keys(open.tabSpace ?? {}).map((t: string) => [t, spaces[0].id]));
    open.activeSpaceByWindow = Object.fromEntries(Object.keys(open.activeSpaceByWindow ?? {}).map((w) => [w, spaces[0].id]));
    raw.openTabs = open;
  }
  // (Its `send` and `snapshot`: just below.)
  const s = ({ id, ws, profile, epoch: randomUUID(), seq: 0, muted: false, welcomed: false, raw, windows, newWindow, nextWindow, play, calling: new Set(), stallMs: 0, held: [], drainTimer: null, lose: 0, answered: new Map(), cancelled: new Set(), privately, privates: new Map(), send: () => {}, snapshot: () => {} }) as Sock;
  sockets.set(id, s);
  s.send = (m: Msg) => ws.send(JSON.stringify({ epoch: s.epoch, ...m }));
  const snapshot = (s.snapshot = () => s.send({ k: 'snapshot', seq: ++s.seq, state: s.raw, windows: s.windows }));
  ws.onopen = () => say({ ev: 'open', id });
  ws.onerror = () => say({ ev: 'error', id });
  ws.onclose = (e) => say({ ev: 'close', id, code: e.code, reason: e.reason });
  ws.onmessage = (e) => {
    const text = String(e.data);
    if (Buffer.byteLength(text) > 1_000_000) say({ ev: 'tooBig', id, bytes: Buffer.byteLength(text) });
    const m = JSON.parse(text);
    if (!s.welcomed) {
      s.welcomed = true;
      const ok = m.k === 'welcome' && m.v === 2 && m.key === to.key;
      say({ ev: 'welcome', id, ok });
      if (!ok) return ws.close();
      s.send({ k: 'hello', v: 2, profile, browser: 'safari', origin: ORIGIN, since: 1, ext: '2.0.0', owner, instanceId: instanceId ?? `fake-${id}`, ...(privately === null ? {} : { privateAccess: privately }) }); // (`instanceId`: the same copy linking again)
      if (!owner) return;
      snapshot();
      say({ ev: 'sent', id, what: 'snapshot' });
      if (theme) void sendTheme(s, theme, chunkBytes);
      return;
    }
    // A cancel read while its req is still held (stalled): that req is dropped, never acked or answered (as the copy's
    // queue is read first after a pause, docs/LINK-RESILIENCE.md §1 rules 12 and 14).
    if (m.k === 'cancel') {
      const at = s.held.findIndex((h) => h.m.k === 'req' && h.m.id === m.id);
      if (at >= 0) s.held.splice(at, 1);
      s.cancelled.add(m.id);
      return say({ ev: 'cancel', id, reqId: m.id, started: at < 0 });
    }
    if (s.stallMs > 0 || s.held.length) {
      s.held.push({ m, due: Date.now() + s.stallMs });
      return drain(s);
    }
    handle(s, m);
  };
}

// The held messages whose time has come, in the order they were read; the timer set for the next.
function drain(s: Sock) {
  clearTimeout(s.drainTimer ?? undefined);
  s.drainTimer = null;
  const had = s.held.length > 0;
  while (s.held.length && s.held[0].due <= Date.now()) handle(s, s.held.shift()!.m);
  if (s.held.length) s.drainTimer = setTimeout(() => drain(s), Math.max(0, s.held[0].due - Date.now()));
  else if (had && s.stallMs === 0) say({ ev: 'drained', id: s.id }); // (caught up: nothing held, no longer stalled)
}

// One message from the app, handled (after its hold, when stalled).
function handle(s: Sock, m: Msg) {
  const id = s.id;
  {
    switch (m.k) {
      case 'tick':
        say({ ev: 'tick', id, seq: m.seq ?? null });
        if (!s.muted) s.send({ k: 'tock', at: Date.now(), ...(Number.isInteger(m.seq) ? { seq: m.seq } : {}) });
        return;
      case 'req': {
        // `lose`: read and left, as a copy that read past it would (no ack, no reply).
        if (s.lose > 0) {
          s.lose--;
          return say({ ev: 'lost', id, reqId: m.id, type: m.type });
        }
        // Acked as it's read, before it runs (a stalled copy's ack comes late with it); an id seen this epoch runs once.
        s.send({ k: 'ack', id: m.id });
        if (s.cancelled.has(m.id)) return;
        const seen = s.answered.get(m.id);
        if (seen) { say({ ev: 'again', id, reqId: m.id, answered: seen !== 'running' }); if (seen !== 'running') s.send(seen); return; }
        s.answered.set(m.id, 'running');
        say({ ev: 'req', id, msg: m });
        const played = m.epoch === s.epoch ? playWindow(s, m) : null;
        const reply = (result: unknown) => {
          const r = { k: 'reply', id: m.id, ok: m.epoch === s.epoch, result: result ?? { type: m.type, windowId: m.windowId, payload: m.payload } };
          s.answered.set(m.id, r);
          if (!s.cancelled.has(m.id)) s.send(r);
        };
        if (played instanceof Promise) return void played.then(reply);
        return reply(played);
      }
      case 'drawn':
        return say({ ev: 'drawn', id, windowId: m.windowId, on: m.on, msg: m });
      case 'resync':
        say({ ev: 'resync', id });
        return s.snapshot();
      case 'bye':
        return say({ ev: 'bye', id, why: m.why });
      default:
        return say({ ev: 'message', id, msg: m });
    }
  }
}

// A client's frame (masked, as every client's must be).
function clientFrame(opcode: number, payload: Buffer | number[]) {
  const body = Buffer.from(payload);
  const mask = randomBytes(4);
  const head = body.length < 126 ? Buffer.from([0x80 | opcode, 0x80 | body.length]) : Buffer.from([0x80 | opcode, 0x80 | 126, body.length >> 8, body.length & 255]);
  const masked = Buffer.from(body.map((b, i) => b ^ mask[i & 3]));
  return Buffer.concat([head, mask, masked]);
}
const raws = new Map(); // id → net.Socket
function rawConnect({ id, profile = 'PR', upgrade = true, hello = true }: Msg) {
  const sock = tcpConnect(link!.port, '127.0.0.1'); // (\`link!\`: rawConnect comes once linked)
  raws.set(id, sock);
  let head = Buffer.alloc(0);
  let upgraded = false;
  sock.on('connect', () => {
    if (!upgrade) return;
    sock.write(`GET /?t=${encodeURIComponent(link!.token)} HTTP/1.1\r\nHost: 127.0.0.1:${link!.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\nOrigin: ${ORIGIN}\r\n\r\n`);
  });
  sock.on('data', (chunk: Buffer) => {
    if (upgraded) return; // (the app's welcome and ticks: not read)
    head = Buffer.concat([head, chunk]);
    if (head.indexOf('\r\n\r\n') < 0) return;
    upgraded = true;
    say({ ev: 'rawUpgraded', id });
    if (hello) sock.write(clientFrame(1, Buffer.from(JSON.stringify({ k: 'hello', v: 2, epoch: randomUUID(), profile, browser: 'safari', origin: ORIGIN, since: 1, ext: '2.0.0', owner: true, instanceId: `raw-${id}` }))));
  });
  sock.on('close', () => say({ ev: 'rawClosed', id }));
  sock.on('error', () => {});
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const c = JSON.parse(line);
  if (c.native) {
    const { name, info } = c.native;
    if (name === 'link' && info.nonce === nonce) {
      if (link && link.token !== info.token) kept = link;
      link = { port: info.port, token: info.token, key: info.key };
      return say({ ev: 'link', port: info.port, v: info.v });
    }
    if (name === 'appUp') return say({ ev: 'appUp' });
    return say({ ev: 'native', name });
  }
  const s = sockets.get(c.id)!; // (none for the commands that make one, which don't read it)
  switch (c.do) {
    case 'wantLink':
      nonce = randomUUID();
      return say({ ev: 'wantLink', nonce });
    case 'connect':
      return connect(c);
    case 'delta': {
      for (const [key, change] of Object.entries<Msg>(c.changes ?? {})) {
        if ('newValue' in change) s.raw[key] = change.newValue; else delete s.raw[key];
      }
      s.seq += c.skip ? 2 : 1;
      s.send({ k: 'delta', seq: s.seq, changes: c.changes ?? {}, ...(c.favicons ? { favicons: c.favicons } : {}) });
      return say({ ev: 'sent', id: c.id, what: 'delta', seq: s.seq });
    }
    case 'retitle': {
      const open = structuredClone(s.raw.openTabs);
      open.tabs[c.tabId].title = c.title;
      s.raw.openTabs = open;
      s.send({ k: 'delta', seq: ++s.seq, changes: { openTabs: { newValue: open } } });
      return say({ ev: 'sent', id: c.id, what: 'delta', seq: s.seq });
    }
    case 'windows':
      s.windows = c.list;
      s.send({ k: 'windows', seq: ++s.seq, list: c.list });
      return say({ ev: 'sent', id: c.id, what: 'windows', seq: s.seq });
    case 'theme':
      return void sendTheme(s, c.theme, c.chunkBytes, c.corrupt, c.edit);
    case 'send':
      s.send(c.msg);
      return say({ ev: 'sent', id: c.id, what: c.msg.k });
    case 'mute':
      s.muted = c.on;
      return;
    case 'stall':
      s.stallMs = Math.max(0, Number(c.ms) || 0);
      say({ ev: 'stalled', id: c.id, ms: s.stallMs });
      if (s.stallMs === 0 && !s.held.length) say({ ev: 'drained', id: c.id });
      return;
    case 'lose':
      s.lose = Math.max(0, Number(c.n) || 0);
      // (Said, so a test asks only once it's in force: the command and the request come on two channels, and a slow
      // Mac's request came first, 2026-12-03 CI.)
      return say({ ev: 'losing', id: c.id, n: s.lose });
    case 'play':
      s.play = { ...s.play, ...c.play };
      return;
    case 'privateGone':
      s.privates.delete(c.item);
      return s.send({ k: 'push', windowId: null, msg: { type: 'privateGone', id: c.item } });
    case 'close':
      s.ws.close();
      return;
    case 'rawConnect':
      return rawConnect(c);
    case 'rawClose':
      raws.get(c.id)?.write(clientFrame(8, c.payload ?? []));
      return;
    case 'rawEnd':
      raws.get(c.id)?.end();
      return;
    default:
      return say({ ev: 'unknown', c });
  }
});
say({ ev: 'ready' });
