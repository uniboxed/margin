// The two bitmap faces of the Mac OS 9 theme, from their drawings: node scripts/platinum-fonts.ts
// The drawings are app/shared/ui/themes/platinum/fonts/platinum-system.txt and platinum-views.txt: a letter a line, `letter top rows`,
// a `#` a square, the first row `top` squares under the capitals' top. Letters with accents are put together here. A square is
// 100 units and the em 12 squares, so at 12 px (or 24) every one of them is a whole point. Written as WOFF 2 with no transform:
// nothing but Node's own Brotli is needed.
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';

const DIR = new URL('../app/shared/ui/themes/platinum/fonts/', import.meta.url);
const UNIT = 100, EM = 1200, ASCENT = 1100, DESCENT = 300, BASE = 9;
type Square = string; // "x,y", y down from the capitals' top
type Glyph = { wide: number, ink: Set<Square> };
const at = (x: number, y: number): Square => `${x},${y}`;
const xy = (s: Square) => s.split(',').map(Number) as [number, number];

// Accents by rows, over the letter: the bold face's, the light one's.
const MARKS: Record<string, [string, string, string, string]> = {
  acute: ['..##/.##.', '..#/.#.', 'aeiouyAEIOUYcnszlrCNSZLR', 'áéíóúýÁÉÍÓÚÝćńśźĺŕĆŃŚŹĹŔ'],
  grave: ['##../.##.', '#../.#.', 'aeiouAEIOU', 'àèìòùÀÈÌÒÙ'],
  circumflex: ['.##./#..#', '.#./#.#', 'aeiouAEIOUcghjswyCGHJSWY', 'âêîôûÂÊÎÔÛĉĝĥĵŝŵŷĈĜĤĴŜŴŶ'],
  dots: ['##.##', '#.#', 'aeiouyAEIOUY', 'äëïöüÿÄËÏÖÜŸ'],
  tilde: ['.##.#/#.##.', '.#.#/#.#.', 'anoiuANOIU', 'ãñõĩũÃÑÕĨŨ'],
  ring: ['.##./.##.', '.#./#.#/.#.', 'aAuU', 'åÅůŮ'],
  caron: ['#..#/.##.', '#.#/.#.', 'cszrenCSZRENDT', 'čšžřěňČŠŽŘĚŇĎŤ'],
  macron: ['####', '###', 'aeiouAEIOU', 'āēīōūĀĒĪŌŪ'],
  breve: ['#..#/.##.', '#.#/.#.', 'aguAGU', 'ăğŭĂĞŬ'],
  dot: ['##', '#', 'zecgZECGI', 'żėċġŻĖĊĠİ'],
  hungarian: ['.##.##/##.##.', '.#.#/#.#.', 'ouOU', 'őűŐŰ'],
};

function drawings(file: string): Map<string, Glyph> {
  const glyphs = new Map<string, Glyph>();
  for (const line of readFileSync(new URL(file, DIR), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('# P')) continue;
    const [letter, top, drawn] = [line[0], ...line.slice(2).split(' ')];
    const rows = drawn.split('/');
    if (rows.some((r) => r.length !== rows[0].length || /[^.#]/.test(r))) throw new Error(`${file}: ${letter} isn't one block of squares`);
    glyphs.set(letter, { wide: rows[0].length, ink: new Set(rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [at(x, y + Number(top))] : [])))) });
  }
  return glyphs;
}
const moved = (ink: Iterable<Square>, dx: number, dy = 0) => [...ink].map((s) => { const [x, y] = xy(s); return at(x + dx, y + dy); });

