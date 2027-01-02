import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { panelAt } from '../panel-root.ts';

// A confirmation is modal only while its card is on screen. Give it a safe
// focus target even when every offered action would delete something. In every
// theme, one from outside too: there Return and Escape went to what was behind
// the question (2026-12-27).
export function installPrompts(rt: Rt) {
  const { container, view } = rt;
  let card: HTMLElement | null = null;
  let previous: HTMLElement | null = null;
  let id: string | undefined;
  rt.listen(container, 'keydown', (event: KeyboardEvent) => {
    if (!card || !card.contains(event.target as Node) || event.isComposing) return;
    if (event.key !== 'Tab' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      rt.dispatch('prompt.close', undefined, 'behavior');
      return;
    }
    const choices = [...card.querySelectorAll<HTMLButtonElement>('button:enabled')];
    if (!choices.length) return;
    const index = choices.indexOf(container.activeElement as HTMLButtonElement);
    const next = event.shiftKey ? (index <= 0 ? choices.length - 1 : index - 1) : (index + 1) % choices.length;
    choices[next].focus();
  }, true);
  // A notice: Escape closes it, once nothing nearer took the key.
  rt.listen(rt.win, 'keydown', (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !rt.vm?.notice || rt.vm.prompt || rt.ui.palette.open || rt.ui.menu || rt.ui.editor) return;
    event.preventDefault();
    rt.dispatch('notice.close', undefined, 'behavior');
  });
  // A notice up with the command bar stands over it (ui/render.ts BASE_CSS): in a small window, where its corner is the
  // bar's too, it goes down to the window's foot meanwhile, so the field stays in sight.
  let beside: string | null = null; // the notice the bar's open with
  let moved: HTMLElement | null = null;
  function clearOfBar(vm: ViewModel) {
    if (!vm.notice) { beside = null; return; } // (one on its way out goes from where it is)
    const id = vm.palette.open ? vm.notice.id : null;
    if (id === beside && (id == null ? !moved : !moved || moved.isConnected)) return;
    beside = id;
    const was = moved;
    was?.style.removeProperty('translate');
    moved = null;
    const field = id == null ? null : view.input('palette'), bar = field?.closest('[role="dialog"]')?.getBoundingClientRect();
    const notice = view.rootElement()?.querySelector<HTMLElement>('m-notice > *'), at = notice?.getBoundingClientRect();
    if (notice && at && field && bar) {
      const down = rt.win.innerHeight - 20 - at.bottom;
      const over = (r: DOMRect, y: number) => Math.max(0, Math.min(at.right, r.right) - Math.max(at.left, r.left)) * Math.max(0, Math.min(at.bottom + y, r.bottom) - Math.max(at.top + y, r.top));
      const covers = (y: number) => 1e6 * over(field.getBoundingClientRect(), y) + over(bar, y); // (the field before all)
      if (down > 0 && covers(down) < covers(0)) (moved = notice).style.setProperty('translate', `0 ${Math.round(down)}px`, 'important');
    }
    const shown = moved ?? (was?.isConnected ? was : null);
    if (shown && !rt.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) shown.animate?.([{ opacity: 0 }, { opacity: 1 }], 160);
  }
  return {
    afterRender(vm: ViewModel) {
      clearOfBar(vm);
      if (!vm.prompt) {
        if (!card) return;
        card = null;
        id = undefined;
        if (previous?.isConnected && (!container.activeElement || container.activeElement === rt.doc.body)) {
          previous.focus({ preventScroll: true });
        }
        previous = null;
        return;
      }
      if (card?.isConnected && id === vm.prompt.id) return;
      const slot = view.rootElement()?.querySelector('m-prompt');
      const dialog = (slot?.querySelector('[role=alertdialog]') ?? slot?.firstElementChild) as HTMLElement | null | undefined;
      if (!dialog) return;
      // (Asked in one of Margin's own panels, the theme store: what had the keys in it.)
      const active = container.activeElement;
      if (!card) previous = ((active && panelAt(active)?.activeElement) ?? active) as HTMLElement | null;
      card = dialog;
      id = vm.prompt.id;
      card.tabIndex = -1;
      const actions = vm.prompt.actions;
      const safe = actions.find(a => !a.danger && (a.id === 'cancel' || a.id === 'later'))
        ?? actions.find(a => !a.danger && a.primary);
      const choice = safe && view.actionElements('prompt.run', card).find(el => view.actionOf(el)?.arg === safe.id);
      const initial = (choice ?? card) as HTMLElement;
      initial.focus({ preventScroll: true });
    },
  };
}
