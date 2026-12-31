// The window on the homepage. A film of Margin going from theme to theme stands there first (tools/film.ts). At the first sign of a person Margin itself
// comes (pages/window.astro, in a frame of its own) and takes over in the space the film is showing, so nobody sees the change. Either way the
// page only says what it should show: go('hero'), go('space:trip'), go('split') …
import film from '../data/film.json';
import wide1 from '../films/themes.av1.mp4?url';
import wide2 from '../films/themes.mp4?url';
import slim1 from '../films/themes-phone.av1.mp4?url';
import slim2 from '../films/themes-phone.mp4?url';

const AV1 = 'video/mp4; codecs="av01.0.12M.08"'; // (Safari takes it on a Mac or iPhone that has a chip for it, and the other one elsewhere)

export function show(box, { still, slim }) {
  let live = null, frame = null, what = null, near = true, asleep = false, made = {}, paint = null; const wait = ms => new Promise(r => setTimeout(r, ms)), told = new Set();
  const cues = film.cues, video = still ? null : Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'none', disablePictureInPicture: true });
  if (video) { video.setAttribute('aria-hidden', 'true'); for (const [src, type] of slim ? [[slim1, AV1], [slim2, 'video/mp4']] : [[wide1, AV1], [wide2, 'video/mp4']]) video.append(Object.assign(document.createElement('source'), { src, type })); video.addEventListener('playing', () => video.classList.add('on'), { once: true }); box.append(video); }
  // Where the film is: the space at rest just now, or null on its way to another.
  const resting = () => { const t = video?.currentTime ?? 0; return video?.classList.contains('on') ? cues.find(c => t >= c.from && t <= c.to - .1)?.space ?? null : cues[0].space; };
  // (On a phone the picture rose into sight from under the edge, and a browser says it's seen only as it's first painted: it's put in once more where it stands.)
  const seen = async () => { const was = box.querySelector('img'), now = was?.cloneNode(); if (!now) return; seen.done = true; await now.decode().catch(() => {}); was.after(now); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); was.remove(); };
  const roll = async () => { if (!video || live) return; if (near && !document.hidden && what === 'hero') { if (!seen.done) { await seen(); return roll(); } video.play().catch(() => {}); } else video.pause(); };
  const at = () => { if (!video || live) return; if (what === 'hero') return roll(); const c = cues.find(c => 'space:' + c.space === what) ?? cues[0]; video.classList.add('on'); video.currentTime = c.from + .1; roll(); };

  // ---- Margin itself.
  async function start() {
    if (frame) return; const f = frame = Object.assign(document.createElement('iframe'), { src: '/window/', title: 'Margin, to try: a window with made-up tabs, pages and apps', className: 'live', tabIndex: -1, allow: 'fullscreen; clipboard-write' });
    addEventListener('window-ready', () => take(f), { once: true }); box.append(f);
  }
  async function take(f) {
    const m = f.contentWindow.margin; while (what === 'hero' && !resting()) await wait(60); video?.pause(); const space = what === 'hero' ? resting() : what?.startsWith('space:') ? what.slice(6) : 'weekend';
    m.tour.stand(space); const theme = m.SPACES.find(s => s.id === space).theme; for (let i = 0; i < 80 && !(m.app.about.themeDrawn === theme && !m.app.about.swapsPending); i++) await wait(50); await wait(250);
    live = m; f.classList.add('on'); asleep = false; play(); hold(); for (const tell of told) tell(); setTimeout(() => video?.remove(), 600);
    for (const s of m.SPACES) { await wait(150); await m.warm(s.theme); } // the others' files, so none has to be waited for
  }

  /** What it should show from now on. */
  function go(to) { if (to === what) return; what = to; live ? asleep || play() : at(); }
  function play() { live.tour.go(what); if (what === 'make') { if (Object.keys(made).length) live.tour.make(made); if (paint) live.tour.paint(paint); } }
  // Out of sight, or in a tab behind: it rests.
  function hold() { if (!live) return roll(); const rest = !near || document.hidden; if (rest === asleep) return; asleep = rest; if (rest) live.tour.stop(); else if (!live.mine.theirs) play(); }
  document.addEventListener('visibilitychange', hold);

  return {
    go, start, get live() { return live; }, get frame() { return frame; }, get what() { return what; },
    /** Whether any of it is in sight. */
    near(yes) { if (yes !== near) { near = yes; hold(); } },
    /** An option of the theme's, or the space's color, as the visitor sets it at "Make your own". */
    make(key, value) { made = { ...made, [key]: value }; if (what === 'make') live?.tour.make({ [key]: value }); }, paint(color) { paint = color; if (what === 'make') live?.tour.paint(color); },
    whenLive(f) { live ? f() : told.add(f); },
  };
}
