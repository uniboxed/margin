// The parts of Arcadia's window a look can own (scripts/look-parts.ts; ui/themes/README.md "Margin's looks"): the marks and
// the cut leave Arcadia and a look that owns nothing as they are; a rule is left out with the part it's about and no other;
// what's wrong in a look's parts/ stops the build with words that say what; and what a look owns does everything Arcadia's
// does. To read what a part is, or to check a look by hand: node scripts/look-part.ts.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ARCADIA_LOOKS } from '../app/shared/ui/themes/packages.ts';
import { sanitizeCss } from '../app/shared/ui/sanitize.ts';
import { builtinThemeHtml, builtinThemeSource, minifyThemeCss, withoutLibraryIcons } from '../scripts/build.ts';
import { LOOK_PARTS, LOOK_SHAPES, SHARED, functionsOf, lostBy, ownParts, partNames, rulesFor, shapeFits, shapeFor, shapeSheets, sharedSheets, templateParts, themeText as text, withoutUnplayed, withOwnParts, type OwnParts } from '../scripts/look-parts.ts';

const PARTS = Object.keys(LOOK_PARTS);
const LOOKS = Object.keys(ARCADIA_LOOKS);
const template = text('arcadia/theme.html');
const owns = (html: Record<string, string>, css: Record<string, string> = {}): OwnParts => ({ html: new Map(Object.entries(html)), css: new Map(Object.entries(css)) });
const plain = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');

test('the marks change nothing: Arcadia as its files say, and a look that owns no part Arcadia\'s rules, the shared ones and its own', () => {
  assert.equal(builtinThemeHtml('arcadia'), template.replace(/^[ \t]*<!-- \/?part: [\w-]+ -->\n/gm, ''), 'its template, without its marks');
  assert.equal(builtinThemeSource('arcadia'), text('arcadia/theme.css'));
  assert.doesNotMatch(builtinThemeHtml('arcadia'), /<!-- \/?part:/);
  for (const id of LOOKS) {
    const own = ownParts(id);
    if (own.css.size) continue;
    assert.equal(builtinThemeSource(id), withoutLibraryIcons([...SHARED, ...shapeSheets(ARCADIA_LOOKS[id]), `${id}/look.css`].map(text).join('\n')), id);
  }
});

test('a taskbar keeps the shared window rules but no side dock, lid or lifted title', () => {
  const taskbar = sharedSheets(new Set(['bottom']), { strip: true, foot: true }).join('\n');
  assert.doesNotMatch(taskbar, /\.look-(?:side|lid|title)\b/);
  assert.match(taskbar, /:is\(\.look-strip, \.look-foot\)/);
  const dock = sharedSheets(new Set(['bottom']), { side: true, lid: true, title: true }).join('\n');
  assert.match(dock, /\.look-title \.margin-sidebar/);
  assert.match(dock, /\.look-side[^{}]*> \.side/);
  assert.match(dock, /\.look-lid[^{}]*> \.lid/);
});

test('every part has its place in the template, or is one Margin draws', () => {
  const marked = templateParts(template);
  assert.deepEqual([...marked.keys()].sort(), PARTS.filter((p) => !LOOK_PARTS[p].css).sort());
  assert.throws(() => templateParts('<!-- part: rows -->\n<p></p>\n'), /rows has no end/);
  assert.throws(() => templateParts('<!-- part: rows -->\n<!-- /part: top -->\n'), /rows ends as top/);
  assert.throws(() => templateParts('<!-- part: rowz -->\n<!-- /part: rowz -->\n'), /no part rowz/);
});

