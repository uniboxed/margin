// The homepage. First the window lies there taken apart; scrolling puts it together (scripts/layers.js), and then it's Margin itself, to try (scripts/show.js), with the
// themes on a dial beside it (scripts/dial.js) and a few notes by hand (scripts/hints.js). Scrolling on, the window changes its theme twice, so that everybody sees
// what it's about, and then the page goes on: see "The scroll" below.
// One sky is behind it all. It changes now and then while nothing moves, and nobody should catch it doing so (scripts/sky/stage.js). The last part has a sky of its own.
import { stage } from './sky/stage.js';
import { THINGS, LOAD, WIDE, dress } from './sky/skies.js';
import { pick as choose, note, id as idOf } from './sky/pick.js';
import { alone } from './alone.js';
import { show } from './show.js';
import { layers } from './layers.js';
import { dial } from './dial.js';
import { hints } from './hints.js';
import { pushes, turned } from './pushes.js';
import { SPACES, title } from './live/first.js';
import { lightIn } from './sky/colour.js';
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], flag = k => (location.hash.match(new RegExp(k + '=(\\d+)')) || [])[1];
const canvas = $('#sky'), s = window.stage = await stage(canvas), still = matchMedia('(prefers-reduced-motion:reduce)').matches, touch = matchMedia('(pointer:coarse)').matches;
if (!s) { document.documentElement.classList.remove('js', 'mid'); const n = $('.pin noscript'); n.outerHTML = n.textContent; await new Promise(() => {}); } // a machine that can't draw the sky: the plain page, as without any script
const clamp = x => Math.min(1, Math.max(0, x)), ease = x => (x = clamp(x), x * x * (3 - 2 * x)), mix = (a, b, x) => a + (b - a) * x, wait = ms => new Promise(r => setTimeout(r, ms));

const FILM = .75, EAGER = .1; // FILM: how far they scroll, in screen heights, while the window comes together. EAGER: how much of that is enough, and it finishes by itself
const LAST = 2, HARD = 6800, ROOM = 6000; // LAST: the last theme that scrolling goes to by itself. HARD: a swipe that would go so far, in pixels, isn't held up by anything. ROOM: more than any swipe runs in a few frames
const GROWS = .5; // how many seconds the window takes to fill the browser's
const EVERY_LOOK = 4200; // how long the first screen keeps a theme

// ---- The sky. One for the whole page, whatever goes by in front of it: it never changes because somebody scrolls.
const pick = (...busy) => choose(null, busy, busy), skyOf = look => ({ ...look, wide: WIDE.includes(look.preset) }), warm = look => s.warm(look.sim, LOAD[look.sim], look.preset, look).catch(() => {});
let turn = flag('sky') ? dress(THINGS[flag('sky') % THINGS.length], +flag('kind') || 0, +(flag('shape') || flag('kind') || 0)) : pick(), after = pick(turn); // turn: the sky that's there. after: the one that comes next
let c = 0, goal = 0, pace = 0; // goal: how much of the window's coming together their scroll asks for, see asked(). c: how much is shown. pace: how fast they scroll, screen heights a second
let going = 0, changed = 0, scrolled = -1e4, light = '#fff'; // going: a sky is on its way. scrolled: when the page last moved. light: what it sheds on the browser
let spots = null, up = still ? 1 : 0, move = null; const free = alone(s, { still, at: () => scrollY, wake: () => frame.wake() }); // up: 0 while the browser waits below the screen and the sky is seen whole, 1 when it has risen
// Where a sky's subject stands and how big: whole under the words first, then larger, behind the browser, and there it stays.
const between = (a, b, x) => ({ at: [0, 1].map(i => mix(a.at[i], b.at[i], x)), r: mix(a.r, b.r, x) }), risen = () => ease(up) * (1 - ease(free.now / .5));
const high = look => ['hole', 'flow'].includes(look.sim) || look.preset === 'galaxy' ? .1 : 0; // flat things need to stand higher to be seen over the browser
const AROUND = ['wings', 'galaxy', 'rings', 'jet', 'sun', 'wormhole', 'ripple', 'waves', 'disc', 'reflect', 'nest', 'nova', 'belt', 'crash']; // these would hide behind the smaller browser, so they grow until they stand out around it
s.spot = look => {
  const { at: [x, y], r } = look.preset === 'eclipse' ? spots.around : spots.behind, wider = AROUND.includes(look.preset), { at: [x2, y2], r: r2 } = wider ? spots.round : spots.said;
  return between(between(spots.whole, between({ at: [x, y + high(look)], r }, { at: [x2, y2 + (wider ? 0 : high(look) * 1.3)], r: r2 }, ease(c)), risen()), spots.alone, ease((free.now - .5) / .5));
};
s.risen = risen;
// What needs no drawing now gets none. slide: the window goes from one theme to the next, and the graphics card is the window's. whole: the window fills the screen. under: the last part covers this sky. past: the page flies by in front of it, or moves at all while the last part is coming in, which has a sky of its own to draw.
const why = { slide: false, whole: false, under: false, past: false }, rests = (k, on) => { if (why[k] === on) return; why[k] = on; s.idle = Object.values(why).some(Boolean); };
// While the mouse rests an unseen hand plays with the sky: above the browser where it covers the middle, round the subject everywhere else.
const round = s.wander, close = (sky, t) => { const [x, y] = sky.seat().at; return [.5 + (x + .09 * Math.sin(t * .5)) / sky.aspect, .5 - y - .07 * Math.cos(t * .37)]; };
s.wander = t => { if (s.look.preset === 'eclipse') return close(s, t); const a = round(t), k = risen(); return [mix(a[0], .5 + .37 * Math.sin(t * .5), k), mix(a[1], .19 + .11 * Math.cos(t * .73), k)]; };
// The sky's light falls on the browser, and night falls the way that light goes. Reading the sky makes the page wait, so never in the middle of a scroll, and only once for each sky.
const seen = new Map(), there = k => s.look === k && (s.changing === null || s.changing > .1);
function side(d, { at, r }) { // from a sky's dark side to its lit side
  let x = 0, y = 0, sum = 1e-6; for (let i = 0; i < 1440; i++) { const X = ((i % 48 + .5) / 48 - .5) * s.aspect - at[0], Y = ((i / 48 | 0) + .5) / 30 - .5 - at[1]; if (Math.hypot(X, Y) > r * 1.3) continue; const w = (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) ** 2; x += X * w; y += Y * w; sum += w; }
  x /= sum; y /= sum; const l = Math.hypot(x, y); return l > r * .06 ? [x / l, y / l] : null;
}
const colour = async (k = now) => {
  const id = idOf(k); while (!there(k) || (!seen.has(id) && Math.abs(pace) > .15)) { await wait(80); if (k !== now) return; }
  if (!seen.has(id)) { const px = await s.pixels(); if (k !== now) return; seen.set(id, [lightIn(px), side(px, s.spot(k))]); }
  while (s.changing !== null && s.changing < .4) await wait(50); if (k !== now) return; light = seen.get(id)[0]; put(big, '--light', light); frame.wake();
};

