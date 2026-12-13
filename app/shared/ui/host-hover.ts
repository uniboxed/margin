// Hover from the native pointer bridge when the hosted app has keyboard
// focus. Sheets can be shared by several layouts in the same document.
export const HOVER_ATTR = 'm-hover';
export const HOVER_OFF = 'm-hover-off';
const prepared = new WeakSet<CSSStyleSheet>();

export function prepareHover(sheet: CSSStyleSheet) {
  if (prepared.has(sheet)) return;
  try {
    withHoverAttr(sheet.cssRules);
    prepared.add(sheet);
  } catch { /* A sheet that cannot be read keeps native hover. */ }
}

// Every style rule's :hover becomes "WebKit's :hover where it isn't marked off, or [m-hover]", in place, in
// the sheets the page draws with (nested rules, @media, @supports and @layer blocks included). Once per sheet: a rule
// that already says [m-hover] is left as it is.
const HOVER_PSEUDO = /:hover(?![\w-])/g;
function withHoverAttr(rules: CSSRuleList) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule && HOVER_PSEUDO.test(rule.selectorText) && !rule.selectorText.includes(`[${HOVER_ATTR}]`)) {
      HOVER_PSEUDO.lastIndex = 0;
      // ((hover or marked) and (not marked off, or marked)): hovered not marked off, or marked. Its specificity is a plain
      // :hover's (:is() counts its weightiest part, one pseudo-class or attribute; :where() counts nothing), so the theme's
      // own order decides as it does with WebKit's :hover: the row shown keeps its fill under the pointer (2026-11-20:
      // ":is(:hover:not([m-hover-off]),[m-hover])" weighed two and outweighed the theme's `.active` rule).
      rule.selectorText = rule.selectorText.replace(HOVER_PSEUDO, `:is(:hover,[${HOVER_ATTR}]):where(:not([${HOVER_OFF}]),[${HOVER_ATTR}])`);
    }
    HOVER_PSEUDO.lastIndex = 0;
    const inner = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules;
    if (inner) withHoverAttr(inner);
  }
}
