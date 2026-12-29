// Nothing OS's own face and its icons, from their drawings: node scripts/dots-drawings.ts
// The letters are app/shared/ui/themes/dots/fonts/margin-dots.txt (five dots by seven, as a small display's), the icons
// dots/icons/icons.txt (nine by nine). Letters with accents are put together here. In the face a dot has 100 units and the em
// is ten of them, so at 20, 30 or 40 px a dot is 2, 3 or 4 of them: it falls on the dots a theme draws behind it, and is never
// blurred. A letter is one round dot, set as often as it's needed. Written as WOFF 2 with no transform: Node's Brotli is enough.
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';

const DIR = new URL('../app/shared/ui/themes/dots/', import.meta.url);
const UNIT = 100, EM = 1000, ASCENT = 900, DESCENT = 200, BASE = 7, RADIUS = 43;
type Dot = string; // "x,y", y down from the capitals' top
type Glyph = { wide: number, ink: Set<Dot> };
const at = (x: number, y: number): Dot => `${x},${y}`;
const xy = (s: Dot) => s.split(',').map(Number) as [number, number];
const draw = (rows: string) => rows.split('/').flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [at(x, y)] : [])));
const moved = (ink: Iterable<Dot>, dx: number, dy = 0) => [...ink].map((s) => { const [x, y] = xy(s); return at(x + dx, y + dy); });

// ---- the letters ----------------------------------------------------------------------------------------------------

