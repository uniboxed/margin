// A hidden sidebar, brought out over the page (content/layout.ts before
// Margin 2): `m-peek="left|right|top|bottom"` marks the theme's hover zone at
// that edge of the window. The pointer against that edge brings the sidebar out
// (`window.sidebar` 'peek') at once, resting in the zone a moment later (one on
// its way through doesn't, nor one with a button held: a selection, a scroll
// bar). The zone's size is today's reveal zone (shared/view.ts revealZone:
// 10 px, 24 px in a full-screen window, where Safari's own sidebar opens at the
// very edge), given to the theme as `--m-reveal-zone` on the zone.
//
// Out by the pointer, where the pointer is decides, and nothing else
// (`where`): on the sidebar, what hangs from it (a menu, a folder's card), or
// between it and the window's edge, it stays; a few pixels off it, beside it or
// over the window's edge, NEAR_MS; anywhere else (the page, one of Margin's own
// pages or a notice over it, out of the window), HIDE_DELAY_MS. Not while something is under way in it
// (renaming, a drag, a menu: rt.busy), and decided at once when that's over,
// also with no move: the last place is kept (`at`), and looked at again
// whenever something is drawn. The hosts hand the places in (runtime.pointer,
// pointerLeft): Margin.app while it's out also with no move, a few times a
// second (MarginWindowController.swift `watchPointer`).
//
// The host can bring it out too (runtime.sidebar): the show/hide key
// ('toggle': it stays until the key again, Escape, or a press on the page; once
// the pointer has been on it, it goes with the pointer too, as a hovered one:
// decisions/2026-12-29-peek-goes-with-the-pointer.md), and a moment after a
// space switch by key ('flash').
//
// What's opened in the sidebar itself brings a hidden one out first (`bringOut`: the command bar's New Space, Rename Tab,
// New Folder…): it was opened out of sight, its field with no keys. Create a Space keeps it out until it closes, a name
// or a space's card until it's done. The Library, wider than the sidebar, docks it as long as it's open (view-model.ts).
//
// A theme drawn in place of another (a switch to a space of another theme, from the sidebar itself) takes over from the
// one before: `kept`.
import type { Rt } from '../runtime.ts';
import { edgeOn } from '../sidebar-side.ts';
import type { ViewModel } from '../view-model.ts';
import * as V from '../../../../extension/shared/view.ts';

/** Off the sidebar: gone this soon. */
export const HIDE_DELAY_MS = 150;
/** Off it by less than NEAR_PX, over the window's edge too: a hand that slipped, or on its way back. */
export const NEAR_MS = 600;
const NEAR_PX = 16;
/** In the zone, not against the edge itself: this long. */
export const REVEAL_MS = 80;
const EDGE_PX = 2;
/** Past the window's edge the zone is at (a throw that went over it): as beside the sidebar. */
const PAST_PX = 40;
/** Come out, it's there this long at least: a glimpse is a flicker. */
const SHOWN_MS = 300;
/** Something under way in it: looked at again this often. */
const BUSY_MS = 100;
/** No button held for this long, a press still under way: its release went unheard. */
const LOST_MS = 400;
const MOVED_PX = 4;
/** Put away or let go with the pointer in the zone: so long after, one against the edge is meant again. */
const AGAIN_MS = 300;
export const FLASH_MS = 1200;
/** Out by the top edge of a page that's alone: the sidebar can be a way off from there. */
export const TOP_HIDE_MS = 1500;
const TOP_PX = 2;
/** The strip over a window that fills the rest of the display (the menu bar's, beside the camera), at its highest. */
const STRIP_PX = 60;
/** A gap between the sidebar and the window's edge above or below it, at its widest: still on it. */
const GAP_PX = 40;
/** What hangs from the sidebar, wherever the theme draws it. */
const HANGS = 'm-folder-card, m-menu, m-editor, m-picker, m-prompt';
/** What's the page's or lies over it, for a theme that doesn't say which part its sidebar is. */
const PAGES = 'm-page, m-launcher, m-page-loader, m-page-toolbar, m-toast, m-notice, m-preview, m-palette';

