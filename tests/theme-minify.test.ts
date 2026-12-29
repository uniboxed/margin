// A built-in theme's theme.css as Margin ships it (scripts/build.ts minifyThemeCss: esbuild, whitespace only) is the
// same style sheet as its readable source: the sanitizer keeps and removes the same, rule for rule, and what it writes
// out is the source's tokens, but for whitespace no token needs (after a comma or a colon, beside a numeric slash, around a combinator, before
// !important, after a media feature's `)`) and an attribute selector's quotes around a plain name ([a="b"] as [a=b]).
// The browser tests draw the minified one (tests/theme/package.ts themeForPage); the source stays as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { sanitizeCss, tokenizeCss, type Token } from '../app/shared/ui/sanitize.ts';
import { builtinThemeCss, builtinThemeSource as source, minifyThemeCss, sameStyleSheet } from '../scripts/build.ts';

const name = (t: Token) => `${t.t}:${JSON.stringify(t.v)}${t.unit ?? ''}${t.type ?? ''}`;
// Whitespace no token needs: beside these tokens, or a media query's `and`/`or` after a `)` (its `(` keeps its space).
const PUNCT = new Set([',', ':', ';', '{', '}']);
const needless = (p: Token, q: Token) => PUNCT.has(p.t) || PUNCT.has(q.t) || (p.t === 'delim' && /^[>+~]$/.test(p.v)) || (q.t === 'delim' && /^[>+~!]$/.test(q.v))
  || (p.t === 'delim' && p.v === '/' && ['num', 'dim', 'pct'].includes(q.t))
  || (q.t === 'delim' && q.v === '/' && ['num', 'dim', 'pct', ')'].includes(p.t))
  || (p.t === ')' && q.t === 'ident' && /^(and|or)$/.test(q.v));

for (const id of PACKAGE_THEMES) {
  test(`${id}: its shipped theme.css is its source minified, the same style sheet`, () => {
    const css = source(id);
    const shipped = builtinThemeCss(id);
    assert.equal(shipped, minifyThemeCss(css));
    assert.ok(shipped.length < css.length * 0.85, `${id}: ${css.length} → ${shipped.length}`);
    assert.ok(!shipped.includes('/*'), 'no comments left');
    assert.equal(sameStyleSheet(css, shipped), null, 'the same tokens (scripts/build.ts sameStyleSheet, as a pack checks)');
    const b = sanitizeCss(shipped);
    assert.deepEqual(b.errors, [], 'accepted');
    // (The readable source may be over the sanitizer's limit: only the shipped copy and a pack's are measured. Rule for
    // rule against it while it fits.)
    const a = sanitizeCss(css);
    if (a.errors.length) { assert.match(a.errors.join(), /larger than/); return; }
    assert.deepEqual([b.stats, b.removed.map((r) => [r.kind, r.name, r.reason])], [a.stats, a.removed.map((r) => [r.kind, r.name, r.reason])], 'the same rules and declarations kept, the same removed');
    // What the sanitizer writes out, token for token.
    const A = tokenizeCss(a.css);
    const B = tokenizeCss(b.css);
    const solid = (T: Token[]) => T.filter((t) => t.t !== 'ws');
    const sa = solid(A);
    const sb = solid(B);
    assert.equal(sb.length, sa.length, 'as many tokens');
    for (let i = 0; i < sa.length; i++) {
      const [x, y] = [sa[i], sb[i]];
      if (x.t === 'str' && y.t === 'ident' && x.v === y.v && sa[i - 1]?.t === 'delim' && sa[i - 1].v === '=' && sa[i + 1]?.t === ']') continue;
      assert.equal(name(y), name(x), `token ${i}: ${JSON.stringify(a.css.slice(x.s - 40, x.e + 20))}`);
    }
    // Whitespace: only taken out, and only where no token needs it.
    const spaced = (T: Token[]) => { const out: boolean[] = []; let ws = false; for (const t of T) { if (t.t === 'ws') { ws = true; continue; } out.push(ws); ws = false; } return out; };
    const wa = spaced(A);
    const wb = spaced(B);
    for (let i = 1; i < sa.length; i++) {
      if (wa[i] === wb[i]) continue;
      const where = JSON.stringify(a.css.slice(sa[i - 1].s - 30, sa[i].e + 20));
      assert.ok(wa[i] && !wb[i], `whitespace added: ${where}`);
      assert.ok(needless(sa[i - 1], sa[i]), `whitespace taken out where it may matter: ${where}`);
    }
  });
}

test('the minifier keeps what the browser would drop as it is: a stray `}` still takes the next rule with it', () => {
  const out = minifyThemeCss('.a { color: red; }\n}\n.b { color: blue; }\n');
  assert.match(out, /\}\s*\.b\{/);
  assert.equal(sanitizeCss(out).stats.rules, sanitizeCss('.a { color: red; }\n}\n.b { color: blue; }\n').stats.rules);
  // Non-ASCII stays as written (the sanitizer refuses escapes outside strings), comments go.
  assert.equal(minifyThemeCss('/* note */ .é::before { content: "→"; }'), '.é::before{content:"→"}\n');
});

test('a custom property\'s value is minified too: no space beside a comma, no 0 before a point; one that means something stays', () => {
  assert.equal(minifyThemeCss('.a { --x: light-dark(rgb(0 0 0 / 0.5), #fff); --y: calc(100% - 0.25px); --z: ; margin: -0.5px; content: "0.5, a"; }'),
    '.a{--x:light-dark(rgb(0 0 0/.5),#fff);--y:calc(100% - .25px);--z: ;margin:-.5px;content:"0.5, a"}\n');
});

test('a pack\'s check (scripts/build.ts sameStyleSheet): comments, needless spaces and a block\'s last `;` may go; a token or a space that matters may not', () => {
  assert.equal(sameStyleSheet('a , b > c { color : red ; }\n/* x */\n@media (min-width: 1px) and (hover) { [d="e"] { f: g } }', 'a,b>c{color:red}@media(min-width:1px)and (hover){[d=e]{f:g}}'), null);
  assert.match(sameStyleSheet('a .b { c: d }', 'a.b{c:d}') ?? '', /space taken out/, 'a descendant combinator is a space');
  assert.match(sameStyleSheet('a { c: 1px 2px }', 'a{c:1px2px}') ?? '', /tokens became|became/);
  assert.match(sameStyleSheet('a { c: d }', 'a{c:e}') ?? '', /became/);
});

test('a numeric slash separates tokens on its own, including the alpha in a color', () => {
  const source = '.a { grid-area: 1 / 2; --ink: rgb(12 14 16 / 40%); --ratio: calc(var(--x) / 2); }';
  const compact = minifyThemeCss(source);
  assert.equal(compact, '.a{grid-area:1/2;--ink:rgb(12 14 16/40%);--ratio:calc(var(--x)/2)}\n');
  assert.equal(sameStyleSheet(source, compact), null);
  assert.ok(sameStyleSheet('.a { --x: 1 / * 2; }', '.a{--x:1/* 2;}'));
});
