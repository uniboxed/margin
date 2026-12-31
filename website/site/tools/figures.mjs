// Makes public/fonts/alegreya-sans-<weight>-figures.woff2: only 0 to 9, in the font's own upright figures.
// The files in public/fonts have the old-style ones, which stand at different heights: "0.1.0" reads like letters and times look uneven.
// node tools/figures.mjs <folder with the full AlegreyaSans-*.ttf>
import { readFileSync, writeFileSync } from 'fs';
import { brotliCompressSync, constants } from 'zlib';
const from = process.argv[2], out = new URL('../public/fonts/', import.meta.url);

function make(file) {
  const b = readFileSync(file), T = {}; for (let i = 0; i < b.readUInt16BE(4); i++) { const o = 12 + i * 16; T[b.toString('latin1', o, o + 4)] = b.subarray(b.readUInt32BE(o + 8), b.readUInt32BE(o + 8) + b.readUInt32BE(o + 12)); }
  const u = (t, o) => t.readUInt16BE(o), long = u(T.head, 50), at = g => long ? T.loca.readUInt32BE(g * 4) : u(T.loca, g * 2) * 2, hm = u(T.hhea, 34), width = g => T.hmtx.subarray(Math.min(g, hm - 1) * 4, Math.min(g, hm - 1) * 4 + 2), side = g => g < hm ? T.hmtx.subarray(g * 4 + 2, g * 4 + 4) : T.hmtx.subarray(hm * 4 + (g - hm) * 2, hm * 4 + (g - hm) * 2 + 2);
  // which glyph a character has: cmap, format 4
  const cmap = c => { const m = T.cmap; for (let i = 0; i < u(m, 2); i++) { const s = m.subarray(m.readUInt32BE(8 + i * 8)); if (u(s, 0) !== 4) continue; const n = u(s, 6) / 2; for (let k = 0; k < n; k++) if (c <= u(s, 14 + k * 2)) { const a = u(s, 16 + n * 2 + k * 2), r = 16 + n * 6 + k * 2; return u(s, r) ? u(s, r + u(s, r) + (c - a) * 2) : c + u(s, 16 + n * 4 + k * 2) & 65535; } } };
  // the font's own swap from old-style to upright figures: the lnum feature
  const G = T.GSUB, F = G.subarray(u(G, 6)), L = G.subarray(u(G, 8)), swap = new Map();
  for (let i = 0; i < u(F, 0); i++) if (F.toString('latin1', 2 + i * 6, 6 + i * 6) === 'lnum') { const f = F.subarray(u(F, 6 + i * 6)); for (let j = 0; j < u(f, 2); j++) { const l = L.subarray(u(L, 2 + u(f, 4 + j * 2) * 2)); for (let k = 0; k < u(l, 4); k++) {
    let s = l.subarray(u(l, 6 + k * 2)), type = u(l, 0); if (type === 7) { type = u(s, 2); s = s.subarray(s.readUInt32BE(4)); } if (type !== 1) continue;
    const c = s.subarray(u(s, 2)), list = []; if (u(c, 0) === 1) for (let q = 0; q < u(c, 2); q++) list.push(u(c, 4 + q * 2)); else for (let q = 0; q < u(c, 2); q++) for (let g = u(c, 4 + q * 6); g <= u(c, 6 + q * 6); g++) list.push(g);
    list.forEach((g, q) => swap.set(g, u(s, 0) === 1 ? g + u(s, 4) & 65535 : u(s, 6 + q * 2)));
  } } }
  const digits = [...'0123456789'].map(d => { const g = cmap(d.charCodeAt(0)); if (!swap.has(g)) throw Error('no upright ' + d); return swap.get(g); });
  // the outlines, and any they are put together from
  const keep = [0, ...digits], parts = []; for (let i = 0; i < keep.length; i++) {
    const d = Buffer.from(T.glyf.subarray(at(keep[i]), at(keep[i] + 1)));
    if (d.length && d.readInt16BE(0) < 0) for (let o = 10, f = 32; f & 32;) { f = u(d, o); const g = u(d, o + 2); let k = keep.indexOf(g); if (k < 0) k = keep.push(g) - 1; d.writeUInt16BE(k, o + 2); o += 4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 64 ? 4 : f & 128 ? 8 : 0); }
    parts.push(Buffer.concat([d, Buffer.alloc(-d.length & 3)]));
  }
  const loca = Buffer.alloc(4 * (keep.length + 1)); parts.reduce((o, p, i) => (loca.writeUInt32BE(o + p.length, i * 4 + 4), o + p.length), 0);
  const copy = (t, f) => { const c = Buffer.from(t); f(c); return c; }, words = (...w) => { const c = Buffer.alloc(w.length * 2); w.forEach((v, i) => c.writeUInt16BE(v & 65535, i * 2)); return c; };
  const sub = words(4, 32, 0, 4, 4, 1, 0, 57, 65535, 0, 48, 65535, 1 - 48, 1, 0, 0);
  const tables = { cmap: Buffer.concat([words(0, 1, 3, 1, 0, 12), sub]), 'cvt ': T['cvt '], fpgm: T.fpgm, gasp: T.gasp, glyf: Buffer.concat(parts), head: copy(T.head, c => { c.writeUInt32BE(0, 8); c.writeUInt16BE(1, 50); }), hhea: copy(T.hhea, c => c.writeUInt16BE(keep.length, 34)), hmtx: Buffer.concat(keep.flatMap(g => [width(g), side(g)])), loca, maxp: copy(T.maxp, c => c.writeUInt16BE(keep.length, 4)), name: T.name, 'OS/2': T['OS/2'], post: copy(T.post.subarray(0, 32), c => c.writeUInt32BE(0x30000, 0)), prep: T.prep };
  // written out as WOFF2: a list of the tables, then all of them pressed together
  const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp'], names = Object.keys(tables).sort((a, c) => a < c ? -1 : 1).filter(n => n !== 'loca').flatMap(n => n === 'glyf' ? ['glyf', 'loca'] : [n]);
  const base128 = v => { const o = [v & 127]; while (v >>= 7) o.unshift(v & 127 | 128); return o; }, list = Buffer.from(names.flatMap(n => [KNOWN.indexOf(n) | (n === 'glyf' || n === 'loca' ? 192 : 0), ...base128(tables[n].length)]));
  const raw = Buffer.concat(names.map(n => tables[n])), data = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  const head = Buffer.alloc(48), total = 48 + list.length + data.length, full = 12 + names.length * 16 + names.reduce((s, n) => s + (tables[n].length + 3 & ~3), 0); head.write('wOF2', 0, 'latin1'); head.writeUInt32BE(0x10000, 4); head.writeUInt32BE(total + 3 & ~3, 8); head.writeUInt16BE(names.length, 12); head.writeUInt32BE(full, 16); head.writeUInt32BE(data.length, 20); head.writeUInt16BE(1, 24);
  return Buffer.concat([head, list, data, Buffer.alloc(-total & 3)]);
}
for (const w of ['Medium', 'Bold', 'Black']) { const f = make(`${from}/AlegreyaSans-${w}.ttf`), name = `alegreya-sans-${w.toLowerCase()}-figures.woff2`; writeFileSync(new URL(name, out), f); console.log(name, f.length); }
