import { commandKeys } from '../command-view.ts';
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';

// Both native pointer events and the host's inactive-window hover use one
// dwell timer. Crossing an icon or a keycap within one control leaves it alone.
export function installHints(rt: Rt) {
  if (rt.themeInfo.id !== 'arcadia') return {};
  const { view, doc } = rt;
  let hint: HTMLElement | null = null;
  let owner: HTMLElement | null = null;
  let waiting: ReturnType<typeof setTimeout> | null = null;
  function hide() {
    if (waiting != null) rt.cancel(waiting);
    waiting = null;
    hint?.remove();
    hint = owner = null;
  }

  function show() {
    waiting = null;
    const button = owner;
    const root = view.rootElement();
    if (!root || !button?.isConnected || !button.matches(':hover:not([m-hover-off]),[m-hover]')
      || button.matches('[aria-haspopup][aria-expanded=true]') || root.classList.contains('m-dragging')
      || (rt.behaviors.toolbar.busy?.() && !button.closest('m-site-panel'))) return hide();
    // Only a real dwell reads layout or looks up a binding. A disabled or
    // unknown shortcut gets no badge, and the label remains accessible.
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return hide();
    const tip = doc.createElement('m-tool-hint');
    tip.setAttribute('aria-hidden', 'true');
    tip.textContent = button.dataset.help ?? '';
    const action = view.actionOf(button)?.name;
    const command = button.dataset.tool === 'sidebar' || action === 'sidebar.toggle' ? 'toggle-sidebar'
      : button.dataset.tool === 'copy' || action === 'tab.copyUrl' ? 'copy-url' : null;
    if (command) {
      const keys = commandKeys(command, rt.state?.settings, rt.host.platform.features?.shortcuts);
      if (keys) {
        const badge = doc.createElement('kbd');
        badge.textContent = keys;
        tip.append(badge);
      }
    }
    root.append(tip);
    const k = rt.scale() || 1;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const x = (rect.left + rect.width / 2) * k - w / 2;
    tip.style.left = Math.max(5, Math.min(Math.round(x), rt.win.innerWidth * k - w - 5)) + 'px';
    const below = rect.bottom * k + 6;
    const y = below + h + 5 < rt.win.innerHeight * k ? below : rect.top * k - h - 6;
    tip.style.top = Math.max(5, Math.round(y)) + 'px';
    hint = tip;
  }
  function pointAt(target: Element | null) {
    if (owner && owner.contains(target)) return;
    if (owner) hide();
    if (rt.ui.menu || rt.ui.palette.open || rt.vm?.prompt) return;
    const button = target?.closest<HTMLElement>('button[data-help]');
    if (!button) return;
    owner = button;
    waiting = rt.later(show, 550);
  }
  rt.listen(rt.container, 'pointerover', (event: PointerEvent) => {
    if (!event.buttons && event.pointerType !== 'touch' && event.target instanceof Element) pointAt(event.target);
  }, true);
  rt.listen(rt.container, 'pointerout', (event: PointerEvent) => {
    if (owner && (!(event.relatedTarget instanceof Node) || !owner.contains(event.relatedTarget))) hide();
  }, true);
  for (const type of ['scroll', 'pointerdown', 'pointercancel', 'keydown']) rt.listen(rt.container, type, hide, true);
  rt.listen(rt.win, 'blur', hide);
  rt.listen(rt.win, 'resize', hide);
  return {
    hide, hostHover: pointAt, destroy: hide,
    afterRender(vm: ViewModel) {
      if (owner && (!owner.isConnected || vm.menu || vm.prompt || vm.palette.open)) hide();
    },
  };
}
