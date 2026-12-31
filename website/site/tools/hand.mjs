// Makes public/fonts/mynerve.woff2, the handwriting beside the window (components/Hints.astro): only the letters English needs.
// node tools/hand.mjs <Mynerve-Regular.ttf, from github.com/carolinashort/MyNerve>   (hb-subset: brew install harfbuzz)
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { woff2 } from './woff2.mjs';
const to = join(mkdtempSync(join(tmpdir(), 'hand-')), 'hand.ttf'); execFileSync('hb-subset', ['--unicodes=U+20-7E,U+2019,U+2026', '--layout-features=kern', '--no-hinting', '--drop-tables+=DSIG,gasp', `--output-file=${to}`, process.argv[2]]);
const b = readFileSync(to), tables = {}; for (let i = 0; i < b.readUInt16BE(4); i++) { const o = 12 + i * 16; tables[b.toString('latin1', o, o + 4)] = b.subarray(b.readUInt32BE(o + 8), b.readUInt32BE(o + 8) + b.readUInt32BE(o + 12)); }
const f = woff2(tables); writeFileSync(new URL('../public/fonts/mynerve.woff2', import.meta.url), f); console.log('mynerve.woff2', f.length);
