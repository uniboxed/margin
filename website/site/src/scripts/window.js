// The live window: Margin's real page, with this script and live/app.js as the app under it. The pages and apps in it are made up (pages/window.astro).
import css from '../styles/pages.css?inline';
import { play, warm } from './live/app.js';
import { NAMES, frontOf, inFront, splitOf } from './live/library.js';
import { SPACES, address, at, first, shows } from './live/first.js';
import { tour } from './live/tour.js';

const $ = s => document.querySelector(s), less = matchMedia('(prefers-reduced-motion:reduce)').matches;

// Nothing in here takes the keyboard from the page around it until somebody has clicked in here.
let theirs = parent === window; const focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (...a) { if (theirs) focus.apply(this, a); };

// A change of theme that's asked for while the last one still shows ends that one early. That's as it should be, and not an error to report.
addEventListener('unhandledrejection', e => { if (e.reason?.name === 'AbortError') e.preventDefault(); });

// ---- The pages. They lie under Margin's page, in a root no theme reaches, each where Margin says. Made once a tab and kept.
const under = (id, before) => { const e = document.createElement('div'); e.id = id; document.documentElement.insertBefore(e, before); const root = e.attachShadow({ mode: 'open' }); root.innerHTML = `<style>${css}</style>`; return root; };
const pages = under('pages', document.body), over = under('card', null), made = new Map();
function pageOf(item) {
  const key = item.id + ' ' + item.url; let e = made.get(key); if (e && made.seen?.[item.id] === item.seen) return e; const name = shows(item.url);
  e = document.createElement('div'); e.className = 'page'; e.append($('#' + name).content.cloneNode(true)); if (name === 'plain') e.querySelector('h2').textContent = item.title || item.url; if (name === 'search') e.querySelector('h2').textContent = item.title;
  made.set(key, e); (made.seen ??= {})[item.id] = item.seen; return e;
}
const set = (e, [x, y, w, h], radii) => Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderRadius: radii.map(r => (r || 0) + 'px').join(' ') });
function lay(places) { const now = new Set(); for (const p of places) { const e = pageOf(p.item); set(e, p.rect, p.radii); if (e.parentNode !== pages) pages.append(e); now.add(e); } for (const e of pages.querySelectorAll('.page')) if (!now.has(e)) e.remove(); }

// What a space opens with, made before it's asked for: laid out of sight at about the size it will have, so that its pictures are there when it's shown.
const waiting = [false, true].map(dark => { const r = under(dark ? 'ahead-dark' : 'ahead', document.body); r.host.classList.toggle('dark', dark); return r; });
async function ahead(id) {
  const s = app.lib.state, t = frontOf(s, id), g = t && splitOf(s, t.id), slim = innerWidth < 900, w = innerWidth - (slim ? 222 : 280), dark = +!!SPACES.find(x => x.id === id)?.dark; if (!t || id === s.activeSpaceByWindow[1]) return;
  for (const [i, tab] of (g ? g.panes.map(m => Object.values(s.tabs).find(x => x.mid === m)) : [t]).entries()) {
    const e = pageOf(tab), k = g?.ratios[i] ?? 1; if (e.isConnected) continue; set(e, [0, 0, slim ? w : w * k, slim ? innerHeight * k : innerHeight], []); waiting[dark].append(e);
    await Promise.all([...e.querySelectorAll('img')].filter(i => i.offsetWidth).map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); }));
  }
}

