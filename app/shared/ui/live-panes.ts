// Only the paint follows the native openings. The flex tree, measurements and
// pointer capture keep tracking the requested layout, including on reversals.
import type { PageBox } from './background.ts';
import type { Layout } from './render.ts';

type Box = Pick<PageBox, 'left' | 'top' | 'width' | 'height'>;
const right = (b: Box) => b.left + b.width;
const bottom = (b: Box) => b.top + b.height;
function bounds(boxes: Box[]): Box {
  const left = Math.min(...boxes.map(b => b.left)), top = Math.min(...boxes.map(b => b.top));
  return { left, top, width: Math.max(...boxes.map(right)) - left, height: Math.max(...boxes.map(bottom)) - top };
}
const px = (v: number) => Math.round(v * 100) / 100 + 'px';

/**
 * A split's openings while its page is resized: each as far as the app says its window reaches, never past its pane as
 * it's laid out now. A pane made smaller is covered at once, its window comes after, unseen; one made larger opens as its
 * window gets there. (A window's pane is the one it fills most of, not the one it lies in most: a pane made less than half
 * as wide has most of its window over the pane beside it.)
 */
export function openingsIn(panes: NonNullable<Layout['panes']>, holes: readonly PageBox[]): PageBox[] {
  return holes.map((b) => {
    let most = 0, own: Box | null = null;
    for (const { rect: [x, y, w, h] } of panes) {
      const left = Math.max(b.left, x), top = Math.max(b.top, y);
      const width = Math.min(right(b), x + w) - left, height = Math.min(bottom(b), y + h) - top;
      const share = width > 0 && height > 0 ? (width * height) / (w * h) : 0;
      if (share > most) { most = share; own = { left, top, width, height }; }
    }
    return own ? { ...b, ...own } : b;
  });
}

export function livePanes(page: Element, layout: Layout) {
  const panes = [...page.querySelectorAll<HTMLElement>('m-pane[m-pane-id]')];
  const dividers = [...page.querySelectorAll<HTMLElement>('m-divider')];
  if (!layout.split || !dividers.length || panes.length !== layout.panes?.length) return null;
  // Read the theme once, before suppressing the shadows on the measuring boxes.
  const rings = panes.map(p => [getComputedStyle(p).boxShadow, getComputedStyle(p, '::after').boxShadow]
    .filter(shadow => shadow && shadow !== 'none').join(', ') || 'none');
  const ids = panes.map(p => p.getAttribute('m-pane-id'));
  const bars = [...page.querySelectorAll<HTMLElement>(':scope > [m-tools-for]')];
  const clear = () => {
    page.removeAttribute('m-live-panes');
    for (const el of panes) {
      el.style.removeProperty('--m-live-edge');
      el.style.removeProperty('--m-live-ring');
    }
    for (const d of dividers) d.style.removeProperty('--m-live-grip');
    for (const bar of bars) {
      bar.style.removeProperty('--m-live-move');
      bar.style.removeProperty('--m-live-width');
      bar.style.removeProperty('--m-live-height');
    }
  };
  function paint(g: Layout, holes: readonly PageBox[]) {
    if (g.split !== layout.split || panes.length !== g.panes?.length ||
        panes.some((el, i) => !el.isConnected || ids[i] !== g.panes![i].id || ids[i] !== el.getAttribute('m-pane-id'))) return false;
    // The host reports windows in stacking order. Partition along each split
    // axis instead, so switching focus cannot exchange neighbours or rows.
    const edges = new Map<HTMLElement, Box>();
    const grips = new Map<HTMLElement, string>();
    function visit(group: Element, boxes: Box[]): boolean {
      const column = group.getAttribute('m-split') === 'column';
      const start = (b: Box) => column ? b.top : b.left;
      const end = column ? bottom : right;
      boxes.sort((a, b) => start(a) - start(b));
      let old: Box | undefined, next: Box | undefined, divider: HTMLElement | undefined;
      for (const child of group.children) {
        const el = child as HTMLElement;
        if (el.localName === 'm-divider') { divider = el; continue; }
        if (el.localName !== 'm-pane' && el.localName !== 'm-split-group') continue;
        const leaf = el.localName === 'm-pane';
        const kids = leaf ? [el] : [...el.querySelectorAll<HTMLElement>('m-pane[m-pane-id]')];
        const part = boxes.splice(0, kids.length);
        if (!part.length || part.length !== kids.length) return false;
        const target = bounds(kids.map(p => {
          const [left, top, width, height] = g.panes![panes.indexOf(p)].rect;
          return { left, top, width, height };
        }));
        const actual = bounds(part);
        if (divider && old && next) {
          if (end(next) > start(actual)) return false;
          const delta = (end(next) + start(actual) - end(old) - start(target)) / 2;
          const cross = column ? actual.left + actual.width / 2 - target.left - target.width / 2
                               : actual.top + actual.height / 2 - target.top - target.height / 2;
          grips.set(divider, column ? px(cross) + ' ' + px(delta) : px(delta) + ' ' + px(cross));
        }
        if (leaf) edges.set(el, actual);
        else if (!visit(el, part)) return false;
        old = target;
        next = actual;
        divider = undefined;
      }
      return boxes.length === 0;
    }
    if (holes.length !== panes.length || !visit(page, [...holes]) || edges.size !== panes.length) {
      // A missing window or partial reading cannot identify a seam. The native
      // ground still closes that area and the original drag retains capture.
      page.setAttribute('m-live-panes', 'waiting');
      return true;
    }
    panes.forEach((p, i) => {
      const b = edges.get(p)!;
      const [x, y, w, h] = g.panes![i].rect;
      p.style.setProperty('--m-live-edge', [b.top - y, x + w - right(b), y + h - bottom(b), b.left - x].map(px).join(' '));
      p.style.setProperty('--m-live-ring', rings[i]);
      for (const bar of bars) {
        if (bar.getAttribute('m-tools-for') !== ids[i]) continue;
        bar.style.setProperty('--m-live-move', px(b.left - x) + ' ' + px(b.top - y));
        bar.style.setProperty('--m-live-width', px(b.width));
        if (bar.localName === 'm-pane-card') {
          const above = parseFloat(p.style.getPropertyValue('--m-tools-above')) || 0;
          bar.style.setProperty('--m-live-height', px(above + b.height));
        }
      }
    });
    for (const [el, offset] of grips) el.style.setProperty('--m-live-grip', offset);
    if (page.getAttribute('m-live-panes') !== 'ready') page.setAttribute('m-live-panes', 'ready');
    return true;
  }
  return { paint, clear };
}
