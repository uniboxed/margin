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
  return {
    afterRender(vm: ViewModel) {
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
