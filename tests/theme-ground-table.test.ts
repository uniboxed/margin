// The built-in themes' grounds as Margin draws them for a space of another theme sliding in (ui/theme-grounds.ts): the
// table's rules (held to what each theme draws in real engines by tests/theme/theme-grounds.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardGround, knowsGround, themeGround } from '../app/shared/ui/theme-grounds.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { contrast, hexToRgb, lerp, oklchOf, type Rgb } from '../app/shared/ui/color.ts';
import { checkCssValue } from '../app/shared/ui/sanitize.ts';

test('every built-in theme has its ground; an imported one, or none, has none', () => {
  for (const id of PACKAGE_THEMES) assert.ok(knowsGround(id), id);
  for (const id of ['mine', '', '__proto__', 'constructor', null, undefined]) {
    assert.equal(knowsGround(id as any), false, String(id));
    assert.equal(themeGround(id as any, '#2a9d8f', 'light'), null, String(id));
  }
});

test('a space with no colour, or one that isn\'t #rrggbb, takes the theme\'s default colour', () => {
  for (const id of PACKAGE_THEMES) {
    const plain = themeGround(id, null, 'light');
    for (const odd of ['', 'red', 'url(x)', '#12', 'var(--x)']) assert.deepEqual(themeGround(id, odd, 'light'), plain, `${id} ${odd}`);
  }
});

test('each ground: plain colours a theme can read, its words legible on it, light and dark apart', () => {
  for (const id of PACKAGE_THEMES) {
    for (const color of [null, '#2a9d8f', '#e63946', '#ffffff', '#000000']) {
      const light = themeGround(id, color, 'light')!, dark = themeGround(id, color, 'dark')!;
      for (const g of [light, dark]) {
        assert.match(g.color, /^#[0-9a-f]{6}$/, `${id} ${color}`);
        for (const [k, v] of Object.entries(g.vars)) assert.ok(checkCssValue(v), `${id} ${k} ${v}`);
        assert.ok(contrast(hexToRgb(g.vars['--m-fg'])!, hexToRgb(g.color)!) >= 4.5, `${id} ${color}: its words on it`);
      }
      // (A theme whose ground is a desktop in the space's color has it deep in light too.)
      const deep = contrast(hexToRgb(light.color)!, { r: 1, g: 1, b: 1 }) >= 4.5;
      assert.ok(contrast(hexToRgb(light.color)!, hexToRgb(dark.color)!) > (deep ? 1.5 : 3), `${id} ${color}: light ${light.color}, dark ${dark.color}`);
    }
  }
});

test('a space\'s card in the Library, on its theme\'s ground: the words read all over it, whatever the space\'s colour; the look\'s desktop on it where it has one', () => {
  const over = (top: string, under: Rgb): Rgb | null => {
    const m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(top);
    return m ? lerp(under, { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255 }, +m[4]) : hexToRgb(top);
  };
  const colors = [null, '#6c5ce7', '#0984e3', '#00b894', '#fdcb6e', '#e17055', '#d63031', '#e84393', '#2d3436', '#ffffff', '#000000'];
  for (const id of PACKAGE_THEMES) for (const appearance of ['light', 'dark'] as const) for (const color of colors) {
    const g = cardGround(id, color, appearance)!, ground = hexToRgb(g.color)!, fg = hexToRgb(g.vars['--m-fg'])!;
    // (Every colour painted: the opaque ones are what's under, the others over the darkest or lightest of those.)
    const painted = (g.paint ?? '').match(/#[0-9a-f]{6}|rgba\([^)]*\)/g) ?? [], solid = painted.filter((c) => c[0] === '#').map((c) => hexToRgb(c)!), under = solid.length ? solid : [ground];
    const all = [...under, ...painted.filter((c) => c[0] !== '#').flatMap((c) => under.map((u) => over(c, u)!))];
    const worst = Math.min(...all.map((c) => contrast(fg, c)));
    // (Chosen at 4.5 to 1, then written in whole steps of 255.)
    assert.ok(worst > 4.45, `${id}, ${appearance}, ${color}: ${worst.toFixed(2)} to 1`);
    const quiet = Math.min(...all.map((c) => contrast(hexToRgb(g.vars['--m-fg-2'])!, c)));
    assert.ok(quiet > 4.45, `${id}, ${appearance}, ${color}: its quieter words ${quiet.toFixed(2)} to 1`);
    assert.equal(g.dark, oklchOf(fg)[0] > 0.5);
  }
  for (const id of ['aqua', 'aero', 'omarchy', 'ubuntu', 'plasma']) assert.match(cardGround(id, '#3f7fd6', 'dark')!.paint!, /gradient/, id);
  assert.match(cardGround('pixel', '#3f7fd6', 'dark')!.paint!, /radial-gradient/, 'its dots');
  assert.equal(cardGround('someone-elses', '#3f7fd6', 'dark'), null);
});
