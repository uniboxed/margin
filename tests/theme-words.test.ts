// A theme out of ten words (ui/theme-words.ts), and the ways on from there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { colorsIn, fromWords, nameSaid, quieter, warmer, wordsLine, wordsOf } from '../app/shared/ui/theme-words.ts';
import { anotherOne, READY_LOOKS, readyFor, readyTheme } from '../app/shared/ui/ready-looks.ts';
import { readyIn, themeRecipes } from '../scripts/theme-recipes.ts';
import { madeValues } from '../app/shared/ui/theme-made.ts';

const TEN = { name: 'Rain Day', ground: 'slate', accent: 'honey', light: 'auto', font: 'serif', corners: 'round', room: 'roomy', pattern: 'rain', tabs: 'plain', scene: 'a lamp in a window' };

test('ten words, and what isn\'t on the lists is as if it hadn\'t been said', () => {
  const { name, values } = fromWords(TEN);
  assert.equal(name, 'Rain Day');
  assert.deepEqual([values.ground, values.accent, values.font, values.pattern], ['slate', 'honey', 'serif', 'rain']);
  const odd = fromWords({ name: '', ground: 'the sea', accent: 'javascript:', font: 'Comic Sans', corners: 'very', room: 'huge', pattern: 'url(x)', tabs: '__proto__' } as never).values;
  for (const k of ['font', 'pattern', 'tabs']) assert.equal(odd[k], undefined, k);
  assert.ok(odd.ground && odd.accent);
});

test('a color that was wished for is the one that\'s used', () => {
  assert.equal(fromWords(TEN, 'something in teal').values.ground, 'teal');
  assert.deepEqual([fromWords(TEN, 'navy with cherry').values.ground, fromWords(TEN, 'navy with cherry').values.accent], ['navy', 'cherry']);
  assert.equal(fromWords({ ...TEN, accent: 'teal' }, 'teal buttons').values.ground, 'slate', 'the ten have it already');
  assert.equal(fromWords(TEN, 'walls like #1F4D35').values.ground, '#1f4d35');
  assert.deepEqual(colorsIn('dark green, not green: hot pink'), ['forest', 'green', 'hot pink']);
});

test('what doesn\'t go together isn\'t put together', () => {
  assert.equal(fromWords({ ...TEN, font: 'pixel' }).values.corners, 'square');
  assert.equal(fromWords({ ...TEN, tabs: 'cassettes', pattern: 'gingham' }).values.patternStrength, 'faint');
  for (const l of READY_LOOKS) {
    const { values: v } = readyTheme(l);
    if (v.feel === 'neon') assert.equal(v.light, 'dark', l.name);
    if (v.nameFont === 'script') assert.notEqual(v.nameCase, 'capitals', l.name);
  }
});

test('a name nobody owns, of letters', () => {
  assert.equal(nameSaid('  Grandma’s   <b>Kitchen</b>! '), 'Grandma\'s b Kitchen b');
  assert.equal(nameSaid('Windows XP'), null);
  assert.equal(nameSaid('!!!'), null);
  assert.ok(fromWords({ ...TEN, name: 'Disney Castle' }).name.length > 3);
});

test('a theme as a line of words comes back as the same theme', () => {
  for (const l of READY_LOOKS) {
    const again = wordsOf(wordsLine(l.words))!;
    assert.deepEqual(fromWords({ ...again, scene: l.looks }), readyTheme(l), l.name);
  }
  const said = { ...TEN, foot: 'lights', favorites: 'drops', front: 'glow' }, line = wordsLine(said);
  assert.match(line, /, lights at the bottom, drops for favorites, glow in front$/);
  assert.deepEqual(fromWords({ ...wordsOf(line)!, scene: said.scene }), fromWords(said));
  assert.equal(wordsLine({ ...TEN, foot: 'any', favorites: 'any', front: 'any' }), wordsLine(TEN));
  assert.equal(wordsOf('hello: how are you, my friend'), null);
  assert.equal(wordsOf('no colon here'), null);
});

test('a ready look wears the two colors it says, whatever its name; ice cream is no color', () => {
  for (const l of READY_LOOKS) assert.deepEqual([readyTheme(l).values.ground, readyTheme(l).values.accent], [l.words.ground, l.words.accent], l.name);
  const van = READY_LOOKS.find((l) => l.name === 'Ice Cream Van')!, made = fromWords(van.words, 'an ice cream van').values;
  assert.deepEqual([made.ground, made.accent], [van.words.ground, van.words.accent]);
  assert.equal(fromWords(van.words, 'an ice cream van, in lilac').values.ground, 'lilac');
});

