// The looks on Arcadia's window (ui/themes/packages.ts ARCADIA_LOOKS) as they're put together (scripts/build.ts): each
// with every icon of its own, none of Arcadia's and none of another look's; its fonts, its licences and its settings
// its own; its sheets with nothing the sanitizer takes out. In a browser: tests/theme/looks.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { ARCADIA_LOOKS, PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../app/shared/ui/themes/packages.ts';
import { ownBlocks } from '../app/shared/ui/own-surfaces.ts';
import { sanitizeCss } from '../app/shared/ui/sanitize.ts';
import { themeGround } from '../app/shared/ui/theme-grounds.ts';
import { builtinThemeCss, builtinThemeHtml, builtinThemeSource } from '../scripts/build.ts';
import { ownParts } from '../scripts/look-parts.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);
const LOOKS = Object.keys(ARCADIA_LOOKS);
const text = (path: string) => readFileSync(new URL(path, THEMES), 'utf8');
const icons = (id: string) => new Map([...text(`${id}/icons/icons.svg`).matchAll(/^<g id="([\w-]+)"[^>]*>(.*)<\/g>$/gm)].map(([, name, inner]) => [name, inner]));
const svgs = (html: string) => [...html.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)].map(([, attrs, inner]) => ({ attrs, inner: inner.replace(/\s+/g, ' ').trim() }));

test('every icon of a look is its own: none of Arcadia\'s left, none another look\'s', () => {
  // (What isn't an icon: the ring a pull to refresh fills.)
  const arcadia = new Set(svgs(text('arcadia/theme.html')).map((s) => s.inner));
  const names = [...icons(LOOKS[0]).keys()].sort();
  const drawnBy = new Map<string, string>();
  for (const id of LOOKS) {
    const own = icons(id);
    assert.deepEqual([...own.keys()].sort(), names, `${id}: the same icons as the others, by name`);
    // (Nor what a look draws once itself, in its own parts: Pixel's coin; nor the plain signs of the window's buttons, which
    // aren't Arcadia's either.)
    const parts = [...[`${id}/look.html`, 'looks/parts.html'].filter((f) => existsSync(new URL(f, THEMES))).map(text), ...ownParts(id).html.values()].flatMap(svgs).map((s) => s.inner).filter((inner) => inner && !arcadia.has(inner));
    const left = svgs(builtinThemeHtml(id)).filter((s) => !/\bk-i\b|\blook-marks\b/.test(s.attrs) && !s.inner.includes('pull-ring') && !parts.includes(s.inner));
    assert.deepEqual(left, [], `${id}: every icon in its window from its own set`);
    for (const [name, inner] of own) {
      assert.ok(!arcadia.has(inner), `${id}: ${name} is Arcadia's`);
      assert.ok(!drawnBy.has(inner), `${id}: ${name} is ${drawnBy.get(inner)}`);
    }
    for (const [name, inner] of own) drawnBy.set(inner, `${id}'s ${name}`);
  }
});