// ---- The preview card: Margin draws the card, its page comes in here.
let peek = null, there = null; // what it shows; its page's place
const showCard = () => { const on = peek?.in && there; for (const e of over.querySelectorAll('.page')) if (!on || e !== peek.page) e.remove(); if (!on) return; set(peek.page, there.rect, Array(4).fill(there.radius)); if (!peek.page.isConnected) over.append(peek.page); };
const card = place => { there = place; showCard(); };
function preview(url, from) { peek = { url, title: NAMES[url] ?? url, page: pageOf({ id: 'card', url, title: NAMES[url] ?? url }) }; app.send('peek', { peek: { url, title: peek.title, from, loading: true, growing: !less } }); }
const PEEK = {
  'peek.grown': () => { if (!peek) return; peek.in = true; app.send('peek', { peek: { url: peek.url, title: peek.title, loading: false } }); requestAnimationFrame(showCard); },
  'peek.close': () => { if (!peek) return; peek = null; showCard(); requestAnimationFrame(() => app.send('peek', { peek: null, into: true, gone: true })); }, // (a frame later: until then Margin holds the card, and hears of it only while it does)
  'peek.expand': () => { if (!peek) return; const { url } = peek; peek = null; showCard(); app.lib.ask('newTab', { url }); },
  'peek.go': a => { const url = a.url ?? 'https://search.example/?q=' + encodeURIComponent(a.query); NAMES[url] ??= a.query ?? url; peek = null; preview(url); },
};

// ---- What else the app would do.
const say = text => app.send('toast', { text });
const DID = {
  ...PEEK, copyUrl: a => navigator.clipboard?.writeText(a.url).catch(() => {}), dark: on => pages.host.classList.toggle('dark', on), // (some pages and apps have a picture for dark spaces too)
  
  'window.close': () => say('This window stays: it’s the demo'), 'window.minimize': () => say('This window stays: it’s the demo'), 'window.fullscreen': () => { const e = document.documentElement; document.fullscreenElement ? document.exitFullscreen() : e.requestFullscreen?.().catch(() => {}); },
};
let heard = null; const around = (name, detail) => { if (parent !== window) parent.dispatchEvent(new CustomEvent(name, { detail })); };
const start = location.hash === '#first' ? await import('./live/start.js') : null, normal = await first(), began = start?.begun(normal) ?? normal;
const app = await play({ first: normal, lay, card, features: location.hash === '#ask' ? ['ask'] : start?.FEATURES, did: (name, a) => { DID[name]?.(a); heard?.(name, a); }, touched: () => { turning ||= requestAnimationFrame(follow); } });
if (start) { const { past, ...did } = start.answers(app); Object.assign(DID, did); app.past = past; app.lib.back(began); }

// ---- From space to space: the page around this one has a dial with the same themes (scripts/dial.js), and the two agree.
const here = () => app.lib.state.activeSpaceByWindow[1], place = id => SPACES.findIndex(s => s.id === id); let was = here(), wanted = null, going = false, turning = 0, tidy = 0;
const rested = () => app.about.themeDrawn === app.theme && !app.about.swapsPending && !document.querySelector('[m-swipe=spaces].m-swiping');
app.on(() => { const id = here(); if (id === was) return; was = id; around('look', place(id)); clearTimeout(tidy); tidy = setTimeout(async function done() { if (!rested()) { tidy = setTimeout(done, 300); return; } app.lib.rest(); for (const by of [1, -1]) { const next = SPACES[place(id) + by]; if (next && id === here()) await ahead(next.id); } }, 700); });
// How far the fingers have brought the next one in, while they do; where it goes once they lift; and, when it has come to rest, where it is.
let waits = 0; function follow() {
  const e = document.querySelector('[m-swipe=spaces]'), on = e?.classList.contains('m-swiping'), by = on ? -(parseFloat(e.style.getPropertyValue('--m-swipe-offset')) || 0) / (e.offsetWidth || 1) : 0, goes = on && e.classList.contains('m-settling'); turning = 0;
  if (!on) { if (++waits < 12) { turning = requestAnimationFrame(follow); return; } around('look', place(here())); waits = 0; return; } waits = 0;
  if (!goes) around('turning', place(here()) + by); else around('look', place(Math.abs(by) > .5 ? SPACES[place(here()) + Math.sign(by)]?.id ?? here() : here())); turning = requestAnimationFrame(follow);
}
/** To a space, however far: one slide, the theme there before it begins. Asked for again meanwhile: that one next. */
async function go(id) {
  wanted = id; if (going) return; going = true; show.stop();
  while (wanted && wanted !== here()) {
    const to = wanted, limit = ms => new Promise(r => setTimeout(r, ms)); await Promise.race([Promise.all([warm(SPACES[place(to)].theme), ahead(to)]), limit(2500)]); for (let i = 0; i < 60 && !rested(); i++) await limit(50); if (wanted !== to) continue;
    app.lib.near(to); await limit(60); app.press('space.switch', to); await limit(700);
  }
  going = false;
}

