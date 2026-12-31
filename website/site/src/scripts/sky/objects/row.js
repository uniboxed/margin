// One world after another, for a page that scrolls. All are balls of one size, in one place, under one sun, so only the ground differs.
// The ball rolls with the page, and the next world comes up out of its night: it's never seen to change.
// When somebody scrolls fast it only rolls, and changes once: straight from the world that's here to the one where they stop.
// A simulation like the others, made of two that take turns: the world that's here, and the one after it.
import { make as thing } from './objects.js';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
// edge: how far the new ground (B) has come round, along the way the ball rolls. It has no line: the dark parts of the old ground go first.
const TURN = `uniform sampler2D A,B;uniform vec4 V;uniform vec2 R;uniform float edge;out vec4 o;
void main(){vec2 u=gl_FragCoord.xy/R,p=((u-.5)*vec2(R.x/R.y,1.)-V.xy)/V.z;float c=cos(V.w),s=sin(V.w);p=vec2(c*p.x-s*p.y,s*p.x+c*p.y);
vec3 a=textureLod(A,u,0.).rgb,b=textureLod(B,u,0.).rgb;float l=dot(a,vec3(.3,.6,.1)),q=.35*l/(1.+l)-p.x/sqrt(max(1.-p.y*p.y,.08));
o=vec4(mix(b,a,smoothstep(edge-.6,edge+.6,q)),1.);}`;

