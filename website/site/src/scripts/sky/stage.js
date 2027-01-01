// The stage: one canvas, one clock, one way to finish the picture. Simulations take turns on it.
// A simulation gives: step(dt), light(scene, look), busy(), turn(d), tilt(d), tap(x, y) and rest(). grown(): it's there at once, without its opening.
import { gpu } from './gpu.js';
import { DOWN, UP, FILM, DUSK } from './light.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// Every colour moved this far round the circle of colours and made this strong, white kept white.
const turned = (d, k) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a) / Math.sqrt(3), e = (1 - c) / 3, grey = [.3, .59, .11, 0]; return new Float32Array([c + e, e - s, e + s, 0, e + s, c + e, e - s, 0, e - s, e + s, c + e, 0].map((v, i) => v * k + grey[i % 4] * (1 - k))); };

export async function stage(canvas, opt = {}) {
  const G = gpu(canvas, { preserveDrawingBuffer: !!opt.keep, alpha: !!opt.fades });
  if (!G) return null;
  const { gl, draw, target } = G, P = {}, sims = {}, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const compile = async map => { const need = Object.fromEntries(Object.entries(map).filter(([k]) => !P[k])); if (Object.keys(need).length) Object.assign(P, await G.programs(need)); };
  // A sky on the stage: its simulation, how it looks, and the surfaces it's drawn on. now: the one that's there, or on its way. old: the one that's leaving. one: the one being worked out.
  const place = () => ({ sim: null, look: {}, scene: null, glow: [], fine: 1, busy: 0, owed: 0 });
  let now = place(), old = place(), one = now, change = null, slow = 0, last = 0, raf = 0, visible = true, idle = false, half = false, odd = false, asked = 0, drag = null, vel = 0, time = 0;
  // S.drawn: told each time the picture is there, while it can still be read.
  const S = { ...G, G, P, compile, canvas, still, small: () => innerWidth <= 880,
    // fade: how much of its height the picture takes to come up out of the page behind it (on a stage made with `fades`). calm: no hand plays with it, seen or unseen.
    fade: 0, calm: false,
    // The free space the subject has to itself: its middle (in screen heights from the screen's middle, y up) and the radius it may fill. The page sets it, for each sky.
    spot: look => ({ at: [0, 0], r: .3 }), risen: look => 0, // risen: how much a browser covers the middle, 0 to 1
    // The same, zoomed: what the simulations use. A telescope picture zooms by itself.
    through: ({ at, r }) => one === old ? { at, r } : { at: at.map((v, i) => v * near.z + near.off[i]), r: r * near.z }, seat: () => S.through(S.spot(one.look)), centre: () => S.seat().at.map(v => v * 2),
    // Where an unseen hand goes while the real one rests, 0 to 1 across the page: round the subject. The page may set it.
    wander: t => { const { at, r } = S.spot(now.look); return [.5 + (at[0] + r * 1.1 * Math.sin(t * .62)) / S.aspect, .5 - at[1] - r * .8 * Math.cos(t * .47)]; }, get aspect() { return canvas.width / canvas.height; } };
  const near = { z: 1, want: 1, off: [0, 0], hold: [0, 0] }, MOST = { hole: 3, object: 4, flow: 4 }; let ghost = null, moved = -9; // moved: when the mouse last did
  function closer(dt) {
    if (near.z === near.want) return; const was = near.z; near.z *= (near.want / near.z) ** (1 - Math.exp(-dt * 9)); if (Math.abs(near.want / near.z - 1) < .002) near.z = near.want;
    near.off = near.off.map((v, i) => near.hold[i] + (v - near.hold[i]) * near.z / was); edge();
  }
  const edge = () => { near.off = near.off.map((v, i) => clamp(v, ...[-1, 1].map(k => k * (near.z - 1) * .5 * (i ? 1 : S.aspect)))); };
  const point = (x, y, soft) => { for (const l of [now, old]) l.sim?.hover?.(x, y, soft); };
  // Nothing stands still when the mouse does: after a moment an unseen hand takes over from where it stopped, slowly.
  function play(dt) {
    if (!now.sim?.hover || drag || S.calm || time - moved < 1.1) return; const to = S.wander(time), k = 1 - Math.exp(-dt * Math.min(1.6, (time - moved - 1.1) * 1.2));
    ghost = ghost ? ghost.map((v, i) => v + (to[i] - v) * k) : to; point(...ghost, true);
  }
  await compile({ down: DOWN, up: UP, film: FILM, dusk: DUSK });
  // One dot worked out for every dot on screen, on anything up to a large laptop. fine: less, for a sky this machine can't keep up with, remembered for that sky alone.
  const FULL = { object: 5.4e6, hole: 3.4e6 }, kept = new Map();
  const usual = () => kept.size > 1 ? Math.max(.5, [...kept.values()].reduce((a, b) => a * b, 1) ** (1 / kept.size)) : 1; // a machine that needed fewer pixels for the others gets fewer for a new one from the start
  const fit = () => { const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2) * (now.look.coarse || 1), W = Math.max(2, r.width * dpr | 0), H = Math.max(2, r.height * dpr | 0); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } };
  function surfaces(l) {
    const W = canvas.width, H = canvas.height, q = Math.min(1, Math.sqrt((l.look.pixels || FULL[l.look.sim] || 2.6e6) / (W * H))) * l.fine * (l.busy ? .5 : 1), w = Math.max(2, W * q | 0), h = Math.max(2, H * q | 0);
    if (l.scene?.w === w && l.scene.h === h) return;
    l.scene?.free(); l.glow.forEach(g => g.free()); l.scene = target(w, h, 1, { mips: true }); l.glow = [];
    for (let i = 0, x = w, y = h; i < 6 && y > 12; i++) { x = Math.max(1, x >> 1); y = Math.max(1, y >> 1); l.glow.push(target(x, y), target(x, y)); }
  }
  // While one sky becomes the next, both are alive and take turns: each is worked out every other frame and kept here, and the two are laid together every frame.
  const copies = {};
  function copy(name, small) { // small: smaller versions too, that say where it's lit
    const w = canvas.width, h = canvas.height; let c = copies[name];
    if (c?.w !== w || c.h !== h) { if (c) gl.deleteTexture(c.t); c = copies[name] = { w, h, t: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_2D, c.t); gl.texStorage2D(gl.TEXTURE_2D, 8, gl.RGB8, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c.t); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h); if (small) gl.generateMipmap(gl.TEXTURE_2D); return c.t;
  }
  function render() {
    fit(); if (!change) return picture(now);
    const c = change, l = old.sim && (c.turn = !c.turn) ? old : now; if (l.owed) { one = l; l.sim.step(Math.min(l.owed, .05)); one = now; l.owed = 0; }
    picture(l); copy(l === old ? 'was' : 'now', l === old && c.drawn % 12 === 0); if (l === now) c.drawn++;
    const { at, r } = S.spot(now.look); draw(P.dusk, null, { A: copies.was.t, B: (copies.now || copies.was).t, R: [canvas.width, canvas.height], t: c.drawn ? c.t : 0, mid: at, reach: r, way: c.way, seed: c.seed });
  }
  function picture(l) {
    const { sim, look } = l; if (!sim) return; one = l;
    l.busy = sim.busy?.() ? 8 : Math.max(0, l.busy - 1); surfaces(l); const { scene, glow } = l; sim.light(scene, look);
    const R = [canvas.width, canvas.height];
    let from = scene; const n = glow.length / 2;
    for (let i = 0; i < n; i++) { draw(P.down, glow[i * 2], { I: from.tex[0], first: i ? 0 : 1 }); from = glow[i * 2]; }
    for (let i = n - 2; i >= 0; i--) { const to = glow[i * 2 + 1]; draw(P.up, to, { I: from.tex[0], J: glow[i * 2].tex[0], size: [to.w, to.h], mixin: 1 }); from = to; }
    draw(P.film, null, { I: scene.tex[0], G: from.tex[0], size: R, ev: look.ev || .82, asis: look.asis || 0, flip: look.flip || 0, fade: S.fade, tone: turned(...(look.hue || [0, 1])) }); one = now;
  }
  function step(dt) {
    time += dt; closer(dt); play(dt); if (!drag && vel) { vel *= Math.exp(-dt * 2.2); if (Math.abs(vel) < 1e-3) vel = 0; now.sim?.turn(vel * dt); }
    if (!change) return now.sim?.step(dt);
    old.owed += dt; now.owed += dt; if (change.drawn < 14) return; // its first pictures, not shown yet: some are made of pieces
    change.t = Math.min(1, change.t + dt / change.time); if (change.t === 1) { const { done } = change; old.sim?.rest?.(); old.sim = null; change = null; done(true); }
  }
  function loop(t) {
    raf = requestAnimationFrame(loop); if (half && !change && (odd = !odd)) return;
    const dt = last ? (t - last) / 1000 : 1 / 60; last = t;
    // Too heavy for this machine? Use fewer pixels, never fewer frames.
    if (dt > .0195 && dt < .3 && !now.busy && !half) { if (++slow > (change ? 12 : 20)) { slow = 0; for (const l of change ? [old, now] : [now]) if (l.sim && l.fine > .4) kept.set(l.look.preset, l.fine *= .84); } } else slow = Math.max(0, slow - .5);
    step(Math.min(dt, .05)); render(); S.drawn?.();
  }
  const run = () => { cancelAnimationFrame(raf); last = 0; if (visible && !idle && !document.hidden && !still && !opt.manual) raf = requestAnimationFrame(loop); };
  const redraw = () => { if (still) { for (let i = 0; i < 9; i++) render(); S.drawn?.(); } };
  let soon = 0; S.fresh = () => { if (still && !soon) soon = setTimeout(() => { soon = 0; redraw(); }, 120); }; // new detail arrived while nothing moves
  document.addEventListener('visibilitychange', run);
  new IntersectionObserver(([x]) => { visible = x.isIntersecting; run(); }).observe(canvas);
  new ResizeObserver(redraw).observe(canvas);
  run();

  // Two of a kind may be on stage at once, so there are up to two of each simulation: this gives the one that's free.
  const spare = async (name, load, must) => {
    const all = sims[name] ??= [], make = (await load()).make; for (const i of [0, 1]) { const made = await (all[i] ??= make(S)); if (made !== now.sim && made !== old.sim) return made; }
    if (must) { const made = old.sim; old.sim = null; made.rest?.(); return made; } // the one that's leaving stands still from here on
  };
  const tried = new Set();
  // Copied as getters, so sim, fine and scene stay live.
  return Object.defineProperties(S, Object.getOwnPropertyDescriptors({
    step, render, picture: () => { fit(); picture(now); },
    // Nothing of the sky can be seen: rest until it can.
    get idle() { return idle; }, set idle(v) { if (v !== idle) { idle = v; run(); } },
    // Only seen through small windows: every other frame is enough, and scrolling past them stays light.
    get half() { return half; }, set half(v) { half = v; },
    // How far the next sky has come, 0 to 1, or null when there's only one.
    get changing() { return change && change.t; }, set changing(t) { if (change) change.t = t; },
    // A 48 by 30 copy of the live sky's pixels, fetched without making the page wait for the graphics card.
    async pixels() {
      picture(now); const t = gl.createTexture(), f = gl.createFramebuffer(), b = gl.createBuffer(), out = new Uint8Array(48 * 30 * 4);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 48, 30); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, 48, 30, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, out.length, gl.STREAM_READ); gl.readPixels(0, 0, 48, 30, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (change) render();
      for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 12)); if (gl.clientWaitSync(done, 0, 0) !== gl.TIMEOUT_EXPIRED) break; }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteSync(done); gl.deleteBuffer(b); gl.deleteFramebuffer(f); gl.deleteTexture(t); return out;
    },
    // Gets a sky ready without showing it, down to drawing it once very small: a graphics card only finishes a program when it's first used.
    async warm(name, load, preset, next) { const made = await spare(name, load); if (!made) return; await made.ready?.(preset); const turn = asked, id = name + preset; if (still || change || tried.has(id) || made === now.sim) return;
      await made.set(preset, next); if (turn !== asked || made === now.sim || change) return; tried.add(id); made.step(1 / 60); const t = target(64, 40, 1, { mips: true }); made.light(t, next); t.free(); made.rest?.(); },
    get sim() { return now.sim; }, get look() { return now.look; }, get fine() { return now.fine; }, get scene() { return now.scene; }, get old() { return old.sim && old; },
    // name: which simulation. load: how to fetch it, only when first needed. time: seconds it takes to become the new one; none, and it's there at once.
    async show(name, load, preset, next, { time: long = 0, way = [1, 0] } = {}) {
      const turn = ++asked, made = await spare(name, load, true); if (turn !== asked) return false; await made.ready?.(preset); if (turn !== asked) return false;
      await made.set(preset, next); if (turn !== asked) return false; long = still || !now.sim ? 0 : long;
      if (change) { render(); copy('was', true); for (const l of [old, now]) { if (l.sim !== made) l.sim?.rest?.(); l.sim = null; } change.done(false); change = null; } // still on its way to another: from the picture as it is
      else if (long) { [old, now] = [now, old]; old.owed = now.owed = 0; } else if (now.sim && now.sim !== made) now.sim.rest?.();
      one = now; near.z = near.want = 1; near.off = [0, 0]; if (now.sim && !kept.has(now.look.preset)) kept.set(now.look.preset, now.fine); if (old.sim && !kept.has(old.look.preset)) kept.set(old.look.preset, old.fine); now.sim = made; now.look = next; now.busy = 0; vel = slow = 0; now.fine = kept.get(preset) ?? usual();
      if (long) { made.grown?.(); await new Promise(done => { change = { t: 0, time: long, way, seed: Math.random() * 9, drawn: 0, turn: false, done }; }); }
      if (still) now.sim.settle?.(); if (still || opt.manual) redraw(); return turn === asked;
    },
    tap(x, y) { now.sim?.tap(x, y); if (still) { now.sim.settle?.(1); redraw(); } },
    // How far in we are: 1 is not at all.
    get close() { return now.sim?.zoom ? now.sim.close : near.want; },
    zoom(x, y, by) { if (now.sim?.zoom) now.sim.zoom(x, y, by); else { near.hold = [(x - .5) * S.aspect, .5 - y]; near.want = clamp(near.want * by, 1, MOST[now.look.sim] || 3); if (still) closer(9); } redraw(); },
    hover(x, y) { if (still) return; moved = time; ghost = [x, y]; point(x, y); }, leave() { moved = Math.min(moved, time - .9); },
    turn(d) { now.sim?.turn(d); redraw(); }, tilt(d) { now.sim?.tilt(d); redraw(); },
    grab() { drag = { t: performance.now() }; vel = 0; now.sim?.grab?.(); },
    pull(dx, dy) { if (!drag) return; const t = performance.now(), h = Math.max(4, t - drag.t) / 1000; drag.t = t; const d = -dx * 2.6; now.sim?.turn(d); vel = vel * .6 + clamp(d / h, -3, 3) * .4; now.sim?.tilt(-dy * 1.3); if (now.look.sim === 'object') { near.off = [near.off[0] + dx * S.aspect, near.off[1] - dy]; edge(); } redraw(); },
    drop() { if (drag && performance.now() - drag.t > 90) vel = 0; drag = null; now.sim?.drop?.(); },
  }));
}
