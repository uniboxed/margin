// Margin.app's side of the live window. The page above it is Margin's own (public/margin/app.js, made by tools/app.ts from app/shared/host/overlay.ts):
// it draws, slides, blends and opens its menus by itself, as in the app. What the app does for it is played here: keep the library, hand over
// themes, put each page or app's window where the page says, and turn light or dark. Nothing here goes online but the site's own theme files.
import { library, picks, shownSpace, inFront, splitOf, known, W } from './library.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), values = Object.values;
const packages = {}, theme = id => packages[id] ??= fetch(`/margin/themes/${id}.json`).then(r => r.ok ? r.json() : Promise.reject(Error(id))).catch(e => { delete packages[id]; throw e; });
export const warm = id => theme(id).catch(() => {});

/**
 * first: the library it starts with. lay(places): where each page or app stands, in front of nothing else: [{ item, rect, radii }]. card({ rect, radius }): the
 * preview card's page, or null. did(what, more): what the visitor asked of the app itself. extra: more answers, by the request's name.
 */
export async function play({ first, lay, card = () => {}, did = () => {}, extra = {}, features = [] }) {
  const lib = library(first, changed), listeners = new Set(); let hits = [], whole = false, area = null, told = '', space = null, page = null, none = false, dark = null, kept = false, ready, up = new Promise(r => { ready = r; });
  const send = (type, more) => globalThis.marginApp?.receive(JSON.stringify({ type, ...more }));
  const its = () => lib.state.spaces.find(s => s.id === shownSpace(lib.state)), worn = s => (s ?? its())?.theme ?? lib.state.settings.theme;
  const says = () => ({ ...lib.state, picks: picks(lib.state) });

  // The window's light or dark is the space's own, or the system's: here always light.
  const query = { matches: false, media: '(prefers-color-scheme: dark)', onchange: null, heard: new Set(), addEventListener(_, f) { this.heard.add(f); }, removeEventListener(_, f) { this.heard.delete(f); }, addListener(f) { this.heard.add(f); }, removeListener(f) { this.heard.delete(f); } };
  const media = window.matchMedia.bind(window); window.matchMedia = q => /prefers-color-scheme:\s*dark/.test(q) ? query : /prefers-color-scheme:\s*light/.test(q) ? { ...query, matches: !query.matches } : media(q);
  function turn() { const to = its()?.background?.appearance === 'dark'; if (kept || to === dark) return; dark = query.matches = to; document.documentElement.style.setProperty('--turned', to ? 'dark' : 'light'); for (const f of [...query.heard]) f({ matches: to, media: query.media }); did('dark', to); }

  // Where the pages and apps stand: at the page area the interface last told, each pane at its own.
  const places = () => {
    const t = inFront(lib.state), g = area; if (!t || !g || page || none) return []; const by = id => values(lib.state.tabs).find(x => x.mid === id || String(x.id) === String(id));
    if (g.panes?.length) return g.panes.map(p => ({ item: by(p.id), rect: p.rect, radii: [0, 0, 0, 0] })).filter(p => p.item);
    const { insets: i, container: c } = g; return [{ item: t, rect: [i.left, i.top, c.width - i.left - i.right, c.height - i.top - i.bottom], radii: g.radii ?? Array(4).fill(g.radius) }];
  };
  // Between a split and one page, or two splits, the app keeps the last layout up until the next is whole (page/drawn.rs): no half of one is ever seen.
  let late = 0; const whom = id => values(lib.state.tabs).find(x => x.mid === id || String(x.id) === String(id))?.id;
  const half = () => { const t = inFront(lib.state); if (!t || !area || page || none) return false; const its = splitOf(lib.state, t.id)?.panes ?? [], told = area.panes ?? []; return its.length !== told.length || its.some(m => !told.some(p => whom(p.id) === whom(m))); };
  const put = () => {
    clearTimeout(late); const kept = half(); document.documentElement.classList.toggle('kept', kept); if (!kept) return lay(places()); late = setTimeout(() => { document.documentElement.classList.remove('kept'); lay(places()); stand(true); }, 600);
    if (!area.panes?.length) { const { insets: i, container: c } = area; send('groundHoles', { holes: [{ rect: [i.left, i.top, c.width - i.left - i.right, c.height - i.top - i.bottom], radii: area.radii ?? Array(4).fill(area.radius) }] }); } // (nothing of the next card between the panes that stay)
  };
  // …and said back to it, so that its own ground is open there.
  function stand(anyway) {
    if (page || none || !area || (half() && anyway !== true)) return; const at = places(); if (!at.length) return; send('pageState', { state: 'shown' });
    send('groundHoles', { holes: at.map(p => ({ rect: p.rect, radii: p.radii })) }); send('hostedFrames', { frames: at.length > 1 ? at.map(p => ({ role: 'pane', focused: p.item.active, rect: p.rect })) : [] }); send('hostedFrame', { rect: at[0].rect });
  }
  const away = () => { send('pageHosted', { on: false }); send('pageState', { state: 'empty' }); send('groundHoles', { holes: [] }); send('hostedFrame', { rect: null }); };

  let front = null;
  function changed(s, quiet) {
    const t = inFront(s), own = /^margin:\/\/(\w+)/.exec(t?.url ?? '')?.[1] ?? null, nothing = !t, was = page || none, other = t?.id !== front; front = t?.id;
    if (own) { if (page !== own || none) { send('marginPage', { page: own }); away(); } } else if (nothing) { if (!none) { send('marginPage', { page: null }); away(); } }
    else if (was) { send('pageHosted', { on: true }); send('pageState', { state: 'loading', label: t.title }); send('marginPage', { page: null }); }
    page = own; none = nothing; turn(); send('state', { state: says() }); wear(); put();
    if (!own && !nothing) was ? setTimeout(stand, 75) : other && stand(); if (!quiet) for (const f of listeners) f(s);
  }
  // The shown space's theme, when it's another than the one last handed over.
  async function wear() {
    const id = worn(), at = shownSpace(lib.state); if (id === told) return; told = id; space = at; const { pkg, clean } = await theme(id).catch(() => ({})); if (!pkg || told !== id) return; send('theme', { theme: pkg, clean });
  }

  const TOLD = {
    hello: async () => { const t = await theme(worn()); told = worn(); turn(); return { host: 'app-window', windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true, features: ['pageToolbar', 'spaceTransitions', 'liveResize', 'haptics', 'bareCards', 'themeScheme', ...features], browsers: BROWSERS }, shortcuts: SHORTCUTS, state: says(), theme: t.pkg, clean: t.clean, windows: [{ windowId: W, state: 'fullscreen', focused: true }], pageHosted: true, pageState: 'shown', marginPage: null, systemDark: false }; },
    ready: () => { ready(); },
    peekRect: m => { const p = m.json ? JSON.parse(m.json) : m; card(p.rect ? p : null); },
    layout: m => { area = m.geometry ?? JSON.parse(m.json); put(); if (area.panes) setTimeout(stand, 0); else requestAnimationFrame(() => stand()); },
    hits: m => { const h = m.rects ? m : JSON.parse(m.json); hits = h.rects || []; whole = !!h.all; },
    themePackage: async m => { try { const { pkg, clean } = await theme(m.id); return [JSON.stringify(pkg), JSON.stringify(clean)]; } catch { return null; } },
    appearance: m => { if ('hold' in m) { kept = m.hold; turn(); return true; } return null; },
    cover: () => false,
    log: m => { if (m.level === 'error') console.error(m.text); else if (/[#&]said/.test(location.hash)) console.log(m.text); },
    perform: m => { const a = m.arg ?? {}; if (m.name === 'app.open') { const app = lib.state.apps.find(x => x.bundleId === a.bundleId); if (app) lib.ask('newTab', { url: 'app://' + app.bundleId, title: app.name }); } did(m.name, a); return true; },
    send: async m => {
      const { type, payload: p = {} } = m; if (type in extra) return { ok: true, result: await extra[type](p, lib) ?? {} };
      if (type === 'search.suggest') { const q = String(p.query ?? '').trim().toLowerCase(); return { ok: true, result: { query: p.query, items: q ? SUGGESTED.filter(s => s.startsWith(q) && s !== q).slice(0, 4) : [], engine: { id: 'search', name: 'the web' } } }; }
      if (type === 'history.search') return { ok: true, result: { rows: [] } };
      if (!known(type) && type !== 'undo') return { ok: true, result: {} };
      if (type === 'setSpace' && p.spaceId !== shownSpace(lib.state)) await wait(16); // (the app's own way there and back)
      did('ask:' + type, p); return { ok: true, result: lib.ask(type, p) };
    },
  };
  globalThis.marginPlayed = async m => { const f = TOLD[m.op]; let more = m; if (typeof m.json === 'string' && !('name' in m)) more = { ...JSON.parse(m.json), ...m }; return f ? await f(more) ?? null : null; };

  // …and its sheets the same: what asks for the system's light or dark asks for --turned instead. (Written as they're applied: Margin makes its next
  // theme's sheets in the other scheme from their text, as they come.)
  const turned = css => String(css).replace(/color-scheme:\s*light dark/g, 'color-scheme:var(--turned,light dark)').replace(/@media\s*\(prefers-color-scheme:\s*(dark|light)\)/g, (_, to) => `@container ${to === 'dark' ? '' : 'not '}style(--turned:dark)`);
  const replace = CSSStyleSheet.prototype.replaceSync, make = document.createElement, text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); CSSStyleSheet.prototype.replaceSync = function (css) { return replace.call(this, turned(css)); };
  document.createElement = function (name, ...more) { const e = make.call(this, name, ...more); if (name === 'style') Object.defineProperty(e, 'textContent', { get() { return text.get.call(this); }, set(css) { text.set.call(this, turned(css)); } }); return e; };

  // The page's own script, once the app is there to answer.
  await new Promise((done, fail) => document.head.append(Object.assign(document.createElement('script'), { src: '/margin/app.js', onload: done, onerror: fail }))); await up;

  // A swipe over the sidebar: the app tells the page when the fingers touch and lift. A browser doesn't say, so a rest in the wheel's events is the lift (what plays by itself says it: lift).
  let resting = 0, down = false; const phase = name => send('wheelPhase', { phase: name });
  addEventListener('wheel', e => {
    if (!down) { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; down = true; phase('mayBegin'); phase('began'); }
    clearTimeout(resting); if (e.isTrusted) resting = setTimeout(() => { down = false; phase('ended'); phase('momentum'); phase('momentumEnd'); }, 90);
  }, { capture: true, passive: true });
  // The keys a browser leaves to a page.
  addEventListener('keydown', e => { const c = e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyS' ? { name: 'toggle-sidebar' } : e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[1-9]$/.test(e.code) ? { name: 'space-index', index: +e.code[5] } : null; if (c) { e.preventDefault(); send('command', c); } }, true);

  return {
    lib, send, ready: up, get area() { return area; }, get theme() { return worn(); },
    command: (name, more) => send('command', { name, ...more }), press: (name, arg) => globalThis.marginApp.devDispatch(name, arg), get about() { return globalThis.marginApp.stats(); }, on: f => { listeners.add(f); return () => listeners.delete(f); },
    /** Whether a place is Margin's: all that's round the page is, and over the page what it says it has there. */
    over(x, y) { const { insets: i, container: c } = area; return whole || x < i.left || y < i.top || x >= c.width - i.right || y >= c.height - i.bottom || hits.some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h); },
    /** The fingers of a swipe over the sidebar, lifted. */
    lift() { clearTimeout(resting); if (down) { down = false; phase('ended'); phase('momentum'); phase('momentumEnd'); } },
  };
}
const SUGGESTED = ['tomato soup', 'tomato soup with basil', 'tomato seeds', 'train times', 'tram map', 'weather this weekend', 'winter lemons', 'where to swim', 'bike repair', 'bread that rises', 'paper crane', 'night sky tonight', 'lemon tree care', 'low tide times'];
const BROWSERS = [['safari', 'Safari', 'webkit', true, 'com.apple.Safari'], ['chrome', 'Chrome', 'chromium', false, 'com.google.Chrome'], ['edge', 'Edge', 'chromium', false, 'com.microsoft.edgemac'], ['brave', 'Brave', 'chromium', false, 'com.brave.Browser']].map(([id, name, engine, tabbed, bundle]) => ({ id, name, engine, tabbed, bundle }));
const SHORTCUTS = { defaults: { palette: 'Meta+KeyT', 'toggle-sidebar': 'Alt+KeyS', 'toggle-toolbar': 'Shift+Meta+KeyD', 'new-window': 'Meta+KeyN', 'copy-url': 'Shift+Meta+KeyC', 'focus-address': 'Meta+KeyL', 'toggle-pin': 'Meta+KeyD', 'reopen-archived': 'Shift+Meta+KeyT', 'little-arc': 'Alt+Meta+KeyN', 'add-split': 'Ctrl+Shift+Equal', 'next-space': 'Alt+Meta+ArrowRight', 'prev-space': 'Alt+Meta+ArrowLeft' }, readAsDefault: {}, reserved: [] };
