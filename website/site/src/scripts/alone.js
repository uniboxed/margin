// The sky on its own. At the top of the page, scrolling up further takes away the browser, then the words, then the menu.
// What is left is the whole sky, to play with: move, drag, click, and scroll to zoom. Scrolling back down brings the page back.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const STOPS = [0, .5, 1]; // the page, the words alone, the sky alone

export function alone(s, { still, at, wake }) {
  const canvas = s.canvas, box = document.querySelector('.alone'), rest = [document.querySelector('header'), document.querySelector('main')];
  const touch = matchMedia('(pointer:coarse)').matches; let now = 0, want = 0, speed = 0, all = false, timer = 0;
  const to = x => { want = clamp(x); if (still) now = want; wake(); if (still) s.fresh(); };
  const back = () => { if (!want) return; if (s.close > 1) s.zoom(.5, .5, 1e-3); to(0); };
  const stop = by => { const i = STOPS.findLastIndex(x => x <= want + .01); to(STOPS[clamp(i + by, 0, 2)]); };
  // Let go halfway and it goes on to the next stop, the way it was going. On the way down that is the whole page, at once.
  const settle = from => { const d = want - from; to(d > .04 ? STOPS.find(x => x >= want - .04) : d < -.04 ? 0 : STOPS.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a)); };
  const zoom = (x, y, by) => s.zoom(x / innerWidth, y / innerHeight, by);

  // Pinching out goes on past the whole sky, back to the page. If the browser itself has magnified the page, the pinch is the browser's, to undo that.
  let past = 0; const magnified = () => (window.visualViewport?.scale || 1) > 1.01;
  const pinch = (x, y, by) => { if (by < 1 && s.close <= 1.02) { if ((past -= Math.log(by)) > .4) { past = 0; back(); } } else { past = 0; zoom(x, y, by); } };

  function whole(on) { // the sky has the screen to itself
    all = on; document.body.classList.toggle('free', on); rest.forEach(e => { e.inert = on; }); box.inert = !on; }

  // One push of the wheel or trackpad does one thing: it moves the page, or takes things away, or zooms. Its last glide never starts the next.
  // But pushes that follow each other without a pause are new pushes (the glide only ever fades), and one that has nothing left to do
  // goes on to the next thing on the way out after a while. So scrolling down always gets back to the page.
  let top = -1e4, last = 0, size = 0, low = 0, began = 0, grip = 'page', from = 0, spare = 0; const wide = () => s.close <= 1.02;
  const wheel = e => {
    const t = e.timeStamp || performance.now(), d = e.deltaY * (e.deltaMode ? 24 : 1), big = Math.abs(d), rested = t - last; let fresh = rested > 140; last = t; size = fresh ? big : size * .7 + big * .3;
    if (e.ctrlKey) { if ((all || want) && !magnified()) { e.preventDefault(); if (all) pinch(e.clientX, e.clientY, Math.exp(-clamp(d, -60, 60) * .012)); } return; }
    if (!fresh) { low = Math.min(low, size); fresh = t - began > 250 && size > low * 1.6 + 3; }
    if (fresh) { began = t; low = size; spare = 0; from = want; grip = !want && d > 0 ? 'page' : want || now > .01 ? (want === 1 && now > .97 && (d < 0 || !wide()) ? 'zoom' : 'away') : at() <= 0 && d < 0 && t - top > 450 && rested > 350 ? /* a real pause at the top first */ 'away' : 'page'; }
    else if (d > 0 && (grip === 'zoom' ? wide() : grip === 'away' && !want)) { if ((spare += d) > 420) { grip = grip === 'zoom' ? 'away' : 'page'; spare = 0; from = want; } } else spare = 0;
    if (grip === 'page') return; e.preventDefault();
    if (grip === 'zoom') return zoom(e.clientX, e.clientY, Math.exp(-clamp(d, -120, 120) * .0035));
    if (d > 0 && s.close > 1) s.zoom(.5, .5, 1e-3); to(want - d / (Math.min(innerHeight, 900) * 1.1)); clearTimeout(timer); timer = setTimeout(settle, 150, from);
  };
  // Only at the top may it hold the page still: anywhere else the browser scrolls without asking. (No overscroll-behavior on the page: with it Safari's engine stops scrolling after the first push.)
  let armed = null; const arm = () => { const on = at() <= 0 || want > 0; if (on === armed) return; if (on && armed === false) top = performance.now(); armed = on; removeEventListener('wheel', wheel); addEventListener('wheel', wheel, { passive: !on }); }; arm(); addEventListener('scroll', arm, { passive: true });
  let grown = 1; for (const n of ['gesturestart', 'gesturechange']) addEventListener(n, e => { if (!(all || want) || touch || magnified()) return; e.preventDefault(); if (n === 'gesturechange' && all) pinch(e.clientX, e.clientY, e.scale / grown); grown = n === 'gesturestart' ? 1 : e.scale; }, { passive: false });

  // A finger pulls the page down at the top.
  let pull = null;
  addEventListener('touchstart', e => { pull = !all && e.touches.length === 1 && at() <= 0 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, from: want } : null; }, { passive: true });
  addEventListener('touchmove', e => { if (!pull) return; const d = e.touches[0].clientY - pull.y; if (!pull.on) { const x = Math.abs(e.touches[0].clientX - pull.x); if (Math.max(Math.abs(d), x) < 6) return; if ((d < 0 || x > Math.abs(d)) && !pull.from) { pull = null; return; } pull.on = true; } if (e.cancelable) e.preventDefault(); to(pull.from + d / (innerHeight * .8)); }, { passive: false });
  for (const n of ['touchend', 'touchcancel']) addEventListener(n, () => { if (pull?.on) settle(pull.from); pull = null; });

  // Drag, click and pinch on the sky itself. A mouse can do it from the start, a finger once the page is out of the way.
  const fingers = new Map(); let gap = 0, held = null, far = 0;
  canvas.addEventListener('pointerdown', e => { if (e.button || (e.pointerType === 'touch' && !all)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); gap = far = 0; if (fingers.size > 1) { held = null; s.drop(); return; } held = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); s.grab(); });
  canvas.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, g / gap); gap = g; return; }
    if (!held) return; const x = e.clientX - held[0], y = e.clientY - held[1]; far += Math.hypot(x, y); held = [e.clientX, e.clientY]; if (far > 5) s.pull(x / innerWidth, y / innerHeight);
  });
  const end = e => { fingers.delete(e.pointerId); gap = 0; if (!held) return; held = null; s.drop(); if (e.type === 'pointerup' && far <= 5) s.tap(e.clientX / innerWidth, e.clientY / innerHeight); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,button,a')) return; const k = e.key;
    if (want < 1) { if (['ArrowUp', 'PageUp'].includes(k) && at() <= 0) stop(1); else if (want && ['ArrowDown', 'PageDown', ' '].includes(k)) stop(-1); else if (want && k === 'Escape') back(); else return; return e.preventDefault(); }
    const turn = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.06], ArrowDown: [0, .06] }[k];
    if (turn) { s.turn(turn[0]); s.tilt(turn[1]); } else if (k === '+' || k === '=') s.zoom(.5, .5, 1.6); else if (k === '-') s.zoom(.5, .5, 1 / 1.6); else if (k === '0') s.zoom(.5, .5, 1e-3); else if (k === ' ') s.tap(.35 + Math.random() * .3, .35 + Math.random() * .3); else if (k === 'Escape' || k === 'PageDown') back(); else return; e.preventDefault();
  });
  box.lastElementChild.addEventListener('click', back);

  return {
    get now() { return now; }, get want() { return want; }, get all() { return all; }, back, stop,
    // Moves towards where it should be. Says whether it is still moving.
    step(dt) { if (now !== want) { for (let i = 0; i < 4; i++) { speed += ((want - now) * 70 - speed * 16.5) * dt / 4; now = clamp(now + speed * dt / 4); } if (Math.abs(want - now) < 6e-4 && Math.abs(speed) < .02) { now = want; speed = 0; } } if (all !== (now > .97 && want === 1)) whole(!all); return now !== want; },
  };
}
