// A theme's every surface as pictures, light and dark, to look at while designing it: no server, no app, no screen.
//   node scripts/theme-sheet.ts luna                          all of them into dist/theme-sheet/luna/: a PNG each at 2x
//                                                             (`palette-results.dark.png`), and sheets of six to nine
//                                                             with their names (`sheet-3.dark.jpg`)
//   node scripts/theme-sheet.ts luna --only palette,settings  some: a surface, a group, or what its name begins with
//   node scripts/theme-sheet.ts luna --mode dark --out folder one mode, another folder
//   node scripts/theme-sheet.ts --across settings             those surfaces in all the themes side by side, a sheet each,
//                                                             into dist/theme-sheet/across/ (`--themes luna,aqua`: these)
//   node scripts/theme-sheet.ts --list                        the surfaces, and what can't be drawn here and why
// What each surface is and how it's drawn: scripts/theme-surfaces.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { webkit, type Browser } from 'playwright';
import { isPackaged, PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { NOT_DRAWN, Stage, SURFACES, type Mode, type Surface } from './theme-surfaces.ts';

type Shot = { theme: string, surface: Surface, mode: Mode, png: Buffer };
export type Failed = { theme: string, surface: string, mode: Mode, why: string };

// (Four at most: others may be drawing too.)
const LANES = Math.max(2, Math.min(4, cpus().length - 4));

/** The surfaces `only` names: each by its id, its group, or the beginning of its id. All of them with none. */
export function chosen(only: readonly string[] | null) {
  if (!only?.length) return [...SURFACES];
  for (const o of only) if (!SURFACES.some((s) => named(s, o))) throw new Error(`no surface is called ${o} (node scripts/theme-sheet.ts --list)`);
  return SURFACES.filter((s) => only.some((o) => named(s, o)));
}
// (`=window`: that one, not the group and those named after it.)
const named = (s: Surface, o: string) => (o.startsWith('=') ? s.id === o.slice(1) : s.id === o || s.group === o || s.id.startsWith(`${o}-`));

/** Draws surfaces of themes, a few pages at a time (each keeps its theme): `each` for every picture, in no order. */
export async function drawAll(browser: Browser, themes: readonly string[], surfaces: readonly Surface[], modes: readonly Mode[], each: (shot: Shot) => void, lanes = LANES): Promise<Failed[]> {
  const failed: Failed[] = [];
  // (A theme's surfaces in parts, so that one theme alone is drawn by every page too.)
  const size = Math.max(6, Math.ceil(surfaces.length * modes.length * themes.length / lanes / 3));
  const jobs = themes.flatMap((theme) => modes.flatMap((mode) => {
    const parts: Surface[][] = [];
    for (let i = 0; i < surfaces.length; i += size) parts.push(surfaces.slice(i, i + size));
    return parts.map((part) => ({ theme, mode, part }));
  }));
  await Promise.all(Array.from({ length: Math.min(lanes, jobs.length) }, async () => {
    let stage: Stage | null = null;
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { theme, mode, part } = job;
      for (const surface of part) {
        try {
          if (!stage || stage.id !== theme || stage.mode !== mode) { await stage?.close(); stage = null; stage = await Stage.open(browser, theme, mode); }
          each({ theme, surface, mode, png: await stage.picture(surface) });
        } catch (e) {
          failed.push({ theme, surface: surface.id, mode, why: (e as Error).message.split('\n')[0] });
          await stage?.close().catch(() => {});
          stage = null; // (a page left in the middle of something: the next surface has a new one)
        }
      }
    }
    await stage?.close();
  }));
  return failed;
}

// ---- the sheets ----

const WIDE = 1960, GAP = 20, TALL = 560, LEAST = 170;
type Size = { width: number, height: number };
type Cell = Size & { png: Buffer, title: string, name: string };
const cell = (png: Buffer, title: string, name = ''): Cell => ({ png, title, name, width: png.readUInt32BE(16) / 2, height: png.readUInt32BE(20) / 2 });

/** Cells in rows of the sheet's width, none larger than it is on screen, each as near TALL (or its own height) as fits. */
export function rowsOf(cells: readonly Size[]) {
  const wide = (part: readonly Size[], height: number) => part.reduce((sum, c) => sum + Math.max(LEAST, Math.min(height, c.height) * c.width / c.height) + GAP, -GAP);
  const row = (from: number, to: number) => {
    const part = cells.slice(from, to);
    let height = Math.min(900, Math.max(...part.map((c) => c.height)));
    // (The tallest that fits, by halves.)
    if (wide(part, height) > WIDE) for (let low = 0, high = height, i = 0; i < 20; i++) { height = (low + high) / 2; if (wide(part, height) > WIDE) high = height; else low = height; }
    const small = part.reduce((sum, c) => sum + Math.max(0, Math.log(Math.min(c.height, TALL, c.height * WIDE / c.width) / Math.min(c.height, height))), 0);
    return { from, to, height, cost: small + 0.3 * Math.max(0, 1 - wide(part, height) / WIDE) + 0.12 };
  };
  const best: { cost: number, rows: ReturnType<typeof row>[] }[] = [{ cost: 0, rows: [] }];
  for (let to = 1; to <= cells.length; to++) {
    for (let from = 0; from < to; from++) {
      const r = row(from, to), cost = best[from].cost + r.cost;
      if (!best[to] || cost < best[to].cost) best[to] = { cost, rows: [...best[from].rows, r] };
    }
  }
  return best[cells.length].rows;
}

