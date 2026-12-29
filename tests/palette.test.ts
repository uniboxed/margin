// Two colors make a whole theme (ui/palette.ts): whichever two, everything on it can be read, by day and by night.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, hexToRgb, oklchOf } from '../app/shared/ui/color.ts';
import { COLOR_NAMES, colorHex, colorSaid, nearestName, nightOf, palette } from '../app/shared/ui/palette.ts';

const on = (a: string, b: string) => contrast(hexToRgb(a)!, hexToRgb(b)!);

test('every color on every other: words 7 to 1, quiet ones 4.5, buttons 3 and the words on them 4.5', () => {
  const off: string[] = [];
  for (const ground of COLOR_NAMES) for (const accent of COLOR_NAMES) for (const dark of [false, true]) {
    const p = palette(dark ? nightOf(colorHex(ground)!) : colorHex(ground)!, colorHex(accent)!, dark);
    for (const [where, at, i] of [['wall', p.ground, p], ['paper', p.surface, p.on]] as const) {
      const said = { ink: [on(i.ink, at), 6.98], muted: [on(i.muted, at), 4.48], accent: [on(i.accent, at), 2.98], onAccent: [on(i.onAccent, i.accent), 4.48], accentInk: [on(i.accentInk, at), 4.48] };
      for (const [k, [has, wants]] of Object.entries(said)) if (has < wants) off.push(`${accent} on ${ground}, ${dark ? 'dark' : 'light'}, ${where}: ${k} ${has.toFixed(2)}`);
    }
  }
  assert.deepEqual(off, []);
});

test('a color is what it was said to be: a pale wall stays pale, a deep one deep, a night has its day\'s hue', () => {
  const l = (hex: string) => oklchOf(hexToRgb(hex)!)[0];
  assert.ok(l(palette(colorHex('butter')!, colorHex('cherry')!, false).ground) > 0.88);
  const forest = palette(colorHex('forest')!, colorHex('honey')!, false);
  assert.ok(forest.deep && l(forest.ground) < 0.5 && l(forest.surface) > 0.93, 'a painted wall, and paper on it');
  assert.ok(l(nightOf(colorHex('butter')!)) < 0.25);
  assert.equal(nightOf(colorHex('midnight')!), colorHex('midnight'), 'one that\'s night already');
});

test('a color by its name, by a code, and the name nearest to a code', () => {
  assert.equal(colorSaid('Dark Green'), 'forest');
  assert.equal(colorSaid('#1F4D35'), '#1f4d35');
  assert.equal(colorSaid('the color of money'), null);
  assert.equal(colorHex('toString'), null);
  for (const name of COLOR_NAMES) assert.equal(nearestName(colorHex(name)!), name);
});

test('cream, sand, butter and yellow still have four shades at night', () => {
  const night = (name: string) => nightOf(colorHex(name)!);
  const warm = ['cream', 'sand', 'butter', 'yellow'].map(night);
  assert.equal(new Set(warm).size, 4);
  assert.ok(oklchOf(hexToRgb(night('yellow'))!)[1] > oklchOf(hexToRgb(night('cream'))!)[1]);
});