// Goes to another sky. time: how many seconds it takes.
let now = null;
async function go(next, time) {
  const mine = going = Math.random(), was = seen.get(idOf(now))?.[1], a = Math.random() * 6.28; now = next; note(next); changed = performance.now();
  const shown = s.show(next.sim, LOAD[next.sim], next.preset, next, { time, way: was || [Math.cos(a), Math.sin(a)] }); colour(next); await shown; if (going === mine) { going = 0; changed = performance.now(); frame.wake(); }
}
// ---- The end. Its words stand inside an eclipse, and that's a piece of the page as they are: a canvas of its own (components/End.astro), drawn before anybody gets there. So it's there
// however fast they come, and goes up the screen with its words. Its upper edge comes up out of the other sky. Until it's drawn there's a plain one under it (styles/story.css).
const last = $('.end'), dome = $('.end canvas'), closing = $('.close'), run = $('.close>i'); let moon = null, endAt = 0, shut = 1e9; // endAt: where it's in the middle of the screen. shut: from where on it covers all of it. In pixels, as if nothing had made the page longer
async function eclipse() {
  const m = await stage(dome, { fades: true }); if (!m) return; const look = { ...skyOf(dress(THINGS.find(t => t.name === 'Eclipse'), Math.random() * 6 | 0)), coarse: .75 };
  m.wander = t => close(m, t); m.spot = () => spots.end; moon = m; measure(); frame.wake(); await m.show(look.sim, LOAD[look.sim], look.preset, look); m.sim.grown?.();
  for (let i = 0; i < 30 && !still; i++) { await new Promise(requestAnimationFrame); m.step(1 / 60); m.render(); } dome.classList.add('on'); // (some of it is made of pieces, one a frame)
  dome.addEventListener('click', e => { const b = dome.getBoundingClientRect(); m.tap((e.clientX - b.x) / b.width, (e.clientY - b.y) / b.height); });
}
// ---- The scroll. While the window comes together, and while it's there, everything stays where it is on the screen (.pin), so nobody can see how far the page has
// really scrolled. What counts is worked out from it instead: apart, how much of the coming together their scroll has asked for. That way a swipe from the first screen
// ends with the window in its place, however hard it was: the page behind gets longer while the swipe runs on, and once it's still, it's as long as before, without anything
// to see. The same way a swipe takes the window to its next theme, twice, and then the page goes on. And the same way one that comes down to the end stays there, and the next goes on to
// the foot of the page. The browser does the scrolling all the time; nothing is held back.
let F = 0, L = 0, apart = 0, lastY = 0, jumped = -1e4, stirred = false, at = 0, quietFor = 0, way = 0; // F: how long the coming together is. L: how far the page scrolls until the window goes up with it, F when nothing goes on. at: where they are, in screen heights: past F/H the page goes by
const film = $('.film'), long = v => { L = v; put(film, 'height', pin + v + 'px'); }, jump = y => { scrollTo({ top: y, behavior: 'instant' }); lastY = Math.max(0, scrollY); jumped = performance.now(); };
const push = pushes(); let does = '', begun = 0, stepped = 0, rested = 0, fingersOn = 0; // does: what this swipe is for: 'land' (from the first screen to the window), 'turn' (the next theme), 'home' (up from the page to the window), or nothing: just scrolling
let theme = 0, own = false, led = 0; // theme: the one scrolling has brought it to. own: they've chosen one by themselves, and from then on scrolling never changes it. led: when scrolling last did
const turns = () => !still && !own && !!win.ready, lead = i => { theme = i; led = performance.now(); hold(900); turner.lead(i); win.go(SPACES[i].id); };
const room = () => { if (does !== 'home' && L - lastY < ROOM / 2) long(lastY + ROOM); }, higher = () => { if (lastY < ROOM / 6) { long(L + ROOM); jump(lastY + ROOM); } }; // more to scroll below, and above
const goOn = () => { does = ''; if (lastY <= L) long(Math.max(F, lastY)); }; // the page goes on from right here
let over = 0, by_ = false; const ending = () => L + endAt - F, stay = v => { if (v !== over) { over = v; put(run, 'height', v + 'px'); } }; // over: how much longer the page is at the end. by_: this swipe began there, and goes by. ending: where the last part has the screen
// A new swipe of the trackpad, or the wheel's next turn: what it's for depends on where it begins.
function begin(down) {
  begun = theme; stepped = push.last; const there = apart >= F, end = ending(); does = ''; by_ = lastY >= end - 1; if (by_ && over) { if (down) stay(Math.min(over, lastY - end)); else ends(); }
  if (lastY > L) { if (!down) does = 'home'; return; }
  if (down) { if (!there) does = 'land'; else if (turns() && theme < LAST) does = 'turn'; else goOn(); } else if (there && turns() && theme > 0) { does = 'turn'; higher(); } if (does) room();
}
function pushed(by, t) {
  if (wideTo) return;  clearTimeout(rested); rested = setTimeout(rest, 900); if (!by || free.want || free.now > .01) return; read(); if (push.turn(by, t)) begin(by > 0); const down = push.way > 0, hard = push.will > HARD;
  if (does === 'turn') {
    // One swipe, one theme. Fingers that go on and on get the next one after a while, and a really hard swipe goes through them all, and on.
    let to = begun + (push.moved > 44 ? push.way : 0); if (push.steady && t - stepped > 850) { begun += push.way; to += push.way; stepped = t; }
    if (hard || to > LAST || to < 0) { lead(down ? LAST : 0); if (down) goOn(); else does = ''; } else if (to !== theme) lead(to);
  }
  if (does) { room(); if (!down && does !== 'home') higher(); } if (down && !by_ && lastY + (push.will - push.moved) * 1.3 + 3 * H > ending() && ending() + over - lastY < ROOM / 2) stay(over + ROOM); frame.wake();
}
// How far the page has scrolled since the last look at it, and what that means.
function read() {
  const y = Math.max(0, scrollY), d = y - lastY, was = lastY; lastY = y; if (!d) return false;
  if (Math.abs(d) > ROOM * .6 && performance.now() - jumped < 400) { if (y > L) apart = F; return false; } // (one of our own, heard of late)
  stirred = true; way = Math.sign(d); if (y > L) apart = F;
  else if (was > L) { // up from the page: there's the window. A swipe ends here, unless it's a hard one
    if (does === 'home' && push.will - push.moved < HARD / 2) { does = 'held'; apart = F; higher(); } else { does = ''; apart = Math.min(F, y); } }
  else if (does === 'turn' || does === 'held') apart = F; else apart = Math.min(F, Math.max(0, apart + d)); if (!y) apart = 0;
  if (does) room(); return true;
}
// All is still: the page is as long as before, and scrolled to where that is.
function ends() { const end = ending(), y = lastY, was = over; stay(0); if (was && y > end) jump(Math.max(end, y - was)); }
function rest() { if (fingersOn) return; clearTimeout(rested); read(); ends(); const y = lastY; does = ''; if (y > L) { const over = y - L; if (L !== F) { long(F); jump(F + over); } } else { if (Math.abs(y - apart) > 1) jump(apart); if (L !== F) long(F); } }
// Stopped halfway, the window goes on by itself: all the way, or back.
function settled() { if (lastY <= L && apart > 0 && apart < F && quietFor > .12 && !fingersOn && !free.now && performance.now() - push.last > 150) { apart = apart / F > (way < 0 ? 1 - EAGER : EAGER) ? F : 0; rest(); } }
const asked = () => still ? +(apart > F / 2) : F ? apart / F : 0;
addEventListener('wheel', e => { if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; pushed(turned(e), e.timeStamp); }, { passive: true }); addEventListener('push', ({ detail: [by, t] }) => pushed(by, t)); // (push: from the window, scripts/window.js)
addEventListener('touchstart', e => { fingersOn = e.touches.length; read(); if (apart < F && lastY <= L) { does = 'land'; room(); } else rest(); }, { passive: true }); for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { fingersOn = e.touches.length; clearTimeout(rested); rested = setTimeout(rest, 900); frame.wake(); }, { passive: true });
// Whatever else moves the page finds it as long as it is. A page down from the first screen ends at the window, too.
addEventListener('keydown', e => {
  if (e.target.closest?.('input')) return; const k = e.key; rest(); if ((k === ' ' && !e.shiftKey && !e.target.closest?.('button,a,[role]')) || k === 'PageDown') { if (apart < F && lastY <= L) { does = 'land'; room(); clearTimeout(rested); rested = setTimeout(rest, 900); } }
}, true);
addEventListener('click', e => { if (e.target.closest?.('a[href*="#"]')) rest(); }, true); addEventListener('pagehide', rest);