export async function make(S) {
  const { draw, target } = S, two = [await thing(S), await thing(S)], spare = await thing(S), holds = [null, null]; await S.compile({ o_turn: TURN });
  let list = [], ready = new Set(), pos = 0, want = 0, both = null, hand = null, moving = 0, roll = 0, turns = 0, asked = 0, speed = 0, hurry = false, follow = 0, spin = 0;
  const slot = n => holds.indexOf(n), each = f => two.forEach((t, i) => holds[i] !== null && f(t, i)), near = (a, b, dt, s) => a + (b - a) * (1 - Math.exp(-dt * s));
  const WAY = -1.9, IDLE = -.1, EDGE = .12; // WAY: how far the ball rolls from one world to the next. IDLE: how fast while nobody scrolls, against its own way of turning. EDGE: how near to its place a world is there alone
  const hold = (n, beside) => { if (n < 0 || n >= list.length || slot(n) >= 0 || !ready.has(list[n].preset)) return; const i = +(holds[0] === beside), t = two[i]; holds[i] = n; t.set(list[n].preset, list[n]); t.turn(roll); if (hand) t.hover(...hand, true); t.settle(); };
  const change = f => clamp((f - EDGE) / (1 - 2 * EDGE)), here = () => Math.min(Math.floor(pos), list.length - 1);
  // The world that's here (n) moves to the place just before the one to go to, so there's a single change to make. The others are dealt again, with no two of a kind side by side.
  const skip = (n, to) => { const way = Math.sign(to - n), m = to - way, i = slot(n), mine = list[n], rest = list.filter(k => k !== mine); let least = 99, best = null;
    for (let t = 0; t < 40 && least; t++) { for (let a = rest.length - 1; a > 0; a--) { const b = Math.random() * (a + 1) | 0; [rest[a], rest[b]] = [rest[b], rest[a]]; } const l = [...rest.slice(0, m), mine, ...rest.slice(m)], bad = l.filter((k, a) => a && k.name === l[a - 1].name).length + (ready.has(l[to].preset) ? 0 : 9); if (bad < least) { least = bad; best = l; } }
    list = best; holds.fill(null); holds[i] = m; pos = m + way * EDGE; if (both) both.of = -1; };
  return {
    // How far along the row: 0 is the first world, 1 the second. The page sets it.
    get at() { return pos; }, go(to) { want = clamp(to, 0, list.length - 1); }, get calm() { return !moving; }, get world() { return list[Math.round(pos)]; }, get mix() { const n = here(); return [list[n], list[n + 1], change(pos - n)]; },
    async ready() {}, busy: () => false,
    async set(preset, look) { list = [...look.row]; ready = new Set(); holds.fill(null); pos = want = roll = asked = speed = follow = spin = 0; hurry = false; await two[0].ready(list[0].preset); ready.add(list[0].preset); hold(0);
      // The others follow while the first is being looked at. Each is drawn once, very small: a graphics card only finishes a program when it's first used.
      const mine = ready; (async () => { for (const k of look.row) if (!ready.has(k.preset)) { await spare.ready(k.preset); if (ready !== mine) return; await new Promise(r => setTimeout(r, 60)); spare.set(k.preset, k); spare.settle(); const small = target(64, 40, 1, { mips: true }); spare.light(small); small.free(); spare.rest(); ready.add(k.preset); } })(); },
    settle() { each(t => t.settle()); }, rest() { each(t => t.rest()); both?.forEach(t => t.free()); both = null; holds.fill(null); },
    step(dt) {
      if (!(dt > 0)) return; const last = follow; follow = near(follow, want, dt, 9); const now = clamp((want - asked) / dt, -5, 5); speed = near(speed, now, dt, Math.abs(now) > Math.abs(speed) ? 60 : 12); asked = want; hurry = Math.abs(speed) > (hurry ? .9 : 1.3);
      const n = Math.round(pos), to = Math.round(want), alone = Math.abs(pos - n) <= EDGE + 1e-6; if (alone && !hurry && Math.abs(to - n) > 1) skip(n, to);
      let d = clamp((want - pos) * (1 - Math.exp(-dt * 9)), -1.9 * dt, 1.9 * dt); if (Math.abs(want - pos) < 4e-4) d = want - pos; const next = pos + d;
      if (alone && hurry || !ready.has(list[clamp(d > 0 ? Math.ceil(next) : Math.floor(next), 0, list.length - 1)].preset)) d = 0; // somebody's in a hurry, or the next one isn't ready: wait
      pos += d; const f = clamp((follow - last) / dt, -2.4, 2.4), v = d / dt; spin = near(spin, Math.abs(v) > Math.abs(f) ? v : f, dt, 14); const turn = (spin * WAY + IDLE) * dt; roll += turn;
      moving = Math.abs(d) > 2e-4 || Math.abs(spin) > .012 ? .25 : Math.max(0, moving - dt); const m = here(); hold(m, m + 1); hold(m + 1, m); each(t => { t.turn(turn); t.step(dt); });
    },
    light(to) {
      // Two worlds are drawn during a change, so while the page moves each is a little softer, which nobody can see. Once it stands still they're sharp and take turns, a frame each.
      const n = here(), x = change(pos - n), one = (i, on) => two[slot(i)].light(on, null, moving ? .7 : 1);
      if (x <= 0 || x >= 1 || slot(n + 1) < 0) return one(x >= 1 && slot(n + 1) >= 0 ? n + 1 : n, to);
      const fresh = both?.[0].w !== to.w || both[0].h !== to.h || both.of !== n; if (both?.[0].w !== to.w || both[0].h !== to.h) { both?.forEach(t => t.free()); both = [target(to.w, to.h), target(to.w, to.h)]; }
      both.of = n; for (const i of [0, 1]) if (moving || fresh || S.still || turns % 2 === i) one(n + i, both[i]); turns++; const k = list[n], { at, r } = S.seat();
      draw(S.P.o_turn, to, { A: both[0].tex[0], B: both[1].tex[0], R: [to.w, to.h], V: [...at, r, k.roll || 0], edge: -1.6 + 3.55 * x });
    },
    hover(x, y, alone) { hand = [x, y]; each(t => t.hover(x, y, alone)); }, leave() { each(t => t.leave()); }, grab() { each(t => t.grab()); }, drop() { each(t => t.drop()); },
    turn(d) { roll += d; each(t => t.turn(d)); }, tilt() {}, tap(x, y) { two[slot(Math.round(pos))]?.tap(x, y); },
  };
}
