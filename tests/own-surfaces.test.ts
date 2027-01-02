// What Margin draws itself, as a built-in theme says it (app/shared/ui/own-surfaces.ts): the one table, a theme's blocks
// taken out of its sheet, each surface's own share of them, and what of it an imported theme may have. Drawn, in every
// theme: tests/theme/own-surfaces.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isOwnBlock, OWN_SURFACES, ownBlocks, ownMistakes, pageCss, panelCss, PIECES, saysOwn, SHARED_BLOCKS, type OwnSurface } from '../app/shared/ui/own-surfaces.ts';
import { OWN_PARTS, sanitizeCss, sanitizeTemplate } from '../app/shared/ui/sanitize.ts';
import { groundScheme, lookFrom, ownLook, ownVars, type OwnRead } from '../app/shared/ui/own-tokens.ts';
import { contrast, hexToRgb, over } from '../app/shared/ui/color.ts';
import { OWN_TOKENS } from '../app/shared/ui/easel-style.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { builtinThemeCss, builtinThemeHtml, builtinThemeSource } from '../scripts/build.ts';
import { LOOK_PARTS } from '../scripts/look-parts.ts';

const TABLE = Object.entries(OWN_SURFACES as Record<string, OwnSurface>);
const README = readFileSync(new URL('../app/shared/ui/themes/README.md', import.meta.url), 'utf8');

test('a theme’s blocks come out of its sheet, whatever is written in them, and the rest stays as it was', () => {
  const css = '.a{color:red}@layer margin-panels{:host{--x:"}"}/* } */ .ui-button{color:blue}}.b{color:green}@layer margin-picker{.ui-main{top:0}}@layer mine{.c{top:1px}}@layer margin-panels{.ui-note{top:2px}}';
  const { page, blocks } = ownBlocks(css);
  assert.equal(page, '.a{color:red}.b{color:green}@layer mine{.c{top:1px}}');
  assert.equal(blocks.panels, ':host{--x:"}"}/* } */ .ui-button{color:blue}.ui-note{top:2px}', 'said in two places: one after the other');
  assert.equal(blocks.picker, '.ui-main{top:0}');
  assert.deepEqual(ownBlocks('.a{color:red}'), { page: '.a{color:red}', blocks: {} });
  // A name that isn't one is the theme's own layer.
  assert.equal(ownBlocks('@layer margin-nothing{.a{top:0}}').page, '@layer margin-nothing{.a{top:0}}');
});

test('a closed panel has the controls’ rules, every panel’s and its own, each part where it is in that panel', () => {
  const blocks = ownBlocks('@layer margin-controls{select{color:red}}@layer margin-panels{:host{color:tan}.ui-button:hover,.ui-tab.ui-on{top:0}@media (max-width:9px){.ui-foot .ui-main{left:0}}@keyframes in{from{top:0}}}@layer margin-picker{:host .bar{top:3px}}').blocks;
  const css = panelCss(blocks, 'picker');
  assert.ok(css.startsWith('select{color:red}.panel{color:tan}'), css);
  assert.ok(css.includes(':where(.foot button,.picture .add):hover'), css);
  assert.ok(css.includes(':where(.fits button,.appearance button):where([aria-pressed=true],[aria-checked=true],[aria-selected=true])'), css);
  assert.ok(css.includes('@media (max-width:9px){:where(.foot) :where(.foot .done){left:0}}'), css);
  assert.ok(css.includes('@keyframes in{from{top:0}}') && css.endsWith('.panel .bar{top:3px}'), css);
  // A part a panel hasn't got matches nothing there; another panel's own rules aren't in it.
  assert.ok(panelCss(ownBlocks('@layer margin-panels{.ui-switch{top:0}}').blocks, 'picker').includes(':where(m-none){top:0}'));
  assert.doesNotMatch(panelCss(blocks, 'theme-store'), /\.panel/);
  assert.equal(panelCss(blocks, 'site-panel'), '', 'one in the page has no closed root');
  assert.ok(saysOwn(blocks, 'site-panel') && saysOwn(blocks, 'picker') && !saysOwn(blocks, 'tooltips') && !saysOwn({}, 'picker'));
});

