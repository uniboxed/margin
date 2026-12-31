// Nebulas you can move through, grown on the spot from puffs of gas (grow.js): the gas, its single stars and how near each part is.
import * as SRC from './shaders.js';
import { grower } from './grow.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), here = new URL('/gas/', location.href), ease = x => 1 - (1 - x) ** 4;
export const files = name => [new URL(name + '.bin', here).href];

export async function make(S) {
  const { P, draw, target, clear } = S;
  await S.compile({ p_push: SRC.PUSH, p_spread: SRC.SPREAD, p_press: SRC.PRESS, p_flow: SRC.FLOW, p_carry: SRC.CARRY, p_gas: SRC.GAS, p_star: SRC.STAR });
  const grows = grower(S), full = grows.closer(), close = { now: 1, want: 1, hold: null }; 
  const kept = new Map(), G = [192, 128], one = () => target(...G), speed = [one(), one()], press = [one(), one()], carry = [one(), one()], spread = one();
  const side = x => k.flip ? 1 - x : x; // some are shown mirrored
  let now = null, k = {}, time = 0, open = 1, pan = [0, 0], want = [0, 0], eye = [0, 0], look = [0, 0], hand = [-9, -9], last = null, shove = [0, 0], lamp = 0, on = 0, born = [];

  // As many dots as the screen shows at the start, and a little over.
  const load = name => { const d = Math.min(devicePixelRatio || 1, 2), r = S.canvas.getBoundingClientRect(); return grows.grow(files(name)[0], Math.max(r.width, r.height * 1.72) * d * 1.12); };
  // The part of the picture on screen, in picture places.
  function view() {
    const pa = now.full[0] / now.full[1], sa = S.aspect, z = (k.zoom || 1.1) * (1 + .16 * (1 - ease(open))) * close.now, span = pa > sa ? [sa / pa / z, 1 / z] : [1 / z, pa / sa / z];
    const f = (S.small() && k.phone) || k.focus || [.5, .5], c = S.small() ? [.5, .4] : [.5, .5], room = .032 / close.now;
    const mid = [0, 1].map(i => { const lo = span[i] / 2 + room, hi = 1 - lo, m = f[i] + (.5 - c[i]) * span[i]; return lo > hi ? .5 : clamp(m + pan[i], lo, hi) ; });
    // pan never runs past the edge
    [0, 1].forEach(i => { const lo = span[i] / 2 + room, hi = 1 - lo, m = f[i] + (.5 - c[i]) * span[i]; want[i] = lo > hi ? 0 : clamp(want[i], lo - m, hi - m); });
    return { mid, span, base: [0, 1].map(i => f[i] + (.5 - c[i]) * span[i]) };
  }
  const most = () => 4;
  const place = (x, y) => { const { mid, span } = view(); return [mid[0] + (x - .5) * span[0], mid[1] + (y - .5) * span[1]]; };
  const births = () => { const a = new Float32Array(12); born.forEach((b, i) => a.set([b.x, b.y, Math.min(1, b.age / .12) * clamp((b.life - b.age) / 2.5, 0, 1) * (.55 + .45 * Math.exp(-b.age * 1.4)), b.age], i * 4)); return a; };
  function flow(dt) {
    const at = { grid: G, flat_: now.flat, dt };
    draw(P.p_push, speed[1], { V: speed[0].tex[0], ...at, hand, shove, time, calm: k.calm ?? .4, born: births() }); speed.reverse(); shove = [0, 0];
    draw(P.p_spread, spread, { V: speed[0].tex[0], grid: G });
    for (let i = 0; i < 12; i++) { draw(P.p_press, press[1], { P: press[0].tex[0], S: spread.tex[0], grid: G }); press.reverse(); }
    draw(P.p_flow, speed[1], { V: speed[0].tex[0], P: press[0].tex[0], grid: G }); speed.reverse();
    draw(P.p_carry, carry[1], { V: speed[0].tex[0], D: carry[0].tex[0], ...at }); carry.reverse();
  }

  return {
    get t() { return time; }, get now() { return now; }, get born() { return born; }, get pan() { return pan; }, carry: () => carry[0], view,
    async ready(name) { if (!kept.has(name)) { kept.set(name, load(name)); kept.get(name).catch(() => kept.delete(name)); } await kept.get(name); },
    async set(name, next) {
      now = await kept.get(name); k = next; open = S.still ? 1 : 0; pan = [0, 0]; want = [0, 0]; born = []; last = null; on = lamp = 0; close.now = close.want = 1; close.hold = null;
      full.drop(); [...speed, ...press, ...carry].forEach(x => clear(x));
      for (const [n, p] of kept) if (n !== name && kept.size > 2) { kept.delete(n); p.then(o => o.free()); }
    },
    grown() { open = 1; },
    settle(more) { open = 1; if (more) for (let i = 0; i < 40; i++) this.step(1 / 60); },
    light(scene) {
      const { mid, span } = view(), z = close.now, deep = (k.deep || 1) / z ** 1.4, slow = [Math.sin(time * .3) * .010, Math.sin(time * .23 + 1) * .007], e = [(eye[0] * .024 + slow[0]) * deep, (eye[1] * .017 + slow[1]) * deep / now.flat[1]];
      const dolly = ((1 - ease(open)) * .24 + .03 * (1 - Math.cos(time * .13))) * deep, cam = { mid, span, eye: e, dolly, flat_: now.flat, hand, time, lamp: lamp / z, born: births() }, size = [scene.w, scene.h];
      const seen = z > 1.15 ? full.cover(now, mid, span, size) : null, m = clamp((z - 1.2) / .7, 0, 1); Object.assign(cam, { mag: z ** .8, sharp: seen ? m * m * (3 - 2 * m) : 0, F: seen ? seen.tex : now.gas, win: seen ? seen.win : [0, 0, 1, 1] });
      draw(P.p_gas, scene, { ...cam, I: now.gas, Z: now.depth, D: carry[0].tex[0], size });
      draw(P.p_star, scene, { ...cam, L: now.list, A: now.sheet, sheet: now.sheets, size, full: now.full, count: now.count, show: 1 }, now.count);
    },
    step(dt) {
      close.want = Math.min(close.want, most()); if (Math.abs(close.want / close.now - 1) > .001) { close.now *= (close.want / close.now) ** (1 - Math.exp(-dt * 9)); if (close.hold) { const { at, spot } = close.hold, { span, base } = view(); pan = [0, 1].map(i => spot[i] - (at[i] - .5) * span[i] - base[i]); want = [...pan]; view(); pan = [...want]; } }
      time += dt; open = Math.min(1, open + dt / 5); const s = 1 - Math.exp(-dt * 3.2), f = 1 - Math.exp(-dt * 7);
      for (const i of [0, 1]) { eye[i] += (look[i] - eye[i]) * s; pan[i] += (want[i] - pan[i]) * f; }
      lamp += (on - lamp) * s; born.forEach(b => { b.age += dt; }); born = born.filter(b => b.age < b.life); flow(Math.min(dt, .033));
    },
    // The mouse, 0 to 1 across the page: it steers the view, carries a soft light and pushes the gas.
    hover(x, y) {
      x = side(x); look = [x * 2 - 1, y * 2 - 1]; const p = place(x, y), q = [p[0], p[1] * now.flat[1]], t = performance.now(); hand = q; on = 1;
      if (last) { const h = clamp((t - last.t) / 1000, .004, .1); [0, 1].forEach(i => { shove[i] = clamp(shove[i] + (q[i] - last.q[i]) / h * .07 / close.now, -.055, .055); }); } last = { q, t };
    },
    leave() { on = 0; look = [0, 0]; last = null; },
    // Zoom towards a spot on the page, so what's under the mouse stays there.
    zoom(x, y, by) { if (!now) return; x = side(x); if (Math.abs(close.want / close.now - 1) < .02 || !close.hold || Math.hypot(close.hold.at[0] - x, close.hold.at[1] - y) > .02) close.hold = { at: [x, y], spot: place(x, y) }; close.want = clamp(close.want * by, 1, most()); if (S.still) { while (Math.abs(close.want / close.now - 1) > .002) { const w = close.want / close.now; close.now = close.want; const { span, base } = view(); pan = [0, 1].map(i => close.hold.spot[i] - (close.hold.at[i] - .5) * span[i] - base[i]); want = [...pan]; view(); pan = [...want]; if (w === 1) break; } } },
    get close() { return close.want; }, get most() { return most(); }, full,
    turn(d) { if (k.flip) d = -d; close.hold = null; if (now) want[0] += d * view().span[0] / 2.6; }, tilt(d) { close.hold = null; if (now) want[1] += d * view().span[1] / 1.3; },
    // A star is born where you click: it lights the clouds round it and its first wind pushes them away.
    tap(x, y) { const [a, b] = place(side(x), y); if (born.length > 2) born.shift(); born.push({ x: a, y: b, age: S.still ? .5 : 0, life: 11 }); },
  };
}
