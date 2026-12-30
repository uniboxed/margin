// Drag and drop (themes/arcadia/sidebar.js, "drag and drop (Arc)"), with the
// pointer's own events (not the browser's drag and drop, which can't animate
// the drop): `m-drag="tab|split|pin|folder"` marks a row that drags (its item is
// the innermost <m-for>'s), `m-drop="tabs|pins|folder|space"` where rows go
// (the tabs, the pinned area, a folder, a space's chip). Pressed and moved
// DRAG_START_PX, the row stays where it is (class `m-dragging`, the theme's
// root `m-dragging` and `m-drag-<kind>`) and a copy of it (`m-drag-ghost`)
// follows the pointer, a little smaller and under it (it slides out from the
// row over the first COPY_OUT_PX), so the mark stays in sight; where it would go is marked with `m-drop-before`,
// `m-drop-after` (a row; a favorite's tile too, with `m-drop-beside` where
// they stand side by side), `m-drop-into` (a folder, a chip, a list of no tabs for a pin
// to unpin) or `m-drop-end` (the pinned area's end). The rules are today's
// (ui/behaviors/drop-rules.ts); a drop runs the checked action for it, which
// sends moveTab, movePin, moveFolder, moveTabToSpace, moveToSpace, pinTab, pinFavorite or unpin. Let
// go, the copy waits for the list's new order and glides into the row's new
// place (`m-landing` on it until it's there); nowhere to go, Escape, or the
// page left, it glides back. Near the list's top or bottom edge, the list
// (`m-scroll="tabs"`) scrolls, down to its last row and no further. A tab drags here once it's the one in front
// (a press on another switches to it in a page: that page is on its way out).
// In Margin's own window a tab's, pin's or favorite's row also drops on the page (docs/FLEX-SPLIT.md step 2): the split behavior says
// where (ui/behaviors/split.ts dropAt: beside the page shown, between two panes, in a pane's place) and draws its mark
// (`m-drop-zone`); the drop runs `split.drop`, and the mark and the copy stay until the page shows the drop (the split
// with the row's pane, or its panes' loaders: split.ts keepDrop), so the screen Margin.app freezes for it still has
// them; then the mark goes and the copy fades into the page. (The pointer stays Margin's over the page's holes while the
// button is held: Margin.app's pass-through changes nothing then.) There a tab's row pressed doesn't switch before it
// drags (behaviors/press.ts: its switch waits; a drag begun drops it).
import type { Rt } from '../runtime.ts';
import { dropAction, dropTarget, type Target } from './drop-rules.ts';
import { favoriteRefusal, pinRefusal } from '../room.ts';
import { isPrivateWindow } from '../private-window.ts';

export const DRAG_START_PX = 4;
const GLIDE_MS = 300;
const FADE_MS = 180;
const LAND_WAIT_MS = 1200; // the new order not here by then: back where it was
// The copy beside the pointer: how far the pointer goes until it's there, how small it gets, where it stands.
const COPY_OUT_PX = 24;
const COPY_SCALE = 0.86;
const COPY_BESIDE_PX = 10;
const EDGE_PX = 36; // the list scrolls with the pointer this close to its edge
const MARKS = ['m-drop-before', 'm-drop-after', 'm-drop-into', 'm-drop-end', 'm-drop-beside'];