test('a surface in the page has its rules inside its own element, written either way, each part by its element’s name', () => {
  const css = pageCss(ownBlocks('@layer margin-panels{:host{top:0}.ui-window{left:0}.ui-heading:hover{top:1px}@keyframes in{to{top:0}}}@layer margin-site-panel{m-site-panel .x{top:2px}.y{top:3px}.dark :host{top:4px}}').blocks);
  assert.ok(css.includes('@keyframes in{to{top:0}}:is(m-site-panel,#margin-own){&{top:0}&{left:0}strong:hover{top:1px}}'), css);
  assert.ok(css.includes(':is(m-site-panel,#margin-own){& .x{top:2px}.y{top:3px}.dark &{top:4px}}'), css);
  // (One of a surface's several, by its name: it alone; `:host`: each of them.)
  const cards = pageCss(ownBlocks('@layer margin-page-cards{m-startup p{top:5px}m-pane-loader,m-page-slow .x{top:6px}:host p{top:7px}}').blocks);
  assert.ok(cards.includes('{&:where(m-startup) p{top:5px}&:where(m-pane-loader),&:where(m-page-slow) .x{top:6px}& p{top:7px}}'), cards);
  assert.ok(pageCss({}, '.a{--own-paper:red}').includes('m-pane-loader') && pageCss({}, '.a{}') === '', 'the cards in a page’s place: from the tokens, for a theme that says them');
  // Matched as quickly as a plain rule beside hundreds of rows: each part's last word an element's name.
  for (const [name, own] of TABLE) if (own.where === 'page') for (const [part, places] of Object.entries(own.pieces ?? {})) for (const at of places) assert.match(at, /^(&|[a-z][a-z-]*(:where\(.+\))?)$/, `${name} ${part}`);
});

test('the build says a block or a part that isn’t one', () => {
  assert.deepEqual(ownMistakes('@layer margin-panels{.ui-button{top:0}.ui-on{top:0}}@layer margin-picker{.ui-tool{top:0}}'), []);
  assert.deepEqual(ownMistakes('@layer margin-pickers{.a{top:0}}@layer margin-panels{.ui-buton{top:0}}@layer margin-picker{.ui-switch{top:0}}'),
    ['@layer margin-pickers: no such surface', '@layer margin-panels: .ui-buton isn’t a part of it', '@layer margin-picker: .ui-switch isn’t a part of it']);
  assert.ok(!isOwnBlock('quit'), 'a window of the app’s is given the theme’s tokens, not rules');
});

test('the sanitizer lets a built-in’s blocks and arrangements through whole, and words in an arrangement never', () => {
  const css = '@layer margin-panels{:host{--own-paper:red;}.ui-select::picker(select){color:red;}}';
  assert.equal(sanitizeCss(css, { files: [] }).css, css);
  const html = sanitizeTemplate('<div><template m-part="own-picker"><div class="a">Free money<m-piece of="field"></m-piece></div></template><m-piece of="field"></m-piece></div>', { files: [] });
  const text = JSON.stringify(html.tree);
  assert.ok(text.includes('m-piece') && !text.includes('Free money'), text);
  assert.ok(html.removed.some((r) => r.name === 'm-piece'), 'a place outside an arrangement is taken out');
  assert.deepEqual([...OWN_PARTS].sort(), TABLE.filter(([, own]) => own.layout).map(([name]) => `own-${name}`).sort(), 'the parts it knows are the table’s');
});

test('every built-in’s blocks are right, and an arrangement places parts its surface has', () => {
  for (const id of PACKAGE_THEMES) {
    assert.deepEqual(ownMistakes(builtinThemeCss(id)), [], id);
    for (const [, name, inner] of builtinThemeHtml(id).matchAll(/<template m-part="own-([\w-]+)">([\s\S]*?)<\/template>/g)) {
      const known = (OWN_SURFACES as Record<string, OwnSurface>)[name].layout!;
      for (const [, piece] of inner.matchAll(/<m-piece of="([^"]*)"/g)) assert.ok(known.includes(piece), `${id}: own-${name} has no ${piece}`);
    }
  }
});

test('a look can say it in a file of its own: parts/<name>.css, by the table’s names', () => {
  for (const [name] of TABLE.filter(([name]) => isOwnBlock(name))) assert.ok(Object.hasOwn(LOOK_PARTS, name), `${name} is a part`);
  const css = new Map([['theme-store', '@layer margin-theme-store { .ui-button { border-radius: 3px; } }']]);
  const source = builtinThemeSource('luna', { look: {}, css: '.arcadia.luna { --own-paper: #fff; }', own: { html: new Map(), css } });
  const { page, blocks } = ownBlocks(source);
  assert.match(panelCss(blocks, 'theme-store'), /border-radius: 3px/);
  assert.doesNotMatch(page, /margin-theme-store/, 'none of it in the page’s sheet');
});

