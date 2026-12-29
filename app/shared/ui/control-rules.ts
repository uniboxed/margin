import { MENU_ROW_ATTR } from './hover-marks.ts';
import { tokenizeCss } from './sanitize.ts';

// Keep specificity, nesting and quoted values intact. Only desktop windows
// with a hint owner replace titles. Only hosts supplying points replace hover;
// elsewhere a row whose menu is open is as good as under the pointer (there the
// menu marks it itself: ui/behaviors/menus.ts).
const OVER = `:is(:hover, [${MENU_ROW_ATTR}])`;
function controlSelector(selector: string, hover: boolean, hints: boolean) {
  // (A sheet can come here twice: once is enough.)
  const point = selector.includes(':hover') && (hover || !selector.includes(`[${MENU_ROW_ATTR}]`));
  const over = hover ? '[m-hover]' : OVER;
  const title = hints && selector.includes('[') && /title/i.test(selector);
  if (!point && !title) return selector;
  if (!title && !/["'\\]/.test(selector)) return selector.replace(/:hover(?![\w-])/g, over);
  let prior = '', start = 0, out = '';
  for (const token of tokenizeCss(selector)) {
    if (token.t === 'ws') continue;
    if (token.t === 'ident' && title && prior === '[' && token.v.toLowerCase() === 'title') {
      out += selector.slice(start, token.s) + 'data-help';
      start = token.e;
    } else if (token.t === 'ident' && point && prior === ':' && token.v === 'hover') {
      out += selector.slice(start, token.s - 1) + over;
      start = token.e;
    }
    prior = token.t;
  }
  return out + selector.slice(start);
}

export function prepareControlRules(rules: CSSRuleList, hover = true, hints = false) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      const before = rule.selectorText;
      const after = controlSelector(before, hover, hints);
      if (before !== after) rule.selectorText = after;
    }
    const inner = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules;
    if (inner) prepareControlRules(inner, hover, hints);
  }
}