// ---- The window: Margin itself.
const big = $('#big'), stack = layers(big, $('.tags'), { still }), win = show(big, { layers: stack }), wheel = $('.dial'), notes = hints($('.hints'), { still });
let soon = 0; const about = async list => { const mine = ++soon; if (!navigator.connection?.saveData) for (const i of list) { if (mine !== soon) return; await win.warm(SPACES[i].theme); await wait(60); } }; // (one after the other, so that the one they go to never waits for the rest)
const turner = dial(wheel, { still, pick: i => { fingers = false; hold(900); win.go(SPACES[i].id); }, near: async list => { for (const i of list) await win.warm(SPACES[i].theme); }, about, used: () => { own = true; notes.done('dial'); } });
// It comes at the first sign of a person, so a page nobody touches stays light. Until the window can be used, nothing says so.
win.onLive(on => { $('.said').classList.toggle('there', on); if (!on) { theme = 0; turner.lead(0); } else { look(); turner.said(0); win.live.heard = did; win.frame.contentDocument.addEventListener('input', typed, true); } frame.wake?.(); });
const signs = ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'keydown', 'scroll'], sign = () => { for (const n of signs) removeEventListener(n, sign); if (up === 1) win.start(); else late = true; }; let late = false; for (const n of signs) addEventListener(n, sign, { passive: true });
// A scroll is always the page's: the window takes the pointer only when it comes while the page is still. But two fingers going sideways over it are never the page's, nor the browser's.
const open = () => win.live && quietFor > .1 && c === 1 && !free.now, take = on => { if (win.frame) put(win.frame, 'pointerEvents', on ? 'auto' : 'none'); };
big.addEventListener('pointermove', () => { if (open()) take(true); }, { passive: true }); big.addEventListener('wheel', e => { if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); if (win.live && c === 1) take(true); }, { passive: false });
$('.enter button').onclick = () => { rest(); if (c < 1) scrollTo({ top: F, behavior: 'instant' }); win.start(); win.whenLive(() => { win.live.tour.stop(); win.live.mine.theirs = true; win.frame.focus(); win.frame.contentWindow.focus(); win.frame.contentDocument.querySelector('.margin-sidebar button, button')?.focus(); }); };
// The window and the dial agree, and the notes go once what they say has been done.
let fingers = false, shownAt = 0, looking = 0, waking = 0;
// (The sky holds its breath while the window slides from one theme to the next.)
const hold = ms => { rests('slide', true); clearTimeout(waking); waking = setTimeout(() => rests('slide', false), ms); };
addEventListener('turning', ({ detail: v }) => { fingers = true; hold(600); notes.turn(v - shownAt); turner.turning(v); }); addEventListener('look', ({ detail: i }) => { notes.let(); turner.said(i); if (i !== shownAt) { hold(900); if (fingers) notes.done('swipe'); if (win.live && (fingers || i > LAST || performance.now() - led > 5000)) own = true; } fingers = false; shownAt = i; look(); });
const typed = () => notes.done('bar'), did = (name, a) => { const url = name === 'ask:openPin' ? win.live?.lib.state.pins.find(p => p.id === a?.pinId)?.url : name === 'ask:activateTab' ? a?.hint?.url : name === 'app.open' ? 'app:' : ''; if (url?.startsWith('app:')) notes.done('app'); };
// Where what they speak of is, in the theme that's worn: looked for once it's drawn.
function look() {
  clearTimeout(looking); looking = setTimeout(() => {
    const m = win.live; if (!m || !poses) return; const d = win.frame.contentDocument, k = poses[1].k, at = e => { const b = e?.getBoundingClientRect(); return b?.width && b.x < bw * .4 ? [W / 2 + poses[1].x + (b.x + b.width / 2 - bw / 2) * k, poses[1].y + (b.y + b.height / 2) * k] : null; };
    const bar = d.querySelector('[m-swipe=spaces]'), b = bar?.getBoundingClientRect(), pin = m.lib.state.pins.find(p => p.spaceId === m.tour.here() && !p.folderId && p.url.startsWith('app:'));
    notes.aim({ dial: above, swipe: b && b.x < bw * .4 ? [W / 2 + poses[1].x + (b.x + b.width / 2 - bw / 2) * k, poses[1].y + (b.y + b.height * .74) * k] : null, app: at(pin && m.tour.row(pin.title)), bar: at(m.field()) });
  }, 900);
}

