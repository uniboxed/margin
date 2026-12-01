// What Margin's page holds (the memory pass, 2026-12-01): its own page (dist/app/overlay.html) in headless Chromium at
// the Mac's window (1512 × 982 points, 2× pixels), with a stand-in for Margin.app's bridge: a hello in Margin's own
// window, a library the size of a real one (6 spaces, 240 pins, 36 folders, 360 kept tabs, 900 archived, 240 site
// icons), 93 installed apps with their icons, every space with a background (`--no-backgrounds`: none). For each state
// (at rest, Settings open, Settings closed, mid-switch with the loader up and fading, after the switches) it reports:
// - every compositing layer that paints: its element, size, why Chromium made it, and its bytes as a full store
//   (width × height × 4 bytes × 2² pixels; Chromium tiles big layers, so a tall scroller's figure is an upper bound);
// - the elements WebKit is likely to give a layer (`candidates`: big, fixed, animated, filtered, will-change, hidden
//   with opacity or visibility only), read from computed styles, which don't depend on the engine;
// - the JS heap, the DOM (shadow roots too), and the renderer process's private memory (Linux).
//
//   node tools/memory-probe/probe.mts [--theme <id>] [--switches 20] [--json out.json] [--shots dir] [--heap out.heapsnapshot]
//     [--alloc] [--no-backgrounds] [--small-library] [--no-apps] [--no-window] [--dist dist/x] [--no-build]
//
// Headless Chromium on Linux isn't the Mac's WebKit: its layers are its own compositor's choices (and its squashing), so
// they say which elements are composited and how big, not the Mac's bytes; the Mac's numbers are `footprint`'s, on the
// real app. Playwright's WebKit, where it's installed, could run the same page, but the layer tree isn't readable there.
import { createRequire } from 'node:module';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';
import { buildApp, themePackage } from '../../scripts/build.ts';
import { toStorage } from '../../extension/shared/stored.ts';
import { pngIcon } from '../../tests/theme/view-model.ts';
import type { CDPSession } from 'playwright';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright') as typeof import('playwright');

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name: string) => args.includes(name);
const root = fileURLToPath(new URL('../../', import.meta.url));
const dist = join(root, opt('--dist') ?? 'dist/probe-app');
const themeId = opt('--theme') ?? 'arcadia';
const SWITCHES = Number(opt('--switches') ?? 20);
const POLICY = /static let policy = "([^"]+)"/.exec(readFileSync(join(root, 'app/platforms/macos/shell/OverlayWebView.swift'), 'utf8'))?.[1] ?? '';

// ---- a library the size of a real one ----
const W = 1;
const COLORS = ['#6c5ce7', '#0984e3', '#00b894', '#e17055', '#fdcb6e', '#d63031'];
function library() {
  const backgrounds = !flag('--no-backgrounds');
  const spaces = COLORS.map((color, i) => ({
    id: `s${i}`, name: `Space ${i + 1}`, emoji: '🌿', color,
    ...(backgrounds ? { background: { colors: [color], wheel: 'analogous', intensity: 0.6, texture: 'grain', amount: 0.3, appearance: 'auto' } } : {}),
  }));
  const hosts = Array.from({ length: 240 }, (_, i) => `site${i}.example`);
  const favicons: Record<string, unknown> = {};
  hosts.forEach((h, i) => { favicons[`https://${h}`] = { data: pngIcon([(i * 37) % 255, (i * 91) % 255, (i * 53) % 255]), href: `https://${h}/favicon.ico`, at: 1 }; });
  const folders: unknown[] = [], pins: unknown[] = [], archive: unknown[] = [];
  const keptTabs: Record<string, { id: string, spaceId: string } & Record<string, unknown>> = {};
  let n = 0;
  const host = () => hosts[n++ % hosts.length];
  if (!flag('--small-library')) {
    for (const s of spaces) {
      for (let f = 0; f < 6; f++) folders.push({ id: `${s.id}-f${f}`, spaceId: s.id, name: `Folder ${f}`, open: f < 2, pos: f });
      for (let p = 0; p < 40; p++) { const h = host(); pins.push({ id: `${s.id}-p${p}`, spaceId: s.id, url: `https://${h}/page/${p}`, title: `Pinned page ${p} on ${h}`, folderId: p < 24 ? `${s.id}-f${p % 6}` : undefined, pos: p }); }
      for (let k = 0; k < 60; k++) { const h = host(); const id = `t-${s.id}-${k}`; keptTabs[id] = { id, url: `https://${h}/read/${k}`, title: `A kept page ${k} about something on ${h}`, favIconUrl: '', spaceId: s.id, order: k, lastActive: 1000 + k, keptAt: 1, why: 'window' }; }
      for (let a = 0; a < 150; a++) { const h = host(); archive.push({ id: `${s.id}-a${a}`, url: `https://${h}/old/${a}`, title: `An archived page ${a} from ${h}`, spaceId: s.id, favIconUrl: '', closedAt: 500 + a }); }
    }
  }
  const tabs: Record<number, unknown> = {}, tabSpace: Record<number, string> = {};
  for (let t = 0; t < 12; t++) { const id = 100 + t; tabs[id] = { id, windowId: W, index: t, url: `https://${hosts[t]}/open/${t}`, title: `Open page ${t} on ${hosts[t]}`, favIconUrl: '', active: t === 0, lastActive: 2000 + t, mid: `t-open-${t}` }; tabSpace[id] = 's0'; }
  const state = {
    spaces, pins, folders, archive, keptTabs, tabs, tabSpace, favicons,
    activeSpaceByWindow: { [W]: 's0' }, favorites: [], splits: [], airTraffic: [],
    settings: { sidebarPinnedOpen: true, theme: themeId, themes: {} },
  };
  return { state, stored: toStorage(state as never, Object.keys(state), { origin: 'margin-app', since: 1, synced: true }) };
}

