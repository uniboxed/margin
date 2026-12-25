// A clicked Copy URL button's answer: `m-copied` on it for a moment, for a theme to show the address was copied (Arcadia
// turns the link into a checkmark and back). A second click starts it over. Only the clicked button gets it: the key and
// the menus copy without it.
const SHOWN_MS = 1900;
const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

export function markCopied(el: Element | null | undefined) {
  if (!el?.isConnected) return;
  clearTimeout(timers.get(el));
  if (el.hasAttribute('m-copied')) {
    el.removeAttribute('m-copied');
    // The styles read between the two, so the same animation starts again.
    el.getBoundingClientRect();
  }
  el.setAttribute('m-copied', '');
  timers.set(el, setTimeout(() => el.removeAttribute('m-copied'), SHOWN_MS));
}
