// Notes by hand beside the window (components/Hints.astro), with arrows to what they speak of. One goes with a tick once it's been done; then the next may come.
const wait = ms => new Promise(r => setTimeout(r, ms)), NEXT = { swipe: null, app: 'bar', bar: null, dial: null };

export function hints(box, { still }) {
  const notes = Object.fromEntries([...box.querySelectorAll('p')].map(e => [e.dataset.hint, { e, line: box.querySelector(`[data-line=${e.dataset.hint}]`), done: false, on: false }])), tips = box.querySelector('.tips'), put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; e.style[k] = v; } };
  let room = null, ends = {}, on = false, some = new Set(), ready = false;

  // An arrow as a hand draws it: a bent line that isn't quite even, and two strokes for its point.
  function arrow({ line }, [x, y], [X, Y], bend) {
    const dx = X - x, dy = Y - y, long = Math.hypot(dx, dy) || 1, nx = -dy / long * bend, ny = dx / long * bend, a = [x + dx * .3 + nx * .9, y + dy * .3 + ny * .9], b = [x + dx * .72 + nx * 1.1, y + dy * .72 + ny * 1.1], way = Math.atan2(Y - b[1], X - b[0]), tip = (turn, l) => [X - Math.cos(way + turn) * l, Y - Math.sin(way + turn) * l].map(v => v.toFixed(1)).join(' ');
    const bow = `M${x.toFixed(1)} ${y.toFixed(1)}C${[...a, ...b, X, Y].map(v => v.toFixed(1)).join(' ')}`, point = `M${tip(.55, 13)}L${X.toFixed(1)} ${Y.toFixed(1)}L${tip(-.42, 14.5)}`; [...line.children].forEach((e, i) => e.setAttribute('d', i % 2 ? point : bow)); // (each twice: a dark one under it, so that it shows on a bright sky. A shadow would be drawn again with every frame of a swipe.)
  }
  function place() {
    if (!room) return; const { flat, window: [l, t, r, b], left, right, top } = room;
    for (const [name, n] of Object.entries(notes)) {
      const { e } = n, w = e.offsetWidth, h = e.offsetHeight; let x, y, to = ends[name], from, bend = 16; n.there = !!to && !(flat && name !== 'swipe'); if (!n.there) continue;
      if (flat) { x = Math.max(left, l + (r - l) * .2); y = top; from = [x - 7, y + h * .6]; to = [l + (r - l) * .1, t + 26]; bend = 12; }
      else if (name === 'dial') { x = right - w; y = to[1] - h - 34; from = [x + w * .3, y + h + 6]; bend = 12; }
      else { x = Math.max(left, l - 40 - w); y = name === 'swipe' ? Math.min(b - h - 8, to[1] - h * .4) : Math.max(t, to[1] - h - 4); from = name === 'swipe' ? [x + w - 26, y + 24] : [x + w * .62, y + h + 5]; to = [l + 11, to[1]]; bend = name === 'swipe' ? -13 : 15; }
      put(e, 'transform', `translate(${Math.round(x)}px,${Math.round(y)}px) rotate(${name === 'dial' ? 2 : -2.5}deg)`); arrow(n, from, to, bend);
    }
    show();
  }
  const show = () => { for (const [name, n] of Object.entries(notes)) { const yes = on && ready && n.there && !n.done && (some.has(name) || name !== 'bar'); if (yes === n.on) continue; n.on = yes; n.e.classList.toggle('on', yes); n.line.classList.toggle('on', yes); } };
  // The letters come first, and the notes only when somebody has had a moment to look.
  let due = 0; async function begin() { if (ready || due) return; due = 1; await Promise.all([document.fonts.load('22px Mynerve'), wait(still ? 0 : 700)]).catch(() => {}); ready = true; place(); }
  return {
    /** window: its edges. left, right: how far the notes may go. top: where the one over the window stands on a narrow screen. */ lay(where) { room = where; place(); },
    /** Where each points to: { name: [x, y] }, or none when it isn't there. */ aim(at) { ends = { ...ends, ...at }; place(); },
    show(yes) { if (yes !== on) { on = yes; if (yes) begin(); show(); } }, /** The fingertips go along with the fingers. */ turn(by) { tips?.classList.add('led'); if (tips) tips.style.translate = `${Math.max(-1, Math.min(1, -by)) * 15}px`; }, let() { if (tips) { tips.style.translate = ''; tips.classList.remove('led'); } },
    async done(name) { const n = notes[name]; if (n.done) return; n.done = true; const was = n.on; if (was) { n.e.classList.add('did'); n.line.classList.remove('on'); await wait(1300); } n.on = false; n.e.classList.remove('on'); n.line.classList.remove('on'); if (NEXT[name]) { await wait(500); some.add(NEXT[name]); place(); } },
  };
}
