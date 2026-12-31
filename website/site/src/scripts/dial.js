// The dial of themes beside the window (components/Dial.astro). It turns under the wheel, a drag, the arrow keys or a click, and where it comes to rest is the
// theme the window goes to. A swipe in the window's own sidebar turns it too, so the two always say the same.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), now = () => performance.now();

/** pick(i): to that theme. near(list): these may be next. used(): somebody turned it by hand. */
export function dial(box, { still, pick, near, used }) {
  const items = [...box.children], names = items.map(e => e.lastElementChild), n = items.length, put = (e, k, v) => { if ((e.was ??= {})[k] !== v) { e.was[k] = v; e.style[k] = v; } };
  let how = { flat: false, x: 0, y: 0, r: 430, seen: 5 }, places = items.map((_, i) => i * 46), at = 0, to = 0, speed = 0, by = null, wanted = null, until = 0, clock = 0, before = 0, said = -1;
  // at: what's in the middle, also between two. to: where it's going. by: who holds it now (wheel, drag). wanted: asked of the window, and not there yet.

  // ---- Drawn. Every name stands on the rim of a wheel whose middle is out of sight: to the right of the screen, or below it.
  const along = v => { const i = clamp(Math.floor(v), 0, n - 2); return places[i] + (places[i + 1] - places[i]) * (v - i); }, step = () => { const i = clamp(Math.floor(at), 0, n - 2); return places[i + 1] - places[i]; };
  function draw() {
    const { flat, x, y, r, reach } = how, s = along(at);
    items.forEach((e, i) => {
      const a = (places[i] - s) / r, far = Math.abs(places[i] - s) / reach; if (far >= 1) return put(e, 'visibility', 'hidden'); put(e, 'visibility', '');
      const mid = Math.max(0, 1 - Math.abs(i - at)), size = (flat ? .82 : .86) - .16 * far + (flat ? .28 : .3) * mid * mid * (3 - 2 * mid);
      put(e, 'transform', flat ? `translate(${(x + r * Math.sin(a)).toFixed(2)}px,${(y + r - r * Math.cos(a)).toFixed(2)}px) translate(-50%,0) rotate(${(a * 57.2958).toFixed(2)}deg)` : `translate(${(x + r - r * Math.cos(a)).toFixed(2)}px,${(y + r * Math.sin(a)).toFixed(2)}px) translate(0,-50%) rotate(${(-a * 57.2958).toFixed(2)}deg)`);
      put(names[i], 'scale', size.toFixed(3)); put(e, 'opacity', Math.min(1, (1 - far) * 1.9).toFixed(3)); put(e.firstElementChild, 'scale', flat ? `1 ${(1 + mid).toFixed(3)}` : `${(1 + mid).toFixed(3)} 1`);
    });
    const i = Math.round(clamp(at, 0, n - 1)); if (i !== said) { items[said]?.classList.remove('on'); items[i].classList.add('on'); said = i; }
  }
  const mark = i => { if (box.getAttribute('aria-activedescendant') === items[i].id) return; items.forEach((e, j) => e.setAttribute('aria-selected', String(i === j))); box.setAttribute('aria-activedescendant', items[i].id); };
  const aim = i => { to = clamp(i, 0, n - 1); const k = Math.round(to); mark(k); near([k, k + 1, k - 1, k + 2, k - 2].filter(j => j >= 0 && j < n)); wake(); };
  // One clock: a spring that never swings past, resting when it's there.
  function frame(t) {
    const dt = Math.min(.033, (t - before) / 1000 || 1 / 60); before = t; if (!by) { if (still) at = to, speed = 0; else for (let k = 0; k < 2; k++) { speed += (196 * (to - at) - 28 * speed) * dt / 2; at += speed * dt / 2; } if (Math.abs(to - at) < .001 && Math.abs(speed) < .01) at = to, speed = 0; }
    draw(); clock = !by && at !== to ? requestAnimationFrame(frame) : 0; if (!clock) before = 0;
  }
  const wake = () => { clock ||= requestAnimationFrame(frame); };
  const ask = i => { wanted = i; until = now() + 6000; pick(i); }, choose = i => { by = null; aim(i); ask(to); used(); };
  let later = 0; const soon = (i, ms) => { aim(i); clearTimeout(later); later = setTimeout(() => { if (by) return; ask(Math.round(to)); used(); }, ms); };

  // ---- By hand.
  box.addEventListener('keydown', e => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 5, PageUp: -5, Home: -n, End: n }[e.key]; if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (by) { e.preventDefault(); soon(Math.round(to) + by, 280); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(Math.round(to)); }
  });
  // The wheel is the page's, unless the pointer has come onto the dial since the page last moved. At either end the next turn is the page's again.
  let mine = false, turned = 0, last = 0, passes = false, low = 0, ran = false, rest = 0; const drop = () => { by = null; aim(Math.round(clamp(at + speed * .1, 0, n - 1))); speed = 0; ask(to); used(); };
  box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && now() - turned > 180) mine = true; }, { passive: true }); box.addEventListener('pointerleave', () => { mine = false; }); addEventListener('scroll', () => { turned = now(); mine = false; }, { passive: true });
  box.addEventListener('wheel', e => {
    if (e.ctrlKey) return; const x = Math.abs(e.deltaX), y = Math.abs(e.deltaY), side = x > y, t = e.timeStamp, fresh = t - last > 160, d = (how.flat || side ? e.deltaX : e.deltaY) * [1, 18, 400][e.deltaMode], big = Math.abs(d), notch = !side && (e.deltaMode > 0 || (big >= 60 && e.wheelDeltaY % 120 === 0)); last = t;
    if (side) e.preventDefault(); /* (never back or on in the browser) */ if (how.flat ? !side : !mine) return; if (fresh) { passes = d > 0 ? Math.round(to) >= n - 1 : Math.round(to) <= 0; low = big; ran = false; } if (passes) return; e.preventDefault(); clearTimeout(later);
    if (notch) return soon(Math.round(to) + Math.sign(d), 160);
    low = Math.min(low, big); if (ran) { if (big < low * 1.8 + 3) return; ran = false; low = big; } // (the last of the wheel's own running on moves nothing any more)
    by = 'wheel'; speed = 0; at = clamp(at + d / step() * (how.flat ? 1 : .8), 0, n - 1); to = at; mark(Math.round(at)); wake(); clearTimeout(rest); if (big < 1.6 && !fresh) { ran = true; drop(); } else rest = setTimeout(drop, 140);
  }, { passive: false });
  let held = null, dragged = 0;
  box.addEventListener('pointerdown', e => { if (e.button) return; const v = how.flat ? e.clientX : e.clientY; held = { id: e.pointerId, from: v, at, v, t: now(), pace: 0 }; });
  box.addEventListener('pointermove', e => {
    if (!held || e.pointerId !== held.id) return; const v = how.flat ? e.clientX : e.clientY, d = v - held.from, t = now(); if (by !== 'drag') { if (Math.abs(d) < 5) return; by = 'drag'; box.setPointerCapture(held.id); box.classList.add('held'); clearTimeout(later); clearTimeout(rest); }
    const was = at; at = clamp(held.at - d / step(), 0, n - 1); held.pace = held.pace * .6 + (at - was) / Math.max(4, t - held.t) * 400; held.t = t; to = at; mark(Math.round(at)); wake();
  });
  for (const k of ['pointerup', 'pointercancel']) box.addEventListener(k, () => { const h = held; held = null; box.classList.remove('held'); if (by === 'drag') { dragged = now(); speed = now() - h.t > 60 ? 0 : h.pace; drop(); } });
  box.addEventListener('click', e => { const i = items.indexOf(e.target.closest('[role=option]')); if (i >= 0 && now() - dragged > 60) choose(i); });

  return {
    /** flat: along the foot of the window. x, y: where the one in the middle stands. r: the wheel's size. reach: how far along the rim there's something to see. */
    lay(where) { how = { ...how, ...where }; box.classList.toggle('flat', how.flat); let x = 0; if (how.flat) { const wide = names.map(e => e.offsetWidth); places = wide.map((w, i) => i ? x += (wide[i - 1] + w) / 2 * .86 + 30 : 0); } else places = items.map((_, i) => i * how.step); draw(); },
    /** The window is in that theme now. */
    said(i) { if (i < 0 || by) return; if (wanted !== null && i !== wanted && now() < until) return; wanted = null; clearTimeout(later); aim(i); },
    /** Fingers in the window have it between two. */
    turning(v) { if (by) return; wanted = null; clearTimeout(later); at = to = clamp(v, 0, n - 1); speed = 0; mark(Math.round(at)); wake(); },
    get at() { return at; }, get to() { return to; },
  };
}
