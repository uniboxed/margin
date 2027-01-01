// The live window: Margin's real page, with this script and live/app.js as the app under it. The pages and apps in it are made up (pages/window.astro).
import css from '../styles/pages.css?inline';
import { play, warm } from './live/app.js';
import { NAMES, frontOf, inFront, splitOf } from './live/library.js';
import { SIDE, SPACES, address, at, first, shows } from './live/first.js';
import { tour } from './live/tour.js';
import { turned } from './pushes.js';

const $ = s => document.querySelector(s), less = matchMedia('(prefers-reduced-motion:reduce)').matches;

// Nothing in here takes the keyboard from the page around it until somebody has clicked in here.
let theirs = parent === window; const focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (...a) { if (theirs) focus.apply(this, a); };

// A change of theme that's asked for while the last one still shows ends that one early. That's as it should be, and not an error to report.
addEventListener('unhandledrejection', e => { if (e.reason?.name === 'AbortError') e.preventDefault(); });

// ---- The pages. They lie under Margin's page, in a root no theme reaches, each where Margin says. Made once a tab and kept.
const under = (id, before) => { const e = document.createElement('div'); e.id = id; document.documentElement.insertBefore(e, before); const root = e.attachShadow({ mode: 'open' }); root.innerHTML = `<style>${css}</style>`; return root; };
const base = Object.assign(document.createElement('div'), { id: 'base' }); document.documentElement.insertBefore(base, document.body); // the theme's ground once more, under the pages: what the app has under its own, for the moment one is on its way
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
  const s = app.lib.state, t = frontOf(s, id), g = t && splitOf(s, t.id), slim = innerWidth < 900, w = innerWidth - (slim ? SIDE.slim : SIDE.wide) - 8, dark = +!!SPACES.find(x => x.id === id)?.dark; if (!t || id === s.activeSpaceByWindow[1]) return;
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
  
  'window.close': () => say('This window stays: it’s the demo'), 'window.minimize': () => say('This window stays: it’s the demo'), 
};
let heard = null; const around = (name, detail) => { if (parent !== window) parent.dispatchEvent(new CustomEvent(name, { detail })); };
const start = location.hash === '#first' ? await import('./live/start.js') : null, normal = await first(), began = start?.begun(normal) ?? normal;
const app = await play({ first: normal, lay, card, features: location.hash === '#ask' ? ['ask'] : start?.FEATURES, did: (name, a) => { DID[name]?.(a); heard?.(name, a); }, touched: () => { turning ||= requestAnimationFrame(follow); }, quick: () => going || !rested() && !shelf(), step: way => step(way), ground: c => { if (c) document.documentElement.style.setProperty('--base', c); } });
if (start) { const { past, ...did } = start.answers(app); Object.assign(DID, did); app.past = past; app.lib.back(began); }

// ---- From space to space: the page around this one has a dial with the same themes (scripts/dial.js), and the two agree.
const here = () => app.lib.state.activeSpaceByWindow[1], place = id => SPACES.findIndex(s => s.id === id), round = i => (i + SPACES.length) % SPACES.length; // (round: after the last comes the first)
let was = here(), wanted = null, going = false, turning = 0, tidy = 0;
const rested = () => app.about.themeDrawn === app.theme && !app.about.swapsPending && !document.querySelector('[m-swipe=spaces].m-swiping');
app.on(() => { const id = here(); if (id === was) return; was = id; if (from === null && !going) around('look', place(id)); clearTimeout(tidy); tidy = setTimeout(async function done() { if (!rested()) { tidy = setTimeout(done, 300); return; } app.lib.rest(); for (const by of [1, -1]) { if (id === here()) await ahead(SPACES[round(place(id) + by)].id); } }, 700); });
// How far the fingers have brought the next one in, while they do; where it goes once they lift; and, when it has come to rest, where it is. from: the space this
// swipe set out from, to: the one it settles on. (Margin is in the new space as soon as they lift, with the slide still to come: counted from there, it would be one too far.)
let waits = 0, from = null, to = null; function follow() {
  const e = document.querySelector('[m-swipe=spaces]'), on = e?.classList.contains('m-swiping'), by = on ? -(parseFloat(e.style.getPropertyValue('--m-swipe-offset')) || 0) / (e.offsetWidth || 1) : 0, goes = on && e.classList.contains('m-settling'); turning = 0;
  if (!on) { if (to !== null) from = round(to); to = null; if (++waits < 12) { turning = requestAnimationFrame(follow); return; } from = null; if (!going) around('look', place(here())); waits = 0; return; } waits = 0;
  if (goes) { if (from !== null && to === null) { to = from + Math.round(by); if (to < 0 && app.lib.state.near[0] === SPACES[0].id) to = 0; around('look', round(to)); } } // (before the first is the Library, at the start)
  else { if (from === null) from = place(here()); else if (to !== null) { const low = Math.min(from, to) - .05, high = Math.max(from, to) + .05, held = [to, from].find(p => p + by >= low && p + by <= high); from = round(held ?? to); to = null; } around('turning', from + Math.max(-1, Math.min(1, by))); } // (fingers that catch it on its way go on from there)
  turning = requestAnimationFrame(follow);
}
// Whether the one on its way goes to the Library or comes from it: that's before the first space, at the start, and Margin's alone. (No space moves aside for it, it only progresses.)
const shelf = () => { const e = document.querySelector('[m-swipe=spaces].m-swiping'), of = name => parseFloat(e.style.getPropertyValue(name)) || 0; return !!e && app.lib.state.near[0] === SPACES[0].id && here() === SPACES[0].id && !of('--m-swipe-offset') && of('--m-swipe-progress') > 0; };
// Swipes right after each other, each begun while the last still shows: one space a swipe, told to the dial at once, and the window goes to the newest. (Margin's own slide can't be
// that quick here. It takes a theme as soon as nobody swipes, and a browser says too little of the fingers.) The first of them is Margin's: where it goes is known once it's let go.
let steps = 0, sums = 0; function step(way) {
  steps += way; if (sums) return; let tries = 0; (function sum() {
    const e = document.querySelector('[m-swipe=spaces]'); sums = 0; if (!going && e?.classList.contains('m-swiping') && !e.classList.contains('m-settling') && tries++ < 20) { sums = requestAnimationFrame(sum); return; }
    if (!going && e?.classList.contains('m-settling')) { cancelAnimationFrame(turning); follow(); } const i = round((going ? place(wanted) : to === null ? place(here()) : round(to)) + steps); steps = 0; around('look', i); go(SPACES[i].id);
  })();
}
/** To a space, however far, and at once: its page is there, and its theme comes in over the last one. (No slide first, as with a click in the sidebar: the dial has moved already, and that
 *  would be two motions one after the other.) Asked for again meanwhile: that one next, and none of those in between. */
