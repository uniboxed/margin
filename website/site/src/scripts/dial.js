// The dial of themes beside the window (components/Dial.astro). It turns under the wheel, a drag, the arrow keys or a click, and the theme it's turned to is the
// one the window goes to. A swipe in the window's own sidebar turns it too, so the two always say the same. It rolls with the fingers and always ends at a theme,
// never past it and back. It has no end: after the last theme comes the first again, either way round.
import { pushes, notched, turned } from './pushes.js';
import { fingers } from './live/fingers.js';
const now = () => performance.now();
// SLOW: pixels of a slow scroll for one theme. KNEE: how fast a scroll may be, in pixels a millisecond, before it holds back. ON: how long it still runs on once the fingers have lifted, in ms at the speed it has then. FADED: themes a second at which a fading one is done. By recorded swipes: a light one goes one theme, most go three to six, a very hard one seven.
const SLOW = 90, KNEE = .8, ON = 200, FADED = 1.6;

/** pick(i): to that theme. near(list): these may be next. about(list): somebody has come to turn it, and it may go as far as these. used(): somebody turned it by hand. (Out there a theme has its number, 0 to the last. In here they count on, round after round: the first is 0, n, 2n and -n.) */
export function dial(box, { still, pick, near, about, used }) {
  const items = [...box.children], names = items.map(e => e.lastElementChild), n = items.length, put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; e.style[k] = v; } }, is = i => (i % n + n) % n, nearest = (i, to_) => i + n * Math.round((to_ - i) / n);
  const wide = []; let how = { flat: false, x: 0, y: 0, r: 430, seen: 5 }, places = [...items, 0].map((_, i) => i * 46), at = 0, to = 0, speed = 0, pull = 14, held = null, wanted = null, until = 0, clock = 0, before = 0, said = -1;
  // at: what's in the middle, also between two. to: where it's going. places: where each stands on the rim, and how long once round is. pull: how hard it's drawn there. held: a drag that has it now. wanted: asked of the window, and not there yet.

  // ---- Drawn. Every name stands on the rim of a wheel whose middle is out of sight: to the right of the screen, or below it.
  const stands = i => places[is(i)] + places[n] * Math.floor(i / n), along = v => { const i = Math.floor(v); return stands(i) + (stands(i + 1) - stands(i)) * (v - i); }, whose = x => { const round = Math.floor(x / places[n]), over = x - round * places[n]; let i = 0; while (i < n - 1 && places[i + 1] <= over) i++; return round * n + i + (over - places[i]) / (places[i + 1] - places[i]); }; // (whose: along, the other way: what stands at a place on the rim)
  function draw() {
    const { flat, x, y, r, reach, room = 1e4 } = how, s = along(at);
    items.forEach((e, i) => {
      const j = nearest(i, at), a = (stands(j) - s) / r, far = Math.abs(stands(j) - s) / reach; if (far >= 1) return put(e, 'visibility', 'hidden'); put(e, 'visibility', '');
      const mid = Math.max(0, 1 - Math.abs(j - at)), size = Math.min((flat ? .82 : .86) - .16 * far + (flat ? .28 : .3) * mid * mid * (3 - 2 * mid), (room - x - r + r * Math.cos(a) - names[i].offsetLeft * (1 + mid * .3)) / (wide[i] ||= names[i].offsetWidth)); // (a long name never runs out of the screen)
      put(e, 'transform', flat ? `translate(${(x + r * Math.sin(a)).toFixed(2)}px,${(y + r - r * Math.cos(a)).toFixed(2)}px) translate(-50%,0) rotate(${(a * 57.2958).toFixed(2)}deg)` : `translate(${(x + r - r * Math.cos(a)).toFixed(2)}px,${(y + r * Math.sin(a)).toFixed(2)}px) translate(0,-50%) rotate(${(-a * 57.2958).toFixed(2)}deg)`);
      put(names[i], 'scale', size.toFixed(3)); put(e, 'opacity', Math.min(1, (1 - far) * 1.9).toFixed(3)); put(e.firstElementChild, 'scale', flat ? `1 ${(1 + mid).toFixed(3)}` : `${(1 + mid).toFixed(3)} 1`);
    });
    const i = is(Math.round(at)); if (i !== said) { items[said]?.classList.remove('on'); items[i].classList.add('on'); said = i; }
  }
  const mark = i => { if (box.getAttribute('aria-activedescendant') === items[i].id) return; items.forEach((e, j) => e.setAttribute('aria-selected', String(i === j))); box.setAttribute('aria-activedescendant', items[i].id); };
  const aim = (i, w = 14) => { to = i; pull = w; const k = Math.round(to); mark(is(k)); near([k, k + 1, k - 1, k + 2, k - 2].filter(j => j >= 0 || k < 0).map(is)); wake(); }; // (what comes before the first is only fetched once somebody goes that way)
  // One clock: a spring that never swings past, resting when it's there. What it was turned with, it takes along, as long as that's the way it goes, and not so fast that it would pass.
  function frame(t) {
    const dt = Math.min(.033, (t - before) / 1000 || 1 / 60); before = t;
    if (!held?.on) { const left = to - at, way = Math.sign(left), w = roll && !roll.done ? 34 / Math.max(1, Math.abs(left)) : pull; /* (close behind the fingers while it rolls, and no rush where there's still some way to go) */ if (still || !left) at = to, speed = 0; else { speed = Math.max(0, Math.min(speed * way, Math.abs(left) * w * .93)) * way; for (let k = 0; k < 4; k++) { speed += (w * w * (to - at) - 2 * w * speed) * dt / 4; at += speed * dt / 4; } if ((to - at) * way < .001) at = to, speed = 0; } }
    draw(); clock = !held?.on && at !== to ? requestAnimationFrame(frame) : 0; if (!clock) before = 0;
  }
  const wake = () => { clock ||= requestAnimationFrame(frame); };
  const ask = i => { wanted = is(i); until = now() + 6000; pick(wanted); }, choose = i => { aim(i); ask(to); used(); };
  let later = 0, turn = 0; const soon = (i, ms) => { aim(i); wanted = is(i); until = now() + 6000; clearTimeout(later); later = setTimeout(() => { if (held?.on) return; ask(to); used(); }, ms); };

  // ---- By hand.
  box.addEventListener('keydown', e => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 5, PageUp: -5 }[e.key], end = { Home: 0, End: n - 1 }[e.key]; if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (by || end >= 0) { e.preventDefault(); soon(by ? Math.round(to) + by : nearest(end, to), 280); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(Math.round(to)); }
  });
  // What scrolls over it rolls it along with the fingers: a slow scroll all the way, a faster one further, but less and less so, or one swipe would take it round and round.
  // Once the fingers lift, it's known where that will end. So it rolls out to the theme there, and the window goes to it at the same moment: nobody waits for the wheel to stand still.
  // The rest of that swipe moves nothing. Where no lift shows (fingers that come to rest, other trackpads), it goes on to the next theme that way as the scroll fades.
  // A swipe is the dial's when it begins on it, with a pointer that has come here since the page last scrolled: whoever goes down the page with the pointer at rest gets down the page.
  const push = pushes(); let its = false, from = null, roll = null, notches = false, last = 0; // its: this swipe is the dial's. from: where the pointer was when the page's last one began. roll: what this one has done so far
  const sideways = e => Math.abs(e.deltaX) > Math.abs(e.deltaY), came = e => !from || Math.hypot(e.screenX - from[0], e.screenY - from[1]) >= 4, begins = (here, e) => { if (here && its && roll && !roll.done && roll.way === push.way && e.timeStamp - roll.from < 200) return; /* (heard of already, by its fingers) */ clearTimeout(roll?.rest); its = here; roll = null; if (!here) from = e ? [e.screenX, e.screenY] : null; };
  addEventListener('wheel', e => { const side = sideways(e); if (!e.ctrlKey && push.turn(turned(e, side ? e.deltaX : e.deltaY), e.timeStamp)) { begins(e.composedPath().includes(box) && (side || (!how.flat && came(e))), e); notches = !side && notched(e); } }, { capture: true, passive: true });
  addEventListener('push', ({ detail: [by, t] }) => { if (push.turn(by, t)) begins(false); }); // (one in the window: scripts/window.js)
  function rolled(on = 0) { // on: how many themes further it still goes
    const { raw, way, was } = roll, i = on ? Math.round(raw + on * way) : way > 0 ? Math.ceil(raw - .15) : Math.floor(raw + .15), least = way > 0 ? Math.max(Math.ceil(at - .03), on ? was + 1 : -Infinity) : Math.min(Math.floor(at + .03), on ? was - 1 : Infinity), goal = way > 0 ? Math.max(i, least) : Math.min(i, least);
    clearTimeout(roll.rest); roll.done = true; aim(goal, Math.max(10.5, 15.5 - Math.abs(goal - at))); if (goal !== was) { ask(to); used(); }
  }
  const lifted = ({ last: [a, b, c] }) => c ? KNEE * ON / SLOW * Math.log(1 + (b[1] + c[1]) / Math.max(12, c[0] - a[0]) / KNEE) : 0; // (by its last turns, each [when, how far]: what the scroll that runs out would have rolled it)
  box.addEventListener('wheel', e => {
    if (e.ctrlKey) return; const side = sideways(e), d = turned(e, side ? e.deltaX : e.deltaY), way = Math.sign(d), t = e.timeStamp; if (side) e.preventDefault(); /* (never back or on in the browser) */ if (!its || held?.on) return; e.preventDefault(); if (!d) return;
    if (notches && notched(e)) return soon(Math.round(to) + way, 160);
    if (roll?.done) { roll.hand.turn(t, d, 0); if (!(roll.up ? roll.again : push.steady)) return; roll = null; } if (!roll) { clearTimeout(later); last = t - 8; const back = (to - at) * way < -.05, r = roll = { raw: back ? at : to, was: back ? (way > 0 ? Math.floor(at) : Math.ceil(at)) : Math.round(to), way, from: t, pace: 0, peak: 0, rest: 0, done: false, last: [], up: false, again: false }; r.hand = fingers(phase => { if (phase === 'ended') r.up = true; else if (phase === 'began') r.again = r.up; }); } // (back: it still rolls the other way, and is caught where it is. again: the fingers are back, or never were gone)
    const dt = Math.min(40, Math.max(6, t - last)), by = Math.abs(d) / (1 + Math.abs(d) / dt / KNEE) / SLOW; last = t; roll.way = way; roll.raw = to = roll.raw + by * way; roll.pace = roll.pace * .6 + by / dt * 400; roll.peak = Math.max(roll.peak, roll.pace); mark(is(Math.round(to))); wake();
    roll.last = [...roll.last.slice(-2), [t, Math.abs(d)]]; roll.hand.turn(t, d, 0); clearTimeout(roll.rest); if (roll.up) rolled(lifted(roll)); else if (roll.pace < Math.min(FADED, roll.peak * .5) && Math.abs(roll.raw - roll.was) > .5) rolled(); else { const due = now() + 110; roll.rest = setTimeout(() => { if (now() - due > 24) roll.rest = setTimeout(rolled, 30); else rolled(); }, 110); } // (late itself, the page was busy: what the fingers did meanwhile is heard first)
  }, { passive: false });
  // What a swipe may bring is fetched as soon as somebody comes to it, the nearest first.
  const far = () => { const k = Math.round(to), list = []; for (let j = 1; j < 10; j++) list.push(is(k + j), is(k - j)); about(list); }; box.addEventListener('pointerenter', far);
  // A hand turns it as far as it likes. Close to a theme it stays on it for a bit, so that it's easy to stop there; let go between two, it goes on the way it was going.
  let dragged = 0; const stay = v => { const i = Math.floor(v), f = v - i; return i + (f < .5 ? 4 * f ** 3 : 1 - 4 * (1 - f) ** 3); }, loose = v => { const i = Math.floor(v), f = v - i; return i + (f < .5 ? Math.cbrt(f / 4) : 1 - Math.cbrt((1 - f) / 4)); };
  box.addEventListener('pointerdown', e => { if (e.button) return; const v = how.flat ? e.clientX : e.clientY; held = { id: e.pointerId, from: v, was: loose(at), raw: loose(at), way: 0, t: now(), pace: 0, on: false }; });
  box.addEventListener('pointermove', e => {
    if (!held || e.pointerId !== held.id) return; const d = (how.flat ? e.clientX : e.clientY) - held.from, t = now(); if (!held.on) { if (Math.abs(d) < 5) return; held.on = true; box.setPointerCapture(held.id); box.classList.add('held'); clearTimeout(later); }
    const raw = whose(along(held.was) - d), by = raw - held.raw; if (by) held.way = Math.sign(by); held.pace = held.pace * .6 + by / Math.max(4, t - held.t) * 400; held.t = t; held.raw = raw; at = stay(raw); mark(is(Math.round(at))); wake();
  });
  for (const k of ['pointerup', 'pointercancel']) box.addEventListener(k, () => {
    const h = held; held = null; box.classList.remove('held'); if (!h?.on) return; dragged = now(); speed = now() - h.t > 60 ? 0 : h.pace;
    const i = Math.floor(at), f = at - i, on = h.way > 0 ? f > .16 : f > .84, goal = Math.round(at + speed * .1); choose(h.way > 0 ? Math.max(i + on, goal) : Math.min(i + on, goal));
  });
  box.addEventListener('click', e => { const i = items.indexOf(e.target.closest('[role=option]')); if (i >= 0 && now() - dragged > 60) choose(nearest(i, at)); });

  return {
    /** flat: along the foot of the window. x, y: where the one in the middle stands. r: the wheel's size. reach: how far along the rim there's something to see. */
    lay(where) { wide.length = 0; how = { room: 1e4, ...how, ...where }; box.classList.toggle('flat', how.flat); let x = 0; if (how.flat) { const wide = names.map(e => e.offsetWidth); places = [...wide, wide[0]].map((w, i) => i ? x += (wide[i - 1] + w) / 2 * .86 + 30 : 0); } else places = [...items, 0].map((_, i) => i * how.step); draw(); },
    /** To a theme, and nobody turned it: the page's scroll did. */
    lead(i) { if (held?.on) return; clearTimeout(later); aim(nearest(i, to)); wanted = i; until = now() + 6000; },
    /** The window is in that theme now. */
    said(i) { if (i < 0 || held?.on || (roll && !roll.done)) return; if (wanted !== null && i !== wanted && now() < until) return; wanted = null; clearTimeout(later); aim(nearest(i, to)); },
    /** Fingers in the window have it between two. */
    turning(v) { if (held?.on) return; const t = now(), was = at; wanted = null; clearTimeout(later); at = to = nearest(v, at); speed = t - turn < 60 ? (at - was) / Math.max(8, t - turn) * 1000 : 0; turn = t; mark(is(Math.round(at))); wake(); },
    /** 0 to the last, also between two. */ get at() { return is(at); }, get to() { return is(to); },
  };
}
