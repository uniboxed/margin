// A theme's rules as WebKit finds them fastest: `.list :is(.tab, .pin)` as `.list .tab, .list .pin`. WebKit files a rule
// under the class, id, attribute or tag its last part names; one that names them only inside `:is()` is filed under none and
// tried on every element, each time one is styled. A theme has a hundred of those: a fifth to a quarter of all
// styling (2026-12-29, decisions/2026-12-29-lighter-themes.md). The same rules, in the same order and as strong: one is
// rewritten only where every choice in the `:is()` counts the same.

// (An unknown one in a plain list takes the whole rule with it, in `:is()` only itself: only these are taken out of one.)
const KNOWN = /^(?:active|checked|disabled|empty|enabled|first-child|first-of-type|focus|focus-visible|focus-within|has|hover|is|last-child|last-of-type|not|nth-child|nth-last-child|nth-of-type|only-child|placeholder-shown|where)$/;

/** Where the text's top level is (outside brackets and strings): `at` is told each character there and its place. */
function top(s: string, at: (c: string, i: number) => void) {
  let depth = 0, quote = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') { if (!depth++) at(c, i); } else if (c === ')' || c === ']') { if (!--depth) at(c, i); } else if (!depth) at(c, i);
  }
}
function list(s: string): string[] {
  const out: string[] = [];
  let from = 0;
  top(s, (c, i) => { if (c === ',') { out.push(s.slice(from, i)); from = i + 1; } });
  return [...out, s.slice(from)].map((x) => x.trim());
}
/** Where its last compound begins. */
function lastOf(s: string): number {
  let from = 0;
  top(s, (c, i) => { if (/[\s>+~]/.test(c)) from = i + 1; });
  return from;
}
/** One compound's parts: `a`, `.tab`, `:not(.busy)`; null: something this doesn't read. */
function partsOf(s: string): string[] | null {
  const starts: number[] = [];
  top(s, (c, i) => { if (/[.#:]/.test(c) && s[i - 1] !== ':' || c === '[' || !i) starts.push(i); });
  const parts = starts.map((at, k) => s.slice(at, starts[k + 1]));
  return parts.join('') === s && parts.every((p) => /^(?:[a-z][\w-]*|\*|[.#][\w-]+|\[[^\]]*\]|::?[\w-]+(?:\(.*\))?)$/is.test(p)) ? parts : null;
}
const files = (part: string) => /^[.#[a-z]/i.test(part);
/** How strong a selector is (ids, then classes, then tags); null: one with something it doesn't know. */
function strength(s: string): number | null {
  let sum = 0, from = 0;
  const compounds: string[] = [];
  top(s, (c, i) => { if (/[\s>+~]/.test(c)) { compounds.push(s.slice(from, i)); from = i + 1; } });
  for (const compound of [...compounds, s.slice(from)]) {
    if (!compound) continue;
    const parts = partsOf(compound);
    if (!parts) return null;
    for (const p of parts) {
      if (p[0] === '#') sum += 1e6;
      else if (p[0] === '.' || p[0] === '[') sum += 1e3;
      else if (/^[a-z]/i.test(p)) sum += 1;
      else if (p[0] === ':') {
        const [, name, args] = /^:([\w-]+)(?:\((.*)\))?$/s.exec(p) ?? [];
        if (!name || !KNOWN.test(name)) return null;
        if (name === 'where') continue;
        if (/^(?:is|not|has)$/.test(name)) {
          const each = list(args ?? '').map((a) => strength(a.replace(/^[>+~]\s*/, '')));
          if (each.some((n) => n === null)) return null;
          sum += Math.max(...each as number[]);
        } else if (/ of /.test(args ?? '')) return null; else sum += 1e3;
      }
    }
  }
  return sum;
}
function opened(selector: string): string[] {
  const at = lastOf(selector), parts = partsOf(selector.slice(at));
  if (!parts || parts.some(files)) return [selector];
  const i = parts.findIndex((p) => /^:is\(/i.test(p));
  if (i < 0) return [selector];
  const choices = list(parts[i].slice(4, -1)), strong = choices.map(strength);
  if (strong[0] === null || strong.some((n) => n !== strong[0]) || !choices.every((c) => lastOf(c) === 0 && partsOf(c)!.some(files))) return [selector];
  const rest = parts.filter((_, k) => k !== i);
  // (A `*` beside a name says nothing.)
  return choices.map((c) => selector.slice(0, at) + c + rest.filter((p) => p !== '*').join(''));
}

/** `css` (as ui/sanitize.ts writes it: no comments) with its rules' last `:is()` written out where that says the same. */
export function subjectsCss(css: string): string {
  let out = '', from = 0, start = 0;
  // (Strings whole, what's in one says nothing.)
  for (const { 0: found, index: i } of css.matchAll(/"(?:[^"\\]|\\.)*"|\\.|[{};]/gs)) {
    if (found === '{') {
      const prelude = css.slice(start, i);
      if (prelude.includes(':is(') && !/^\s*@|&/.test(prelude)) {
        const before = list(prelude), after = before.flatMap((s) => (s.includes(':is(') ? opened(s) : [s]));
        if (after.join() !== before.join()) { out += css.slice(from, start) + after.join(','); from = i; }
      }
    }
    if (found.length === 1) start = i + 1;
  }
  return out + css.slice(from);
}
