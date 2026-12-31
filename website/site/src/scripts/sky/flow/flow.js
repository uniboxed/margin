// Rivers of galaxies: how galaxies drift through space towards the heaviest places, drawn as thousands of fine threads.
// A tree of rivers is laid out first; from it the graphics card works out which way everything drifts, everywhere (a block of arrows).
// Each thread is a list of points. Every frame a point becomes where the one before it drifts to, so a pull travels along the thread like a wave.
import * as SRC from './shaders.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), near = (a, b, dt, s) => a + (b - a) * (1 - Math.exp(-dt * s));
const LONG = 72, SIDE = 4, BLOCK = 48;

// Two heavy places, each with its branches. A piece: from, how wide; to (nearer the heavy place), which of the two.
function rivers(seed) {
  let s = seed; const r = () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6d2b79f5 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296)), pieces = [], n = (a, k = 1) => { const l = Math.hypot(...a); return a.map(x => x / l * k); };
  const grow = (at, way, long, steps, wide, which, sides) => { for (let i = 0; i < steps; i++) { way = n(way.map((x, j) => x + (r() - .5) * .75 * (j === 2 ? .7 : 1))); const to = at.map((x, j) => x + way[j] * long / steps), w = wide * (1 - .75 * (i / steps)); pieces.push([...to, w, ...at, which]); at = to; if (sides && i > 0 && i % 2) { const side = n([way[1] * (r() < .5 ? 1 : -1) + (r() - .5), -way[0] * (r() < .5 ? 1 : -1) + (r() - .5), (r() - .5) * 1.2]); grow(at, n(way.map((x, j) => x * .8 + side[j] * .75)), long * .5 * (1 - .4 * i / steps), 5, w * .6, which, 0); } } };
  for (const [at, many, long, wide, which, turn] of [[[.22, -.02, 0], 8, 1.25, .055, 0, .35], [[-.74, .20, -.12], 6, .8, .042, 1, 1.1]]) for (let i = 0; i < many; i++) { const a = turn + i / many * 6.2832 + (r() - .5) * .4; grow(at, n([Math.cos(a), Math.sin(a) * .8, (r() - .5) * 1.3]), long * (.75 + .5 * r()), 9, wide, which, 1); }
  return pieces;
}

// How the threads are coloured, for each of the two places: far out, half way, close by, and a second colour far out.
const HUES = ['#5a8bef', '#df807e', '#9ccdff', '#ffbe94', '#ffefd4', '#ffe7cb', '#61b7df', '#cd7b9d'];
const lin = l => new Float32Array(l.flatMap(h => [...[1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), 0]));

export async function make(S) {
  const { gl, P, draw, target } = S, many = S.small() ? 4096 : 9216, size = [LONG * SIDE, many / SIDE];
  let block = null, grown = 0, hues = lin(HUES), lines, sum = null, time = 0, open = 0, turn = 0, tilt = .12, wantTilt = .12, lean = [0, 0], hand = [.5, .5], there = 0, on = 0, waves = [], held = 0, down = false;
  async function field() {
    await S.compile({ f_block: SRC.BLOCK, f_move: SRC.MOVE, f_back: SRC.BACK, f_line: SRC.LINE, f_dot: SRC.DOT });
    gl.useProgram(P.f_move.p); gl.uniform1i(gl.getUniformLocation(P.f_move.p, 'F'), 5);
  }
  function grow(seed) {
    if (grown === seed) return; grown = seed; if (block) gl.deleteTexture(block);
    const pieces = rivers(seed), I = gl.createTexture(), t = gl.createTexture(), f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, I); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 2, pieces.length, 0, gl.RGBA, gl.FLOAT, new Float32Array(pieces.flat())); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, BLOCK, BLOCK, BLOCK); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE); gl.bindTexture(gl.TEXTURE_3D, null);
    for (let z = 0; z < BLOCK; z++) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z); draw(P.f_block, { f, w: BLOCK, h: BLOCK }, { I, z, size: BLOCK }); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(I); block = t;
  }
  const lens = () => [turn + lean[0] * .16, clamp(tilt - lean[1] * .12, -1.4, 1.4), 3.1, S.seat().r * 2 * 3.1];
  // From the page to the plane through the middle that faces you.
  function spot([x, y]) {
    const [a, b, far, z] = lens(), m = S.centre(), u = ((x * 2 - 1) * S.aspect - m[0]) * far / z, v = (1 - y * 2 - m[1]) * far / z, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), Y = v * cb, Z = -v * sb;
    return [u * ca + Z * sa, Y, -u * sa + Z * ca];
  }
  const hits = () => { const e = new Float32Array(16); waves.forEach((w, i) => e.set([...w.x, w.a], i * 4)); return e; };
  function move(first = 0) {
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_3D, block);
    draw(P.f_move, lines[1], { I: lines[0].tex[0], links: LONG, time, first, hand: [...spot(hand), there * (1 + 1.6 * held)], hit: hits() }); lines.reverse();
  }
  return {
    ready: field,
    set(name, look) { grow(look.seed || 20261226); hues = lin(look.hues || HUES); lines ||= [0, 1].map(() => target(...size, 1, { linear: false, fine: [0] })); time = open = there = on = held = 0; turn = look.spin || 0; tilt = wantTilt = .12; waves = []; down = false; for (let i = 0; i < LONG; i++) move(i ? 0 : 1); },
    grown() { open = 1; },
    settle() { open = 1; for (let i = 0; i < 40; i++) this.step(1 / 60); },
    step(dt) {
      time += dt; open = Math.min(1, open + dt / 3); if (!down) turn += dt * .035; tilt = near(tilt, wantTilt, dt, 7); there = near(there, on, dt, 3); held = near(held, down ? 1 : 0, dt, 3);
      lean = lean.map((v, i) => near(v, on ? hand[i] * 2 - 1 : 0, dt, 2.5)); for (const w of waves) w.a += dt; waves = waves.filter(w => w.a < 6); move(); move();
    },
    light(to) {
      const R = [to.w, to.h], all = { T: lines[0].tex[0], links: LONG, side: SIDE, cam: lens(), centre: S.centre(), size: R, time, open, hues, hand: [...spot(hand), there], hit: hits() };
      if (sum?.w !== to.w || sum.h !== to.h) { sum?.free(); sum = target(to.w, to.h, 1, { linear: false }); }
      S.clear(sum); draw(P.f_line, sum, all, [LONG * 2, many]);
      draw(P.f_back, to, { I: sum.tex[0], size: R, centre: S.centre(), open, hues, zoom: S.seat().r * 2 }); draw(P.f_dot, to, all, many * 2);
    },
    turn(d) { turn -= d; }, tilt(d) { wantTilt = clamp(wantTilt + d, -1.3, 1.3); },
    hover(x, y, soft) { hand = [x, y]; on = soft ? .6 : 1; }, leave() { on = 0; }, grab() { down = true; }, drop() { down = false; },
    tap(x, y) { if (waves.length > 3) waves.shift(); waves.push({ x: spot([x, y]), a: .001 }); },
    rest() { lines?.forEach(l => l.free()); sum?.free(); lines = sum = null; },
  };
}