export function installDrag(rt: Rt) {
  const { view, doc, container, win } = rt;
  let pending: { kind: string, id: any, tab?: number | string, el: Element, pointerId: number, pointerType: string, x: number, y: number } | null = null;
  let dragging: any = null;
  let landing: any = null;
  let finishReturn: (() => void) | null = null;
  let droppedAt = -Infinity;
  let scrolling = 0;
  let marked: Element | null = null;
  // A copy dropped on the page, waiting for the page to show it (split.ts keepDrop) before it fades.
  let handing: HTMLElement | null = null;
  // Where the copy is moved to from its row's place, and how small (its transform).
  const copies = new WeakMap<HTMLElement, { x: number, y: number, s: number }>();
  const placeCopy = (at: { x: number, y: number, s: number }) => `translate(${at.x}px, ${at.y}px) scale(${at.s})`;

  // Whether a move is still the press's: its button held. In Margin's own window, until its release: a press there
  // gets its moves and its release wherever they go (Margin.app's press tap delivers a press on its panel with its drags
  // and release, else AppKit's own), and WebKit's `buttons` reads none on the tap's moves (it asks the window server,
  // which the tap took the press from: the real screen, 2026-11-28). Elsewhere a release can go to another page first.
  const held = (e: PointerEvent) => !!(e.buttons & 1) || !!(rt.host as { appWindow?: boolean }).appWindow;
  // Only the gesture and its outcome. No tab identifiers, titles or pointer positions.
  const note = (text: string) => (rt.host as { note?: (text: string) => void }).note?.(text);
  const reduced = () => !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const kindOf = (el: HTMLElement | SVGElement) => view.behaviorOf(el)?.attrs['m-drag'];
  const rowOf = (el: HTMLElement | SVGElement) => {
    const kind = kindOf(el);
    const id = view.subjectOf(el)?.id;
    return kind && id != null ? { kind, id } : null;
  };
  // A row's element by what it shows.
  // (`id`: a tab's number, a pin's or folder's string.)
  const rowEl = (kind: string, id: string | number) => view.marked('m-drag', kind).find((el) => view.subjectOf(el)?.id === id && !el.classList.contains('m-drag-ghost')) ?? null;
  const folderEl = (id: string) => rowEl('folder', id) ?? view.marked('m-drop', 'folder').find((el) => view.subjectOf(el)?.id === id) ?? null;
  const lastPinOf = (folderId: string) => view.marked('m-drag', 'pin').filter((el) => view.subjectOf(el)?.folderId === folderId).at(-1) ?? null;
  // A split's row goes by one of its panes: the tab its moves name (the library moves the whole split with it).
  const paneOf = (el: Element | null): number | string | undefined => (el && kindOf(el as HTMLElement) === 'split' ? view.subjectOf(el)?.panes?.[0]?.tabId : undefined);
  const order = () => view.marked('m-drag').map((el) => `${kindOf(el)}:${view.subjectOf(el)?.id}`).join(' ');
  // Only one insertion target. Leave a stationary line alone while the ghost moves.
  // (`beside`: tiles side by side, so the line stands between them: `m-drop-beside`.)
  function mark(el?: Element | null, cls?: string, beside = false) {
    if (el && marked === el && cls && el.classList.contains(cls)) return;
    marked?.classList.remove(...MARKS);
    marked = el ?? null;
    if (marked && cls) marked.classList.add(cls, ...(beside ? ['m-drop-beside'] : []));
  }

  // The press behavior switches the tab on down. Before it runs, retire the
  // previous gesture, even if its release was lost or its edit is still in
  // flight. Stopping the visual return never cancels or repeats an edit.
  rt.listen(doc, 'pointerdown', (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    const previous = dragging ?? pending;
    if (previous && previous.pointerType !== e.pointerType) return;
    reset();
    droppedAt = -Infinity;
  }, true);
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.defaultPrevented || !e.isPrimary || dragging || pending) return;
    if (rt.behaviors.rename?.active() || rt.behaviors.press?.away() || isPrivateWindow(rt.state)) return; // (a private page goes nowhere)
    const target = (e.target as Element);
    if (!view.owns(target) || target.closest?.('input, [contenteditable]')) return;
    const hit = view.behaviorAt(target, 'm-drag');
    if (!hit) return;
    const row = rowOf(hit.el);
    if (!row || row.kind === 'space') return; // (a space's card: space-order.ts)
    // A control in the row (its close button): not a drag.
    const action = view.actionAt(target);
    // (A split's parts are what its row is pressed by.)
    if (action && action.el !== hit.el && hit.el.contains(action.el) && action.name !== 'split.focus') return;
    pending = { ...row, tab: paneOf(hit.el), el: hit.el, pointerId: e.pointerId, pointerType: e.pointerType, x: e.clientX, y: e.clientY };
  });
  rt.listen(container, 'pointermove', (e: PointerEvent) => {
    // No button down any more: its release went elsewhere.
    if (dragging && e.pointerId === dragging.pointerId) { if (held(e)) move(e.clientX, e.clientY); else cancel(); return; }
    if (!pending || e.pointerId !== pending.pointerId) return;
    if (!held(e)) { note('sidebar drag: a move with no button held after a press: no drag'); pending = null; return; }
    if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) * (rt.scale?.() || 1) < DRAG_START_PX) return;
    start(e);
  });
  rt.listen(doc, 'pointerup', (e: PointerEvent) => {
    if (dragging && e.pointerId === dragging.pointerId) drop(e.clientX, e.clientY);
    if (pending?.pointerId === e.pointerId) pending = null;
  }, true);
  // A mouse release without its pointerup is only a cancellation. There
  // is no safe target for a reorder if the pointer stream broke.
  rt.listen(doc, 'mouseup', (e: MouseEvent) => {
    if (e.button === 0 && (dragging ?? pending)?.pointerType === 'mouse') reset();
  }, true);
  // A press on a row that can move, and the drag after it: no text selected, whatever the theme lets be selected
  // (an imported one's rows can be). WebKit selected the titles the pointer went over, Chromium on Linux let the
  // selection take the gesture over (the copy left where the drag began, no drop: CI, 2026-12-03).
  rt.listen(container, 'selectstart', (e: Event) => { if (pending || dragging) e.preventDefault(); });
  rt.listen(container, 'dragstart', (e: Event) => { if (pending || dragging) e.preventDefault(); });
  // Nor the list scrolled by WebKit itself: it takes the press for a selection's, and with the pointer over the page ran
  // the list to its end, saved there (its edges scroll by Margin's own step). Only the press refused keeps it from that,
  // so the keys are moved here as the press would have: to the row, or away from the field they were in.
  rt.listen(container, 'mousedown', (e: MouseEvent) => {
    if (!pending || e.defaultPrevented) return;
    e.preventDefault();
    const row = (e.target as Element).closest<HTMLElement>('[tabindex], a[href]');
    if (row && view.owns(row)) row.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    else ((container as unknown as ShadowRoot).activeElement as HTMLElement | null)?.blur?.();
  });
  rt.listen(doc, 'pointercancel', (e: PointerEvent) => {
    if (pending?.pointerId === e.pointerId) pending = null;
    if (dragging?.pointerId === e.pointerId) cancel();
  }, true);
  rt.listen(container, 'lostpointercapture', (e: PointerEvent) => {
    if (dragging?.pointerId === e.pointerId && e.target === view.rootElement()) cancel();
  });
  rt.listen(doc, 'visibilitychange', () => { if (doc.hidden) reset(); });
  rt.listen(win, 'blur', () => {
    // The Mac panel hands the keyboard to the activated tab. Its mouse
    // press still belongs to this window, including the eventual release.
    if (rt.host.windowHover && (dragging ?? pending)?.pointerType === 'mouse') return;
    // (A drop on the page waiting to be shown stays: the window Margin.app brings in for it may take the focus.)
    reset({ keepHanding: true });
  });
  rt.listen(win, 'pagehide', () => reset());
  rt.listen(doc, 'keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    pending = null;
    if (dragging) { e.preventDefault(); e.stopPropagation(); cancel(); }
  }, true);

  function start(e: PointerEvent) {
    const from = pending;
    pending = null;
    if (!from) return;
    const el = from.el.isConnected ? from.el : rowEl(from.kind, from.id); // drawn again meanwhile
    if (!el?.parentNode) return;
    rt.behaviors.press?.dragStarted?.(); // (a press's switch still waiting: not sent)
    note(`sidebar drag: a ${from.kind}'s row`);
    // (A selection made before the press, or one an engine began anyway: gone, as the copy takes over.)
    try { doc.getSelection?.()?.removeAllRanges(); } catch {}
    // Boxes and the pointer are in the page's pixels, the copy's place in
    // Margin's (the page's zoom: rt.scale).
    const k = rt.scale?.() || 1;
    const box = el.getBoundingClientRect();
    const ghost = (el.cloneNode(true) as HTMLElement);
    ghost.classList.remove('m-pressed', 'm-dragging', 'm-landing', ...MARKS);
    ghost.classList.add('m-drag-ghost');
    const selection = rt.behaviors.selection.menuFor(from.kind, from.id);
    const groupPins = selection ? new Set<string>() : undefined;
    if (selection) {
      for (const pick of selection.picks) if (pick.pinId) groupPins!.add(pick.pinId);
      const count = doc.createElement('span');
      count.setAttribute('m-drag-count', '');
      count.textContent = String(selection.picks.length);
      ghost.appendChild(count);
    }
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    for (const n of [ghost, ...ghost.querySelectorAll('[id]')]) n.removeAttribute('id');
    Object.assign(ghost.style, { left: `${box.left * k}px`, top: `${box.top * k}px`, width: `${box.width * k}px`, height: `${box.height * k}px`, transformOrigin: '0 0' });
    el.parentNode.appendChild(ghost);
    el.classList.remove('m-pressed');
    el.classList.add('m-dragging');
    const root = view.rootElement();
    root?.classList.add('m-dragging', `m-drag-${from.kind}`);
    dragging = { ...from, selection, groupPins, el, ghost, box: { x: box.left * k, y: box.top * k, w: box.width * k, h: box.height * k }, x0: from.x, y0: from.y, x: e.clientX, y: e.clientY, where: null, over: null, k };
    // Its moves and its release come here wherever the pointer goes (and
    // the click after it lands on the theme's root: no row's action).
    try { root?.setPointerCapture(from.pointerId); } catch {}
    move(e.clientX, e.clientY);
  }

  // What's under the pointer, for the rules (drop-rules.ts Over), with the
  // elements to mark.
  function overAt(x: number, y: number) {
    const under = ((container as any).elementFromPoint(x, y) as Element | null);
    if (!under || !view.owns(under)) return null;
    const chip = view.behaviorAt(under, 'm-drop', 'space');
    if (chip) {
      const s = view.subjectOf(chip.el);
      return s?.id != null ? { zone: 'space', spaceId: s.id, el: chip.el } : null;
    }
    const favs = view.behaviorAt(under, 'm-drop', 'favorites');
    if (favs) {
      const tiles = view.marked('m-drag', 'favorite').filter((r) => favs.el.contains(r));
      const own = view.behaviorAt(under, 'm-drag', 'favorite')?.el;
      const tile = own && tiles.includes(own) ? own : null;
      const box = tile?.getBoundingClientRect();
      // (How far along the tile: across, or down where a theme has them in one column, a rail or rows.)
      const [first, second] = tiles.map((r) => r.getBoundingClientRect());
      const down = !!second && second.top >= first.bottom - 1 && Math.abs(second.left - first.left) < 1;
      const along = !box ? 0 : down ? (y - box.top) / (box.height || 1) : (x - box.left) / (box.width || 1);
      return { zone: 'favorites', rows: tiles.map((r) => view.subjectOf(r)?.id), favorite: tile ? view.subjectOf(tile)?.id ?? null : null, x: along, el: favs.el, rowEl: tile, last: tiles.at(-1) ?? null, beside: !down };
    }
    const tabs = view.behaviorAt(under, 'm-drop', 'tabs')?.el ?? below(under, y);
    if (tabs) {
      const rows = view.marked('m-drag').filter((r) => (kindOf(r) === 'tab' || kindOf(r) === 'split') && tabs.contains(r));
      const own = view.behaviorAt(under, 'm-drag')?.el;
      // The gap between rows, or below the last one: the nearest.
      const row = own && rows.includes(own) ? own : rows.find((r) => y <= r.getBoundingClientRect().bottom + 2.5) ?? rows.at(-1) ?? null;
      const box = row?.getBoundingClientRect();
      return { zone: 'tabs', rows: rows.map((r) => view.subjectOf(r)?.id), tab: row ? view.subjectOf(row)?.id ?? null : null, beside: paneOf(row), y: box ? (y - box.top) / (box.height || 1) : 0, el: tabs, rowEl: row };
    }
    const pins = view.behaviorAt(under, 'm-drop', 'pins');
    const folderZone = view.behaviorAt(under, 'm-drop', 'folder');
    if (pins) {
      const rows = view.marked('m-drag').filter((r) => (kindOf(r) === 'pin' || kindOf(r) === 'folder') && pins.el.contains(r));
      const own = view.behaviorAt(under, 'm-drag')?.el;
      let row = own && rows.includes(own) ? own : null;
      // In a folder, but on none of its rows: into it.
      if (!row && folderZone && pins.el.contains(folderZone.el)) {
        const f = view.subjectOf(folderZone.el);
        if (f?.id != null) return { zone: 'folder', folder: f.id, el: folderZone.el };
      }
      // The gap between rows: the row below (so before it); below the last: the end.
      row ??= rows.find((r) => y <= r.getBoundingClientRect().bottom + 2.5) ?? null;
      if (!row) return { zone: 'pins', row: null, y: 0, el: pins.el };
      const item = view.subjectOf(row);
      const kind = kindOf(row);
      const box = row.getBoundingClientRect();
      return { zone: 'pins', row: { kind, id: item.id, folder: kind === 'pin' ? item.folderId ?? null : item.parentFolderId ?? null }, y: (y - box.top) / (box.height || 1), el: pins.el, rowEl: row };
    }
    if (folderZone) {
      const f = view.subjectOf(folderZone.el);
      if (f?.id != null) return { zone: 'folder', folder: f.id, el: folderZone.el };
    }
    return null;
  }

  // In the list under the pinned area but on none of its zones (the line between, the room under the last tab): the
  // tabs', as Arc's whole lower part is (a pin dropped there unpinned; it glided back before, still pinned).
  function below(under: Element, y: number) {
    const list = rt.behaviors.scroll?.element();
    if (!list || !list.contains(under) || view.behaviorAt(under, 'm-drop')) return null;
    const tabs = view.marked('m-drop', 'tabs').find((el) => list.contains(el));
    const pins = view.marked('m-drop', 'pins').find((el) => list.contains(el));
    if (!tabs || (pins && y < pins.getBoundingClientRect().bottom)) return null;
    return tabs;
  }

  // The copy at its row's place as it's picked up, then under the pointer and beside it: lower than a row's end can be (the
  // line there is seen whole), on the pointer's other side where the window ends.
  function follow(d: any, x: number, y: number) {
    const { k, box } = d, dx = (x - d.x0) * k, dy = (y - d.y0) * k;
    const t = Math.min(1, Math.hypot(dx, dy) / COPY_OUT_PX), s = 1 - (1 - COPY_SCALE) * t;
    const below = Math.min(24, Math.max(16, box.h / 2 + 2));
    const right = x * k + COPY_BESIDE_PX + box.w * COPY_SCALE <= win.innerWidth * k;
    const down = y * k + below + box.h * COPY_SCALE <= win.innerHeight * k;
    const px = d.x0 * k - box.x + (right ? COPY_BESIDE_PX : -COPY_BESIDE_PX - box.w * COPY_SCALE);
    const py = d.y0 * k - box.y + (down ? below : -below - box.h * COPY_SCALE);
    const at = { x: dx + t * px, y: dy + t * py, s };
    copies.set(d.ghost, at);
    d.ghost.style.transform = placeCopy(at);
  }

  // On the page: where the split behavior says the row goes (none: not a drop there). A tab's (or an open pin's) press that switched the
  // page to it (a long press, held still before it dragged): the first time it's over the page, what was shown before
  // the press is asked back, and the row goes beside or into that (behaviors/press.ts switchBack; its marks once it's
  // shown). A press whose switch waited switched nothing: nothing asked back.
  function pageAt(x: number, y: number, d: { kind: string, id: any }) {
    if ((d.kind === 'tab' || d.kind === 'pin') && rt.behaviors.split?.onPage?.(x, y)) rt.behaviors.press?.switchBack?.();
    const place = rt.behaviors.split?.dropAt?.(x, y, { kind: d.kind, id: d.id });
    return place ? { zone: 'page', drop: place.drop, place } : null;
  }

  // Why the core wouldn't take it there (null: it would): the favorites full, or its page among them, or pinned there.
  function refusal(d: { kind: string, id: any, selection?: any }, where: Target | null): string | null {
    const state = rt.viewState();
    const w = (where as any);
    if (!w || !state) return null;
    if (d.selection) return rt.behaviors.selection.refusal(d.selection, w);
    const list = d.kind === 'pin' ? state.pins : d.kind === 'favorite' ? state.favorites : null;
    const url = list ? list.find((p) => p.id === d.id)?.url : (state.keptTabs?.[d.id] ?? state.tabs?.[d.id])?.url;
    if (!url) return null;
    if (w.favoriteAdd) return favoriteRefusal(state, rt.vm?.space?.id, url);
    if (w.space && d.kind === 'pin') return pinRefusal(state, w.space, url);
    if (d.kind === 'favorite' && !w.unfavorite && !('favoriteBefore' in w)) return pinRefusal(state, rt.vm?.space?.id, url);
    return null;
  }

  function move(x: number, y: number) {
    const d = dragging;
    if (!d) return;
    d.x = x;
    d.y = y;
    follow(d, x, y);
    const side = overAt(x, y);
    const over = side ?? (d.selection ? null : pageAt(x, y, d));
    let where = dropTarget(d, (over as any), rt.vm?.space);
    // (Not taken there: no mark, and letting go says why.)
    d.refused = refusal(d, where);
    if (d.refused || (d.selection && where && !rt.behaviors.selection.canDrop(d.selection, where))) where = null;
    d.over = over;
    d.where = where;
    // (A drop target only over something: dropTarget says none over nothing.)
    const w = (where as any);
    // (On the page: its mark is the split behavior's, the list's none.)
    rt.behaviors.split?.markDrop?.(w?.page ? (over as any).place : null, d.el);
    if (w?.page) { mark(); return; }
    if (w?.space || ((w?.unpin || w?.unfavorite) && w.tab == null)) mark(side!.el, 'm-drop-into');
    else if (w?.favoriteAdd || 'favoriteBefore' in (w ?? {})) {
      // (Among the tiles: a line beside the one pointed at; past them, after the last. None yet: the whole place.)
      const { rowEl: tile, last, x: along, beside } = side as { rowEl: Element | null, last?: Element | null, x: number, beside?: boolean };
      if (tile) mark(tile, along < 0.5 ? 'm-drop-before' : 'm-drop-after', beside);
      else if (last) mark(last, 'm-drop-after', beside);
      else mark(side!.el, 'm-drop-into');
    }
    else if (w?.into) mark(folderEl(w.into) ?? side!.el, 'm-drop-into');
    else if (w?.tab != null) mark(side!.rowEl, w.side === 'before' ? 'm-drop-before' : 'm-drop-after');
    else if (w?.row) {
      // After an open folder: the line under its last pin.
      const el = w.row.kind === 'folder' ? (w.side === 'after' ? lastPinOf(w.row.id) ?? folderEl(w.row.id) : folderEl(w.row.id)) : rowEl('pin', w.row.id);
      mark(el, w.side === 'before' ? 'm-drop-before' : 'm-drop-after');
    } else if (w) mark(side!.el, 'm-drop-end');
    else mark();
    autoScroll();
  }

  // Near the top or bottom of the list, it scrolls (faster nearer the edge).
  function autoScroll() {
    if (scrolling || !dragging) return;
    const step = () => {
      scrolling = 0;
      const d = dragging;
      const list = rt.behaviors.scroll?.element();
      if (!d || !list) return;
      const box = list.getBoundingClientRect();
      const top = d.y - box.top;
      const bottom = box.bottom - d.y;
      if (top < 0 || bottom < 0 || d.x < box.left || d.x > box.right) return; // not over the list
      const speed = top < EDGE_PX ? -(EDGE_PX - top) / 2 : bottom < EDGE_PX ? (EDGE_PX - bottom) / 2 : 0;
      if (!speed) return;
      const before = list.scrollTop;
      // (Down: until the last row is in sight, not on through the room a theme leaves under it.)
      const last = speed > 0 ? view.marked('m-drag').filter((r) => list.contains(r) && !r.classList.contains('m-drag-ghost')).at(-1) : null;
      const under = parseFloat(win.getComputedStyle(list).scrollPaddingBottom) || 0;
      const left = last ? (last.getBoundingClientRect().bottom - box.bottom) * d.k + under + 8 : Infinity;
      list.scrollTop += Math.max(-16, Math.min(16, speed, Math.max(0, left)));
      if (list.scrollTop === before) return;
      move(d.x, d.y); // schedules the next step, once
    };
    scrolling = requestAnimationFrame(step);
  }

  // `keepMark`: the page's mark left for the split behavior to take away (a drop on the page: split.ts keepDrop).
  function endDrag({ keepMark = false } = {}) {
    const d = dragging;
    dragging = null;
    if (!d) return null;
    mark();
    if (!keepMark) rt.behaviors.split?.markDrop?.(null);
    if (scrolling) cancelAnimationFrame(scrolling);
    scrolling = 0;
    d.el.classList.remove('m-dragging');
    const root = view.rootElement();
    root?.classList.remove('m-dragging', `m-drag-${d.kind}`);
    try { root?.releasePointerCapture(d.pointerId); } catch {}
    return d;
  }
  function cancel() {
    const d = endDrag();
    if (!d) return;
    note('sidebar drag: cancelled');
    droppedAt = Date.now();
    glideBack(d.ghost, d.kind, d.id);
  }
  function reset({ keepHanding = false } = {}) {
    pending = null;
    if (dragging) {
      note('sidebar drag: interrupted');
      droppedAt = Date.now();
      endDrag().ghost.remove();
    }
    if (landing) {
      rt.cancel(landing.timer);
      landing.ghost.remove();
      landing = null;
    }
    if (handing && !keepHanding) {
      const ghost = handing;
      handing = null;
      ghost.remove();
      rt.behaviors.split?.markDrop?.(null);
    }
    finishReturn?.();
  }

  function drop(x: number, y: number) {
    move(x, y);
    const d = endDrag({ keepMark: !!(dragging?.where as any)?.page && !dragging?.selection });
    if (!d) return;
    droppedAt = Date.now();
    const where = (d.where as any);
    note(where ? 'sidebar drag: dropped on a target' : 'sidebar drag: returned in place');
    if (!where && d.refused) rt.showToast(d.refused);
    if (!where) return glideBack(d.ghost, d.kind, d.id);
    const { name, arg } = dropAction({ kind: d.kind, id: d.id, tab: d.tab }, where);
    if (d.selection) {
      if (!rt.behaviors.selection.run(d.selection, name, arg)) return glideBack(d.ghost, d.kind, d.id);
      return fadeOut(d.ghost);
    }
    rt.behaviors.selection.clear();
    const from = d.el.getBoundingClientRect();
    const space = rt.vm?.space;
    const pins = space?.pinnedFlat
      ? space.pinnedFlat.filter((p) => !p.isFolder)
      : (space?.pinned ?? []).flatMap((p) => (p.isFolder ? p.pins : [p]));
    let find: () => Element | null = () => rowEl(d.kind, d.id);
    let same = true; // the row it lands in is the dragged one (else a new one)
    if (where.space) {
      if (!rt.dispatch(name, arg, 'behavior')) return glideBack(d.ghost, d.kind, d.id);
      return fadeOut(d.ghost); // into another space: not in this list any more
    }
    if (where.page) {
      // (Refused: the mark at once, the copy back.)
      if (!rt.dispatch(name, arg, 'behavior')) { rt.behaviors.split?.markDrop?.(null); return glideBack(d.ghost, d.kind, d.id); }
      // Into the page: the mark and the copy kept until it's shown there, then the copy fades as the mark goes.
      const ghost = d.ghost;
      handing = ghost;
      const kept = rt.behaviors.split?.keepDrop?.(where.page, () => { if (handing === ghost) handing = null; fadeOut(ghost); });
      if (!kept) { handing = null; rt.behaviors.split?.markDrop?.(null); fadeOut(ghost); }
      return;
    }
    // The row or tile that wasn't there before the drop.
    const fresh = (kind: string) => {
      const ids = () => view.marked('m-drag', kind).filter((el) => !el.classList.contains('m-drag-ghost'));
      const known = new Set(ids().map((el) => view.subjectOf(el)?.id));
      return () => ids().find((el) => !known.has(view.subjectOf(el)?.id)) ?? null;
    };
    // Into a closed folder it isn't shown in (not the tab in front): in, out of sight.
    const shut = !!where.into && !!space?.folders.find((f) => f.id === where.into && !f.open);
    if (where.unpin || where.unfavorite) {
      // (Its open page's row, else the row of a tab that isn't open.)
      const tabId = (where.unpin ? pins : rt.vm?.favorites.items ?? []).find((p) => p.id === d.id)?.tabId ?? null;
      find = tabId == null ? fresh('tab') : () => rowEl('tab', tabId);
      same = false;
      if (!rt.dispatch(name, arg, 'behavior')) return glideBack(d.ghost, d.kind, d.id);
    } else if (where.favoriteAdd) {
      find = fresh('favorite');
      same = false;
      if (!rt.dispatch(name, arg, 'behavior')) return glideBack(d.ghost, d.kind, d.id);
    } else if (where.tab != null) {
      const request = rt.dispatch(name, arg, 'behavior');
      if (!request) return glideBack(d.ghost, d.kind, d.id);
      // Not moved (the browser can't, or keeps that tab apart): back at once.
      void Promise.resolve(request).then((moved) => { if (moved !== true && landing?.ghost === d.ghost) giveUp(); });
    } else if (d.kind === 'tab' || (d.kind === 'favorite' && !('favoriteBefore' in where))) {
      // The new pin's row.
      const inFront = (d.kind === 'tab' ? space?.today ?? [] : rt.vm?.favorites.items ?? []).find((t) => t.id === d.id)?.active;
      find = fresh('pin');
      same = false;
      if (!rt.dispatch(name, arg, 'behavior')) return glideBack(d.ghost, d.kind, d.id);
      if (shut && !inFront) return fadeOut(d.ghost);
    } else {
      if (!rt.dispatch(name, arg, 'behavior')) return glideBack(d.ghost, d.kind, d.id);
      if (shut && d.kind === 'pin' && !pins.find((p) => p.id === d.id)?.active) return fadeOut(d.ghost);
    }
    landing = { ghost: d.ghost, find, same, from, order: order(), kind: d.kind, id: d.id, timer: rt.later(() => giveUp(), LAND_WAIT_MS) };
    land();
  }

  // Each redraw: a dropped row's new place, once the list has it.
  function land() {
    const l = landing;
    if (!l) return;
    const el = l.find();
    if (!el) return; // not in the list yet
    if (l.same && Math.abs(el.getBoundingClientRect().top - l.from.top) < 0.5 && order() === l.order) return; // not moved yet
    rt.cancel(l.timer);
    landing = null;
    glideTo(l.ghost, el);
  }
  function giveUp() {
    const l = landing;
    if (!l) return;
    rt.cancel(l.timer);
    landing = null;
    glideBack(l.ghost, l.kind, l.id);
  }
  // A hidden WebKit view can pause an animation at frame zero indefinitely.
  // Do not start one there. Also bound its lifetime if the clock stalls
  // later, and finish synchronously on the next press or teardown.
  function settle(ghost: HTMLElement, frames: Keyframe[], duration: number, easing: string, row?: Element) {
    if (doc.hidden || !ghost.isConnected || reduced() || typeof ghost.animate !== 'function') { ghost.remove(); return; }
    const animation = ghost.animate(frames, { duration, easing, fill: 'forwards' });
    row?.classList.add('m-landing');
    const done = () => {
      if (finishReturn !== done) return;
      finishReturn = null;
      rt.cancel(timer);
      animation.onfinish = animation.oncancel = null;
      animation.cancel();
      ghost.remove();
      row?.classList.remove('m-landing');
    };
    const timer = rt.later(done, duration + 100);
    finishReturn = animation.onfinish = animation.oncancel = done;
  }

  // The copy into a row's place, the row shown once it's there.
  function glideTo(ghost: HTMLElement, el: Element) {
    const g = ghost.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const k = rt.scale?.() || 1;
    // Scrolled out of the list's view: it fades where it is.
    const list = rt.behaviors.scroll?.element();
    const lb = list?.getBoundingClientRect();
    if (list?.contains(el) && (r.bottom < lb.top || r.top > lb.bottom)) return fadeOut(ghost);
    const at = copies.get(ghost) ?? { x: 0, y: 0, s: 1 };
    const end = { x: at.x + (r.left - g.left) * k, y: at.y + (r.top - g.top) * k, s: 1 };
    settle(ghost, [{ transform: placeCopy(at), opacity: 0.9 }, { transform: placeCopy(end), opacity: 1 }], GLIDE_MS, 'cubic-bezier(0.2, 0.8, 0.2, 1)', el);
  }
  function glideBack(ghost: HTMLElement, kind: string, id: string | number) {
    const el = rowEl(kind, id);
    if (el) glideTo(ghost, el);
    else fadeOut(ghost);
  }
  function fadeOut(ghost: HTMLElement) {
    const at = copies.get(ghost) ?? { x: 0, y: 0, s: 1 };
    settle(ghost, [{ transform: placeCopy(at), opacity: 0.9 }, { transform: placeCopy({ ...at, s: at.s * 0.9 }), opacity: 0 }], FADE_MS, 'ease-out');
  }

  return {
    afterRender() {
      if (dragging) move(dragging.x, dragging.y); // its marks on the rows drawn now
      land();
    },
    busy: () => dragging != null,
    active: () => dragging != null,
    /** A click right after a drop is no row's. */
    justDropped: () => Date.now() - droppedAt < 400,
    /** Where the drag would drop now (tests, the theme's own checks). */
    where: () => dragging?.where ?? null,
    reset: () => reset(),
    destroy: () => reset(),
  };
}
