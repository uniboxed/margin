// All the words, including links and titles supplied by an answer, are text. Only Margin makes elements and actions.
import type { Answer } from './messages.ts';

export type Ask = (name: string, arg?: Record<string, unknown>) => Promise<Answer>;
type Child = Element | string | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: Child[]) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const child of children) if (child) e.append(child);
  return e;
}
// One set of marks, drawn here, so a font or a theme never changes their size or line.
const MARKS = {
  write: 'M8.4 3.5H4.3A1.3 1.3 0 0 0 3 4.8v6.9A1.3 1.3 0 0 0 4.3 13h6.9a1.3 1.3 0 0 0 1.3-1.3V7.6M6.9 9.1l.5-2 5.1-5.1 1.5 1.5-5.1 5.1z', less: 'M3.5 8h9', close: 'M4 4l8 8M12 4l-8 8', down: 'M4.5 6.5 8 10l3.5-3.5', next: 'M6.5 4.5 10 8l-3.5 3.5', back: 'M9.5 4.5 6 8l3.5 3.5',
  send: 'M8 13V3.5M4 7.3l4-4 4 4', stop: 'M5 5h6v6H5z', done: 'M3.5 8.4l3 3 6-6.6', out: 'M5 11l6-6M6.2 5H11v4.8',
};
export function mark(name: keyof typeof MARKS, cls = 'icon') {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('class', `${cls} i-${name}`);
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', MARKS[name]);
  svg.append(path);
  return svg;
}
export function button(label: string, click: () => void, cls = 'btn', mark?: string | Node) {
  const b = el('button', cls);
  b.append(mark ?? label);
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