const g = new Map<string, Glyph>();
for (const line of readFileSync(new URL('fonts/margin-dots.txt', DIR), 'utf8').split('\n').slice(1)) {
  if (!line.trim()) continue;
  const letter = [...line][0], [top, drawn] = line.slice(letter.length + 1).split(' '), rows = drawn.split('/');
  if (rows.some((r) => r.length !== rows[0].length || /[^.#]/.test(r))) throw new Error(`${letter} isn't one block of dots`);
  g.set(letter, { wide: rows[0].length, ink: new Set(moved(draw(drawn), 0, Number(top))) });
}
// Accents by rows, over the letters they go on.
const MARKS: [string, string, string][] = [
  ['..#/.#.', 'aeiouyAEIOUYcnszlrCNSZLR', 'áéíóúýÁÉÍÓÚÝćńśźĺŕĆŃŚŹĹŔ'], ['#../.#.', 'aeiouAEIOU', 'àèìòùÀÈÌÒÙ'],
  ['.#./#.#', 'aeiouAEIOUcghjswyCGHJSWY', 'âêîôûÂÊÎÔÛĉĝĥĵŝŵŷĈĜĤĴŜŴŶ'], ['#.#', 'aeiouyAEIOUY', 'äëïöüÿÄËÏÖÜŸ'],
  ['.#.#/#.#.', 'anoiuANOIU', 'ãñõĩũÃÑÕĨŨ'], ['.#./#.#/.#.', 'aAuU', 'åÅůŮ'], ['#.#/.#.', 'cszrenCSZRENDT', 'čšžřěňČŠŽŘĚŇĎŤ'],
  ['###', 'aeiouAEIOU', 'āēīōūĀĒĪŌŪ'], ['#.#/.#.', 'aguAGU', 'ăğŭĂĞŬ'], ['#', 'zecgZECGI', 'żėċġŻĖĊĠİ'], ['.#.#/#.#.', 'ouOU', 'őűŐŰ'],
];
const dotless = (ink: Set<Dot>) => new Set([...ink].filter((s) => xy(s)[1] >= 2));
for (const [rows, plain, made] of MARKS) {
  const high = rows.split('/').length, broad = rows.split('/')[0].length;
  [...plain].forEach((letter, i) => {
    const { wide, ink } = g.get(letter)!, body = letter === 'i' || letter === 'j' ? dotless(ink) : ink;
    // (Over a tall small letter the accent starts where it does over a capital.)
    const small = letter === letter.toLowerCase() && !'hl'.includes(letter), width = Math.max(wide, broad);
    g.set([...made][i], { wide: width, ink: new Set([...moved(body, (width - wide) >> 1), ...moved(draw(rows), (width - broad) >> 1, (small ? 1 : -1) - high)]) });
  });
}
const below = (letters: string, made: string, dx: number, rows: string) => [...letters].forEach((letter, i) => {
  const { wide, ink } = g.get(letter)!;
  g.set([...made][i], { wide, ink: new Set([...ink, ...moved(draw(rows), Math.max(0, dx < 0 ? wide + dx : dx), BASE)]) });
});
below('cCsS', 'çÇşŞ', 1, '.#/#.'); below('sStTklnKLN', 'șȘțȚķļņĶĻŅ', 1, '../.#/#.'.slice(3)); below('aAeEiIuU', 'ąĄęĘįĮųŲ', -2, '#./.#');
for (const [a, b] of ['dď', 'tť', 'lľ', 'LĽ'].map((p) => [...p])) { const { wide, ink } = g.get(a)!; g.set(b, { wide: wide + 2, ink: new Set([...ink, ...moved(draw('#/#'), wide + 1)]) }); }
const slash = (letter: string, made: string, top: number) => { const { wide, ink } = g.get(letter)!; g.set(made, { wide, ink: new Set([...ink, ...Array.from({ length: wide }, (_, x) => at(x, 6 - Math.round(x * (6 - top) / (wide - 1))))]) }); };
slash('o', 'ø', 2); slash('O', 'Ø', 0);
const joined = (a: string, b: string, made: string) => { const one = g.get(a)!, two = g.get(b)!, by = one.wide - 1; g.set(made, { wide: by + two.wide, ink: new Set([...one.ink, ...moved(two.ink, by)]) }); };
joined('a', 'e', 'æ'); joined('A', 'E', 'Æ'); joined('o', 'e', 'œ'); joined('O', 'E', 'Œ');
g.set('ı', { wide: 1, ink: dotless(g.get('i')!.ink) });
const more = (letter: string, made: string, dots: [number, number][], dx = 0) => { const { wide, ink } = g.get(letter)!; g.set(made, { wide: wide + dx, ink: new Set([...moved(ink, dx), ...dots.map(([x, y]) => at(x, y))]) }); };
more('d', 'đ', [[2, 1], [3, 1]]); more('D', 'Đ', [[0, 3], [1, 3], [2, 3], [3, 3]], 1); more('D', 'Ð', [[0, 3], [1, 3], [2, 3], [3, 3]], 1);
more('l', 'ł', [[0, 4], [2, 2]], 1); more('L', 'Ł', [[0, 4], [2, 2], [3, 1]], 1); more('o', 'ð', [[1, 0], [3, 0], [2, 1], [4, 3]]);
g.set('þ', { wide: 5, ink: new Set(draw('#..../#..../####./#...#/#...#/#...#/####./#..../#....')) });
g.set('Þ', { wide: 5, ink: new Set(draw('#..../####./#...#/#...#/####./#..../#....')) });
for (const [a, b] of [['?', '¿'], ['!', '¡']]) { const { wide, ink } = g.get(a)!; g.set(b, { wide, ink: new Set([...ink].map((s) => { const [x, y] = xy(s); return at(wide - 1 - x, 8 - y); })) }); }
g.set(' ', { wide: 3, ink: new Set() });
g.set('\u00a0', { wide: 3, ink: new Set() });

// ---- the face -------------------------------------------------------------------------------------------------------

const u16 = (...n: number[]) => Buffer.concat(n.map((v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; }));
const u32 = (...n: number[]) => Buffer.concat(n.map((v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }));
const padded = (b: Buffer) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
/** The one dot: eight points on the circle and the eight that bend the line between them. */
function round(): Buffer {
  const points = Array.from({ length: 16 }, (_, i) => { const a = -i * Math.PI / 8, r = i % 2 ? RADIUS / Math.cos(Math.PI / 8) : RADIUS; return [Math.round(50 + r * Math.cos(a)), Math.round(50 + r * Math.sin(a))]; });
  const steps = (v: number[]) => u16(...v.map((n, i) => n - (i ? v[i - 1] : 0)));
  return padded(Buffer.concat([u16(1, 50 - RADIUS, 50 - RADIUS, 50 + RADIUS, 50 + RADIUS), u16(15), u16(0), Buffer.from(points.map((_, i) => (i % 2 ? 0 : 1))), steps(points.map((p) => p[0])), steps(points.map((p) => p[1]))]));
}
/** A letter: the dot, at each of its places. */
function letter(ink: Set<Dot>): Buffer {
  if (!ink.size) return Buffer.alloc(0);
  const spots = [...ink].map(xy), xs = spots.map((p) => p[0] * UNIT), ys = spots.map((p) => (BASE - 1 - p[1]) * UNIT), lo = 50 - RADIUS, hi = 50 + RADIUS;
  // (0x0003: the place in words, as x and y; 0x0020: one more after this.)
  return padded(Buffer.concat([u16(-1, Math.min(...xs) + lo, Math.min(...ys) + lo, Math.max(...xs) + hi, Math.max(...ys) + hi), ...xs.map((x, i) => u16(0x0003 | (i < xs.length - 1 ? 0x0020 : 0), 1, x, ys[i]))]));
}
const letters = [...g.keys()].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);
const missing: Glyph = { wide: 5, ink: new Set(draw('#####/#...#/#...#/#...#/#...#/#...#/#####')) };
// (Glyph 0 is what's missing, 1 the dot itself, then the letters.)
const all: (Glyph | null)[] = [missing, null, ...letters.map((l) => g.get(l)!)], shapes = all.map((a) => (a ? letter(a.ink) : round()));
const loca = shapes.reduce((o, s) => [...o, o.at(-1)! + s.length], [0]), advance = Math.max(...all.map((a) => ((a?.wide ?? 0) + 1) * UNIT));
const runs: [number, number, number][] = [];
letters.forEach((l, i) => { const c = l.codePointAt(0)!, last = runs.at(-1); if (last && last[1] === c - 1) last[1] = c; else runs.push([c, c, i + 2]); });
runs.push([0xffff, 0xffff, 0]);
const n = runs.length, two = 2 ** Math.floor(Math.log2(n));
const segments = Buffer.concat([u16(4, 16 + 8 * n, 0, 2 * n, 2 * two, Math.log2(two), 2 * n - 2 * two), u16(...runs.map((r) => r[1])), u16(0), u16(...runs.map((r) => r[0])), u16(...runs.map((r) => (r[0] === 0xffff ? 1 : r[2] - r[0]))), u16(...runs.map(() => 0))]);
const family = 'Margin Dots';
const names: [number, string][] = [[0, 'Drawn for Margin; CC0 1.0'], [1, family], [2, 'Regular'], [3, `${family} 1.0`], [4, family], [5, 'Version 1.0'], [6, family.replaceAll(' ', '')], [13, 'CC0 1.0'], [14, 'https://creativecommons.org/publicdomain/zero/1.0/']];
const said = names.map(([, s]) => Buffer.from(s, 'utf16le').swap16());
let told = 0;
const tables: Record<string, Buffer> = {
  'OS/2': Buffer.concat([u16(4, 560, 400, 5, 0, 600, 600, 0, 100, 600, 600, 0, 400, 50, 300, 0), Buffer.alloc(10), u32(3, 0, 0, 0), Buffer.from('NONE'), u16(0x40, 32, 0xffff, ASCENT, -DESCENT, 0, ASCENT, DESCENT), u32(1, 0), u16(500, 700, 0, 32, 0)]),
  cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), segments]),
  glyf: Buffer.concat(shapes),
  head: Buffer.concat([u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(0b1011, EM), Buffer.alloc(16), u16(0, -DESCENT, 1100, 1100, 0, 10, 2, 1, 0)]),
  hhea: Buffer.concat([u32(0x10000), u16(ASCENT, -DESCENT, 0, advance, 0, 0, 1100, 1, 0, 0, 0, 0, 0, 0, 0, all.length)]),
  hmtx: Buffer.concat(all.map((a) => u16(((a?.wide ?? 0) + 1) * UNIT, a?.ink.size ? Math.min(...[...a.ink].map((s) => xy(s)[0])) * UNIT + 50 - RADIUS : a ? 0 : 50 - RADIUS))),
  loca: u32(...loca),
  maxp: Buffer.concat([u32(0x10000), u16(all.length, 16, 1, 16 * Math.max(...all.map((a) => a?.ink.size ?? 0)), Math.max(...all.map((a) => a?.ink.size ?? 0)), 2, 0, 0, 0, 0, 0, 0, Math.max(...all.map((a) => a?.ink.size ?? 0)), 1)]),
  name: Buffer.concat([u16(0, names.length, 6 + 12 * names.length), ...names.map(([id], i) => { const r = u16(3, 1, 0x409, id, said[i].length, told); told += said[i].length; return r; }), ...said]),
  post: Buffer.concat([u32(0x30000, 0), u16(-100, 86), u32(0, 0, 0, 0, 0)]),
};
const tags = Object.keys(tables).sort(), sum = (b: Buffer) => { let s = 0; const p = padded(b); for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s; };
const pow = 2 ** Math.floor(Math.log2(tags.length)), start = u32(0x10000), sizes = u16(tags.length, pow * 16, Math.log2(pow), tags.length * 16 - pow * 16);
let offset = 12 + 16 * tags.length;
const directory = Buffer.concat(tags.map((t) => { const d = Buffer.concat([Buffer.from(t), u32(sum(tables[t]), offset, tables[t].length)]); offset += padded(tables[t]).length; return d; }));
tables.head.writeUInt32BE((0xb1b0afba - sum(Buffer.concat([start, sizes, directory, ...tags.map((t) => padded(tables[t]))]))) >>> 0, 8);
// WOFF 2: a table by its number in the format's own list (flags' top bits 3: glyf and loca as they are), their bytes in one Brotli stream.
const known = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];
const base128 = (v: number) => { const out = [v & 127]; for (let r = v >>> 7; r; r >>>= 7) out.unshift((r & 127) | 128); return Buffer.from(out); };
const list = Buffer.concat(tags.map((t) => Buffer.concat([Buffer.from([known.indexOf(t) | (t === 'glyf' || t === 'loca' ? 0xc0 : 0)]), base128(tables[t].length)])));
const stream = brotliCompressSync(Buffer.concat(tags.map((t) => tables[t])), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT } });
const body = padded(Buffer.concat([list, stream]));
const out = Buffer.concat([Buffer.from('wOF2'), u32(0x10000, 48 + body.length), u16(tags.length, 0), u32(offset, stream.length), u16(1, 0), u32(0, 0, 0, 0, 0), body]);
writeFileSync(new URL('fonts/margin-dots.woff2', DIR), out);