// ---- Where the browser stands in each part: x from the middle, top, size.
let W, H, poses, first, bw = 1240, bh = 800; const put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; k[0] === '-' ? e.style.setProperty(k, v) : k === 'inert' ? e.inert = v : e.style[k] = v; } }; // put: only what changed, so the page never works out the rest again
const small = () => { for (const k of ['width', 'height', 'marginLeft', 'borderRadius']) put(big, k, ''); };
const words = $('.words'), meant = $('.said'), makes = $('#make'), questions = $('#questions'), grip = $('.grip'); let pin = 0, above = null; // pin: how high what stays on screen is. above: a place just over the names on the dial
function measure() {
  W = document.documentElement.clientWidth; H = innerHeight; const phone = W <= 760, tall = W <= 900 || W < H, flat = W <= 1060 || W < H; document.body.classList.toggle('tall', tall);
  small(); const w = bw = big.offsetWidth, h = bh = big.offsetHeight, k1 = Math.min((W - (phone ? 20 : 72)) / w, (H - (phone ? 90 : 56)) / h);
  // The sky's subject. First screen: whole, under the words; then behind the window, large enough to rise over its top.
  const spot = (x, y, r) => ({ at: [(x - W / 2) / H, .5 - y / H], r: r / H }), said = words.offsetHeight;
  const top = Math.max(said + 116, H * .33), high0 = (top + 58 - said) / 2; // high0: also in home.css, so the words stand there before this runs
  const below = high0 + said, big0 = Math.min(H * .55, W * .62), whole = spot(W / 2, (below + H) / 2 + 4, Math.min((H - below) / 2 - 22, W * .44)), behind = spot(W / 2, top + big0 * .36, big0), around = spot(W / 2, tall ? top + 20 : H * .31, tall ? big0 * .8 : H * .42); // around: the eclipse, with the words inside it
  // To try: the window as large as it goes, with its words above it and the themes beside it, or on a narrow screen under it. There the two may reach past the foot of a low screen, rather than be too small to use.
  // Beside it on the left stand the notes, on the right the dial: they get what they need, and the window the rest. Its words are a little smaller over it where they'd cost it some of its size.
  const from0 = phone ? 62 : flat ? 84 : 66, note = flat ? (phone ? 36 : 48) : 0, foot = flat ? (phone ? 104 : 112) : 16, gap = phone ? 12 : flat ? 24 : 16, [left, side] = [172, 192].map(v => v * Math.max(1, Math.min(1.5, W / 1900))), across = flat ? (W - (phone ? 28 : 72)) / w : (W - left - side) / w;
  const high = () => (H - from0 - meant.offsetHeight - gap - note - foot) / h; meant.classList.remove('low'); if (!flat && high() < across) meant.classList.add('low'); const head0 = from0 + meant.offsetHeight + gap + note, k3 = flat ? Math.min(across, Math.max(phone ? .5 : 0, high())) : Math.min(across, high()), spare = Math.max(0, H - head0 - h * k3 - foot) * .42, from = from0 + spare, head = head0 + spare, end = head + h * k3, r3 = tall ? W * .6 : Math.min(H * .66, W * .44), off = flat ? 0 : Math.min(0, W / 2 - side - w * k3 / 2);
  put(meant, 'top', from + 'px'); pin = Math.max(H, flat ? end + foot : 0); put($('.pin'), 'height', pin + 'px'); { const was = F; F = Math.round(FILM * H); put($('#themes'), 'top', F + 'px'); apart = was ? apart / was * F : 0; long(Math.max(F, L - was + F)); }
  put(last, 'top', (H - last.offsetHeight) / 2 + 'px'); const full = dome.offsetHeight || H, lead = -dome.offsetTop, mid0 = lead + last.offsetHeight / 2; if (moon) moon.fade = lead / full * .94; // the end: how large its eclipse is says styles/story.css
  spots = { said: spot(W / 2, H * .05 + r3, r3), round: spot(W / 2, head + h * k3 / 2, r3 * 1.5), alone: { at: [0, 0], r: Math.min(.37, W * .43 / H) }, whole, behind, around, end: { at: [0, .5 - mid0 / full], r: (parseFloat(getComputedStyle(last).getPropertyValue('--moon')) || H * .3) * 1.29 / full } };
  // The first screen: the layers as large as they fit under the words, with some air under those, and with room for their names: beside them, or on a narrow screen over and under them.
  stack.measure(W, w, h, tall); const under = high0 + said; first = stack.fit(W, under + (phone ? 72 : tall ? 96 : Math.max(34, H * .042)), H - (phone ? 18 : tall ? 64 : 12), phone ? 8 : tall ? 36 : 18);
  stack.name(first, tall ? [phone ? 20 : 44, under + 20, W - (phone ? 20 : 44), H - (phone ? 16 : 30)] : [20, under, W - 20, H - 14]); { const [l, t, r, b] = first.room; put(grip, 'left', l + 'px'); put(grip, 'top', t + 'px'); put(grip, 'width', r - l + 'px'); put(grip, 'height', b - t + 'px'); }
  poses = [{ x: first.x - W / 2, y: first.y - h * first.k / 2, k: first.k }, { x: off, y: head, k: k3 }];
  // The dial: on the right of the window, or under it.
  const l = W / 2 + off - w * k3 / 2, R = W / 2 + off + w * k3 / 2, mid = head + h * k3 / 2, size = flat ? 1 : Math.min(1.5, Math.max(1, k3 / 1.05)), step = 43 * size, reach = Math.min(h * k3 / 2 + 10, 262 * size); // size: on a very large screen the names and the notes grow with the window
  put(wheel, 'fontSize', size > 1 ? 20 * size + 'px' : ''); put($('.hints'), 'fontSize', size > 1 ? 21 * size + 'px' : '');
  put(wheel, 'top', (flat ? end + 14 : mid - reach) + 'px'); put(wheel, 'left', flat ? '0' : R + 6 + 'px'); put(wheel, 'width', flat ? '100%' : W - R - 6 + 'px'); put(wheel, 'height', flat ? foot - 14 + 'px' : 2 * reach + 'px');
  turner.lay(flat ? { flat, x: W / 2, y: phone ? 14 : 18, r: Math.max(420, W * .8), reach: Math.min(W * .56, 520) } : { flat, x: 22, y: reach, r: 420 * size, reach, step, room: W - R - 6 - 14 });
  notes.lay({ flat, window: [l, head, R, end], left: flat ? Math.max(l, 20) : 20, right: W - 22, top: head - note - 2 }); above = flat ? null : [R + 74, Math.max(mid - reach + 34 - 34 * size, 96 + 56 * size)]; notes.aim({ dial: above }); look();
  const page = e => e.getBoundingClientRect().top + scrollY; endAt = page(closing) + last.offsetHeight / 2 - H / 2 - L + F; shut = endAt + H / 2 - last.offsetHeight / 2;
}
function draw() {
  // the window
  const g = ease(c), [A, B] = poses, off = free.now, down = Math.max((1 - up) * (1 - ease(c / .3)), ease(off / .5)), k = mix(A.k, B.k, g), mid = mix(A.y + bh * A.k / 2, B.y + bh * B.k / 2, g), y = down * (H - first.top + 60); // (scrolling brings it up too)
  put(big, 'transform', `translate(${mix(A.x, B.x, g)}px,${mid - bh * k / 2 + y}px)` + (down > .001 ? ` perspective(1700px) rotateX(${down * -14}deg)` : '') + ` scale(${k})`);
  if (c > 0) stack.home(); win.whole(c === 1); put(big, '--whole', clamp((g - .92) / .08)); put(big, 'pointerEvents', c === 1 ? 'auto' : 'none'); $('.tags').classList.toggle('here', up === 1); stack.draw(g, { x: W / 2 + mix(A.x, B.x, g), y: mid, k }, up === 1 ? (1 - clamp(g * 3.6)) * (1 - clamp(down * 3)) : 0, y); put(grip, 'pointerEvents', c < .02 && up === 1 && !off ? 'auto' : 'none');  put(big, '--lit', ease(up * 1.4 - .4) * (1 - down));
  // the words
  const say = (e, a, y, size) => { put(e, 'opacity', a); put(e, 'transform', a > 0 && a < 1 ? `translateY(${y}px) scale(${size})` : ''); e.classList.toggle('on', a > .5); };
  const hush = ease((off - .52) / .24), bar = $('header'), shown = 1 - ease((off - .76) / .22), a = ease((c - .6) / .34); say(words, (1 - clamp(g * 2.8)) * (1 - hush), -g * H * .13 - hush * 50, 1); say(meant, a, (1 - a) * 34, .97 + .03 * a);
  put(wheel, 'opacity', a); put(wheel, 'pointerEvents', a < .5 ? 'none' : 'auto'); notes.show(c === 1 && !!win.live);
  bar.classList.toggle('off', !shown); { const y = at * H; bar.classList.toggle('over', y > F + 24 && (y < endAt - H * .3 || y > endAt + H * .12)); } put(bar, 'opacity', shown < 1 ? shown : ''); put(bar, 'transform', shown < 1 ? `translateY(${(shown - 1) * 40}px)` : '');
  if (wide || wideTo) { const gone = 1 - grow(); notes.show(false); put(wheel, 'opacity', gone); put(meant, 'opacity', gone); put(bar, 'opacity', gone); take(true); } else { if (big.was?.width) small(); if (!quietFor) take(false); else if (touch && open()) take(true); }
}