/** The letters with accents and the few made of others, added to the drawn ones. */
function composed(g: Map<string, Glyph>, bold: boolean): void {
  const draw = (rows: string) => rows.split('/').flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [at(x, y)] : [])));
  const dotless = (ink: Set<Square>) => new Set([...ink].filter((s) => xy(s)[1] >= 2));
  for (const [heavy, light, plain, made] of Object.values(MARKS)) {
    const rows = bold ? heavy : light, high = rows.split('/').length, broad = rows.split('/')[0].length;
    [...plain].forEach((letter, i) => {
      const { wide, ink } = g.get(letter)!, body = letter === 'i' || letter === 'j' ? dotless(ink) : ink;
      // (Over a tall small letter the accent starts where it does over a capital.)
      const small = letter === letter.toLowerCase() && !'hl'.includes(letter), width = Math.max(wide, broad);
      g.set([...made][i], { wide: width, ink: new Set([...moved(body, (width - wide) >> 1), ...moved(draw(rows), (width - broad) >> 1, (small ? 1 : -1) - high)]) });
    });
  }
  const thick = bold ? 1 : 0, below = (letter: string, made: string, dx: number, rows: string) => {
    const { wide, ink } = g.get(letter)!;
    g.set(made, { wide, ink: new Set([...ink, ...moved(draw(rows), dx < 0 ? wide + dx : dx, BASE)]) });
  };
  for (const [a, b] of [['c', 'ç'], ['C', 'Ç'], ['s', 'ş'], ['S', 'Ş']]) below(a, b, (g.get(a)!.wide >> 1) - 1, bold ? '.##/##.' : '.#/#.');
  for (const [a, b] of [['s', 'ș'], ['S', 'Ș'], ['t', 'ț'], ['T', 'Ț'], ['k', 'ķ'], ['l', 'ļ'], ['n', 'ņ'], ['K', 'Ķ'], ['L', 'Ļ'], ['N', 'Ņ']]) below(a, b, Math.max(0, (g.get(a)!.wide >> 1) - 1), bold ? '../##/#.' : './#');
  for (const [a, b] of [['a', 'ą'], ['A', 'Ą'], ['e', 'ę'], ['E', 'Ę'], ['i', 'į'], ['I', 'Į'], ['u', 'ų'], ['U', 'Ų']]) below(a, b, g.get(a)!.wide > 3 ? -3 : 0, bold ? '##./.##' : '#./.#');
  for (const [a, b] of [['d', 'ď'], ['t', 'ť'], ['l', 'ľ'], ['L', 'Ľ']]) { const { wide, ink } = g.get(a)!, w = bold ? 2 : 1; g.set(b, { wide: wide + 1 + w, ink: new Set([...ink, ...moved(draw(bold ? '##/.#' : '#/#'), wide + 1)]) }); }
  const slash = (letter: string, made: string, top: number) => { const { wide, ink } = g.get(letter)!; g.set(made, { wide, ink: new Set([...ink, ...Array.from({ length: wide }, (_, x) => at(x, 8 - Math.round(x * (8 - top) / Math.max(1, wide - 1))))]) }); };
  slash('o', 'ø', 2); slash('O', 'Ø', 0);
  const joined = (a: string, b: string, made: string) => { const one = g.get(a)!, two = g.get(b)!, by = one.wide - 1 - thick; g.set(made, { wide: by + two.wide, ink: new Set([...one.ink, ...moved(two.ink, by)]) }); };
  joined('a', 'e', 'æ'); joined('A', 'E', 'Æ'); joined('o', 'e', 'œ'); joined('O', 'E', 'Œ');
  g.set('ı', { wide: g.get('i')!.wide, ink: dotless(g.get('i')!.ink) });
  const barred = (letter: string, made: string, y: number, from: number, to: number) => { const { wide, ink } = g.get(letter)!, dx = Math.max(0, -from); g.set(made, { wide: Math.max(wide, to + 1) + dx, ink: new Set([...moved(ink, dx), ...Array.from({ length: to - from + 1 }, (_, i) => at(from + i + dx, y))]) }); };
  const last = (letter: string) => g.get(letter)!.wide - 1;
  barred('d', 'đ', 1, last('d') - 2 - thick, last('d') + 1); barred('D', 'Đ', 4, -1, 2 + thick); barred('D', 'Ð', 4, -1, 2 + thick);
  for (const [a, b, y] of [['l', 'ł', 4], ['L', 'Ł', 4]] as const) { const { wide, ink } = g.get(a)!; g.set(b, { wide: wide + 1, ink: new Set([...moved(ink, 1), at(0, y + 1), at(1, y), at(1 + thick, y), at(2 + thick, y - 1)]) }); }
  const ess = bold ? '.####./##..##/##..##/##.##./##.##./##..##/##..##/##..##/##.##.' : '.###../#...#./#...#./#..#../#..#../#...#./#....#/#....#/#.###.';
  g.set('ß', { wide: 6, ink: new Set(draw(ess)) });
  for (const [a, b] of [['?', '¿'], ['!', '¡']]) { const { wide, ink } = g.get(a)!; g.set(b, { wide, ink: new Set([...ink].map((s) => { const [x, y] = xy(s); return at(wide - 1 - x, 10 - y); })) }); }
  g.set(' ', { wide: 3, ink: new Set() });
  g.set('\u00a0', { wide: 3, ink: new Set() });
}

