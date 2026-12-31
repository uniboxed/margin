// The window on the homepage. First it stands there taken apart (scripts/layers.js). At the first sign of a person Margin itself comes (pages/window.astro,
// in a frame of its own), and once the window is whole it takes over, looking just the same, so nobody sees the change. From then on it's theirs.
export function show(box, { layers }) {
  let live = null, ready = null, frame = null, whole = false, coming = false, left = 0, wants = null; const wait = ms => new Promise(r => setTimeout(r, ms)), told = new Set(), changed = new Set(), tell = () => { for (const f of changed) f(!!live); };

  // ---- Margin itself. live: it's there and in sight. ready: it's there.
  async function start() {
    if (frame) return; const f = frame = Object.assign(document.createElement('iframe'), { src: '/window/', title: 'Margin, to try: a window with tabs, pages and apps', className: 'live', tabIndex: -1, allow: 'fullscreen; clipboard-write' });
    // (Then what's beside the first space, so nobody waits for it: its theme's file and its first page. The rest as somebody gets near: scripts/window.js, scripts/dial.js.)
    addEventListener('window-ready', async () => { ready = f.contentWindow.margin; come(); layers.warm(); for (const s of ready.SPACES.slice(1, 3)) { await wait(150); await ready.warm(s.theme); await ready.ahead(s.id); } }, { once: true }); box.append(f);
  }
  async function come() {
    if (!ready || live || coming || !whole) return; coming = true;
    while (whole && !live) {
      while (layers.turning || layers.theme !== ready.SPACES[0].theme) await wait(40);
      if (!ready.tour.stands('weekend')) { ready.tour.stand('weekend'); const theme = ready.SPACES[0].theme; for (let i = 0; i < 80 && !(ready.app.about.themeDrawn === theme && !ready.app.about.swapsPending); i++) await wait(50); await wait(250); }
      if (!whole) continue; // (they went on meanwhile)
      live = ready; live.tour.go('hero'); frame.classList.remove('fades'); frame.classList.add('on'); for (const f of told) f(); told.clear(); tell(); if (wants) live.go(wants); wants = null; clearTimeout(left); left = setTimeout(() => { if (live) layers.hide(true); }, 400);
    }
    coming = false;
  }
  // They scroll back up: the layers take over again. What somebody did in it fades out, and is as it was the next time.
  function leave() { if (!live) return; clearTimeout(left); layers.hide(false); frame.classList.toggle('fades', !live.tour.stands('weekend')); frame.classList.remove('on'); live.tour.stop(); live = null; tell(); }

  return {
    start, get live() { return live; }, get frame() { return frame; }, get ready() { return ready; },
    /** Whether the window is whole: only then can it be Margin itself. */
    whole(yes) { if (yes === whole) return; whole = yes; yes ? come() : leave(); },
    /** To a theme's space, as soon as it can. */
    go(id) { live ? live.go(id) : wants = id; start(); }, /** The themes somebody may go to next. */ warm(id) { ready?.warm(id); },
    whenLive(f) { live ? f() : told.add(f); }, /** Told each time it comes or goes. */ onLive(f) { changed.add(f); f(!!live); },
  };
}