// ---- Full Page. Whatever asks for it in the window (a button, its menu, a key), the window grows out of its place until it fills the browser's, over all else, and
// Escape or the same button takes it back there. The page behind stands still meanwhile. wide: how far it has grown, 0 to 1. wideTo: where it's going.
let wide = 0, wideTo = 0, held_ = null; const others = [$('header'), wheel, words, meant, $('.enter'), makes, questions, last, $('footer')];
addEventListener('whole', ({ detail: on }) => {
  if (!win.live || on === !!wideTo) return; wideTo = +on; const d = win.frame.contentDocument; if (on) { held_ = d.activeElement; rest(); measure(); stack.hide(true); }
  document.documentElement.classList.add('whole'); if (on) for (const e of others) e.inert = true; win.live.size(true); if (still) wide = wideTo; frame.wake(); if (still) grown();
});
// (The window is as large as it goes, or back in its place.)
function grown() {
  win.live?.size(false); draw(); rests('whole', !!wideTo); if (wideTo) return; for (const e of others) e.inert = false; document.documentElement.classList.remove('whole'); measure(); draw();
  win.frame.focus(); if (held_?.isConnected) held_.focus({ preventScroll: true }); held_ = null; look();
}
addEventListener('keydown', e => { if (e.key !== 'Escape' || !wideTo || !win.live) return; e.stopImmediatePropagation(); e.preventDefault(); win.live.pressEscape(); }, true);
// Its size on the way. In the end one of its pixels is one of the browser's, or more where it was shown larger already; on a narrow screen it stays as wide inside as it is in its place.
function grow() {
  const e = wide < .5 ? 4 * wide ** 3 : 1 - (2 - 2 * wide) ** 3 / 2, B = poses[1], k1 = W <= 760 ? W / bw : Math.max(Math.min(1, W / 1000), B.k), w = Math.ceil(mix(bw, W / k1, e) - .01), h = Math.ceil(mix(bh, H / k1, e) - .01), k = mix(B.k, k1, e);
  put(big, 'width', w + 'px'); put(big, 'height', h + 'px'); put(big, 'marginLeft', -w / 2 + 'px'); put(big, 'borderRadius', 16 * (1 - e) + 'px'); put(big, '--lit', (1 - e)); win.live?.sized();
  put(big, 'transform', `translate(${mix(B.x, 0, e)}px,${mix(B.y, -$('.pin').getBoundingClientRect().top, e)}px) scale(${k})`); return clamp(e * 2.5);
}