// ---- Links in a page. A click goes there, with Shift it opens in a preview card, with ⌘ in a tab behind.
const free = e => !app.over(e.clientX, e.clientY);
// (Margin's page takes the pointer only where it has something, as in the app.)
const let_ = e => { const f = free(e); if (document.body.style.pointerEvents !== (f ? 'none' : '')) document.body.style.pointerEvents = f ? 'none' : ''; };
for (const t of ['pointermove', 'pointerdown', 'wheel']) addEventListener(t, let_, { capture: true, passive: true });
const linkAt = e => e.composedPath().find(x => x.matches?.('a.link')) ?? (free(e) ? pages.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches?.('a.link')) : null);
addEventListener('click', e => {
  const a = linkAt(e); if (!a) return; e.preventDefault(); const url = a.href, card = a.getRootNode() === over; if (card) return; const b = a.getBoundingClientRect(), i = app.area.insets;
  if (e.shiftKey) preview(url, [b.x - i.left, b.y - i.top, b.width, b.height]); else if (e.metaKey || e.ctrlKey) app.lib.ask('newTab', { url, background: true }); else app.lib.ask('navigateTab', { tabId: null, url });
}, true);
addEventListener('pointerdown', e => { theirs = true; if (free(e)) app.send('pressOutside'); }, true);

// ---- For the page around this one (scripts/home.js) and the films (tools/film.ts).
app.shutCard = () => { if (peek) PEEK['peek.close'](); };
document.body.insertAdjacentHTML('afterend', '<svg id="hand" width="26" height="32" viewBox="0 0 26 32" aria-hidden="true"><path d="M3 2v22.500l5.600-5.200 3.900 9 4.300-1.900-3.900-8.800 7.600-.7z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>');
const mine = { get theirs() { return theirs; }, set theirs(on) { theirs = on; } }, show = tour({ app, first: began, hand: $('#hand'), preview, pages, less, mine });
for (const n of ['pointerdown', 'keydown']) addEventListener(n, e => { if (e.isTrusted && !window.film) show.stop(); }, true); // (a film's own mouse is a real one)
window.margin = {
  app, lib: app.lib, tour: show, SPACES, address, at, preview, warm, ahead, go, mine, set heard(f) { heard = f; },
  /** Where one types, in the theme that's worn. */ field: () => [...document.querySelectorAll('.margin-sidebar [aria-label="Search or enter address"]')].find(e => e.getBoundingClientRect().width),
};
// A turn of the wheel that nothing in here takes is for the page around this one.
if (parent !== window) addEventListener('wheel', e => {
  if (e.defaultPrevented || e.ctrlKey || app.sideways || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  for (const x of e.composedPath()) if (x instanceof Element && x.scrollHeight > x.clientHeight + 1 && (e.deltaY < 0 ? x.scrollTop > 0 : x.scrollTop + x.clientHeight < x.scrollHeight - 1) && /auto|scroll/.test(getComputedStyle(x).overflowY)) return;
  e.preventDefault(); parent.scrollBy({ top: e.deltaY * [1, 18, innerHeight][e.deltaMode], behavior: 'instant' });
}, { passive: false });
if (parent !== window) addEventListener('pointermove', e => parent.dispatchEvent(new CustomEvent('over', { detail: [e.clientX, e.clientY] })), { passive: true });
if (window.film) (await import('./live/scenes.js')).scenes(window.margin, DID);
document.documentElement.dataset.ready = ''; parent !== window && parent.dispatchEvent(new CustomEvent('window-ready'));
