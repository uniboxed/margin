// A caller with a native pointer source marks just the path to its latest
// hit. WebKit's own :hover can be one frame late or stay on the last click
// indefinitely while a hosted app has focus.
export const HOVER_ATTR = 'm-hover';
export function hoverSelector(windowHover?: boolean) {
  return windowHover ? '[m-hover]' : ':hover';
}

/** The row whose menu is open: its hover look is kept while the pointer is on the menu (ui/behaviors/menus.ts). */
export const MENU_ROW_ATTR = 'm-menu-row';

export function hoverAttribute(name: string | null) {
  return name === HOVER_ATTR || name === MENU_ROW_ATTR || name === 'm-hover-hint' || name === 'm-hover-away' || name === 'm-chosen';
}

/** Update the marked path, including the host above a shadow panel. */
export function markHover(previous: Element[], at: Element | null, hostAtPoint?: Element | null): Element[] {
  const chain: Element[] = [];
  for (let el: Element | null = at; el; el = el.parentElement) chain.push(el);
  if (hostAtPoint && !chain.includes(hostAtPoint)) {
    for (let el: Element | null = hostAtPoint; el; el = el.parentElement) chain.push(el);
  }
  // Most moves share the entire path above a row. Walk back from the
  // root, touching only the two short branches that changed.
  let old = previous.length, fresh = chain.length;
  while (old && fresh && previous[old - 1] === chain[fresh - 1]) { old--; fresh--; }
  for (let i = 0; i < old; i++) if (!previous[i].hasAttribute(MENU_ROW_ATTR)) previous[i].removeAttribute(HOVER_ATTR);
  for (let i = 0; i < fresh; i++) chain[i].setAttribute(HOVER_ATTR, '');
  return chain;
}

/** A page's hover marks: `at(x, y)` the pointer there (none: it left). */
export function hoverMarks(doc: Document) {
  let chain: Element[] = [];
  let x = NaN, y = NaN;
  function refresh() {
    const at = Number.isFinite(x) && Number.isFinite(y) ? doc.elementFromPoint(x, y) : null;
    if (at !== (chain[0] ?? null)) chain = markHover(chain, at);
  }
  return {
    at(left?: unknown, top?: unknown) {
      x = typeof left === 'number' ? left : NaN;
      y = typeof top === 'number' ? top : NaN;
      refresh();
    },
    refresh,
    /** The elements marked, the one under the pointer first. */
    marked(): readonly Element[] { return chain; },
  };
}
