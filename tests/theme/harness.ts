// The browser side of the theme tests and the benchmark, bundled into one
// script (tests/theme/package.ts harnessScript) and added to a blank page.
// Node drives it with page.evaluate through `window.T`.
import { sanitizeCss } from '../../app/shared/ui/sanitize.ts';
import { buildTemplate, View } from '../../app/shared/ui/render.ts';
import { loadTheme, sanitizeTheme } from '../../app/shared/ui/theme-loader.ts';
import { createRuntime } from '../../app/shared/ui/runtime.ts';
import { swipeTimes, wheelPhases } from '../../app/shared/ui/behaviors/swipe.ts';
import { createMockHost } from './mock-host.ts';
import { themeGround } from '../../app/shared/ui/theme-grounds.ts';
import { artAt, artOf, artSvg, drawArt, type ArtOf } from '../../app/shared/ui/ground-art.ts';
import { isSideGround } from '../../app/shared/ui/empty.ts';
import { chromeRects, cornerFill, hitRects, sidebarFixed } from '../../app/shared/ui/host-app.ts';
import { BEHAVIOR_ONLY, checkAction, contextFromState, type ActionContext } from '../../app/shared/ui/actions.ts';
import { MockState, pngIcon } from './view-model.ts';
import { auditDom } from './audit.ts';
import { HTML_PAYLOADS, CSS_PAYLOADS, CSS_TARGET, EVIL_VM, wrap } from './payloads.ts';
import type { LoadedTheme, ThemePackage } from '../../app/shared/ui/theme-loader.ts';
import type { Layout } from '../../app/shared/ui/render.ts';
import type { CleanNode } from '../../app/shared/ui/sanitize.ts';
import type { UiState, ViewModel } from '../../app/shared/ui/view-model.ts';
import type { MockTab } from './view-model.ts';
import { MAC_DRAWN, PAGE_BROWSERS } from '../support/app-platform.ts';

// A theme package as Node hands it over (tests/theme/package.ts themeForPage): its files in base64.
type PagePackage = Omit<ThemePackage, 'files'> & { files: Record<string, string> };
// Where a view draws: a shadow root, or the document itself.
type Target = ShadowRoot | Document;
type Handle = { view: View, mock: MockState, el: HTMLElement | null, target: Target };
type Runtime = ReturnType<typeof createRuntime>;
type MockHost = ReturnType<typeof createMockHost>;
type ThemeResult = Awaited<ReturnType<typeof loadTheme>>; // loaded, or not (ok: false)
// MockState's updates, by name (Node names them).
type MockOp = { [K in keyof MockState]: MockState[K] extends Function ? K : never }[keyof MockState];
type Marked = HTMLElement & { __mark?: unknown };

// A theme's clicks on a bare view (no runtime): checked as the runtime checks a theme's (ui/runtime.ts dispatch:
// BEHAVIOR_ONLY refused, then checkAction), the good ones handed to `run`, the refused ones to `log`.
function createDispatcher({ context, run, log }: { context: () => ActionContext, run: (name: string, arg: unknown) => void, log: (entry: { name: string, arg: unknown, reason: string }) => void }) {
  return function dispatch(name: string, arg: unknown) {
    const verdict = BEHAVIOR_ONLY.has(name) ? { ok: false, reason: `${name}: only Margin's behaviors and menus run it` } : checkAction(name, arg, context());
    if (!verdict.ok) { log({ name: String(name), arg, reason: (verdict as { reason: string }).reason }); return false; }
    run(name, arg);
    return true;
  };
}

// The page's window, with what the harness puts on it.
type HarnessWindow = Window & typeof globalThis & {
  __tripped: string[], __trip: (name: unknown) => void, __neo?: Handle, __rt?: typeof rt, T?: typeof T,
};
const w = window as HarnessWindow;

// The tripwire: every payload that runs calls one of these.
w.__tripped = [];
w.__trip = (name) => { w.__tripped.push(String(name)); };
w.alert = (m) => { w.__tripped.push(`alert:${m}`); };