test('light-dark() is of two colors: of two numbers it is no value at all, and the whole declaration goes unseen', () => {
  for (const id of PACKAGE_THEMES) assert.deepEqual(builtinThemeSource(id).match(/[^;{}]*light-dark\(\s*-?[\d.]+[^;{}]*/g) ?? [], [], id);
});

test('a look is put together whole: its parts and icons all placed, its classes on the window, its sheets accepted', () => {
  for (const id of LOOKS) {
    const html = builtinThemeHtml(id);
    assert.doesNotMatch(html, /<!-- (look|icon|marks)\b/, `${id}: nothing left to fill in`);
    const flags = Object.keys(ARCADIA_LOOKS[id]).filter((f) => f !== 'sites').map((f) => `look-${f}`);
    assert.ok(html.includes(`class="arcadia ${['look', ...flags, id].join(' ')}`), `${id}: its classes on its root`);
    const css = sanitizeCss(builtinThemeCss(id), { files: [] });
    assert.deepEqual(css.errors, [], `${id}: its sheet accepted`);
    const own = ownParts(id);
    const arcadia = text('arcadia/theme.css'), source = builtinThemeSource(id);
    if (!own.css.size) assert.ok(source.startsWith(arcadia.slice(0, arcadia.indexOf('\n.li .ai '))), `${id}: Arcadia's rules first`);
    // (But for how its Library's icons move, 60 KB of it: those are Arcadia's alone.)
    assert.doesNotMatch(html + source, /[."\s]ai-[a-z]/, `${id}: nothing of Arcadia's own icons`);
    // Its own rules are its own: each under its class, so nothing of one look reaches another.
    // (What it says of what Margin draws itself is in blocks of its own: tests/own-surfaces.test.ts.)
    for (const [file, sheet] of [['look.css', text(`${id}/look.css`)], ...[...own.css].map(([part, css]) => [`parts/${part}.css`, css])]) {
      for (const [, selector] of ownBlocks(sheet.replace(/\/\*[\s\S]*?\*\//g, '')).page.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) {
        if (/^(from|to|[\d.]+%)/.test(selector.trim())) continue;
        assert.match(selector, new RegExp(`\\.${id}\\b|\\.look-`), `${id}/${file}: ${selector.trim()}`);
      }
    }
  }
});

test('no look lets its window be scrolled: a row or a field brought into view would move all of it', () => {
  for (const id of ['arcadia', ...LOOKS]) {
    // (`overflow: hidden` hides what's outside and still scrolls to it; `clip` doesn't.)
    const css = builtinThemeCss(id).replace(/\/\*[\s\S]*?\*\//g, '');
    const of = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel.split(/,(?![^(]*\))/).some((one) => /(^|\s)\.arcadia[^\s>+~]*$/.test(one.trim())))
      .flatMap(([, , body]) => [...body.matchAll(/(?:^|[;\s])overflow(?:-[xy])?:\s*([^;}]+)/g)].map(([, value]) => value.trim()));
    assert.ok(of.length > 0 && of.every((value) => value === 'clip'), `${id}: ${of}`);
  }
});

test('a look has its own fonts and says where they and its icons come from', () => {
  for (const id of LOOKS) {
    const manifest = JSON.parse(text(`${id}/theme.json`));
    assert.equal(manifest.id, id);
    assert.equal(manifest.name, PACKAGE_THEME_NAMES[id as keyof typeof PACKAGE_THEME_NAMES]);
    for (const dir of ['icons', ...(existsSync(new URL(`${id}/fonts/`, THEMES)) ? ['fonts'] : [])]) {
      const files = readdirSync(new URL(`${id}/${dir}/`, THEMES));
      assert.ok(files.includes('SOURCES.txt'), `${id}/${dir}: where they come from`);
      const licences = files.filter((f) => /^(LICENSE|OFL)/.test(f));
      assert.ok(licences.length > 0, `${id}/${dir}: their licence`);
    }
    // (Selawik's … draws a single dot: the next font's is used, as Metro, Fluent and Aero say.)
    for (const font of [manifest.fonts ?? []].flat()) if (/selawik/i.test(JSON.stringify(font))) assert.match(font.unicodeRange ?? '', /-2025, ?U\+2027/, `${id}: Selawik without its …`);
  }
});

test('the ground Margin draws under a look follows the space\'s colour, light and dark', () => {
  for (const id of LOOKS) {
    for (const scheme of ['light', 'dark'] as const) assert.ok(themeGround(id, null, scheme), `${id}, ${scheme}: a ground`);
    assert.notEqual(themeGround(id, null, 'light')!.color, themeGround(id, null, 'dark')!.color, `${id}: light and dark`);
  }
  assert.deepEqual(PACKAGE_THEMES.filter((id) => !themeGround(id, null, 'light')), [], 'every built-in theme has one');
});
