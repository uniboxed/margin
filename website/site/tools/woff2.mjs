// A font's tables ({ name: Buffer }) as a WOFF2 file: a list of the tables, then all of them pressed together.
import { brotliCompressSync, constants } from 'zlib';
const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB'];
export function woff2(tables) {
  const names = Object.keys(tables).sort((a, c) => a < c ? -1 : 1).filter(n => n !== 'loca').flatMap(n => n === 'glyf' ? ['glyf', 'loca'] : [n]), base128 = v => { const o = [v & 127]; while (v >>= 7) o.unshift(v & 127 | 128); return o; };
  const list = Buffer.from(names.flatMap(n => [KNOWN.indexOf(n) | (n === 'glyf' || n === 'loca' ? 192 : 0), ...base128(tables[n].length)])), raw = Buffer.concat(names.map(n => tables[n])), data = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  const head = Buffer.alloc(48), total = 48 + list.length + data.length, full = 12 + names.length * 16 + names.reduce((s, n) => s + (tables[n].length + 3 & ~3), 0); head.write('wOF2', 0, 'latin1'); head.writeUInt32BE(0x10000, 4); head.writeUInt32BE(total + 3 & ~3, 8); head.writeUInt16BE(names.length, 12); head.writeUInt32BE(full, 16); head.writeUInt32BE(data.length, 20); head.writeUInt16BE(1, 24);
  return Buffer.concat([head, list, data, Buffer.alloc(-total & 3)]);
}
