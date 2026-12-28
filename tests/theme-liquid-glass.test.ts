// Liquid Glass (app/shared/ui/themes/liquid-glass/, a look on Arcadia's window): it asks for the system's materials, and
// keeps to the rules the real glass needs (seen off screen, DECISIONS.md "Liquid Glass"): every use of
// `-apple-visual-effect` inside `@supports`, on a few elements only, clipped and with no outer shadow, the plain look
// back with less transparency, and no blur anywhere. What every look is held to: tests/looks.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VISUAL_EFFECTS } from '../app/shared/ui/sanitize.ts';
import { wantsSystemMaterials } from '../app/shared/ui/theme-schema.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { builtinThemeSource } from '../scripts/build.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);
const text = (path: string) => readFileSync(new URL(path, THEMES), 'utf8');
const css = text('liquid-glass/look.css').replace(/\/\*[\s\S]*?\*\//g, '');
const SUPPORTS = '@supports (-apple-visual-effect: -apple-system-glass-material)';
// (What floats: the command bar's field and its results, menus, a folder's card, a quick window's menu.)
const FLOATS = '.arcadia.liquid-glass :is(.palette .search, .palette .results, .tab-menu, .folder-card, .quick-bar-menu)';
const PANEL = '.arcadia.liquid-glass :is(.look-panel, .lib-panel)';
const ON_PANEL = ['.arcadia.liquid-glass .margin-sidebar :is(.look-group, .look-dock, .address, .favorites, .mini-deck)'];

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
  assert.deepEqual([...new Set(used)].sort(), ['-apple-system-glass-material', '-apple-system-glass-material-subdued']);
  for (const v of used) assert.ok(VISUAL_EFFECTS.includes(v), v);
  // Who gets one, by class: the sidebar's panel (the Library's in its place), the few capsules on it, and what floats: never a row or a tile.
  const rules = [...block.matchAll(/([^{}]+)\{([^{}]*-apple-visual-effect:\s*-apple-system-glass[^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
  assert.deepEqual(rules.map(([selector]) => selector), [PANEL, ...ON_PANEL, FLOATS]);
  // Nothing past the box: no shadow, and clipped (a glass layer grows to cover whatever reaches past it).
  for (const [selector, body] of rules) assert.match(body, /overflow: hidden; background: none; box-shadow: none;/, selector);
  assert.match(rules[0][1], /glass-material;/);
  for (const [, body] of rules.slice(1, 2)) assert.match(body, /glass-material-subdued;/, 'on the panel: the subdued kind');
  // With more contrast, or less transparency, the plain look: each one's own fill again.
  assert.match(block, /@media \(prefers-contrast: no-preference\)/);
  const plain = block.slice(block.indexOf('@media (prefers-reduced-transparency: reduce)'));
  const back = [...plain.matchAll(/([^{}]+)\{([^{}]*-apple-visual-effect: none;[^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
  assert.deepEqual(back.flatMap(([selector]) => selector.split(/, (?=\.)/).map((s) => s.trim())).sort().join(' '), [PANEL, ...ON_PANEL, FLOATS].flatMap((s) => s.split(/, (?=\.)/)).sort().join(' '), 'the same elements');
  for (const [selector, body] of back) assert.match(body, /background: var\(--[\w-]+\); box-shadow: [^;]*var\(/, selector);
});

test('Liquid Glass: its window has one of each glass part', () => {
  const html = text('liquid-glass/look.html');
  for (const part of ['look-panel', 'look-group', 'look-dock']) assert.equal(html.split(`class="${part}"`).length - 1, 1, part);
});
