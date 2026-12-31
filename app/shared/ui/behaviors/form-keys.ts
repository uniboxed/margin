// The keys of a form in the sidebar, Edit Space and Create a Space (ui/behaviors/editor.ts, ends.ts), in every theme:
// Return does it and Escape gives it up for as long as it's open, wherever the keys are in it. A color picked with the
// mouse leaves them with nothing at all (Safari's engine gives a clicked button no focus), and the two did nothing then.
// Its colors are a group of radio buttons: one stop for Tab, the arrow keys choose.
import type { Rt } from '../runtime.ts';

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function formKeys(rt: Rt, form: {
  open: () => boolean,
  /** Its fields' names (`m-input`), its first one says where it's drawn; the action of its colors. */
  fields: string[], color: string,
  done: () => void, cancel: () => void,
}) {
  const { view, container, doc } = rt;
  const colors = () => view.actionElements(form.color).filter((el) => el.getAttribute('role') === 'radio' && el.getClientRects().length) as HTMLElement[];
  /** Something over it has the keys, or the sidebar it's in is away. */
  const covered = () => !!rt.ui.menu || !!rt.ui.prompt || rt.ui.palette.open || rt.behaviors.iconPicker.shown || rt.behaviors.appIcon.shown || rt.behaviors.backgroundPicker.busy()
    || rt.vm?.window.sidebar === 'hidden' || !view.input(form.fields[0])?.getClientRects().length;
  const nothing = (el: EventTarget | null) => el === doc.body || el === doc.documentElement;

  function onKey(e: KeyboardEvent) {
    if (!form.open() || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key !== 'Enter' && e.key !== 'Escape' && !STEP[e.key]) return;
    const el = e.target as Element, field = form.fields.includes(view.inputs.get(el) ?? ''), radio = colors().includes(el as HTMLElement);
    if (radio && STEP[e.key]) {
      e.preventDefault();
      const all = colors(), to = all[(all.indexOf(el as HTMLElement) + STEP[e.key] + all.length) % all.length];
      rt.dispatch(form.color, view.actionOf(to)?.arg, 'behavior');
      to.focus({ preventScroll: true });
      return;
    }
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    // (One of its buttons: Return presses it. The color its arrow keys are on is chosen already.)
    if (!field && !radio && !nothing(el)) {
      if (e.key === 'Enter') return;
      // Profile and Theme belong to this form too, though their actions open other things.
      const pane = view.input(form.fields[0])?.closest('m-editor, [data-swipe-pane]');
      if (!pane?.contains(el) && view.actionOf(el)?.name.split('.')[0] !== form.color.split('.')[0]) return;
    }
    if (covered()) return;
    e.preventDefault();
    if (e.key === 'Enter') form.done(); else form.cancel();
  }
  rt.listen(container, 'keydown', onKey);
  // (Nothing focused in the app's window: the key comes to the page itself, never to a theme's own tree in it.)
  if (rt.host.appWindow && (container as Node) !== doc) rt.listen(doc, 'keydown', (e: KeyboardEvent) => { if (nothing(e.target)) onKey(e); });

  return {
    /** Drawn: one of its colors is a stop for Tab, the one chosen. */
    mark() {
      const all = colors(), stop = all.find((el) => el.getAttribute('aria-checked') === 'true') ?? all[0];
      for (const el of all) if (el.tabIndex !== (el === stop ? 0 : -1) || !el.hasAttribute('tabindex')) el.tabIndex = el === stop ? 0 : -1;
    },
  };
}