// ---- One clock. It follows the scroll closely and rests when nothing moves.
let awake = 0, swaying = false, before = 0, had = 0; // swaying: only the layers lean a little, which nothing has to wait for
function frame(t) {
  const lag = before ? (t - before) / 1000 : 1 / 60, dt = Math.min(.05, lag); before = t; read(); const moved = stirred; stirred = false; if (does) room(); at = (lastY > L ? F + lastY - L : apart) / H; if (over && at * H > endAt) at = Math.max(endAt, at * H - over) / H; pace = Math.abs(at - had) > .8 ? 0 : pace + ((at - had) / dt - pace) * .35; had = at;
  quietFor = moved || Math.abs(pace) > .05 ? 0 : quietFor + dt; settled(); goal = asked(); { const d = goal - c, most = dt / .34; c += still ? d : clamp1(d * (1 - Math.exp(-dt / (quietFor ? .13 : .045))) + Math.sign(d) * dt * (quietFor ? .3 : 0), d, most); if (Math.abs(goal - c) < 3e-4) c = goal; }
  if (move) { move.t = Math.min(1, move.t + dt / move.s); up = mix(move.from, move.to, move.to ? 1 - (1 - move.t) ** 3.2 : move.t ** 2 * (3 - 2 * move.t)); if (move.t === 1) { move.done(); move = null; } }
  if (wide !== wideTo) { const by = Math.min(.2, lag) / GROWS; wide = wideTo ? Math.min(1, wide + by) : Math.max(0, wide - by); /* (as long as it says, also where a theme is slow to draw) */ if (wide === wideTo) grown(); }
  const freed = free.step(dt), turns = stack.step(dt, c < 1); draw(); rests('under', at * H >= shut); rests('past', c === 1 && at * H > F && Math.abs(pace) > (at * H > endAt - 1.34 * H ? .06 : why.past ? .3 : 1.2)); if (moved) { s.calm = false; scrolled = t; } const moving = c !== goal || !!move || freed || wide !== wideTo; big.classList.toggle('moving', moving || (c > 0 && c < 1)); swaying = turns && !moving && quietFor >= .4; awake = moving || turns || quietFor < .4 ? requestAnimationFrame(frame) : 0; if (!awake) before = pace = 0;
}
const clamp1 = (by, d, most) => { const v = Math.max(-most, Math.min(most, by)); return Math.abs(v) > Math.abs(d) ? d : v; };
const lift = (to, s) => new Promise(done => { move = { from: up, to, s, t: 0, done }; frame.wake(); }), pause = async ms => { for (const t = performance.now(); performance.now() - t < ms && c < .1;) await wait(60); }; // a scroll ends the wait
frame.wake = () => { awake ||= requestAnimationFrame(frame); };
measure(); if (location.hash.length > 1 && scrollY < 5 && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') $(':target')?.scrollIntoView({ behavior: 'instant' }); // a link straight to one of them: the browser looked before they had a place
lastY = Math.max(0, scrollY); apart = Math.min(F, lastY); had = at = lastY / H; c = goal = lastY >= F - 2 ? 1 : 0; now = skyOf(turn); note(now);
await Promise.all([s.show(now.sim, LOAD[now.sim], now.preset, now), $('.plate img').decode().catch(() => {}), document.fonts.ready]); for (let j = 0; j < 45; j++) s.step(1 / 30); // the sky has already arrived when the page shows
if (c) up = 1; measure(); await colour(); canvas.classList.add('on'); draw(); document.documentElement.classList.add('here'); changed = performance.now(); window.ready = true;
addEventListener('scroll', () => { if (scrollY > 2) free.back(); frame.wake(); }, { passive: true });
addEventListener('resize', () => { if (!does) { rest(); const on = lastY - F; measure(); jump(on > 0 ? F + on : apart); /* the same part stays in view */ } else measure(); frame.wake(); });
new ResizeObserver(() => { measure(); frame.wake(); }).observe(questions); // a question opened
// Tabbing to the dial goes there.
wheel.inert = false; wheel.addEventListener('focus', () => { rest(); if (c < 1) scrollTo({ top: F }); });
// By itself: a new sky every few seconds. The sky on screen keeps moving until the next one is ready.
let busy = true; const EVERY = 7000, see = async () => { await pause(650); await colour(); await lift(1, 1.15); changed = performance.now(); };
const calm = async () => { while (quietFor < .3 && awake) await wait(120); }; // nothing starts by itself while they scroll
const quiet = () => !document.hidden && (!awake || swaying) && !going && !free.now && !s.idle && performance.now() - scrolled > 1600; // (between two swipes isn't yet quiet)
async function next() {
  busy = true; await calm(); await warm(skyOf(after)); busy = false; if (!quiet()) return;
  turn = after; after = pick(turn); await go(skyOf(turn), 3.8); await wait(1500); await calm(); warm(skyOf(after));
}
if (!still) {
  // Only Margin's part changes, while the layers lie there and nobody scrolls.
  let since = 0; setInterval(() => { const t = performance.now(); if (up < 1 || c > .02 || free.now || document.hidden || !since) since = t; else if (t - since > EVERY_LOOK && (!awake || swaying) && !stack.held && stack.turn()) { since = t; frame.wake(); } }, 200);
  setInterval(() => { if (free.now) changed = Math.max(changed, performance.now() - EVERY + 2500); if (!busy && quiet() && performance.now() - changed > EVERY) next(); }, 500);
  // The sky goes with the mouse, but not while somebody uses what's in front of it: then it keeps still. (Into the window's own page the mouse only comes in: that's the pointerover.)
  const played = e => {
    const on = e.target, there = on === dome, used = there || (c === 1 && on.closest?.('.win,.dial,.frame')); s.calm = !!used; if (!used) s.hover(e.clientX / innerWidth, e.clientY / innerHeight);
    if (there && moon) { const b = dome.getBoundingClientRect(); moon.hover((e.clientX - b.x) / b.width, (e.clientY - b.y) / b.height); } else moon?.leave();
  };
  addEventListener('pointerover', played, { passive: true }); addEventListener('pointermove', e => { played(e); if (e.pointerType !== 'touch' && c < 1 && !stack.held) { stack.lean(e.clientX / W * 2 - 1, e.clientY / H * 2 - 1); frame.wake(); } }, { passive: true });
  document.addEventListener('pointerleave', () => { s.leave(); stack.lean(0, 0); frame.wake(); });
  // A drag turns the layers: with a mouse any way, with a finger only sideways, as up and down is the page's. Let go, they come back. A click there is the sky's, as everywhere.
  let from = null; const let_ = e => { if (!from || e.pointerId !== from.id) return; if (e.type === 'pointerup' && !from.far) s.tap(e.clientX / innerWidth, e.clientY / innerHeight); from = null; stack.let(); grip.classList.remove('held'); frame.wake(); };
  grip.addEventListener('mousedown', e => e.preventDefault()); // (or Safari marks the words it passes)
  grip.addEventListener('pointerdown', e => { if (e.button || from) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false }; grip.setPointerCapture(e.pointerId); stack.grab(); grip.classList.add('held'); });
  grip.addEventListener('pointermove', e => { if (!from || e.pointerId !== from.id) return; const x = e.clientX - from.x, y = e.pointerType === 'touch' ? 0 : e.clientY - from.y; if (Math.hypot(x, y) > 5) from.far = true; stack.pull(x, y); frame.wake(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) grip.addEventListener(n, let_);
}
frame.wake(); if (c) eclipse(); if (!still && up < 1) await see(); busy = false; stack.warm(); if (late) win.start(); if (!moon) await eclipse(); await warm(skyOf(after));
window.warmed = true; window.home = { win, stack, dial: turner, notes, get over() { return F / H; }, get at() { return at; }, get does() { return does; }, get theme() { return theme; }, get own() { return own; }, get wide() { return wide; }, push, get pose() { return poses[1]; }, get c() { return c; }, get going() { return going; }, get up() { return up; }, free, next, get moon() { return moon; }, why, turnTo(i, kind = 0, shape = kind, time = 0) { turn = dress(THINGS[i], kind, shape); return go(skyOf(turn), time); } };
