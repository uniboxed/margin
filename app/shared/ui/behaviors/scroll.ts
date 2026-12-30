// The tab list's scroll position, one per window (content/core.ts, "one
// sidebar for the window"; background/scroll.ts): `m-scroll="tabs"` marks
// the list that scrolls. It opens where the window's list last was (asked
// of the background once the list is drawn, and again whenever the page is
// shown: every page draws its own sidebar), and a scroll of the user's is
// saved (`setSidebarScroll`), at most every SAVE_MS, and at once before a
// switch (the next page asks for it at once) or as the page is left. A
// position asked for that comes back after the user scrolled is dropped.
// A space switched to starts from its top. A row brought in front within the
// space by anything but a press on it (a key, the command bar, a tab opened)
// is scrolled into sight, just enough (`follow`), a favorite in a grid of its own that scrolls too.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import { litRows, type LitRow } from './tab-keys.ts';
import { isPrivateWindow } from '../private-window.ts';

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
  // (Nor for one that has left, moved to another space say: its copy fades where it was, ui/row-motion.ts.)
  const ROW_SHOWN = ':is(.tab, .pin, .split-row, .new-tab-row).active:not(.m-row-ghost, .m-drag-ghost)';
  function shownRow(): HTMLElement | null {
    const row = watched?.querySelector<HTMLElement>(ROW_SHOWN) ?? null;
    return row && row.getBoundingClientRect().height > 0 ? row : null;
  }
  let waits = false; // (for a slide of the Library to be over: reading its boxes lays the page out once more in each frame of it)
  function arrows() {
    if (!watched || !up || !down) return;
    waits = !!view.rootElement()?.hasAttribute('m-library-swipe');
    if (waits) return;
    const row = watched.clientHeight < 76 ? null : shownRow();
    const r = row?.getBoundingClientRect(), box = watched.getBoundingClientRect();
    edge();
    const hideUp = !r || r.bottom > box.top + 1;
    const hideDown = !r || r.top < box.bottom - 1;
    if (up.hidden !== hideUp) show(up, !hideUp);
    if (down.hidden !== hideDown) show(down, !hideDown);
  }
  // (`m-list-more` on the theme's root: rows go on under the bottom bar, which has its edge then, as Arc's. Those of the list sliding
  // in, once it has most of the sidebar.)
  let coming: Element | null = null;
  function edge() {
    const el = coming ?? watched;
    if (el) view.rootElement()?.toggleAttribute('m-list-more', (el.lastElementChild?.getBoundingClientRect().bottom ?? 0) > el.getBoundingClientRect().bottom + 1);
  }
  // It comes softly, in every theme: it's there all at once as a row goes out of sight, or a long list has slid in.
  const JUMP_MS = 140;
  function show(arrow: HTMLElement, on: boolean) {
    arrow.hidden = !on;
    if (!on || rt.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    try { arrow.animate([{ opacity: 0, offset: 0 }], { duration: JUMP_MS, easing: 'ease', id: 'jump' }); } catch { /* (none here: it's there at once) */ }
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
  // (A private window's list is where it's left: the app keeps nothing of it.)
  const keeps = () => !isPrivateWindow(rt.state);
  function restore() {
    if (!keeps()) return;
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
    if (keeps()) void rt.host.send('setSidebarScroll', { top, ...where() });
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
  let at = ''; // where the pointer is: what scrolls under a still one makes WebKit send a move of its own
  const place = (e: MouseEvent) => `${e.clientX},${e.clientY}`;
  rt.listen(container, 'wheel', (e: WheelEvent) => {
    endFollow();
    at = place(e);
    if (e.ctrlKey || !(e.target instanceof Element) || !e.target.closest('[m-resize]')) return;
    const el = list();
    if (!el || el.scrollHeight <= el.clientHeight) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
    el.scrollBy({ top: e.deltaY * k, behavior: 'instant' });
  }, { capture: true, passive: true });
  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    const now = place(e), moved = now !== at;
    at = now;
    if (moved && shownTimer != null && !e.buttons && e.target instanceof Element && e.target.closest('[m-resize]')) hideScroller();
  }, { capture: true, passive: true });

  // ---- the row in front kept in sight ----
  let front: { space: string, row: string | null } | null = null;
  let touched = -Infinity; // the person's last press in the list, or scroll of it
  let following: Timer | null = null; // the list on its way to it: its scroll events are Margin's
  const endFollow = () => { clearTimeout(following); following = null; };
  rt.listen(container, 'pointerdown', (e: PointerEvent) => { if (e.target instanceof Node && list()?.contains(e.target)) touched = Date.now(); }, { capture: true, passive: true });
  // The shown row's identity: a split's, a favorite's, a pin's, or a tab's item (the same before and after it opens); the
  // one the tab keys landed on, where two are shown (a pin whose page is a split's pane). Null: New Tab, or a page with no row.
  function frontRow(vm: ViewModel): LitRow | null {
    const lit = litRows(vm, rt.state), landed = rt.behaviors.tabKeys?.landed();
    return lit.find((r) => r.key === landed) ?? lit[0] ?? null;
  }
  function follow(vm: ViewModel) {
    const row = frontRow(vm);
    // (A space switched to: from its top, its row noted once it's drawn in front.)
    if (front?.space !== vm.space.id) { front = { space: vm.space.id, row: row?.key ?? null }; return; }
    if (!row || front.row === row.key) return;
    const was = front.row, keys = rt.behaviors.tabKeys, byKey = keys?.landed() === row.key;
    front.row = row.key;
    // (By a key the row is always followed: from a page with no row, and just after a scroll of the person's too.)
    if ((was == null || Date.now() - touched < 600) && !byKey) return;
    if (rt.behaviors.drag?.active() || rt.behaviors.swipe?.busy?.()) return;
    // (At once while the keys go on: a smooth scroll begun again at each press never gets there.)
    const behavior = (byKey && keys.running()) || rt.win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    // A private window has no drag handle. Its action carries its id.
    const el = list(), rows = (row.key.startsWith('private:')
      ? view.actionElements('private.show').filter((r) => view.actionOf(r)?.arg === row.id)
      : view.marked('m-drag').filter((r) => view.subjectOf(r)?.id === row.id && !r.classList.contains('m-drag-ghost'))) as HTMLElement[];
    const at = el && rows.find((r) => el.contains(r));
    if (el && at) into(el, at, behavior);
    else for (const r of rows) reveal(r, behavior);
  }
  // Whether a row is in the list's sight, and else where the list goes for it: just enough.
  function outOfSight(el: HTMLElement, at: HTMLElement): number | null {
    if (!at.offsetHeight) return null;
    // (Its place as laid out: it may still be moving there.)
    let y = 0;
    let n: Element | null = at;
    while (n && n !== el && n instanceof HTMLElement && el.contains(n)) { y += n.offsetTop; n = n.offsetParent; }
    if (n !== el) y -= el.offsetTop;
    // (Its `scroll-padding`: what the theme has lying over the list's ends, a player say.)
    const css = rt.win.getComputedStyle(el), above = parseFloat(css.scrollPaddingTop) || 0, below = parseFloat(css.scrollPaddingBottom) || 0;
    const height = at.offsetHeight, room = Math.min(height, Math.max(0, (el.clientHeight - above - below - height) / 2));
    if (y + 1 >= el.scrollTop + above && y + height - 1 <= el.scrollTop + el.clientHeight - below) return null; // (laid out between points)
    return Math.max(0, y < el.scrollTop + above ? y - room - above : y + height + room + below - el.clientHeight);
  }
  function into(el: HTMLElement, at: HTMLElement, behavior: ScrollBehavior) {
    const to = outOfSight(el, at);
    if (to == null) return;
    endFollow();
    following = setTimeout(endFollow, 700);
    el.scrollTo({ top: to, behavior });
  }
  // A row outside the list (a favorite): into sight in whatever it's scrolled by, either way, up to the theme's root, with
  // a little of what's past it (the grid's own padding at an end).
  const EDGE = 8;
  function reveal(row: HTMLElement, behavior: ScrollBehavior) {
    const root = view.rootElement();
    for (let box = row.parentElement; box && root?.contains(box) && box !== root; box = box.parentElement) {
      const wide = box.scrollWidth - box.clientWidth > 1, tall = box.scrollHeight - box.clientHeight > 1;
      if (!wide && !tall) continue;
      const css = rt.win.getComputedStyle(box);
      if (!/auto|scroll/.test(`${css.overflowX} ${css.overflowY}`)) continue;
      const r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
      const left = b.left + box.clientLeft + (parseFloat(css.scrollPaddingLeft) || 0), right = b.left + box.clientLeft + box.clientWidth - (parseFloat(css.scrollPaddingRight) || 0);
      const top = b.top + box.clientTop + (parseFloat(css.scrollPaddingTop) || 0), bottom = b.top + box.clientTop + box.clientHeight - (parseFloat(css.scrollPaddingBottom) || 0);
      const dx = !wide ? 0 : r.left < left ? r.left - left - EDGE : r.right > right ? Math.min(r.right - right + EDGE, r.left - left) : 0;
      const dy = !tall ? 0 : r.top < top ? r.top - top - EDGE : r.bottom > bottom ? Math.min(r.bottom - bottom + EDGE, r.top - top) : 0;
      if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) box.scrollBy({ left: dx, top: dy, behavior });
    }
  }

  // Scroll events don't bubble: listened for in the capture phase.
  rt.listen(container, 'scroll', (e: Event) => {
    const el = list();
    if (!el || e.target !== el) return;
    if (watched) arrows();
    if (settingScroll) { settingScroll = false; return; }
    if (!following) { showScroller(el); touched = Date.now(); }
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
      follow(vm);
    },
    /** A slide of the Library is over. */
    settled() { if (waits) arrows(); },
    /** The list sliding in has most of the sidebar; null: this one again (over, or turned round). */
    coming(el: Element | null) {
      if (coming === el || !size) return;
      coming = el;
      // The knob goes with the list it belongs to. A turn back shouldn't bring it up again.
      if (coming && shownTimer != null) hideScroller();
      edge();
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
      hideScroller(); // (a knob still shown was the list's before: it stood where that one had been scrolled to)
      scroller()?.style.removeProperty('--m-scroller-top'); // (BeOS's arrow over the list: more rows above, in one that's at its top)
      const el = list();
      if (el && el.scrollTop !== 0) { settingScroll = true; el.scrollTop = 0; }
      top = 0;
      clearTimeout(saveTimer);
      saveTimer = null;
      if (keeps()) void rt.host.send('setSidebarScroll', { top: 0, ...where() });
    },
    /** What's in one of the list's rows brought into sight (a name about to be typed), its row whole, at once. In sight
     *  already it stays where it is, though its row may reach past the list's end: nothing moves as a name's edited. */
    reveal(at: Element) {
      const el = list();
      const own = view.behaviorAt(at, 'm-drag')?.el as HTMLElement | undefined;
      // (An open folder's element can hold its rows too: its name then.)
      const row = own && own.offsetHeight < 80 ? own : at as HTMLElement;
      const to = el?.contains(row) && outOfSight(el, at as HTMLElement) != null ? outOfSight(el, row) : null;
      if (el && to != null) { endFollow(); el.scrollTo({ top: to, behavior: 'instant' }); }
    },
    /** Whether a row of the list is out of its sight (none drawn: it is). */
    hides(at: Element | null | undefined) {
      const el = list();
      return !!el && (!at || (el.contains(at) && outOfSight(el, at as HTMLElement) != null));
    },
    /** The list's element (drag and drop scrolls it near its edges). */
    element: list,
    busy: () => false,
    destroy() { observe(null); clearTimeout(saveTimer); clearTimeout(shownTimer); endFollow(); },
  };
}
