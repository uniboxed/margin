// A made theme (ui/theme-made.ts): every value of every field draws something, whatever it's put together with passes the
// checks a theme from outside has to pass, and the ready looks (ui/ready-looks.ts) can all be read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankFiles, builtinThemeCss } from '../scripts/build.ts';
import { sanitizeCss } from '../app/shared/ui/sanitize.ts';
import { FIELDS, fieldsFor } from '../app/shared/ui/theme-fields.ts';
import { chosenFor, chosenOf, pageAccent, roomRoundPage, schemeOf, tunedCss } from '../app/shared/ui/theme-options.ts';
import { contrast, hexToRgb, lerp } from '../app/shared/ui/color.ts';
import { footOf } from '../app/shared/ui/theme-patterns.ts';
import { keptValues, madeGround, madePalette, madeReads, madeSheet, madeShapes, madeValues, readRecipes, type MadeValues } from '../app/shared/ui/theme-made.ts';
import { READY_LOOKS, readyTheme } from '../app/shared/ui/ready-looks.ts';
import { cardGround, paintsCards, themeGround } from '../app/shared/ui/theme-grounds.ts';
import { wearing } from '../app/shared/ui/theme-names.ts';
import { WISHES } from '../scripts/theme-wishes.ts';

const recipes = readRecipes(blankFiles()['recipes.txt'].toString());
const PLAIN: MadeValues = { ground: 'butter', accent: 'cherry' };
/** What's drawn with some values: its sheet, its window's shape, its icons, and the light it's given. */
const drawn = (v: MadeValues) => JSON.stringify([madeSheet(v, recipes), madeShapes(v), v.icons ?? 'plain', v.text ?? 'normal', v.light ?? 'auto', madeGround(v, true)]);

test('each value of each field makes another theme', () => {
  const same: string[] = [];
  for (const f of fieldsFor('blank')) {
    const values = f.kind === 'steps' ? [f.min!, f.max!].filter((x) => x !== f.own) : f.kind === 'px' ? [f.min!, f.max!] : f.kind === 'color' ? ['teal'] : f.values!.map((x) => x.value).filter((x) => x !== f.own);
    // (Less of a hue shows where there's some of it; a pattern's strength where there's a pattern.)
    const from: MadeValues = f.id.startsWith('less.') ? { ground: f.id.slice(5), accent: f.id.slice(5) } : f.id === 'patternStrength' ? { ...PLAIN, pattern: 'dots' } : PLAIN;
    for (const value of values) if (drawn({ ...from, [f.id]: value }) === drawn(from)) same.push(`${f.id}: ${value}`);
  }
  assert.deepEqual(same, []);
});

