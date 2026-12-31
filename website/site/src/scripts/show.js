// The window on the homepage. First it stands there taken apart (scripts/layers.js). At the first sign of a person Margin itself comes (pages/window.astro,
// in a frame of its own), and once the window is whole again it takes over in the theme the layers show, so nobody sees the change. Until it's there,
// a film of the themes (tools/film.ts) stands in where the page names one. The page only says what it should show: go('hero'), go('space:trip'), go('split') …
import film from '../data/film.json';
import wide1 from '../films/themes.av1.mp4?url';
import wide2 from '../films/themes.mp4?url';
import slim1 from '../films/themes-phone.av1.mp4?url';
import slim2 from '../films/themes-phone.mp4?url';

const AV1 = 'video/mp4; codecs="av01.0.12M.08"'; // (Safari takes it on a Mac or iPhone that has a chip for it, and the other one elsewhere)

export function show(box, { still, slim, layers }) {
  let live = null, ready = null, frame = null, what = null, near = true, asleep = false, whole = false, coming = false, left = 0, made = {}, paint = null; const wait = ms => new Promise(r => setTimeout(r, ms)), told = new Set(), changed = new Set();
  const cues = film.cues, video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'none', disablePictureInPicture: true });
  video.setAttribute('aria-hidden', 'true'); for (const [src, type] of slim ? [[slim1, AV1], [slim2, 'video/mp4']] : [[wide1, AV1], [wide2, 'video/mp4']]) video.append(Object.assign(document.createElement('source'), { src, type })); box.append(video);
  // The film stands still at the theme that's named.
  const at = () => { if (live) return; const c = what === 'hero' || !whole ? null : cues.find(c => 'space:' + c.space === what) ?? cues[0]; video.classList.toggle('on', !!c); if (!c) return; video.preload = 'auto'; video.currentTime = c.from + .1; };

  // ---- Margin itself. live: it's there and in sight. ready: it's there.
  async function start() {
    if (frame) return; const f = frame = Object.assign(document.createElement('iframe'), { src: '/window/', title: 'Margin, to try: a window with tabs, pages and apps', className: 'live', tabIndex: -1, allow: 'fullscreen; clipboard-write' });
    addEventListener('window-ready', async () => { ready = f.contentWindow.margin; come(); layers.warm(); for (const id of new Set([...layers.ids, ...ready.SPACES.map(s => s.theme)])) { await wait(150); await ready.warm(id); } for (const s of ready.SPACES) { await wait(150); await ready.ahead(s.id); } }, { once: true }); box.append(f); // (the themes' files and the spaces' first pages, so none has to be waited for)
  }
  async function come() {
    if (!ready || live || coming || !whole) return; coming = true;
    while (whole && !live) {
      while (what === 'hero' && layers.turning) await wait(40); const to = what, space = to?.startsWith('space:') ? to.slice(6) : 'weekend', theme = to === 'hero' ? layers.theme : undefined, worn = theme ?? ready.SPACES.find(s => s.id === space).theme;
      if (!ready.tour.stands(space, theme)) { ready.tour.stand(space, theme); for (let i = 0; i < 80 && !(ready.app.about.themeDrawn === worn && !ready.app.about.swapsPending); i++) await wait(50); await wait(250); }
      if (!whole || what !== to || (theme && theme !== layers.theme)) continue; // (they went on meanwhile)
      live = ready; frame.classList.remove('fades'); frame.classList.add('on'); asleep = false; play(); hold(); for (const tell of told) tell(); told.clear(); tell(); clearTimeout(left); left = setTimeout(() => { if (live) { layers.hide(true); video.classList.remove('on'); } }, 400);
    }
    coming = false;
  }
  // They scroll back up: the layers take over again, in the theme it wears. What somebody opened in it fades out, and is as it was the next time.
  function leave() { if (!live) return; clearTimeout(left); layers.hide(false); const its = live.tour.look; layers.set(its ?? layers.ids[0]); frame.classList.toggle('fades', !its); frame.classList.remove('on'); live.tour.stop(); live = null; asleep = false; tell(); }
  const tell = () => { for (const f of changed) f(!!live); };

  /** What it should show from now on. */
  function go(to) { if (to === what) return; what = to; live ? asleep || play() : at(); }
  function play() { live.tour.go(what); if (what === 'make') { if (Object.keys(made).length) live.tour.make(made); if (paint) live.tour.paint(paint); } }
  // Out of sight, or in a tab behind: it rests.
  function hold() { if (!live) return; const rest = !near || document.hidden; if (rest === asleep) return; asleep = rest; if (rest) live.tour.stop(); else if (!live.mine.theirs) play(); }
  document.addEventListener('visibilitychange', hold);

  return {
    go, start, get live() { return live; }, get frame() { return frame; }, get what() { return what; }, get ready() { return ready; },
    /** Whether the window is whole: only then can it be Margin itself. */
    whole(yes) { if (yes === whole) return; whole = yes; if (yes) { at(); come(); } else { leave(); at(); } },
    /** Whether any of it is in sight. */
    near(yes) { if (yes !== near) { near = yes; hold(); } },
    /** An option of the theme's, or the space's color, as the visitor sets it at "Make your own". */
    make(key, value) { made = { ...made, [key]: value }; if (what === 'make') live?.tour.make({ [key]: value }); }, paint(color) { paint = color; if (what === 'make') live?.tour.paint(color); },
    whenLive(f) { live ? f() : told.add(f); }, /** Told each time it comes or goes. */ onLive(f) { changed.add(f); f(!!live); },
  };
}
