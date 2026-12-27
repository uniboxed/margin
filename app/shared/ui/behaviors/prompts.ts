import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { arcadiaBuilt } from '../themes/packages.ts';

// A confirmation is modal only while its card is on screen. Give it a safe
// focus target even when every offered action would delete something.
export function installPrompts(rt: Rt) {
  if (!arcadiaBuilt(rt.themeInfo.id)) return {};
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
      const dialog = view.rootElement()?.querySelector<HTMLElement>('m-prompt [role=alertdialog]');
      if (!dialog) return;
      if (!card) previous = container.activeElement as HTMLElement | null;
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