async function go(id) {
  wanted = id; if (going) return; going = true; show.stop(); const limit = ms => new Promise(r => setTimeout(r, ms)), until = async (yes, ms) => { for (const t = performance.now(); !yes() && performance.now() - t < ms;) await limit(12); };
  while (wanted !== here() || !rested()) { // (a swipe still on its way: where that one lands is known once it has)
    const to = wanted; await Promise.race([Promise.all([warm(SPACES[place(to)].theme), ahead(to)]), limit(2500)]); await until(rested, 1500); if (wanted !== to) continue; if (to === here() || !app.lib.state.spaces.some(s => s.id === to)) break;
    app.lib.near(to); const e = document.querySelector('[m-swipe=spaces]'), feel = '--m-swipe-feel'; e?.style.setProperty(feel, 'none'); app.press('space.switch', to); e?.style.removeProperty(feel); // (feel: how a theme slides its spaces; with none Margin goes there without)
    await until(() => here() === to, 700); await limit(20);
  }
  going = false;
}

// ---- Full Page: the page around this one makes this window as large as the browser's, and back (scripts/home.js). Margin says it has been asked, and what its buttons say is right again (tools/app.ts).
const isWhole = () => !!globalThis.marginIsWhole, whole = on => { if (on !== isWhole()) app.press('window.fullscreen'); };
globalThis.marginWhole = on => { document.documentElement.classList.toggle('whole', on); around('whole', on); };
// Escape closes what's open in here, one thing at a time, and then it's the window's own turn.
function escape(e) { const open = app.floats || peek || e.composedPath?.()[0]?.matches?.('input,textarea,[contenteditable]'); setTimeout(() => { if (!open && !e.defaultPrevented && isWhole()) whole(false); }); }
addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing && isWhole()) escape(e); }, true); const pressEscape = () => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }));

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
  app, lib: app.lib, tour: show, whole, pressEscape, size: app.size, /** The window has another size, and is drawn at it at once: in this very frame. */ sized() { dispatchEvent(new Event('resize')); }, SPACES, address, at, preview, warm, ahead, go, mine, set heard(f) { heard = f; },
  /** Where one types, in the theme that's worn. */ field: () => [...document.querySelectorAll('.margin-sidebar [aria-label="Search or enter address"]')].find(e => e.getBoundingClientRect().width),
};
// A turn of the wheel that nothing in here takes is for the page around this one.
if (parent !== window) addEventListener('wheel', e => {
  if (e.defaultPrevented || e.ctrlKey || app.sideways || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  for (const x of e.composedPath()) if (x instanceof Element && x.scrollHeight > x.clientHeight + 1 && (e.deltaY < 0 ? x.scrollTop > 0 : x.scrollTop + x.clientHeight < x.scrollHeight - 1) && /auto|scroll/.test(getComputedStyle(x).overflowY)) return;
  e.preventDefault(); if (isWhole()) return; const by = turned(e); around('push', [by, performance.timeOrigin + e.timeStamp - parent.performance.timeOrigin]); parent.scrollBy({ top: by, behavior: 'instant' });
}, { passive: false });
if (window.film) (await import('./live/scenes.js')).scenes(window.margin, DID);
document.documentElement.dataset.ready = ''; parent !== window && parent.dispatchEvent(new CustomEvent('window-ready'));
