// A hidden sidebar, brought out over the page (content/layout.ts before
// Margin 2): `m-peek="left|right|top|bottom"` marks the theme's hover zone at
// that edge of the window. The pointer in it brings the sidebar out
// (`window.sidebar` 'peek'); the pointer over the page again (or over the
// theme's bare background, its root) hides it HIDE_DELAY_MS later, unless it
// comes back first, and not while something is under way in the sidebar
// (renaming, a drag, a menu: rt.busy). Leaving the window hides it too,
// unless it left through the reveal edge. The zone's size is today's reveal
// zone (shared/view.ts revealZone: 10 px, 24 px in a full-screen window,
// where Safari's own sidebar opens at the very edge), given to the theme as
// `--m-reveal-zone` on the zone.
//
// The host can bring it out too (runtime.sidebar): the show/hide key
// ('toggle': it stays until the key again, Escape, or a click on the page,
// which the host reports with hide()), and a moment after a space switch by
// key ('flash').
//
// What's opened in the sidebar itself brings a hidden one out first (`bringOut`: the command bar's New Space, Rename Tab,
// New Folder…): it was opened out of sight, its field with no keys. Create a Space keeps it out until it closes, a name
// or a space's card until it's done. The Library, wider than the sidebar, docks it as long as it's open (view-model.ts).
//
// Where the page gets the pointer's events rather than the UI (a page under
// the in-page host's shadow root; the browser's page area under the app's
// window), the host hands its positions in (runtime.pointer, pointerLeft).
import type { Rt } from '../runtime.ts';
import { edgeOn } from '../sidebar-side.ts';
import type { ViewModel } from '../view-model.ts';
import * as V from '../../../../extension/shared/view.ts';

export const HIDE_DELAY_MS = 300;
export const FLASH_MS = 1200;
/** Out by the top edge of a page that's alone: the sidebar can be a way off from there. */
export const TOP_HIDE_MS = 1500;
const TOP_PX = 2;
/** The strip over a window that fills the rest of the display (the menu bar's, beside the camera), at its highest. */
const STRIP_PX = 60;

