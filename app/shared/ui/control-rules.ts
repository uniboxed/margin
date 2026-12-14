import { tokenizeCss } from './sanitize.ts';

// Keep specificity, nesting and quoted values intact. Only desktop windows
// with a hint owner replace titles. Only hosts supplying points replace hover.
function controlSelector(selector: string, hover: boolean, hints: boolean) {
  const point = hover && selector.includes(':hover');
  const title = hints && selector.includes('[') && /title/i.test(selector);
  if (!point && !title) return selector;
  if (!title && !/["'\\]/.test(selector)) return selector.replace(/:hover(?![\w-])/g, '[m-hover]');
  let prior = '', start = 0, out = '';
  for (const token of tokenizeCss(selector)) {
    if (token.t === 'ws') continue;
    if (token.t === 'ident' && title && prior === '[' && token.v.toLowerCase() === 'title') {
      out += selector.slice(start, token.s) + 'data-help';
      start = token.e;
    } else if (token.t === 'ident' && point && prior === ':' && token.v === 'hover') {
      out += selector.slice(start, token.s - 1) + '[m-hover]';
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
