// The theme store's pictures and facts of the built-in themes: every picture there, small enough, and drawn from the
// theme as it is now; the facts true of the theme's own files. (The pictures are drawn by scripts/theme-pictures.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../app/shared/ui/themes/packages.ts';
import { BUILTIN_FACTS, THEME_GROUPS, builtinFacts } from '../app/shared/ui/theme-store/catalogue.ts';
import { BUILTIN_PICTURES } from '../app/shared/ui/theme-store/pictures.ts';
import { PICTURE_MODES, PICTURE_SHOTS, pictureName } from '../app/shared/ui/theme-store/shots.ts';
import { checkManifest } from '../app/shared/ui/theme-schema.ts';
import { cardColors, PICTURES, pictureHash } from '../scripts/theme-pictures.ts';

const THEMES = new URL('../app/shared/ui/themes/', import.meta.url);
const KB = 1024;
// A card's picture, one of a theme's page, and all of one theme's together: Margin.app carries every theme's.
const LIMIT = { card: 20 * KB, page: 58 * KB, theme: 480 * KB }; // (Macintosh's, black and white points all over; most are at 300 to 360)

test('every built-in theme has every picture, light and dark, each a small WebP', () => {
  const files = new Set(readdirSync(PICTURES));
  for (const id of PACKAGE_THEMES) {
    let all = 0;
    for (const shot of PICTURE_SHOTS) for (const mode of PICTURE_MODES) {
      const name = pictureName(id, shot, mode);
      assert.ok(files.delete(name), `${name} is missing: run node scripts/theme-pictures.ts`);
      const data = readFileSync(new URL(name, PICTURES));
      assert.equal(data.toString('latin1', 0, 4) + data.toString('latin1', 8, 12), 'RIFFWEBP', name);
      assert.ok(data.length <= (shot === 'card' ? LIMIT.card : LIMIT.page), `${name}: ${data.length} bytes`);
      all += data.length;
    }
    assert.ok(all <= LIMIT.theme, `${id}: ${all} bytes of pictures`);
  }
  assert.deepEqual([...files], [], 'no picture of a theme that isn’t built in');
});

test('each theme’s pictures were drawn from the theme as it is now', () => {
  assert.deepEqual(Object.keys(BUILTIN_PICTURES), [...PACKAGE_THEMES]);
  const old = PACKAGE_THEMES.filter((id) => BUILTIN_PICTURES[id].hash !== pictureHash(id));
  assert.deepEqual(old, [], `older than their theme: run node scripts/theme-pictures.ts --only ${old.join(',')}`);
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('card colours keep readable pairs and adjust mid-tones that neither black nor white can cover', () => {
  assert.deepEqual(cardColors('#ffffff', '#102030'), { paper: '#ffffff', ink: '#102030' });
  assert.deepEqual(cardColors('#eeeeee', '#dddddd'), { paper: '#eeeeee', ink: '#000000' });
  for (const ground of ['#5a62a1', '#888888']) {
    const { paper, ink } = cardColors(ground, '#ffffff');
    const [lo, hi] = [luminance(paper), luminance(ink)].sort((a, b) => a - b);
    assert.ok((hi + 0.05) / (lo + 0.05) >= 7);
    assert.ok(Math.abs(luminance(ground) - luminance(paper)) < 0.1);
  }
});

test('a card’s back is read easily in the theme’s own two colours', () => {
  for (const id of PACKAGE_THEMES) for (const mode of PICTURE_MODES) {
    const { paper, ink } = BUILTIN_PICTURES[id][mode];
    const [light, dark] = [luminance(paper), luminance(ink)].sort((a, b) => b - a);
    const contrast = (light + 0.05) / (dark + 0.05);
    assert.ok(contrast >= 7, `${id}, ${mode}: ${contrast.toFixed(1)}`);
  }
});

test('the store’s facts are the theme’s own, and each theme is in one group', () => {
  assert.deepEqual(BUILTIN_FACTS.map((f) => f.id), [...PACKAGE_THEMES]);
  assert.deepEqual(THEME_GROUPS.flatMap((g) => [...g.themes]).sort(), [...PACKAGE_THEMES].sort());
  assert.equal(builtinFacts('toString'), null);
  const taglines = new Set<string>();
  for (const id of PACKAGE_THEMES) {
    const f = builtinFacts(id)!;
    const dir = new URL(`${id}/`, THEMES);
    const { manifest, errors } = checkManifest(readFileSync(new URL('theme.json', dir), 'utf8'), { files: listed(dir) });
    assert.deepEqual(errors, [], id);
    assert.deepEqual([f.name, f.tagline, f.description, f.author, f.version], [(PACKAGE_THEME_NAMES as Record<string, string>)[id], manifest!.tagline, manifest!.description, manifest!.author, manifest!.version], id);
    // (Short enough for the card: its line under the picture, its description on the back.)
    assert.ok(f.tagline && f.tagline.length <= 44 && !/[.!]$/.test(f.tagline), `${id}: “${f.tagline}”`);
    assert.ok(f.description.length >= 60 && f.description.length <= 200, `${id}: ${f.description.length} characters`);
    assert.ok(!taglines.has(f.tagline), `${id}: a tagline of its own`);
    taglines.add(f.tagline);
    // Its icons and letters are named as the licences beside them say.
    // (LICENSE-Margin.txt: drawn for it.)
    const drawn = !existsSync(new URL('icons/', dir)) || existsSync(new URL('icons/LICENSE-Margin.txt', dir));
    assert.equal(f.icons === 'Drawn for it', drawn, `${id}: ${f.icons}`);
    assert.equal(f.letters === 'Your system’s', !existsSync(new URL('fonts/', dir)), `${id}: ${f.letters}`);
    assert.doesNotMatch(`${f.icons} ${f.letters}`, /[a-z][A-Z]{1}[a-z]+[A-Z]/, `${id}: a licence file’s name read as words`);
  }
});

function listed(dir: URL, at = ''): string[] {
  return readdirSync(new URL(at || '.', dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listed(dir, `${at}${e.name}/`) : [`${at}${e.name}`]));
}
