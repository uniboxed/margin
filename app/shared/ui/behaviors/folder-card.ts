// A closed folder's card, as Arc's: the pointer resting on a folder's row shows its tabs in a small card beside the
// sidebar, a search field on top. The theme draws it (its `<template m-part="folder-card">`, put in `<m-folder-card>`
// while `folderCard` is set; a theme with no such slot has no card); Margin opens it, places it (`--m-folder-card-x`,
// `--m-folder-card-y`: beside the list, its middle at the row's, inside the window) and closes it.
//
// Pointing at a folder never takes the keys from a page being typed in. In Margin.app's window the field has them once
// the pointer is in the card; anywhere else (a page's own document, whose field would lose them) once it's pressed.
// ↓/↑ choose (`m-chosen` on the row, the pointer's too), Return opens, Escape closes.
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';

export const REST_MS = 400; // the pointer still on a folder
export const NEXT_MS = 140; // on another folder, a card open already
export const LEAVE_MS = 220; // off both: long enough to cross to the card

export function installFolderCard(rt: Rt) {
  const { view, container, win } = rt;
  type Timer = ReturnType<typeof setTimeout>;
  let row: HTMLElement | null = null; // the folder pointed at, or whose card it is
  let ignored: Element | null = null; // a row pressed: no card until the pointer has left it
  let opening: Timer | null = null;
  let leaving: Timer | null = null;
  let chosen: string | null = null; // a pin's id; null: the first row
  let held = false; // its field pressed: it stays, wherever the pointer goes
  let placed = '';
  let inside = false; // the pointer on it
  let menued = false; // the menu of one of its tabs open

  const slot = () => (view.rootElement()?.querySelector('m-folder-card') ?? null) as HTMLElement | null;
  const field = () => view.input('folder-search');
  const typing = () => { const f = field(); return !!f && container.activeElement === f; };
  const stays = () => typing() && (held || !!field()!.value);
  const rows = () => { const s = slot(); return s ? view.actionElements('pin.open', s) as HTMLElement[] : []; };
  const idOf = (el: Element) => String(view.actionOf(el)?.arg ?? '');
  const stop = (t: Timer | null) => { if (t != null) rt.cancel(t); return null; };

  function close() {
    opening = stop(opening);
    leaving = stop(leaving);
    row = chosen = null;
    held = false;
    placed = '';
    if (rt.ui.folderCard) rt.setUi({ folderCard: null });
  }
  // One of its tabs' menus: it stays under it, that tab marked, and goes with it unless the pointer is back on it.
  const ownMenu = () => { const at = rt.behaviors.menus.row(); return !!at && !!slot()?.contains(at); };
  const free = () => !rt.ui.palette.open && !rt.ui.editing && !rt.ui.editor && !rt.vm?.prompt && (ownMenu() || (!rt.ui.menu && !rt.busy(api)));
  // The row of a closed folder with something in it.
  function folderAt(target: Element | null) {
    const hit = view.actionAt(target);
    if (hit?.name !== 'folder.toggle' || hit.el.closest('[inert], [m-closing], .m-dragging')) return null;
    const folder = rt.vm?.space?.folders.find((f) => f.id === hit.arg);
    return folder && !folder.open && folder.count ? { el: hit.el as HTMLElement, id: folder.id } : null;
  }
  function open(el: HTMLElement, id: string) {
    opening = null;
    if (!el.isConnected || !free() || folderAt(el)?.id !== id) return;
    leaving = stop(leaving);
    row = el;
    chosen = null;
    held = false;
    placed = '';
    rt.setUi({ folderCard: { id, query: '' } });
  }
  function choose(el: HTMLElement | undefined, scroll = false) {
    if (!el) return;
    chosen = idOf(el);
    mark();
    if (scroll) el.scrollIntoView({ block: 'nearest' });
  }
  function mark() {
    const all = rows();
    const at = all.find((el) => idOf(el) === chosen) ?? all[0];
    for (const el of all) el.toggleAttribute('m-chosen', el === at);
    return at;
  }

  // The pointer's row, from hover.ts (its own events, or the window's points).
  function pointAt(target: Element | null, moved: boolean) {
    const s = slot();
    if (!s) return;
    inside = !!target && s.contains(target);
    if (ownMenu()) return;
    if (ignored && !ignored.contains(target)) ignored = null;
    if (target && rt.ui.folderCard && inside) {
      opening = stop(opening);
      leaving = stop(leaving);
      if (!moved) return;
      const hit = view.actionAt(target);
      if (hit?.name === 'pin.open') choose(hit.el as HTMLElement);
      if ((rt.host as { appWindow?: boolean }).appWindow && !typing()) field()?.focus({ preventScroll: true });
      return;
    }
    const at = folderAt(target);
    if (at && at.id === rt.ui.folderCard?.id) { opening = stop(opening); leaving = stop(leaving); return; }
    if (at && moved && at.el !== ignored) {
      if (opening != null && row === at.el) return;
      opening = stop(opening);
      if (!rt.ui.folderCard) row = at.el;
      if (free()) opening = rt.later(() => open(at.el, at.id), rt.ui.folderCard ? NEXT_MS : REST_MS);
    } else opening = stop(opening);
    // (Being typed in, it stays until a press elsewhere, or Escape.)
    if (rt.ui.folderCard) leave();
  }

  rt.listen(container, 'input', (e: Event) => {
    const f = field();
    if (!rt.ui.folderCard || !f || e.target !== f) return;
    chosen = null;
    rt.setUi({ folderCard: { ...rt.ui.folderCard, query: f.value } });
  });
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (!slot()?.contains(e.target as Node)) {
      opening = stop(opening);
      // (Open with the pointer on its folder, the keys elsewhere.)
      if (e.key === 'Escape' && rt.ui.folderCard && !rt.ui.menu && !e.isComposing) { close(); e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (!rt.ui.folderCard || e.isComposing) return;
    const all = rows();
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && e.target === field()) { const at = mark(); if (at) rt.dispatch('pin.open', idOf(at), 'behavior'); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && all.length) {
      const i = all.indexOf(mark()!);
      choose(all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length], true);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    if (slot()?.contains(e.target as Node)) { held ||= e.target === field(); return; }
    ignored = folderAt(e.target as Element)?.el ?? null;
    if (!ownMenu() || !view.rootElement()?.querySelector('m-menu')?.contains(e.target as Node)) close();
  }, true);
  rt.listen(container, 'dragstart', close, true);
  rt.listen(container, 'scroll', (e: Event) => {
    if (row && e.target instanceof Node && e.target.contains(row)) close();
  }, { capture: true, passive: true });
  rt.listen(win, 'blur', close);
  rt.listen(win, 'resize', close);
  function leave() {
    if (leaving == null && !stays()) leaving = rt.later(() => { leaving = null; if (opening == null && !stays()) close(); }, LEAVE_MS);
  }

  const api = {
    pointAt, close,
    // (A sidebar out over the page stays while it's typed in.)
    busy: () => !!rt.ui.folderCard && typing(),
    afterRender(vm: ViewModel) {
      if (!rt.ui.folderCard) return;
      // Its folder opened, emptied or gone, or something else asked for: it goes.
      if (!vm.folderCard || !row?.isConnected || vm.window.sidebar === 'hidden' || !free()) return close();
      if (menued && !rt.ui.menu && !inside) leave();
      menued = !!rt.ui.menu;
      mark();
      const s = slot();
      if (!s?.firstElementChild || placed === vm.folderCard.id) return;
      placed = vm.folderCard.id;
      const f = field();
      if (f) f.value = '';
      const k = rt.scale() || 1;
      const list = (view.behaviorAt(row, 'm-scroll')?.el ?? row).getBoundingClientRect(), at = row.getBoundingClientRect();
      const w = s.offsetWidth, h = s.offsetHeight, width = win.innerWidth * k, height = win.innerHeight * k;
      const right = vm.window.side !== 'right';
      const x = right ? list.right * k + 4 : list.left * k - w - 4;
      s.toggleAttribute('m-left', !right);
      s.style.setProperty('--m-folder-card-x', `${Math.round(Math.max(4, Math.min(x, width - w - 4)))}px`);
      s.style.setProperty('--m-folder-card-y', `${Math.round(Math.max(8, Math.min((at.top + at.height / 2) * k - h / 2, height - h - 8)))}px`);
    },
    destroy: () => { opening = stop(opening); leaving = stop(leaving); },
  };
  return api;
}
