// The homepage. First the window lies there taken apart; scrolling puts it together (scripts/layers.js), and then it's Margin itself, to try (scripts/show.js), with the
// themes on a dial beside it (scripts/dial.js) and a few notes by hand (scripts/hints.js). From there on the page just scrolls: nothing waits for the window.
// One sky is always behind it all. It changes now and then, and with each part of the page, and nobody should catch it doing so (scripts/sky/stage.js).
import { stage } from './sky/stage.js';
import { THINGS, LOAD, WIDE, dress } from './sky/skies.js';
import { pick as choose, note, id as idOf } from './sky/pick.js';
import { alone } from './alone.js';
import { show } from './show.js';
import { layers } from './layers.js';
import { dial } from './dial.js';
import { hints } from './hints.js';
import { SPACES, title } from './live/first.js';
import { lightIn } from './sky/colour.js';
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], flag = k => (location.hash.match(new RegExp(k + '=(\\d+)')) || [])[1];
const canvas = $('#sky'), s = window.stage = await stage(canvas), still = matchMedia('(prefers-reduced-motion:reduce)').matches, touch = matchMedia('(pointer:coarse)').matches;
const clamp = x => Math.min(1, Math.max(0, x)), ease = x => (x = clamp(x), x * x * (3 - 2 * x)), mix = (a, b, x) => a + (b - a) * x, wait = ms => new Promise(r => setTimeout(r, ms));

const FILM = .75, EAGER = .1; // FILM: how far they scroll, in screen heights, while the window comes together. EAGER: how much of that is enough, and it finishes by itself
const EVERY_LOOK = 4200; // how long the first screen keeps a theme
const ORDER = ['hero', 'make', 'questions'];

