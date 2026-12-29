// One look laid over each built-in theme, beside the theme as it comes: whether it takes it whole, takes its colors, or falls
// apart (ui/theme-fields.ts MARKS). By default a kitchen: butter walls, cherry buttons, serif letters, roomy rows.
//   node scripts/theme-marks.ts --out folder [--themes luna,gray] [--mode light] [--with ground=butter,accent=cherry,font=serif] [--surface window]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { webkit } from 'playwright';
import { fieldOf, fieldValue } from '../app/shared/ui/theme-fields.ts';
import { PACKAGE_THEMES } from '../app/shared/ui/themes/packages.ts';
import { Stage, SURFACES, type Mode } from './theme-surfaces.ts';

const argv = process.argv.slice(2), value = (name: string) => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
const out = resolve(value('out') ?? 'dist/theme-marks'), modes = (value('mode')?.split(',') ?? ['light', 'dark']) as Mode[], themes = value('themes')?.split(',') ?? [...PACKAGE_THEMES];
const saved = Object.fromEntries((value('with') ?? 'ground=butter,accent=cherry,font=serif,rows=roomy,corners=more').split(',').map((pair) => {
  const [id, v] = pair.split('='), f = fieldOf(id);
  if (!f) throw new Error(`no field ${id}`);
  const kept = fieldValue(f, f.kind === 'steps' || f.kind === 'px' ? Number(v) : v);
  if (kept === null) throw new Error(`${id} can't be ${v}`);
  return [f.key, kept];
}));
const surface = SURFACES.find((s) => s.id === (value('surface') ?? 'window')) ?? SURFACES.find((s) => s.id.startsWith(value('surface')!))!;
mkdirSync(out, { recursive: true });
const browser = await webkit.launch({ headless: true }), shots = new Map<string, Buffer>();
try {
  const jobs = themes.flatMap((id) => modes.flatMap((mode) => [null, saved].map((s) => ({ id, mode, s }))));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const stage = await Stage.open(browser, job.id, job.mode, job.s ?? undefined);
      try { shots.set(`${job.id} ${job.mode} ${!!job.s}`, await stage.picture(surface)); } catch (e) { console.error(`${job.id} ${job.mode}: ${(e as Error).message.split('\n')[0]}`); }
      await stage.close();
    }
  }));
  const each = 4; // (themes a sheet)
  for (let i = 0; i < themes.length; i += each) {
    const page = await browser.newPage({ viewport: { width: 2400, height: 800 } }), some = themes.slice(i, i + each);
    const img = (key: string) => (shots.has(key) ? `<img decoding=sync src="data:image/png;base64,${shots.get(key)!.toString('base64')}">` : '<i>nothing</i>');
    await page.setContent(`<!doctype html><meta charset=utf-8><style>body{margin:0;padding:20px;background:#fff;font:600 20px system-ui}section{display:grid;grid-template-columns:repeat(${modes.length * 2},1fr);gap:12px;margin-bottom:22px}h2{grid-column:1/-1;margin:0;font-size:22px}img{width:100%;display:block}</style>${some.map((id) => `<section><h2>${id}</h2>${modes.map((m) => img(`${id} ${m} false`) + img(`${id} ${m} true`)).join('')}</section>`).join('')}`);
    await page.evaluate(() => Promise.all([...document.images].map((x) => x.decode())).then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))));
    const file = join(out, `marks-${1 + i / each}.jpg`);
    writeFileSync(file, await page.screenshot({ type: 'jpeg', quality: 86, fullPage: true }));
    await page.close();
    console.log(file);
  }
} finally { await browser.close(); }