async function sheet(browser: Browser, title: string, cells: Cell[], mode: Mode): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: WIDE + 2 * GAP, height: 100 } });
  try {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const rows = rowsOf(cells).map((r) => `<div class="row">${cells.slice(r.from, r.to).map((c) => {
      const height = Math.min(r.height, c.height), width = height * c.width / c.height;
      return `<figure style="width:${Math.max(LEAST, width)}px"><figcaption>${esc(c.title)}<small>${esc(c.name) || '&nbsp;'}</small></figcaption><img style="width:${width}px;height:${height}px" src="data:image/png;base64,${c.png.toString('base64')}"></figure>`;
    }).join('')}</div>`).join('');
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;padding:${GAP}px;background:${mode === 'dark' ? '#101113' : '#fff'};color:${mode === 'dark' ? '#e8e9eb' : '#17181a'};font:500 15px/20px -apple-system,system-ui,sans-serif}
      h1{font:650 20px/28px -apple-system,system-ui,sans-serif;margin:0 0 8px}
      .row{display:flex;gap:${GAP}px;margin-bottom:${GAP}px}figure{margin:0}figcaption{margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}small{display:block;font:400 12px/16px ui-monospace,monospace;opacity:.65}
      img{display:block;outline:1px solid #8886}</style><h1>${esc(title)}</h1>${rows}`);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    return await page.screenshot({ type: 'jpeg', quality: 86, fullPage: true });
  } finally { await page.close(); }
}

/** Up to nine to a sheet, a group's together where it fits, no sheet of only a few. */
export function sheetsOf(surfaces: readonly Surface[]) {
  const out: Surface[][] = [];
  for (const group of [...new Set(surfaces.map((s) => s.group))]) {
    const own = surfaces.filter((s) => s.group === group);
    const last = out.at(-1);
    if (last && last.length < 6 && last.length + own.length <= 9) { last.push(...own); continue; }
    const parts = Math.ceil(own.length / 9);
    for (let i = 0; i < parts; i++) out.push(own.slice(Math.round(i * own.length / parts), Math.round((i + 1) * own.length / parts)));
  }
  return out;
}

async function main(argv: string[]) {
  const value = (name: string) => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1] ?? ''; };
  const list = (name: string) => value(name)?.split(',').map((v) => v.trim()).filter(Boolean) ?? null;
  if (argv.includes('--list')) {
    let group = '';
    for (const s of SURFACES) { if (s.group !== group) console.log(`\n${group = s.group}`); console.log(`  ${s.id.padEnd(26)}${s.title}`); }
    console.log('\nNot drawn here:');
    for (const [what, why] of NOT_DRAWN) console.log(`  ${what}: ${why}`);
    return 0;
  }
  const across = list('across');
  const themes = across ? list('themes') ?? [...PACKAGE_THEMES] : argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
  if (!themes.length) { console.error('Which theme? node scripts/theme-sheet.ts luna (or --across settings, --list)'); return 2; }
  for (const id of themes) if (!isPackaged(id)) { console.error(`${id} isn't a built-in theme (${PACKAGE_THEMES.join(', ')})`); return 2; }
  const surfaces = chosen(across ?? list('only'));
  const modes = (list('mode') ?? ['light', 'dark']) as Mode[];
  if (modes.some((m) => m !== 'light' && m !== 'dark')) { console.error('--mode light or dark'); return 2; }
  const out = resolve(value('out') ?? join('dist/theme-sheet', across ? 'across' : themes.length > 1 ? '' : themes[0]));
  const folder = (theme: string) => (across || themes.length === 1 ? out : join(out, theme));
  for (const theme of themes) mkdirSync(folder(theme), { recursive: true });

  const began = Date.now();
  const browser = await webkit.launch({ headless: true });
  try {
    const shots = new Map<string, Buffer>();
    const key = (theme: string, id: string, mode: Mode) => `${theme} ${id} ${mode}`;
    const failed = await drawAll(browser, themes, surfaces, modes, ({ theme, surface, mode, png }) => {
      shots.set(key(theme, surface.id, mode), png);
      if (!across) writeFileSync(join(folder(theme), `${surface.id}.${mode}.png`), png);
    });
    const sheets: { file: string, title: string, cells: Cell[], mode: Mode }[] = [];
    for (const mode of modes) {
      if (across) {
        for (const s of surfaces) {
          const cells = themes.flatMap((t) => { const png = shots.get(key(t, s.id, mode)); return png ? [cell(png, t)] : []; });
          const parts = Math.ceil(cells.length / 9);
          for (let i = 0; i < parts; i++) sheets.push({ file: join(out, `${s.id}${parts > 1 ? `-${i + 1}` : ''}.${mode}.jpg`), title: `${s.title} · ${mode}`, cells: cells.slice(Math.round(i * cells.length / parts), Math.round((i + 1) * cells.length / parts)), mode });
        }
      } else for (const theme of themes) {
        sheetsOf(surfaces).forEach((part, i) => {
          const cells = part.flatMap((s) => { const png = shots.get(key(theme, s.id, mode)); return png ? [cell(png, s.title, s.id)] : []; });
          if (cells.length) sheets.push({ file: join(folder(theme), `sheet-${i + 1}.${mode}.jpg`), title: `${theme} · ${[...new Set(part.map((s) => s.group))].join(', ')} · ${mode}`, cells, mode });
        });
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, sheets.length) }, async () => {
      for (let s = sheets.shift(); s; s = sheets.shift()) { writeFileSync(s.file, await sheet(browser, s.title, s.cells, s.mode)); console.log(s.file); }
    }));
    console.log(`${shots.size} pictures in ${((Date.now() - began) / 1000).toFixed(1)} s, in ${out}`);
    for (const f of failed) console.error(`not drawn: ${f.theme} ${f.surface} (${f.mode}): ${f.why}`);
    return failed.length ? 1 : 0;
  } finally { await browser.close(); }
}

if (process.argv[1]?.endsWith('theme-sheet.ts')) process.exitCode = await main(process.argv.slice(2));