export function installPeek(rt: Rt) {
  const { view, win, container } = rt;
  // Why it's out: the pointer at the edge ('hover': it goes once the pointer
  // is over the page again), the show/hide key ('toggle'), a moment after a
  // space switch by key ('flash'). Null: not out.
  let reason: 'hover' | 'toggle' | 'flash' | null = null;
  let hideTimer: Timer | null = null;
  // Out by the page's top edge, the pointer not on the sidebar yet.
  let byTop = false;
  let flashTimer: Timer | null = null;
  let drawnZone = '';
  // Out for Create a Space: asked for, then open, and gone with it.
  let page: 'asked' | 'open' | null = null;

  // The zone's size in Margin's pixels; positions come in the page's (rt.scale). Read once, again only after the window's
  // size changed: WebKit asks its app for a window's outer size and its screen's, and the page waits for the answer
  // (Margin.app's main thread, busiest as a space is switched). Read at every drawing and every pointer position, it
  // held the page 4-42 ms each time, three or four times a switch (2026-12-11, timed: the swipe's settle stalled).
  let zone: number | null = null;
  const zonePx = () => (zone ??= V.revealZone({ outerWidth: win.outerWidth, outerHeight: win.outerHeight, screenWidth: win.screen?.width ?? 0, screenHeight: win.screen?.height ?? 0 }));
  rt.listen(win, 'resize', () => { zone = null; });
  const hidden = () => rt.vm?.window.sidebar === 'hidden';
  // Docked for the Library alone: hidden again as it closes.
  const forLibrary = () => !!rt.ui.library?.open && !rt.vm?.window.pinnedOpen && !rt.vm?.window.pageOutside && !(rt.host as { sidebarDocked?: boolean }).sidebarDocked;
  // (marked: each has its behaviors. Each as it is with the sidebar on its side: ui/sidebar-side.ts.)
  const edges = () => view.marked('m-peek').map((el) => edgeOn(view.behaviorOf(el)!.attrs['m-peek'], rt.themeInfo.layout, rt.vm?.window.side ?? 'left'));
  const size = () => {
    if (container.nodeType === 9) return { width: win.innerWidth, height: win.innerHeight };
    const r = (container as ShadowRoot).host.getBoundingClientRect();
    return { width: r.width, height: r.height, left: r.left, top: r.top };
  };
  // Whether a point (the container's coordinates) is in the reveal zone of one of the theme's edges.
  // (With the page alone, its top edge itself too: where the window's buttons are looked for, nothing of Margin's in sight.)
  const atTop = (y: number) => rt.ui.fullPage === true && y <= TOP_PX;
  const atEdge = (x: number, y: number) => {
    if (atTop(y)) return true;
    const px = zonePx() / (rt.scale?.() || 1);
    const { width, height } = size();
    return edges().some((edge) => (edge === 'left' ? x <= px : edge === 'right' ? x >= width - px : edge === 'top' ? y <= px : y >= height - px));
  };
  const stopFlash = () => { clearTimeout(flashTimer); flashTimer = null; };

  /** whether it's out */
  function showFor(why: 'hover' | 'toggle' | 'flash'): boolean {
    if (!hidden() && reason == null) return false; // docked (Keep open): nothing to bring out
    out(why);
    return true;
  }
  function out(why: 'hover' | 'toggle' | 'flash') {
    clearTimeout(hideTimer);
    hideTimer = null;
    // Toggled out, it stays toggled; hovered or flashed, a toggle takes it over.
    if (reason !== 'toggle' || why === 'toggle') reason = why;
    if (why !== 'flash') stopFlash();
    if (rt.ui.sidebar !== 'peek') rt.setUi({ sidebar: 'peek' });
  }
  const show = (top = false) => {
    if (top && reason == null) byTop = true;
    return showFor('hover');
  };
  function hide() {
    clearTimeout(hideTimer);
    hideTimer = null;
    stopFlash();
    reason = page = null;
    byTop = false;
    if (rt.ui.sidebar === 'peek') rt.setUi({ sidebar: null });
  }
  function reset() { clearTimeout(hideTimer); hideTimer = null; stopFlash(); reason = page = null; byTop = false; }
  // Waits while the sidebar is busy, and hides once that's done if the
  // pointer is still away (show cancels).
  function scheduleHide() {
    if (reason !== 'hover' || hideTimer) return;
    hideTimer = setTimeout(function tryHide() {
      if (rt.destroyed) return;
      if (rt.busy()) { hideTimer = setTimeout(tryHide, HIDE_DELAY_MS); return; }
      hideTimer = null;
      hide();
    }, byTop ? TOP_HIDE_MS : HIDE_DELAY_MS);
  }
  const stay = () => { byTop = false; if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } };

  // Over the theme: in a zone brings it out; over the sidebar keeps it; over
  // the page (`<m-page>` takes no pointer: the theme's root under it) or the
  // root's bare background hides it.
  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const target = (e.target as Element);
    if (view.behaviorAt(target, 'm-peek')) return void show();
    const inside = view.owns(target) && target !== view.rootElement() && target !== view.pageEl;
    // Flashed out, the pointer on it keeps it, as a hover.
    if (reason === 'flash' && inside) { reason = 'hover'; stopFlash(); }
    if (reason !== 'hover') return;
    if (inside) stay();
    else scheduleHide();
  }, { passive: true });
  // The pointer left the window: kept out only if it left through the reveal edge.
  rt.listen(rt.doc, 'mouseout', (e: MouseEvent) => {
    if (e.relatedTarget || reason !== 'hover') return;
    const box = size();
    if (!atEdge(e.clientX - (box.left ?? 0), e.clientY - (box.top ?? 0))) scheduleHide();
  });
  // Toggled out: Escape takes it back (not one a menu, the palette or an edit takes).
  rt.listen(rt.doc, 'keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && reason === 'toggle' && !rt.ui.palette?.open && !rt.ui.menu && !rt.busy()) hide();
  }, true);

  return {
    afterRender(vm: ViewModel) {
      // Keep open turned on while it's out: it docks.
      if (vm.window.pinnedOpen && rt.ui.sidebar === 'peek') { reason = page = null; clearTimeout(hideTimer); hideTimer = null; stopFlash(); rt.setUi({ sidebar: null }); return; }
      if (page) {
        if (rt.ui.newSpace) page = 'open';
        else if (page === 'open') return void hide();
      }
      const px = `${zonePx()}px`;
      const zones = view.marked('m-peek');
      const key = `${px}:${zones.length}`;
      if (key !== drawnZone || zones.some((z) => z.style.getPropertyValue('--m-reveal-zone') !== px)) {
        drawnZone = key;
        for (const z of zones) z.style.setProperty('--m-reveal-zone', px);
      }
    },
    /**
     * A position the host hands in: over the page (whose events the UI doesn't
     * get), or, from Margin.app, anywhere over its overlay: the app is never
     * the active app, so its web view may not hear the pointer moving at all
     * (only clicks), and the positions it hands in are all peek has. Over the
     * theme's own UI then, the same rules as its pointermove.
     */
    pagePointer({ x, y }: { x: number, y: number }) {
      if (atEdge(x, y)) return void show(atTop(y));
      const target = container.nodeType === 9 ? (container as Document).elementFromPoint(x, y) : null;
      if (target && view.behaviorAt(target, 'm-peek')) return void show();
      const inside = !!target && view.owns(target) && target !== view.rootElement() && target !== view.pageEl;
      if (reason === 'flash' && inside) { reason = 'hover'; stopFlash(); }
      if (reason !== 'hover') return;
      if (inside) stay();
      else scheduleHide();
    },
    pageLeft({ x, y }: { x: number, y: number }) {
      // (Where the menu bar keeps a strip over the window, the display's top edge is in that, out of the window: gone up into it.)
      if (rt.ui.fullPage === true && y < 0 && y >= -STRIP_PX && x >= 0 && x <= size().width) return void show(true);
      if (reason === 'hover' && !atEdge(x, y)) scheduleHide();
    },
    showFor,
    hide,
    /** Something in the sidebar is about to open: a hidden sidebar out for it, one that's there left as it is. */
    bringOut(what: 'page' | 'edit') {
      // (Create a Space from the Library: the sidebar docked for that one goes with it.)
      if (what === 'page' && (hidden() || forLibrary())) { page = 'asked'; out('toggle'); }
      if (what === 'edit' && hidden()) { out('hover'); scheduleHide(); }
    },
    /**
     * The show/hide key: with Keep open on, it turns it off (the sidebar
     * goes); with the page alone, back from that; out over the page, it goes back; else it comes out until the
     * key again, Escape or a click on the page. The Library goes with it.
     */
    toggle() {
      // (The page alone, the sidebar kept open otherwise: back to it.)
      if (rt.vm?.window.pinnedOpen || (rt.ui.fullPage && (rt.viewState()?.settings as { sidebarPinnedOpen?: boolean } | undefined)?.sidebarPinnedOpen)) return rt.dispatch('sidebar.toggle', undefined, 'behavior');
      if (forLibrary()) { reset(); rt.setUi({ sidebar: null }); return rt.behaviors.ends?.closeLibrary(); }
      if (reason) return void hide();
      showFor('toggle');
    },
    /** Out for `ms` (after a space switch by key), unless hovered or toggled meanwhile. */
    flash(ms = FLASH_MS) {
      if (reason && reason !== 'flash') return;
      if (!showFor('flash')) return;
      stopFlash();
      flashTimer = setTimeout(() => { flashTimer = null; if (reason === 'flash') hide(); }, ms);
    },
    /** Out of peek without a delay (Keep open turned on or off). */
    reset,
    reason: () => reason,
    busy: () => false,
    destroy() { clearTimeout(hideTimer); stopFlash(); },
  };
}
