// A spinning black hole, worked out live. See README.md in the folder above.
import * as SRC from './shaders.js';

const SPIN = .7, ISCO = 3.393;            // ISCO: the closest circle gas can keep at this spin
const DISC = [ISCO, 19], GRID = [1024, 384], PACE = 10;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + Math.random() * (b - a);

export async function make(S) {
  const { P, draw, target } = S;
  await S.compile({ trace: SRC.TRACE, gas: SRC.GAS, light: SRC.LIGHT, sky: SRC.SKY });
  const s = { distance: 46, tilt: 1.483, roll: 0, warm: 1, tint: [1, 1, 1], zoom: 2.9, az: 0, spinSpeed: .012, real: 0, open: 0, time: 0, traces: 0 };
  let wantTilt = s.tilt, wantReal = 0, rays, key = '', seen = '', view, star = null, hand = null, stir = 0, lean = 0, on = false; const seed = Math.random() * 1000;

  const sky = target(1024, 512, 1, { wrap: true }); draw(P.sky, sky, { size: [1024, 512] });
  const gas = [0, 1].map(() => target(...GRID, 1, { wrap: true, mips: true })), blobs = new Float32Array(40);
  const flow = (dt, more = {}) => {
    for (let i = 0; i < 10; i++) { const w = rnd(.05, .3), on = Math.random() < dt * .6; blobs.set([rnd(0, 6.283), rnd(0, 1), w, on ? rnd(-.72, .84) : 0], i * 4); }
    draw(P.gas, gas[1], { old: gas[0].tex[0], hits: rays ? rays.tex[0] : sky.tex[0], disc: DISC, mouse: [0, 0], spin: SPIN, dt, start: 0, seed, star: 0, spare: 0, az: s.az, blobs, ...more });
    gas.reverse();
  };
  flow(0, { start: 1, blobs: new Float32Array(40) });
  for (let i = 0; i < 40; i++) flow(1.6);

  // Seen from above the disc is taller, so step back. On a narrow screen, step back too.
  const lens = () => s.zoom * S.seat().r / .4 * (1 - .34 * clamp((1.4 - s.tilt) / .6, 0, 1));
  const where = () => [s.tilt, s.roll, lens(), ...S.centre()].join();
  return {
    state: s, rays: () => rays,
    set(preset, look) { wantReal = look.real ? 1 : 0; s.real = wantReal; s.tilt = wantTilt = look.tilt ?? 1.483; s.roll = look.roll || 0; s.warm = look.warm || 1; s.tint = look.tint || [1, 1, 1]; },
    grown() { s.open = 1; },
    settle() { s.open = 1; s.tilt = wantTilt; s.real = wantReal; if (star) { flow(.1, { star: 1, ...star }); star = null; for (let i = 0; i < 30; i++) flow(1); } },
    // Light paths depend only on the tilt: going round the hole is free, and a still view traces once.
    busy() { const now = where(), move = seen && now !== seen; seen = now; return move; },
    light(scene, look) {
      const zoom = lens(), k = where() + scene.w + 'x' + scene.h;
      if (rays?.w !== scene.w || rays.h !== scene.h) { rays?.free(); rays = target(scene.w, scene.h, 3, { linear: false, fine: [0, 2] }); }
      if (k !== key) { view = { size: [rays.w, rays.h], centre: S.centre(), cam: [s.distance, s.tilt, zoom, s.roll], disc: DISC, spin: SPIN }; draw(P.trace, rays, view); key = k; s.traces++; }
      gas[0].mip();
      draw(P.light, scene, { ...view, A: rays.tex[0], B: rays.tex[1], C: rays.tex[2], gas: gas[0].tex[0], sky: sky.tex[0], az: s.az, real: s.real, warm: s.warm, tint: s.tint, open: s.open, behind: look.behind || [1, 1], one: 2 / (rays.h * zoom), px: Math.max(.75, rays.h / 1150) });
    },
    step(dt) {
      s.az += s.spinSpeed * dt; s.time += dt * PACE;
      s.tilt += (wantTilt - s.tilt) * (1 - Math.exp(-dt * 7)); if (Math.abs(wantTilt - s.tilt) < 2e-5) s.tilt = wantTilt;
      s.real += (wantReal - s.real) * (1 - Math.exp(-dt * 3)); s.open = Math.min(1, s.open + dt / 1.4);
      // The cursor heats the gas it passes over (spare: 99 means only where there is gas), and swings the view a little.
      const to = on ? (hand[0] - .5) * .7 : 0, d = (to - lean) * (1 - Math.exp(-dt * 3)); lean += d; s.az -= d; stir *= Math.exp(-dt * 5);
      flow(dt * PACE, star ? { star: 1, ...star } : on ? { star: dt * (.2 + 3.2 * Math.min(1, stir)), mouse: [hand[0], 1 - hand[1]], spare: 99 } : {}); star = null;
    },
    turn(d) { s.az += d; },
    tilt(d) { wantTilt = clamp(wantTilt + d, .8, 1.54); },
    tap(x, y) { star = { mouse: [x, 1 - y], spare: rnd(0, 6.283) }; },
    hover(x, y) { if (hand && on) stir += Math.hypot(x - hand[0], y - hand[1]) * 12; hand = [x, y]; on = true; }, leave() { on = false; },
    rest() { rays?.free(); rays = null; key = seen = ''; },
  };
}