// A sheet as [at-rules, one selector with no list left in it, its declarations], in order.
const flat = (css: string): string[] => {
  const out: string[] = [];
  const spread = (sel: string): string[] => {
    const at = /:(?:is|where)\(/.exec(sel);
    if (!at) return [sel.replace(/\s+/g, ' ').trim()];
    let depth = 1, i = at.index + at[0].length;
    const from = i;
    for (; depth; i++) depth += sel[i] === '(' ? 1 : sel[i] === ')' ? -1 : 0;
    // (A selector in a list is as strong as the strongest there: only which elements it's for is looked at here.)
    return lists(sel.slice(from, i - 1)).flatMap((b) => spread(sel.slice(0, at.index) + b.trim() + sel.slice(i)));
  };
  const lists = (s: string) => {
    const parts = [''];
    let depth = 0;
    for (const c of s) { depth += '(['.includes(c) ? 1 : ')]'.includes(c) ? -1 : 0; if (c === ',' && !depth) parts.push(''); else parts[parts.length - 1] += c; }
    return parts;
  };
  const read = (s: string, at: string) => {
    for (let i = 0; i < s.length;) {
      const open = s.indexOf('{', i);
      if (open < 0) return;
      let depth = 1, end = open + 1;
      for (; depth; end++) depth += s[end] === '{' ? 1 : s[end] === '}' ? -1 : 0;
      const head = s.slice(i, open).trim(), body = s.slice(open + 1, end - 1);
      if (/^@(media|supports|container)/.test(head)) read(body, `${at}${head} `);
      else if (head[0] === '@') out.push(`${at}${head}{${body.trim()}}`);
      else for (const one of lists(head).flatMap(spread)) out.push(`${at}${one}{${body.trim()}}`);
      i = end;
    }
  };
  read(plain(css), '');
  return out;
};
test('a rule is left out with its part and no other: what a part takes and what stays are the whole sheet, in its order', () => {
  for (const sheet of SHARED) {
    const css = text(sheet), all = flat(css), names = partNames();
    assert.deepEqual(flat(rulesFor(css, () => true)), all, `${sheet}: whole`);
    assert.deepEqual(flat(rulesFor(css, () => true, names, { notes: false })), all, `${sheet}: the same rules without their notes`);
    for (const part of PARTS) {
      const taken = flat(rulesFor(css, (p, tokens) => !tokens && p === part, names)), left = flat(rulesFor(css, (p, tokens) => tokens || p !== part, names));
      assert.equal(taken.length + left.length, all.length, `${sheet}: ${part}`);
      // (Each a run through the sheet in order, and together all of it.)
      let [a, b] = [0, 0];
      const count = new Map<string, number>();
      for (const r of all) count.set(r, (count.get(r) ?? 0) + 1);
      for (const r of [...taken, ...left]) count.set(r, (count.get(r) ?? 0) - 1);
      assert.deepEqual([...count].filter(([, n]) => n), [], `${sheet}: ${part}`);
      for (const r of all) { if (taken[a] === r) a++; else if (left[b] === r) b++; }
      assert.deepEqual([a, b], [taken.length, left.length], `${sheet}: ${part}, in order`);
    }
  }
});

test('whose a rule is: by the names only one part has, what a list names each on its own, and a rule of variables everyone\'s', () => {
  const without = (part: string, css: string) => plain(rulesFor(css, (p, tokens) => tokens || p !== part)).trim();
  assert.equal(without('rows', '.margin-sidebar :is(.tab, .pin) .icon { a: b }'), '');
  assert.equal(without('rows', '.margin-sidebar :is(.tab, .space-title):hover { a: b }'), '.margin-sidebar :is(.space-title):hover { a: b }');
  assert.equal(without('rows', '.margin-sidebar .title { a: b }'), '.margin-sidebar .title { a: b }', 'a name several parts have');
  assert.equal(without('rows', '.palette .cmd-chip.folder { a: b }'), '.palette .cmd-chip.folder { a: b }', 'a state\'s name in another part');
  assert.equal(without('rows', '.margin-sidebar .folder { a: b } .margin-sidebar :is(.folder, .chip) { a: b }'), '.margin-sidebar :is(.chip) { a: b }');
  assert.equal(without('palette', '.arcadia, .arcadia .palette { --bar: red } .palette { --bar: red; color: var(--bar) }'), '.arcadia, .arcadia .palette { --bar: red }');
  assert.equal(without('sidebar', '.margin-sidebar { a: b } .margin-sidebar .line-icon { a: b }'), '.margin-sidebar .line-icon { a: b }', 'in it, not about it');
  assert.equal(without('menu', '@media (hover) { .tab-menu { a: b } .toast-pill { a: b } } @media print { .tab-menu { a: b } }'), '@media (hover) { .toast-pill { a: b } }');
  assert.equal(without('title', '.x:has(.space-title):not(.space-title) { a: b }'), '.x:has(.space-title):not(.space-title) { a: b }', 'what it only asks about');
});

test('every class Arcadia\'s rules name is in its template, or Margin\'s own', () => {
  const names = partNames();
  const unknown = new Set([...plain(text('arcadia/theme.css')).matchAll(/([^{};]+)\{/g)].flatMap(([, p]) => (/^\s*(@|from\b|to\b|[\d.]+%)/.test(p) ? [] : [...p.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1])))
    .filter((c) => !names.has(c) && !c.startsWith('m-') && c !== 'look'));
  unknown.delete('divider');
  assert.deepEqual([...unknown], [], 'what Margin draws itself is named in scripts/look-parts.ts LOOK_PARTS (`drawn`)');
});

test('with every part owned, what\'s left is a sheet of its own: accepted, and well under half', () => {
  const css = withoutUnplayed(sharedSheets(new Set(PARTS)).join('\n'));
  const { errors, removed } = sanitizeCss(css);
  assert.deepEqual([errors, removed.length], [[], sanitizeCss(sharedSheets(new Set()).slice(1).join('\n')).removed.length]);
  assert.ok(css.length < 62_500, `${css.length}`);
  assert.doesNotMatch(css, /ai-screenshots/, 'the Library\'s motion gone with it');
});

test('a look\'s HTML in Arcadia\'s place: each part once, those inside another where it says', () => {
  const own = (html: Record<string, string>) => () => withOwnParts(template, new Map(Object.entries(html)), 'x');
  assert.match(own({ toast: '<template m-part="toast"><b>{{toast.text}}</b></template>' })(), /<m-toast class="toast-slot"><\/m-toast>\s+<template m-part="toast"><b>/);
  const inside = [...templateParts(template).get('sidebar')!.matchAll(/<!-- part: ([\w-]+) -->/g)].map((m) => m[1]);
  assert.ok(['top', 'address', 'rows', 'bottom'].every((p) => inside.includes(p)));
  const turned = own({ sidebar: `<aside class="margin-sidebar">\n${inside.reverse().map((p) => `<!-- part: ${p} -->\n`).join('')}</aside>\n` })();
  assert.ok(turned.indexOf('<footer class="bar">') < turned.indexOf('<header class="top">'), 'in its own order');
  assert.throws(own({ sidebar: '<aside><!-- part: rows --></aside>' }), /x: no place for the parts top, address, .*x\/parts\/sidebar\.html says where each part inside it goes/);
  assert.throws(own({ top: '<header><!-- part: address --></header>' }), /the part address is placed twice/);
  assert.throws(own({ top: '<header><!-- part: adress --></header>' }), /x\/parts\/top\.html: there's no part adress to place/);
});

test('a wrong file in parts/ stops the build, and says what there is', () => {
  const dir = mkdtempSync(join(tmpdir(), 'margin-parts-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const has = (name: string, body = '') => { rmSync(join(dir, 'parts'), { recursive: true, force: true }); mkdirSync(join(dir, 'parts')); writeFileSync(join(dir, 'parts', name), body); return () => ownParts('x', pathToFileURL(`${dir}/parts/`)); };
  assert.deepEqual([...has('menu.css', '.x{}')().css], [['menu', '.x{}']]);
  assert.throws(has('pallete.css'), /x\/parts\/pallete\.css: there's no such part.*palette/);
  assert.throws(has('tooltips.html'), /Margin draws tooltips itself/);
  assert.throws(has('menu.txt'), /no such part/);
});

test('what a part of a look\'s own has lost is named: an action, a list, a state, a name for VoiceOver; a reason lets it go, a needless one doesn\'t stay', () => {
  const menu = templateParts(template).get('menu')!;
  const says = (html: string, left = {}) => lostBy('x', owns({ menu: html }), left);
  assert.deepEqual(says(menu), []);
  // (However it's written: another name in the loop, other elements, other classes.)
  assert.deepEqual(says(menu.replaceAll('{{i.', '{{row.').replace('as="i"', 'as="row"').replaceAll('test="i.', 'test="row.').replace('class="tab-menu"', 'class="mine tab-menu"')), []);
  assert.match(says(menu.replace('m-action="menu.run"', '')).join('\n'), /x\/parts\/menu\.html has no m-action="menu\.run" m-arg="\{\{menu\.panels\[\]\.items\[\]\.id\}\}" \(Arcadia's: <button class="menu-item">, line \d+ of its menu\)/);
  assert.match(says(menu.replace('role="menuitem"', '')).join('\n'), /has no role="menuitem"/);
  assert.match(says(menu.replace('class="menu-item"', 'class="item"')).join('\n'), /no class="menu-item": Margin finds/);
  assert.match(says(menu.replaceAll(/\{\{i\.keys\}\}|test="i\.keys"/g, '')).join('\n'), /shows \{\{menu\.panels\[\]\.items\[\]\.keys\}\}/);
  assert.match(says(`${menu}<button m-action="menu.open"><i></i></button>`).join('\n'), /has no name for VoiceOver/);
  const reason = { menu: { 'role="menuitem"': 'its rows are links, which say so themselves' } };
  assert.deepEqual(says(menu.replace('role="menuitem"', ''), reason), []);
  assert.match(says(menu, reason).join('\n'), /left-out\.json: menu has "role="menuitem"" after all/);
  assert.match(says(menu.replace('role="menuitem"', ''), { menu: { 'role="menuitem"': 'no' } }).join('\n'), /say why/);
  // A part's rules: the states Arcadia's know.
  const lost = lostBy('x', owns({}, { menu: '.x .menu-item:hover { color: red }' }), {});
  assert.ok(lost.some((l) => l.includes('menu.css says nothing of [m-closing]')) && lost.some((l) => l.includes(':focus-visible')) && !lost.some((l) => l.includes(':hover')), lost.join('\n'));
});

for (const id of LOOKS) {
  const own = ownParts(id);
  if (!own.html.size && !own.css.size) continue;
  test(`${id}: the parts it owns do all that Arcadia's do`, () => {
    assert.deepEqual(lostBy(id, own), [], `node scripts/look-part.ts --check ${id}`);
    for (const [part, html] of own.html) assert.ok(functionsOf(html).size, `${part}: something in it`);
    for (const [part, css] of own.css) assert.ok(plain(css).trim(), `${part}: something in it`);
  });
}

test('the window\'s other shapes: each does all that Arcadia\'s parts do, its rules under the look\'s own class, nothing in them taken out', () => {
  assert.deepEqual(readdirSync(new URL('../app/shared/ui/themes/looks/shapes/', import.meta.url)).filter((f) => f !== '.DS_Store').sort(), Object.keys(LOOK_SHAPES).sort(), 'each folder is said in LOOK_SHAPES');
  for (const [shape, { look }] of Object.entries(LOOK_SHAPES)) {
    const { rules, ...own } = shapeFor('luna', shape), trial = { look, own, css: rules };
    assert.deepEqual(lostBy('luna', own, {}), [], shape);
    assert.ok(own.html.size && !/\.shape\b/.test(rules) && /\.luna\b/.test(rules), shape);
    for (const [, prelude] of plain(rules).matchAll(/([^{}]+)\{/g)) assert.match(prelude.trim(), /^\.(arcadia\.)?luna\b/, `${shape}: every rule the look's`);
    const html = builtinThemeHtml('luna', trial), css = minifyThemeCss(builtinThemeSource('luna', trial));
    assert.match(html, new RegExp(`^<div class="arcadia look ${Object.keys(look).map((k) => `look-${k} `).join('')}luna"`));
    assert.deepEqual([sanitizeCss(css).errors, sanitizeCss(css).removed.length], [[], sanitizeCss(minifyThemeCss(sharedSheets(new Set(), look).join('\n'))).removed.length], shape);
  }
  assert.throws(() => shapeFor('luna', 'shelf'), /there's no shape shelf \(taskbar, title-bar, /);
});

test('a shape without what it needs stops the build, and says what', () => {
  const side = (inside: string) => `<div class="arcadia"><aside class="margin-sidebar">${inside}</aside></div>`;
  assert.doesNotThrow(() => shapeFits('x', { strip: true, foot: true }, side('<div class="strip"></div><footer class="mine bar"></footer>')));
  assert.throws(() => shapeFits('x', { strip: true }, side('<div><div class="strip"></div></div>')), /`strip` needs a <div class="strip"> right in the sidebar, in x\/parts\/sidebar\.html/);
  assert.throws(() => shapeFits('x', { foot: true }, side('<footer class="taskbar"></footer>')), /`foot` lays the bottom row across the window: it keeps the class "bar"/);
  const boxed = '<div class="list" data-swipe-box></div>';
  assert.doesNotThrow(() => shapeFits('x', { side: true, lid: true, strip: true, foot: true }, side(`<div class="strip"></div><div class="side"></div><div class="lid"></div>${boxed}<footer class="bar"></footer>`)));
  for (const at of ['side', 'lid']) {
    assert.throws(() => shapeFits('x', { [at]: true }, side(boxed)), new RegExp(`\`${at}\` needs a <div class="${at}"> right in the sidebar`));
    assert.throws(() => shapeFits('x', { [at]: true }, side(`<div class="${at}"></div>`)), /need the sidebar's list in a box of its own, <div class="list" data-swipe-box>/);
  }
  assert.throws(() => shapeFits('x', { bar: true, lid: true }, side(`<div class="lid"></div>${boxed}`)), /one of them/);
  assert.throws(() => shapeFits('x', { bar: true, strip: true }, side('<div class="strip"></div>')), /one of them/);
});
