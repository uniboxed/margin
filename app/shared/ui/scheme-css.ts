// A sheet's CSS as it is in one light or dark, whatever the page's own is: what of it asks for the page's
// (`prefers-color-scheme`, `color-scheme: light dark`, `light-dark()`) answered here. For the next space drawn in its own
// theme (next-space.ts): Margin.app's web view is in the shown space's light or dark, the one coming in may be in the
// other. (`light-dark()` too: with the system's materials on, a dark web view takes it as dark under
// `color-scheme: light` as well, app/shared/host/materials.ts.)
export type Scheme = 'light' | 'dark';

const QUERY = /\(\s*prefers-color-scheme\s*:\s*(light|dark)\s*\)/gi;
const EITHER = /\bcolor-scheme\s*:\s*(?:light\s+dark|dark\s+light)\b/gi;
const PICK = 'light-dark(';

export function cssIn(css: string, scheme: Scheme): string {
  return picked(css, scheme).replace(QUERY, (_, asked: string) => (asked.toLowerCase() === scheme ? '(min-width: 0px)' : '(max-width: 0px)'))
    .replace(EITHER, `color-scheme: ${scheme}`);
}

// Each `light-dark(a, b)` its `a` or its `b` (one inside another too: the one kept is read again).
function picked(css: string, scheme: Scheme): string {
  let out = '', from = 0;
  for (let at = css.indexOf(PICK); at >= 0; at = css.indexOf(PICK, from)) {
    const start = at + PICK.length;
    let depth = 0, comma = -1, end = -1, quote = '';
    for (let i = start; i < css.length; i++) {
      const c = css[i];
      if (c === '\\') { i++; continue; }
      if (quote) { if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth++;
      else if (c === ')') { if (!depth--) { end = i; break; } } else if (c === ',' && !depth && comma < 0) comma = i;
    }
    if (end < 0 || comma < 0) { out += css.slice(from, start); from = start; continue; } // (not one: left as it is)
    out += css.slice(from, at) + picked((scheme === 'light' ? css.slice(start, comma) : css.slice(comma + 1, end)).trim(), scheme);
    from = end + 1;
  }
  return out + css.slice(from);
}
