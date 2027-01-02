// Single things in the sky: a sun, a comet, a magnetic star and so on. Each is drawn by a small shader and moved by the rules below.
import { chart } from './chart.js';
import { scene, MAPS, STARS, COPY, FAR_SKY, STEADY } from './scenes.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), near = (a, b, dt, s) => a + (b - a) * (1 - Math.exp(-dt * s));
const lin = s => [1, 3, 5].map(i => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2), four = a => [0, 1, 2, 3].map(i => a?.[i] || 0);

// A block of tiling noise: soft, cells, and a second soft one. Every surface is made from it.
// The graphics card fills it, slice by slice: in Safari the same sums take a script over two seconds.
const SLICE = `uniform sampler2D I;uniform float z;out vec4 o;
vec3 at(int i){return texelFetch(I,ivec2(i%512,i/512),0).xyz;}
float soft(vec3 x,int f,int from){x*=float(f);ivec3 X=ivec3(x);vec3 a=x-vec3(X),u=a*a*a*(a*(a*6.-15.)+10.);float s=0.;for(int k=0;k<8;k++){ivec3 c=ivec3(k&1,k>>1&1,k>>2),q=(X+c)%f;vec3 C=vec3(c),w=mix(1.-u,u,C);s+=w.x*w.y*w.z*dot(at(from+(q.z*f+q.y)*f+q.x),a-C);}return s;}
void main(){vec3 x=vec3(floor(gl_FragCoord.xy),z)/64.,g=x*8.;ivec3 b=ivec3(g);float m=9.;
for(int k=-1;k<2;k++)for(int j=-1;j<2;j++)for(int h=-1;h<2;h++){ivec3 c=b+ivec3(h,j,k),q=(c+8)%8;vec3 d=vec3(c)+at(1918+(q.z*8+q.y)*8+q.x)-g;m=min(m,dot(d,d));}
o=vec4((128.+178.*(soft(x,4,0)+.5*soft(x,9,64)))/255.,max(0.,1.-sqrt(m)),0.,(128.+178.*(soft(x,5,793)+.5*soft(x,10,918)))/255.);}`;
// The same soft noise as a block of arrows that point uphill: what winds are made from. It's finer than the noise itself:
// winds carry things many steps, and every step would make the corners between two dots of a coarse one worse, until edges look sawn.
const SLOPE = SLICE.replace(/void main[^]*/, `float hill(vec3 x){return soft(x,4,0)+.42*soft(x,9,64);}
void main(){vec3 x=vec3(floor(gl_FragCoord.xy),z)/128.;vec3 e=vec3(1./128.,0.,0.);x=fract(x+1.);
vec3 g=vec3(hill(fract(x+e.xyy+1.))-hill(fract(x-e.xyy+1.)),hill(fract(x+e.yxy+1.))-hill(fract(x-e.yxy+1.)),hill(fract(x+e.yyx+1.))-hill(fract(x-e.yyx+1.)))*64.;o=vec4(.5+.5*clamp(g/7.,-1.,1.),1.);}`);
const WINDY = ['giant', 'rings', 'nest', 'earth', 'mars', 'ice', 'volcano', 'rise', 'belt', 'parade', 'mirror', 'crash', 'moons'], PIECES = 16, STRIPS = 10;
async function noise({ gl, P, compile, draw }, source = SLICE, name = 'o_slice', size = 64, kind = gl.RGBA8) {
  const rnd = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6d2b79f5 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296), list = new Float32Array(512 * 5 * 4); let n = 0;
  for (const [f, seed] of [[4, 11], [9, 23], [5, 41], [10, 57]]) { const r = rnd(seed); for (let i = 0; i < f ** 3; i++) { const u = r() * 2 - 1, a = r() * 6.2832, q = Math.sqrt(1 - u * u); list.set([q * Math.cos(a), q * Math.sin(a), u], n++ * 4); } }
  const r = rnd(77); for (let i = 0; i < 512; i++) list.set([r(), r(), r()], n++ * 4);
  await compile({ [name]: source });
  const set = (kind, wrap, how) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, how], [gl.TEXTURE_MAG_FILTER, how], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap], [gl.TEXTURE_WRAP_R, wrap]]) gl.texParameteri(kind, k, v); };
  const I = gl.createTexture(), t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, I); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, 5, 0, gl.RGBA, gl.FLOAT, list); set(gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, 1, kind, size, size, size); set(gl.TEXTURE_3D, gl.REPEAT, gl.LINEAR); gl.bindTexture(gl.TEXTURE_3D, null);
  for (let z = 0; z < size; z++) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z); draw(P[name], { f, w: size, h: size }, { I, z }); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(I); return t;
}

