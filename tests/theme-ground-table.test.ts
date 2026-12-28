// The built-in themes' grounds as Margin draws them for a space of another theme sliding in (ui/theme-grounds.ts): the
// table's rules (held to what each theme draws in real engines by tests/theme/theme-grounds.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { knowsGround, themeGround } from '../app/shared/ui/theme-grounds.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { contrast, hexToRgb } from '../app/shared/ui/color.ts';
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
