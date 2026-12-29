// Context menus (themes/arcadia/sidebar.js, "right-click menu"): a right-
// click (or ⌃-click) on a tab, a pin, a folder or a space's chip opens its
// menu at the pointer; `menu.open` opens one at a button ("add": New Folder,
// New Space, above it). The theme draws it: its `<template m-part="menu">`
// goes in `<m-menu>` while `menu` is set, reading `menu.items` (each with
// `id`, `label`, `separator`, `danger`, `confirming`), and each item's button
// runs `menu.run` with its id; what the item does stays in Margin
// (ui/behaviors/menu-items.ts), checked like any action, two-value ones
// included. Margin places `<m-menu>` at the pointer, kept inside the
// window (`--m-menu-x`, `--m-menu-y`), and gives it the keys: ↓/↑ move
// between items (the pointer too), a letter goes to the next one that begins
// with what's typed, as in the Mac's menus, Enter runs one, Escape closes (the
// keys go back to where they were). A press
// anywhere else, the window losing focus, or the row going away closes it. Its row keeps the look it has under the
// pointer until then (`m-menu-row`): whose menu it is stays in sight.
// An item that asks first (Clear Archive) says "Really delete?" on its first press.
import { prepareControlRules } from '../control-rules.ts';
import { HOVER_ATTR, hoverSelector, MENU_ROW_ATTR } from '../hover-marks.ts';
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { drawMenuIcons } from './menu-glyphs.ts';
import { menuItems } from './menu-items.ts';
import type { MenuTarget } from './menu-items.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import { focusToReturn } from '../focus-back.ts';

// What a row's action says it is (for rows with no m-drag).
const ROW_OF_ACTION: Record<string, MenuTarget['kind']> = { 'tab.activate': 'tab', 'split.focus': 'tab', 'pin.open': 'pin', 'favorite.open': 'favorite', 'folder.toggle': 'folder', 'space.switch': 'space', 'space.edit': 'space', 'archive.restore': 'archived', 'archive.remove': 'archived', 'private.show': 'private' };