// ---- The sky. Which skies each part takes. A part whose browser leaves no room of its own takes skies that fill the screen, so there is nothing to hide.
const BESIDE = ['Ringed planet', 'Giant planet', 'Black hole', 'A sun', 'Bent light', 'Newborn planets', 'Spiral galaxy', 'Tilted galaxy', 'Living planet', 'Desert world', 'Ice moon', 'Volcano moon', 'Two suns', 'Exploding star', 'Asteroid belt', 'Space telescope', 'Worlds colliding', 'Two black holes'];
const TAKES = { make: BESIDE, questions: BESIDE };
// turn: the sky each part has now. after: the one it takes next. No sky stands in two parts at once.
const kept = (k, v) => { try { return v === undefined ? JSON.parse(localStorage.getItem(k)) : localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const turn = {}, after = {}, pick = part => choose(TAKES[part], ORDER.flatMap(k => [turn[k], after[k]]).filter(Boolean), [-1, 0, 1].map(i => turn[ORDER[ORDER.indexOf(part) + i]]).filter(Boolean));
for (const k of ORDER) turn[k] = k === 'hero' && flag('sky') ? dress(THINGS[flag('sky') % THINGS.length], +flag('kind') || 0, +(flag('shape') || flag('kind') || 0)) : pick(k); for (const k of ORDER) after[k] = pick(k);
let c = 0, goal = 0, pace = 0; // goal: how much of the window's coming together their scroll asks for, see asked(). c: how much is shown. pace: how fast they scroll, screen heights a second
let where = 'hero', going = 0, changed = 0, light = '#fff'; // where: the part whose sky is there, or on its way. going: a sky is on its way. light: what it sheds on the browser
let spots = null, up = still ? 1 : 0, move = null; const free = alone(s, { still, at: () => scrollY, wake: () => frame.wake() }); // up: 0 while the browser waits below the screen and the sky is seen whole, 1 when it has risen
// Where a sky's subject stands and how big. Each keeps to its own part, also while the next one comes. First screen: whole under the words first, then larger, behind the browser.
const between = (a, b, x) => ({ at: [0, 1].map(i => mix(a.at[i], b.at[i], x)), r: mix(a.r, b.r, x) }), risen = () => ease(up) * (1 - ease(free.now / .5));
const high = look => ['hole', 'flow'].includes(look.sim) || look.preset === 'galaxy' ? .1 : 0; // flat things need to stand higher to be seen over the browser
const AROUND = ['wings', 'galaxy', 'rings', 'jet', 'sun', 'wormhole', 'ripple', 'waves', 'disc', 'reflect', 'nest', 'nova', 'belt', 'crash']; // these would hide behind the smaller browser, so they grow until they stand out around it
s.spot = look => {
  const p = look.part || 'hero'; if (p !== 'hero') return spots[p];
  const { at: [x, y], r } = look.preset === 'eclipse' ? spots.around : spots.behind, wider = AROUND.includes(look.preset), { at: [x2, y2], r: r2 } = wider ? spots.round : spots.said;
  return between(between(spots.whole, between({ at: [x, y + high(look)], r }, { at: [x2, y2 + (wider ? 0 : high(look) * 1.3)], r: r2 }, ease(c)), risen()), spots.alone, ease((free.now - .5) / .5));
};
s.risen = look => (look.part || 'hero') === 'hero' ? risen() : 0;
// While the mouse rests an unseen hand plays with the sky: above the browser where it covers the middle, round the subject everywhere else.
const round = s.wander; s.wander = t => { if (s.look.preset === 'eclipse') { const [x, y] = s.seat().at; return [.5 + (x + .09 * Math.sin(t * .5)) / s.aspect, .5 - y - .07 * Math.cos(t * .37)]; } const a = round(t), k = where === 'hero' ? risen() : 0; return [mix(a[0], .5 + .37 * Math.sin(t * .5), k), mix(a[1], .19 + .11 * Math.cos(t * .73), k)]; };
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
let ends = []; // where each part ends, in pixels
const partAt = y => { let i = ends.filter(e => y > e).length; const at = ORDER.indexOf(where); if (Math.abs(i - at) === 1 && Math.abs(y - ends[Math.min(i, at)]) < H * .06) i = at; return ORDER[i]; };
// A fast scroll changes the sky once, to that of the part where it stops.
let dest = 'hero', sure = 0, aim = null, aimed = 0; const head = at => { aim = at; aimed = performance.now(); }; // aim: where a key is taking them
function follow(dt) {
  if (aim !== null && (quietFor > .1 || performance.now() - aimed > 1600)) aim = null;
  const to = partAt(aim ?? (quietFor ? scrollY : scrollY + pace * .22 * H)); sure = to === dest ? sure + dt : 0; dest = to;
  const v = Math.abs(pace), sureFor = aim !== null || v < 1.5 ? .03 : v < 4 ? .12 : .6; if (to !== where && sure >= sureFor) go(to, { time: Math.abs(pace) > 1.5 || aim !== null ? 1.3 : 2 });
}
// The window comes together with the scroll. Stopped halfway, it finishes by itself, and then the film is over right there: the next scroll moves the page.
let over = FILM, stop = null, way = 0, quietFor = 0; // over: where the film is over, in screen heights. stop: where they rested before that, and what was shown there. way: which way they last scrolled
const setOver = v => { if (v === over) return; over = v; put($('.film'), 'height', `calc(${pin}px + ${v * H}px)`); put($('#themes'), 'top', v * H + 'px'); };
function asked() {
  const y = Math.max(0, scrollY / H); if (y <= 0) { stop = null; setOver(FILM); return 0; } if (y >= over - 1e-3) return 1; if (still) return +(y > over / 2);
  const before = () => !stop ? y / over : y < stop.at ? y / stop.at * stop.to : stop.to + (y - stop.at) / (over - stop.at) * (1 - stop.to);
  if (Math.abs(pace) > .05) way = Math.sign(pace); if (quietFor <= .12 || free.now) return before();
  if (!stop || stop.at !== y) { const v = before(); stop = { at: y, to: v > 0 && v < 1 ? +(v > (way > 0 ? EAGER : 1 - EAGER)) : v }; if (stop.to === 1) setOver(y); } return stop.to;
}
addEventListener('keydown', e => { if (e.target.closest?.('input')) return; const k = e.key; if ((e.metaKey && k === 'ArrowDown') || k === 'End') head(1e7); else if ((e.metaKey && k === 'ArrowUp') || k === 'Home') head(0); });
for (const n of ['wheel', 'touchstart']) addEventListener(n, () => { if (performance.now() - aimed > 250) aim = null; }, { passive: true });

// ---- The window: Margin itself.
const big = $('#big'), stack = layers(big, $('.tags'), { still }), win = show(big, { layers: stack }), wheel = $('.dial'), notes = hints($('.hints'), { still });
const turner = dial(wheel, { still, pick: i => { fingers = false; win.go(SPACES[i].id); }, near: list => { for (const i of list) win.warm(SPACES[i].theme); }, used: () => notes.done('dial') });
// It comes at the first sign of a person, so a page nobody touches stays light. Until the window can be used, nothing says so.
win.onLive(on => { $('.said').classList.toggle('there', on); if (on) { look(); win.live.heard = did; win.frame.contentDocument.addEventListener('input', typed, true); } frame.wake?.(); });
const signs = ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'keydown', 'scroll'], sign = () => { for (const n of signs) removeEventListener(n, sign); if (up === 1) win.start(); else late = true; }; let late = false; for (const n of signs) addEventListener(n, sign, { passive: true });
// A scroll is always the page's: the window takes the pointer only when it comes while the page is still. But two fingers going sideways over it are never the page's, nor the browser's.
const open = () => win.live && quietFor > .1 && c === 1 && !free.now, take = on => { if (win.frame) put(win.frame, 'pointerEvents', on ? 'auto' : 'none'); };
big.addEventListener('pointermove', () => { if (open()) take(true); }, { passive: true }); big.addEventListener('wheel', e => { if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); if (win.live && c === 1) take(true); }, { passive: false });
addEventListener('over', ({ detail: [x, y] }) => { const b = big.getBoundingClientRect(), k = b.width / bw; s.hover((b.x + x * k) / innerWidth, (b.y + y * k) / innerHeight); });
$('.enter button').onclick = () => { if (c < 1) scrollTo({ top: over * H, behavior: 'instant' }); win.start(); win.whenLive(() => { win.live.tour.stop(); win.live.mine.theirs = true; win.frame.focus(); win.frame.contentWindow.focus(); win.frame.contentDocument.querySelector('.margin-sidebar button, button')?.focus(); }); };
// The window and the dial agree, and the notes go once what they say has been done.
let fingers = false, shownAt = 0, looking = 0, waking = 0;
// (The sky holds its breath while the window slides from one theme to the next: all the graphics card has is the window's then.)
const hold = ms => { s.idle = true; clearTimeout(waking); waking = setTimeout(() => { s.idle = false; }, ms); };
addEventListener('turning', ({ detail: v }) => { fingers = true; hold(600); notes.turn(v - shownAt); turner.turning(v); }); addEventListener('look', ({ detail: i }) => { notes.let(); turner.said(i); if (i !== shownAt) hold(900); if (i !== shownAt && fingers) notes.done('swipe'); fingers = false; shownAt = i; look(); });
const typed = () => notes.done('bar'), did = (name, a) => { const url = name === 'ask:openPin' ? win.live?.lib.state.pins.find(p => p.id === a?.pinId)?.url : name === 'ask:activateTab' ? a?.hint?.url : name === 'app.open' ? 'app:' : ''; if (url?.startsWith('app:')) notes.done('app'); };
// Where what they speak of is, in the theme that's worn: looked for once it's drawn.
function look() {
  clearTimeout(looking); looking = setTimeout(() => {
    const m = win.live; if (!m || !poses) return; const d = win.frame.contentDocument, k = poses[1].k, at = e => { const b = e?.getBoundingClientRect(); return b?.width && b.x < bw * .4 ? [W / 2 + poses[1].x + (b.x + b.width / 2 - bw / 2) * k, poses[1].y + (b.y + b.height / 2) * k] : null; };
    const bar = d.querySelector('[m-swipe=spaces]'), b = bar?.getBoundingClientRect(), pin = m.lib.state.pins.find(p => p.spaceId === m.tour.here() && !p.folderId && p.url.startsWith('app:'));
    notes.aim({ dial: above?.(turner.to), swipe: b && b.x < bw * .4 ? [W / 2 + poses[1].x + (b.x + b.width / 2 - bw / 2) * k, poses[1].y + (b.y + b.height * .74) * k] : null, app: at(pin && m.tour.row(pin.title)), bar: at(m.field()) });
  }, 900);
}