/** The outline of its squares: closed loops, corners only, the ink at one side. */
function outline(ink: Set<Square>): [number, number][][] {
  type Point = [number, number];
  const key = (p: Point) => p.join(), from = new Map<string, Point[]>(), points = new Map<string, Point>();
  const edge = (a: Point, b: Point) => { points.set(key(a), a); from.set(key(a), [...(from.get(key(a)) ?? []), b]); };
  for (const s of ink) {
    const [x, y] = xy(s), up = BASE - y; // (y up: this square is x..x+1 by up-1..up)
    if (!ink.has(at(x, y - 1))) edge([x, up], [x + 1, up]);
    if (!ink.has(at(x + 1, y))) edge([x + 1, up], [x + 1, up - 1]);
    if (!ink.has(at(x, y + 1))) edge([x + 1, up - 1], [x, up - 1]);
    if (!ink.has(at(x - 1, y))) edge([x, up - 1], [x, up]);
  }
  const loops: Point[][] = [];
  while (from.size) {
    const start = points.get(from.keys().next().value!)!, loop: Point[] = [start];
    for (let before: Point | null = null; ;) {
      const here = loop.at(-1)!, next = from.get(key(here))!;
      // (Two loops touch at a corner: the right turn, so they stay two.)
      if (next.length > 1 && before) { const [dx, dy] = [here[0] - before[0], here[1] - before[1]]; next.sort((n) => (n[0] - here[0] === dy && n[1] - here[1] === -dx ? -1 : 1)); }
      const to = next.shift()!;
      if (!next.length) from.delete(key(here));
      if (key(to) === key(start)) break;
      before = here;
      loop.push(to);
    }
    const n = loop.length;
    loops.push(loop.filter((p, i) => { const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n]; return p[0] - a[0] !== b[0] - p[0] || p[1] - a[1] !== b[1] - p[1]; }));
  }
  return loops;
}

const u16 = (...n: number[]) => Buffer.concat(n.map((v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; }));
const u32 = (...n: number[]) => Buffer.concat(n.map((v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }));
const padded = (b: Buffer) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
function shape(ink: Set<Square>): Buffer {
  if (!ink.size) return Buffer.alloc(0);
  const loops = outline(ink), points = loops.flat(), xs = points.map((p) => p[0] * UNIT), ys = points.map((p) => p[1] * UNIT);
  let end = -1;
  const steps = (v: number[]) => u16(...v.map((n, i) => n - (i ? v[i - 1] : 0)));
  return padded(Buffer.concat([u16(loops.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)), u16(...loops.map((l) => (end += l.length))), u16(0), Buffer.alloc(points.length, 1), steps(xs), steps(ys)]));
}

