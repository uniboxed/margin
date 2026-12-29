// All the words, including links and titles supplied by an answer, are text. Only Margin makes elements and actions.
import type { Answer } from './messages.ts';

export type Ask = (name: string, arg?: Record<string, unknown>) => Promise<Answer>;
type Child = HTMLElement | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: Child[]) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const child of children) if (child) e.append(child);
  return e;
}
export function button(label: string, click: () => void, cls = 'btn', mark?: string) {
  const b = el('button', cls, mark ?? label);
  b.type = 'button';
  if (mark !== undefined) { b.setAttribute('aria-label', label); b.title = label; }
  b.addEventListener('click', click);
  return b;
}
export function toggle(label: string, on: boolean, click: () => void) {
  const b = button(label, click, 'switch', '');
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', String(on));
  return b;
}
export function disclosure(label: string, ...children: Child[]) {
  return el('details', '', el('summary', '', label), ...children);
}
/** Keep the keys on a control while its row is replaced by a push. */
export function redraw(box: HTMLElement, ...children: HTMLElement[]) {
  const active = (box.getRootNode() as ShadowRoot).activeElement as HTMLElement | null;
  const name = active && box.contains(active) ? active.dataset.keep || active.getAttribute('aria-label') || active.textContent : null;
  const scroll = box.scrollTop;
  box.replaceChildren(...children);
  if (name) Array.from(box.querySelectorAll<HTMLElement>('button,summary,select,input,textarea')).find((e) =>
    (e.dataset.keep || e.getAttribute('aria-label') || e.textContent) === name)?.focus({ preventScroll: true });
  box.scrollTop = scroll;
}