test('its sheet passes the checks of a theme from outside, with nothing taken out', () => {
  for (const f of FIELDS) for (const x of f.values ?? []) {
    const { removed, errors } = sanitizeCss(madeSheet({ ...PLAIN, [f.id]: x.value }, recipes).replace(/url\("data:[^"]*"\)/g, 'none'), { files: [], assetUrl: (p: string) => p });
    assert.deepEqual([removed, errors], [[], []], `${f.id}: ${x.value}`);
  }
});

test('the ready looks: each can be read, none is another, each says what it looks like and has no name of anybody\'s', () => {
  const seen = new Map<string, string>();
  for (const l of READY_LOOKS) {
    const { name, values } = readyTheme(l);
    assert.equal(name, l.name);
    assert.ok(madeReads(values) >= 0.995, `${name}: ${madeReads(values).toFixed(3)} of the contrast it needs`);
    const look = JSON.stringify([values.ground, values.tabs, values.pattern, values.font, values.favorites, values.window]);
    assert.equal(seen.get(look), undefined, `${name} is ${seen.get(look)}`);
    seen.set(look, name);
    assert.ok(l.looks.length > 12 && l.looks.length < 130 && l.for.length > 0, name);
    for (const [k, v] of Object.entries(madeValues(keptValues(values)))) assert.equal(v, values[k], `${name}: ${k} is kept`);
  }
  assert.ok(READY_LOOKS.length >= 55, String(READY_LOOKS.length));
});

test('two dozen wishes are as many themes: no two share their tabs, letters and favorites, or a wall and its pattern', () => {
  const themes = WISHES.map(([, name]) => readyTheme(READY_LOOKS.find((l) => l.name === name)!));
  assert.ok(themes.length >= 20);
  for (const parts of [['tabs', 'font', 'favorites', 'nameFont'], ['ground', 'pattern'], ['window', 'feel', 'tabs', 'icons']]) {
    const all = themes.map((t) => parts.map((k) => t.values[k] ?? '').join());
    const twice = all.filter((x, i) => all.indexOf(x) !== i);
    assert.deepEqual(twice, [], parts.join());
  }
});

test('it\'s drawn on the blank window: its values as they\'re kept, its sheet after the window\'s own', () => {
  const saved = keptValues(readyTheme(READY_LOOKS[0]).values), css = builtinThemeCss('blank');
  const chosen = chosenFor('blank', { ...saved, marginGround: 'butter', marginTabs: 'nothing like it', marginGap: 9000 });
  assert.equal(chosen.made!.ground, 'butter');
  assert.equal(chosen.made!.tabs, undefined, 'a value it doesn\'t have');
  assert.equal(chosen.made!.gap, FIELDS.find((f) => f.id === 'gap')!.max);
  assert.ok(tunedCss(css, 'blank', chosen, recipes).startsWith(css.slice(0, 2000)));
});

test('a picture at the bottom: the quiet words are read on its land and its lights, by day and by night', () => {
  const made = (ground: string, foot: string) => ({ ground, accent: 'honey', foot });
  for (const ground of ['white', 'cream', 'mint', 'powder blue', 'terracotta', 'slate', 'navy', 'burgundy', 'black']) {
    for (const foot of FIELDS.find((f) => f.id === 'foot')!.values!.map((x) => x.value).filter((x) => x !== 'none')) {
      for (const dark of [false, true]) {
        const p = madePalette(made(ground, foot), dark), drawn = decodeURIComponent(/^url\("([^"]+)"/.exec(footOf(foot, p, ['#a03030', '#30a030', '#3030a0', '#a0a030'])!)![1]);
        // (Land is said whole, `#rrggbb`; a light is seen through. Flowers' heads, a sail, a window that's lit are small.)
        const land = [...drawn.matchAll(/<path fill='(#[0-9a-f]{6})'/g)].map((m) => m[1]).filter((c) => c !== p.surface);
        const lamps = foot === 'lights' ? [...drawn.matchAll(/<circle [^>]*r='[^']+' fill='rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)[ ,/]+([\d.]+)(%?)\)'/g)] : [];
        assert.ok(land.length + lamps.length > 0, `${foot} is drawn`);
        const under = hexToRgb(p.ground)!, muted = hexToRgb(p.muted)!;
        for (const c of land) assert.ok(contrast(muted, hexToRgb(c)!) >= 4.4, `${foot} on ${ground}${dark ? ' at night' : ''}: ${contrast(muted, hexToRgb(c)!).toFixed(2)}`);
        for (const [, r, g, b, a, pc] of lamps) { const at = lerp(under, { r: +r / 255, g: +g / 255, b: +b / 255 }, +a / (pc ? 100 : 1)); assert.ok(contrast(muted, at) >= 4.4, `${foot} on ${ground}${dark ? ' at night' : ''}: ${contrast(muted, at).toFixed(2)}`); }
      }
    }
  }
});

test('a groove in a wall and a row lifted off it: the words on them are read, on pale walls and on deep ones', () => {
  const hex = (sheet: string, name: string, dark: boolean) => { const m = new RegExp(`${name}:(?:light-dark\\((#[0-9a-f]{6}),(#[0-9a-f]{6})\\)|(#[0-9a-f]{6}))[;}]`).exec(sheet)!; return hexToRgb(m[3] ?? m[dark ? 2 : 1])!; };
  const cut = (sheet: string, dark: boolean) => { const all = [.../--b-cut:([^;]+);/.exec(sheet)![1].matchAll(/0 0 0\/(\d+)%/g)].map((m) => +m[1] / 100); return all[dark ? all.length - 1 : 0]; };
  for (const ground of ['sage', 'butter', 'white', 'denim', 'emerald', 'burgundy', 'navy']) {
    for (const dark of [false, true]) {
      const v = { ground, accent: 'chocolate', pattern: 'linen', feel: 'wood' }, sheet = madeSheet(v, recipes), p = madePalette(v, dark), wall = hexToRgb(p.ground)!, where = `${ground}${dark ? ' at night' : ''}`;
      const groove = lerp(wall, { r: 0, g: 0, b: 0 }, cut(sheet, dark));
      assert.ok(contrast(hex(sheet, '--k-field-fg', dark), groove) >= 6, `a groove in ${where}: ${contrast(hex(sheet, '--k-field-fg', dark), groove).toFixed(2)}`);
      if (p.deep) { const lifted = lerp(wall, hexToRgb(p.ink)!, 0.13); assert.ok(contrast(hex(sheet, '--k-active-fg', dark), lifted) >= 5, `a row on ${where}: ${contrast(hex(sheet, '--k-active-fg', dark), lifted).toFixed(2)}`); }
    }
  }
});

test('a saved evening has the same light as its first drawing, in the window and under a slide', () => {
  const rainy = readyTheme(READY_LOOKS.find((l) => l.name === 'Rainy Evening')!).values;
  const chosen = chosenFor('blank', keptValues(rainy));
  assert.equal(chosen.scheme, 'dark');
  const evening = madePalette(rainy, true);
  assert.equal(madeGround(chosen.made!, true).color, evening.ground);
  assert.ok(tunedCss('', 'blank', chosen, recipes).includes(`--k-base-dark:${evening.ground}`));
});

test('ruled paper has the same spacing in the window and while switching spaces', () => {
  for (const tabs of ['plain', 'books', 'cards', 'cassettes']) for (const rows of ['compact', 'normal', 'roomy', 'tall']) for (const between of ['none', 'normal', 'more']) {
    const v = { ...PLAIN, pattern: 'paper', tabs, rows, between }, css = madeSheet(v, recipes);
    const px = (key: string) => Number(new RegExp(`--k-${key}:(-?[0-9]+)px`).exec(css)![1]);
    assert.ok(px('gap') >= 0, `${tabs} with ${between} gap`);
    const pitch = px('row') + px('gap');
    assert.ok(madeGround(v, false).under?.includes(` ${pitch}px)`), `${rows} ${tabs} with ${between} gap, every ${pitch}px`);
  }
});

test('the Library draws each made theme by the name worn, including two on the same blank window', () => {
  const looks = READY_LOOKS.filter((l) => ['Rainy Evening', 'Sunday Kitchen'].includes(l.name));
  const madeThemes = looks.map(({ name }, i) => ({ id: `made-look${i}`, name, base: 'blank' }));
  const themes = Object.fromEntries(looks.map((look, i) => [madeThemes[i].id, keptValues(readyTheme(look).values)]));
  const walls = madeThemes.map(({ id }, i) => {
    const theme = wearing(id, { madeThemes }), chosen = chosenOf({ themes }, theme);
    assert.ok(paintsCards(theme.id));
    const mode = schemeOf({ themes }, theme) ?? 'light';
    const card = cardGround(theme.id, null, mode, chosen)!;
    assert.equal(card.color, madePalette(readyTheme(looks[i]).values, mode === 'dark').ground);
    assert.ok(card.paint);
    for (const key of ['--m-fg', '--m-fg-2']) assert.ok(contrast(hexToRgb(card.color)!, hexToRgb(card.vars[key])!) >= 4.5);
    return card.color;
  });
  assert.notEqual(walls[0], walls[1]);
});

test('a tint follows a made theme through the slide without putting pale words on a pale wall', () => {
  for (const ground of ['navy', 'ivory']) for (const mode of ['light', 'dark'] as const) {
    const dark = mode === 'dark', base = madePalette({ ground }, dark), lightInk = dark || base.deep;
    const space = lightInk ? '#fff8dd' : '#031024';
    const seen = new Set([base.ground]);
    for (const tint of ['normal', 'more', 'most']) {
      const chosen = chosenFor('blank', keptValues({ ground, tint }));
      const slide = themeGround('blank', space, mode, chosen)!;
      assert.ok(!seen.has(slide.color), `${mode} ${ground} ${tint}`);
      seen.add(slide.color);
      assert.ok(contrast(hexToRgb(slide.color)!, hexToRgb(base.ink)!) >= 4.5);
      const css = tunedCss(builtinThemeCss('blank'), 'blank', chosen, recipes);
      assert.ok(css.includes('oklch(from var(--space-color) min(l, 0.4)'));
      if (base.deep) assert.ok(!css.includes('oklch(from var(--space-color) max(l, 0.8)'));
    }
  }
});

test('the space round a hidden page and the store buttons follow the made theme', () => {
  const theme = { id: 'blank', worn: 'made-photo' };
  const saved = keptValues({ ground: 'ink', accent: 'cherry', accentNight: 'gold', gap: 0 });
  assert.equal(roomRoundPage(theme, { themes: { blank: { marginGap: 16 }, 'made-photo': saved } }), false);
  assert.equal(roomRoundPage(theme, {}), true);
  const made = madeValues(saved);
  assert.equal(pageAccent(theme.id, saved, null), `light-dark(${madePalette(made, false).on.accent},${madePalette(made, true).on.accent})`);
  assert.equal(pageAccent(theme.id, { marginAccent: 'space' }, '#446688'), pageAccent('arcadia', { marginAccent: '#446688' }, null));
});
