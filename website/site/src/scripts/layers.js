// The first screen: the window taken apart into what it's made of. Margin's own part lies at the bottom, the browser's page over it, an app highest.
// Now and then only Margin's part changes, and the other two move to their new places in it. Scrolling (scripts/home.js) lays them down and turns the
// window to face you, until it's the window itself: then Margin takes over (scripts/show.js) and nobody sees the change.
// Until then it leans a little after the pointer, and can be turned by a drag, within limits: let go, it comes back by itself.
// Every layer has a matrix of its own, and the names' lines start at points worked out with the same ones: they stay where they belong, however it lies.
import spots from '../data/layers.json';
const IDS = Object.keys(spots.wide), RAD = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, clamp = x => Math.min(1, Math.max(0, x));
// tilt: back, round. lift: how high each lies, in the window's own pixels: Margin, the page, the app. far: how far away the eye is.
const WIDE = { tilt: [51, -26], lift: [-140, 55, 195], far: 6000 }, PHONE = { tilt: [50, -28], lift: [-170, 50, 200], far: 4200 };
// How far it leans after the pointer, and how far a drag turns it, in degrees: back or up, and round.
const LEAN = [3.2, 4.2], TURN = [11, 24];
const EDGE = 20; // how close the names may come to the screen's sides
// Where a line starts on its layer: which layer, how far across and down it.
const FROM = { side: [[1, .03, .02], [2, .97, .98], [0, .012, .62]], tall: [[1, .03, .02], [2, .97, .3], [0, .012, .72]], phone: [[1, .95, .03], [2, .05, .05], [0, .02, .62]] };