// 93 installed apps, each with an icon as a PNG data URL (AppCatalog.swift's are 64 px; these are 16 px, so the page's
// share of them here is a lower bound).
const apps = () => Array.from({ length: 93 }, (_, i) => ({ bundleId: `com.example.app${i}`, name: `App ${i}`, path: `/Applications/App ${i}.app`, icon: pngIcon([(i * 23) % 255, (i * 71) % 255, (i * 13) % 255]) }));

const lib = library();
const hello = () => ({
  windowId: W, profile: '', browser: 'safari', mode: 'fullscreen', host: 'app-window',
  platform: { browser: 'safari', os: 'mac', app: true },
  state: lib.stored, windows: [{ windowId: W, state: 'fullscreen', focused: true }],
  themes: [], apps: flag('--no-apps') ? [] : apps(), pageHosted: true, pageSlides: false, layoutText: true, saidText: false,
  marginPage: null, pageMinWidth: null, pageState: 'ready', pageOpening: null, pageOpeningBundleId: null,
  theme: themeId === 'arcadia' ? null : themePackage(themeId),
});

// ---- what's measured ----
type Layer = { layerId: string, backendNodeId?: number, width: number, height: number, drawsContent: boolean };

// The renderer's private memory (Linux: /proc's private pages of the biggest renderer this browser runs), in MB.
async function rendererMemory(browserCdp: CDPSession): Promise<number | null> {
  if (process.platform !== 'linux') return null;
  try {
    const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo') as { processInfo: { type: string, id: number }[] };
    let best = 0;
    for (const p of processInfo.filter((x) => x.type === 'renderer')) {
      try {
        const roll = readFileSync(`/proc/${p.id}/smaps_rollup`, 'utf8');
        best = Math.max(best, ['Private_Dirty', 'Private_Clean'].reduce((s, k) => s + Number(new RegExp(`${k}:\\s+(\\d+)`).exec(roll)?.[1] ?? 0), 0));
      } catch { /* gone */ }
    }
    return +(best / 1024).toFixed(1);
  } catch { return null; }
}

