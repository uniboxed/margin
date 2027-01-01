// Margin.app's side of the live window. The page above it is Margin's own (public/margin/app.js, made by tools/app.ts from app/shared/host/overlay.ts):
// it draws, slides, blends and opens its menus by itself, as in the app. What the app does for it is played here: keep the library, hand over
// themes, put each page or app's window where the page says, and turn light or dark. Nothing here goes online but the site's own theme files.
import { fingers } from './fingers.js';
import { library, picks, shownSpace, inFront, splitOf, known, told as toldOf, W } from './library.js';

const wait = ms => new Promise(r => setTimeout(r, ms)), values = Object.values;
/** The colour most of them are: Margin tells the one at each corner of the page. */ const most = list => { const of = c => list.filter(x => x === c).length; return list?.filter(Boolean).reduce((a, c) => a && of(a) >= of(c) ? a : c, null) ?? null; };
const packages = {}, theme = id => packages[id] ??= fetch(`/margin/themes/${id}.json`).then(r => r.ok ? r.json() : Promise.reject(Error(id))).catch(e => { delete packages[id]; throw e; });
export const warm = id => theme(id).catch(() => {});

/**
 * first: the library it starts with. lay(places): where each page or app stands, in front of nothing else: [{ item, rect, radii }]. card({ rect, radius }): the
 * preview card's page, or null. did(what, more): what the visitor asked of the app itself. touched(): two fingers begin to swipe. quick(): whether the last one still
 * shows as the next begins; that one is the page's then, and it's told step(way), once, as soon as it's clear which way. extra: more answers, by the request's name.
 * ground(colour): the theme's round the page, for what shows under the pages.
 */
