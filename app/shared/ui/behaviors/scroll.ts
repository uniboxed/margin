// The tab list's scroll position, one per window (content/core.ts, "one
// sidebar for the window"; background/scroll.ts): `m-scroll="tabs"` marks
// the list that scrolls. It opens where the window's list last was (asked
// of the background once the list is drawn, and again whenever the page is
// shown: every page draws its own sidebar), and a scroll of the user's is
// saved (`setSidebarScroll`), at most every SAVE_MS, and at once before a
// switch (the next page asks for it at once) or as the page is left. A
// position asked for that comes back after the user scrolled is dropped.
// A space switched to starts from its top.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { arcadiaBuilt } from '../themes/packages.ts';

const SAVE_MS = 150;

export function installScroll(rt: Rt) {
  const { view, doc, container } = rt;
  let settingScroll = false; // the next scroll event is Margin's own
  let gen = 0; // bumped by every scroll of the user's: theirs wins over a late reply
  let top = 0;
  let saveTimer: Timer | null = null;
  let asked = false; // the first position asked for, once the list is drawn
  let pendingTop: number | null = null;

  const list = () => ((view.marked('m-scroll', 'tabs')[0] ?? null) as HTMLElement | null);
  // In a page the background knows the page's window (sender); the app says.
  const where = () => (rt.ownTab() == null && rt.windowId() != null ? { windowId: rt.windowId() } : {});

  let watched: HTMLElement | null = null;
  let up: HTMLButtonElement | null = null, down: HTMLButtonElement | null = null;
  // Arcadia's arrows, Arc's: one shows only while the row shown (the tab, pin, split or New Tab open now) has
  // scrolled wholly out of the list, on its side (↑ above, ↓ below); a click brings that row back to the list's middle.
  // None for a row not drawn (in a closed folder) or a list too short to have them.
  const ROW_SHOWN = ':is(.tab, .pin, .split-row, .new-tab-row).active';
  function shownRow(): HTMLElement | null {
    const row = watched?.querySelector<HTMLElement>(ROW_SHOWN) ?? null;
    return row && row.getBoundingClientRect().height > 0 ? row : null;
  }
  function arrows() {
    if (!watched || !up || !down) return;
    const row = watched.clientHeight < 76 ? null : shownRow();
    const r = row?.getBoundingClientRect(), box = watched.getBoundingClientRect();
    // (`m-list-more` on the theme's root: rows go on under the bottom bar, which has its edge then, as Arc's.)
    view.rootElement()?.toggleAttribute('m-list-more', (watched.lastElementChild?.getBoundingClientRect().bottom ?? 0) > box.bottom + 1);
    const hideUp = !r || r.bottom > box.top + 1;
    const hideDown = !r || r.top < box.bottom - 1;
    if (up.hidden !== hideUp) up.hidden = hideUp;
    if (down.hidden !== hideDown) down.hidden = hideDown;
  }
  const size = arcadiaBuilt(rt.themeInfo.id) && typeof ResizeObserver === 'function' ? new ResizeObserver(arrows) : null;
  function jump(e: MouseEvent) {
    const row = shownRow();
    if (!e.isTrusted || !watched || !row) return;
    const r = row.getBoundingClientRect(), box = watched.getBoundingClientRect();
    watched.scrollTo({ top: watched.scrollTop + (r.top - box.top) - (box.height - r.height) / 2,
      behavior: rt.win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  function observe(el: HTMLElement | null) {
    if (!size || el === watched) return;
    size.disconnect();
    up?.removeEventListener('click', jump);
    down?.removeEventListener('click', jump);
    watched = el;
    up = el?.parentElement?.querySelector('.scroll-jump.up') ?? null;
    down = el?.parentElement?.querySelector('.scroll-jump.down') ?? null;
    if (!el || !up || !down) return;
    up.addEventListener('click', jump);
    down.addEventListener('click', jump);
    size.observe(el);
    for (const child of el.children) size.observe(child);
  }

  function apply(px: number) {
    const el = list();
    if (!el) { pendingTop = px; return; }
    pendingTop = null;
    if (Math.round(el.scrollTop) === Math.round(px)) return;
    const before = el.scrollTop;
    settingScroll = true;
    el.scrollTop = px;
    if (el.scrollTop === before) settingScroll = false; // didn't move: no scroll event comes
  }
  function restore() {
    const mine = gen;
    void Promise.resolve(rt.host.send('sidebarScroll', where())).then((px) => {
      if (rt.destroyed || !Number.isFinite(px) || mine !== gen) return;
      apply(px);
    });
  }
  function flush() {
    if (saveTimer == null) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    void rt.host.send('setSidebarScroll', { top, ...where() });
  }

  // The list's own scroller, a theme's (`m-scroller="tabs"`, Arcadia's Arc's thin knob, docs in themes/README.md): its
  // knob's place and length as `--m-scroller-top` and `--m-scroller-size` (px, within the list's box), the scroller
  // marked `m-scrolling` from a scroll of the person's until SHOWN_MS after the last; at once no longer as the pointer
  // comes onto the sidebar's resize edge (`m-resize`): the last one wins, the scroller or the edge.
  const SHOWN_MS = 900;
  let shownTimer: Timer | null = null;
  const scroller = () => (view.marked('m-scroller', 'tabs')[0] ?? null) as HTMLElement | null;
  function hideScroller() {
    clearTimeout(shownTimer);
    shownTimer = null;
    scroller()?.removeAttribute('m-scrolling');
  }
  function showScroller(el: HTMLElement) {
    const bar = scroller();
    if (!bar) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const range = scrollHeight - clientHeight;
    if (range < 1) return hideScroller();
    const inset = 3, track = Math.max(0, clientHeight - 2 * inset);
    const length = Math.min(track, Math.max(24, track * clientHeight / scrollHeight));
    const at = inset + (track - length) * Math.min(1, Math.max(0, scrollTop / range));
    bar.style.setProperty('--m-scroller-top', Math.round(at * 2) / 2 + 'px');
    bar.style.setProperty('--m-scroller-size', Math.round(length * 2) / 2 + 'px');
    if (!bar.hasAttribute('m-scrolling')) bar.setAttribute('m-scrolling', '');
    clearTimeout(shownTimer);
    shownTimer = setTimeout(hideScroller, SHOWN_MS);
  }
  // A scroll over the resize edge (it lies over the list's own edge, where the knob is): the list's, as anywhere in it.
  rt.listen(container, 'wheel', (e: WheelEvent) => {
    if (e.ctrlKey || !(e.target instanceof Element) || !e.target.closest('[m-resize]')) return;
    const el = list();
    if (!el || el.scrollHeight <= el.clientHeight) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
    el.scrollBy({ top: e.deltaY * k, behavior: 'instant' });
  }, { capture: true, passive: true });
  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    if (shownTimer != null && !e.buttons && e.target instanceof Element && e.target.closest('[m-resize]')) hideScroller();
  }, { capture: true, passive: true });

  // Scroll events don't bubble: listened for in the capture phase.
  rt.listen(container, 'scroll', (e: Event) => {
    const el = list();
    if (!el || e.target !== el) return;
    if (watched) arrows();
    if (settingScroll) { settingScroll = false; return; }
    showScroller(el);
    gen++;
    top = Math.max(0, Math.round(el.scrollTop));
    saveTimer ??= setTimeout(flush, SAVE_MS);
  }, { capture: true, passive: true });
  rt.listen(doc, 'visibilitychange', () => {
    if (doc.hidden) flush();
    else restore();
  });
  rt.listen(rt.win, 'pagehide', flush);

  return {
    afterRender(vm: ViewModel) {
      if (!vm.ready) return;
      if (size) { observe(list()); arrows(); } // (the row shown may have changed with no scroll)
      if (!asked && list()) { asked = true; restore(); }
      if (pendingTop != null) apply(pendingTop);
    },
    /** Saved now (before a switch). */
    flush,
    /** The window's position asked for again (a page just shown: the page left may have saved it late). */
    restore,
    /** At this position (a page prepared for a show with the window's), not saved again. */
    set(px: number) {
      if (!Number.isFinite(px)) return;
      gen++;
      apply(Math.max(0, px));
    },
    /** From the top (a space switched to), saved as the window's. */
    reset() {
      gen++;
      const el = list();
      if (el && el.scrollTop !== 0) { settingScroll = true; el.scrollTop = 0; }
      top = 0;
      clearTimeout(saveTimer);
      saveTimer = null;
      void rt.host.send('setSidebarScroll', { top: 0, ...where() });
    },
    /** The list's element (drag and drop scrolls it near its edges). */
    element: list,
    busy: () => false,
    destroy() { observe(null); clearTimeout(saveTimer); clearTimeout(shownTimer); },
  };
}