// The elements a compositor is likely to give a layer (in the page: computed styles), and the big ones.
function candidates() {
  const W = innerWidth, H = innerHeight, out: { el: string, box: number[], area: number, why: string }[] = [];
  const label = (el: Element) => `${el.localName}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].slice(0, 3).join('.')}` : ''}`;
  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      const r = el.getBoundingClientRect();
      const area = (r.width * r.height) / (W * H);
      const why: string[] = [];
      if (cs.willChange !== 'auto') why.push(`will-change:${cs.willChange}`);
      if (cs.transform !== 'none') why.push('transform');
      if (cs.filter !== 'none') why.push('filter');
      if (cs.backdropFilter && cs.backdropFilter !== 'none') why.push('backdrop-filter');
      if (cs.position === 'fixed') why.push('fixed');
      if (Number(cs.opacity) === 0) why.push('opacity 0');
      else if (Number(cs.opacity) < 1) why.push(`opacity ${cs.opacity}`);
      if (cs.visibility === 'hidden') why.push('visibility hidden');
      if (cs.mixBlendMode !== 'normal') why.push('blend');
      if (cs.clipPath !== 'none') why.push('clip-path');
      const running = el.getAnimations().filter((a) => a.playState === 'running').length;
      if (running) why.push(`${running} running`);
      if (area >= 0.2 || (why.length && area >= 0.02) || running) out.push({ el: label(el), box: [r.x, r.y, r.width, r.height].map(Math.round), area: +area.toFixed(2), why: why.join(', ') });
    }
  };
  walk(document);
  return out;
}

async function main() {
  if (!existsSync(dist) || !flag('--no-build')) buildApp(dist);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--js-flags=--expose-gc'] });
  const context = await browser.newContext({ viewport: { width: 1512, height: 982 }, deviceScaleFactor: 2 });
  await context.route('http://margin.test/**', (route) => {
    const file = join(dist, new URL(route.request().url()).pathname.slice(1) || 'overlay.html');
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' });
    const type = ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' } as Record<string, string>)[extname(file)] ?? 'application/octet-stream';
    return route.fulfill({ status: 200, headers: { 'Content-Type': type, 'Content-Security-Policy': POLICY, 'Cache-Control': 'no-store' }, body: readFileSync(file) });
  });
  const browserCdp = await browser.newBrowserCDPSession();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (c) => { if (c.type() === 'error') errors.push(c.text()); });
  let ready = false;
  await page.exposeBinding('__marginPost', (_src, body: { op?: string }) => {
    if (body?.op === 'hello') { if (flag('--no-window')) { ready = true; return 'null'; } return JSON.stringify(hello()); }
    if (body?.op === 'ready') ready = true;
    if (body?.op === 'send') return JSON.stringify({ ok: true, result: null });
    return null;
  });
  await page.addInitScript(() => { (window as any).webkit = { messageHandlers: { margin: { postMessage: (b: unknown) => (window as any).__marginPost(b) } } }; });
  await page.goto('http://margin.test/overlay.html');
  const t0 = Date.now();
  while (!ready && Date.now() - t0 < 15000) await page.waitForTimeout(50);
  if (!ready) throw new Error(`the page never said ready: ${errors.join(' | ')}`);
  // (A session after the navigation: a new origin is a new renderer, whose domains start off.)
  const cdp = await context.newCDPSession(page);
  let layers: Layer[] = [];
  cdp.on('LayerTree.layerTreeDidChange', (e: { layers?: Layer[] }) => { if (e.layers) layers = e.layers; });
  await cdp.send('LayerTree.enable');
  await cdp.send('DOM.enable');
  await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  await cdp.send('Performance.enable');
  const push = (msg: unknown) => page.evaluate((json) => (window as any).marginApp.receive(json), JSON.stringify(msg));
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const settle = async (ms = 1200) => { await page.waitForTimeout(ms); await frames(); };
  // The hosted window's box (the hole), as the app says it.
  await push({ type: 'hostedFrame', rect: { x: 280, y: 10, width: 1222, height: 962 } });
  await settle(1500);

  const describe = async (backendNodeId?: number) => {
    if (!backendNodeId) return '';
    try {
      const { node } = await cdp.send('DOM.describeNode', { backendNodeId }) as { node: { localName: string, nodeName: string, attributes?: string[] } };
      const attrs = node.attributes ?? [];
      const get = (k: string) => { const i = attrs.indexOf(k); return i >= 0 ? attrs[i + 1] : ''; };
      return `${node.localName || node.nodeName}${get('id') ? `#${get('id')}` : ''}${get('class') ? `.${get('class').trim().split(/\s+/).slice(0, 3).join('.')}` : ''}`;
    } catch { return ''; }
  };
  const snap = async (label: string, { quick = false } = {}) => {
    if (!quick) { await page.evaluate(() => (window as any).gc?.()); await page.waitForTimeout(300); await frames(); }
    const metrics = Object.fromEntries(((await cdp.send('Performance.getMetrics')) as { metrics: { name: string, value: number }[] }).metrics.map((m) => [m.name, m.value]));
    const heap = await cdp.send('Runtime.getHeapUsage') as { usedSize: number };
    const dom = await page.evaluate(() => {
      let nodes = 0, shadows = 0;
      const walk = (root: Node) => { const it = document.createTreeWalker(root, NodeFilter.SHOW_ALL); for (let n: Node | null = it.currentNode; n; n = it.nextNode()) { nodes++; const sr = (n as Element).shadowRoot; if (sr) { shadows++; walk(sr); } } };
      walk(document);
      return { nodes, shadows };
    });
    const painting = [];
    for (const l of layers.filter((x) => x.drawsContent)) {
      let reasons: string[] = [];
      try { reasons = ((await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })) as { compositingReasonIds?: string[] }).compositingReasonIds ?? []; } catch { /* gone */ }
      painting.push({ node: await describe(l.backendNodeId), size: `${Math.round(l.width)}x${Math.round(l.height)}`, bytes: Math.round(l.width * l.height * 16), reasons: reasons.join(',') });
    }
    painting.sort((a, b) => b.bytes - a.bytes);
    if (opt('--shots')) { mkdirSync(opt('--shots')!, { recursive: true }); await page.screenshot({ path: join(opt('--shots')!, `${label}.png`) }); }
    return {
      label,
      layers: layers.length, painting: painting.length,
      layerMB: +(painting.reduce((s, l) => s + l.bytes, 0) / 1048576).toFixed(1),
      rendererPrivateMB: await rendererMemory(browserCdp),
      jsHeapMB: +(heap.usedSize / 1048576).toFixed(2),
      domNodes: dom.nodes, shadowRoots: dom.shadows, layoutObjects: metrics.LayoutObjects, listeners: metrics.JSEventListeners,
      top: painting.filter((l) => l.bytes >= 1048576 / 4).map((l) => ({ node: l.node, size: l.size, mb: +(l.bytes / 1048576).toFixed(1), reasons: l.reasons })),
      candidates: await page.evaluate(candidates),
    };
  };

  const results: unknown[] = [];
  results.push(await snap('rest'));
  if (opt('--heap')) {
    const chunks: string[] = [];
    cdp.on('HeapProfiler.addHeapSnapshotChunk', (e: { chunk: string }) => chunks.push(e.chunk));
    await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
    writeFileSync(opt('--heap')!, chunks.join(''));
  }
  if (!flag('--no-window')) {
    await push({ type: 'pageHosted', on: false });
    await push({ type: 'marginPage', page: 'settings' });
    await settle();
    results.push(await snap('settings-open'));
    await push({ type: 'marginPage', page: null });
    await push({ type: 'pageHosted', on: true });
    await settle();
    results.push(await snap('settings-closed'));
    // Switches: each kept tab of the first space in front in turn, its page loading (the loader up), then ready (the
    // loader fading out). The first one's two moments measured as they are (no collection, no wait).
    const ids = Object.keys(lib.state.keptTabs).filter((k) => lib.state.keptTabs[k].spaceId === 's0');
    // (`--alloc`: what the switches allocate, collected or not, by the function that allocated it.)
    if (flag('--alloc')) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    for (let i = 0; i < SWITCHES; i++) {
      await page.evaluate((id) => (window as any).marginApp.devDispatch('tab.activate', id), ids[i % ids.length]);
      await push({ type: 'pageState', state: 'loading', label: `Page ${i}` });
      if (i === 0) { await frames(); results.push(await snap('switch-loading', { quick: true })); } else await page.waitForTimeout(60);
      await push({ type: 'pageState', state: 'ready' });
      if (i === 0) { await frames(); results.push(await snap('switch-fading', { quick: true })); }
      await page.waitForTimeout(150);
    }
    if (flag('--alloc')) {
      type Node = { callFrame: { functionName: string, url: string, lineNumber: number, columnNumber: number }, selfSize: number, children: Node[] };
      const { profile } = await cdp.send('HeapProfiler.stopSampling') as { profile: { head: Node } };
      const by = new Map<string, number>();
      let total = 0;
      const walk = (n: Node, stack: string[]) => {
        const name = `${n.callFrame.functionName || '(anonymous)'}:${n.callFrame.columnNumber}`;
        const here = [...stack, name];
        if (n.selfSize) { total += n.selfSize; const key = here.slice(-3).join(' < '); by.set(key, (by.get(key) ?? 0) + n.selfSize); }
        for (const c of n.children) walk(c, here);
      };
      walk(profile.head, []);
      results.push({ label: 'allocated-by-switches', totalMB: +(total / 1048576).toFixed(1), perSwitchMB: +(total / 1048576 / SWITCHES).toFixed(2),
        top: [...by].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => ({ mb: +(v / 1048576).toFixed(2), at: k })) });
    }
    await settle();
    results.push(await snap(`after-${SWITCHES}-switches`));
  }
  results.push({ errors: errors.slice(0, 10) });
  const json = JSON.stringify(results, null, 1);
  if (opt('--json')) writeFileSync(opt('--json')!, json);
  console.log(json);
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