type Why = 'hover' | 'toggle' | 'flash';
type Edge = 'left' | 'right' | 'top' | 'bottom';
/** Where the pointer was last (the container's coordinates); `by`: out of the window, by that side (`gone`: nowhere near). */
type At = { x: number, y: number, by: Edge | 'gone' | null };
const GONE: At = { x: 0, y: 0, by: 'gone' };
/** What a runtime leaves the next one (another theme drawn in this one's place). */
export type PeekKept = { reason: Why, at: At | null, byTop: boolean, byKey: boolean };

export function installPeek(rt: Rt, kept: PeekKept | null = null) {
  const { view, win, container } = rt;
  // Why it's out: the pointer at the edge ('hover': it goes with the pointer),
  // the show/hide key ('toggle'), a moment after a space switch by key
  // ('flash'). Null: not out.
  let reason: Why | null = kept?.reason ?? null;
  let at: At | null = kept?.at ?? null; // (null: not known)
  let timer: Timer | null = null; // when it's looked at next
  let offAt = 0; // off the sidebar since then (0: on it)
  let outAt = -Infinity;
  // Out by the page's top edge, the pointer not on the sidebar yet.
  let byTop = kept?.byTop ?? false;
  let byKey = kept?.byKey ?? false; // brought out by its key, wherever the pointer has been since: Escape takes it back
  let resting: Timer | null = null; // in the zone, not against the edge
  // Not brought out by resting in the zone before the pointer has left that: put away with the pointer in it, or a button
  // held there, since when; and whether the pointer has been against the edge all the time since.
  let barredAt: number | null = null, stuck = false;
  let unsureTill = -Infinity; // hidden, where the pointer is not known: a place in the zone told by then is where it rested
  let was: string | null = null; // the sidebar as last drawn
  let flashTimer: Timer | null = null;
  let drawnZone = '';
  // Out for Create a Space: asked for, then open; over with it.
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
  const edges = () => view.marked('m-peek').map((el) => edgeOn(view.behaviorOf(el)!.attrs['m-peek'], rt.themeInfo.layout, rt.vm?.window.side ?? 'left')) as Edge[];
  const size = () => {
    if (container.nodeType === 9) return { width: win.innerWidth, height: win.innerHeight, left: 0, top: 0 };
    const r = (container as ShadowRoot).host.getBoundingClientRect();
    return { width: r.width, height: r.height, left: r.left, top: r.top };
  };
  // How far past the window's edge `by` a place is (less than 0: before it).
  const past = ({ x, y }: { x: number, y: number }, by: Edge, { width, height } = size()) => (by === 'left' ? -x : by === 'right' ? x - width : by === 'top' ? -y : y - height);
  // (With the page alone, its top edge itself too: where the window's buttons are looked for, nothing of Margin's in sight.)
  const atTop = (p: At) => rt.ui.fullPage === true && (p.by == null ? p.y <= TOP_PX
    // (Where the menu bar keeps a strip over the window, the display's top edge is in that, out of the window: gone up into it.)
    : p.by === 'top' && p.y <= TOP_PX && p.y >= -STRIP_PX && p.x >= 0 && p.x <= size().width);
  // Whether a place is within `px` of one of the edges the sidebar comes out at; out of the window, a throw past that one.
  const within = (p: At, px: number) => {
    if (p.by === 'gone') return false;
    const box = size();
    return edges().some((edge) => { const d = past(p, edge, box); return d >= -px && (p.by == null || p.by === edge && d <= PAST_PX); });
  };
  const inZone = (p: At, target?: Element | null) => atTop(p) || within(p, zonePx() / (rt.scale?.() || 1)) || !!target && !!view.behaviorAt(target, 'm-peek');
  // Against the edge itself: meant, however fast it came.
  const against = (p: At) => atTop(p) || p.by == null && within(p, EDGE_PX / (rt.scale?.() || 1));

  // ---- the sidebar, and where the pointer is by it ----

  // The theme's parts the spaces are swiped over (the sidebar; the Library in its place), as they're there.
  const parts = () => {
    const swiped = view.marked('m-swipe').filter((el) => view.behaviorOf(el)?.attrs['m-swipe'] === 'spaces');
    return swiped.length ? swiped : view.marked('m-resize-box').filter((el) => el.getAttribute('m-resize-box') === 'width');
  };
  function isOn(target: Element) {
    if (!view.owns(target)) return false;
    if (view.behaviorAt(target, 'm-peek') || target.closest(HANGS)) return true;
    const its = parts(), root = view.rootElement();
    if (!its.length) return target !== root && !target.closest(PAGES);
    // (Its box, and what a theme has around it, short of what holds the page too.)
    return its.some((el) => {
      let whole: Element = el;
      for (let up = el.parentElement; up && up !== root && !(view.pageEl && up.contains(view.pageEl)); up = up.parentElement) whole = up;
      return whole.contains(target);
    });
  }
  // How far a place is off the sidebar's box (0: on it), the room between it and the window's edge counted as its.
  function off(p: At) {
    const { width, height, left, top } = size(), its = edges();
    let least = Infinity;
    for (const el of parts()) {
      const r = el.getBoundingClientRect(), look = getComputedStyle(el);
      // (The Library, out of sight; a part as large as the window says nothing.)
      if (!r.width || !r.height || look.visibility === 'hidden' || look.pointerEvents === 'none' || r.width * r.height > 0.9 * width * height) continue;
      const box = { l: r.left - left, t: r.top - top, r: r.right - left, b: r.bottom - top };
      if (box.r < 0 || box.l > width || box.b < 0 || box.t > height) continue;
      if (its.includes('left')) box.l = 0;
      if (its.includes('right')) box.r = width;
      if (its.includes('top') || box.t <= GAP_PX) box.t = 0;
      if (its.includes('bottom') || height - box.b <= GAP_PX) box.b = height;
      least = Math.min(least, Math.max(box.l - p.x, p.x - box.r, box.t - p.y, p.y - box.b, 0));
    }
    return least;
  }
  function where(p: At | null, target?: Element | null): 'on' | 'near' | 'away' {
    if (!p || p.by === 'gone') return 'away';
    // (Over the window's edge: a push past the one it came out at, or a slip over the top on the way to the window's buttons.)
    if (p.by) return inZone(p) || off(p) <= NEAR_PX ? 'near' : 'away';
    if (inZone(p, target)) return 'on';
    const box = size();
    const under = target ?? (container as Document | ShadowRoot).elementFromPoint?.(p.x + box.left, p.y + box.top) ?? null;
    if (under && isOn(under)) return 'on';
    const by = off(p);
    return by === 0 ? 'on' : by <= NEAR_PX ? 'near' : 'away';
  }

  // ---- in and out ----

  const stopFlash = () => { clearTimeout(flashTimer); flashTimer = null; };
  const stopResting = () => { clearTimeout(resting); resting = null; };
  const wait = (ms: number) => { clearTimeout(timer); timer = setTimeout(look, Math.max(0, ms)); };
  // Something under way in it. (Create a Space stays open in it, whatever brought it out. The panels over the page are none of
  // its own: the media list, Boosts, Easels, a site's controls opened from the page's toolbar.)
  const busy = () => {
    const { activity, boosts, easels, toolbar } = rt.behaviors, from = toolbar?.hangsFrom?.();
    return rt.busy(activity, boosts, easels, from && !isOn(from) ? toolbar : null) || !!rt.ui.newSpace || page === 'asked';
  };

  /** whether it's out */
  function showFor(why: Why): boolean {
    if (!hidden() && reason == null) return false; // docked (Keep open): nothing to bring out
    if (why === 'toggle') byKey = true;
    out(why);
    return true;
  }
  function out(why: Why) {
    // Toggled out, it stays toggled; hovered or flashed, a toggle takes it over.
    if (reason == null) outAt = performance.now();
    if (reason !== 'toggle' || why === 'toggle') reason = why;
    offAt = 0;
    stopResting();
    if (why !== 'flash') stopFlash();
    if (rt.ui.sidebar !== 'peek') rt.setUi({ sidebar: 'peek' });
  }
  function reset() {
    clearTimeout(timer);
    timer = null;
    stopFlash();
    stopResting();
    reason = page = null;
    byTop = byKey = false;
    offAt = 0;
  }
  function hide() {
    reset();
    if (rt.ui.sidebar === 'peek') rt.setUi({ sidebar: null });
  }
  // Out by the pointer: whether it stays, by where that is now; asked at each place told, at each drawing, and again as
  // long as it's off the sidebar.
  function look(target?: Element | null) {
    clearTimeout(timer);
    timer = null;
    // (The Library docks it as long as that's open: where the pointer is as it closes decides, `afterRender`.)
    if (rt.destroyed || reason !== 'hover' || forLibrary()) return;
    const its = where(at, target);
    if (its === 'on') {
      offAt = 0;
      if (!atTop(at!)) byTop = false;
      return;
    }
    const now = performance.now();
    offAt ||= now;
    if (busy()) return wait(BUSY_MS);
    const due = Math.max(offAt + (byTop ? TOP_HIDE_MS : its === 'near' ? NEAR_MS : HIDE_DELAY_MS), outAt + SHOWN_MS);
    if (due > now) return wait(due - now);
    hide();
  }
  /** A place of the pointer, from its own events or the host's word (`target`: what's there, where that's known). */
  function moved(p: At, held: boolean, target?: Element | null) {
    // (Docked, nothing to bring out or put away. The app tells no places then: the last one it told is no longer it.)
    if (reason == null && !hidden()) { at = rt.host.windowHover ? null : p; return; }
    at = p;
    if (reason == null) return zoned(p, held, target);
    // Flashed or toggled out, the pointer on it: it goes with the pointer from here.
    if (reason !== 'hover' && !page && where(p, target) === 'on') { reason = 'hover'; stopFlash(); }
    look(target);
  }
  function bar(p: At | null) { barredAt = performance.now(); stuck = !!p && against(p); stopResting(); }
  function zoned(p: At, held: boolean, target?: Element | null) {
    const now = performance.now();
    // (Out of the window it isn't brought out: the pointer went over the edge to a display beside it, or another window came over it.)
    if ((p.by && !atTop(p)) || !inZone(p, target)) { barredAt = null; unsureTill = -Infinity; return stopResting(); }
    if (held || now < unsureTill) return bar(p);
    const edge = against(p);
    if (barredAt == null && edge) { byTop = atTop(p); return void showFor('hover'); }
    // Barred: only against the edge itself, come to it since, or still pushed against it a while after.
    const soon = barredAt == null ? 0 : barredAt + AGAIN_MS - now;
    if (barredAt != null && (!edge || (stuck && soon > 0))) { stuck &&= edge; return stopResting(); }
    resting ??= setTimeout(() => {
      resting = null;
      if (rt.destroyed || reason != null || !hidden() || !at || !(barredAt == null ? inZone(at, target) : against(at))) return;
      byTop = atTop(at);
      showFor('hover');
    }, Math.max(REVEAL_MS, soon));
  }

  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const { left, top } = size();
    moved({ x: e.clientX - left, y: e.clientY - top, by: null }, e.buttons !== 0, e.target as Element);
  }, { passive: true });
  // The pointer left the window: by the side it's nearest to. (Margin.app says so itself, and where it goes from there: its
  // panel lets the pointer through to the page, which is no leaving.)
  if (!rt.host.windowHover) rt.listen(rt.doc, 'mouseout', (e: MouseEvent) => {
    if (e.relatedTarget) return;
    const box = size();
    leftAt(e.clientX - box.left, e.clientY - box.top);
  });
  function leftAt(x: number, y: number) {
    const box = size();
    const by = (['left', 'right', 'top', 'bottom'] as const).reduce((a, b) => (past({ x, y }, b, box) > past({ x, y }, a, box) ? b : a));
    moved({ x, y, by }, false);
  }
  // Pressed anywhere but on it: a sidebar the key brought out goes too. (Create a Space stays till it's done or closed.)
  function pressedAway() {
    if (reason == null || page || rt.ui.newSpace) return;
    reason = 'hover';
    at = GONE;
    offAt = outAt = -Infinity;
    look();
    bar(null);
  }
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    const { left, top } = size();
    press = { id: e.pointerId, x: e.clientX - left, y: e.clientY - top };
    stopFree();
    if (reason === 'toggle' && !isOn(e.target as Element)) pressedAway();
  }, true);
  // A press whose release never came (let go in Mission Control, or as its window went) would hold a drag, and the sidebar
  // with it, for good. Margin.app says where the pointer is and whether a button is held: cancelled then, as a browser does.
  // (Its release can still be on its way to the page: only after LOST_MS with none, whether the pointer moves on or lies still.
  // A place where the press was says nothing: it can be from just before that.)
  let press: { id: number, x: number, y: number } | null = null, free: Timer | null = null;
  const stopFree = () => { clearTimeout(free); free = null; };
  for (const type of ['pointerup', 'pointercancel']) rt.listen(rt.doc, type, () => { press = null; stopFree(); }, true);
  function released(x: number, y: number) {
    if (!press || !rt.host.windowHover || Math.hypot(x - press.x, y - press.y) < MOVED_PX) return;
    free ??= setTimeout(() => {
      free = null;
      if (!press || rt.destroyed) return;
      (view.rootElement() ?? container).dispatchEvent(new (win as Window & typeof globalThis).PointerEvent('pointercancel', { pointerId: press.id, pointerType: 'mouse', isPrimary: true, bubbles: true, composed: true }));
      press = null;
    }, LOST_MS);
  }
  // Brought out by its key: Escape takes it back (not one a menu, the palette or an edit takes).
  rt.listen(rt.doc, 'keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && byKey && !rt.ui.palette?.open && !rt.ui.menu && !busy()) hide();
  }, true);

  return {
    afterRender(vm: ViewModel) {
      // Keep open turned on while it's out: it docks.
      if (vm.window.pinnedOpen && rt.ui.sidebar === 'peek') { reset(); rt.setUi({ sidebar: null }); return; }
      const now = vm.window.sidebar;
      // (Docked, where the pointer goes isn't followed. Hidden by a key or a press with the pointer resting at the edge, it
      // doesn't come straight back.)
      if (now === 'open' && !reason && rt.host.windowHover) at = null;
      if (now === 'hidden' && was && was !== 'hidden') {
        barredAt = null;
        if (!at) unsureTill = performance.now() + SHOWN_MS;
        else if (!at.by && inZone(at)) bar(at);
      }
      // (The Library closed, that docked it: where the pointer is decides, at once.)
      if (now === 'peek' && was === 'open' && reason === 'hover') { offAt = -Infinity; clearTimeout(timer); timer = null; }
      was = now;
      if (page) {
        if (rt.ui.newSpace) page = 'open';
        else if (page === 'open') { page = null; reason = 'hover'; offAt = -Infinity; }
      }
      // (What's under a still pointer may be another thing now: the Library closed, a card gone, a menu.)
      if (reason === 'hover' && !timer) wait(offAt < 0 ? 0 : BUSY_MS);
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
     * (only clicks), and the positions it hands in are all peek has. `held`: a
     * button is down.
     */
    pagePointer({ x, y, held = false }: { x: number, y: number, held?: boolean }) {
      if (held) stopFree(); else released(x, y);
      moved({ x, y, by: null }, held);
    },
    /** The pointer is out of the window, at `x`, `y` (`held`: a button is down); `gone`: nowhere it could come back from soon (another Desktop, another window over it). */
    pageLeft({ x, y, held = false, gone = false }: { x: number, y: number, held?: boolean, gone?: boolean }) {
      if (!gone) { if (held) stopFree(); else released(x, y); return leftAt(x, y); }
      if (reason === 'hover') offAt = outAt = -Infinity;
      moved(GONE, false);
    },
    pressedAway,
    showFor,
    hide,
    /** Something in the sidebar is about to open: a hidden sidebar out for it, one that's there left as it is. */
    bringOut(what: 'page' | 'edit') {
      // (Create a Space from the Library: the sidebar docked for that one goes with it.)
      if (what === 'page' && (hidden() || forLibrary())) { page = 'asked'; out('toggle'); }
      if (what === 'edit' && hidden()) { out('hover'); look(); }
    },
    /**
     * The show/hide key: with Keep open on, it turns it off (the sidebar
     * goes); with the page alone, back from that; out over the page, it goes back; else it comes out until the
     * key again, Escape or a press on the page. The Library goes with it.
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
    /** Where the sidebar will stand when the Library slides off it. Its own box is out of sight until then. */
    overSidebar: (width: number) => !!at && (atTop(at) || within(at, width)),
    /** For the runtime of the theme drawn next in this one's place; null: not out. */
    kept: (): PeekKept | null => (reason && rt.ui.sidebar === 'peek' ? { reason: reason === 'flash' || page ? 'hover' : reason, at, byTop, byKey } : null),
    busy: () => false,
    destroy() { clearTimeout(timer); stopFlash(); stopResting(); stopFree(); },
  };
}