test('what people say finds the look that\'s ready for it', () => {
  const first = (wish: string) => readyFor(wish)[0]?.name;
  assert.equal(first('a cozy kitchen'), 'Sunday Kitchen');
  assert.equal(first('make it like an old library with green lamps'), 'Reading Room');
  assert.equal(first('under the stars'), 'Under the Stars');
  assert.deepEqual(readyFor('qwertz'), []);
});

test('Quieter, Warmer and Another One: each is another theme, and Another One keeps the wall and the light', () => {
  for (const l of READY_LOOKS) {
    const v = readyTheme(l).values, put = (change: Record<string, unknown>) => { const out: Record<string, unknown> = { ...v }; for (const [k, x] of Object.entries(change)) if (x === null) delete out[k]; else out[k] = x; return out; };
    const quiet = put(quieter(v)), warm = put(warmer(v)), other = put(anotherOne(v, l.for[0], [l.name]).change);
    assert.equal(quiet.strength, Number(v.strength ?? 0) - 1, l.name);
    assert.equal(warm.warmth, Number(v.warmth ?? 0) + 1, l.name);
    assert.deepEqual([other.ground, other.light], [v.ground, v.light], l.name);
    assert.notDeepEqual([other.tabs, other.font, other.pattern], [v.tabs, v.font, v.pattern], l.name);
  }
  // (Four of them in a row are four others.)
  const v = readyTheme(READY_LOOKS[0]).values, seen: string[] = [READY_LOOKS[0].name];
  for (let i = 0; i < 4; i++) { const { from } = anotherOne(v, 'kitchen', seen); assert.ok(!seen.includes(from)); seen.push(from); }
  assert.deepEqual(madeValues(null), {});
});

test('a short or incomplete answer still gives a name, readable colors and a whole look', () => {
  const { name, values } = fromWords({ pattern: 'rain' }, 'a rainy evening with amber buttons');
  assert.ok(name && values.ground);
  assert.deepEqual([values.accent, values.foot, values.favorites, values.front], ['honey', 'lights', 'drops', 'glow']);
  assert.doesNotThrow(() => fromWords({ ground: 42, accent: null, scene: [], name: {}, tabs: {} } as never));
  assert.equal(fromWords({ ...TEN, accent: 'gray', scene: 'a bright cherry lamp' }).values.accent, 'cherry');
});

test('what a color is for matters more than where it came in the sentence', () => {
  const pair = (wish: string) => { const { ground, accent } = fromWords(TEN, wish).values; return [ground, accent]; };
  assert.deepEqual(pair('teal buttons'), ['slate', 'teal']);
  assert.deepEqual(pair('navy and honey'), ['navy', 'honey']);
  assert.deepEqual(pair('an accent of rose on a cream background'), ['cream', 'rose']);
  assert.deepEqual(pair('cherry on ivory'), ['ivory', 'cherry']);
  assert.deepEqual(pair('a dark green wall, with the buttons in #FFAAB0'), ['forest', '#ffaab0']);
  assert.deepEqual(pair('a library, brass and gold, with buttons #B0122F and a background of #1F4D35'), ['#1f4d35', '#b0122f']);
  assert.deepEqual(pair('cream background, no blue, use teal accents'), ['cream', 'teal']);
  assert.deepEqual(pair('no red, no green'), ['slate', 'honey']);
  assert.deepEqual(pair('the buttons in teal, the background in slate'), ['slate', 'teal']);
});

test('the chat gets the complete ready looks and the fields that go with a single word', () => {
  const { ready, defaults, colors } = themeRecipes();
  assert.equal(colors['dark green'], '#1f4d35');
  assert.equal(colors.teal, '#0f8584');
  assert.deepEqual(ready.map(({ name, values }) => ({ name, values })), READY_LOOKS.map(readyTheme));
  assert.deepEqual(defaults['pattern.rain'], { feel: 'glass', icons: 'thin', favorites: 'drops', front: 'glow', foot: 'lights' });
  assert.equal(defaults['tabs.books'].feel, 'wood');
  assert.equal(defaults['rows.roomy'].gap, 13);
  assert.equal(defaults['rows.compact'].gap, 6);
  assert.equal(defaults['font.pixel'].shadow, 'none');
});

test('the drawing checks both appearances even for a look that prefers dark', () => {
  const rainy = READY_LOOKS.find((l) => l.name === 'Rainy Evening')!;
  assert.equal(readyIn(rainy, 'dark').marginScheme, 'dark');
  assert.equal(readyIn(rainy, 'light').marginScheme, undefined);
});
