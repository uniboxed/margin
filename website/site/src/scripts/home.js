// The homepage. One window stays on screen through the first part: scrolling puts it together (scripts/layers.js), moves it, and says what it should show (scripts/show.js). Then it scrolls away, and plain words stand on the sky.
// One sky is always behind it all. It changes now and then, and with each part of the page, and nobody should catch it doing so (scripts/sky/stage.js).
import { stage } from './sky/stage.js';
import { THINGS, LOAD, WIDE, dress } from './sky/skies.js';
import { pick as choose, note, id as idOf } from './sky/pick.js';
import { alone } from './alone.js';
import './range.js';
import { show } from './show.js';
import { layers } from './layers.js';
import { lightIn } from './sky/colour.js';
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], flag = k => (location.hash.match(new RegExp(k + '=(\\d+)')) || [])[1];
const canvas = $('#sky'), s = window.stage = await stage(canvas), still = matchMedia('(prefers-reduced-motion:reduce)').matches, touch = matchMedia('(pointer:coarse)').matches;
const clamp = x => Math.min(1, Math.max(0, x)), ease = x => (x = clamp(x), x * x * (3 - 2 * x)), part = (u, [a, b]) => still ? +(u > (a + b) / 2) : clamp((u - a) / (b - a)), mix = (a, b, x) => a + (b - a) * x, wait = ms => new Promise(r => setTimeout(r, ms));

// The timeline, in screen heights scrolled. SAY: the layers come down, the window turns to face you, and there it is to try. SAID: everything after that starts here, a while later, so there's time to.
const SAID = 1.95, on = a => a.map(x => Array.isArray(x) ? on(x) : x + SAID), SAY = [0, .75], MOVE = on([[0, .78], [5.4, 6.4], [7, 8], [12.9, 13.9]]), LOOK = .74, STEP = .7, END = SAID + 14.6; // MOVE: the browser goes to its next place: under the themes' names, beside the first words, under what Margin does, beside "Make your own". LOOK: how long each theme has. STEP: each thing Margin does. END: from here on the browser scrolls away with the page
const EVERY_LOOK = 4200; // how long the first screen keeps a theme
const LOOKS = MOVE[0][1] + .12, TOUR = MOVE[2][1] - .1; // where the first theme and the first thing start
const STOPS = [LOOKS + .3, ...on([6.7, 8.1, 14.25])]; // where the words of each part are fully there
const ORDER = ['hero', 'yours', 'tour', 'make', 'facts', 'end'];