const decode = (b64: string) => { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const unpack = (pkg: PagePackage): ThemePackage => ({ ...pkg, files: Object.fromEntries(Object.entries(pkg.files).map(([k, v]) => [k, decode(v)])) });
// A built-in theme's package read as the extension reads it (background/theme-package.ts readThemePackage, tested in
// tests/ui-theme.test.ts; not loaded here, the theme suite stays off the background): theme.json, the template and the
// stylesheet, then only the files theme.json names, by plain paths in the package.
const PACKAGE_PATH = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
async function readBuiltin(id: string, readFile: (path: string) => Promise<string | Uint8Array>): Promise<ThemePackage> {
  const asText = async (path: string) => { const v = await readFile(path); return typeof v === 'string' ? v : new TextDecoder().decode(v); };
  const [manifest, html, css] = await Promise.all(['theme.json', 'theme.html', 'theme.css'].map(asText));
  let raw: any = null;
  try { raw = JSON.parse(manifest); } catch {}
  const named = [...(Array.isArray(raw?.fonts) ? raw.fonts.map((f: { file?: unknown } | null) => f?.file) : []), ...(Array.isArray(raw?.images) ? raw.images : [])];
  const paths = [...new Set(named.filter((p) => typeof p === 'string' && PACKAGE_PATH.test(p) && !p.split('/').some((seg: string) => /^\.+$/.test(seg))))] as string[];
  const files: Record<string, Uint8Array> = {};
  await Promise.all(paths.map(async (path) => { const v = await readFile(path); files[path] = typeof v === 'string' ? new TextEncoder().encode(v) : v; }));
  return { manifest, html, css, files };
}

// A container: a shadow root on a fixed-size host, or the document itself.
function host(width: number, height: number) {
  const el = document.createElement('div');
  el.className = 'margin-host';
  el.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;display:block`;
  document.body.appendChild(el);
  return el;
}

const state: { theme: ThemeResult | null, views: Handle[], log: Layout[], actions: [string, unknown][], refused: { name: string, arg: unknown, reason: string }[] } = { theme: null, views: [], log: [], actions: [], refused: [] };

const T = {
  async loadExample(pkg: PagePackage) {
    const theme = await loadTheme(unpack(pkg));
    state.theme = theme;
    return {
      ok: theme.ok,
      removed: theme.report.removed,
      errors: theme.report.errors,
      fonts: ['Press Start 2P', 'Pixelify Sans'].map((f) => document.fonts.check(`16px "${f}"`)),
    };
  },

  // Renders the theme kit's example with the mock view model, in a shadow root (or the
  // document), and keeps the view for the steps below.
  mountExample({ width = 1440, height = 900, container = 'shadow', closed = false } = {}) {
    const mock = new MockState();
    let target: Target;
    let el: HTMLElement | null = null;
    if (container === 'document') {
      document.documentElement.style.cssText = 'margin:0;height:100%';
      document.body.style.cssText = `margin:0;width:${width}px;height:${height}px`;
      target = document;
    } else {
      el = host(width, height);
      target = el.attachShadow({ mode: closed ? 'closed' : 'open' });
    }
    const dispatch = createDispatcher({
      context: () => contextFromState(mock.state),
      run: (name, arg) => state.actions.push([name, arg]),
      log: (entry) => state.refused.push(entry),
    });
    // (loadExample first, with a package that loads)
    const view = new View(target, (state.theme as LoadedTheme).template, {
      sheets: [(state.theme as LoadedTheme).sheet],
      onAction: (name, arg) => dispatch(name, arg),
      onLayout: (layout) => state.log.push(layout),
    });
    view.update(mock.vm);
    const handle = { view, mock, el, target };
    state.views.push(handle);
    w.__neo = handle;
    return state.views.length - 1;
  },

  unmountAll() {
    for (const { view, el } of state.views) { view.destroy(); el?.remove(); }
    state.views = [];
    document.documentElement.style.cssText = '';
    document.body.style.cssText = '';
  },

  layout(i = state.views.length - 1) { return state.views[i].view.measure(); },
  layoutLog() { return state.log.slice(); },
  actions() { return { ran: state.actions.slice(), refused: state.refused.slice() }; },

  // Runs one update on the last view and reports every DOM mutation it made.
  mutate(op: MockOp, ...args: unknown[]) {
    const { view, mock, target } = state.views[state.views.length - 1];
    const root = target.nodeType === 9 ? (target as Document).body : target;
    const mo = new MutationObserver(() => {});
    mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    view.update((mock[op] as (...a: unknown[]) => unknown)(...args));
    const records = mo.takeRecords();
    mo.disconnect();
    const out = { text: 0, attributes: [] as (string | null)[], added: 0, removed: 0, moved: 0 };
    const added = new Set<Node>();
    const removed = new Set<Node>();
    for (const r of records) {
      if (r.type === 'characterData') out.text++;
      else if (r.type === 'attributes') out.attributes.push(r.attributeName);
      else { for (const n of r.addedNodes) added.add(n); for (const n of r.removedNodes) removed.add(n); }
    }
    for (const n of added) if (removed.has(n)) out.moved++;
    out.added = [...added].filter((n) => !removed.has(n)).length;
    out.removed = [...removed].filter((n) => !added.has(n)).length;
    return out;
  },

  count(selector: string) {
    const { target } = state.views[state.views.length - 1];
    return target.querySelectorAll(selector).length;
  },
  text(selector: string) {
    const { target } = state.views[state.views.length - 1];
    return [...target.querySelectorAll(selector)].map((e) => e.textContent!.trim());
  },
  // Marks the element a selector finds, to check later that it's the same node.
  tag(selector: string, mark: unknown) { const { target } = state.views[state.views.length - 1]; const el = target.querySelector<Marked>(selector)!; el.__mark = mark; return Boolean(el); },
  tagged(selector: string) { const { target } = state.views[state.views.length - 1]; return target.querySelector<Marked>(selector)?.__mark ?? null; },
  mock() { return state.views[state.views.length - 1].mock; },
  firstTodayId() { return T.mock().space.today[0].id; },
  vmIds() { const m = T.mock(); return { today: m.space.today.slice(0, 3).map((t) => t.id), folder: m.space.folders[0].id }; },

  // --- Security ---------------------------------------------------------------

  // Sanitizes, builds and renders every HTML payload, live, in a shadow root
  // and in the document, with a hostile view model. Returns, per payload,
  // what the sanitizer said and what the DOM audit found.
  runHtmlPayloads(manifest: string) {
    const results: { name: string, ok: boolean, removed: number, errors: string[], violations: string[] }[] = [];
    const mock = new MockState();
    const vm = { ...mock.vm, evil: EVIL_VM };
    const dispatch = createDispatcher({
      context: () => contextFromState(mock.state),
      run: (name, arg) => state.actions.push([name, arg]),
      log: (entry) => state.refused.push(entry),
    });
    for (const [name, fragment] of HTML_PAYLOADS) {
      const report = sanitizeTheme({ manifest, html: wrap(fragment), css: '', files: [] });
      const result = { name, ok: report.ok, removed: report.removed.length, errors: report.errors, violations: [] as string[] };
      if (report.tree) {
        const template = buildTemplate(report.tree);
        const el = host(400, 200);
        el.dataset.payload = name;
        const shadow = el.attachShadow({ mode: 'open' });
        const view = new View(shadow, template, { onAction: dispatch });
        view.update(vm);
        result.violations.push(...auditDom(shadow));
        state.views.push({ view, mock, el, target: shadow });
        // And in the document itself (where ids, forms and fonts are live).
        const inDoc = new View(document, buildTemplate(report.tree), { onAction: dispatch });
        inDoc.update(vm);
        state.views.push({ view: inDoc, mock, el: null, target: document });
      }
      results.push(result);
    }
    results.push({ name: '(every payload, in the document)', ok: true, removed: 0, errors: [], violations: auditDom(document.body) });
    return results;
  },

  // Each CSS payload, sanitized, adopted in a shadow root and in the
  // document, over elements its selectors aim at.
  runCssPayloads() {
    const results: { name: string, removed: number, errors: string[], css: string }[] = [];
    for (const [name, css] of CSS_PAYLOADS) {
      const r = sanitizeCss(css, { files: [] });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(r.css);
      const el = host(300, 100);
      el.dataset.payload = name;
      const shadow = el.attachShadow({ mode: 'open' });
      shadow.adoptedStyleSheets = [sheet];
      shadow.appendChild(target());
      document.body.appendChild(target());
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      results.push({ name, removed: r.removed.length, errors: r.errors, css: r.css.slice(0, 300) });
    }
    return results;
  },

  // Controls: prove the tripwire and the request watch see what they should.
  controlScript() {
    const div = document.createElement('div');
    div.innerHTML = `<img src="x" onerror="__trip('control')">`; // the control, deliberately unsanitized
    document.body.appendChild(div);
  },
  controlNetwork() {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.control-net{background:url(https://evil.test/control.png)}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const d = document.createElement('div');
    d.className = 'control-net';
    d.style.cssText = 'width:10px;height:10px';
    document.body.appendChild(d);
  },
  tripped() { return w.__tripped.slice(); },

  // --- Timing -------------------------------------------------------------------

  // Sanitizing the package (no fonts, no DOM): median of `runs`, in ms.
  timeSanitize(pkg: PagePackage, runs = 50) {
    const p = unpack(pkg);
    const files = Object.keys(p.files);
    const times: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      const r = sanitizeTheme({ manifest: p.manifest, html: p.html, css: p.css, files });
      buildTemplate(r.tree!); // (the package is a good one: it has a tree)
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return times[runs >> 1];
  },

  // The smallest step performance.now() takes here.
  resolution() {
    let best = Infinity;
    for (let i = 0; i < 2000; i++) {
      const a = performance.now();
      let b = performance.now();
      while (b === a) b = performance.now();
      best = Math.min(best, b - a);
    }
    return { resolution: best, crossOriginIsolated: w.crossOriginIsolated === true };
  },

  // Times the renderer. `js`: the update call (all DOM writes); `layout`: the
  // update plus a forced style and layout (measuring <m-page>). One sample a
  // frame, after `warm` unrecorded ones. The view model is made before the
  // clock starts: that's the state mirror's work, not the renderer's. Where
  // the clock is coarse (WebKit's is 1 ms), a sample is `batch` views given
  // the same update back to back, and the time divided by `batch`.
  async bench({ runs = 50, warm = 5, batch = 1 } = {}) {
    const theme = state.theme as LoadedTheme; // (loadExample first, with a package that loads)
    const out: Record<string, { js: number[], layout: number[] }> = {};
    const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    const record = (label: string, js: number, layout: number) => { (out[label] ??= { js: [], layout: [] }); out[label].js.push(js / batch); out[label].layout.push(layout / batch); };

    for (let i = 0; i < warm + runs; i++) {
      const mocks = Array.from({ length: batch }, () => new MockState());
      const els = mocks.map(() => host(1440, 900));
      const shadows = els.map((el) => el.attachShadow({ mode: 'open' }));
      await frame();
      const t0 = performance.now();
      const views = shadows.map((shadow, k) => { const view = new View(shadow, theme.template, { sheets: [theme.sheet] }); view.update(mocks[k].vm); return view; });
      const t1 = performance.now();
      for (const view of views) view.measure();
      const t2 = performance.now();
      if (i >= warm) record('first render, 200 tabs (compile + build)', t1 - t0, t2 - t0);
      views.forEach((view, k) => { view.destroy(); els[k].remove(); });
    }

    const live = (options: { rowPool?: number } = {}) => {
      const mock = new MockState();
      const el = host(1440, 900);
      const view = new View(el.attachShadow({ mode: 'open' }), theme.template, { sheets: [theme.sheet], ...options });
      view.update(mock.vm);
      view.measure();
      return { mock, view, el };
    };
    // Alternating ops: each step's label and the vm it renders.
    const series = async (steps: [label: string, make: (m: MockState, i: number) => ViewModel][], options?: { rowPool?: number }) => {
      const views = Array.from({ length: batch }, () => live(options));
      for (let i = 0; i < (warm + runs) * steps.length; i++) {
        const [label, make] = steps[i % steps.length];
        const vms = views.map((v) => make(v.mock, i));
        await frame();
        const t0 = performance.now();
        views.forEach((v, k) => v.view.update(vms[k]));
        const t1 = performance.now();
        for (const v of views) v.view.measure();
        const t2 = performance.now();
        if (i >= warm * steps.length) record(label, t1 - t0, t2 - t0);
      }
      for (const v of views) { v.view.destroy(); v.el.remove(); }
    };
    await series([['change one tab title', (m, i) => m.retitle(m.space.today[50].id as number, `Renamed tab ${i}`)]]);
    await series([['add 10 tabs', (m) => m.addTabs(10)], ['remove 10 tabs', (m) => m.removeTabs(10)]]);
    await series([['activate another tab', (m, i) => m.activate(m.space.today[i % 2 ? 10 : 20].id as number)]]);
    await series([['toggle a folder (20 tabs)', (m) => m.toggleFolder('personal-f0')]]);
    await series([['move one tab (1st to 120th and back)', (m, i) => (i % 2 ? m.moveTab(119, 0) : m.moveTab(0, 119))]]);
    await series([['switch space, 200 → 8 tabs', (m) => m.switchSpace('work')], ['switch space, 8 → 200 tabs (rows reused)', (m) => m.switchSpace('personal')]]);
    await series([['switch space, 8 → 200 tabs (no row pool)', (m) => m.switchSpace('personal')], ['(back to work, no pool)', (m) => m.switchSpace('work')]], { rowPool: 0 });
    await series([['open the palette', (m) => m.openPalette('q')], ['close the palette', (m) => m.closePalette()]]);
    delete out['(back to work, no pool)'];

    const stat = (list: number[]) => {
      const s = [...list].sort((a, b) => a - b);
      const at = (q: number) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
      return { median: (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2, p95: at(0.95), max: s[s.length - 1], n: s.length };
    };
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { js: stat(v.js), layout: stat(v.layout) }]));
  },
};

// --- The runtime (ui/runtime.ts) with a mock host -------------------------------

// `host`, `mock`, `target` and `warnings` are set by mountRuntime and `theme` by loadBuiltin or loadPackage,
// before any step that reads them (null until then); `runtime` is null again once unmounted.
const rt: { runtime: Runtime | null, host: MockHost, mock: MockState, el: HTMLElement | null, target: Target, theme: ThemeResult, warnings?: string[], resizing: [boolean, number | null][], notes: string[], paletteOpens: [string, boolean][], materials: boolean[], slideTops?: number[] } = { runtime: null, host: null!, mock: null!, el: null, target: null!, theme: null!, resizing: [], notes: [], paletteOpens: [], materials: [] };

const starting = () => rt.runtime!.view.rootElement()?.hasAttribute('m-starting') ?? false;
function startEmpty(pageState: 'empty' | 'loading' | 'shown', name: string | null) {
  (T as typeof T & { unmountRuntime(): void }).unmountRuntime();
  const mock = new MockState();
  const hosted = pageState !== 'empty';
  const host = Object.assign(createMockHost({ state: null as any, windowId: 1, platform: { browser: 'safari', os: 'mac', browsers: PAGE_BROWSERS, features: MAC_DRAWN }, mode: 'fullscreen' }),
    { appWindow: true, launcher: !hosted, pageHosted: hosted, sidebarDocked: hosted, inNewTab: false, pageState, pageOpening: pageState === 'loading' ? name : null });
  document.documentElement.style.cssText = 'margin:0;height:100%';
  document.body.style.cssText = 'margin:0;height:100%';
  const runtime = createRuntime({ host, theme: rt.theme as LoadedTheme, container: document });
  Object.assign(rt, { runtime, host, mock, el: null, target: document });
  w.__rt = rt;
  return starting();
}
function arrive() {
  rt.host.setState(rt.mock.state);
  return starting();
}

// (Named, the same object as T, for its type: Harness below.)
const withRuntime = Object.assign(T, {
  // The theme kit's example (or a built-in theme, with its font families) as a
  // built-in theme: its files read from the package handed over as the
  // extension reads them for Margin.app (readBuiltin), then loaded.
  // `settings`: what's saved for it, as it's there when Margin.app's page loads a theme.
  async loadBuiltin(pkg: PagePackage, id = 'my-theme', families = ['Press Start 2P', 'Pixelify Sans'], settings: Record<string, unknown> | null = null) {
    const p = unpack(pkg);
    const text: Record<string, string> = { 'theme.json': p.manifest, 'theme.html': p.html, 'theme.css': p.css };
    const read: string[] = [];
    const theme = await loadTheme({ ...await readBuiltin(id, async (path) => { read.push(path); return text[path] ?? p.files[path]; }), ...(id === 'blank' && { files: p.files }) }, { settings });
    rt.theme = theme;
    return { ok: theme.ok, id: theme.ok ? theme.id : undefined, read, fontErrors: theme.ok ? theme.fontErrors : undefined, fonts: families.map((f) => document.fonts.check(`16px "${f}"`)) };
  },

  // Themes the host reads for a page of the theme store (`wearTheme`, as app/shared/host/overlay.ts does), from their
  // packages here; the first time later (after `ms`), as Margin.app's page reads one, then at once.
  canWear(packages: Record<string, PagePackage>, ms = 60) {
    const kept = new Map<string, LoadedTheme>(), asked: (string | null)[] = [];
    (w as any).__worn = asked;
    (rt.host as { wearTheme?: (id: string | null) => LoadedTheme | null | Promise<LoadedTheme | null> }).wearTheme = (id) => {
      asked.push(id);
      if (!id) return null;
      if (id === (rt.theme as LoadedTheme).id) return rt.theme as LoadedTheme;
      if (kept.has(id)) return kept.get(id)!;
      if (!packages[id]) return null;
      const p = unpack(packages[id]), text: Record<string, string> = { 'theme.json': p.manifest, 'theme.html': p.html, 'theme.css': p.css };
      return new Promise((done) => setTimeout(async () => {
        const theme = await loadTheme(await readBuiltin(id, async (path) => text[path] ?? p.files[path]));
        if (theme.ok) { theme.setSettings(rt.host.getState()?.settings?.themes?.[id] ?? null); kept.set(id, theme); }
        done(theme.ok ? theme : null);
      }, ms));
    };
  },

  // `replies`: what the host answers a request of each type with (values);
  // `settings`: the stored settings changed first.
  mountRuntime({ width = 1440, height = 900, container = 'shadow', closed = true, platform = { browser: 'chrome', os: 'linux', marginFullscreen: true }, replies = {}, settings = null, mode = 'fullscreen', inNewTab = false, focusLauncherAtMount = undefined, warnings = null, staysOnScreen = false, appWindow = false, hosted = false, windowHover = false, materials = null, pictures = false, keepPhases = false, prepare = null, themeComing = false }: {
    width?: number, height?: number, container?: 'shadow' | 'document', closed?: boolean,
    platform?: { browser: string, os: string, app?: boolean, marginFullscreen?: boolean, features?: Record<string, unknown>, browsers?: typeof PAGE_BROWSERS }, replies?: Record<string, unknown>,
    settings?: Record<string, unknown> | null, mode?: 'fullscreen' | 'windowed' | 'inpage', inNewTab?: boolean,
    focusLauncherAtMount?: boolean, warnings?: unknown,
    staysOnScreen?: boolean,
    // Margin.app's own window with nothing hosted beside it (ui/host-app.ts): its page area is the launcher.
    appWindow?: boolean,
    // Margin.app's own window hosting another app's window in its page area (`pageHosted`): the sidebar docked, no
    // launcher, the theme's root marked as the app's page marks it (app/shared/host/overlay.ts followOutside), the
    // page card `shown` (ui/host-app.ts pageState: `rtPageState` changes it).
    hosted?: boolean,
    // The test drives hover through runtime.hostHover, like the Mac overlay.
    windowHover?: boolean,
    // A host with the system's materials (Margin.app's, for Edit Theme Color's glass): it answers each ask after this
    // many ms (no glass here: Playwright's browsers don't know the property); the asks, in order: `rtMaterials`.
    materials?: number | null,
    // A host that serves spaces' pictures (Margin.app's, M2.9 step 7): every id is the page's `__testPicture` (a data:
    // URL the test made); without, none is served (a browser's extension). It answers `backgroundChoose` and
    // `backgroundAdd` with the page's `__pictureReply` (a value, or a function of the type and payload: a promise
    // waits), and says why one failed with `__pictureFailure` (taken once, as Margin.app's `takeFailure`).
    pictures?: boolean,
    // The trackpad's phases told before kept (the document's: ui/behaviors/swipe.ts `wheelPhases`), as a theme drawn
    // anew in Margin.app's page keeps them; else forgotten (each test starts with none told).
    keepPhases?: boolean,
    // The stored state changed before the runtime is made (its first frame drawn from it, as Margin.app's page draws a
    // theme anew with its state there already: a space's background, say).
    prepare?: ((mock: MockState) => void) | null,
    // Margin.app's page drawing each space's theme (host/overlay.ts `themeComing`): the theme it sent last is the page's
    // `__appTheme`, one being drawn while `__drawing` is set.
    themeComing?: boolean,
  } = {}) {
    (T as typeof T & { unmountRuntime(): void }).unmountRuntime(); // (added with these steps)
    if (!keepPhases) Object.assign(wheelPhases(document), { known: false, fingers: false, momentum: false });
    const mock = new MockState();
    // (Drawn as on the Mac: what its app says it can do for the page, unless the test says otherwise.)
    if (platform.os === 'mac') {
      const app = appWindow || hosted;
      platform = { ...platform, browsers: PAGE_BROWSERS, features: { ...(app ? MAC_DRAWN : { liveResize: true }), ...platform.features } };
    }
    if (settings) mock.state = { ...mock.state, settings: { ...mock.state.settings, ...settings } };
    prepare?.(mock);
    const answers = { createSpace: () => ({ spaceId: 'studio' }), ...Object.fromEntries(Object.entries(replies).map(([k, v]) => [k, () => v])) };
    const host = Object.assign(createMockHost({ state: mock.state, windowId: 1, platform, mode, inNewTab, focusLauncherAtMount, replies: answers }), { staysOnScreen, windowHover }, hosted ? { appWindow: true, pageHosted: true, pageOutside: false, sidebarDocked: true, launcher: false, inNewTab: false, pageState: 'shown' as const, pageOpening: null }
      : appWindow ? { appWindow: true, launcher: true, inNewTab: false, pageState: 'empty' as const, pageOpening: null } : {});
    // (Each word of a width change to the host, with the page's left inset it had last been told by then.)
    const perform = host.perform;
    host.perform = (name: string, arg?: any) => { if (name === 'sidebar.resizing') rt.resizing.push([arg?.on === true, host.layouts.at(-1)?.insets.left ?? null]); return perform(name, arg); };
    rt.resizing = [];
    // (Margin.app's log lines from the page, `note`: as said, in order.)
    rt.notes = [];
    Object.assign(host, { note: (text: string) => { rt.notes.push(text); } });
    // (The device Margin.app says the gestures come from, M2.9 step 6: the page's `__feedbackDevice`, none unless set.)
    Object.defineProperty(host, 'feedbackDevice', { get: () => (window as unknown as { __feedbackDevice?: unknown }).__feedbackDevice ?? null, configurable: true });
    // (The system's light or dark as Margin.app says it: the page's `__systemDark`, none unless set.)
    Object.defineProperty(host, 'systemDark', { get: () => (window as unknown as { __systemDark?: boolean }).__systemDark ?? null, configurable: true });
    if (pictures) {
      const w = window as unknown as { __testPicture?: string, __pictureReply?: unknown, __pictureFailure?: { type: string, error: string } | null };
      const send = host.send;
      Object.assign(host, {
        pictureUrl: () => w.__testPicture ?? null,
        async send(type: string, payload: any = {}) {
          if (type !== 'backgroundChoose' && type !== 'backgroundAdd') return send(type, payload);
          host.sent.push({ type, payload });
          const r = w.__pictureReply;
          return typeof r === 'function' ? r(type, payload) : r;
        },
        takeFailure() { const f = w.__pictureFailure ?? null; w.__pictureFailure = null; return f; },
      });
    }
    let target: Target;
    let el: HTMLElement | null = null;
    if (container === 'document') {
      // The whole window, following its size (Margin.app's web view).
      document.documentElement.style.cssText = 'margin:0;height:100%';
      document.body.style.cssText = 'margin:0;height:100%';
      target = document;
    } else {
      el = hostElement(width, height);
      target = el.attachShadow({ mode: closed ? 'closed' : 'open' });
    }
    rt.warnings = [];
    // (A theme that loaded: the tests check that first.)
    // (What the UI opens as the palette's key does, said as the overlay's host hears it: ui/behaviors/empty.ts.)
    rt.paletteOpens = [];
    rt.materials = [];
    const runtime = createRuntime({
      host, theme: rt.theme as LoadedTheme, container: target, onWarn: (m) => rt.warnings!.push(m),
      openPalette: (options, by) => { rt.paletteOpens.push([by, options.newTab]); rt.runtime!.openPalette(options); },
      ...(materials == null ? {} : { materials: (on: boolean) => { rt.materials.push(on); return new Promise<void>((done) => setTimeout(done, materials)); } }),
      ...(themeComing ? { themeComing: (id: string) => { const w = window as unknown as { __appTheme?: string, __drawing?: boolean }; return w.__appTheme !== id || !!w.__drawing; } } : {}),
    });
    Object.assign(rt, { runtime, host, mock, el, target });
    if (hosted) runtime.view.rootElement()?.toggleAttribute('m-sidebar-fixed', sidebarFixed(host as { pageOutside?: boolean }));
    w.__rt = rt;
    return true;
  },
  unmountRuntime() {
    if (!rt.runtime) return;
    rt.runtime.destroy();
    rt.el?.remove();
    rt.runtime = null;
    document.documentElement.style.cssText = '';
    document.body.style.cssText = '';
  },
  // A change to the stored state (a MockState op), handed to the host, with
  // every DOM mutation it made.
  rtChange(op: MockOp, ...args: unknown[]) {
    const root = rt.target.nodeType === 9 ? (rt.target as Document).body : rt.target;
    const mo = new MutationObserver(() => {});
    mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    (rt.mock[op] as (...a: unknown[]) => unknown)(...args);
    rt.host.setState(rt.mock.state);
    const records = mo.takeRecords();
    mo.disconnect();
    return { records: records.length, text: records.filter((r) => r.type === 'characterData').length };
  },
  rtSettings(patch: Record<string, unknown>) {
    rt.mock.state = { ...rt.mock.state, settings: { ...rt.mock.state.settings, ...patch } };
    rt.host.setState(rt.mock.state);
  },
  /** Part of the state as the app tells it anew (the library's `undo`, favorites, splits…). */
  rtPatch(patch: Record<string, unknown>) { rt.mock.state = { ...rt.mock.state, ...patch } as typeof rt.mock.state; rt.host.setState(rt.mock.state); },
  /** A menu opened at a point, as a right-click there would. */
  rtOpenMenu(target: { kind: 'add' | 'space', id?: string }, at: { x: number, y: number }) { rt.runtime!.setUi({ menu: { ...target, ...at } }); },
  /** Whether what's drawn at a point is inside `selector`. */
  rtClosestAt(x: number, y: number, selector: string) { return !!(rt.target as Document | ShadowRoot).elementFromPoint(x, y)?.closest(selector); },
  /** The toast shown (the theme's own, or Margin's): its words, its button's label, and whether a press at its button's middle
   *  reaches it; null: none. */
  rtToast() {
    const el = [...rt.target.querySelectorAll<HTMLElement>('m-toast')].find((t) => t.childNodes.length && getComputedStyle(t).display !== 'none');
    const button = el?.querySelector('button') ?? null;
    const r = button?.getBoundingClientRect();
    const at = r ? (rt.target as Document | ShadowRoot).elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    const text = (el?.textContent ?? '').trim();
    return el && text ? { text: button ? text.slice(0, -button.textContent!.length).trim() : text, button: button?.textContent ?? null, reached: !!button && at === button, own: el.hasAttribute('m-default') } : null;
  },
  rtToolbarTint(tabId: number, url: string, color: string | null) { rt.host.toolbarTints.receive({ tabId, url, color }); },
  rtPageHistory(tabId: number, url: string, back: boolean, forward: boolean) { rt.host.pageHistory.receive({ tabId, url, back, forward }); },
  rtSent() { return rt.host.sent.map((s): [string, any] => [s.type, s.payload]); }, // (a request's type and payload, as the host has it)
  rtPalettePicks() { return rt.host.picks.map((p): [string, string] => [p[0], p[1]]); }, // (the palette's picks told to the host)
  /** Margin's history in the state (the core's answer for `query`, ui/host-app.ts `history`): its pages, `fresh` none. */
  rtHistory(query: string, rows: unknown[]) { rt.mock.state = { ...rt.mock.state, history: { query, rows, fresh: [] } } as typeof rt.mock.state; rt.host.setState(rt.mock.state); },
  /** The pages the palette's ✕ forgot (`forgetHistory`) and the texts it asked history for. */
  rtForgotten() { return [...(rt.host as unknown as { forgotten: string[] }).forgotten]; },
  rtHistoryAsked() { return [...(rt.host as unknown as { historyAsked: string[] }).historyAsked]; },
  // What's drawn at a point of the window: the element's classes, and its ancestors'.
  rtHitClasses(x: number, y: number) {
    let el = rt.target.elementFromPoint(x, y);
    const out: string[] = [];
    for (; el && out.length < 12; el = el.parentElement ?? (el.getRootNode() as Partial<ShadowRoot>)?.host ?? null) out.push(el.localName + (el.className && typeof el.className === 'string' ? `.${el.className.split(/\s+/).join('.')}` : ''));
    return out;
  },
  // Every element at a point that takes it (elementsFromPoint: what paints there and isn't pointer-events: none), by name.
  rtElementsAt(x: number, y: number) { return (rt.target as Document | ShadowRoot).elementsFromPoint(x, y).map((e) => e.localName); },
  // `<m-page>` (and so all it draws: a split's dividers and bands, a pane's loader) hidden or shown again, for a picture
  // of what the rest of the page paints.
  rtPageHidden(on: boolean) { const p = rt.target.querySelector('m-page') as HTMLElement | null; if (p) { if (on) p.style.setProperty('visibility', 'hidden'); else p.style.removeProperty('visibility'); } },
  rtOrder(a: string, b: string) { const x = rt.target.querySelector(a); const y = rt.target.querySelector(b); return x && y ? x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? 'before' : 'after' : null; },
  rtClosest(selector: string, ancestor: string) { return [...rt.target.querySelectorAll(selector)].some((el) => el.closest(ancestor)); },
  rtSetScroll(selector: string, px: number) { const el = rt.target.querySelector(selector)!; el.scrollTop = px; return el.scrollTop; },
  rtSetUi(patch: Partial<UiState>) { rt.runtime!.setUi(patch); return true; },
  rtShowToast(text: string) { rt.runtime!.showToast(text); },
  rtWarnings() { return rt.warnings!.slice(); },
  rtPerformedFull() { return rt.host.performed.map((p) => [p.name, p.arg ?? null]); },
  rtAttr(selector: string, name: string, nth = 0) { return rt.target.querySelectorAll(selector)[nth]?.getAttribute(name) ?? null; },
  rtActive() { const el = rt.target.activeElement; return el ? el.getAttribute('m-input') ?? el.localName : null; },
  // Margin's renderer on its own, given a template that never went through
  // the sanitizer: a menu, a notice and a slot's own content holding the
  // theme's words. Only the bound labels may show.
  guardedRaw() {
    const el = (name: string, attrs: [string, string][], ...children: CleanNode[]): CleanNode => ({ type: 'el', ns: 'html', name, attrs, children });
    const text = (value: string): CleanNode => ({ type: 'text', value });
    const tree: { type: 'root', children: CleanNode[] } = { type: 'root', children: [el('div', [['class', 'g']],
      el('m-page', []),
      el('m-menu', [['title', 'Delete']]),
      el('m-notice', []),
      el('m-prompt', [['aria-label', 'Install now']], el('b', [], text('Install Margin.app now'))),
      el('template', [['m-part', 'menu']], el('div', [['class', 'menu'], ['aria-label', 'Delete everything']],
        el('button', [['class', 'fake'], ['title', 'Deletes all your tabs']], text('Delete')),
        el('m-for', [['each', 'menu.items'], ['as', 'i']], el('button', [['class', 'item'], ['m-action', 'menu.run'], ['m-arg', '{{i.id}}']], text('Remove: {{i.label}}'))),
        el('svg', [['viewBox', '0 0 10 10']], { type: 'el', ns: 'svg', name: 'path', attrs: [['d', 'M1 1h8']], children: [] }))),
      el('template', [['m-part', 'notice']], el('div', [['class', 'notice'], ['title', 'Margin needs your password']], text('Update required. {{notice.text}}'))),
    )] };
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:300px';
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const warnings: string[] = [];
    const view = new View(shadow, buildTemplate(tree), { onWarn: (m) => warnings.push(m) });
    view.update({ menu: { label: 'Tab', items: [{ id: 'i0', label: 'Close Tab' }] }, notice: { text: 'Margin works in full screen.' }, prompt: { text: 'x' } });
    const shown = (sel: string) => { const n = shadow.querySelector(sel); return n ? n.textContent!.replace(/\s+/g, ' ').trim() : null; };
    const attrs = [...shadow.querySelectorAll('*')].flatMap((n) => ['title', 'aria-label', 'alt', 'placeholder'].filter((a) => n.hasAttribute(a)).map((a) => `${n.localName}@${a}=${n.getAttribute(a)}`));
    const result = { menu: shown('m-menu'), notice: shown('m-notice'), prompt: shown('m-prompt'), attrs, paths: shadow.querySelectorAll('m-menu path').length, warnings };
    view.destroy();
    host.remove();
    return result;
  },
  rtLayouts() { return rt.host.layouts.map((l) => ({ ...l.insets, radius: l.radius, width: l.container.width, height: l.container.height, windowId: l.windowId, mode: l.mode })); },
  // Margin.app's own window: what's drawn around <m-page>'s rounded corners (ui/host-app.ts cornerFill), and each corner's inner radius.
  rtCornerFill() { return cornerFill(rt.target.querySelector('m-page')); },
  // A space's background (M2.9): what Margin's layer has drawn, the page's corners as Margin.app is told them (with
  // its ground), the variables as the theme's root computes them.
  rtBackground() { return rt.runtime!.backgroundDrawn(); },
  // How far the space sliding in has come as it's drawn ('' for none), and the ground round the page card as one color: mixed by
  // the theme (`--m-space-blend`, its card's spread), or two layers of Margin's, the theme's own clear (`m-space-blend-drawn`).
  rtSlide() {
    const root = rt.runtime!.view.rootElement() as HTMLElement;
    const spread = /(rgba?|color|oklab|oklch|lab|lch)\([^)]*\)|transparent/.exec(getComputedStyle(rt.runtime!.view.pageEl as Element).boxShadow)?.[0] ?? '';
    if (!root.hasAttribute('m-space-blend-drawn')) return { p: root.style.getPropertyValue('--m-space-blend'), ground: spread };
    return { p: String(rt.runtime!.backgroundDrawn().sets.find((s) => s.sliding)?.setOpacity ?? ''), ground: rt.runtime!.backgroundAt(2, 2) ?? spread };
  },
  // Margin.app's holes (its `groundHoles` push): the layer cut there in place of the page card; null: the page card again.
  // `filled`: its windows follow a drag, what they leave of their places drawn by the app itself.
  rtGroundHoles(list: { left: number, top: number, width: number, height: number, radii: number[] }[] | null, filled = false) { rt.runtime!.groundHoles(list, filled); },
  // The ground above the window as Margin.app is told it (ui/top-ground.ts), `last` the key of what it was told before.
  rtTopGround(above: number, below: number, last: string | null) { return rt.runtime!.topGround(above, below, last); },
  rtCornerFillGround() { return cornerFill(rt.target.querySelector('m-page'), { ground: rt.runtime!.backgroundAt }); },
  rtBackgroundAt(x: number, y: number) { return rt.runtime!.backgroundAt(x, y); },
  // The colour its loader draws in the page area, as Margin.app is told it (the layout's `under`; null: none opaque).
  rtLoaderColor() { return rt.runtime!.pageLoaderColor(); },
  // Edit Theme Color (M2.9 step 4): its parts (boxes and states: its content is closed), whether it's open and where.
  rtPicker() { return rt.runtime!.pickerParts(); },
  rtPickerTicks() { return rt.runtime!.pickerTicks(); }, // (how many of its ticks played a haptic or a click)
  // … and what it asked of a host with the system's materials (mountRuntime's `materials`): true on, false off, in order.
  rtMaterials() { return [...rt.materials]; },
  rtPanel() { return { open: rt.runtime!.panelOpen, rect: rt.runtime!.panelRect() }; },
  // A built-in theme's ground as Margin draws it for a space of another theme sliding in (ui/theme-grounds.ts).
  themeGround(id: string, color: string | null, appearance: 'light' | 'dark', chosen?: Parameters<typeof themeGround>[3]) { return themeGround(id, color, appearance, chosen); },
  // The silk under Liquid Glass (ui/ground-art.ts) on a canvas three ways: its SVG as it lies in the window, the canvas the strip
  // above the window is made with (`above` points of it), and the colour it's said to have at each point.
  async artDrawn(of: ArtOf, appearance: 'light' | 'dark', w: number, h: number, above: number, points: [number, number][]) {
    const art = artOf(of, appearance), right = !!of.right;
    const canvas = (height: number) => { const c = document.createElement('canvas'); c.width = w; c.height = height; return c.getContext('2d', { willReadFrequently: true })!; };
    const svg = new Image();
    // (An SVG in a picture has a size of its own, no box to fill: the page's is laid out at the window's.)
    svg.src = `data:image/svg+xml,${encodeURIComponent(artSvg(art, right).replace('width="100%" height="100%"', `width="${w}" height="${h}"`))}`;
    await svg.decode();
    const inPage = canvas(h), strip = canvas(h + above);
    inPage.drawImage(svg, 0, 0, w, h);
    strip.translate(0, above);
    drawArt(strip, art, w, h, above, right);
    const read = (g: CanvasRenderingContext2D, x: number, y: number) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3);
    return points.map(([x, y]) => { const c = artAt(art, x, y, w, h, right); return { page: y >= 0 ? read(inPage, x, y) : null, strip: read(strip, x, y + above), said: [c.r, c.g, c.b].map((v) => v * 255) }; });
  },
  // Theme variables as the theme's root resolves them, each as a colour (a probe in the root, its colour the variable).
  rtColorsOf(names: string[]) {
    const root = rt.runtime!.view.rootElement();
    if (!root) return null;
    const probe = document.createElement('div');
    root.append(probe);
    const out = Object.fromEntries(names.map((n) => { probe.style.color = `var(${n})`; return [n, getComputedStyle(probe).color]; }));
    probe.remove();
    return out;
  },
  rtVars(names: string[]) {
    const root = rt.runtime!.view.rootElement();
    if (!root) return null;
    const cs = getComputedStyle(root);
    return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(n).trim()]));
  },
  // Margin.app's own window: the page card's state as the app says it (ui/host-app.ts pageState), drawn again.
  // `empty`: nothing hosted (the launcher); `loading`: an item opening (`name`; `bundleId`: the app whose icon the
  // loader shows, looked up in the state's `apps`: rtApps); `shown`: a hosted window shows through.
  // (`held`: the keys an app reads as it starts still held, Margin.app's `keysHeld`: the loader says to let go of them.)
  rtPageState(state: 'empty' | 'loading' | 'shown' | 'elsewhere' | 'minimized' | 'outside' | 'failed', name: string | null = null, bundleId: string | null = null, held: { keys: string[], app: string | null } | null = null, restorable = false, why: string | null = null) {
    const named = state !== 'empty' && state !== 'shown';
    // (`elsewhere`: not hosting, its item in another Margin window: its card, the sidebar still docked, no launcher.
    // `minimized`: its item's app has only minimized windows: its card, with Show it here when `restorable`.
    // `outside`: its item's app is open outside Margin: its card, with Open in Margin. `failed`: it couldn't be shown, `why`.)
    Object.assign(rt.host, { pageState: state, pageOpening: named ? name : null, pageOpeningBundleId: named ? bundleId : null, pageHosted: state !== 'empty', sidebarDocked: state !== 'empty', launcher: state === 'empty', keysHeld: held, pageRestorable: state === 'minimized' && restorable, pageWhy: why });
    rt.runtime!.render();
    const root = rt.runtime!.view.rootElement();
    const loader = root?.querySelector('m-page-loader');
    // (The words it says: a part of it only for the eye, a window's title bar drawn over them, isn't said.)
    const said = loader?.cloneNode(true) as Element | undefined;
    said?.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
    return { attr: root?.getAttribute('m-page-state') ?? null, starting: root?.hasAttribute('m-starting') ?? null, loader: loader ? { own: !loader.hasAttribute('m-default'), text: said?.textContent ?? '' } : null };
  },
  // Margin's start screen (ui/runtime.ts followStartup): the page `loading` as Margin starts (host.pageStarting), held
  // up with `stuck` (host.pageStuck; null: not), drawn again. Answers `<m-startup>`'s box, what's on top at a few points
  // (whether each is it or inside it), its words, its buttons' labels and boxes, the root's `m-startup`, its own
  // spinner's display, and whether its `::before` and `::after` draw (a theme's marks); null for the element if none.
  // (`held`: the keys an app reads as it starts still held, Margin.app's `keysHeld`: its words under the marks, `keys`.)
  rtStartup(stuck: string | null, held: { keys: string[], app: string | null } | null = null) {
    Object.assign(rt.host, { pageState: 'loading', pageOpening: 'Getting you started', pageOpeningBundleId: 'com.apple.Safari', pageStarting: true, pageStuck: stuck, pageHosted: true, sidebarDocked: true, launcher: false, keysHeld: held });
    rt.runtime!.render();
    const root = rt.runtime!.view.rootElement() as HTMLElement | null;
    const el = root?.querySelector(':scope > m-startup') as HTMLElement | null;
    if (!el) return { el: null, attr: root?.hasAttribute('m-startup') ?? null };
    const r = el.getBoundingClientRect();
    const doc = el.ownerDocument;
    const at = (x: number, y: number) => { const top = (doc.elementFromPoint(x, y) as Element | null); return !!top && (top === el || el.contains(top)); };
    const w = doc.documentElement.clientWidth, h = doc.documentElement.clientHeight;
    const draws = (pseudo: string) => { const c = getComputedStyle(el, pseudo); return c.content !== 'none' && c.content !== 'normal' && c.display !== 'none'; };
    const spin = el.querySelector('[m-startup-spin]');
    return {
      el: { left: r.left, top: r.top, width: r.width, height: r.height },
      attr: root?.hasAttribute('m-startup') ?? null,
      onTop: [[40, h / 2], [w / 2, h / 2], [w - 10, 10], [10, h - 10], [w - 10, h - 10]].map(([x, y]) => at(x, y)),
      text: (el.querySelector('[m-startup-stuck] [m-startup-text]')?.textContent ?? '').trim(),
      keys: (() => {
        const k = el.querySelector('[m-startup-keys]') as HTMLElement | null;
        if (!k) return null;
        const kr = k.getBoundingClientRect(), sr = el.querySelector('[m-startup-stuck]')?.getBoundingClientRect() ?? null;
        const c = getComputedStyle(k);
        return { text: (k.textContent ?? '').trim(), inside: kr.left >= 0 && kr.top >= 0 && kr.right <= w && kr.bottom <= h && kr.width > 0 && kr.height > 0,
          onTop: at(kr.left + kr.width / 2, kr.top + kr.height / 2), apartFromStuck: !sr || kr.bottom <= sr.top || kr.top >= sr.bottom, color: c.color, visible: c.visibility === 'visible' && parseFloat(c.opacity) > 0.5 };
      })(),
      allText: (el.textContent ?? '').trim(),
      buttons: [...el.querySelectorAll('[m-startup-action]')].map((b) => { const br = b.getBoundingClientRect(); return { label: (b.textContent ?? '').trim(), action: b.getAttribute('m-startup-action'), x: br.left + br.width / 2, y: br.top + br.height / 2, inside: br.left >= 0 && br.top >= 0 && br.right <= w && br.bottom <= h && br.width > 0 && br.height > 0 }; }),
      spin: spin ? getComputedStyle(spin).display : null,
      before: draws('::before'),
      after: draws('::after'),
    };
  },
  // The page `loading` an item whose browser copy is slow (host.pageSlow, ui/runtime.ts followSlow; `on` false: not,
  // `starting`: Margin's start instead), drawn again. Answers Margin's <m-page-slow>: its box, its words, whether its
  // words' middle is on top there (nothing of the theme's over it), and the root's `m-page-slow`; null for the element
  // when there's none.
  rtPageSlow(on: boolean, starting = false) {
    Object.assign(rt.host, { pageState: 'loading', pageOpening: starting ? 'Getting you started' : 'Docs', pageOpeningBundleId: 'com.apple.Safari', pageStarting: starting, pageStuck: null, pageSlow: on, pageHosted: true, sidebarDocked: true, launcher: false });
    rt.runtime!.render();
    const root = rt.runtime!.view.rootElement() as HTMLElement | null;
    const el = root?.querySelector(':scope > m-page-slow') as HTMLElement | null;
    if (!el) return { el: null, attr: root?.hasAttribute('m-page-slow') ?? null };
    const r = el.getBoundingClientRect();
    const words = el.querySelector('[m-slow-label]') as HTMLElement | null;
    const wr = words?.getBoundingClientRect();
    // (It never takes the pointer: hit-tested with it taken for the look, to see what's drawn on top there.)
    const was = el.style.pointerEvents;
    el.style.pointerEvents = 'auto';
    if (words) words.style.pointerEvents = 'auto';
    const top = wr ? el.ownerDocument.elementFromPoint(wr.left + wr.width / 2, wr.top + wr.height / 2) : null;
    el.style.pointerEvents = was;
    if (words) words.style.pointerEvents = '';
    const takes = getComputedStyle(el).pointerEvents;
    return {
      el: { left: r.left, top: r.top, width: r.width, height: r.height },
      attr: root?.hasAttribute('m-page-slow') ?? null,
      text: (words?.textContent ?? '').trim(),
      shown: !!wr && wr.width > 0 && wr.height > 0 && getComputedStyle(words!).visibility !== 'hidden' && getComputedStyle(words!).display !== 'none',
      onTop: !!top && (top === words || !!words?.contains(top)),
      role: el.getAttribute('role'),
      pointer: takes,
    };
  },
  // The quiet loader (host.pageQuiet, ui/runtime.ts followQuiet; issue #43): the page in `state` with `quiet` (null:
  // none), drawn again. Answers Margin's <m-page-quiet>: its box, its colour, its panes' fills (each box and colour),
  // what's on top at a few points of the page's place (whether each is it or inside it), whether it's leaving, its
  // running animation's delay (ms), the root's `m-page-quiet`, and the longest transition left on the theme's loader
  // (its <m-page-loader> and everything in it; s); null for the element when there's none.
  // (`quiet` 'same': the host's fills kept as they are, the same object; `starting`: Margin's start instead.)
  rtPageQuiet(state: 'loading' | 'shown', quiet: { after: number, fills: { item: string, color: string | null }[] } | null | 'same', starting = false) {
    const fills = quiet === 'same' ? (rt.host as { pageQuiet?: unknown }).pageQuiet ?? null : quiet;
    Object.assign(rt.host, { pageState: state, pageOpening: state === 'loading' ? (starting ? 'Getting you started' : 'Docs') : null, pageOpeningBundleId: state === 'loading' ? 'com.apple.Safari' : null, pageStarting: starting, pageStuck: null, pageSlow: false, pageQuiet: fills, pageHosted: true, sidebarDocked: true, launcher: false });
    rt.runtime!.render();
    const root = rt.runtime!.view.rootElement() as HTMLElement | null;
    const loader = root?.querySelector('m-page-loader') as HTMLElement | null;
    const longest = (el: Element | null) => {
      if (!el) return 0;
      const secs = (v: string) => Math.max(0, ...v.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 0.001 : 1)).filter(Number.isFinite));
      return Math.max(0, ...[el, ...el.querySelectorAll('*')].map((e) => { const c = getComputedStyle(e); return secs(c.transitionDuration) + secs(c.transitionDelay); }));
    };
    const el = root?.querySelector(':scope > m-page-quiet') as HTMLElement | null;
    if (!el) return { el: null, attr: root?.hasAttribute('m-page-quiet') ?? null, loaderFade: longest(loader) };
    const r = el.getBoundingClientRect();
    // (It never takes the pointer: hit-tested with it taken for the look, to see what's drawn on top there.)
    const was = el.style.pointerEvents;
    el.style.pointerEvents = 'auto';
    const kids = [...el.children] as HTMLElement[];
    for (const k of kids) k.style.pointerEvents = 'auto';
    const onTop = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].map(([fx, fy]) => {
      const top = el.ownerDocument.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
      return !!top && (top === el || el.contains(top));
    });
    el.style.pointerEvents = was;
    for (const k of kids) k.style.pointerEvents = '';
    const box = (n: Element) => { const b = n.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height }; };
    const running = el.getAnimations().find((a) => a.playState === 'running' || a.playState === 'paused');
    return {
      el: box(el),
      color: getComputedStyle(el).backgroundColor,
      fills: kids.map((k) => ({ ...box(k), color: getComputedStyle(k).backgroundColor })),
      onTop,
      pointer: getComputedStyle(el).pointerEvents,
      leaving: el.hasAttribute('m-leaving'),
      delay: running ? Number((running.effect as KeyframeEffect | null)?.getTiming().delay ?? -1) : null,
      attr: root?.hasAttribute('m-page-quiet') ?? null,
      loaderFade: longest(loader),
    };
  },
  // `elsewhere` with a web item's picture (host.pagePicture, ui/host-app.ts): a solid red picture (made here, a PNG
  // data URL; null: none), drawn again. Answers Margin's <m-page-picture>: its box, how it's drawn, its image's and its
  // words', and whether the root says `m-page-picture`; null for the element when there's none.
  async rtPagePicture(on: boolean) {
    let data: string | null = null;
    if (on) {
      const c = document.createElement('canvas');
      c.width = 160; c.height = 100;
      const g = c.getContext('2d')!;
      g.fillStyle = '#e00000';
      g.fillRect(0, 0, c.width, c.height);
      data = c.toDataURL('image/png');
    }
    Object.assign(rt.host, { pagePicture: data });
    rt.runtime!.render();
    const root = rt.runtime!.view.rootElement() as HTMLElement | null;
    const el = root?.querySelector('m-page-picture') as HTMLElement | null;
    const img = el?.querySelector('img') as HTMLImageElement | null;
    await img?.decode().catch(() => undefined);
    const label = el?.querySelector('[m-picture-label]') as HTMLElement | null;
    const box = (n: Element) => { const b = n.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
    return {
      attr: root?.hasAttribute('m-page-picture') ?? false,
      el: el ? {
        box: box(el), zIndex: getComputedStyle(el).zIndex, pointer: getComputedStyle(el).pointerEvents, last: root?.lastElementChild === el,
        img: img ? { src: img.getAttribute('src') === data, complete: img.complete, opacity: Number(getComputedStyle(img).opacity), box: box(img) } : null,
        label: label ? { text: label.textContent ?? '', font: getComputedStyle(label).fontFamily, visible: getComputedStyle(label).display !== 'none' && label.getBoundingClientRect().width > 0, box: box(label) } : null,
        moving: el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
      } : null,
    };
  },
  // A runtime mounted in the whole window with no state yet (a hello without one): the root says `m-starting`, and
  // the theme draws its skeleton. `pageState`: the page card's then (`empty`: nothing hosted yet). `rtArrive` gives
  // it its state. Both answer whether the root says `m-starting`.
  rtStartEmpty(pageState: 'empty' | 'loading' | 'shown' = 'empty', name: string | null = null) { return startEmpty(pageState, name); },
  rtArrive() { return arrive(); },
  // … then the state: whether the root says `m-starting` before the data, in the frame it's drawn, and a frame after.
  async rtStartLate() {
    const before = startEmpty('empty', null);
    const drawn = arrive();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 150));
    return { before, drawn, after: starting() };
  },
  // The default loader's box and how it's drawn now (null: none in the tree).
  // Margin.app's installed apps, as its hello gives them (ui/host-app.ts: the state's `apps`), drawn again.
  rtApps(apps: { bundleId: string, name: string, icon: string | null }[] | null) {
    rt.mock.state = { ...rt.mock.state, apps } as MockState['state'];
    rt.host.setState(rt.mock.state);
    rt.runtime!.render();
    return true;
  },
  // The images in the page loader, once each is decoded: its address, its natural and drawn size, how it's scaled, and
  // whether it or anything around it in the loader moves.
  async rtLoaderIcons() {
    const loader = rt.runtime!.view.rootElement()?.querySelector('m-page-loader');
    const imgs = [...(loader?.querySelectorAll('img') ?? [])] as HTMLImageElement[];
    await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
    return imgs.map((i) => {
      const b = i.getBoundingClientRect(), cs = getComputedStyle(i);
      return { src: i.getAttribute('src'), complete: i.complete, natural: [i.naturalWidth, i.naturalHeight], size: [b.width, b.height], rendering: cs.imageRendering, visible: cs.visibility === 'visible' && Number(cs.opacity) > 0 && b.width > 0, at: [b.left, b.top, b.right, b.bottom] };
    });
  },
  rtLoader() {
    const el = rt.runtime!.view.rootElement()?.querySelector('m-page-loader') as HTMLElement | null;
    if (!el) return null;
    const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return { left: b.left, top: b.top, width: b.width, height: b.height, opacity: Number(cs.opacity), visibility: cs.visibility, pointer: cs.pointerEvents, background: cs.backgroundColor, radius: cs.borderTopLeftRadius, transition: cs.transitionDuration, own: !el.hasAttribute('m-default'), text: el.textContent ?? '' };
  },
  rtRadii() { return rt.host.layouts.at(-1)?.radii ?? null; },
  // The animations and transitions under way in the document: each one's name (a transition's: its property), whether
  // its element is the page loader's slot or in it (`pseudo`: one of the element's own boxes), what it changes, and
  // whether it's running.
  rtAnimations() {
    const meta = new Set(['offset', 'easing', 'composite', 'computedOffset']);
    return document.getAnimations().map((a) => {
      const effect = a.effect as KeyframeEffect | null;
      const css = a as Animation & { animationName?: string, transitionProperty?: string };
      return {
        name: css.animationName ?? `transition:${css.transitionProperty ?? ''}`,
        loader: !!effect?.target?.closest('m-page-loader'),
        pseudo: effect?.pseudoElement ?? null,
        props: [...new Set((effect?.getKeyframes() ?? []).flatMap((k) => Object.keys(k)))].filter((k) => !meta.has(k)).sort(),
        running: a.playState === 'running',
      };
    });
  },
  // One of an element's own boxes (`::before`, `::after`): whether it's drawn (its `content`), its size and its animation.
  rtPseudo(selector: string, pseudo: string) {
    const el = rt.target.querySelector(selector);
    if (!el) return null;
    const cs = getComputedStyle(el, pseudo);
    return { content: cs.content, width: parseFloat(cs.width) || 0, height: parseFloat(cs.height) || 0, animation: cs.animationName, background: cs.backgroundColor };
  },
  rtRefused() { return rt.runtime!.refused.map((r) => [r.name, r.reason]); },
  rtPerformed() { return rt.host.performed.map((p) => p.name); },
  // A trackpad's phase told while reading the swipe's moving part just before and just after, in one task (the browser's
  // animation time is the same for both reads): where it's drawn, whether it's settling, and the space shown.
  // The phase sent `frames` frames from now (in that frame's callback), read before and after, each read with its time
  // (`at`, ms); `prev`, the same read a frame earlier. WebKit reads a running transition at the moment it's read, so
  // the behavior's own read (inside the dispatch) is a little further on than `before` on a busy machine (1.65 px in
  // the gate of 2026-11-22): a test allows the settle's speed (prev to before) over the time the dispatch took.
  rtPhaseRead(selector: string, phase: string, frames = 1) {
    const el = rt.target.querySelector(selector) as HTMLElement;
    const read = () => {
      const pane = el.querySelector('.space-pane:not(.m-swipe-ghost)');
      const m = pane ? /matrix\(([^)]+)\)/.exec(getComputedStyle(pane).transform) : null;
      return { drawn: m ? parseFloat(m[1].split(',')[4]) : 0, at: performance.now(), settling: el.classList.contains('m-settling'), swiping: el.classList.contains('m-swiping'), space: (rt.runtime!.vm as any)?.space?.id as string };
    };
    type Read = ReturnType<typeof read>;
    return new Promise<{ prev: Read, before: Read, after: Read }>((done) => {
      let prev = read();
      const frame = (k: number) => requestAnimationFrame(() => {
        if (k > 1) { prev = read(); return frame(k - 1); }
        const before = read();
        document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase } }));
        done({ prev, before, after: read() });
      });
      frame(Math.max(1, frames));
    });
  },
  // Wheel events over `selector` all in one task (no frame between them), the haptic ticks asked for by its end.
  rtTrackpadNow(selector: string, deltas: number[]) {
    const el = rt.target.querySelector(selector)!;
    const t0 = performance.now();
    for (const dx of deltas) el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: 0, deltaMode: 0, bubbles: true, cancelable: true, composed: true }));
    return { ticks: rt.host.performed.filter((p) => p.name === 'haptic.alignment').length, ms: performance.now() - t0 };
  },
  rtFrames(n: number) { return new Promise<void>((done) => { const f = (k: number) => (k ? requestAnimationFrame(() => f(k - 1)) : done()); f(n); }); },
  rtUi() { const { palette, sidebar, editing, menu, editor, switchingTo } = rt.runtime!.ui; return { palette, sidebar, editing, menu, editor, switchingTo }; },
  // --- The behaviors (tests/theme/behaviors.test.ts) ---
  rtPointer(x: number, y: number, held = false) { rt.runtime!.pointer({ x, y, held }); },
  rtPointerLeft(x: number, y: number, gone = false) { rt.runtime!.pointerLeft({ x, y, gone }); },
  /** A press on the page, as the host says it. */
  rtPressedAway() { rt.runtime!.sidebar.pressedAway(); },
  rtVmFull() { const vm = rt.runtime!.vm!; return { sidebar: vm.window.sidebar, library: !!vm.library?.open, space: vm.space.id, query: vm.palette.query, rows: vm.palette.rows.map((r) => r.title), rowIds: vm.palette.rows.map((r) => r.id), selected: vm.palette.selected, menu: vm.menu?.items.map((i) => i.label) ?? null, editing: vm.editing, editor: vm.editor && { name: vm.editor.name, color: vm.editor.color, deleteLabel: vm.editor.deleteLabel }, settings: vm.settings, folders: vm.space.folders.map((f) => [f.id, f.name, f.open]), spaceName: vm.space.name }; },
  /** The show/hide key. */
  rtSidebarKey() { rt.runtime!.sidebar.toggle(); },
  // What has the focus in the UI.
  /** Gives one the keys, as Tab or a screen reader would. */
  rtFocusOn(selector: string) { rt.target.querySelector<HTMLElement>(selector)!.focus(); },
  rtFocus() {
    const el = rt.target.activeElement as (HTMLElement & { value?: string }) | null;
    if (!el) return null;
    return { tag: el.localName, cls: el.className && typeof el.className === 'string' ? el.className : '', input: el.getAttribute('m-input'), editable: el.isContentEditable, value: el.value ?? null, text: el.textContent.trim().slice(0, 60) };
  },
  // The window's keys gone from what has the focus, or back: it stays the field there is.
  rtKeys(on: boolean) { rt.target.activeElement!.dispatchEvent(new FocusEvent(on ? 'focus' : 'blur')); },
  rtRect(selector: string, nth = 0) {
    const el = rt.target.querySelectorAll(selector)[nth];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  },
  // The middle of the element of `selector` whose text is `text`.
  rtBoxText(selector: string, text: string) {
    const el = [...rt.target.querySelectorAll(selector)].find((e) => e.textContent!.trim() === text);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  // What's under a point of the window (inside the runtime's root, past the host page), for a test's message: the
  // element's tag and classes, and those of the nearest space chip, row or folder it's in.
  rtAt(x: number, y: number) {
    const el = (rt.target.elementFromPoint ? rt.target.elementFromPoint(x, y) : document.elementFromPoint(x, y)) ?? null;
    const describe = (e: Element | null) => (e ? `${e.localName}${e.classList?.length ? `.${[...e.classList].join('.')}` : ''}` : null);
    return { at: describe(el), in: describe(el?.closest?.('.chip, .tab, .folder-head') ?? null), viewport: [innerWidth, innerHeight] };
  },
  // Whether what's under the middle of the element of `selector` is that element (or in it): not covered, not moved.
  rtHit(selector: string, nth = 0) {
    const el = rt.target.querySelectorAll(selector)[nth];
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = rt.target.elementFromPoint ? rt.target.elementFromPoint(x, y) : document.elementFromPoint(x, y);
    return !!hit && (hit === el || el.contains(hit));
  },
  // The runtime's notes (host.note) since it was mounted, for a test's message.
  rtNotes() { return [...rt.notes]; },
  rtClasses(selector: string, nth = 0) { const el = rt.target.querySelectorAll(selector)[nth]; return el ? [...el.classList] : null; },
  rtMarked() { return ['m-dragging', 'm-drop-before', 'm-drop-after', 'm-drop-into', 'm-drop-end', 'm-drag-ghost'].map((c) => [c, rt.target.querySelectorAll(`.${c}`).length]).filter(([, n]) => n); },
  rtScrollTop(selector: string) { return rt.target.querySelector(selector)?.scrollTop ?? null; },
  rtStyle(selector: string, prop: string) { const el = rt.target.querySelector<HTMLElement>(selector); return el ? el.style.getPropertyValue(prop) : null; },
  rtSentClear() { rt.host.sent.length = 0; rt.host.layouts.length = 0; },
  rtLayoutsAll() { return rt.host.layouts.map((l) => l.insets.left); },
  rtLayoutNow() { return rt.runtime!.measure(); },
  rtMoveGround(g: Layout | null, start = false) { rt.runtime!.moveGround(g, start); },
  // Each place reported, its left and right insets.
  rtPlaces() { return rt.host.layouts.map((l) => [l.insets.left, l.insets.right]); },
  // The host told a change of the sidebar's width began (true) or is over (false), each with the last left inset reported by then.
  rtResizing() { return rt.resizing.slice(); },
  rtDisplay(selector: string) { const el = rt.target.querySelector(selector); return el ? getComputedStyle(el).display : null; },
  rtState() { return rt.mock.state; },
  // How long fingers resting mid-swipe are held before it's taken as a lift (behaviors/swipe.ts; 2000 ms): a test whose
  // steps can take longer than that on a loaded Mac stretches it.
  rtSwipeHeldMax(ms: number) { swipeTimes.heldMaxMs = ms; },
  // A trackpad's sideways scroll over an element: `count` wheel events of
  // `dx` px, 16 ms apart (Playwright's own wheel is a mouse's).
  // A trackpad's phase as Margin.app tells it (app/shared/host/overlay.ts `m-wheel-phase`).
  rtWheelPhase(phase: string) { document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase } })); },
  // A steady flick, as the app reports it at lift. The trackpad's samples are on its own clock, independent
  // of how long WebKit took to draw a frame or the test runner took to read it (overlay.ts, m-wheel-phase).
  rtFlickLift(n: number, dx: number) {
    const tail = Array.from({ length: n }, (_, i) => [i * 16, (i + 1) * dx]);
    const moves = { n, dx: n * dx, dy: 0, up: n * 16, tail };
    document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase: 'ended', moves } }));
  },
  // Wheel events of these deltas over `selector`, `gap` ms apart.
  async rtTrackpadRun(selector: string, deltas: number[], gap = 16, clock: 'page' | 'trackpad' = 'page') {
    const el = rt.target.querySelector(selector)!;
    // A flick's speed comes from the samples, as in rtFlickLift. A busy page can deliver them late.
    const first = performance.now();
    for (const [index, dx] of deltas.entries()) {
      const event = new WheelEvent('wheel', { deltaX: dx, deltaY: 0, deltaMode: 0, bubbles: true, cancelable: true, composed: true });
      if (clock === 'trackpad') Object.defineProperty(event, 'timeStamp', { value: first + index * gap });
      el.dispatchEvent(event);
      await new Promise((r) => setTimeout(r, gap));
    }
  },
  // The swipe's part each frame for `ms`: its offset (px) and whether it's settling, and the moving part's transition.
  async rtSwipeTrace(selector: string, ms: number) {
    const el = rt.target.querySelector(selector) as HTMLElement;
    // `drawn`: where the moving part is on screen (its computed transform's x: mid-transition, the browser's own value).
    const out: { t: number, offset: number | null, drawn: number | null, settle: string, from: string, settling: boolean, swiping: boolean }[] = [];
    const t0 = performance.now();
    await new Promise<void>((done) => {
      const frame = () => {
        const v = el.style.getPropertyValue('--m-swipe-offset');
        const pane = el.querySelector('.space-pane:not(.m-swipe-ghost)');
        const m = pane ? /matrix\(([^)]+)\)/.exec(getComputedStyle(pane).transform) : null;
        out.push({ t: performance.now() - t0, offset: v ? parseFloat(v) : null, drawn: m ? parseFloat(m[1].split(',')[4]) : null, settle: el.style.getPropertyValue('--m-swipe-settle'), from: el.style.getPropertyValue('--m-swipe-from'), settling: el.classList.contains('m-settling'), swiping: el.classList.contains('m-swiping') });
        if (performance.now() - t0 < ms) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    return out;
  },
  async rtTrackpad(selector: string, dx: number, count: number) {
    const el = rt.target.querySelector(selector)!;
    for (let i = 0; i < count; i++) {
      el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: 0, deltaMode: 0, bubbles: true, cancelable: true, composed: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
  },
  // --- The space swipe's settle read where it's drawn, not at a fixed frame (arcadia.test.ts; a slow machine's frames
  // land anywhere in a settle that runs in real time) ---
  // As rtPhaseRead, the phase sent in the first frame whose read meets `when`: the settle running, drawn below `below`
  // and above `above` (px), and with `moving`, drawn elsewhere than at the frame before while settling then too (under
  // way, not at its first frame). Null when the settle ends first, or none has begun after `ms`: no frame landed there,
  // and the test makes its gesture again.
  // (`toward`: moving that way only, -1 toward the next space: a settle heading back where it set out from is another.)
  rtPhaseReadWhen(selector: string, phase: string, when: { below?: number, above?: number, moving?: boolean, toward?: number }, ms = 3000) {
    const el = rt.target.querySelector(selector) as HTMLElement;
    const read = () => {
      const pane = el.querySelector('.space-pane:not(.m-swipe-ghost)');
      const m = pane ? /matrix\(([^)]+)\)/.exec(getComputedStyle(pane).transform) : null;
      return { drawn: m ? parseFloat(m[1].split(',')[4]) : 0, at: performance.now(), settling: el.classList.contains('m-settling'), swiping: el.classList.contains('m-swiping'), space: (rt.runtime!.vm as any)?.space?.id as string };
    };
    type Read = ReturnType<typeof read>;
    return new Promise<{ prev: Read, before: Read, after: Read } | null>((done) => {
      let prev = read();
      let seen = prev.settling;
      const t0 = prev.at;
      const frame = () => requestAnimationFrame(() => {
        const before = read();
        const there = before.settling && (when.below === undefined || before.drawn < when.below) && (when.above === undefined || before.drawn > when.above)
          && (!when.moving || (prev.settling && Math.abs(before.drawn - prev.drawn) > 0.5))
          && (when.toward === undefined || (prev.settling && Math.sign(before.drawn - prev.drawn) === when.toward));
        if (!there) {
          if ((seen && !before.settling) || before.at - t0 > ms) return done(null);
          seen ||= before.settling;
          prev = before;
          return frame();
        }
        document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase } }));
        done({ prev, before, after: read() });
      });
      frame();
    });
  },
  // As rtSwipeTrace, each frame also with what the browser is running: the moving part (`pane`) and its settle's
  // animation (`anim`, `fill` its fill) as ids that stay the same while they do, that transition's own time and progress, and the
  // document's timeline: a settle drawn out of order says whether it was restarted, replaced or read at an earlier time.
  async rtSwipeTraceTimed(selector: string, ms: number) {
    const el = rt.target.querySelector(selector) as HTMLElement;
    const ids = new WeakMap<object, number>();
    let count = 0;
    const idOf = (o: object | null | undefined) => { if (!o) return null; if (!ids.has(o)) ids.set(o, ++count); return ids.get(o)!; };
    const out: { t: number, offset: number | null, drawn: number | null, settle: string, settling: boolean, swiping: boolean, pane: number | null, anim: number | null, fill: string | null, animTime: number | null, progress: number | null, timeline: number | null }[] = [];
    const t0 = performance.now();
    await new Promise<void>((done) => {
      const frame = () => {
        const v = el.style.getPropertyValue('--m-swipe-offset');
        const pane = el.querySelector('.space-pane:not(.m-swipe-ghost)');
        const m = pane ? /matrix\(([^)]+)\)/.exec(getComputedStyle(pane).transform) : null;
        const anim = pane?.getAnimations().find((a) => (a as CSSAnimation).animationName || (a as CSSTransition).transitionProperty === 'transform') ?? null;
        out.push({
          t: performance.now() - t0, offset: v ? parseFloat(v) : null, drawn: m ? parseFloat(m[1].split(',')[4]) : null, settle: el.style.getPropertyValue('--m-swipe-settle'), settling: el.classList.contains('m-settling'), swiping: el.classList.contains('m-swiping'),
          pane: idOf(pane), anim: idOf(anim), fill: anim?.effect?.getTiming().fill ?? null, animTime: anim ? Number(anim.currentTime) : null, progress: anim?.effect?.getComputedTiming().progress ?? null, timeline: document.timeline.currentTime === null ? null : Number(document.timeline.currentTime),
        });
        if (performance.now() - t0 < ms) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    return out;
  },
  // --- (end of the space swipe's settle reads) ---
  // The background's answer to a request, as storage brings it back.
  rtApply(op: MockOp, ...args: unknown[]) { (rt.mock[op] as (...a: unknown[]) => unknown)(...args); rt.host.setState(rt.mock.state); },
  // Every tab of the window loading, or none (Margin.app's host marks them from the copy's `loading` push).
  rtLoading(on: boolean) {
    const tabs: Record<number, MockTab> = Object.fromEntries(Object.entries(rt.mock.state.tabs).map(([id, t]) => [id, { ...t, loading: !!on }]));
    rt.mock.state = { ...rt.mock.state, tabs };
    rt.host.setState(rt.mock.state);
    return Object.values(tabs).filter((t) => t.loading).length;
  },
  // The page card's state as the theme's root has it now (`m-page-state`).
  rtPageStateNow() { return rt.runtime!.view.rootElement()?.getAttribute('m-page-state') ?? null; },
  rtComputed(selector: string, prop: string) { const el = rt.target.querySelector(selector); return el ? getComputedStyle(el).getPropertyValue(prop) : null; },
  rtComputedNth(selector: string, nth: number, prop: string) { const el = rt.target.querySelectorAll(selector)[nth]; return el ? getComputedStyle(el).getPropertyValue(prop) : null; },
  // Whether an element is drawn: in the layout, not hidden, not transparent.
  // Drawn, whatever its opacity this instant: for what blinks or fades, which rtVisible would call hidden in the moment
  // it's faded out.
  rtShown(selector: string) {
    const el = rt.target.querySelector(selector);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility === 'visible' && s.display !== 'none';
  },
  rtVisible(selector: string) {
    const el = rt.target.querySelector(selector);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility === 'visible' && Number(s.opacity) > 0 && s.display !== 'none';
  },
  rtFolderRename(folderId: string, name: string) { rt.mock.state = { ...rt.mock.state, folders: rt.mock.state.folders.map((f) => (f.id === folderId ? { ...f, name } : f)) }; rt.host.setState(rt.mock.state); },
  // The tab in front, the space's tabs, and the mini player the view model has (mini-player.test.ts).
  // The preview card (ui/behaviors/card.ts): the app's word on it, as the overlay passes it on; where its page is measured.
  rtCard(peek: unknown, opts?: { into?: boolean, gone?: boolean }) { return rt.runtime!.card.show(peek, opts); },
  rtPeekPage() { return rt.runtime!.measurePeekPage(); },
  rtPeekVm() { const p = rt.runtime!.vm!.preview; return p ? { loading: p.loading, ready: p.ready, closing: p.closing, quickTab: p.quickTab, host: p.host, url: p.url } : null; },
  // (Out of the clicked link and back, ui/card-motion.ts: on its way, and the app's `peek.grown` words so far.)
  rtPeekMorph() { const p = rt.runtime!.vm!.preview; return { morphing: !!p?.morphing, grown: rt.host.performed.filter((x) => x.name === 'peek.grown').length }; },
  rtMedia() { const vm = rt.runtime!.vm!; return { front: vm.tab?.id ?? null, today: vm.space.today.map((t) => t.id), media: vm.media ? { tabId: vm.media.tabId, title: vm.media.title, paused: vm.media.paused } : null }; },
  // No tab audible (as Margin.app's state has none: its mini player is the copies' `media` push only).
  rtSilence() {
    rt.mock.state = { ...rt.mock.state, tabs: Object.fromEntries(Object.entries(rt.mock.state.tabs).map(([k, t]) => [k, { ...t, audible: false }])) };
    rt.host.setState(rt.mock.state);
  },
  // Split View (split-view.test.ts): a split of these tabs (the browser's ids, as a pane can be named), the first in
  // front; what Margin laid out in <m-page> (its panes, by id, with their boxes; the dividers) and the last layout's
  // panes as the host was told them; the panes' windows' minimums as Margin.app says them (`paneMin`).
  rtSplit(tabs: number[], { axis = 'horizontal', ratios = null as number[] | null, id = 'spv-1', tree = null as unknown, front: first = null as number | null } = {}) {
    const front = first ?? tabs[0];
    rt.mock.state = {
      ...rt.mock.state,
      tabs: Object.fromEntries(Object.entries(rt.mock.state.tabs).map(([k, t]) => [k, { ...t, active: Number(k) === front ? true : (t.windowId === 1 ? false : t.active) }])),
      splits: [{ id, spaceId: rt.mock.state.tabSpace[front], axis, panes: tabs.map(String), ratios: ratios ?? tabs.map(() => 1 / tabs.length), ...(tree ? { tree } : {}) }],
    } as typeof rt.mock.state;
    rt.host.setState(rt.mock.state);
    return rt.runtime!.vm!.split ? { id: rt.runtime!.vm!.split.id, panes: rt.runtime!.vm!.split.panes.map((p) => p.id) } : null;
  },
  // The sidebar's first split row and its first tab row as drawn (the split's row, 2026-11-29): each one's box and
  // look, the line between the split's panes (its second pane's ::before), each pane's part.
  rtSplitRow() {
    const look = (el: Element | null) => {
      if (!el) return null;
      const st = getComputedStyle(el), b = el.getBoundingClientRect();
      return { height: b.height, width: b.width, background: st.backgroundColor, shadow: st.boxShadow, radius: st.borderTopLeftRadius, fontSize: st.fontSize };
    };
    const row = rt.target.querySelector('.split-row');
    const second = row?.querySelectorAll('.split-pane-btn')[1] ?? null;
    const line = second ? getComputedStyle(second, '::before') : null;
    const firstIcon = row?.querySelector('.split-pane-btn .avatar')?.getBoundingClientRect() ?? null;
    const tab = rt.target.querySelector('.margin-sidebar .tab:not(.active)');
    const tabIcon = tab?.querySelector('.avatar')?.getBoundingClientRect() ?? null;
    return {
      active: !!row?.classList.contains('active'),
      row: look(row), tab: look(tab), activeTab: look(rt.target.querySelector('.margin-sidebar .tab.active')),
      title: row ? getComputedStyle(row.querySelector('.split-pane-btn .title')!).fontSize : null,
      line: line && second ? { content: line.content, width: line.width, height: second.getBoundingClientRect().height - (parseFloat(line.top) || 0) - (parseFloat(line.bottom) || 0), background: line.backgroundColor } : null,
      iconLeft: firstIcon && row ? firstIcon.left - row.getBoundingClientRect().left : null,
      tabIconLeft: tabIcon && tab ? tabIcon.left - tab.getBoundingClientRect().left : null,
      parts: [...(row?.querySelectorAll('.split-pane-btn') ?? [])].map((el) => look(el)!),
    };
  },
  // A split's tree as drawn (docs/FLEX-SPLIT.md step 3): its groups (each node below the root), dividers and panes, each
  // with its box; the layout last sent.
  rtSplitTree() {
    const page = rt.target.querySelector('m-page');
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    return {
      axis: page?.getAttribute('m-split') ?? null,
      groups: [...(page?.querySelectorAll('m-split-group') ?? [])].map((g) => ({ path: g.getAttribute('m-path'), axis: g.getAttribute('m-split'), parent: g.parentElement?.localName ?? null, ...box(g) })),
      dividers: [...(page?.querySelectorAll('m-divider') ?? [])].map((d) => ({ path: d.getAttribute('m-path'), axis: d.getAttribute('m-axis'), index: d.getAttribute('m-index'), cursor: getComputedStyle(d).cursor, band: d.hasAttribute('m-band'), ...box(d) })),
      panes: [...(page?.querySelectorAll('m-pane') ?? [])].map((p) => ({ id: p.getAttribute('m-pane-id'), index: p.getAttribute('m-index'), clip: getComputedStyle(p, '::before').clipPath, ...box(p) })),
      layout: (rt.host.layouts.at(-1) as { split?: string, panes?: { id: string, rect: number[] }[] } | undefined)?.panes ?? null,
    };
  },
  // A split's panes' own toolbars (behaviors/toolbar.ts): each bar's box, whether it's a pane's not focused (`face`), where
  // it lies (`room`: over a top pane or a stacked pane's band), its tools and whether it takes the pointer; each pane's
  // box, whether it has a bar and its strip cover's visibility; the bands under a bar; the root's toolbar attributes.
  // Each pane with a bar (behaviors/toolbar.ts): its card round bar and page (`m-pane-card`: its top, shadow and corner),
  // its bar's top, what's drawn on its own box, and whether it's drawn above its bar.
  rtPaneCards() {
    const page = rt.target.querySelector('m-page') as HTMLElement | null;
    if (!page) return [];
    const near = (a: DOMRect, b: DOMRect) => Math.abs(a.left - b.left) < 1.5 && Math.abs(a.width - b.width) < 1.5;
    return [...page.querySelectorAll('m-pane[m-tools]')].map((p) => {
      const r = p.getBoundingClientRect();
      const card = [...page.querySelectorAll(':scope > m-pane-card')].find((c) => { const a = c.getBoundingClientRect(); return near(a, r) && Math.abs(a.bottom - r.bottom) < 1.5; });
      // (Its own: in its column, the one ending nearest its top, past it by a strip at most.)
      const bar = [...page.querySelectorAll(':scope > m-page-toolbar[m-in-pane]')].filter((t) => { const a = t.getBoundingClientRect(); return near(a, r) && a.top <= r.top + 0.5; })
        .sort((x, y) => Math.abs(x.getBoundingClientRect().bottom - r.top) - Math.abs(y.getBoundingClientRect().bottom - r.top))[0];
      const cs = getComputedStyle(p);
      return {
        id: p.getAttribute('m-pane-id'), focused: p.hasAttribute('m-focused'), own: cs.boxShadow, radius: cs.borderTopLeftRadius,
        card: card ? { top: card.getBoundingClientRect().top, shadow: getComputedStyle(card).boxShadow, radius: getComputedStyle(card).borderTopLeftRadius } : null,
        bar: bar ? bar.getBoundingClientRect().top : null,
        above: Number(cs.zIndex) > Number(bar ? getComputedStyle(bar).zIndex : 0),
      };
    });
  },
  rtPaneCardCount() {
    const page = rt.target.querySelector('m-page') as HTMLElement | null;
    return { cards: page?.querySelectorAll(':scope > m-pane-card').length ?? 0, off: page?.querySelectorAll('m-pane[m-tools-card]').length ?? 0 };
  },
  rtPaneToolbars() {
    const page = rt.target.querySelector('m-page') as HTMLElement | null;
    const root = rt.runtime!.view.rootElement();
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
    return {
      page: page ? box(page) : null,
      pageToolbar: root?.getAttribute('m-page-toolbar') ?? null,
      // (The sidebar's address and its site controls: the toolbar off, the focused pane's.)
      sidebar: { address: root?.querySelector('.address, .m-toolbar-address')?.textContent?.trim() ?? null, siteTools: !!root?.querySelector('m-site-tools [data-tool=controls]') },
      front: rt.runtime!.vm?.tab ? String(rt.runtime!.vm.tab.id) : null,
      bars: [...(page?.querySelectorAll(':scope > m-page-toolbar') ?? [])].map((b) => ({
        face: b.hasAttribute('m-face'), room: b.getAttribute('m-in-pane'), hidden: getComputedStyle(b).visibility === 'hidden',
        pointer: getComputedStyle(b).pointerEvents, z: getComputedStyle(b).zIndex, tools: [...b.querySelectorAll('[data-tool]')].map((t) => t.getAttribute('data-tool')),
        address: b.querySelector('.m-tool-url')?.textContent ?? null, label: b.getAttribute('aria-label'), ...box(b),
      })),
      panes: [...(page?.querySelectorAll('m-pane') ?? [])].map((p) => ({
        id: p.getAttribute('m-pane-id'), focused: p.hasAttribute('m-focused'), tools: p.hasAttribute('m-tools'),
        host: rt.runtime!.vm?.split?.panes.find((v) => String(v.id) === p.getAttribute('m-pane-id'))?.host ?? null,
        strip: (() => { const c = p.querySelector(':scope > m-chrome > m-chrome-bar'); return c ? getComputedStyle(c).visibility : null; })(), ...box(p),
      })),
      bands: [...(page?.querySelectorAll('m-divider[m-band]') ?? [])].map((d) => ({ under: d.hasAttribute('m-tools-over'), ...box(d) })),
    };
  },
  // A split's key as Margin.app's runs it (docs/FLEX-SPLIT.md step 4): the pane beside the focused one toward `dir`
  // focused, or the focused one moved there; whether it did, and what the host was asked.
  rtSplitKey(verb: 'focus' | 'move', dir: 'left' | 'right' | 'top' | 'bottom') {
    rt.host.sent.length = 0;
    const did = rt.runtime!.splitPanes[verb](dir);
    return { did, sent: rt.host.sent.map((s): [string, any] => [s.type, s.payload]) };
  },
  rtNoSplit() { rt.mock.state = { ...rt.mock.state, splits: [] } as typeof rt.mock.state; rt.host.setState(rt.mock.state); },
  rtPanePaint() {
    const d = rt.target.querySelector('m-page m-divider[m-dragging]') ?? rt.target.querySelector('m-page m-divider')!;
    const p = rt.target.querySelector('m-page m-pane')!;
    const grip = getComputedStyle(d, '::after');
    return { shift: grip.translate, hidden: grip.visibility === 'hidden', drawn: grip.opacity !== '0', right: getComputedStyle(p, '::after').right };
  },
  rtPanes() {
    const page = rt.target.querySelector('m-page');
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    return {
      axis: page?.getAttribute('m-split') ?? null,
      split: page?.getAttribute('m-split-id') ?? null,
      panes: [...(page?.querySelectorAll(':scope > m-pane') ?? [])].map((p) => {
        const st = getComputedStyle(p), mask = getComputedStyle(p, '::before'), inner = getComputedStyle(p, '::after');
        // (`ring`: its own shadows outside it; `inner`: one drawn inside it, over its window's edge, Arcadia's;
        // `lines`: how many a frame round it is drawn in, MS-DOS's.)
        return { id: p.getAttribute('m-pane-id'), focused: p.hasAttribute('m-focused'), ...box(p), ring: st.boxShadow, z: st.zIndex,
          inner: inner.content && inner.content !== 'none' ? inner.boxShadow : 'none', lines: inner.backgroundImage.split('linear-gradient').length - 1,
          radii: [st.borderTopLeftRadius, st.borderTopRightRadius, st.borderBottomRightRadius, st.borderBottomLeftRadius].map((v) => parseFloat(v) || 0),
          mask: { clip: mask.clipPath, shadow: mask.boxShadow, radius: parseFloat(mask.borderTopLeftRadius) || 0 } };
      }),
      // (The theme's space colour, `--space-shown`, as a computed colour (none: the theme has none).)
      spaceColor: (() => {
        const v = page ? getComputedStyle(page).getPropertyValue('--space-shown').trim() : '';
        if (!page || !v) return null;
        const d = document.createElement('i');
        d.style.color = v;
        page.appendChild(d);
        const c = getComputedStyle(d).color;
        d.remove();
        return c;
      })(),
      // (The page card's corner inside its border: what a pane's corners match.)
      pageRadius: page ? Math.max(0, (parseFloat(getComputedStyle(page).borderTopLeftRadius) || 0) - (parseFloat(getComputedStyle(page).borderTopWidth) || 0)) : 0,
      // (A new split's own drawing held back until its windows are in place: behaviors/split.ts.)
      moving: !!page?.hasAttribute('m-moving'),
      dividers: [...(page?.querySelectorAll(':scope > m-divider') ?? [])].map((d) => ({ ...box(d), visibility: getComputedStyle(d).visibility, background: getComputedStyle(d).backgroundColor, gripZ: getComputedStyle(d, '::after').zIndex, cursor: getComputedStyle(d).cursor, grip: `${getComputedStyle(d, '::after').backgroundColor}|${getComputedStyle(d, '::after').backgroundImage}`, role: d.getAttribute('role'),
        band: d.hasAttribute('m-band'), label: d.querySelector('m-band-title')?.textContent ?? null, labelBox: (() => { const l = d.querySelector('m-band-title'); return l ? box(l) : null; })(), labelColor: (() => { const l = d.querySelector('m-band-title'); return l ? getComputedStyle(l).color : null; })() })),
      layout: (rt.host.layouts.at(-1) as { split?: string, panes?: { id: string, rect: number[] }[] } | undefined)?.panes ?? null,
      layoutSplit: (rt.host.layouts.at(-1) as { split?: string } | undefined)?.split ?? null,
    };
  },
  // The hosted windows on screen as Margin.app says them (`hostedFrames`, the overlay's: host-app.ts setHostedFrames),
  // each box in the content's coordinates; `atPanes`: one window at each pane drawn now.
  rtHostedFrames(list: { role: string, box: { left: number, top: number, right: number, bottom: number } }[] | 'atPanes') {
    const c = ((rt.target.getRootNode?.() as ShadowRoot | Document) as { host?: Element }).host?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const frames = list === 'atPanes'
      ? [...rt.target.querySelectorAll('m-page m-pane')].map((p) => { const b = p.getBoundingClientRect(); return { role: 'pane', box: { left: b.left - c.left, top: b.top - c.top, right: b.right - c.left, bottom: b.bottom - c.top } }; })
      : list;
    Object.assign(rt.host, { hostedFrames: frames });
    rt.host.setState(rt.mock.state);
  },
  rtPaneMin(items: Record<string, readonly [number, number]>) { Object.assign(rt.host, { paneMinimums: items }); rt.host.setState(rt.mock.state); },
  // The pane whose window has its browser's toolbar in it, and the least that window takes (Margin.app's `paneOpens`).
  rtPaneOpens(its: { item: string, need: readonly [number, number] } | null) { Object.assign(rt.host, { paneOpens: its }); rt.host.setState(rt.mock.state); },
  // A split's panes as tiles in Margin's Space (the hello's `paneTiles`): a cut one's rest across past its pane's end.
  rtPaneTiles(on: boolean) { Object.assign(rt.host, { paneTiles: on }); rt.host.setState(rt.mock.state); },
  // A split's panes' floors as Margin.app says them (`paneMin`'s `[w,h,1]`: a window-mode window's own size, docs/PEEK-SPLIT.md §4c).
  rtPaneFloors(items: Record<string, readonly [number, number]>) { Object.assign(rt.host, { paneFloors: items }); rt.host.setState(rt.mock.state); },
  // Every app's windows' known minimum as Margin.app says them (`appMin`: `web` for the web pages Safari hosts), whether
  // a window of it is open or not.
  rtAppMin(apps: Record<string, readonly [number, number]>) { Object.assign(rt.host, { appMinimums: apps }); rt.host.setState(rt.mock.state); },
  // The band above a stacked pane's window as Margin.app says it (`hostBand`: Windows' Chrome and Edge), 0: Safari's own.
  rtPaneBand(band: number) { Object.assign(rt.host, { paneBand: band }); rt.host.setState(rt.mock.state); },
  // Safari's windows without their toolbar as Margin.app says it (`hostBare`, SafariBare.swift): no band above a
  // stacked Safari pane.
  rtSafariBare(on: boolean) { Object.assign(rt.host, { safariBare: on }); rt.host.setState(rt.mock.state); },
  // A value set on the theme's root with no render (a space's slide sets its blend so, frame by frame): null, taken off.
  rtRootStyle(name: string, value: string | null) {
    const root = rt.runtime!.view.rootElement() as HTMLElement | null;
    if (value === null) root?.style.removeProperty(name); else root?.style.setProperty(name, value);
  },
  // The host of the tab in front (the focused pane's), as the toolbar reads it for a developer site.
  rtFrontHost() { const url = rt.runtime!.vm?.tab?.url; try { return url ? new URL(url).hostname : null; } catch { return null; } },
  // Stacked ⇄ side by side (the UI's `split.toggleAxis`) with the page area as Margin.app last measured it: what was sent,
  // and the toast shown.
  rtSplitAxis(splitId: string, width: number, height = 800) {
    Object.assign(rt.host, { layout: { container: { width, height }, insets: { left: 0, top: 0, right: 0, bottom: 0 } } });
    rt.host.sent.length = 0;
    rt.runtime!.dispatch('split.toggleAxis', splitId, 'behavior');
    return { sent: rt.host.sent.map((s) => s.type), toast: rt.runtime!.vm?.toast?.text ?? null };
  },
  // A split pane's window opening (Margin.app's `paneLoading`): its item (the pane's id) and name; null: none. What each
  // pane draws then: whether it's loading, its loader's box, words and spinner.
  // What takes the pointer over the page's place, as Margin.app is told it (host-app.ts hitRects over m-page's box).
  rtPageHits() {
    const root = rt.target.querySelector('m-page')?.closest('[m-theme-root], .m-root') ?? rt.target.firstElementChild ?? rt.target;
    const p = rt.target.querySelector('m-page')!.getBoundingClientRect();
    return hitRects(root as Element, { left: p.left, top: p.top, right: p.right, bottom: p.bottom }).rects;
  },
  // Each pane: its box and its arrow (docs/FLEX-SPLIT.md step 1): on which edge, pointing back or not, shown, taking the
  // pointer, inside its box, its middle, its label and colours.
  rtPaneArrows() {
    return [...rt.target.querySelectorAll('m-page m-pane')].map((p) => {
      const pb = p.getBoundingClientRect();
      const a = p.querySelector(':scope > m-pane-open');
      const arrow = a ? (() => {
        const st = getComputedStyle(a), b = a.getBoundingClientRect();
        return { edge: a.getAttribute('m-edge'), opened: a.hasAttribute('m-opened'), shown: st.visibility === 'visible' && b.width > 0 && Number(st.opacity) > 0.5, pointer: st.pointerEvents,
          inside: b.left >= pb.left - 0.5 && b.right <= pb.right + 0.5 && b.top >= pb.top - 0.5 && b.bottom <= pb.bottom + 0.5,
          x: b.left + b.width / 2, y: b.top + b.height / 2, left: b.left - pb.left, right: pb.right - b.right, top: b.top - pb.top, bottom: pb.bottom - b.bottom,
          label: a.getAttribute('aria-label'), color: st.color, background: st.backgroundColor };
      })() : null;
      return { id: p.getAttribute('m-pane-id'), left: pb.left, top: pb.top, width: pb.width, height: pb.height, arrow };
    });
  },
  // A split's panes kept whose window didn't open (Margin.app's `paneUnopened`): their items. What each pane draws then:
  // whether it says so, its words, its Try Again (its middle, inside the pane), its colours and whether it takes the
  // pointer.
  rtPanesUnopened(items: string[], whys: Record<string, string> = {}) { Object.assign(rt.host, { panesUnopened: items, paneWhys: whys }); rt.host.setState(rt.mock.state); },
  // Margin's bar over a hosted window's own top band (host-app.ts `withStrip`, behaviors/chrome.ts), by item; what each
  // `<m-chrome>` draws: its box, its bar, its words and colours.
  rtHostChrome(map: Record<string, { bar: number }>) {
    Object.assign(rt.host as any, { hostChrome: map });
    rt.host.setState(rt.mock.state);
  },
  // The bar's background and text colour as sRGB [r, g, b, a] (0-255, alpha 0-1, through a canvas: themes may
  // use color-mix or oklch), for contrast checks.
  rtChromeColors() {
    const rgba = (c: string): number[] => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 1;
      const x = cv.getContext('2d')!;
      x.clearRect(0, 0, 1, 1);
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = x.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const of = (sel: string) => {
      const e = rt.target.querySelector(`m-page m-chrome ${sel}`);
      if (!e) return null;
      const st = getComputedStyle(e);
      return { bg: rgba(st.backgroundColor), fg: rgba(st.color), font: st.fontFamily };
    };
    return { bar: of('m-chrome-bar') };
  },
  rtChromeCovers() {
    return [...rt.target.querySelectorAll('m-page m-chrome')].map((c) => {
      const box = c.parentElement!;
      const bb = box.getBoundingClientRect();
      const part = (sel: string) => {
        const e = c.querySelector(sel);
        if (!e) return null;
        const b = e.getBoundingClientRect(), st = getComputedStyle(e);
        return { left: b.left, top: b.top, width: b.width, height: b.height, visible: st.visibility === 'visible' && b.width > 0 && b.height > 0,
          pointer: st.pointerEvents, background: st.backgroundColor, color: st.color, text: e.textContent,
          inside: b.left >= bb.left - 0.5 && b.right <= bb.right + 0.5 && b.top >= bb.top - 0.5 && b.bottom <= bb.bottom + 0.5 };
      };
      return { item: c.getAttribute('m-item'), inPane: box.localName === 'm-pane', box: { left: bb.left, top: bb.top, width: bb.width, height: bb.height },
        bar: part('m-chrome-bar'), title: c.querySelector('m-chrome-title')?.textContent ?? null };
    });
  },
  rtPaneWords() {
    const page = rt.target.querySelector('m-page');
    return [...(page?.querySelectorAll(':scope > m-pane') ?? [])].map((p) => {
      const u = p.querySelector(':scope > m-pane-unopened');
      const r = u?.querySelector('m-pane-retry');
      const pb = p.getBoundingClientRect();
      const st = u ? getComputedStyle(u) : null, b = u?.getBoundingClientRect(), rb = r?.getBoundingClientRect();
      return { id: p.getAttribute('m-pane-id'), unopened: p.hasAttribute('m-unopened'), text: u?.querySelector('m-pane-label')?.textContent ?? null,
        retry: r?.textContent ?? null, role: r?.getAttribute('role') ?? null, visible: !!st && st.visibility === 'visible' && !!b && b.width > 0,
        inside: !!b && b.left >= pb.left - 0.5 && b.right <= pb.right + 0.5 && b.top >= pb.top - 0.5 && b.bottom <= pb.bottom + 0.5,
        x: rb ? rb.left + rb.width / 2 : 0, y: rb ? rb.top + rb.height / 2 : 0, pointer: st?.pointerEvents ?? null,
        background: st?.backgroundColor ?? null, color: st?.color ?? null, loading: p.hasAttribute('m-loading') };
    });
  },
  rtPaneLoading(pane: { item: string, name: string } | null) { Object.assign(rt.host, { paneLoading: pane ? { ...pane, bundleId: null } : null }); rt.host.setState(rt.mock.state); },
  // A split's panes covered by their own loaders while its windows come (Margin.app's `panesCover`, margin-core
  // page/cover.rs): the ones still loading (each its item, name and the app whose icon it shows); []: over.
  rtPanesCover(panes: { item: string, name: string, bundleId?: string | null }[]) { Object.assign(rt.host, { panesCover: panes.map((p) => ({ bundleId: null, ...p })) }); rt.host.setState(rt.mock.state); },
  rtPaneLoaders() {
    const page = rt.target.querySelector('m-page');
    return [...(page?.querySelectorAll(':scope > m-pane') ?? [])].map((p) => {
      const l = p.querySelector('m-pane-loader');
      const b = (l ?? p).getBoundingClientRect(), pb = p.getBoundingClientRect();
      const spin = l?.querySelector('m-pane-spinner');
      return { id: p.getAttribute('m-pane-id'), loading: p.hasAttribute('m-loading'), text: l?.textContent ?? null, inside: !!l && b.left >= pb.left - 0.5 && b.right <= pb.right + 0.5 && b.top >= pb.top - 0.5 && b.bottom <= pb.bottom + 0.5,
        visible: !!l && b.width > 0 && b.height > 0 && getComputedStyle(l).visibility !== 'hidden' && getComputedStyle(l).display !== 'none', spinning: !!spin && ['', '::before', '::after'].some((part) => getComputedStyle(spin, part).animationName !== 'none'), color: l ? getComputedStyle(l).color : null, background: l ? getComputedStyle(l).backgroundColor : null,
        // (Its app's icon, shown; its box, its middle; the loader's corners against its pane's.)
        icon: (() => { const i = l?.querySelector('img[m-pane-icon]'); if (!i || !i.getAttribute('src')) return null; const ib = i.getBoundingClientRect(); return getComputedStyle(i).display !== 'none' && ib.width > 0 ? { width: ib.width, height: ib.height } : null; })(),
        box: { left: b.left, top: b.top, width: b.width, height: b.height, x: b.left + b.width / 2, y: b.top + b.height / 2 },
        radii: l ? [getComputedStyle(l).borderTopLeftRadius, getComputedStyle(p).borderTopLeftRadius].map((v) => parseFloat(v) || 0) : null };
    });
  },
  // Add to Split View (the UI's `split.add`) with the page area `width` wide as Margin.app last measured it: what was
  // sent, and the toast shown.
  rtSplitAdd(tabId: number | string, width: number, height = 800) {
    Object.assign(rt.host, { layout: { container: { width, height }, insets: { left: 0, top: 0, right: 0, bottom: 0 } } });
    rt.host.sent.length = 0;
    rt.notes.length = 0;
    rt.runtime!.dispatch('split.add', tabId, 'behavior');
    return { sent: rt.host.sent.map((s) => s.type), toast: rt.runtime!.vm?.toast?.text ?? null, note: rt.notes.at(-1) ?? null };
  },
  // A kept item (Margin.app's library: a web page's, or an app's `app://<bundle id>`) in the state, in the front tab's
  // space, used last at `lastActive` (the selected one: `wasActive`).
  // `row`: open in Margin's window, as a row of that number (`tabs[row]`, its `mid` the item) instead.
  rtKept(id: string, url: string, { lastActive = 0, wasActive = false, name = '', row = null as number | null } = {}) {
    const s = rt.mock.state as any;
    const front = Object.values(s.tabs as Record<string, any>).find((t) => t.active)?.id;
    const app = /^app:\/\/([^/?#]+)/.exec(url)?.[1];
    // (Open: a row, no longer among the kept ones, as Margin.app puts it (HostedSession `liveTab`).)
    if (row == null) s.keptTabs = { ...(s.keptTabs ?? {}), [id]: { id, url, title: name || url, spaceId: s.tabSpace[front], lastActive, wasActive, target: app ? { kind: 'app', bundleId: app, name } : { kind: 'web', browser: 'safari', profile: null } } };
    else {
      s.tabs = { ...s.tabs, [row]: { ...(s.tabs[front] ?? {}), id: row, url, title: name || url, active: wasActive, lastActive, mid: id } };
      s.tabSpace = { ...s.tabSpace, [row]: s.tabSpace[front] };
    }
    rt.host.setState(rt.mock.state);
  },
  // What Margin's core picks for a click (the state's `picks`, margin-core library/picks.rs), as the core would say it;
  // `splits`: the state's splits of items (in the front tab's space), when given.
  rtPicks(picks: { spaces?: Record<string, string>, afterClose?: Record<string, string>, splitWith?: Record<string, string> }, splits: { id: string, panes: string[] }[] | null = null) {
    const s = rt.mock.state as any;
    const front = Object.values(s.tabs as Record<string, any>).find((t) => t.active)?.id;
    s.picks = { spaces: {}, afterClose: {}, splitWith: {}, ...picks };
    if (splits) s.splits = splits.map((g) => ({ spaceId: s.tabSpace[front], axis: 'horizontal', ratios: g.panes.map(() => 1 / g.panes.length), ...g }));
    rt.host.setState(rt.mock.state);
  },
  // Each space's row a switch shows, said as Margin's core says it (`picks.spaces`, its items by id): here the space's
  // open tab in window 1 used last (the fixture's stand-in for the core's answer), named as an item (`mid`).
  rtSpaceFronts() {
    const s = rt.mock.state as any;
    const tabs = { ...s.tabs };
    const spaces: Record<string, string> = {};
    for (const sp of s.spaces as { id: string }[]) {
      const best = Object.values(tabs as Record<string, any>).filter((t) => t.windowId === 1 && s.tabSpace[t.id] === sp.id)
        .reduce((a: any, t: any) => (!a || (t.lastActive ?? 0) > (a.lastActive ?? 0) ? t : a), null);
      if (!best) continue;
      tabs[best.id] = { ...best, mid: `t-${best.id}` };
      spaces[sp.id] = `t-${best.id}`;
    }
    rt.mock.state = { ...s, tabs, picks: { spaces, afterClose: {}, splitWith: {} } };
    rt.host.setState(rt.mock.state);
    return spaces;
  },
  // A space's switch as Margin's core picks its row (`picks.spaces`): a kept item (not open) in `spaceId`, used long
  // before its open tabs, which the core names as the row the switch shows.
  rtSpacePick(spaceId: string, id = 't-picked') {
    const s = rt.mock.state as any;
    s.keptTabs = { ...(s.keptTabs ?? {}), [id]: { id, url: 'https://picked.example/', title: 'Picked', spaceId, lastActive: 1, wasActive: true, target: { kind: 'web', browser: 'safari', profile: null } } };
    s.picks = { spaces: { [spaceId]: id }, afterClose: {}, splitWith: {} };
    rt.host.setState(rt.mock.state);
    return Object.values(s.tabs as Record<string, any>).filter((t) => s.tabSpace[t.id] === spaceId).map((t) => t.id as number);
  },
  rtVm() { const vm = rt.runtime!.vm!; return { space: vm.space.id, sidebar: vm.window.sidebar, palette: vm.palette.open, rows: vm.palette.rows.length, today: vm.space.today.length }; },
  rtCount(selector: string) { return rt.target.querySelectorAll(selector).length; },
  // The mark of where a dragged row would drop on the page (docs/FLEX-SPLIT.md step 2): its kind, box and look; none:
  // null.
  rtDropZone() {
    const el = rt.target.querySelector('m-drop-zone');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    // (Where it's placed: its own box as set, whatever its glide there has reached; a page's zoom is 1 here.)
    const s = (el as HTMLElement).style;
    const to = { left: parseFloat(s.left), top: parseFloat(s.top), width: parseFloat(s.width), height: parseFloat(s.height) };
    return { kind: el.getAttribute('m-kind'), ...to, drawn: { left: r.left, top: r.top, width: r.width, height: r.height }, background: st.backgroundColor, events: st.pointerEvents, shown: st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0 };
  },
  // The page's box (<m-page>) and the launcher's, with the launcher's background (Margin.app's empty window).
  rtEmptyPage() {
    const box = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; };
    const launcher = rt.target.querySelector('.launcher');
    return { page: box(rt.target.querySelector('m-page')), launcher: box(launcher), background: launcher ? getComputedStyle(launcher).backgroundColor : null };
  },
  rtText(selector: string) { return [...rt.target.querySelectorAll(selector)].map((e) => e.textContent!.trim()); },
  rtTodayIds(n = 3) { return rt.runtime!.vm!.space.today.slice(0, n).map((t) => t.id); },
  // The first split row as drawn (scrolled to the middle of its list first): its box and marks, and each of its controls (its parts, `split.focus`, and what's in
  // them or beside them: a ×, a swap) with its box, whether it's shown and whether it's inside the row.
  rtSplitParts() {
    const row = [...rt.target.querySelectorAll('[data-split-id]')].find((el) => !el.classList.contains('m-drag-ghost'));
    if (!row) return null;
    row.scrollIntoView({ block: 'center' });
    const r = row.getBoundingClientRect();
    const controls = [...row.querySelectorAll('a, button')].map((el) => {
      const a = rt.runtime!.view.actionOf(el), b = el.getBoundingClientRect(), s = getComputedStyle(el), title = el.querySelector('.title')?.getBoundingClientRect();
      return {
        action: a?.name ?? null, arg: a?.arg as number | string, x: b.left + b.width / 2, y: b.top + b.height / 2, left: b.left, width: b.width, title: title ? title.left : null,
        shown: b.width > 0 && s.visibility === 'visible' && Number(s.opacity) > 0,
        inside: b.top >= r.top - 1 && b.bottom <= r.bottom + 1 && b.left >= r.left - 1 && b.right <= r.right + 1,
      };
    });
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, height: r.height, classes: [...row.classList], parts: controls.filter((c) => c.action === 'split.focus'), controls: controls.filter((c) => c.action !== 'split.focus') };
  },
  // Another space than the one shown: its id, and where its button is (in the bottom bar, or its name beside the title,
  // which the sidebar's edge may cut off: a place on it that shows, the middle first).
  rtOtherChip() {
    const spaceId = rt.runtime!.vm!.spaces.find((s) => !s.active)!.id;
    const all = [...rt.target.querySelectorAll('[m-drop], a, button')].filter((e) => { const a = rt.runtime!.view.actionOf(e); return a?.name === 'space.switch' && a.arg === spaceId; });
    for (const el of all) {
      const b = el.getBoundingClientRect();
      for (const along of [1 / 2, 1 / 4, 1 / 8, 1 / 16]) {
        const x = b.left + b.width * along, y = b.top + b.height / 2;
        if (el.contains(rt.target.elementFromPoint(x, y))) return { id: spaceId, x, y };
      }
    }
    return null;
  },
  // The sidebar's tab list as drawn, top to bottom: each tab row by its id (the row a click activates), each split row
  // as `split:<id>`, by where each is on the screen.
  rtListOrder() {
    const view = rt.runtime!.view;
    const rows: { key: string, top: number }[] = [];
    for (const el of rt.target.querySelectorAll<HTMLElement>('[m-drag], a, button')) {
      if (el.closest('.launcher, .tile, m-palette') != null) continue;
      const a = view.actionOf(el);
      const top = el.getBoundingClientRect().top;
      if (a?.name === 'tab.activate') rows.push({ key: String(a.arg), top });
      const split = el.getAttribute('data-split-id');
      if (split) rows.push({ key: `split:${split}`, top });
    }
    return rows.sort((x, y) => x.top - y.top).map((r) => r.key);
  },
  rtDispatch(name: string, arg?: unknown) { return rt.runtime!.dispatch(name, arg); },
  // --- The sidebar's empty part (ui/empty.ts, ui/behaviors/empty.ts: a double-click there opens the palette) ---
  // An empty point of the sidebar, by the rule; what's at a point as the dev hook's old selector saw it (an independent
  // look: inside a control or one of Margin's slots); the palette closed; the centre of every element a selector finds,
  // and the gaps between the first ones side by side (a bar's).
  /** Where Margin.app moves its window by a drag, as its page tells it: [x, y, width, height] each. */
  rtDrags() { return chromeRects(rt.runtime!.view.rootElement()).drags; },
  rtEmptySpot() { return rt.runtime!.emptySpot(); },
  // The spaces' column looked at every `step` points: whether a right-click there is the space's by the rule (ui/empty.ts
  // `isSideGround`), and whether something pressed or a row of a list is there, by an independent look.
  rtSidePoints(step: number) {
    const view = rt.runtime!.view, side = rt.target.querySelector('[m-swipe="spaces"]')!, r = side.getBoundingClientRect(), rows = view.rowNodes();
    const press = 'a, button, input, textarea, select, label, [contenteditable]:not([contenteditable="false"]), [m-input], [m-drag], [m-resize], [m-rename], [m-peek], [role="button"], [tabindex]:not([tabindex^="-"]), m-window-controls, m-page, m-palette, m-menu, m-editor, m-notice, m-prompt, m-toast, m-preview, m-settings, m-launcher';
    const out: { x: number, y: number, at: string, ground: boolean, pressed: boolean }[] = [];
    for (let y = Math.max(0, r.top) + 3; y < Math.min(innerHeight, r.bottom); y += step) for (let x = Math.max(0, r.left) + 3; x < r.right; x += step) {
      const el = rt.target.elementFromPoint(x, y);
      if (!el || !side.contains(el)) continue;
      let row = false;
      for (let n: Element | null = el; n && n !== side; n = n.parentElement) row ||= rows.has(n);
      const hit = el.closest(press);
      out.push({ x, y, at: `${el.localName}.${el.getAttribute('class') ?? ''}`, ground: isSideGround(view, el), pressed: row || (!!hit && side.contains(hit) && hit !== side) || !!view.actionAt(el) });
    }
    return out;
  },
  rtBusyAt(x: number, y: number) {
    const el = rt.target.elementFromPoint(x, y);
    const busy = 'a, button, input, textarea, select, [contenteditable], [m-input], [m-drag], [m-resize], [m-drag-region], [m-rename], m-drag-region, m-window-controls, m-page, m-palette, m-menu, m-editor, m-notice, m-prompt, [draggable="true"], [role="button"], [tabindex]';
    return { at: el ? el.localName + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : '') : null, busy: !el || !!el.closest(busy) };
  },
  rtClosePalette() { rt.runtime!.closePalette(); },
  // Each palette the UI opened as the palette's key does (what opened it, and whether for a new tab), taken.
  rtPaletteOpens() { return rt.paletteOpens.splice(0); },
  rtCentres(selector: string) {
    return [...rt.target.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom }));
  },
  // As Margin's own behaviors run it (the overlay's keys): its answer, awaited when it's a request's.
  rtBehavior(name: string, arg?: unknown) { return rt.runtime!.dispatch(name, arg, 'behavior'); },
  // A drop on the page sent, its mark kept until the page shows it (behaviors/split.ts keepDrop); a press's switch
  // waiting (behaviors/press.ts, Margin's window with a page hosted); the drag's copies still drawn.
  rtDropKept() { return { kept: rt.runtime!.dropping.kept, ghosts: rt.target.querySelectorAll('.m-drag-ghost').length }; },
  rtPressWaiting() { return rt.runtime!.dropping.pressWaiting; },
  // The page area as Margin.app last measured it (what a drop's room is checked against: split.ts refusesDrop).
  rtHostLayout(width: number, height = 800) { Object.assign(rt.host, { layout: { container: { width, height }, insets: { left: 0, top: 0, right: 0, bottom: 0 } } }); },
  // A press on a row (as the mouse makes it, in this task: no time passes) and, `up`, its release and click; what was
  // sent while it was down, and after. `hold`: ms held still before the release.
  async rtPressRow(id: number | string, { up = true, hold = 0 } = {}) {
    const el = rowEl(id);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, bubbles: true, composed: true, cancelable: true };
    const sent = () => rt.host.sent.filter((s) => s.type === 'activateTab').map((s) => (s.payload as { tabId?: unknown })?.tabId);
    rt.host.sent.length = 0;
    el.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }));
    const down = sent();
    const waiting = rt.runtime!.dropping.pressWaiting;
    if (hold) await new Promise((r) => setTimeout(r, hold));
    const held = sent();
    if (!up) return { down, waiting, held, after: held };
    el.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
    el.dispatchEvent(new MouseEvent('click', { ...at, detail: 1 }));
    return { down, waiting, held, after: sent() };
  },
  // --- Rows by what they are (every theme: their classes differ), for the pending intents and the rows' motion ----
  // A tab's or a pin's row: the element whose click activates or opens it (tab.activate, pin.open) with this id.
  rtRow(id: number | string) { return rowEl(id); },
  rtRowActive(id: number | string) { const el = rowEl(id); return el ? el.classList.contains('active') || el.classList.contains('on') : null; },
  // Where to click a row (scrolled to the middle of its list first), and its close button (shown under the pointer).
  rtRowBox(id: number | string) {
    const el = rowEl(id);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const close = el.querySelector('[aria-label^="Close"], .close');
    const c = close?.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, height: r.height, close: c && c.width ? { x: c.left + c.width / 2, y: c.top + c.height / 2 } : { x: r.right - 14, y: r.top + r.height / 2 } };
  },
  // Each row's top, by id, in the order drawn (today's tabs).
  rtTodayTops() { return rt.runtime!.vm!.space.today.map((t) => [t.id, rowEl(t.id)?.getBoundingClientRect().top ?? null] as const); },
  // A row's top as drawn (its slide's transform in it), every frame from now until a slide of it has come and gone (or
  // 240 frames): `rtSlideTops` reads them, for which way it slid.
  rtWatchSlide(id: number | string) {
    const tops: number[] = [];
    rt.slideTops = tops;
    let frames = 0, slid = false;
    const tick = () => {
      const el = rowEl(id);
      if (el) tops.push(Math.round(el.getBoundingClientRect().top * 10) / 10);
      const sliding = (el?.getAnimations().length ?? 0) > 0;
      slid ||= sliding;
      if (++frames < 240 && (sliding || !slid)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
  rtSlideTops() { return [...(rt.slideTops ?? [])]; },
  // How a row's slides fill (`forwards`: their end held until they're finished, WebKit's last millisecond: row-motion.ts).
  rtRowFills(id: number | string) { return (rowEl(id)?.getAnimations() ?? []).map((a) => a.effect?.getTiming().fill ?? null); },
  // Whether any of today's rows is sliding this instant (a slide's animation is taken away once it's finished:
  // row-motion.ts): a wait for a slide to be over waits on this.
  rtSliding() { return rt.runtime!.vm!.space.today.some((t) => (rowEl(t.id)?.getAnimations().length ?? 0) > 0); },
  // Today's rows' transform this instant (a slide under way: not 'none').
  rtTodayTransforms(from = 0, count = 10) { return rt.runtime!.vm!.space.today.slice(from, from + count).map((t) => { const el = rowEl(t.id); return el ? getComputedStyle(el).transform : null; }); },
  // The host answering the switch, open and close requests `ms` later, with the state of what they did (as
  // Margin.app does: the state, then the answer); `fail`: those requests' types answered undefined, nothing done.
  // Every request's time is kept (`rtSlowSent`).
  rtSlowHost(ms: number, { fail = [] as string[] } = {}) {
    const host = rt.host;
    const sent: [string, any, number][] = [];
    (T as any).__slowSent = sent;
    (T as any).__slowAnswered = 0;
    host.send = (type: string, payload: any = {}) => {
      host.sent.push({ type, payload });
      sent.push([type, payload, performance.now()]);
      return new Promise((resolve) => setTimeout(() => {
        (T as any).__slowAnswered++;
        if (fail.includes(type)) return resolve(undefined);
        const m = rt.mock;
        if (type === 'activateTab') { m.activate(payload.tabId); host.setState(m.state); return resolve({ shown: payload.tabId }); }
        if (type === 'closeTab') { m.tabs((tabs) => { delete tabs[payload.tabId]; return tabs; }); m.build(); host.setState(m.state); return resolve(null); }
        if (type === 'openPin') {
          const pin = m.state.pins.find((p) => p.id === payload.pinId)!;
          const id = m.nextId++;
          const tabs = { ...m.state.tabs };
          for (const t of Object.values(tabs)) if (t.active) tabs[t.id] = { ...t, active: false };
          tabs[id] = { id, windowId: 1, index: 9999, title: pin.title, url: pin.url, favIconUrl: '', active: true, lastActive: 99999 };
          m.state = { ...m.state, tabs, tabSpace: { ...m.state.tabSpace, [id]: pin.spaceId } };
          m.build();
          host.setState(m.state);
          return resolve({ shown: id });
        }
        resolve(true);
      }, ms));
    };
    return true;
  },
  // From the next `event` (pointerdown, click) on the theme: how many frames, and ms, until row `id` is drawn `want`
  // (active, gone); every frame's answer is kept too, up to `ms` (a flicker shows as a change back). `rtWatched` waits.
  rtWatch(event: string, id: number | string, want: 'active' | 'gone', ms = 1500) {
    const test = () => { const el = rowEl(id); return want === 'gone' ? el == null : !!el && (el.classList.contains('active') || el.classList.contains('on')); };
    let t0 = 0;
    const seen: boolean[] = [];
    (T as any).__watched = new Promise((done) => {
      let frames = 0;
      let at: { frames: number, ms: number } | null = null;
      const tick = () => {
        if (t0) {
          frames++;
          const ok = test();
          seen.push(ok);
          if (ok && !at) at = { frames, ms: performance.now() - t0 };
          if (performance.now() - t0 > ms) return done({ ...(at ?? { frames: -1, ms: -1 }), seen });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rt.target.addEventListener(event, () => { t0 = performance.now(); }, { capture: true, once: true });
    return true;
  },
  rtWatched() { return (T as any).__watched as Promise<{ frames: number, ms: number, seen: boolean[] }>; },
  // How long one action takes to run and draw (its click's work, the rows' slide set up included), in ms.
  rtTimed(name: string, arg?: unknown) { const t = performance.now(); rt.runtime!.dispatch(name, arg); return performance.now() - t; },
  // The frames drawn over the next `ms`: each one's time since the last.
  rtFrameGaps(ms: number) {
    return new Promise<number[]>((done) => {
      const gaps: number[] = [];
      const start = performance.now();
      let last = start;
      const tick = (t: number) => { gaps.push(t - last); last = t; if (t - start > ms) done(gaps.slice(1)); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
  },
  // How many of rtSlowHost's requests have been answered.
  rtSlowAnswered() { return (T as any).__slowAnswered as number; },
  rtSlowSent() { return ((T as any).__slowSent as [string, any, number][]).map(([type, payload, at]) => ({ type, payload, at })); },
  // (Group "intents": a click's drawing ordered against the host's answer instead of raced with a timer. On a slow
  // machine one late frame can outlast any fixed answer time, and then the frame count can't tell whether the click
  // or the answer drew the row.)
  // rtSlowHost's answers (the state, then the answer), but every request waits until `rtRelease()`; each request's
  // type is kept when it's sent, and each answer's time once its state is set. Requests after the release are
  // answered at once.
  rtHeldHost({ fail = [] as string[] } = {}) {
    (T as any).rtSlowHost(0, { fail });
    const host = rt.host;
    const answer = host.send;
    const held = { asked: [] as string[], waiting: [] as (() => void)[], answered: [] as [string, number][], released: false, t0: 0 };
    (T as any).__held = held;
    host.send = (type: string, payload: any = {}) => new Promise((resolve) => {
      held.asked.push(type);
      // (Kept in the same task as the state set: no frame runs between the two.)
      const go = () => { answer(type, payload).then((v: unknown) => { held.answered.push([type, performance.now()]); resolve(v); }); };
      if (held.released) go(); else held.waiting.push(go);
    });
    return true;
  },
  // The held requests answered (and every later one at once), no sooner than `after` ms from the watched event
  // (rtWatchHeld's), so the wait before the answer is still as long as a slow host's: how many were waiting.
  rtRelease(after = 0) {
    const held = (T as any).__held as { waiting: (() => void)[], released: boolean, t0: number };
    return new Promise<number>((done) => setTimeout(() => {
      held.released = true;
      const waiting = held.waiting.splice(0);
      for (const go of waiting) go();
      done(waiting.length);
    }, Math.max(0, held.t0 + after - performance.now())));
  },
  // rtWatch against rtHeldHost: from the next `event` on the theme, every frame's answer (row `id` drawn `want`) and
  // how many answers were in by then. `rtWatchedFirst` resolves at the first frame drawn `want` (however many frames
  // in: how many is a motion check's to judge, TESTING.md "Motion and behaviour"), or with frames -1 once an answer is
  // in or `cap` ms went by without it, with the requests sent by then; `rtWatchedHeld` once every request is answered
  // and `settle` frames and `after` ms have followed the last answer (`capped`: `cap` ms went by first).
  rtWatchHeld(event: string, id: number | string, want: 'active' | 'gone', { after = 500, settle = 10, cap = 10000 } = {}) {
    const test = () => { const el = rowEl(id); return want === 'gone' ? el == null : !!el && (el.classList.contains('active') || el.classList.contains('on')); };
    const held = (T as any).__held as { asked: string[], answered: [string, number][], released: boolean, t0: number };
    const start = performance.now();
    let t0 = 0;
    const seen: boolean[] = [];
    const answers: number[] = [];
    let first!: (lit: { frames: number, ms: number, answered: number, asked: string[] }) => void;
    (T as any).__heldFirst = new Promise((r) => { first = r; });
    (T as any).__heldWatched = new Promise((done) => {
      let frames = 0;
      let lit: { frames: number, ms: number, answered: number, asked: string[] } | null = null;
      const tick = () => {
        const now = performance.now();
        if (t0) {
          frames++;
          const ok = test();
          seen.push(ok);
          answers.push(held.answered.length);
          if (ok && !lit) { lit = { frames, ms: now - t0, answered: held.answered.length, asked: [...held.asked] }; first(lit); }
          if (!lit && held.answered.length > 0) first({ frames: -1, ms: now - t0, answered: held.answered.length, asked: [...held.asked] });
          const all = held.released && held.asked.length > 0 && held.answered.length === held.asked.length;
          const following = all ? answers.filter((n) => n === held.answered.length).length : 0;
          if (all && following >= settle && now - held.answered.at(-1)![1] >= after) return done({ seen, following, capped: false });
        }
        if (now - start > cap) { first({ frames: -1, ms: -1, answered: held.answered.length, asked: [...held.asked] }); return done({ seen, following: 0, capped: true }); }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rt.target.addEventListener(event, () => { t0 = held.t0 = performance.now(); }, { capture: true, once: true });
    return true;
  },
  rtWatchedFirst() { return (T as any).__heldFirst as Promise<{ frames: number, ms: number, answered: number, asked: string[] }>; },
  rtWatchedHeld() { return (T as any).__heldWatched as Promise<{ seen: boolean[], following: number, capped: boolean }>; },
  // (End of group "intents".)
  // A pin's tab closed (the pin stays, not open), in the stored state: the pin's id.
  rtUnopenPin(nth = 1) {
    const m = rt.mock;
    const pin = m.state.pins.filter((p) => p.spaceId === 'personal')[nth];
    const tab = Object.values(m.state.tabs).find((t) => t.url === pin.url)!;
    m.tabs((tabs) => { delete tabs[tab.id]; return tabs; });
    m.build();
    rt.host.setState(m.state);
    return pin.id;
  },
  // Some rows made installed apps' items (Margin.app): today's 2nd and 4th tabs and the first folder's 2nd pin, with
  // an icon drawn as macOS draws app icons (its glyph 52 of 64 px, transparent room around it). Their ids, and a
  // site's row beside them.
  rtAppRows() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#2f7cf6';
    g.beginPath(); g.roundRect(6, 5, 52, 52, 12); g.fill();
    const icon = canvas.toDataURL('image/png');
    const apps = ['Notes', 'Music', 'Maps'].map((n) => ({ bundleId: `com.example.${n}`, name: n, icon }));
    const m = rt.mock;
    const today = rt.runtime!.vm!.space.today.map((t) => t.id as number);
    const tabs = { ...m.state.tabs };
    tabs[today[1]] = { ...tabs[today[1]], url: 'app://com.example.Notes', title: 'Notes' };
    tabs[today[3]] = { ...tabs[today[3]], url: 'app://com.example.Music', title: 'Music' };
    const pin = m.state.pins.filter((p) => p.folderId === 'personal-f0')[1];
    const pinTab = Object.values(tabs).find((t) => t.url === pin.url)!;
    tabs[pinTab.id] = { ...pinTab, url: 'app://com.example.Maps', title: 'Maps' };
    const pins = m.state.pins.map((p) => (p === pin ? { ...p, url: 'app://com.example.Maps', title: 'Maps' } : p));
    m.state = { ...m.state, tabs, pins, apps } as typeof m.state;
    m.build();
    rt.host.setState(m.state);
    return { apps: [today[1], today[3]], site: today[2], pin: pin.id };
  },
  // Two sites' rows: one's icon replaced by `icon` (a damaged one), another's by a good one. Which rows they are.
  rtDamagedIcon(icon: string) {
    const [a, b] = rt.runtime!.vm!.space.today.map((t) => t.id as number).slice(1, 3);
    this.rtSiteIcon(a, icon);
    this.rtSiteIcon(b, pngIcon([20, 120, 200]));
    return { damaged: a, good: b };
  },
  rtMendIcon({ damaged }: { damaged: number }) { this.rtSiteIcon(damaged, pngIcon([200, 60, 20])); },
  // A site's icon as it arrives, for the site open in a tab (which goes to a site of its own first).
  rtSiteIcon(id: number, data: string) {
    const m = rt.mock, origin = `https://icon-${id}.test`;
    const tab = m.state.tabs[id];
    m.state = { ...m.state, tabs: { ...m.state.tabs, [id]: { ...tab, url: `${origin}/` } }, favicons: { ...m.state.favicons, [origin]: { data, href: `${origin}/icon.png`, at: 1 } } } as typeof m.state;
    m.build();
    rt.host.setState(m.state);
  },
  // What a row shows for its site: its icon's drawn width, or its letter.
  rtRowIcon(id: number | string) {
    const el = rowEl(id);
    if (!el) return null;
    const shown = (e: Element | null) => (e?.getClientRects().length ? e : null);
    const img = shown(el.querySelector('img')) as HTMLImageElement | null;
    return { width: img && img.naturalWidth, letter: shown(el.querySelector('.letter'))?.textContent?.trim() ?? null };
  },
  // Images shown that hold no picture.
  rtEmptyIcons() {
    return [...rt.target.querySelectorAll('img')].filter((i) => i.getClientRects().length && i.complete && !i.naturalWidth).length;
  },
  // A row's icon, its title's left edge and the row's height.
  rtRowParts(id: number | string) {
    const el = rowEl(id);
    if (!el) return null;
    const icon = el.querySelector('img, .letter');
    const title = [...el.querySelectorAll('span, div')].find((e) => e.childElementCount === 0 && /\S/.test(e.textContent ?? '') && !e.classList.contains('letter'));
    const r = (x: Element | null | undefined) => { const b = x?.getBoundingClientRect(); return b ? { left: b.left, top: b.top, width: b.width, height: b.height } : null; };
    // (The icon's drawn size: its computed width, inside any padding a theme gives it.)
    return { row: r(el), icon: r(icon), size: icon ? parseFloat(getComputedStyle(icon).width) : null, app: !!icon?.classList.contains('app'), title: r(title) };
  },
  // A folder's row (its folder.toggle control), its glyph and its name: where each is drawn.
  rtFolderParts(id: string) {
    const view = rt.runtime!.view;
    const el = [...rt.target.querySelectorAll<HTMLElement>('[m-drag], a, button')].find((e) => { const a = view.actionOf(e); return a?.name === 'folder.toggle' && a.arg === id; });
    if (!el) return null;
    const icon = el.querySelector('svg:not(.chev):not(.arrow), .folder-icon, .folder-ico') ?? el.querySelector('svg');
    const title = [...el.querySelectorAll('span, div')].find((e) => e.childElementCount === 0 && /\S/.test(e.textContent ?? ''));
    const r = (x: Element | null | undefined) => { const b = x?.getBoundingClientRect(); return b ? { left: b.left, top: b.top, width: b.width, height: b.height } : null; };
    return { row: r(el), icon: r(icon), title: r(title) };
  },
  // Where to click an element (the shadow root is closed: clicks go by
  // position), scrolled into view in its list first.
  rtBox(selector: string, nth = 0) {
    const el = rt.target.querySelectorAll(selector)[nth];
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  // --- Waits on the thing itself, not on a fixed time (background, picker, split drop, command bar: a slow machine's
  // frames come late, so a short animation or a frame's redraw may not be done after a fixed sleep) ---
  // No sidebar row sliding (ui/row-motion.ts plays its slides on the rows themselves): each row at its own place.
  rtRowsStill() { return rt.runtime!.view.rowElements().every((el) => el.getAnimations().length === 0); },
  // The element of `selector` there, none of its own animations or transitions still to run (one not started yet
  // counts as still to run; a finished one without a fill is no longer listed).
  rtStill(selector: string, nth = 0) {
    const el = rt.target.querySelectorAll(selector)[nth];
    return !!el && el.getAnimations().every((a) => a.playState === 'finished');
  },
  // Space `id` switched to, and the background's sets counted at once and then every frame until one is left (or `ms`
  // passed): each count with how long after the switch it was read, by the page's clock. A cross-fade's length is
  // read from that clock, never from how many frames a slow machine draws in it.
  rtSwitchSampled(id: string, ms = 3000) {
    const t0 = performance.now();
    rt.mock.switchSpace(id);
    rt.host.setState(rt.mock.state);
    const seen: { at: number, sets: number }[] = [];
    return new Promise<typeof seen>((done) => {
      const look = () => {
        const sets = rt.runtime!.backgroundDrawn().sets.length;
        seen.push({ at: performance.now() - t0, sets });
        if (sets === 1 || performance.now() - t0 > ms) done(seen);
        else requestAnimationFrame(look);
      };
      look();
    });
  },
});

function hostElement(width: number, height: number) { return host(width, height); }

// The row whose click activates the tab or opens the pin `id` (its <a>, or the element with the action).
function rowEl(id: number | string): HTMLElement | null {
  const view = rt.runtime!.view;
  for (const el of rt.target.querySelectorAll<HTMLElement>('[m-drag], a, button')) {
    const a = view.actionOf(el);
    if (a && (a.name === 'tab.activate' || a.name === 'pin.open') && a.arg === id && el.closest('.launcher, .tile') == null) return el;
  }
  return null;
}

// The CSS payloads' target, built with DOM APIs.
function target() {
  const div = document.createElement('div');
  div.className = 'a b tab';
  div.title = 'a secret title';
  div.dataset.url = 'https://bank.example/account';
  div.append('text');
  for (const v of ['a', 'b']) { const i = document.createElement('input'); i.className = 'a'; i.value = v; i.setAttribute('value', v); div.appendChild(i); }
  void CSS_TARGET;
  return div;
}

// --- The security suite (tests/theme/security.test.ts) ------------------------

const withSecurity = Object.assign(withRuntime, {
  // Any package (a built-in's or a user's) loaded as the overlay loads one.
  async loadPackage(pkg: PagePackage) {
    const theme = await loadTheme(unpack(pkg));
    if (theme.ok) rt.theme = theme;
    return { ok: theme.ok, id: theme.ok ? theme.id : null, errors: theme.report.errors, removed: theme.report.removed.length, fontErrors: theme.ok ? theme.fontErrors : [] };
  },
  // The mounted theme fed hostile data where the view model's text, links
  // and icons come from: titles that are markup, addresses that are scripts,
  // icons from elsewhere; the palette open on such a query, Settings open.
  rtHostile() {
    const ids = rt.runtime!.vm!.space.today.slice(0, 5).map((t) => t.id as number); // (open tabs: the browser's ids)
    const [a, b, c] = ids;
    rt.mock.tabs((tabs) => {
      for (const id of ids) tabs[id] = { ...tabs[id], title: EVIL_VM.html, url: EVIL_VM.url, favIconUrl: EVIL_VM.remote };
      if (b) tabs[b] = { ...tabs[b], url: 'https://evil.test/{{tab.url}}', title: EVIL_VM.moustache };
      if (c) tabs[c] = { ...tabs[c], title: `${EVIL_VM.cls}\u202E${EVIL_VM.js}` };
      return tabs;
    });
    void a;
    rt.host.setState(rt.mock.state);
    rt.runtime!.openPalette({ newTab: false });
    rt.runtime!.setUi({ palette: { ...rt.runtime!.ui.palette, query: EVIL_VM.html } });
    return { audit: auditDom(rt.target.nodeType === 9 ? (rt.target as Document).body : rt.target), tripped: w.__tripped.slice() };
  },
  // Template and stylesheet payloads handed in from Node ([name, text] pairs),
  // sanitized and rendered in the document (where ids are the window's) with
  // the hostile view model, as runHtmlPayloads and runCssPayloads do.
  runPayloads(manifest: string, templates: [name: string, fragment: string][], sheets: [name: string, css: string][]) {
    const mock = new MockState();
    const vm = { ...mock.vm, evil: EVIL_VM };
    const out: ({ name: string, violations: string[] } | { name: string, css: string })[] = [];
    for (const [name, fragment] of templates) {
      const report = sanitizeTheme({ manifest, html: wrap(fragment), css: '', files: [] });
      if (report.tree) {
        const view = new View(document, buildTemplate(report.tree), { onAction: () => false });
        view.update(vm);
        state.views.push({ view, mock, el: null, target: document });
      }
      out.push({ name, violations: auditDom(document.body) });
    }
    for (const [name, css] of sheets) {
      const r = sanitizeCss(css, { files: [] });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(r.css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      const el = target();
      el.innerHTML += '<ul class="a"><li>x</li></ul>';
      document.body.appendChild(el);
      out.push({ name, css: r.css.slice(0, 300) });
    }
    return out;
  },
  // The page's own globals, as the overlay reads them (a theme's ids mustn't change them).
  globals() { const named = w as unknown as Record<string, unknown>; return ['webkit', 'marginApp', 'browser', 'chrome', 'safari', 'Margin', 'T'].map((n) => [n, typeof named[n] === 'object' && named[n] instanceof Element ? 'element' : typeof named[n]]); },
});

w.T = T;

// What the tests' page functions see on the window (declared in each test file that reads them).
export type Harness = typeof withSecurity;
// (`__rt` as the tests read it: once mounted and drawn, its runtime and view model there.)
export type HarnessRt = Omit<typeof rt, 'runtime'> & { runtime: Runtime & { readonly vm: NonNullable<Runtime['vm']> } };
