// Liquid Glass (app/shared/ui/themes/liquid-glass/, a look on Arcadia's window): it asks for the system's materials, and
// keeps to the rules the real glass needs (seen off screen, docs/LIQUID-GLASS.md): every use of `-apple-visual-effect` inside
// `@supports`, on a few elements only, clipped and with no outer shadow, the plain look back with less transparency, and no
// blur anywhere. What every look is held to: tests/looks.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { VISUAL_EFFECTS } from '../app/shared/ui/sanitize.ts';
import { wantsSystemMaterials } from '../app/shared/ui/theme-schema.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { tunedCss } from '../app/shared/ui/theme-options.ts';
import { builtinThemeCss, builtinThemeSource } from '../scripts/build.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);
const text = (path: string) => readFileSync(new URL(path, THEMES), 'utf8');
const css = text('liquid-glass/look.css').replace(/\/\*[\s\S]*?\*\//g, '');
const SUPPORTS = '@supports (-apple-visual-effect: -apple-system-glass-material)';
// (By a class of its own, so that a part's HTML says whether it's glass: the sidebar's panel, the Library's and Settings' sections;
// what floats, the command bar's field and results, menus, a folder's card, a quick window's menu, notices and questions; the few
// capsules on the panel, and a new tab's field.)
const PANE = '.arcadia.look.liquid-glass .glass-pane', FLOAT = '.arcadia.look.liquid-glass .glass-float', DROP = '.arcadia.look.liquid-glass .glass-drop';
const OUT = '.arcadia.look.liquid-glass:is([data-sidebar="hidden"], [data-sidebar="peek"]) .margin-sidebar::after';
const GLASS: Record<string, string[]> = {
  'glass-pane': ['lib-panel', 'look-panel', 'settings-nav'], 'glass-drop': ['address', 'favorites', 'look-dock', 'look-group', 'mini-deck', 'search-field'],
  'glass-float': ['folder-card', 'notice', 'prompt', 'quick-bar-menu', 'results', 'search', 'tab-menu', 'toast-pill'],
};
// Margin's own panels that are glass in it, each in its block.
const PANELS = ['icon-picker.css', 'picker.css', 'site-panel.css'];

test('Liquid Glass asks for the system\'s materials; no other built-in theme does, or draws one', () => {
  for (const id of PACKAGE_THEMES) {
    assert.equal(wantsSystemMaterials(text(`${id}/theme.json`)), id === 'liquid-glass', id);
    assert.equal(builtinThemeSource(id).includes('-apple-visual-effect'), id === 'liquid-glass', id);
  }
});

test('Liquid Glass: no blur of its own: the system\'s glass or plain fills', () => {
  assert.doesNotMatch(css, /backdrop-filter|\bfilter\s*:|\bblur\(/i);
});

test('Liquid Glass: every material inside @supports after the plain look, on a few elements, clipped, no shadow past them', () => {
  const at = css.indexOf(SUPPORTS);
  assert.ok(at > 0, 'the block is there');
  assert.equal(css.slice(0, at).includes('-apple-visual-effect'), false, 'nothing outside it: other browsers read the plain look only');
  assert.equal(css.indexOf('@supports (-apple-visual-effect', at + 1), -1, 'one block');
  const block = css.slice(at);
  const used = [...block.matchAll(/-apple-visual-effect:\s*([a-z-]+)/g)].map((m) => m[1]).filter((v) => v !== 'none');
  assert.deepEqual([...new Set(used)].sort(), ['-apple-system-glass-material', '-apple-system-glass-material-clear']);
  for (const v of used) assert.ok(VISUAL_EFFECTS.includes(v), v);
  // Who gets one, by class: never a row or a tile (the last test: which elements have the classes).
  const rules = [...block.matchAll(/([^{}]+)\{([^{}]*-apple-visual-effect:\s*-apple-system-glass[^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
  assert.deepEqual(rules.map(([selector]) => selector), [PANE, FLOAT, DROP]);
  // Nothing past the box: no shadow, its hover's and drop's neither, and clipped (a glass layer grows to cover whatever
  // reaches past it); one that's too tall still scrolls.
  for (const [selector, body] of rules) assert.match(body, /overflow: hidden auto; background: var\(--[\w-]+\); box-shadow: none;/, selector);
  assert.match(rules[0][1], /glass-material;/, 'the panel: the kind that bends what is under it');
  assert.match(rules[2][1], /--glass-edge: 0 0 transparent; --k-shadow: 0 0 transparent;.*glass-material-clear;/, 'on the panel: the clear kind');
  // With more contrast, or less transparency, the plain look: each one's own fill again.
  assert.match(block, /@media \(prefers-contrast: no-preference\)/);
  const plain = block.slice(block.indexOf('@media (prefers-reduced-transparency: reduce)'));
  const back = [...plain.matchAll(/([^{}]+)\{([^{}]*-apple-visual-effect: none;[^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
  assert.deepEqual(back.map(([selector]) => selector), [PANE, FLOAT, DROP], 'the same elements');
  for (const [selector, body] of back) assert.match(body, /background: var\(--[\w-]+\)( !important)?; /, selector);
});

test('Liquid Glass: the sidebar out over the page is glass over the silk it brings along; its shadow is its box\'s own, never the glass\'s', () => {
  const part = text('liquid-glass/parts/sidebar.css').replace(/\/\*[\s\S]*?\*\//g, ''), at = part.indexOf(SUPPORTS), block = part.slice(at);
  assert.ok(at > 0 && !part.slice(0, at).includes('-apple-visual-effect'), 'only inside @supports');
  const rules = [...block.matchAll(/([^{}]+)\{([^{}]*-apple-visual-effect:[^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
  assert.deepEqual(rules.map(([selector]) => selector), [OUT, OUT]);
  assert.match(part.slice(0, at), /\.margin-sidebar::after \{[^}]*inset: 0; border-radius: inherit; background: var\(--panel-fill\)/);
  assert.match(rules[0][1], /overflow: hidden; background: var\(--pane\); -apple-visual-effect: -apple-system-glass-material;/);
  assert.match(rules[1][1], /background: var\(--panel-fill\); -apple-visual-effect: none;/, 'plain with less transparency');
});

test('Liquid Glass: Clear Glass changes both the docked pane and the one out over the page, leaving floating cards regular', () => {
  const clear = tunedCss(builtinThemeCss('liquid-glass'), 'liquid-glass', { glass: 'clear' });
  for (const part of ['.glass-pane', '.margin-sidebar::after', '.glass-float']) {
    const rule = clear.split('}').find((r) => r.includes(part + '{') && r.includes('-apple-visual-effect:-apple-system-glass-material'));
    assert.ok(rule, part);
    assert.equal(rule.includes('-apple-system-glass-material-clear'), part !== '.glass-float', part);
    if (part !== '.glass-float') assert.match(rule, /background:var\(--pane\)/);
  }
});

test('Liquid Glass: Margin\'s own panels that float are glass too, the same way; no other part asks for a material', () => {
  const parts = readdirSync(new URL('liquid-glass/parts/', THEMES)).filter((f) => f.endsWith('.css'));
  // (Others change what lies beside the glass inside the same @supports: the command bar's own edge and shadow behind it.)
  assert.deepEqual(parts.filter((f) => /[;{]\s*-apple-visual-effect:/.test(text(`liquid-glass/parts/${f}`))), [...PANELS, 'sidebar.css'].sort());
  for (const f of parts.filter((p) => text(`liquid-glass/parts/${p}`).includes('-apple-visual-effect'))) {
    const part = text(`liquid-glass/parts/${f}`).replace(/\/\*[\s\S]*?\*\//g, ''), at = part.indexOf(SUPPORTS);
    assert.ok(at > 0 && !part.slice(0, at).includes('-apple-visual-effect'), `${f}: only inside @supports`);
    if (!PANELS.includes(f)) continue;
    assert.match(part.slice(at), /background: var\(--tone, var\(--[\w-]+\)\); box-shadow: none; -apple-visual-effect: -apple-system-glass-material;/, f);
    assert.match(part.slice(at), /prefers-reduced-transparency: reduce\) \{ [^{}]+\{ background: var\(--[\w-]+\); [^{}]*-apple-visual-effect: none;/, `${f}: plain with less transparency`);
  }
});

test('Liquid Glass: which elements are glass, one of each and none in a list', () => {
  const html = ['look.html', ...readdirSync(new URL('liquid-glass/parts/', THEMES)).filter((f) => f.endsWith('.html')).map((f) => `parts/${f}`)].map((f) => text(`liquid-glass/${f}`)).join('\n');
  for (const [glass, own] of Object.entries(GLASS)) {
    assert.deepEqual([...html.matchAll(new RegExp(`class="([\\w-]+) ${glass}"`, 'g'))].map((m) => m[1]).sort(), own, glass);
    assert.equal(html.split(glass).length - 1, own.length, `${glass}: nowhere else`);
  }
});