export async function play({ first, lay, card = () => {}, did = () => {}, touched = () => {}, quick = () => false, step = () => {}, ground = () => {}, extra = {}, features = [] }) {
  const lib = library(first, changed), listeners = new Set(); let hits = [], whole = false, area = null, told = '', space = null, page = null, none = false, sizing = false, floats = false, dark = null, kept = false, ready, up = new Promise(r => { ready = r; });
  const send = (type, more) => globalThis.marginApp?.receive(JSON.stringify({ type, ...more }));
  const its = () => lib.state.spaces.find(s => s.id === shownSpace(lib.state)), worn = s => (s ?? its())?.theme ?? lib.state.settings.theme;
  const says = () => { const s = toldOf(lib.state); return { ...s, picks: picks(s) }; };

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
    send('groundHoles', { holes: at.map(p => ({ rect: p.rect, radii: p.radii })), ...(sizing && { filled: true }) }); // (filled: the pages follow a drag in the very frame, so Margin opens its ground as it lays them out, and waits for nothing)
    send('hostedFrames', { frames: at.length > 1 ? at.map(p => ({ role: 'pane', focused: p.item.active, rect: p.rect })) : [] }); send('hostedFrame', { rect: at[0].rect });
  }
  // While its divider or the sidebar's edge is dragged, or the whole window grows, the pages are where Margin has them in every frame.
  const size = on => { if (on === sizing) return; sizing = on; queueMicrotask(() => stand()); };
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
    hello: async () => { const t = await theme(worn()); told = worn(); turn(); return { host: 'app-window', windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true, features: ['pageToolbar', 'spaceTransitions', 'liveResize', 'fillsPanes', 'haptics', 'bareCards', 'themeScheme', ...features], browsers: BROWSERS }, shortcuts: SHORTCUTS, state: says(), theme: t.pkg, clean: t.clean, windows: [{ windowId: W, state: 'fullscreen', focused: true }], pageHosted: true, pageState: 'shown', marginPage: null, systemDark: false }; },
    ready: () => { ready(); },
    peekRect: m => { const p = m.json ? JSON.parse(m.json) : m; card(p.rect ? p : null); },
    layout: m => { area = m.geometry ?? JSON.parse(m.json); ground(most(area.fills)); put(); if (area.panes) setTimeout(stand, 0); else requestAnimationFrame(() => stand()); },
    hits: m => { const h = m.rects ? m : JSON.parse(m.json); hits = h.rects || []; whole = !!h.all; },
    themePackage: async m => { try { const { pkg, clean } = await theme(m.id); return [JSON.stringify(pkg), JSON.stringify(clean)]; } catch { return null; } },
    appearance: m => { if ('hold' in m) { kept = m.hold; turn(); return true; } return null; },
    cover: () => false,
    pointerWant: m => { floats = !!m.over; return null; },
    log: m => { if (m.level === 'error') console.error(m.text); else if (/[#&]said/.test(location.hash)) console.log(m.text); },
    perform: m => { const a = m.arg ?? {}; if (m.name === 'app.open') { const app = lib.state.apps.find(x => x.bundleId === a.bundleId); if (app) lib.ask('newTab', { url: 'app://' + app.bundleId, title: app.name }); } if (m.name === 'split.resizing' || (m.name === 'sidebar.resizing' && (!a.on || document.querySelector('.m-resizing')))) size(!!a.on); did(m.name, a); return true; },
    send: async m => {
      const { type, payload: p = {} } = m; if (type in extra) return { ok: true, result: await extra[type](p, lib) ?? {} };
      if (type === 'search.suggest') { const q = String(p.query ?? '').trim().toLowerCase(); return { ok: true, result: { query: p.query, items: q ? SUGGESTED.filter(s => s.startsWith(q) && s !== q).slice(0, 4) : [], engine: { id: 'search', name: 'the web' } } }; }
      if (type === 'history.search') return { ok: true, result: { rows: [] } };
      if (!known(type) && type !== 'undo') { did('ask:' + type, p); return { ok: true, result: {} }; }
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

  // A swipe over the sidebar: the app tells the page when the fingers touch and lift. A browser doesn't say: it's read from the turns themselves (live/fingers.js).
  // One that begins while the last one still shows (quick) is the page's own: Margin hears nothing of it, and it counts as one step as soon as it's clear which way it goes.
  let resting = 0, since = 0, over = false, own = null; const gesture = fingers((phase, { up, ...more } = {}) => { // (own: how far such a one has gone, Infinity once it has counted)
    if (phase === 'mayBegin') own = over && quick() ? 0 : null; if (own !== null) { if (phase === 'ended') went(more.dx, 4); return; }
    send('wheelPhase', { phase, ...(up !== undefined && { up, now: performance.now() }), ...more }); if (phase === 'began') touched();
  });
  const went = (by, least) => { if (own === Infinity || Math.abs(by) < least) return; own = Infinity; step(Math.sign(by)); }, ours = e => { if (own === null) return; if (!gesture.sideways) { own = null; return; } if (own !== Infinity) went(own += e.deltaX, 10); e.stopImmediatePropagation(); };
  // (Late itself, the page was busy: what the fingers did meanwhile is heard first.)
  const rest = () => { if (performance.now() - since > gesture.wait + 40) { since = performance.now(); resting = setTimeout(() => gesture.rest(), 50); } else gesture.rest(); };
  addEventListener('wheel', e => {
    const now = performance.now(), t = e.timeStamp > now - 1000 && e.timeStamp <= now + 1 ? e.timeStamp : now, mouse = e.deltaMode || e.shiftKey || e.ctrlKey || (e.wheelDeltaX && e.wheelDeltaX % 120 === 0 && Math.abs(Math.abs(e.wheelDeltaX) - Math.abs(e.deltaX) * 3) > 3);
    over = e.composedPath().some(x => x.matches?.('[m-swipe=spaces]')); if (!e.isTrusted) { gesture.told(t, e.deltaX, e.deltaY); return ours(e); } clearTimeout(resting); const sideways = !mouse && gesture.turn(t, e.deltaX, e.deltaY); since = now; if (!mouse) resting = setTimeout(rest, gesture.wait);
    if (e.cancelable && !e.ctrlKey && (sideways || Math.abs(e.deltaX) > Math.abs(e.deltaY))) e.preventDefault(); ours(e); // (sideways never goes back or on in the browser)
  }, { capture: true, passive: false });
  // One finger on glass does what two do on a trackpad, and there the browser says when it lifts. The sidebar goes as far as the finger.
  let finger = null; const push = (x, y, t) => { const by = finger.x - x; finger.x = x; for (let left = by * 2; Math.abs(left) > .01;) { const d = Math.max(-110, Math.min(110, left)); left -= d; const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: d, deltaY: 0, clientX: x, clientY: y }); Object.defineProperty(e, 'timeStamp', { value: t }); (finger.on.isConnected ? finger.on : document.querySelector('[m-swipe=spaces]'))?.dispatchEvent(e); } };
  // (The sidebar may be drawn anew under a finger, for the next space. What it touched is gone then, and the rest of its touch is told to that alone.)
  addEventListener('touchstart', e => { const [a] = e.touches, on = e.composedPath()[0]; finger = e.touches.length === 1 && on instanceof Element && on.closest('[m-swipe=spaces]') ? { on, x: a.clientX, y: a.clientY, is: '' } : null; if (finger) for (const n of ['touchmove', 'touchend', 'touchcancel']) on.addEventListener(n, alone, { passive: false }); }, { capture: true, passive: true });
  const alone = e => { if (!e.currentTarget.isConnected) (e.type === 'touchmove' ? moved : lifts)(e); }, lifts = () => { if (finger?.is) gesture.lift(); finger = null; }, moved = e => {
    if (!finger) return; const [a] = e.touches, x = a.clientX - finger.x, y = a.clientY - finger.y; if (!finger.is) { if (Math.hypot(x, y) < 7) return; if (Math.abs(x) <= Math.abs(y)) { finger = null; return; } finger.is = 'on'; finger.x += Math.sign(x) * 6; }
    if (e.cancelable) e.preventDefault(); push(a.clientX, a.clientY, Math.min(performance.now(), e.timeStamp || Infinity));
  };
  addEventListener('touchmove', moved, { capture: true, passive: false }); for (const n of ['touchend', 'touchcancel']) addEventListener(n, lifts, { capture: true, passive: true });
  // (And it never drags a tab along, as a mouse does: most of the sidebar is tabs.)
  addEventListener('pointermove', e => { const on = e.composedPath()[0]; if (e.pointerType === 'touch' && on instanceof Element && on.closest('[m-swipe=spaces]') && !on.closest('[m-resize],input')) e.stopImmediatePropagation(); }, true);
  // The keys a browser leaves to a page.
  addEventListener('keydown', e => { const c = e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyS' ? { name: 'toggle-sidebar' } : e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[1-9]$/.test(e.code) ? { name: 'space-index', index: +e.code[5] } : e.ctrlKey && e.metaKey && !e.altKey && e.code === 'KeyF' ? { name: 'full-page' } : null; if (c) { e.preventDefault(); send('command', c); } }, true);

  return {
    lib, send, size, ready: up, /** Whether something of Margin's lies over the page: the command bar, a menu, a panel. */ get floats() { return floats; }, get area() { return area; }, get theme() { return worn(); },
    command: (name, more) => send('command', { name, ...more }), press: (name, arg) => globalThis.marginApp.devDispatch(name, arg), get about() { return globalThis.marginApp.stats(); }, on: f => { listeners.add(f); return () => listeners.delete(f); },
    /** Whether a place is Margin's: all that's round the page is, and over the page what it says it has there. */
    over(x, y) { const { insets: i, container: c } = area; return whole || x < i.left || y < i.top || x >= c.width - i.right || y >= c.height - i.bottom || hits.some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h); },
    /** The fingers of a swipe over the sidebar, lifted. */
    lift: () => gesture.lift(), /** Whether the wheel turns sideways now, or runs out from it. */ get sideways() { return gesture.sideways; },
  };
}
const SUGGESTED = ['tomato soup', 'tomato soup with basil', 'tomato seeds', 'train times', 'tram map', 'weather this weekend', 'winter lemons', 'where to swim', 'bike repair', 'bread that rises', 'paper crane', 'night sky tonight', 'lemon tree care', 'low tide times'];
const BROWSERS = [['safari', 'Safari', 'webkit', true, 'com.apple.Safari'], ['chrome', 'Chrome', 'chromium', false, 'com.google.Chrome'], ['edge', 'Edge', 'chromium', false, 'com.microsoft.edgemac'], ['brave', 'Brave', 'chromium', false, 'com.brave.Browser']].map(([id, name, engine, tabbed, bundle]) => ({ id, name, engine, tabbed, bundle }));
const SHORTCUTS = { defaults: { palette: 'Meta+KeyT', 'toggle-sidebar': 'Alt+KeyS', 'toggle-toolbar': 'Shift+Meta+KeyD', 'new-window': 'Meta+KeyN', 'copy-url': 'Shift+Meta+KeyC', 'focus-address': 'Meta+KeyL', 'toggle-pin': 'Meta+KeyD', 'reopen-archived': 'Shift+Meta+KeyT', 'little-arc': 'Alt+Meta+KeyN', 'add-split': 'Ctrl+Shift+Equal', 'next-space': 'Alt+Meta+ArrowRight', 'prev-space': 'Alt+Meta+ArrowLeft' }, readAsDefault: {}, reserved: [] };
