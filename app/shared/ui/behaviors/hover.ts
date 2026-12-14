import type { Rt } from '../runtime.ts';
import { panelAt } from '../panel-root.ts';

// One pointer for the page, whether the window is receiving pointer events
// directly or the host hit-tests on its behalf. A layout change can move a
// row underneath it, but cannot take the selection away from the keyboard.
export function installHover(rt: Rt) {
  const { container, behaviors } = rt;
  let target: Element | null = null;
  let hosted = false;
  let lastX = NaN, lastY = NaN;
  let dismissed = false;

  function dismiss() {
    dismissed = true;
    behaviors.hints.hide?.();
    behaviors.menus.stopHover();
  }
  function point(next: Element | null, moved: boolean) {
    const changed = next !== target;
    target = next;
    if (!next) {
      dismiss();
      if (rt.ui.menu) behaviors.menus.pointAt(null, false);
      return;
    }
    const resume = dismissed && moved;
    // A redraw may have put a different control under a still pointer.
    // Leave it eligible for a dwell on the first actual move within it.
    if (changed || moved) dismissed = !moved;
    if (!changed && !resume) return;
    if (rt.ui.menu) behaviors.menus.pointAt(next, moved);
    else if (rt.ui.palette.open && moved) behaviors.palette.pointAt(next);
    behaviors.hints.pointAt?.(next, moved);
  }

  function direct(e: PointerEvent) {
    if (e.buttons || e.pointerType === 'touch') return;
    // The document sees only the outer host. Its closed root gets the
    // same event with the real target, even between adjacent controls.
    if (e.target instanceof Element && panelAt(e.target)) return;
    // WebKit can dispatch crossings during a redraw at its frozen position.
    // Only a real move hands control back, even if there was no pointerover.
    if (hosted && (e.type !== 'pointermove' || !e.isTrusted)) return;
    const moved = hosted || e.clientX !== lastX || e.clientY !== lastY;
    hosted = false;
    lastX = e.clientX;
    lastY = e.clientY;
    point(e.target instanceof Element ? e.target : null, moved);
  }
  rt.listen(container, 'pointerover', direct, true);
  rt.listen(container, 'pointermove', direct, true);
  rt.listen(container, 'pointerout', (e: PointerEvent) => {
    if (!hosted && (!(e.relatedTarget instanceof Node) || !container.contains(e.relatedTarget))) leave();
  }, true);

  function leave() {
    lastX = lastY = NaN;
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
    panel(root: ShadowRoot) {
      // The root owns these listeners so closing the panel releases them.
      root.addEventListener('pointerover', direct as EventListener, true);
      root.addEventListener('pointermove', direct as EventListener, true);
      root.addEventListener('scroll', scrolled, { capture: true, passive: true });
    },
    hostHover(next: Element | null, refresh = false) {
      hosted = true;
      point(next, !refresh);
    },
    afterRender() {
      // A redraw is not a physical exit. Remember the last coordinates so
      // the replacement row cannot take a keyboard selection.
      if (target && !target.isConnected) point(null, false);
    },
  };
}
