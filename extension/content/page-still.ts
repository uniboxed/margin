// What a browser's own picture of this page (`tabs.captureVisibleTab`) can't show, for Margin.app: it lays such a picture
// over the page while Safari's toolbar is in (background/hosted.ts `hostPicture`, `still`; app PageStills.swift). Asked as the
// picture is taken; read only.
//
// - `glass`: something in view blurs what's behind it (`backdrop-filter`): sharp in the picture. It's faded in then.
// - `locked`: a protected film's picture is black there: no picture at all.
export type StillLimits = { glass: boolean, locked: boolean };

const ACROSS = 5, DOWN = 7, MOST = 250;

export function stillLimits(): StillLimits {
  const w = innerWidth, h = innerHeight;
  const locked = [...document.querySelectorAll('video')].some((v) => {
    if (!v.mediaKeys && !(v as { webkitKeys?: unknown }).webkitKeys) return false;
    const r = v.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < w && r.top < h;
  });
  const seen = new Set<Element>();
  const blurs = (e: Element, part?: string) => {
    const s = getComputedStyle(e, part) as CSSStyleDeclaration & { webkitBackdropFilter?: string };
    return [s.backdropFilter, s.webkitBackdropFilter].some((f) => f && f !== 'none');
  };
  // (A grid of points, its first and last lines at the edges, where bars are: a whole page's styles would take too long.)
  for (let y = 0; y < DOWN; y++) {
    for (let x = 0; x < ACROSS; x++) {
      const at: [number, number] = [w * (x + 0.5) / ACROSS, Math.min(h - 8, Math.max(8, h * y / (DOWN - 1)))];
      for (const e of document.elementsFromPoint(...at)) {
        if (seen.has(e)) continue;
        if (seen.size >= MOST) return { glass: false, locked };
        seen.add(e);
        if (blurs(e) || blurs(e, '::before') || blurs(e, '::after')) return { glass: true, locked };
      }
    }
  }
  return { glass: false, locked };
}
