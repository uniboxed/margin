// Whether a bar's items fit (M2.10, docs/ARC-SIDEBAR.md "The space switcher"): `m-fit="items"` marks the bar, and
// Margin sets `m-crowded` on it while its items, laid out without it (the theme's roomy rules: Arcadia gives each space
// at least 24 pt, as Arc does), would overflow its width (its height, where the theme lays them out in a column). The
// theme draws the crowded bar its own way (Arcadia, as Arc: the space in front's icon, the others as dots).
// - Read with `m-crowded` taken off for the measurement and put back at once, in the same task: nothing is painted in
//   between, so the bar never shows its roomy layout while it's crowded.
// - Read when the bar is first drawn, when its items change (spaces came or went, one renamed or switched to: what's
//   in it changed, a MutationObserver's word, before anything is painted) and when its size changes (the sidebar
//   resized, the window: a ResizeObserver's). Never for a drawing that left the bar as it was (2026-11-25: read after
//   every drawing, a crowded bar's measurement laid the sidebar out twice each time, 3–5× a drawing's cost, and took
//   the theme's hover rules off and on, restarting the dot's tooltip delay under the pointer).
// - A bar that's not laid out (hidden: no width) is never crowded.
// - A bar that scrolls, its items as wide as ever (IBM Carbon's and Vercel's tabs, Ubuntu's dock): the space in front is brought into view,
//   once each time it's another; scrolled by hand, it stays where it was left.
import type { Rt } from '../runtime.ts';
import { hoverAttribute } from '../hover-marks.ts';

/** The bar's items overflow it laid out roomy (the caller took `m-crowded` off): its width, or a column's height. */
export function overflows(el: { scrollWidth: number, clientWidth: number, scrollHeight?: number, clientHeight?: number }, column = false): boolean {
  if (column) return el.clientHeight! > 0 && el.scrollHeight! > el.clientHeight!;
  return el.clientWidth > 0 && el.scrollWidth > el.clientWidth;
}

const BAR = '[m-fit="items"]';

export function installFit(rt: Rt) {
  const watched = new Set<HTMLElement>();
  const front = new WeakMap<Element, string>(); // each bar's space in front, as last brought into view
  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => { for (const e of entries) { front.delete(e.target); check(e.target as HTMLElement); } })
    : null;
  // (Its own `m-crowded` set or taken away: not a change of its items.)
  const mo = typeof MutationObserver === 'function'
    ? new MutationObserver((records) => {
      const bars = new Set<HTMLElement>();
      for (const r of records) {
        if (r.type === 'attributes' && (hoverAttribute(r.attributeName)
          || (r.attributeName === 'm-crowded' && watched.has(r.target as HTMLElement)))) continue;
        const at = r.target.nodeType === 1 ? r.target as Element : r.target.parentElement;
        // (One in another, Ubuntu's dock: the inner first, then the one it lies in.)
        for (let bar = at?.closest<HTMLElement>(BAR); bar; bar = bar.parentElement?.closest<HTMLElement>(BAR)) if (watched.has(bar)) bars.add(bar);
      }
      for (const bar of bars) check(bar);
    })
    : null;

  function check(el: HTMLElement) {
    if (!el.isConnected) return;
    const was = el.hasAttribute('m-crowded');
    if (was) el.removeAttribute('m-crowded');
    if (overflows(el, rt.win!.getComputedStyle(el).flexDirection === 'column')) el.setAttribute('m-crowded', '');
    bring(el);
  }
  function bring(el: HTMLElement) {
    const on = el.querySelector<HTMLElement>('[data-space-id][aria-pressed="true"]'), id = on?.dataset.spaceId ?? '', was = front.get(el);
    if (!on || id === was) return;
    front.set(el, id);
    if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return;
    // (With as much of the one beside it as shows there's more.)
    const bar = el.getBoundingClientRect(), its = on.getBoundingClientRect();
    const by = (from: number, to: number, start: number, end: number) => { const more = (to - from) * 0.6; return Math.min(0, from - more - start) || Math.max(0, to + more - end); };
    const left = el.scrollWidth > el.clientWidth ? by(its.left, its.right, bar.left, bar.right) : 0;
    const top = el.scrollHeight > el.clientHeight ? by(its.top, its.bottom, bar.top, bar.bottom) : 0;
    if (left || top) el.scrollBy({ left, top, behavior: was && !rt.win!.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  }

  return {
    afterRender() {
      // (Bars no longer drawn (another theme): no longer watched.)
      for (const el of watched) if (!el.isConnected) { ro?.unobserve(el); watched.delete(el); }
      for (const el of rt.view.marked('m-fit', 'items') as HTMLElement[]) {
        if (watched.has(el)) { if (!mo) check(el); continue; }
        watched.add(el);
        ro?.observe(el);
        mo?.observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
        check(el);
      }
    },
    /** Checked again now (a test's resize, without waiting for the observer). */
    check() { for (const el of rt.view.marked('m-fit', 'items') as HTMLElement[]) check(el); },
    busy: () => false,
    destroy() { ro?.disconnect(); mo?.disconnect(); watched.clear(); },
  };
}
