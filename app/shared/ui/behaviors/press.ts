// A press (Arc): a tab, a pin whose tab is open, or a space's chip switches
// as the mouse button goes down, not once it's back up, so the row (or the
// space) is highlighted at once; the click that follows does nothing more.
// Only the main button of a mouse or trackpad, without ⌃ (the Mac's
// right-click: the menu); not a nested control (a row's close button); not
// a touch or a pen (a press there can start a scroll). A pin not open yet
// opens on click (pressing it to drag it elsewhere doesn't open it).
// While the button is down the row has the class `m-pressed` (a theme can
// shrink it a little, as Arcadia does), kept through redraws.
// (themes/arcadia/sidebar.js, "A press switches".)
// A tab's row pressed and dragged onto the page (docs/FLEX-SPLIT.md step 2) goes beside or into what was shown before
// the press: the drag asks for that back (`switchBack`) as it first reaches the page.
// In Margin's own window with a window hosted in the page area, a switch is a whole hosted window's swap: a tab's row
// that drags (or an open pin's) doesn't switch on the press there, or a drag onto the page would swap the page to the dragged tab and back
// before the split (a flash, unfrozen). Its switch waits: on the release, no drag begun, or once the press has held
// still SWITCH_HOLD_MS (a long press still switches as the button's held); a drag begun takes it back unsent, so there's
// nothing to switch back (decisions/2026-12-20-split-drop-smooth.md).
import type { Rt } from '../runtime.ts';
import { DRAG_START_PX } from './drag.ts';

// The actions a press runs, and the rows that show `m-pressed`.
const SWITCHES = new Set(['tab.activate', 'split.focus', 'pin.open', 'space.switch']);
// (The two whose argument is the tab they show.)
const TABS = new Set(['tab.activate', 'split.focus']);
const PRESSED_ROWS = new Set(['tab.activate', 'pin.open', 'folder.toggle', 'tab.new']);
/** How long a still press on a tab's row waits, in Margin's window with a page hosted, before it switches anyway. */
export const SWITCH_HOLD_MS = 150;

