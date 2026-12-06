// The pointer over a page in a panel that's never key (picture in picture's, the quick window's bar): WebKit's own
// :hover follows no move there (its window isn't key) and stays where a press left it, so Margin.app says where the
// pointer is (the panel's points, top left; none: it left) and the element there and each of its ancestors carry
// `m-hover`, the page's rules saying [m-hover] where they'd say :hover. Changed only where the element under it
// changes. (Margin's own window has more, for a panel that is key at times: host/overlay.ts "the page's own hover".)
export const HOVER_ATTR = 'm-hover';

/** A page's hover marks: `at(x, y)` the pointer there (none: it left). */
export function hoverMarks(doc: Document) {
  let chain: Element[] = [];
  return {
    at(x: unknown, y: unknown) {
      const at = typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? doc.elementFromPoint(x, y) : null;
      if (at === (chain[0] ?? null)) return;
      const next: Element[] = [];
      for (let n: Element | null = at; n; n = n.parentElement) next.push(n);
      const keep = new Set(next);
      for (const n of chain) if (!keep.has(n)) n.removeAttribute(HOVER_ATTR);
      for (const n of next) if (!n.hasAttribute(HOVER_ATTR)) n.setAttribute(HOVER_ATTR, '');
      chain = next;
    },
    /** The elements marked, the one under the pointer first. */
    marked(): readonly Element[] { return chain; },
  };
}