// ---- Where the browser stands in each part: x from the middle, top, size.
let W, H, poses, first, bw = 1240, bh = 800; const put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; k[0] === '-' ? e.style.setProperty(k, v) : k === 'inert' ? e.inert = v : e.style[k] = v; } }; // put: only what changed, so the page never works out the rest again
const words = $('.words'), meant = $('.said'), makes = $('#make'), questions = $('#questions'); let pin = 0, above = null; // pin: how high what stays on screen is. above: a place just over the names on the dial
function measure() {
  W = document.documentElement.clientWidth; H = innerHeight; const phone = W <= 760, tall = W <= 900 || W < H, flat = W <= 1060 || W < H; document.body.classList.toggle('tall', tall);
  const w = bw = big.offsetWidth, h = bh = big.offsetHeight, k1 = Math.min((W - (phone ? 20 : 72)) / w, (H - (phone ? 90 : 56)) / h);
  // The sky's subject. First screen: whole, under the words; then behind the window, large enough to rise over its top.
  const spot = (x, y, r) => ({ at: [(x - W / 2) / H, .5 - y / H], r: r / H }), said = words.offsetHeight;
  const top = Math.max(said + 116, H * .33), high0 = (top + 58 - said) / 2; // high0: also in home.css, so the words stand there before this runs
  const below = high0 + said, big0 = Math.min(H * .55, W * .62), whole = spot(W / 2, (below + H) / 2 + 4, Math.min((H - below) / 2 - 22, W * .44)), behind = spot(W / 2, top + big0 * .36, big0), around = spot(W / 2, tall ? top + 20 : H * .31, tall ? big0 * .8 : H * .42); // around: the eclipse, with the words inside it
  // To try: the window as large as it goes, with its words above it and the themes beside it, or on a narrow screen under it. There the two may reach past the foot of a low screen, rather than be too small to use.
  const from0 = phone ? 62 : 84, note = flat ? (phone ? 36 : 48) : 0, head0 = from0 + meant.offsetHeight + (phone ? 12 : 24) + note, foot = flat ? (phone ? 104 : 112) : 28, k3 = flat ? Math.min((W - (phone ? 28 : 72)) / w, Math.max(phone ? .5 : 0, (H - head0 - foot) / h)) : Math.min((H - head0 - foot) / h, (W - 2 * Math.max(212, W * .115)) / w), spare = Math.max(0, H - head0 - h * k3 - foot) * .42, from = from0 + spare, head = head0 + spare, end = head + h * k3, r3 = tall ? W * .6 : Math.min(H * .66, W * .44);
  put(meant, 'top', from + 'px'); pin = Math.max(H, flat ? end + foot : 0); put($('.pin'), 'height', pin + 'px'); { const v = over; over = -1; setOver(v); }
  const right = r => spot(tall ? W * .5 : Math.max(W * .76, 644 + (W - 644) / 2), H * (tall ? .4 : r), tall ? W * .4 : Math.min(H * .31, (W - 700) / 2 - 20));
  spots = { said: spot(W / 2, H * .05 + r3, r3), round: spot(W / 2, head + h * k3 / 2, r3 * 1.5), alone: { at: [0, 0], r: Math.min(.37, W * .43 / H) }, whole, behind, around, make: right(.5), questions: right(.52) };
  // The first screen: the layers as large as they fit under the words, with room for their names: beside them, or on a narrow screen over and under them.
  stack.measure(W, w, h, tall); const under = high0 + said, box = tall ? [phone ? 8 : 40, under + (phone ? 70 : 90), W - (phone ? 8 : 40), H - (phone ? 16 : 60)] : [280, under - 8, W - 280, H - 6], [x0, y0, x1, y1] = stack.extent();
  const kA = Math.min((box[2] - box[0]) / (x1 - x0), (box[3] - box[1]) / (y1 - y0)), xA = (box[0] + box[2]) / 2 - (x0 + x1) / 2 * kA, yA = (box[1] + box[3]) / 2 - (y0 + y1) / 2 * kA; first = { x: xA, y: yA, k: kA, top: yA + y0 * kA };
  stack.name(first, tall ? [phone ? 20 : 44, under + 18, W - (phone ? 20 : 44), H - (phone ? 16 : 30)] : [44, under, W - 44, H - 20]);
  poses = [{ x: xA - W / 2, y: yA - h * kA / 2, k: kA }, { x: 0, y: head, k: k3 }];
  // The dial: on the right of the window, or under it.
  const L = W / 2 - w * k3 / 2, R = W / 2 + w * k3 / 2, mid = head + h * k3 / 2, size = flat ? 1 : Math.min(1.5, Math.max(1, k3 / 1.05)), step = 43 * size, reach = Math.min(h * k3 / 2 + 10, 262 * size); // size: on a very large screen the names and the notes grow with the window
  put(wheel, 'fontSize', size > 1 ? 20 * size + 'px' : ''); put($('.hints'), 'fontSize', size > 1 ? 21 * size + 'px' : '');
  put(wheel, 'top', (flat ? end + 14 : mid - reach) + 'px'); put(wheel, 'left', flat ? '0' : R + 6 + 'px'); put(wheel, 'width', flat ? '100%' : W - R - 6 + 'px'); put(wheel, 'height', flat ? foot - 14 + 'px' : 2 * reach + 'px');
  turner.lay(flat ? { flat, x: W / 2, y: phone ? 14 : 18, r: Math.max(420, W * .8), reach: Math.min(W * .56, 520) } : { flat, x: 30, y: reach, r: 420 * size, reach, step });
  notes.lay({ flat, window: [L, head, R, end], left: flat ? Math.max(L, 20) : 32, right: W - 32, top: head - note - 2 }); above = flat ? null : i => [R + 74, mid - Math.min(reach - 34, i * step) - 34 * size]; notes.aim({ dial: above?.(turner.to) }); look();
  const page = e => e.getBoundingClientRect().top + scrollY; ends = [page(makes) - H * .5, page(questions) - H * .45];
}
function draw() {
  // the window
  const g = ease(c), [A, B] = poses, off = free.now, down = Math.max((1 - up) * (1 - ease(c / .3)), ease(off / .5)), k = mix(A.k, B.k, g), mid = mix(A.y + bh * A.k / 2, B.y + bh * B.k / 2, g), y = down * (H - first.top + 60); // (scrolling brings it up too)
  put(big, 'transform', `translate(${mix(A.x, B.x, g)}px,${mid - bh * k / 2 + y}px)` + (down > .001 ? ` perspective(1700px) rotateX(${down * -14}deg)` : '') + ` scale(${k})`);
  if (c > 0) stack.home(); win.whole(c === 1); put(big, '--whole', clamp((g - .92) / .08)); put(big, 'pointerEvents', c === 1 ? 'auto' : 'none'); $('.tags').classList.toggle('here', up === 1); stack.draw(g, { x: W / 2 + mix(A.x, B.x, g), y: mid + y, k }, up === 1 ? 1 - clamp(g * 3.6) : 0); put(big, '--lit', ease(up * 1.4 - .4) * (1 - down));
  // the words
  const say = (e, a, y, size) => { put(e, 'opacity', a); put(e, 'transform', a > 0 && a < 1 ? `translateY(${y}px) scale(${size})` : ''); e.classList.toggle('on', a > .5); };
  const hush = ease((off - .52) / .24), bar = $('header'), shown = 1 - ease((off - .76) / .22), a = ease((c - .6) / .34); say(words, (1 - clamp(g * 2.8)) * (1 - hush), -g * H * .13 - hush * 50, 1); say(meant, a, (1 - a) * 34, .97 + .03 * a);
  put(wheel, 'opacity', a); put(wheel, 'pointerEvents', a < .5 ? 'none' : 'auto'); notes.show(c === 1 && !!win.live);
  bar.classList.toggle('off', !shown); bar.classList.toggle('over', scrollY > over * H + 24); bar.style.opacity = shown < 1 ? shown : ''; bar.style.transform = shown < 1 ? `translateY(${(shown - 1) * 40}px)` : '';
  if (!quietFor) take(false); else if (touch && open()) take(true);
}