export function layers(box, tags, { still }) {
  const $ = s => [...box.querySelectorAll(s)], plate = $('.plate')[0], pictures = $('.plate img'), drops = $('.drop'), over = $('.over')[0], host = $('.sheets')[0], names = [...tags.querySelectorAll('p')], lines = [...tags.querySelectorAll('g')];
  if (!host.shadowRoot) { const t = host.querySelector('template'); host.attachShadow({ mode: 'open' }).append(t.content); t.remove(); } // (a browser that doesn't know a root written in the page)
  const sheets = [...host.shadowRoot.querySelectorAll('.page')], put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; e.style[k] = v; } };
  let w = 1240, h = 800, how = WIDE, places = spots.wide, at = 0, turning = null, now = null, ends = [], mode = 'side', spare = 1; // now: where the page and the app are, also on their way
  const rect = i => places[IDS[i]].map(r => [...r]);

  // ---- How it lies. lean: after the pointer, up and across. turned: by a drag, back and round. Each has where it is, how fast it goes and where it should be.
  const lean = [0, 1].map(() => ({ at: 0, v: 0, to: 0 })), spun = [0, 1].map(() => ({ at: 0, v: 0, to: 0 })); let hand = null, set3 = null, by = -1, moves = false;
  const times = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j])), on = (A, [x, y, z]) => A.map(r => r[0] * x + r[1] * y + r[2] * z);
  const X = d => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[1, 0, 0], [0, c, -s], [0, s, c]]; }, Y = d => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; }, Z = d => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
  // g of the way down: the same turn for every layer, round the middle of the lowest one, so the higher a layer lies, the further it goes.
  function lies(g) {
    if (set3 && by === g) return set3; by = g; const f = 1 - g, L = times(X(-lean[1].at * f), Y(lean[0].at * f)), R = times(X((how.tilt[0] + spun[0].at) * f), Z((how.tilt[1] + spun[1].at) * f)), foot = on(R, [0, 0, how.lift[0] * f]), was = on(L, foot);
    return set3 = { R: times(L, R), T: foot.map((v, i) => v - was[i]), f };
  }
  // Where a point of a layer is on the window's plane, from its middle, g of the way down.
  function seen(x, y, z, g = 0) { const { R, T, f } = lies(g), [a, b, c] = on(R, [x - w / 2, y - h / 2, z * f]).map((v, i) => v + T[i]), near = how.far / (how.far - c); return [a * near, b * near]; }
  const layer = i => i ? now[i - 1] : [0, 0, w, h], point = ([i, x, y], g, r = layer(i)) => { return seen(r[0] + r[2] * x, r[1] + r[3] * y, how.lift[i], g); };
  /** What they take up together in any theme, on the window's plane: left, top, right, bottom. */
  function extent() { const p = []; for (const r of [[0, 0, w, h, 0, 0], ...IDS.flatMap((_, t) => rect(t).map((r, i) => [...r, i + 1]))]) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) p.push(seen(r[0] + r[2] * x, r[1] + r[3] * y, how.lift[r[5]])); return [0, 1].map(i => Math.min(...p.map(q => q[i]))).concat([0, 1].map(i => Math.max(...p.map(q => q[i])))); }

  // ---- The themes. Every picture is there before its turn.
  const loaded = pictures.map((p, i) => !i); let asked = false;
  function warm() { if (asked) return; asked = true; pictures.forEach(async (p, i) => { if (!i) return; for (const s of p.parentNode.querySelectorAll('source')) s.srcset = s.dataset.srcset; p.src = p.parentNode.lastElementChild.previousElementSibling.dataset.srcset; await p.decode().then(() => { loaded[i] = true; if (!turning) settle(); }, () => {}); }); }
  // (the next one lies there already, too faint to see: the first time a picture is drawn takes a moment, and that one shouldn't be in a change)
  const settle = () => { const next = (at + 1) % IDS.length; pictures.forEach((p, i) => { put(p, 'opacity', i === at ? 1 : i === next && loaded[i] ? .004 : 0); put(p, 'zIndex', i === at ? 1 : 0); }); const src = pictures[at].currentSrc || pictures[at].src; if (over.src !== src) over.src = src; };
  function set(id) { const i = IDS.indexOf(id); at = Math.max(0, i); turning = null; now = rect(at); settle(); }
  function turn(to = (at + 1) % IDS.length, quick = 1) { if (turning || !loaded[to]) return false; turning = { t: 0, from: now, to: rect(to), was: at, quick }; at = to; return true; }
  /** Back to the first one, which is the theme the live window starts in: soon, as somebody scrolls. */
  const home = () => { if (turning) turning.quick = 2.4; else if (at) turn(0, 2.4); };
  // The next moment of its leaning and turning: springs, so nothing jumps, whatever happens to it. While a hand has it, it goes where the hand goes.
  function sway(dt) {
    moves = false; for (const [k, s] of [...lean, ...spun].entries()) { const own = k > 1, W = own ? hand ? 30 : 6.5 : 7, D = own && !hand ? 1.7 : 2; for (let i = 0; i < 4; i++) { s.v += ((s.to - s.at) * W * W - s.v * D * W) * dt / 4; s.at += s.v * dt / 4; } if (Math.abs(s.to - s.at) < .004 && Math.abs(s.v) < .03) s.at = s.to, s.v = 0; else moves = true; }
    if (moves || by >= 0) by = -1; return moves;
  }
  /** The next moment of whatever goes on: it leaning (only while it's apart), and a change of theme. Whether something does. */
  function step(dt, apart) { const leans = apart && !still && sway(dt); return change(dt) || leans; }
  function change(dt) {
    if (!turning) return false; const t = turning.t = Math.min(1, turning.t + dt * turning.quick / .75), k = 1 - (1 - t) ** 3; now = turning.from.map((r, i) => r.map((v, j) => mix(v, turning.to[i][j], k)));
    // (the new one comes over the old one, and only then the old one goes: the sky never shines through)
    pictures.forEach((p, i) => { put(p, 'opacity', i === at ? Math.max(.004, clamp(t / .55)) : i === turning.was ? 1 - clamp((t - .5) / .5) : 0); put(p, 'zIndex', i === at ? 1 : 0); }); if (t === 1) { turning = null; settle(); } return true;
  }

  // ---- Laid out.
  /** size: the window's own. */
  function measure(W, width, height, tall) { const phone = width < 900; w = width; h = height; how = phone ? PHONE : WIDE; places = phone ? spots.phone : spots.wide; mode = phone ? 'phone' : tall ? 'tall' : 'side'; tags.className = 'tags ' + mode; now = rect(at); turning = null; settle(); }
  /** The first screen: as large as it goes, all of it in sight and with room for the names, between top and bottom. aside: what stays free at the sides. Its middle, x and y, its size and its upper end. */
  function fit(W, top, bottom, aside) {
    const [x0, y0, x1, y1] = extent(), side = mode === 'side', dots = side ? FROM.side.map(d => IDS.map((_, t) => point(d, 0, d[0] ? rect(t)[d[0] - 1] : undefined)[0])) : [], need = names.map(e => e.offsetWidth + EDGE + 52); let k = (bottom - top) / (y1 - y0), low, high;
    for (;; k *= .996) { low = aside - x0 * k; high = W - aside - x1 * k; if (side) { low = Math.max(low, need[0] - Math.min(...dots[0]) * k, need[2] - Math.min(...dots[2]) * k); high = Math.min(high, W - need[1] - Math.max(...dots[1]) * k); } if (low <= high || k < .1) break; }
    const x = Math.min(high, Math.max(low, W / 2 - (x0 + x1) / 2 * k)), y = (top + bottom - (y0 + y1) * k) / 2; return { x, y, k, top: y + y0 * k, room: [x + x0 * k, y + y0 * k, x + x1 * k, y + y1 * k] };
  }
  /** Where the names stand, once it's known where the window is: x, y its middle, k its size. room: [left, top, right, bottom], what they may fill. */
  let stands = null; function name(pose, room) { stands = { pose, room, size: names.map(e => [e.offsetWidth, e.offsetHeight, e.firstElementChild.offsetHeight / 2]) }; stand(); }
  // (They go along with their layers, upright, and never out of the screen.)
  function stand() {
    const { pose: { x, y, k }, room: [left, top, right, bottom], size } = stands, first = rect(0), n = moves ? v => v.toFixed(2) : Math.round;
    ends = names.map((e, i) => {
      const at = FROM[mode][i], [a, b] = point(at, 0, at[0] ? first[at[0] - 1] : undefined), px = x + a * k, py = y + b * k, [W, H, mid] = size[i]; let X, Y, end;
      if (mode === 'side') { const out = i === 1 ? 1 : -1, gap = Math.min(92, Math.max(24, out > 0 ? right - px - W - 14 : px - left - W - 14)); X = out > 0 ? Math.min(px + gap + 14, right - W) : Math.max(px - gap - 14 - W, left); Y = Math.min(bottom - H, py - mid); end = [out > 0 ? X - 14 : X + W + 14, Y + mid]; }
      else { const below = i === 2, phone = mode === 'phone'; Y = below ? Math.min(bottom - H, py + (phone ? 64 : 90)) : phone ? top : Math.max(top, py - H - 70); X = below ? left : phone ? (i ? left : right - W) : Math.min(right - W, Math.max(left, i ? px - W + 40 : px - 12)); end = [Math.min(X + W - 6, Math.max(X + 6, px)), below ? Y - 8 : Y + H + 8]; }
      put(e, 'transform', `translate(${n(X)}px,${n(Y)}px)`); return end;
    });
  }
  /** g: 0 apart, 1 the window as it is. pose: where its middle is, and its size. shown: how much of the names is there. down: how far it has gone down out of sight, and they with it. */
  function draw(g, { x, y, k }, shown, down = 0) {
    const { R, T, f } = lies(g), n = v => +v.toFixed(6), lie = z => { if (g >= 1) return 'none'; const [a, b, c] = on(R, [0, 0, z * f]).map((v, i) => v + T[i]); return `perspective(${how.far}px) matrix3d(${[R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, a, b, c, 1].map(n)})`; }, last = clamp((g - .8) / .15), flat = clamp((g - .95) / .05);
    put(plate, 'transform', lie(how.lift[0])); put(over, 'opacity', last); put(over, 'transform', lie(how.lift[0]));
    now.forEach(([l, t, W, H, r], i) => { const e = sheets[i], d = drops[i], to = { left: l + 'px', top: t + 'px', width: W + 'px', height: H + 'px', borderRadius: r * (1 - flat) + 'px' }; for (const k in to) { put(e, k, to[k]); put(d, k, to[k]); } put(e, 'transformOrigin', `${w / 2 - l}px ${h / 2 - t}px`); put(e, 'transform', lie(how.lift[i + 1])); put(d, 'opacity', 1 - clamp(g * 1.25)); });
    put(tags, 'opacity', shown); put(tags, 'visibility', shown > 0 ? '' : 'hidden'); put(tags, 'translate', down ? `0 ${down}px` : ''); if (shown > 0 && stands) stand(); if (shown > 0 && ends.length) lines.forEach((e, i) => { const [a, b] = point(FROM[mode][i], g), px = x + a * k, py = y + b * k, [q, r] = ends[i], d = `M${px.toFixed(1)},${py.toFixed(1)}L${q.toFixed(1)},${r.toFixed(1)}`; if (e.was !== d) { e.was = d; for (const p of e.children) if (p.localName === 'path') p.setAttribute('d', d); e.lastElementChild.setAttribute('cx', px); e.lastElementChild.setAttribute('cy', py); } });
  }
  now = rect(0);
  const soft = (v, most) => most * Math.tanh(v / most), hard = (v, most) => most * Math.atanh(Math.max(-.99, Math.min(.99, v / most)));
  return { measure, extent, fit, name, draw, step, turn, home, set, warm,
    /** The pointer is there: -1 to 1 across and down the screen. */ lean(x, y) { lean[0].to = x * LEAN[1]; lean[1].to = y * LEAN[0]; },
    /** A hand takes it, turns it by so many pixels, and lets it go. */ grab() { hand = spun.map((s, i) => hard(s.at, TURN[i])); }, pull(x, y) { if (hand) { spun[0].to = soft(hand[0] - y * .07, TURN[0]); spun[1].to = soft(hand[1] - x * .11, TURN[1]); } }, let() { hand = null; for (const s of spun) s.to = 0; }, get held() { return !!hand; },
    ids: IDS, get theme() { return IDS[at]; }, get turning() { return !!turning; }, /** Whether it's out of sight, under Margin itself. */ hide(on) { put(host, 'visibility', on ? 'hidden' : ''); } };
}