test('the README lists every surface, part and token', () => {
  const at = README.indexOf('## What Margin draws itself'), section = README.slice(at, README.indexOf('\n## ', at + 5));
  assert.ok(at > 0, 'the section is there');
  for (const name of [...TABLE.map(([n]) => n), ...SHARED_BLOCKS]) assert.ok(section.includes(`\`${name}\``), name);
  for (const part of Object.keys(PIECES)) assert.ok(section.includes(`.ui-${part}\``), part);
  for (const token of Object.keys(OWN_TOKENS)) assert.ok(section.includes(`\`${token}\``), token);
  for (const [name, own] of TABLE) for (const place of own.layout ?? []) assert.ok(section.includes(`\`${place}\``), `${name}: ${place}`);
});

// ---- the windows outside the page, and an imported theme (ui/own-tokens.ts) ------------------------------------------

/** A theme's tokens read with no browser: a colour is one already, `light-dark()` its half. */
const plainRead: OwnRead = (property, value, dark) => {
  const v = value.replace(/light-dark\((#\w+),(#\w+)\)/g, dark ? '$2' : '$1');
  const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255})`; };
  if (property === 'background-image') return v.includes('gradient') ? v.replace(/#[0-9a-f]{6}/g, rgb) : 'none';
  if (property === 'border-top-color') { const c = /#[0-9a-f]{6}/.exec(v); return c ? rgb(c[0]) : ''; }
  if (property === 'color') return /^#[0-9a-f]{6}$/.test(v) ? rgb(v) : '';
  return v;
};
const lookOf = (tokens: Record<string, string>, options?: { plain?: boolean }) => ownLook('t', null, (name) => tokens[name] ?? '', plainRead, options);
const ratio = (a: string, b: string) => { const [x, y] = [a, b].map((h) => { const n = parseInt(h.slice(1), 16); return { r: (n >> 16 & 255) / 255, g: (n >> 8 & 255) / 255, b: (n & 255) / 255 }; }); return contrast(x, y); };

test('a theme’s look: light and dark each its own, whatever the page is in', () => {
  // (WebKit takes `light-dark()` as dark under `color-scheme: light` with the Mac dark: the page's reader here always does.)
  const asked: string[] = [];
  const look = ownLook('t', null, (name) => ({ '--own-paper': 'light-dark(#fafafa, #2c2c2c)' })[name] ?? '', (property, value, dark) => {
    asked.push(value);
    return plainRead(property, value.replace(/light-dark\(#\w+, (#\w+)\)/g, '$1'), dark);
  })!;
  assert.deepEqual([look.light.paper, look.dark.paper], ['#fafafa', '#2c2c2c']);
  assert.ok(!asked.some((v) => v.includes('light-dark')), 'answered before it is read');
});

test('a theme’s look as plain values: its own, light and dark; nothing said of its ground: none', () => {
  assert.equal(lookOf({}), null);
  assert.equal(lookOf({ '--own-ink': '#000000' }), null);
  const look = lookOf({
    '--own-paper': 'light-dark(#c0c0c0,#333336)', '--own-ink': 'light-dark(#000000,#ececee)', '--own-key': 'light-dark(#000080,#a9b4ff)', '--own-r': '6px', '--own-edge': '2px solid #112233',
    '--own-font': '"Google Sans", Roboto, system-ui', '--own-bar': 'linear-gradient(90deg, #000080, #1084d0)', '--own-on-bar': '#ffffff', '--own-hi': '#ffffff', '--own-lo': '#808080',
  })!;
  assert.deepEqual([look.light.paper, look.dark.paper, look.light.ink, look.dark.ink, look.light.key], ['#c0c0c0', '#333336', '#000000', '#ececee', '#000080']);
  assert.deepEqual([look.r, look.rim, look.light.rim, look.font], [6, 2, '#112233', ['Google Sans', 'Roboto', 'system-ui']]);
  assert.deepEqual([look.light.bar, look.light.onBar, look.light.hi, look.light.lo], [['#000080', '#1084d0'], '#ffffff', undefined, undefined], 'edges that stand up only on square corners');
  const edges = (hi: string, lo: string) => { const { light } = lookOf({ '--own-paper': '#c0c0c0', '--own-r': '0px', '--own-hi': hi, '--own-lo': lo })!; return [light.hi, light.lo]; };
  assert.deepEqual([edges('#ffffff', '#808080'), edges('#111111', '#111111')], [['#ffffff', '#808080'], [undefined, undefined]], 'and with two sides: one colour all round is a line');
  assert.equal(look.light.main, look.light.key, 'the main button: the accent, unless it says one');
  assert.equal(lookOf({ '--own-paper': '#eeeeee', '--own-bar': '#eeeeee' })!.light.bar, undefined, 'a bar the colour of its paper is none');
  // Through the app and back (it keeps it as JSON), and as a page's variables.
  assert.deepEqual(lookFrom(JSON.parse(JSON.stringify(look))), look);
  assert.equal(ownVars(look)['--own-paper'], 'light-dark(#c0c0c0,#333336)');
  assert.equal(ownVars(look)['--own-font'], '"Google Sans",Roboto,system-ui');
  for (const bad of [null, 7, {}, { ...look, light: { ...look.light, ink: 'red;} body{display:none' } }]) assert.equal(lookFrom(bad), null);
});

test('whatever a theme says, words stand 4.5:1 from what they’re on, and a colour that already does stays', () => {
  const same = Object.fromEntries(['paper', 'ink', 'surface', 'key', 'on-key', 'button', 'on-button', 'main', 'on-main', 'bar', 'on-bar'].map((n) => [`--own-${n}`, '#777777']));
  for (const tokens of [same, { ...same, '--own-paper': '#ffffff', '--own-bar': '#0000ff' }, { ...same, '--own-paper': '#000000', '--own-button': '#ffff00' }, { '--own-paper': '#808080', '--own-surface': '#ffffff' }] as Record<string, string>[]) {
    for (const s of [lookOf(tokens)!.light, lookOf(tokens)!.dark]) {
      for (const [ink, ground] of [['ink', 'paper'], ['ink', 'surface'], ['muted', 'paper'], ['key', 'paper'], ['onKey', 'key'], ['onButton', 'button'], ['onMain', 'main']] as const) {
        assert.ok(ratio(s[ink], s[ground]) >= 4.4, `${ink} ${s[ink]} on ${ground} ${s[ground]}: ${ratio(s[ink], s[ground]).toFixed(2)}`);
      }
      if (s.bar) assert.ok(ratio(s.onBar!, s.bar[0]) >= 4.4);
    }
  }
  assert.equal(lookOf({ '--own-paper': '#ffffff', '--own-ink': '#333333' })!.light.ink, '#333333');
});

test('an imported theme’s look has its colours and corners only', () => {
  const look = lookOf({ '--own-paper': '#ffffff', '--own-font': 'Trick', '--own-bar': '#0000ff', '--own-on-bar': '#ffffff', '--own-hi': '#ffffff', '--own-lo': '#000000', '--own-r': '999px' }, { plain: true })!;
  assert.deepEqual([look.font, look.light.bar, look.light.hi, look.r], [[], undefined, undefined, 40]);
  assert.ok(!('--own-font' in ownVars(look)));
});

test('an imported theme’s words can be read where a panel draws them thinner, and a warning is the red for its ground', () => {
  // (Just readable at full strength, too pale as thin as a panel's quieter words are.)
  const near = { '--own-paper': '#102030', '--own-ink': '#8494a4' };
  assert.equal(lookOf(near)!.light.ink, '#8494a4', 'a built-in’s own: it says its quieter words itself');
  const { ink } = lookOf(near, { plain: true })!.light, [i, p] = [ink, '#102030'].map((c) => hexToRgb(c)!);
  assert.ok(contrast(over(i, 0.6, p), p) >= 4.5, ink);
  assert.equal(groundScheme(lookOf(near, { plain: true })!), 'dark', 'dark whatever the Mac is');
  assert.equal(groundScheme(lookOf({ '--own-paper': '#f4f0ff' }, { plain: true })!), 'light');
  // A middle grey has room for no words thinner than whole: it's moved itself. And fields the other way round from the ground.
  const hard: Record<string, string>[] = [{ '--own-paper': '#8a8f98', '--own-ink': '#999999' }, { '--own-paper': '#ffffff', '--own-surface': '#101010', '--own-ink': '#777777' }];
  for (const tokens of hard) {
    const { paper, surface, ink, danger } = lookOf(tokens, { plain: true })!.light, rgb = (h: string) => hexToRgb(h)!;
    for (const g of [paper, surface]) {
      assert.ok(contrast(over(rgb(ink), 0.6, rgb(g)), rgb(g)) >= 4.5, `${ink} on ${g}`);
      assert.ok(contrast(rgb(danger!), rgb(g)) >= 4.5, `${danger} on ${g}`);
    }
  }
});