// ---- One clock. It follows the scroll closely and rests when nothing moves.
let awake = 0, before = 0, had = 0;
function frame(t) {
  const dt = Math.min(.05, before ? (t - before) / 1000 : 1 / 60), y = Math.max(0, scrollY / H), moved = Math.abs(y - had) > 1e-4; before = t; pace = Math.abs(y - had) > .8 ? 0 : pace + ((y - had) / dt - pace) * .35; had = y;
  quietFor = moved || Math.abs(pace) > .05 ? 0 : quietFor + dt; goal = asked(); { const d = goal - c, most = dt / .34; c += still ? d : clamp1(d * (1 - Math.exp(-dt / (quietFor ? .13 : .045))) + Math.sign(d) * dt * (quietFor ? .3 : 0), d, most); if (Math.abs(goal - c) < 3e-4) c = goal; }
  if (move) { move.t = Math.min(1, move.t + dt / move.s); up = mix(move.from, move.to, move.to ? 1 - (1 - move.t) ** 3.2 : move.t ** 2 * (3 - 2 * move.t)); if (move.t === 1) { move.done(); move = null; } }
  const freed = free.step(dt), turns = stack.step(dt); draw(); follow(dt); const moving = c !== goal || !!move || freed; big.classList.toggle('moving', moving || (c > 0 && c < 1)); awake = moving || turns || quietFor < .4 || dest !== where ? requestAnimationFrame(frame) : 0; if (!awake) before = pace = 0;
}
const clamp1 = (by, d, most) => { const v = Math.max(-most, Math.min(most, by)); return Math.abs(v) > Math.abs(d) ? d : v; };
const lift = (to, s) => new Promise(done => { move = { from: up, to, s, t: 0, done }; frame.wake(); }), pause = async ms => { for (const t = performance.now(); performance.now() - t < ms && c < .1;) await wait(60); }; // a scroll ends the wait
frame.wake = () => { awake ||= requestAnimationFrame(frame); };
measure(); if (location.hash.length > 1 && scrollY < 5 && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') $(':target')?.scrollIntoView({ behavior: 'instant' }); // a link straight to one of them: the browser looked before they had a place
had = scrollY / H; c = goal = scrollY >= over * H - 2 ? 1 : 0; where = dest = partAt(scrollY); now = skyOf(where); note(now);
await Promise.all([s.show(now.sim, LOAD[now.sim], now.preset, now), $('.plate img').decode().catch(() => {}), document.fonts.ready]); for (let j = 0; j < 45; j++) s.step(1 / 30); // the sky has already arrived when the page shows
if (c) up = 1; measure(); await colour(); canvas.classList.add('on'); draw(); changed = performance.now(); window.ready = true;
addEventListener('scroll', () => { if (scrollY > 2) free.back(); frame.wake(); }, { passive: true });
addEventListener('resize', () => { const in_ = scrollY < over * H + 1, at = scrollY / H; measure(); if (in_) scrollTo({ top: at * H, behavior: 'instant' }); /* the same part stays in view */ frame.wake(); });
new ResizeObserver(() => { measure(); frame.wake(); }).observe(questions); // a question opened
// Tabbing to the dial goes there.
wheel.inert = false; wheel.addEventListener('focus', () => { if (c < 1) scrollTo({ top: over * H }); });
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
  let since = 0; setInterval(() => { const t = performance.now(); if (up < 1 || c > .02 || free.now || document.hidden || !since) since = t; else if (t - since > EVERY_LOOK && !awake && stack.turn()) { since = t; frame.wake(); } }, 200);
  setInterval(() => { if (free.now) changed = Math.max(changed, performance.now() - EVERY + 2500); if (!busy && quiet() && performance.now() - changed > EVERY) next(); }, 500);
  addEventListener('pointermove', e => s.hover(e.clientX / innerWidth, e.clientY / innerHeight), { passive: true }); document.addEventListener('pointerleave', () => s.leave());
}
frame.wake(); if (!still && up < 1) await see(); busy = false; stack.warm(); if (late) win.start(); for (const n of ORDER) { await warm(skyOf(n, n === where ? after[n] : turn[n])); await wait(120); }
window.warmed = true; window.home = { win, stack, dial: turner, notes, get over() { return over; }, get pose() { return poses[1]; }, get c() { return c; }, get where() { return where; }, get going() { return going; }, get up() { return up; }, free, next, go, ORDER, turnTo(i, kind = 0, shape = kind, part = 'hero', time = 0) { turn[part] = dress(THINGS[i], kind, shape); return go(part, { time }); }, get at() { return going ? -1 : THINGS.findIndex(t => t.name === turn.hero.name); } };