// How far each subject reaches from its middle at size 1, in screen heights, so that all of them can fill the same space.
const SIZE = { crash: .36, pair: .34, belt: .30, mirror: .46, twins: .42, nova: .38, earth: .36, mars: .36, ice: .37, volcano: .37, nest: .46, veil: .5, lava: .375, giant: .36, comet: .34, jet: .55, wormhole: .24, pulsar: .42, waves: .4, sun: .36, ripple: .5, eclipse: .2, lens: .22, rings: .3, disc: .58, reflect: .48, galaxy: .43, wings: .40 };
export async function make(S) {
  const { gl, P, draw, target } = S, blocks = S.blocks ??= {}; // the blocks of noise are made once for a page, however many of these it has
  // The large pictures one sky is done with go to the next: getting new ones from the graphics card would hold up a frame. A few at most, and all are drawn over whole.
  const again = blocks.again ??= []; const take = (w, h) => { const i = again.findIndex(x => x.w === w && x.h === h); return i < 0 ? target(w, h) : again.splice(i, 1)[0]; }, give = x => { if (!x) return; again.push(x); if (again.length > 8) again.shift().free(); };
  await S.compile({ o_stars: STARS, o_copy: COPY, o_behind: FAR_SKY, o_steady: STEADY }); let past = [], many = 0, jit = [0, 0], half = -1, part = 0, own = null, behind = null, behindOf = '', fresh = false, strip = 0, drawn = 0, went = [0, 0, 0, 0];
  let k = {}, map2 = null, kind = {}, time = 0, age = 0, turn = 0, rate = 1, pace = 0, more = 0, more2 = 0, held = 0, there = 0, map = null, down = false, on = false, ev = [], h = [0, 0], at = [0, 0], last = null, back = 0, free = null, whole = false; // whole: it's there at once, without its opening
  const put = (x, y, w = 1) => { ev.push({ x, y, a: 0, w }); if (ev.length > 6) ev.shift(); };
  // What each one does over time (d: how far the mouse went) and when it's clicked.
  const KIND = {
    sun: { open: 3.4, tap: put, step(dt, d) { pace = near(pace, down ? clamp(d[0] / dt * 3, -4, 4) : .05, dt, down ? 14 : 1.2); turn += pace * dt; rate = 3; } },
    pulsar: { open: 2.6, tap() { pace = Math.min(9, pace + 4); }, step(dt, d) { pace = down ? near(pace, clamp(pace + Math.hypot(...d) / dt * .35, 0, 9), dt, 6) : near(pace, 1.5 + Math.min(6, Math.hypot(...d) / dt * 2.2), dt, 1.6); turn += pace * dt; more = near(more, clamp((pace - 1.5) / 7, 0, 1), dt, 3); } },
    disc: { open: 4, tap(x, y) { const c = Math.cos(k.p[0]), r = Math.hypot(x, y / c); if (r > .07 && r < .85) put(r, Math.atan2(y / c, x)); }, step(dt) { rate = near(rate, 3.2 + 7 * held, dt, 4); } },
    ripple: { open: 3, tap: put, step(dt) { rate = near(rate, 1.8 + 5 * held, dt, 4); } },
    veil: { open: 3.2, tap: put, step(dt, d) { more2 += Math.min(.7, Math.hypot(...d) * 16) * (pace = Math.abs(d[0]) > .002 ? Math.sign(d[0]) : pace || 1) * there; more2 *= Math.exp(-dt * .8); more = near(more, clamp(more2, -3.4, 3.4), dt, 6); } },
    wings: { open: 3.4, tap: put, step(dt, d) { pace = near(pace, down ? clamp(d[0] / dt * 1.6, -4, 4) : .05, dt, down ? 14 : 1.2); turn += pace * dt; } },
    reflect: { open: 3, tap: put, step() { rate = 2.2; } },
    jet: { open: 2.8, tap() { rate = 5; held = 1; }, step(dt) { turn += dt * .4; let to = there > .3 && Math.hypot(...h) > .05 ? -Math.atan2(h[1], h[0]) : k.p[0] + .1 * Math.sin(turn); to += Math.round((more - to) / Math.PI) * Math.PI; more2 += ((to - more) * 16 - more2 * 6) * dt; more += more2 * dt; rate = near(rate, 1 + 2.5 * held, dt, 1.5); } },
    rings: { open: 3.4, tap: put, step() { rate = 2.4; } },
    giant: { open: 2.6, tap: put, step(dt, d) { turn += .16 * dt; more2 += Math.min(.7, Math.hypot(...d) * 16) * (pace = Math.abs(d[0]) > .002 ? Math.sign(d[0]) : pace || 1) * there; more2 *= Math.exp(-dt * .8); more = near(more, clamp(more2, -3.4, 3.4), dt, 6); } },
    eclipse: { open: 3, tap: put, step() {} },
    lava: { open: 2.6, tap: put, step(dt) { turn += .12 * dt; } },
    lens: { open: 2.6, tap: put, step() {} },
    aurora: { open: 3, tap: put, step(dt) { rate = near(rate, 1.6 + 4 * held, dt, 2); } },
    nest: { open: 3, tap: put, step() {} },
    earth: { open: 2.6, tap: put, step(dt) { turn += .05 * dt; } },
    mars: { open: 2.6, tap: put, step(dt) { turn += .04 * dt; } },
    ice: { open: 2.6, tap: put, step(dt) { turn += .03 * dt; rate = near(rate, 1 + 2 * held, dt, 3); } },
    volcano: { open: 2.6, tap: put, step(dt) { turn += .04 * dt; } },
    rise: { open: 3, tap: put, step() {} },
    twins: { open: 3, tap: put, step(dt) { pace = near(pace, .07 + .5 * held, dt, 1.5); turn += pace * dt; rate = 2; } },
    nova: { open: 2.8, tap: put, step(dt, d) { pace = near(pace, down ? clamp(d[0] / dt * 1.6, -4, 4) : .03, dt, down ? 14 : 1.2); turn += pace * dt; } },
    belt: { open: 2.8, tap: put, step() {} },
    parade: { open: 2.8, tap: put, step() {} },
    mirror: { open: 3, tap: put, step() {} },
    crash: { open: 2.4, tap: put, step(dt) { rate = near(rate, 1.6 + 4 * held, dt, 2); } },
    moons: { open: 2.6, tap: put, step(dt, d) { turn += .10 * dt; rate = 1.5; more2 += Math.min(.7, Math.hypot(...d) * 16) * (pace = Math.abs(d[0]) > .002 ? Math.sign(d[0]) : pace || 1) * there; more2 *= Math.exp(-dt * .8); more = near(more, clamp(more2, -3.4, 3.4), dt, 6); } },
    pair: { open: 3, tap: put, step(dt) { pace = near(pace, .10 + .5 * held, dt, 1.5); turn += pace * dt; } },
    arches: { open: 3, tap: put, step(dt) { rate = near(rate, 2 + 5 * held, dt, 2); } },
    dawn: { open: 3.4, tap: put, step(dt) { pace = near(pace, .009 + .05 * held, dt, 1.5); turn += pace * dt; } },
    waves: { open: 3, tap: put, step(dt) { pace = near(pace, .9 + 2.6 * held, dt, 1.5); turn -= pace * dt; } },
    galaxy: { open: 3.2, tap: put, step(dt) { pace = near(pace, .05 + .25 * held, dt, 1.5); turn += pace * dt; } },
    links: { open: 2, tap: put, step() {} },
    wormhole: { open: 3, tap: put, step(dt) { turn += dt * .3; } },
    comet: { open: 2.6, step(dt) { turn += dt; const e = (1 - age) ** 2, to = there > .3 ? h : [.07 * Math.sin(turn * .5), .05 * Math.sin(turn * .8)], o = free ||= [.9, .55, 0, 0]; for (const i of [0, 1]) { o[i + 2] += ((to[i] + e * [.5, .3][i] - o[i]) * 7 - o[i + 2] * 3.6) * dt; o[i] += o[i + 2] * dt; } pace = near(pace, clamp(o[2] * .43 - o[3] * .9, -1.6, 1.6), dt, 3); } },
  };
  // Where it sits: x, y from the middle in screen heights, size, tilt.
  const place = () => { const [lift, grow] = k.lift || [0, 1], e = S.risen(k), { at, r } = k.wide ? S.through({ at: [k.at[0] * Math.min(1, S.aspect / 1.6), k.at[1] + lift * e], r: k.zoom * (1 + (grow - 1) * e) }) : S.seat(); return [...at, SIZE[k.scene] && !k.wide ? r / (k.reach || SIZE[k.scene]) : r, k.roll || 0]; };
  const inside = (x, y) => { const V = place(), c = Math.cos(V[3]), s = Math.sin(V[3]), a = ((x - .5) * S.aspect - V[0]) / V[2], b = (.5 - y - V[1]) / V[2]; return [c * a - s * b, s * a + c * b]; };
  return {
    get t() { return time; }, get ev() { return ev; }, get state() { return { age, turn, pace, more, held, rate }; },
    async ready(name) {
      const windy = WINDY.includes(name), code = await scene(name), [N, , Gd] = await Promise.all([blocks.soft ??= noise(S), S.compile({ ['o_' + name]: code, ...(MAPS[name] && { ['m_' + name]: MAPS[name].code }) }), windy ? blocks.slope ??= noise(S, SLOPE, 'o_slope', 128, gl.RGB10_A2) : null]); blocks.N = N; blocks.Gd = Gd || blocks.Gd; // kept with the page, not here: of two that take turns only one may ever have been asked to get ready
      // the blocks have places of their own, away from the flat pictures
      for (const id of ['o_' + name, 'm_' + name, 'o_behind']) if (P[id]) { gl.useProgram(P[id].p); for (const [u, at] of [['N', 6], ['Gd', 7]]) if (P[id].at[u]) gl.uniform1i(P[id].at[u], at); }
    },
    set(name, look) { k = look; past.forEach(give); past = []; drawn = part = 0; half = -1; kind = KIND[name]; k.scene = name; map2 = name === 'links' ? chart(k.p) : null; time = 0; age = turn = pace = more = more2 = held = there = back = 0; rate = 1; ev = []; last = free = null; down = on = whole = fresh = false; h = at = [0, 0]; if (name === 'pulsar') turn = 1.1; },
    grown() { age = 1; whole = fresh = true; strip = 0; }, // fresh: nobody sees it yet, so what's drawn once is drawn a strip a frame, and no frame is slow
    settle() { age = 1; if (k.scene === 'comet') free = [0, 0, 0, 0]; for (let i = 0; i < 20; i++) this.step(1 / 60); age = 1; },
    rest() { map?.free(); [own, behind, ...past].forEach(give); past = []; own = map = behind = null; behindOf = ''; drawn = 0; },
    step(dt) {
      if (!(dt > 0)) return;
      if (back) { back -= dt; age = Math.max(0, age - dt * 4.5); if (back <= 0) back = age = 0; } else age = Math.min(1, age + dt / kind.open);
      h = last && on ? [near(h[0], at[0], dt, 16), near(h[1], at[1], dt, 16)] : [...at]; const d = last && on ? [h[0] - last[0], h[1] - last[1]] : [0, 0]; last = on ? [...h] : null;
      if (MAPS[k.scene]?.once && drawn < PIECES) age = 0; else if (whole) age = 1; there = near(there, on ? 1 : 0, dt, 5); held = near(held, down ? 1 : 0, dt, down ? 3 : 2.4); for (const e of ev) e.a += dt; kind.step(dt, d); ev = ev.filter(e => e.a < 9 || ['disc', 'reflect'].includes(k.scene)); time += dt * rate;
    },
    // soft: how much of its sharpness it gets for now, for one that has to share a frame
    light(to, look, soft = 1) {
      const q = k.fine || 1, w = Math.round(to.w * q * soft), hh = Math.round(to.h * q * soft); if (own?.w !== w || own.h !== hh) { give(own); own = take(w, hh); part = 0; }
      const comet = k.scene === 'comet', V = place(), n = k.seed || 3, touch = new Float32Array(24); ev.forEach((e, i) => touch.set([e.x, e.y, e.a, Math.max(e.w, 1e-3)], i * 4));
      const all = { T: time, V, L: [9, 9, 0, 0], Pl: comet ? [age, pace * .55, held, pace * .5] : [age, turn, held, more], Ms: comet && free ? [free[0], free[1], there, 0] : [h[0], h[1], there, 0], A: lin(k.pal[0]), B: lin(k.pal[1]), C: lin(k.pal[2]), U4: lin(k.pal[4] || k.pal[0]), U5: lin(k.pal[5] || k.pal[0]), Old: lin(k.gas?.[0] || '#ffd9ac'), Blue: lin(k.gas?.[1] || '#72a8ff'), Pink: lin(k.gas?.[2] || '#ff4c80') };
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_3D, blocks.N); if (blocks.Gd) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_3D, blocks.Gd); }
      const rest = { P: four(k.p), Q: four(k.q), S: [n * .137 % 1, n * .311 % 1, n * .577 % 1, n * .7131 % 1], M: [h[0] * there * .6, h[1] * there * .6], D: lin(k.pal[3] || k.pal[0]), Ev: touch, As: S.aspect, ...map2 }, m = MAPS[k.scene];
      // what it's made of, drawn from above, before it's drawn as you see it
      if (m && !(m.once && drawn >= PIECES)) {
        if (map?.w !== m.size[0] || map.h !== m.size[1]) { map?.free(); map = target(...m.size, 1, { mips: true }); half = -1; } const [mw, mh] = m.size, many = S.still || age > .3 ? PIECES : 2;
        // winds on a ball: a strip a frame, two while someone touches it
        for (let i = !m.flat ? 0 : (half < 0 && !fresh) || S.still ? 4 : there > .05 || ev.length ? 2 : 1; i > 0; i--) { half = (half + 1) % 4; went[half] = turn; gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.round(mh * half / 4), mw, Math.ceil(mh / 4)); draw(P['m_' + k.scene], map, { ...all, ...rest, R: m.size }); }
        for (let i = 0; !m.flat && i < (m.once ? many : 1) && drawn < PIECES; i++) { if (m.once) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.round(mh * drawn / PIECES), mw, Math.ceil(mh / PIECES)); drawn++; } else if (half >= 0 && !S.still) { half = 1 - half; gl.enable(gl.SCISSOR_TEST); gl.scissor(0, half * mh / 2, mw, mh / 2); } else half = 0; // one that moves: half of it each frame
          draw(P['m_' + k.scene], map, { ...all, ...rest, ...(m.p && { P: m.p }), R: m.size }); gl.disable(gl.SCISSOR_TEST); }
        gl.disable(gl.SCISSOR_TEST); if (!m.flat) { gl.activeTexture(gl.TEXTURE0); map.mip(); }
      }
      // The heaviest ones move slowly: half of the picture a frame is enough.
      const split = k.halves && age > .5 && !S.still && part; if (split) { part = 3 - part; gl.enable(gl.SCISSOR_TEST); gl.scissor(0, part === 1 ? 0 : hh >> 1, w, (hh >> 1) + 1); } else part = 1;
      if (part === 1) { const n = ++many % 16 + 1, h = b => { let f = 1, r = 0; for (let i = n; i > 0; i = i / b | 0) { f /= b; r += f * (i % b); } return r - .5; }; jit = [h(2), h(3)]; }
      draw(P['o_' + k.scene], own, { ...all, ...rest, R: [w, hh], ...(m && { F: map.tex[0] }), Bend: { disc: .4, reflect: .35, pulsar: 1 }[k.scene] ?? 0, Jit: jit, Fr: many % 64, Go: went });
      const whole = !split || part === 2; gl.disable(gl.SCISSOR_TEST);
      if (whole || !past.length) { // add this frame to the ones before it
        const was = past[0], fits = past[1]?.w === to.w && past[1].h === to.h, next = fits ? past[1] : take(to.w, to.h);
        draw(P.o_steady, next, { I: own.tex[0], K: was ? was.tex[0] : own.tex[0], R: [to.w, to.h], Z: [w, hh], Jit: jit, mixin: was ? q < .8 && age >= 1 ? k.calm || .14 : .35 : 1 }); if (!fits) give(past[1]); past = was ? [next, was] : [next];
      }
      const steady = past[0].tex[0];
      // the far sky, drawn once and kept
      const far = k.far ?? 1, f = (k.sky ?? n) + 1, { width: cw, height: ch } = S.canvas, full = Math.min(1, Math.sqrt(5.4e6 / (cw * ch))), bw = cw * full | 0, bh = ch * full | 0, id = [bw, bh, k.scene, f].join();
      if (far && (behindOf !== id || strip < STRIPS)) {
        if (behindOf !== id) { strip = 0; behindOf = id; if (behind?.w !== bw || behind.h !== bh) { give(behind); behind = take(bw, bh); } }
        if (fresh && !S.still) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.floor(bh * strip / STRIPS), bw, Math.ceil(bh / STRIPS) + 1); strip++; } else strip = STRIPS;
        draw(P.o_behind, behind, { ...all, ...rest, S: [f * .137 % 1, f * .311 % 1, f * .577 % 1, f * .7131 % 1], R: [bw, bh], P: [1, k.band?.[0] ?? f * 1.7 % 3.14, k.band?.[1] ?? .12, 0] }); gl.disable(gl.SCISSOR_TEST); if (strip === STRIPS) fresh = false;
      }
      draw(P.o_copy, to, { I: steady, R: [to.w, to.h], far, ...(far && { J: behind.tex[0], by: [-h[0] * there * .012, -h[1] * there * .012] }) });
      const [count, big] = k.stars || [2200, 5]; if (count) draw(P.o_stars, to, { ...all, I: steady, R: [to.w, to.h], Z: k.spikes || 4, O: [0, 0], Y: [big, 0, 1, 16], seed: f }, count);
    },
    hover(x, y, alone) { at = inside(x, y); on = true; if (alone && k.scene === 'comet') at = [at[0] * .45 + Math.cos(k.p[0]) * .20, at[1] * .45 - Math.sin(k.p[0]) * .20]; }, leave() { on = false; },
    grab() { down = true; }, drop() { down = false; },
    turn(d) { if (!down) turn += d; }, tilt() {},
    tap(x, y) { kind.tap?.(...inside(x, y)); },
  };
}