// ---- the icons ------------------------------------------------------------------------------------------------------

const icons = readFileSync(new URL('icons/icons.txt', DIR), 'utf8').split('\n').slice(1).filter(Boolean).map((line) => {
  const [name, drawn] = line.split(' '), rows = drawn.split('/');
  if (rows.length !== 9 || rows.some((r) => !/^[.#O]{9}$/.test(r))) throw new Error(`${name} isn't nine dots by nine`);
  // (A run of dots is a line of round dashes 2 apart.)
  const runs = rows.flatMap((r, y) => [...r.matchAll(/#+/g)].map((m) => `M${m.index * 2 + 1} ${y * 2 + 1}h${m[0].length * 2 - 2 ? `${m[0].length * 2 - 2}.01` : '.01'}`)).join('');
  const big = rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === 'O' ? [`M${x * 2 + 1} ${y * 2 + 1}h.01`] : []))).join('');
  return `<g id="${name}">${runs && `<path stroke-width="1.76" stroke-linecap="round" stroke-dasharray=".01 1.99" d="${runs}"/>`}${big && `<path stroke-width="3.2" stroke-linecap="round" d="${big}"/>`}</g>`;
});
writeFileSync(new URL('icons/icons.svg', DIR), `<!-- Drawn for Margin, dot by dot: icons.txt, made into this by scripts/dots-drawings.ts. One icon a line, by Margin's names for them (scripts/build.ts withIcons). -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18">
${icons.join('\n')}
</svg>
`);
console.log(`margin-dots.woff2: ${letters.length} letters, ${out.length} bytes; icons.svg: ${icons.length} icons`);
