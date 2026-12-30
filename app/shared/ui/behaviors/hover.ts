import type { Rt } from '../runtime.ts';
import { panelAt } from '../panel-root.ts';

// One pointer for the page, whether the window is receiving pointer events
// directly or the host hit-tests on its behalf. A layout change can move a
// row underneath it, but cannot take the selection away from the keyboard.
export function installHover(rt: Rt) {
  const { container, behaviors } = rt;
  const fromWindow = rt.host.windowHover;
  let target: Element | null = null;
  let lastX = NaN, lastY = NaN; // where the pointer was last, in Margin or out: NaN before its first event
  let dismissed = false;

  function dismiss(e?: Event) {
    dismissed = true;
    behaviors.hints.hide?.(e?.type === 'pointerdown' ? target : null);
    behaviors.menus.stopHover();
  }
  /** `chooses`: whether it may take the command bar's selection: only a pointer known to have moved. */
  function point(next: Element | null, moved: boolean, chooses = moved) {
    const changed = next !== target;
    target = next;
    if (!next) {
      dismiss();
      if (rt.ui.menu) behaviors.menus.pointAt(null, false);
      behaviors.folderCard.pointAt(null, false);
      behaviors.themeStore?.pointAt(null, false);
      return;
    }
    // (Every move, within one control too: a card of the theme store turns over once the pointer rests on it.)
    behaviors.themeStore?.pointAt(next, moved);
    const resume = dismissed && moved;
    // A redraw may have put a different control under a still pointer.
    // Leave it eligible for a dwell on the first actual move within it.
    if (changed || moved) dismissed = !moved;
    if (!changed && !resume) return;
    if (rt.ui.menu) behaviors.menus.pointAt(next, moved);
    else if (rt.ui.palette.open && chooses) behaviors.palette.pointAt(next);
    behaviors.hints.pointAt?.(next, moved);
    behaviors.folderCard.pointAt(next, moved);
  }

  function direct(e: PointerEvent) {
    if (e.buttons || e.pointerType === 'touch') return;
    // The document sees only the outer host. Its closed root gets the
    // same event with the real target, even between adjacent controls.
    if (e.target instanceof Element && panelAt(e.target)) return;
    const moved = e.clientX !== lastX || e.clientY !== lastY, known = !Number.isNaN(lastX);
    lastX = e.clientX;
    lastY = e.clientY;
    point(e.target instanceof Element ? e.target : null, moved, moved && known);
  }
  // Never let a delayed browser crossing change a host selection, start
  // a second dwell or activate a submenu after the pointer has left.
  if (!fromWindow) {
    rt.listen(container, 'pointerover', direct, true);
    rt.listen(container, 'pointermove', direct, true);
    rt.listen(container, 'pointerout', (e: PointerEvent) => {
      if (!(e.relatedTarget instanceof Node) || !container.contains(e.relatedTarget)) { lastX = e.clientX; lastY = e.clientY; leave(); }
    }, true);
  }

  // (Where it was is kept: a window that lost the keys and has them again still has the pointer where it lay.)
  function leave() {
    point(null, false);
  }
  // A background list scrolling as a popup opens cannot cancel a dwell in it.
  function scrolled(e: Event) {
    if (e.target instanceof Node && e.target.contains(target)) dismiss();
  }
  rt.listen(container, 'scroll', scrolled, { capture: true, passive: true });
  for (const type of ['pointerdown', 'keydown', 'dragstart']) rt.listen(container, type, dismiss, true);
  rt.listen(container, 'pointercancel', leave, true);
  rt.listen(rt.win, 'blur', leave);
  rt.listen(rt.win, 'resize', dismiss);
  rt.listen(rt.doc, 'visibilitychange', () => { if (rt.doc.hidden) leave(); });
  return {
    dismiss,
    /** Whether the pointer is on it. */
    on: (el: Element) => !!target && el.contains(target),
    panel(root: ShadowRoot) {
      // The root owns these listeners so closing the panel releases them.
      if (!fromWindow) {
        root.addEventListener('pointerover', direct as EventListener, true);
        root.addEventListener('pointermove', direct as EventListener, true);
      }
      root.addEventListener('scroll', scrolled, { capture: true, passive: true });
    },
    hostHover(next: Element | null, refresh = false) {
      point(next, !refresh);
    },
    afterRender() {
      // A redraw is not a physical exit. Remember the last coordinates so
      // the replacement row cannot take a keyboard selection.
      if (target && !target.isConnected) point(null, false);
    },
  };
}