// ---- The sky. Which skies each part takes. A part whose browser leaves no room of its own takes skies that fill the screen, so there is nothing to hide.
const BESIDE = ['Ringed planet', 'Giant planet', 'Black hole', 'A sun', 'Bent light', 'Newborn planets', 'Spiral galaxy', 'Tilted galaxy', 'Living planet', 'Desert world', 'Ice moon', 'Volcano moon', 'Two suns', 'Exploding star', 'Asteroid belt', 'Space telescope', 'Worlds colliding', 'Two black holes'];
const TAKES = { yours: BESIDE, facts: BESIDE, tour: THINGS.map(t => t.name).filter(n => n !== 'Eclipse'), make: ['Aurora', 'Sunrise from orbit', 'Constellations', 'Pillars of Creation', 'Earthrise', 'Solar storm', 'Row of planets', 'Moons of a giant', 'Carina Nebula', 'Cosmic Cliffs', 'Orion Nebula'] };
// turn: the sky each part has now. after: the one it takes next. No sky stands in two parts at once.
const kept = (k, v) => { try { return v === undefined ? JSON.parse(localStorage.getItem(k)) : localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const turn = {}, after = {}, pick = part => part === 'end' ? turn.end : choose(TAKES[part], ORDER.flatMap(k => [turn[k], after[k]]).filter(Boolean), [-1, 0, 1].map(i => turn[ORDER[ORDER.indexOf(part) + i]]).filter(Boolean));
turn.end = dress(THINGS.find(t => t.name === 'Eclipse'), Math.random() * 6 | 0); for (const k of ORDER.slice(0, 5)) turn[k] = k === 'hero' && flag('sky') ? dress(THINGS[flag('sky') % THINGS.length], +flag('kind') || 0, +(flag('shape') || flag('kind') || 0)) : pick(k); for (const k of ORDER) after[k] = pick(k);
let u = 0, raw = 0, pace = 0; // raw: how far they've scrolled, smoothed. u: what is shown for it, see finish(). pace: how fast, screen heights a second
let where = 'hero', going = 0, changed = 0, light = '#fff'; // where: the part whose sky is there, or on its way. going: a sky is on its way. light: what it sheds on the browser
let spots = null, up = still ? 1 : 0, move = null; const free = alone(s, { still, at: () => scrollY, wake: () => frame.wake() }); // up: 0 while the browser waits below the screen and the sky is seen whole, 1 when it has risen
// Where a sky's subject stands and how big. Each keeps to its own part, also while the next one comes. First screen: whole under the words first, then larger, behind the browser.
const between = (a, b, x) => ({ at: [0, 1].map(i => mix(a.at[i], b.at[i], x)), r: mix(a.r, b.r, x) }), risen = () => ease(up) * (1 - ease(free.now / .5));
const high = look => ['hole', 'flow'].includes(look.sim) || look.preset === 'galaxy' ? .1 : 0; // flat things need to stand higher to be seen over the browser
const AROUND = ['wings', 'galaxy', 'rings', 'jet', 'sun', 'wormhole', 'ripple', 'waves', 'disc', 'reflect', 'nest', 'nova', 'belt', 'crash']; // these would hide behind the smaller browser, so they grow until they stand out around it
s.spot = look => {
  const p = look.part || 'hero'; if (p === 'end') { const { at: [x, y], r } = spots.end; return { at: [x, y - (endAt - scrollY) / H], r }; }
  if (p === 'tour') { const { at: [x, y], r } = spots.tour; return { at: [x, y + high(look) * 1.6], r }; } if (p !== 'hero') return spots[p] || spots.behind;
  const { at: [x, y], r } = look.preset === 'eclipse' ? spots.around : spots.behind; const wider = AROUND.includes(look.preset), { at: [x2, y2], r: r2 } = wider ? spots.round : spots.said;
  return between(between(spots.whole, between(between({ at: [x, y + high(look)], r }, { at: [x2, y2 + (wider ? 0 : high(look) * 1.3)], r: r2 }, ease(part(u, SAY))), { at: [spots.tour.at[0], spots.tour.at[1] + high(look) * 1.6], r: spots.tour.r }, ease(part(u, MOVE[0]))), risen()), spots.alone, ease((free.now - .5) / .5));
};
s.risen = look => look.part === 'end' || look.part === 'facts' ? 0 : look.part === 'hero' ? risen() : 1;
// While the mouse rests an unseen hand plays with the sky: above the browser where it covers the middle, round the subject everywhere else.
const round = s.wander; s.wander = t => { if (s.look.preset === 'eclipse') { const [x, y] = s.seat().at; return [.5 + (x + .09 * Math.sin(t * .5)) / s.aspect, .5 - y - .07 * Math.cos(t * .37)]; } const a = round(t), k = where === 'hero' ? risen() : where === 'tour' ? 1 : 0; return [mix(a[0], .5 + .37 * Math.sin(t * .5), k), mix(a[1], .19 + .11 * Math.cos(t * .73), k)]; };
const skyOf = (name, o = turn[name]) => ({ ...o, part: name, wide: WIDE.includes(o.preset) }), warm = k => s.warm(k.sim, LOAD[k.sim], k.preset, k).catch(() => {});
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

// Goes to another sky. time: how many seconds it takes; long when nobody asked for it, shorter when they've scrolled to another part.
let now = null;
async function go(to, { time = 2, next = skyOf(to) } = {}) {
  const mine = going = Math.random(), was = seen.get(idOf(now))?.[1], a = Math.random() * 6.28; where = to; now = next; note(next); changed = performance.now();
  const shown = s.show(next.sim, LOAD[next.sim], next.preset, next, { time, way: was || [Math.cos(a), Math.sin(a)] }); colour(next); await shown; if (going === mine) { going = 0; changed = performance.now(); frame.wake(); }
}
// Which part a place on the page belongs to. Close to where two meet, the one that's there may stay.
let ends = [], endAt = 0; // ends: where each part ends, in pixels. endAt: where the last section starts
const partAt = y => { let i = ends.filter(e => y > e).length; const at = ORDER.indexOf(where); if (Math.abs(i - at) === 1 && Math.abs(y - ends[Math.min(i, at)]) < H * .06) i = at; return ORDER[i]; };
// A fast scroll changes the sky once, to that of the part where it stops.
let dest = 'hero', sure = 0, aim = null, aimed = 0; const head = at => { aim = at; aimed = performance.now(); }; // aim: where a key is taking them
function follow(dt) {
  if (aim !== null && (quietFor > .1 || performance.now() - aimed > 1600)) aim = null;
  const film = scrollY < END * H, to = partAt(aim ?? (quietFor ? (film ? u * H : scrollY) : scrollY + pace * .22 * H)); sure = to === dest ? sure + dt : 0; dest = to;
  const v = Math.abs(pace), sureFor = aim !== null || v < 1.5 ? .03 : v < 4 ? .12 : .6; if (to !== where && sure >= sureFor) go(to, { time: Math.abs(pace) > 1.5 || aim !== null ? 1.3 : 2 });
}
// Stop halfway between two parts, and the picture finishes by itself. The page doesn't scroll:
// from there on the rest of the way is only shared out differently, so nothing jumps when they scroll on, in either direction.
const STEPS = [SAY, ...MOVE], EAGER = .1; // EAGER: one turn of a mouse's wheel is enough for the first two
let stop = null, way = 0, quietFor = 0; // way: which way they last scrolled
function finish(dt) {
  const s = STEPS.find(([a, b]) => raw > a && raw < b); if (stop && stop.s !== s) stop = null; if (!s || still) return raw; const [a, b] = s, need = s === SAY || s === MOVE[0] ? EAGER : .35;
  const shown = () => !stop ? raw : raw < stop.at ? a + (raw - a) * (stop.v - a) / (stop.at - a) : stop.v + (raw - stop.at) * (b - stop.v) / (b - stop.at);
  if (Math.abs(pace) > .05) way = Math.sign(pace); if (quietFor > .12) { const v = shown(); if (!stop || stop.at !== raw) stop = { s, at: raw, v, to: (v - a) / (b - a) > (way > 0 ? need : 1 - need) ? b : a }; const d = stop.to - stop.v; stop.v = Math.abs(d) < dt * .5 ? stop.to : stop.v + d * (1 - Math.exp(-dt / .15)) + Math.sign(d) * dt * .25; if ((stop.to - stop.v) * d < 0) stop.v = stop.to; }
  return shown();
}
const finishing = () => stop && quietFor > 0 && stop.v !== stop.to;
addEventListener('keydown', e => { if (e.target.closest?.('input')) return; const k = e.key; if ((e.metaKey && k === 'ArrowDown') || k === 'End') head(1e7); else if ((e.metaKey && k === 'ArrowUp') || k === 'Home') head(0); });
for (const n of ['wheel', 'touchstart']) addEventListener(n, () => { if (performance.now() - aimed > 250) aim = null; }, { passive: true });

// ---- The browser: Margin itself, or a film of it until it's there. The page says what it should show.
const big = $('#big'), stack = layers(big, $('.tags'), { still }), win = show(big, { still, slim: innerWidth <= 760, layers: stack }), looks = all('.looks .step'), steps = all('.tour:not(.looks) .step'), names = all('.names button'); let shows = 'hero';
names.forEach((b, i) => b.onclick = () => scrollTo({ top: (LOOKS + (i + .5) * LOOK) * H, behavior: still ? 'auto' : 'smooth' }));
// It comes at the first sign of a person, so a page nobody touches stays light. Until the window can be used, nothing says so.
win.onLive(on => { $('.said').classList.toggle('there', on); frame.wake?.(); });
const signs = ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'keydown', 'scroll'], sign = () => { for (const n of signs) removeEventListener(n, sign); if (up === 1) win.start(); else late = true; }; let late = false; for (const n of signs) addEventListener(n, sign, { passive: true });
// A scroll is always the page's: the window takes the pointer only when it comes while the page is still.
const open = () => win.live && quietFor > .1 && up === 1 && !free.now; big.addEventListener('pointermove', () => { if (open()) put(win.frame, 'pointerEvents', 'auto'); }, { passive: true }); // (for a finger, and under "Try it yourself", see draw)
addEventListener('over', ({ detail: [x, y] }) => { const b = big.getBoundingClientRect(), k = b.width / bw; s.hover((b.x + x * k) / innerWidth, (b.y + y * k) / innerHeight); });
$('.enter button').onclick = () => { if (u < SAY[1]) scrollTo({ top: (SAY[1] + .1) * H, behavior: 'instant' }); win.start(); win.whenLive(() => { win.live.tour.stop(); win.live.mine.theirs = true; win.frame.contentWindow.focus(); win.frame.contentDocument.querySelector('.margin-sidebar button, button')?.focus(); }); };
// "Make your own": Margin's own options, on the window beside them.
const pressed = (b, of) => of.forEach(x => x.setAttribute('aria-pressed', x === b));
all('.make input').forEach(e => e.oninput = () => { e.nextElementSibling.value = e.value + ' px'; win.make(e.dataset.option, +e.value === 8 ? null : +e.value); });
all('.make .pick').forEach(p => { const of = [...p.querySelectorAll('button')]; of.forEach(b => b.onclick = () => { pressed(b, of); b.dataset.color ? win.paint(b.dataset.color) : win.make(b.dataset.option, b.dataset.value || null); }); });

// ---- Where the browser stands in each part: x from the middle, top, size.
let W, H, poses, first, bw = 1240, bh = 800; const put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; k[0] === '-' ? e.style.setProperty(k, v) : k === 'inert' ? e.inert = v : e.style[k] = v; } }; // put: only what changed, so the page never works out the rest again
const scenes = all('.scene'), words = $('.words'), meant = $('.said'), lines = all('.run span'); let rows = [];
function measure() {
  W = document.documentElement.clientWidth; H = $('.pin').offsetHeight; const phone = W <= 760, tall = W <= 900 || W < H; document.body.classList.toggle('tall', tall);
  const w = bw = big.offsetWidth, h = bh = big.offsetHeight, foot = e => e.offsetTop + e.offsetHeight, left = (x, y, k) => ({ x: x + w * k / 2 - W / 2, y, k }), mid = k => (H - h * k) / 2, under = i => foot(scenes[i].firstElementChild) + 34;
  const k1 = Math.min((W - (phone ? 20 : 72)) / w, (H - (phone ? 90 : 56)) / h), k0 = tall ? (W - 28) / w : Math.min(W * .77 / w, k1), a = Math.min(W * .5 / w, H * .8 / h), c = Math.min(W * .6 / w, (W - 502) / w, H * .84 / h), t = (W - 40) / w;
  document.body.style.setProperty('--left', 44 + w * a + 'px'); if (!tall) scenes[3].style.setProperty('--room', W - 152 - w * c + 'px');
  // The sky's subject. First screen: whole, under the words; then behind the browser, large enough to rise over its top.
  const spot = (x, y, r) => ({ at: [(x - W / 2) / H, .5 - y / H], r: r / H }), said = words.offsetHeight;
  const top = Math.max(said + 116, H * .33), high0 = (top + 58 - said) / 2; // high0: also in home.css, so the words stand there before this runs
  // "Your browser stays yours": above the words.
  const block = scenes[1].firstElementChild, from = tall ? 20 : 108 + w * a, room = W - from - (tall ? 20 : 44); scenes[1].style.paddingTop = ''; const wide = block.offsetWidth, high = block.offsetHeight;
  const r2 = tall ? Math.min(W * .3, H * .1) : Math.max(60, Math.min(room / 2, (H - 158 - high) / 2, H * .23)); scenes[1].style.paddingTop = (tall ? 90 : 114) + 2 * r2 + 'px';
  const yours = spot(from + (tall ? room : Math.min(room, wide)) / 2, block.offsetTop - (tall ? 14 : 30) - r2, r2), moon = tall ? Math.min(H * .25, W * .42) : Math.min(H * .31, W * .3); // the end: the words stand in the eclipse
  const below = high0 + said, big0 = Math.min(H * .55, W * .62), whole = spot(W / 2, (below + H) / 2 + 4, Math.min((H - below) / 2 - 22, W * .44)), behind = spot(W / 2, top + big0 * .36, big0), around = spot(W / 2, tall ? top + 20 : H * .31, tall ? big0 * .8 : H * .42); // around: the eclipse, with the words inside it
  // The live window, whole, under its words: its subject is so large that it stands out on all sides.
  const head = Math.max(...[0, 2].map(i => foot(scenes[i].firstElementChild))) + (phone ? 20 : 26), k3 = tall ? Math.min((W - 28) / w, (H - head - 20) / h) : Math.min((H - head - 28) / h, W * .84 / w), r3 = tall ? W * .6 : Math.min(H * .66, W * .44);
  const right = spot(tall ? W * .5 : Math.max(W * .76, 644 + (W - 644) / 2), H * (tall ? .4 : .52), tall ? W * .4 : Math.min(H * .31, (W - 700) / 2 - 20));
  // "Try it yourself": the window whole and smaller, sky on every side of it, the words above.
  const bar = phone ? 60 : 78, line = meant.offsetHeight, gap = phone ? 26 : 40, kS = Math.min((W - (tall ? 90 : 0)) / w * (tall ? 1 : .57), (H - bar - line - gap) * .79 / h), spare = H - bar - line - gap - h * kS, yS = bar + spare * .4 + line + gap, rS = tall ? W * .62 : Math.min(H * .6, W * .42); meant.style.top = bar + spare * .4 + 'px';
  spots = { said: spot(W / 2, H * .06 + rS, rS), round: spot(W / 2, yS + h * kS / 2, rS * 1.75), alone: { at: [0, 0], r: Math.min(.37, W * .43 / H) }, whole, behind, around, yours, tour: spot(W / 2, H * .05 + r3, r3), facts: right, end: spot(W / 2, H * .5, moon * 1.29) };
  // The first screen: the layers as large as they fit under the words, with room for their names: beside them, or on a narrow screen over and under them.
  stack.measure(W, w, h, tall); const from0 = high0 + said, box = tall ? [phone ? 8 : 40, from0 + (phone ? 70 : 90), W - (phone ? 8 : 40), H - (phone ? 16 : 60)] : [280, from0 - 8, W - 280, H - 6], [x0, y0, x1, y1] = stack.extent();
  const kA = Math.min((box[2] - box[0]) / (x1 - x0), (box[3] - box[1]) / (y1 - y0)), xA = (box[0] + box[2]) / 2 - (x0 + x1) / 2 * kA, yA = (box[1] + box[3]) / 2 - (y0 + y1) / 2 * kA; first = { x: xA, y: yA, k: kA, top: yA + y0 * kA };
  stack.name(first, tall ? [phone ? 20 : 44, from0 + 18, W - (phone ? 20 : 44), H - (phone ? 16 : 30)] : [44, from0, W - 44, H - 20]);
  poses = [{ x: xA - W / 2, y: yA - h * kA / 2, k: kA }, { x: 0, y: yS, k: kS }, { x: 0, y: head, k: k3 }, tall ? left(20, under(1), t) : left(44, mid(a) + 14, a), { x: 0, y: head, k: k3 }, tall ? left(20, under(3), t) : left(W - 44 - w * c, mid(c) + 14, c)];
  const page = e => e.getBoundingClientRect().top + scrollY; endAt = page($('.end')); rows = lines.map(page); ends = [...MOVE.slice(1).map(([a, b]) => (a + b) / 2 * H), (END + .42) * H, endAt - H * .62];
}
function draw(u) {
  // the browser
  const c = part(u, SAY), g = ease(c), z = MOVE.map(f => part(u, f)), i = z.findLastIndex(v => v > 0), q = i < 0 ? g : ease(clamp((z[i] - .04) / .84)), A = poses[i + 1], B = poses[i + 2], arc = i < 1 || still ? 0 : Math.sin(Math.PI * q);
  const k = mix(A.k, B.k, q) * (1 - .1 * arc), mid = mix(A.y + bh * A.k / 2, B.y + bh * B.k / 2, q), lean = Math.sign(B.x - A.x || 1) * 16 * arc, off = i < 0 ? free.now : 0, down = i < 0 ? Math.max((1 - up) * (1 - ease(u / .3)), ease(off / .5)) : 0; // scrolling brings it up too
  put(big, 'transform', `translate(${mix(A.x, B.x, q)}px,${mid - bh * k / 2 + down * (H - first.top + 60)}px)` + (down > .001 ? ` perspective(1700px) rotateX(${down * -14}deg)` : arc > .001 ? ` perspective(1700px) rotateY(${lean}deg)` : '') + ` scale(${k})`);
  win.whole(c === 1); put(big, '--whole', i < 0 ? clamp((g - .92) / .08) : 1); put(big, 'pointerEvents', c === 1 ? 'auto' : 'none'); $('.tags').classList.toggle('here', up === 1); stack.draw(i < 0 ? g : 1, i < 0 ? { x: W / 2 + mix(A.x, B.x, q), y: mid + down * (H - first.top + 60), k } : poses[1], i < 0 && up === 1 ? 1 - clamp(g * 3.6) : 0);
  put(big, '--lit', i < 0 ? ease(up * 1.4 - .4) * (1 - down) : i === 1 ? 1 - q : i === 2 ? q : i === 3 ? 1 - q : 1);
  // the words
  const say = (e, a, y, size) => { put(e, 'opacity', a); put(e, 'transform', a > 0 && a < 1 ? `translateY(${y}px) scale(${size})` : ''); e.classList.toggle('on', a > .5); };
  const hush = ease((off - .52) / .24), bar = $('header'), shown = 1 - ease((off - .76) / .22); say(words, (1 - clamp(g * 2.8)) * (1 - hush), -g * H * .13 - hush * 50, 1); { const a = ease((c - .6) / .34), b = ease(z[0] / .36); say(meant, a * (1 - b), (1 - a) * 34 - b * 60, .97 + .03 * a); }
  scenes.forEach((e, n) => { const a = ease((z[n] - .66) / .32), b = n < 3 ? ease(z[n + 1] / .34) : 0; say(e, a * (1 - b), (1 - a) * 46 - b * 60, .96 + .04 * a + .07 * b); });
  bar.classList.toggle('off', !shown); bar.classList.toggle('over', scrollY > (END + .4) * H && (scrollY < endAt - H * .3 || scrollY > endAt + H * .12)); bar.style.opacity = shown < 1 ? shown : ''; bar.style.transform = shown < 1 ? `translateY(${(shown - 1) * 40}px)` : '';
  // what the window shows: the thing its words name
  const pickOf = (list, from, long) => { const n = Math.min(list.length - 1, Math.max(0, Math.floor((u - from) / long))); if (list.at !== n) { list.at = n; list.forEach((e, i) => e.classList.toggle('on', i === n)); if (list === looks) names.forEach((b, i) => b.setAttribute('aria-pressed', i === n)); } return list[n].dataset.play; }, look = pickOf(looks, LOOKS, LOOK), step = pickOf(steps, TOUR, STEP);
  const to = u < MOVE[0][0] + .5 ? 'hero' : u < MOVE[1][0] + .45 ? look : u < MOVE[2][0] + .4 ? 'mail' : u < MOVE[3][0] + .4 ? step : 'make'; if (to !== shows && (quietFor > .15 || Math.abs(pace) < .8)) shows = to; if (up === 1) win.go(shows); win.near(up > 0 && !off && scrollY < (END + .95) * H);
  if (win.frame) { if (!quietFor) put(win.frame, 'pointerEvents', 'none'); else if ((touch || i < 0) && open()) put(win.frame, 'pointerEvents', 'auto'); } // (where they're asked to try it, also for a mouse that hasn't moved)
}
// The small things light up as they're reached.
function lit() { const y = scrollY; if (y > END * H && y < endAt) lines.forEach((e, i) => put(e, 'opacity', still ? 1 : (.5 + .5 * ease((H * .8 - rows[i] + y) / (H * .24))).toFixed(2))); }

