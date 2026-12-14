import { HINT_STYLE } from './render.ts';
import type { Rt } from './runtime.ts';

// These panels keep their DOM private from the theme. The app's pointer bridge
// still needs to hit-test their controls while the browser owns keyboard focus.
const panels = new WeakMap<Element, ShadowRoot>();

export function panelRoot(host: HTMLElement, rt: Rt) {
  const root = host.attachShadow({ mode: 'closed' });
  panels.set(host, root);
  rt.behaviors.hover.panel(root);
  if (rt.view.options.controlHints) {
    const style = host.ownerDocument.createElement('style');
    style.textContent = HINT_STYLE;
    root.append(style);
  }
  return root;
}

export function panelAt(host: Element) {
  return panels.get(host);
}
