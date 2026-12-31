// The first screen: the window taken apart into what it's made of. Margin's own part lies at the bottom, the browser's page over it, an app highest.
// Now and then only Margin's part changes, and the other two move to their new places in it. Scrolling (scripts/home.js) lays them down and turns the
// window to face you, until it's the window itself: then Margin takes over (scripts/show.js) and nobody sees the change.
// Every layer has a transform of its own, made from the same numbers: nothing depends on how a browser puts a shared space together.
import spots from '../data/layers.json';
const IDS = Object.keys(spots.wide), RAD = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, clamp = x => Math.min(1, Math.max(0, x));
// tilt: back, round. lift: how high each lies, in the window's own pixels: Margin, the page, the app. far: how far away the eye is.
const WIDE = { tilt: [52, -33], lift: [-190, 60, 330], far: 6000 }, PHONE = { tilt: [50, -30], lift: [-190, 60, 250], far: 4200 };
// Where a line starts on its layer: which layer, how far across and down it.
const FROM = { side: [[1, .03, .02], [2, .97, .98], [0, .012, .62]], tall: [[1, .03, .02], [2, .97, .3], [0, .012, .72]], phone: [[1, .95, .03], [2, .05, .05], [0, .02, .62]] };

export function layers(box, tags, { still }) {
  const $ = s => [...box.querySelectorAll(s)], plate = $('.plate')[0], pictures = $('.plate img'), drops = $('.drop'), over = $('.over')[0], host = $('.sheets')[0], names = [...tags.querySelectorAll('p')], lines = [...tags.querySelectorAll('g')];
  if (!host.shadowRoot) { const t = host.querySelector('template'); host.attachShadow({ mode: 'open' }).append(t.content); t.remove(); } // (a browser that doesn't know a root written in the page)
  const sheets = [...host.shadowRoot.querySelectorAll('.page')], put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; e.style[k] = v; } };
  let w = 1240, h = 800, how = WIDE, places = spots.wide, at = 0, turning = null, now = null, ends = [], mode = 'side', spare = 1; // now: where the page and the app are, also on their way
  const rect = i => places[IDS[i]].map(r => [...r]);

  // Where a point of a layer is on the window's plane, from its middle, g of the way down.
  function seen(x, y, z, g = 0) {
    const [a, b] = how.tilt.map(d => d * RAD * (1 - g)), X = x - w / 2, Y = y - h / 2, u = X * Math.cos(b) - Y * Math.sin(b), v = X * Math.sin(b) + Y * Math.cos(b), Z = z * (1 - g), near = how.far / (how.far - (v * Math.sin(a) + Z * Math.cos(a)));
    return [u * near, (v * Math.cos(a) - Z * Math.sin(a)) * near];
  }
  const layer = i => i ? now[i - 1] : [0, 0, w, h], point = ([i, x, y], g) => { const r = layer(i); return seen(r[0] + r[2] * x, r[1] + r[3] * y, how.lift[i], g); };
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
  /** The next moment of a change of theme. Whether one is under way. */
  function step(dt) {
    if (!turning) return false; const t = turning.t = Math.min(1, turning.t + dt * turning.quick / .75), k = 1 - (1 - t) ** 3; now = turning.from.map((r, i) => r.map((v, j) => mix(v, turning.to[i][j], k)));
    // (the new one comes over the old one, and only then the old one goes: the sky never shines through)
    pictures.forEach((p, i) => { put(p, 'opacity', i === at ? Math.max(.004, clamp(t / .55)) : i === turning.was ? 1 - clamp((t - .5) / .5) : 0); put(p, 'zIndex', i === at ? 1 : 0); }); if (t === 1) { turning = null; settle(); } return true;
  }

  // ---- Laid out.
  /** size: the window's own. */
  function measure(W, width, height, tall) { const phone = width < 900; w = width; h = height; how = phone ? PHONE : WIDE; places = phone ? spots.phone : spots.wide; mode = phone ? 'phone' : tall ? 'tall' : 'side'; tags.className = 'tags ' + mode; now = rect(at); turning = null; settle(); }
  /** Where the names stand, once it's known where the window is: x, y its middle, k its size. room: [left, top, right, bottom], what they may fill. */
  function name({ x, y, k }, [left, top, right, bottom]) {
    ends = names.map((e, i) => {
      const [a, b] = point(FROM[mode][i], 0), px = x + a * k, py = y + b * k, W = e.offsetWidth, H = e.offsetHeight, first = e.firstElementChild.offsetHeight / 2; let X, Y, end;
      if (mode === 'side') { const out = i === 1 ? 1 : -1, gap = Math.min(92, Math.max(34, out > 0 ? right - px - W - 14 : px - left - W - 14)); X = out > 0 ? Math.min(px + gap + 14, right - W) : Math.max(px - gap - 14 - W, left); Y = py - first; end = [out > 0 ? X - 14 : X + W + 14, py]; }
      else { const below = i === 2, phone = mode === 'phone'; Y = below ? Math.min(bottom - H, py + (phone ? 64 : 90)) : phone ? top : Math.max(top, py - H - 70); X = below ? left : phone ? (i ? left : right - W) : Math.min(right - W, Math.max(left, i ? px - W + 40 : px - 12)); end = [Math.min(X + W - 6, Math.max(X + 6, px)), below ? Y - 8 : Y + H + 8]; }
      put(e, 'transform', `translate(${Math.round(X)}px,${Math.round(Y)}px)`); return end;
    });
  }
  /** g: 0 apart, 1 the window as it is. pose: where its middle is, and its size. shown: how much of the names is there. */
  function draw(g, { x, y, k }, shown) {
    const lie = z => g >= 1 ? 'none' : `perspective(${how.far}px) rotateX(${how.tilt[0] * (1 - g)}deg) rotateZ(${how.tilt[1] * (1 - g)}deg) translateZ(${z * (1 - g)}px)`, last = clamp((g - .8) / .15), flat = clamp((g - .95) / .05);
    put(plate, 'transform', lie(how.lift[0])); put(over, 'opacity', last); put(over, 'transform', lie(how.lift[0]));
    now.forEach(([l, t, W, H, r], i) => { const e = sheets[i], d = drops[i], to = { left: l + 'px', top: t + 'px', width: W + 'px', height: H + 'px', borderRadius: r * (1 - flat) + 'px' }; for (const k in to) { put(e, k, to[k]); put(d, k, to[k]); } put(e, 'transformOrigin', `${w / 2 - l}px ${h / 2 - t}px`); put(e, 'transform', lie(how.lift[i + 1])); put(d, 'opacity', 1 - clamp(g * 1.25)); });
    put(tags, 'opacity', shown); if (shown > 0 && ends.length) lines.forEach((e, i) => { const [a, b] = point(FROM[mode][i], g), px = x + a * k, py = y + b * k, [q, r] = ends[i], d = `M${px.toFixed(1)},${py.toFixed(1)}L${q.toFixed(1)},${r.toFixed(1)}`; if (e.was !== d) { e.was = d; e.firstElementChild.setAttribute('d', d); e.lastElementChild.setAttribute('cx', px); e.lastElementChild.setAttribute('cy', py); } });
  }
  now = rect(0);
  return { measure, extent, name, draw, step, turn, home, set, warm, ids: IDS, get theme() { return IDS[at]; }, get turning() { return !!turning; }, /** Whether it's out of sight, under Margin itself. */ hide(on) { put(host, 'visibility', on ? 'hidden' : ''); } };
}