// ---- One clock. It follows the scroll closely and rests when nothing moves.
let awake = 0, before = 0, had = 0;
function frame(t) {
  const dt = Math.min(.05, before ? (t - before) / 1000 : 1 / 60), y = Math.max(0, scrollY / H), goal = Math.min(END, y); before = t; pace = Math.abs(y - had) > .8 ? 0 : pace + ((y - had) / dt - pace) * .35; had = y;
  raw += (goal - raw) * (still ? 1 : 1 - Math.exp(-dt / .045)); if (Math.abs(goal - raw) < 2e-4) raw = goal;
  quietFor = goal !== raw || Math.abs(pace) > .05 ? 0 : quietFor + dt; u = finish(dt);
  if (move) { move.t = Math.min(1, move.t + dt / move.s); up = mix(move.from, move.to, move.to ? 1 - (1 - move.t) ** 3.2 : move.t ** 2 * (3 - 2 * move.t)); if (move.t === 1) { move.done(); move = null; } }
  const freed = free.step(dt), turns = stack.step(dt); draw(u); lit(); follow(dt); big.classList.toggle('moving', raw !== goal || finishing() || !!move || freed); awake = raw !== goal || finishing() || move || freed || turns || quietFor < .4 || dest !== where ? requestAnimationFrame(frame) : 0; if (!awake) before = pace = 0;
}
const lift = (to, s) => new Promise(done => { move = { from: up, to, s, t: 0, done }; frame.wake(); }), pause = async ms => { for (const t = performance.now(); performance.now() - t < ms && u < .1;) await wait(60); }; // a scroll ends the wait
frame.wake = () => { awake ||= requestAnimationFrame(frame); };
$('.film').style.height = (END + 1) * 100 + 'vh'; ['#themes', '#yours', '#features', '#make'].forEach((id, i) => $(id).style.top = STOPS[i] * 100 + 'vh');
if (scrollY < 5 && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') $('.film>i:target')?.scrollIntoView({ behavior: 'instant' }); // a link straight to one of them: the browser looked before they had a place
measure(); u = raw = Math.min(END, scrollY / H); had = scrollY / H; where = dest = partAt(scrollY); now = skyOf(where); note(now);
await Promise.all([s.show(now.sim, LOAD[now.sim], now.preset, now), $('.plate img').decode().catch(() => {}), document.fonts.ready]); for (let j = 0; j < 45; j++) s.step(1 / 30); // the sky has already arrived when the page shows
if (u > .1) up = 1; measure(); await colour(); canvas.classList.add('on'); draw(u); lit(); changed = performance.now(); window.ready = true;
addEventListener('scroll', () => { if (scrollY > 2) free.back(); frame.wake(); }, { passive: true });
addEventListener('resize', () => { const at = raw, was = H, there = scrollY < END * was; measure(); if (H !== was && there) scrollTo({ top: at * H, behavior: 'instant' }); /* the same part stays in view */ frame.wake(); });
{ const grown = new ResizeObserver(() => { measure(); frame.wake(); }); for (const e of all('.facts, .all')) grown.observe(e); } // a question opened, a picture came
// Tabbing to something further down goes there.
$('main').addEventListener('focusin', e => { const n = scenes.indexOf(e.target.closest('.scene')); if (n >= 0 && !scenes[n].classList.contains('on')) scrollTo({ top: STOPS[n] * H }); });
// By itself: a new sky every few seconds. The sky on screen keeps moving until the next one is ready.
let busy = true; const EVERY = 7000, see = async () => { await pause(650); await colour(); await lift(1, 1.15); changed = performance.now(); };
const calm = async () => { while (quietFor < .3 && awake) await wait(120); }; // nothing starts by itself while they scroll
const quiet = () => !document.hidden && !awake && !going && !free.now;
async function next() {
  const w = where, i = after[w]; busy = true; await calm(); await warm(skyOf(w, i)); busy = false; if (where !== w || !quiet()) return;
  turn[w] = i; after[w] = null; after[w] = pick(w); await go(w, { time: 3.8 }); await wait(1500); await calm(); if (after[w]) warm(skyOf(w, after[w]));
}
if (!still) {
  // Only Margin's part changes, while the layers lie there and nobody scrolls.
  let since = 0; setInterval(() => { const t = performance.now(); if (up < 1 || u > .02 || free.now || document.hidden || !since) since = t; else if (t - since > EVERY_LOOK && !awake && stack.turn()) { since = t; frame.wake(); } }, 200);
  setInterval(() => { if (free.now) changed = Math.max(changed, performance.now() - EVERY + 2500); if (!busy && quiet() && performance.now() - changed > EVERY && where !== 'end') next(); }, 500);
  addEventListener('pointermove', e => s.hover(e.clientX / innerWidth, e.clientY / innerHeight), { passive: true }); document.addEventListener('pointerleave', () => s.leave());
}
frame.wake(); if (!still && up < 1) await see(); busy = false; stack.warm(); if (late) win.start(); for (const n of ORDER) { await warm(skyOf(n, n === where ? after[n] : turn[n])); await wait(120); }
window.warmed = true; window.home = { SAID, SAY, END, STEP, MOVE, LOOKS, LOOK, TOUR, STOPS, win, stack, ends: () => ends, get u() { return u; }, get where() { return where; }, get going() { return going; }, get up() { return up; }, free, next, go, ORDER, turnTo(i, kind = 0, shape = kind, part = 'hero', time = 0) { turn[part] = dress(THINGS[i], kind, shape); return go(part, { time }); }, get at() { return going ? -1 : THINGS.findIndex(t => t.name === turn.hero.name); } };
