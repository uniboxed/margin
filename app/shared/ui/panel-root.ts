// These panels keep their DOM private from the theme. The app's pointer bridge
// still needs to hit-test their controls while the browser owns keyboard focus.
const panels = new WeakMap<Element, ShadowRoot>();

export function panelRoot(host: HTMLElement) {
  const root = host.attachShadow({ mode: 'closed' });
  panels.set(host, root);
  return root;
}

export function panelAt(host: Element) {
  return panels.get(host);
}