export function installPress(rt: Rt) {
  const { view, doc } = rt;
  let pressed: { name: string, arg: unknown, close?: Element } | null = null;
  let away = false; // and this page is on its way out (in pages: a drag can't start)
  let pressedEl: Element | null = null;
  // The tab shown before a press switched to another (null: the press switched nothing).
  let before: number | string | null = null;
  // A press's switch not sent yet (Margin's window, a page hosted, a tab's row that drags): its action, the press's
  // point, its pointer, its timer, and whether the pointer has moved off the drag's start since.
  let deferred: { name: string, arg: unknown, tabId: number, el: Element, event: PointerEvent, pointerId: number, x: number, y: number, moved: boolean, timer: ReturnType<typeof setTimeout> } | null = null;
  const drop = () => { if (deferred) rt.cancel(deferred.timer); deferred = null; };
  // The switch sent (what was shown before it kept, for switchBack).
  const send = (name: string, arg: unknown, el: Element, event: PointerEvent, tabId: number | null) => {
    const shown = rt.vm?.tab?.id ?? null;
    before = tabId != null && shown != null && shown !== tabId ? shown : null;
    rt.dispatch(name, arg, 'theme', { element: el, event });
  };
  const fire = () => {
    const d = deferred;
    drop();
    if (!d || rt.behaviors.drag?.active()) return;
    send(d.name, d.arg, d.el, d.event, d.tabId);
  };
  // Whether a press's switch waits (a tab's row that drags, an open pin's or a split's, Margin's window with a page hosted).
  const waits = (name: string, target: EventTarget | null) => {
    const h = rt.host as { appWindow?: boolean, pageHosted?: boolean };
    return (TABS.has(name) || name === 'pin.open') && !!h.appWindow && !!h.pageHosted && ['tab', 'split', 'pin'].includes(view.behaviorAt(target, 'm-drag')?.value ?? '');
  };

  const release = () => {
    pressedEl?.classList.remove('m-pressed');
    pressedEl = null;
  };

  rt.listen(rt.container, 'pointerdown', (e: PointerEvent) => {
    release();
    drop();
    pressed = null;
    away = false;
    before = null;
    if (e.button !== 0 || (e.ctrlKey && (!rt.host.appWindow || rt.host.platform.os === 'mac')) || !e.isPrimary || !view.owns(e.target)) return;
    if (rt.behaviors.rename?.editingContains(e.target) || rt.behaviors.drag?.active()) return;
    const hit = view.actionAt(e.target);
    if (!hit) return;
    const selecting = e.pointerType === 'mouse' && rt.behaviors.selection.press(hit.name, hit.arg, hit.el, e, true);
    if (selecting) {
      // A modified press already selected the row. A plain press on a selected
      // row waits for click, so dragging it never activates the page.
      if (selecting === 'select') pressed = { name: hit.name, arg: hit.arg };
      return;
    }
    if (e.ctrlKey) return;
    if (hit.name === 'tab.close' && e.pointerType === 'mouse') {
      pressed = { name: hit.name, arg: hit.arg, close: hit.el };
      return;
    }
    if (PRESSED_ROWS.has(hit.name)) {
      pressedEl = hit.el;
      hit.el.classList.add('m-pressed');
    }
    if (e.pointerType !== 'mouse' || !SWITCHES.has(hit.name)) return;
    if (hit.name === 'split.focus' && e.altKey) return; // (⌥: its click separates the split, ui/runtime.ts themeClick)
    const vm = rt.vm;
    let tabId: number | null = null;
    if (TABS.has(hit.name)) tabId = hit.arg as number; // (its tab's id: ui/actions.ts)
    if (hit.name === 'pin.open') {
      const pin = vm?.space?.pinned.flatMap((p) => (p.isFolder ? p.pins : [p])).find((p) => p.id === hit.arg);
      if (!pin?.open) return; // a pin not open: on click
      tabId = pin.tabId;
    }
    // A second press on a tab on its way already: nothing more.
    if (tabId != null && rt.ui.switchingTo === tabId) { pressed = { name: hit.name, arg: hit.arg }; return; }
    pressed = { name: hit.name, arg: hit.arg };
    if (tabId != null && waits(hit.name, e.target)) {
      deferred = { name: hit.name, arg: hit.arg, tabId, el: hit.el, event: e, pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false, timer: rt.later(() => { if (deferred && !deferred.moved) fire(); }, SWITCH_HOLD_MS) };
      return;
    }
    const own = rt.ownTab();
    away = !rt.host.appWindow && own != null && ((tabId != null && tabId !== own) || (rt.ui.switchingTo != null && rt.ui.switchingTo !== own));
    send(hit.name, hit.arg, hit.el, e, tabId);
  });
  // (Moved off the drag's start: a drag, not a long press; its switch waits for the release, if no drag begins.)
  rt.listen(doc, 'pointermove', (e: PointerEvent) => {
    const d = deferred;
    if (!d || d.moved || e.pointerId !== d.pointerId) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) * (rt.scale?.() || 1) >= DRAG_START_PX) d.moved = true;
  }, true);
  const cancel = () => { release(); if (pressed?.close) pressed = null; };
  rt.listen(doc, 'pointerup', (e: PointerEvent) => {
    release();
    if (deferred && e.pointerId === deferred.pointerId) fire();
  }, true);
  rt.listen(doc, 'pointercancel', () => { drop(); cancel(); }, true);
  rt.listen(rt.win, 'blur', cancel);

  return {
    /** A drag began from the press: its switch, if it still waits, isn't sent (nothing to switch back from). */
    dragStarted: drop,
    /** Whether a press's switch is waiting (tests). */
    waiting: () => deferred != null,
    /** A switch already ran on press (or on its release, one that waited). A close runs on click, only on the same button
     * and tab. Dragging off × can otherwise produce a click on the parent row. */
    consumes(name: string, arg: unknown, element: Element, event: Event) {
      if (!pressed || !((event as UIEvent).detail > 0)) return false;
      const down = pressed;
      pressed = null;
      const same = name === down.name && arg === down.arg;
      return down.close ? !same || element !== down.close : same;
    },
    /** This page is on its way out after a press (a drag can't start). */
    away: () => away,
    /**
     * The tab shown before this press switched shown again (a tab's row dragged onto the page: it goes beside or into
     * what was there); once a press. Whether it asked.
     */
    switchBack() {
      const tab = before;
      before = null;
      if (tab == null || !pressed) return false;
      return !!rt.dispatch('tab.activate', tab, 'behavior');
    },
  };
}