function font(file: string, family: string, bold: boolean): void {
  const glyphs = drawings(`${file}.txt`);
  composed(glyphs, bold);
  const letters = [...glyphs.keys()].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);
  const missing: Glyph = { wide: 6, ink: new Set(Array.from({ length: 54 }, (_, i) => [i % 6, Math.floor(i / 6)]).filter(([x, y]) => x === 0 || x === 5 || y === 0 || y === 8).map(([x, y]) => at(x, y))) };
  const all = [missing, ...letters.map((l) => glyphs.get(l)!)], shapes = all.map((g) => shape(g.ink));
  const loca = shapes.reduce((o, s) => [...o, o.at(-1)! + s.length], [0]);
  const advance = Math.max(...all.map((g) => (g.wide + 1) * UNIT)), loops = all.map((g) => (g.ink.size ? outline(g.ink) : []));
  // Runs of letters that follow each other, each a segment of the table from letters to glyphs.
  const runs: [number, number, number][] = [];
  letters.forEach((l, i) => { const c = l.codePointAt(0)!, last = runs.at(-1); if (last && last[1] === c - 1) last[1] = c; else runs.push([c, c, i + 1]); });
  runs.push([0xffff, 0xffff, 0]);
  const n = runs.length, two = 2 ** Math.floor(Math.log2(n));
  const segments = Buffer.concat([u16(4, 16 + 8 * n, 0, 2 * n, 2 * two, Math.log2(two), 2 * n - 2 * two), u16(...runs.map((r) => r[1])), u16(0), u16(...runs.map((r) => r[0])), u16(...runs.map((r) => (r[0] === 0xffff ? 1 : r[2] - r[0]))), u16(...runs.map(() => 0))]);
  const names: [number, string][] = [[0, 'Drawn for Margin; CC0 1.0'], [1, family], [2, 'Regular'], [3, `${family} 1.1`], [4, family], [5, 'Version 1.1'], [6, family.replaceAll(' ', '')], [13, 'CC0 1.0'], [14, 'https://creativecommons.org/publicdomain/zero/1.0/']];
  const utf16 = (s: string) => Buffer.from(s, 'utf16le').swap16(), said = names.map(([, s]) => utf16(s));
  let told = 0;
  const weight = bold ? 700 : 400;
  const tables: Record<string, Buffer> = {
    'OS/2': Buffer.concat([u16(4, 640, weight, 5, 0, 600, 600, 0, 100, 600, 600, 0, 400, 100, 400, 0), Buffer.alloc(10), u32(3, 0, 0, 0), Buffer.from('NONE'), u16(0x40, 32, 0xffff, ASCENT, -DESCENT, 0, ASCENT, DESCENT), u32(1, 0), u16(700, 900, 0, 32, 0)]),
    cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), segments]),
    glyf: Buffer.concat(shapes),
    head: Buffer.concat([u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(0b1011, EM), Buffer.alloc(16), u16(0, -DESCENT, 1100, 1300, 0, 9, 2, 1, 0)]),
    hhea: Buffer.concat([u32(0x10000), u16(ASCENT, -DESCENT, 0, advance, 0, 0, 1100, 1, 0, 0, 0, 0, 0, 0, 0, all.length)]),
    hmtx: Buffer.concat(all.map((g) => u16((g.wide + 1) * UNIT, g.ink.size ? Math.min(...[...g.ink].map((s) => xy(s)[0])) * UNIT : 0))),
    loca: u32(...loca),
    maxp: Buffer.concat([u32(0x10000), u16(all.length, Math.max(...loops.map((l) => l.flat().length)), Math.max(...loops.map((l) => l.length)), 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]),
    name: Buffer.concat([u16(0, names.length, 6 + 12 * names.length), ...names.map(([id], i) => { const r = u16(3, 1, 0x409, id, said[i].length, told); told += said[i].length; return r; }), ...said]),
    post: Buffer.concat([u32(0x30000, 0), u16(-100, 100), u32(0, 0, 0, 0, 0)]),
  };
  const tags = Object.keys(tables).sort(), sum = (b: Buffer) => { let s = 0; for (const p = padded(b), i = { at: 0 }; i.at < p.length; i.at += 4) s = (s + p.readUInt32BE(i.at)) >>> 0; return s; };
  const pow = 2 ** Math.floor(Math.log2(tags.length)), head = u32(0x10000), sizes = u16(tags.length, pow * 16, Math.log2(pow), tags.length * 16 - pow * 16);
  let offset = 12 + 16 * tags.length;
  const directory = Buffer.concat(tags.map((t) => { const d = Buffer.concat([Buffer.from(t), u32(sum(tables[t]), offset, tables[t].length)]); offset += padded(tables[t]).length; return d; }));
  tables.head.writeUInt32BE((0xb1b0afba - sum(Buffer.concat([head, sizes, directory, ...tags.map((t) => padded(tables[t]))]))) >>> 0, 8);
  // WOFF 2: a table by its number in the format's own list (flags' top bits 3: glyf and loca as they are), their bytes in one Brotli stream.
  const known = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];
  const base128 = (v: number) => { const out = [v & 127]; for (let r = v >>> 7; r; r >>>= 7) out.unshift((r & 127) | 128); return Buffer.from(out); };
  const list = Buffer.concat(tags.map((t) => Buffer.concat([Buffer.from([known.indexOf(t) | (t === 'glyf' || t === 'loca' ? 0xc0 : 0)]), base128(tables[t].length)])));
  const stream = brotliCompressSync(Buffer.concat(tags.map((t) => tables[t])), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT } });
  const body = padded(Buffer.concat([list, stream]));
  const out = Buffer.concat([Buffer.from('wOF2'), u32(0x10000, 48 + body.length), u16(tags.length, 0), u32(offset, stream.length), u16(1, 0), u32(0, 0, 0, 0, 0), body]);
  writeFileSync(new URL(`${file}.woff2`, DIR), out);
  console.log(`${file}.woff2: ${letters.length} letters, ${out.length} bytes`);
}
font('platinum-system', 'Platinum System', true);
font('platinum-views', 'Platinum Views', false);
