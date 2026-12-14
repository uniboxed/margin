// The pointer over a page in a panel that's never key (picture in picture's, the quick window's bar): WebKit's own
// :hover follows no move there (its window isn't key) and stays where a press left it, so Margin.app says where the
// pointer is (the panel's points, top left; none: it left) and the element there and each of its ancestors carry
// `m-hover`, the page's rules saying [m-hover] where they'd say :hover. Changed only where the element under it
// changes. (Margin's own window has more, for a panel that is key at times: host/overlay.ts "the page's own hover".)
export const HOVER_ATTR = 'm-hover';
export const HOVER_OFF = 'm-hover-off';

// None of these changes the measured contents of a bar or the page's hit regions.
export function hoverAttribute(name: string | null) {
  return name === HOVER_ATTR || name === HOVER_OFF || name === 'm-hover-hint' || name === 'm-hover-away';
}

// Every style rule's :hover becomes "WebKit's :hover where it isn't marked off, or [m-hover]", in place, in
// the sheets the page draws with (nested rules, @media, @supports and @layer blocks included). Once per sheet: a rule
// that already handles [m-hover-off] is left as it is. A never-key panel uses the host alone.
const HOVER_PSEUDO = /:hover(?![\w-])/g;
export function withHoverAttr(rules: CSSRuleList, hostOnly = false) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule && HOVER_PSEUDO.test(rule.selectorText) && !rule.selectorText.includes(`[${HOVER_OFF}]`)) {
      HOVER_PSEUDO.lastIndex = 0;
      // ((hover or marked) and (not marked off, or marked)): hovered not marked off, or marked. Its specificity is a plain
      // :hover's (:is() counts its weightiest part, one pseudo-class or attribute; :where() counts nothing), so the theme's
      // own order decides as it does with WebKit's :hover: the row shown keeps its fill under the pointer (2026-11-20:
      // ":is(:hover:not([m-hover-off]),[m-hover])" weighed two and outweighed the theme's `.active` rule).
      rule.selectorText = rule.selectorText.replace(HOVER_PSEUDO, hostOnly ? `[${HOVER_ATTR}]` : `:is(:hover,[${HOVER_ATTR}]):where(:not([${HOVER_OFF}]),[${HOVER_ATTR}])`);
    }
    HOVER_PSEUDO.lastIndex = 0;
    const inner = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules;
    if (inner) withHoverAttr(inner, hostOnly);
  }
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
  for (let i = 0; i < old; i++) previous[i].removeAttribute(HOVER_ATTR);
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
