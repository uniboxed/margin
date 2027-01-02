// A row with no icon has its site's letter, white on a color of the site's own (extension/shared/view.ts): whatever the
// site, the letter reads on it (4.5:1), and the color is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { letterAvatar } from '../extension/shared/view.ts';

test('a letter reads on every color a site can have', () => {
  const colors = new Set(Array.from({ length: 3000 }, (_, i) => letterAvatar(`site-${i}.example`).color));
  assert.ok(colors.size > 300, `${colors.size} colors`);
  for (const color of colors) {
    const [h, s, l] = color.match(/[\d.]+/g)!.map(Number);
    const at = (n: number) => { const k = (n + h / 30) % 12, v = l / 100 - (s / 100) * Math.min(l, 100 - l) / 100 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const ratio = 1.05 / (0.05 + 0.2126 * at(0) + 0.7152 * at(8) + 0.0722 * at(4));
    assert.ok(ratio >= 4.5, `${color}: ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(letterAvatar('nofav.example'), letterAvatar('nofav.example'));
});