/** A name as it's compared with what's typed: no capitals, no accents. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function installMenus(rt: Rt) {
  const { view, container, doc } = rt;
  let keyboardMenu: HTMLElement | null = null;
  let pointedRow: Element | null = null;
  let expandedRow: HTMLElement | null = null;
  let placed = ''; // the menu placed last (kind, id, point, size)
  let before: HTMLElement | null = null; // what had the keys as the menu opened, and whether it gets them back
  let back = false;
  let rows: Element[] = []; // the open menu's row (a split's part: its row too)
  let typed = '', typedAt = 0; // the letters typed at the items, and when the last one was

  const slot = () => ((view.rootElement()?.querySelector('m-menu') ?? null) as HTMLElement | null);
  const open = () => !!rt.ui.menu;
  const compact = arcadiaBuilt(rt.themeInfo.id);
  const hover = hoverSelector(rt.host.windowHover);
  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  function stopHover() {
    if (hoverTimer != null) rt.cancel(hoverTimer);
    hoverTimer = null;
  }

  // What a right-click is on: a row with m-drag, else an action's row, else
  // the space's own name (m-rename="space").
  function subjectAt(target: EventTarget | null) {
    const drag = view.behaviorAt(target, 'm-drag');
    // (A split's row has no menu of its own: the part under the pointer, its tab's.)
    if (drag && drag.value !== 'split') {
      const item = view.subjectOf(drag.el);
      if (item?.id != null) return { kind: drag.value, id: item.id, row: drag.el };
    }
    // (Each turn ends on an action's element: there's a node to go up from.)
    for (let n: Node | null = target as Node; n; n = n!.parentNode) {
      const hit = view.actionAt(n);
      if (!hit) break;
      // (The preview card's Expand, one button for the space it's in: the other spaces.)
      if (hit.name === 'preview.expand') return { kind: 'preview' };
      if (ROW_OF_ACTION[hit.name] && hit.arg != null) return { kind: ROW_OF_ACTION[hit.name], id: hit.arg, row: hit.el };
      n = hit.el;
    }
    const rename = view.behaviorAt(target, 'm-rename', 'space');
    if (rename) return { kind: 'space', id: view.subjectOf(rename.el)?.id ?? rt.vm?.space?.id, row: rename.el };
    return null;
  }
  // The rows given the look they have under the pointer, and those before let go of it (one the pointer is on keeps it).
  function markRows(next: Element[]) {
    // The app prepares its sheets as it loads them. A page on its own needs the same rule at its first row menu.
    if (next.length && !rt.host.windowHover && !rt.theme.rewritten) {
      rt.theme.rewritten = (sheet) => prepareControlRules(sheet.cssRules, false);
      rt.theme.rewritten(rt.theme.sheet);
    }
    for (const el of rows) {
      if (next.includes(el)) continue;
      el.removeAttribute(MENU_ROW_ATTR);
      if (rt.host.windowHover && !rt.behaviors.hover.on(el)) el.removeAttribute(HOVER_ATTR);
    }
    rows = next;
    for (const el of rows) {
      el.setAttribute(MENU_ROW_ATTR, '');
      if (rt.host.windowHover) el.setAttribute(HOVER_ATTR, '');
    }
  }

  // The theme's way of drawing "+" (`--m-add-menu` on its root: `arc`, Arc's popover and items; M2.10).
  const lookOf = (kind: string) => {
    if (kind !== 'add') return arcadiaBuilt(rt.themeInfo.id) && ['tab', 'pin', 'folder', 'space', 'archived', 'private', 'profile'].includes(kind) ? 'compact' : null;
    const root = rt.view.rootElement?.();
    const look = root ? (rt.win as Window).getComputedStyle(root).getPropertyValue('--m-add-menu').trim() : '';
    return look === 'arc' ? 'arc' : null;
  };
  function show({ row, ...target }: { kind: any; id?: any; profile?: string | null; row?: Element }, point: { x: number; y: number; }, { above = false } = {}) {
    stopHover();
    if (compact && target.kind === 'add' && rt.ui.menu?.kind === 'add') { close(); return true; }
    const selection = rt.behaviors.selection.menuFor(target.kind, target.id);
    // (A favorite's tile shows no name in most themes: nothing to rename there.)
    const named = target.kind === 'favorite' || target.kind === 'tab' ? rt.behaviors.rename.shown(target.kind, target.id) : undefined;
    if (!open()) [before, back, typed] = [focusToReturn(container.activeElement), false, ''];
    const creates = view.reads('newSpace') || undefined;
    markRows(row ? [row, view.behaviorAt(row, 'm-drag')?.el].filter((el, i, all): el is NonNullable<typeof el> => !!el && all.indexOf(el) === i) : []);
    rt.setUi({ menu: { ...target, kind: target.kind, named, creates, id: target.id ?? null, x: point.x, y: point.y, above, confirming: null, look: lookOf(target.kind), selection } });
    if (!rt.vm?.menu) { rt.setUi({ menu: null }); return false; }
    return true;
  }
  /** Its menu at a row the keyboard is on: under its name. */
  function showAt(el: Element) {
    const target = subjectAt(el);
    if (!target) return false;
    const box = el.getBoundingClientRect();
    return show(target, { x: box.left + Math.min(24, box.width / 2), y: box.bottom - 4 });
  }
  function close() {
    if (!open()) return;
    stopHover();
    rt.setUi({ menu: null });
  }

  rt.listen(container, 'contextmenu', (e: MouseEvent) => {
    if (!view.owns(e.target) || rt.behaviors.rename?.editingContains(e.target)) return;
    const s = slot();
    if (s?.contains((e.target as Node))) { e.preventDefault(); return; }
    const target = subjectAt(e.target);
    if (!target) { close(); return; }
    e.preventDefault();
    e.stopPropagation();
    show(target, { x: e.clientX, y: e.clientY });
  });

  // The parent stays in place while a group is open. A short window may
  // scroll either list. In a narrow window, Back is the first child item.
  const childOf = (s: Element) => s.querySelector<HTMLElement>('.tab-menu.child');
  function items(s: HTMLElement, nested = false) {
    const within = compact && (nested ? childOf(s) : s.firstElementChild);
    return view.actionElements('menu.run', within || s).filter(el => !el.matches('[aria-disabled=true],:disabled')
      && (!nested || s.hasAttribute('m-stacked') || view.actionOf(el)?.arg !== 'return')) as HTMLElement[];
  }
  function keyboard(s: HTMLElement) {
    pointedRow = null;
    expandedRow?.removeAttribute('m-hover-away');
    keyboardMenu = s;
    if (compact) s.setAttribute('m-keyboard', '');
    stopHover();
  }
  function pointer() {
    if (!keyboardMenu) return;
    keyboardMenu.removeAttribute('m-keyboard');
    if (compact) keyboardMenu.focus({ preventScroll: true });
    keyboardMenu = null;
  }
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    const menu = rt.ui.menu;
    if (!menu) return;
    const s = slot();
    if (!s?.contains(e.target as Node)) return;
    if ((e.key === 'Escape' || e.key === 'ArrowLeft') && menu.group) {
      e.preventDefault();
      stopHover();
      rt.dispatch('menu.run', 'return', 'behavior');
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); back = true; close(); return; }
    let current = container.activeElement;
    if (compact) {
      const pointed = !s.hasAttribute('m-keyboard') && s.querySelector('.menu-item' + hover);
      if (pointed) current = pointed;
      const hit = view.actionAt(current);
      if (hit?.name === 'menu.run' && ((e.key === 'ArrowRight' && String(hit.arg).startsWith('group-'))
          || ((e.key === 'Enter' || e.key === ' ') && pointed))) {
        e.preventDefault();
        keyboard(s);
        rt.dispatch('menu.run', hit.arg, 'behavior');
        return;
      }
    }
    // (Letters go to an item by its name; Space is one of them only within a name begun.)
    const going = typed && e.timeStamp - typedAt < 800;
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing && (e.key !== ' ' || going)) {
      e.preventDefault();
      const letter = plain(e.key);
      // (The same letter again: the next one with it.)
      typed = going && typed !== letter ? typed + letter : letter;
      typedAt = e.timeStamp;
      const names = new Map(rt.vm?.menu?.panels.flatMap((p) => p.items.map((i) => [i.id, plain(i.label ?? '')] as const)));
      const rows = items(s, !!menu.group), at = rows.findIndex((el) => el === current);
      const from = typed.length > 1 ? Math.max(at, 0) : at + 1;
      const to = [...rows.slice(from), ...rows.slice(0, from)].find((el) => names.get(String(view.actionOf(el)?.arg))?.startsWith(typed));
      if (!to) return;
      keyboard(s);
      to.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && !(compact && ['Home', 'End', 'Tab'].includes(e.key))) return;
    e.preventDefault();
    keyboard(s);
    const list = items(s, !!menu.group);
    if (!list.length) return;
    const at = list.findIndex(el => el === current);
    const step = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1
      : at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
    list[next].focus();
  });
  // Highlight by CSS on every pointer crossing. Delay only opening a group
  // so crossing multiple rows never builds a stack of unwanted menus. Moving
  // diagonally into an open child gets extra time before its parent changes.
  function pointAt(target: Element | null, moved: boolean) {
    if (keyboardMenu && !moved) return;
    if (moved) pointer();
    const hit = view.actionAt(target);
    const row = hit?.name === 'menu.run' && hit.el.closest('m-menu') ? hit.el : null;
    if (!compact) {
      // Themes that paint :focus see the same changes from either source.
      const active = container.activeElement;
      if (row && row !== active) row.focus({ preventScroll: true });
      else if (!row && active && view.actionOf(active)?.name === 'menu.run') {
        active.closest<HTMLElement>('m-menu')?.focus({ preventScroll: true });
      }
      return;
    }
    const menu = rt.ui.menu;
    if (menu?.look !== 'compact' || (row === pointedRow && hoverTimer != null)) return;
    pointedRow = row;
    stopHover();
    const parent = row && !row.closest('.tab-menu.child');
    // Retain the open path in the gap and in the child. In the parent,
    // invalidate the old fill directly, even while the child stays open.
    expandedRow?.toggleAttribute('m-hover-away', !!parent && row !== expandedRow);
    if (!parent || !hit || !moved) return;
    const group = String(hit.arg).startsWith('group-') ? String(hit.arg).slice(6) : undefined;
    if (menu.group === group) return;
    hoverTimer = rt.later(() => {
      hoverTimer = null;
      if (rt.ui.menu !== menu || keyboardMenu || !row.isConnected || row !== pointedRow
        || !row.matches(hover)) return;
      rt.dispatch('menu.run', group ? hit.arg : 'return', 'behavior');
    }, menu.group ? 180 : 105);
  }
  // Any press outside the menu closes it. Presses in the UI are judged here
  // (in a closed shadow root a document listener sees only the host).
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    if (!open()) return;
    stopHover();
    if (slot()?.contains(e.target as Node)) return;
    if (compact && rt.ui.menu?.kind === 'add') {
      const hit = view.actionAt(e.target);
      if (hit?.name === 'menu.open' && hit.arg === 'add') return;
    }
    close();
  }, true);
  rt.listen(doc, 'pointerdown', (e: PointerEvent) => {
    if (open() && container.nodeType !== 9 && e.target !== (container as ShadowRoot).host) close();
  }, true);
  rt.listen(rt.win, 'blur', () => close());

  return {
    open: (target: { kind: string, id?: any, profile?: string | null }, point: { x: number, y: number }, options: { above?: boolean }) => show(target, point, options),
    close, showAt,
    /** The row whose menu is open. */
    row: () => (open() ? rows[0] ?? null : null),
    pointAt, stopHover,
    /** An item chosen: its action, checked; one that asks first, asked. */
    run(itemId: string) {
      const menu = rt.ui.menu;
      if (!menu) return false;
      const item = menuItems(menu, { state: rt.viewState(), space: rt.vm?.space, favorites: rt.vm?.favorites, features: (rt.host.platform as any)?.features ?? null }).find((i) => i.id === itemId && !i.separator);
      if (!item) return false;
      // (Drawn, doing nothing: Arc's Boost. The menu stays.)
      if (item.inert) return false;
      if (item.group !== undefined) {
        stopHover();
        const back = !item.group;
        const was = menu.group;
        const keyboard = !!slot()?.hasAttribute('m-keyboard');
        if (item.group !== was) rt.setUi({ menu: { ...menu, group: item.group || undefined, confirming: null } });
        const s = slot();
        if (!s) return true;
        if (!back) childOf(s)?.scrollTo(0, 0);
        if (keyboard) {
          const list = items(s, !back);
          const pick = back ? list.find(el => view.actionOf(el)?.arg === 'group-' + was)
            : list.find(el => view.actionOf(el)?.arg !== 'return');
          (pick ?? s).focus();
        } else s.focus({ preventScroll: true });
        return true;
      }
      if (item.confirm && menu.confirming !== item.id) {
        rt.setUi({ menu: { ...menu, confirming: item.id } });
        return true;
      }
      // (Opened by the keyboard on a row: that row has the keys again, and the one in its place if the item closes it.)
      back ||= !!before?.hasAttribute('m-row-stop');
      close();
      if (menu.kind === 'addOn') return rt.behaviors.addOns.run(menu.id, item.action);
      if (menu.selection) return rt.behaviors.selection.run(menu.selection, item.action, item.arg);
      // (Where the menu was: what opens from it opens there, Edit Theme Color's panel.)
      rt.behaviors.selection.clear();
      return rt.dispatch(item.action as string, item.arg, 'menu', { point: { x: menu.x, y: menu.y } }); // (not a separator: it has an action)
    },
    afterRender(vm: ViewModel) {
      if (rt.ui.menu && !vm.menu) { close(); return; } // its row is gone
      if (!vm.menu) {
        // (Closed by Escape: nothing else has asked for the keys.)
        const had = before, now = container.activeElement;
        before = null;
        if (back && had?.isConnected && (!now || now === rt.doc.body || now.localName === 'm-menu')) had.focus({ preventScroll: true });
        back = false;
        markRows([]);
        stopHover();
        keyboardMenu?.removeAttribute('m-keyboard');
        keyboardMenu = null;
        pointedRow = null;
        expandedRow?.removeAttribute('m-hover-away');
        expandedRow = null;
        placed = '';
        return;
      }
      if (compact && rt.ui.menu?.group && vm.menu.panels.length === 1) {
        rt.setUi({ menu: { ...rt.ui.menu, group: undefined } });
        slot()?.focus({ preventScroll: true });
        return;
      }
      const s = slot();
      if (!s?.firstElementChild) return;
      if (!compact && vm.menu.kind === 'profile') {
        const icons = new Map(vm.menu.items.map(i => [i.id, i.mark] as const));
        for (const row of view.actionElements('menu.run', s)) {
          const mark = icons.get(String(view.actionOf(row)?.arg));
          if (!mark?.startsWith('data:image/png;base64,')) continue;
          const image = row.querySelector<HTMLImageElement>('img[data-browser]') ?? row.ownerDocument.createElement('img');
          image.dataset.browser = '';
          image.width = image.height = 16;
          image.alt = '';
          image.style.marginInlineEnd = '6px';
          if (image.src !== mark) image.src = mark;
          if (!image.parentElement) row.prepend(image);
        }
      }
      const creation = compact && vm.menu.kind === 'add';
      if (compact) {
        s.toggleAttribute('m-creation', creation);
        s.toggleAttribute('m-below', creation && !rt.ui.menu?.above); // (under its button: a theme's arrow is at its top)
        const marks = new Map(vm.menu.panels.flatMap((p) => p.items.map((i) => [i.id, i.mark] as const)));
        drawMenuIcons(s, rt.themeInfo.marks, (item) => marks.get(String(view.actionOf(item)?.arg)) ?? null);
        let current: HTMLElement | null = null;
        for (const item of s.querySelectorAll<HTMLElement>('.menu-item[data-icon^="group-"]')) {
          if (!item.hasAttribute('aria-haspopup')) item.setAttribute('aria-haspopup', 'menu');
          const expanded = String(item.dataset.icon === 'group-' + rt.ui.menu?.group);
          if (item.getAttribute('aria-expanded') !== expanded) item.setAttribute('aria-expanded', expanded);
          if (expanded === 'true') current = item;
        }
        if (expandedRow !== current) {
          expandedRow?.removeAttribute('m-hover-away');
          expandedRow = current;
        }
      }
      // At the pointer, kept inside the window (`above`: its bottom there).
      // The pointer is in the page's pixels, the menu placed in Margin's
      // (the page's zoom: rt.scale).
      const w = s.offsetWidth;
      const h = s.offsetHeight;
      const k = rt.scale?.() || 1;
      const key = `${rt.win.innerWidth}:${rt.win.innerHeight}:${vm.menu.kind}:${vm.menu.id}:${vm.menu.x}:${vm.menu.y}:${w}:${h}:${k}`;
      const child = compact && childOf(s);
      if (!child && compact) s.removeAttribute('m-stacked');
      if (key === placed && !child) return;
      const first = !placed;
      placed = key;
      const win = rt.win;
      const y0 = rt.ui.menu?.above ? vm.menu.y * k - h - (creation ? 16 : 6) : vm.menu.y * k + (creation ? 16 : 0);
      const x = Math.max(4, Math.min(vm.menu.x * k + (creation ? 32 - w : 0), win.innerWidth * k - w - 4));
      const y = Math.max(4, Math.min(y0, win.innerHeight * k - h - 4));
      s.style.setProperty('--m-menu-x', `${Math.round(x)}px`);
      s.style.setProperty('--m-menu-y', `${Math.round(y)}px`);
      if (child) {
        const row = expandedRow;
        const cw = child.offsetWidth;
        const room = win.innerWidth * k;
        const parentY = row ? (row.getBoundingClientRect().top - s.getBoundingClientRect().top) * k : 0;
        const right = x + w + cw + 2 <= room;
        const left = x >= cw + 2;
        s.toggleAttribute('m-stacked', !left && !right);
        const dx = right ? w - 2 : left ? 2 - cw : Math.max(4 - x, Math.min(0, room - cw - x - 4));
        const dy = Math.max(4 - y, Math.min(right || left ? parentY - 6 : 0, win.innerHeight * k - child.offsetHeight - y - 4));
        child.style.left = Math.round(dx) + 'px';
        child.style.top = Math.round(dy) + 'px';
      }
      if (first) {
        s.tabIndex = -1;
        s.focus({ preventScroll: true }); // keys work; nothing highlighted until hover or ↓/↑
      }
    },
    busy: () => open(),
  };
}
