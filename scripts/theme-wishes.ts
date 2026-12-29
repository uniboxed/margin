// The gate for themes made from ten words: two dozen wishes that have nothing to do with each other, each drawn as a whole
// window, Settings, a menu, the Library and the command bar, light and dark, to see that they're as many themes and not one
// in as many colors.
//   node scripts/theme-wishes.ts --out folder [--only "Harbor,Mixtape"] [--mode light] [--surfaces window,palette-results] [--from 0 --to 24] [--note heading] [--name file]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { webkit, type Browser } from 'playwright';
import { READY_LOOKS, readyTheme } from '../app/shared/ui/ready-looks.ts';
import { keptValues } from '../app/shared/ui/theme-made.ts';
import { wordsLine } from '../app/shared/ui/theme-words.ts';
import { Stage, SURFACES, type Mode } from './theme-surfaces.ts';

/** What somebody might say, and the ready look its ten words are (as an AI would fill them in). */
export const WISHES: readonly [string, string][] = [
  ['a sunny kitchen on Sunday', 'Sunday Kitchen'], ['the morning newspaper', 'Morning Edition'], ['my old mixtapes', 'Mixtape'], ['a quiet library with green lamps', 'Reading Room'],
  ['an old cinema with paper tickets', 'Matinee'], ['under the stars', 'Under the Stars'], ['neon city at two in the morning', 'Neon Street'], ['the first video games', 'Player One'],
  ['my grandmother’s garden', 'Garden Diary'], ['a swimming pool in July', 'Swimming Pool'], ['a comic book', 'Comic Book'], ['a blueprint of a house', 'Drafting Table'],
  ['a detective’s office', 'Law Office'], ['a grand hotel in the twenties', 'Grand Hotel'], ['a harbor in the morning', 'Harbor'], ['somewhere quiet to drink tea', 'Tea House'],
  ['a school blackboard', 'Chalkboard'], ['a stereo from the seventies', 'Hi-Fi'], ['loud eighties party', 'Memphis'], ['clouds and toys for my daughter', 'Cloud Nursery'],
  ['a rainy evening', 'Rainy Evening'], ['a night train through the mountains', 'Night Train'], ['a cabin in the woods', 'Log Cabin'], ['the first snow', 'First Snow'],
];

async function sheet(browser: Browser, rows: { title: string, line: string, shots: Buffer[] }[], wide: number, note: string, out: string, columns = 1) {
  const page = await browser.newPage({ viewport: { width: wide, height: 800 } });
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:26px;background:#fff;color:#17181a;font:15px/21px system-ui}h1{font:650 24px/32px system-ui;margin:0 0 18px}main{display:grid;grid-template-columns:repeat(${columns},1fr);gap:26px}h2{font:600 18px/24px system-ui;margin:0}p{margin:0 0 8px;color:#666}.r{display:flex;gap:10px;align-items:flex-start}.r img{display:block;flex:1 1 0;min-width:0;width:0;border-radius:6px}</style><h1>${esc(note)}</h1><main>${rows.map((r) => `<section><h2>${esc(r.title)}</h2><p>${esc(r.line)}</p><div class="r">${r.shots.map((s) => `<img decoding="sync" style="flex-grow:${(100 * s.readUInt32BE(16)) / s.readUInt32BE(20)}" src="data:image/png;base64,${s.toString('base64')}">`).join('')}</div></section>`).join('')}</main>`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())).then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))));
  writeFileSync(out, await page.screenshot({ type: 'jpeg', quality: 88, fullPage: true }));
  await page.close();
  console.log(out);
}

async function main(argv: string[]) {
  const value = (name: string) => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
  const out = resolve(value('out') ?? 'dist/theme-wishes'), only = value('only')?.split(',').map((x) => x.trim()), modes = (value('mode')?.split(',') ?? ['light', 'dark']) as Mode[];
  const names = value('surfaces')?.split(',') ?? ['window', 'settings', 'menu-tab', 'library-archive', 'palette-results'];
  const surfaces = names.map((n) => SURFACES.find((s) => s.id === n) ?? SURFACES.find((s) => s.id.startsWith(n))!);
  mkdirSync(out, { recursive: true });
  const from = Number(value('from') ?? 0), all = (only ? only.map((n) => WISHES.find(([w, l]) => l === n || w === n) ?? [n, n] as [string, string]) : [...WISHES]).slice(from, Number(value('to') ?? 99));
  const browser = await webkit.launch({ headless: true });
  const drawn = new Map<string, Buffer[]>();
  const draw = async (some: [string, string][]) => {
    const jobs = some.flatMap(([, name]) => modes.map((mode) => ({ name, mode })));
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const l = READY_LOOKS.find((x) => x.name === job.name)!, stage = await Stage.open(browser, 'blank', job.mode, keptValues(readyTheme(l).values), l.name);
        const shots: Buffer[] = [];
        for (const s of surfaces) { try { shots.push(await stage.picture(s)); } catch (e) { console.error(`${job.name} ${s.id} ${job.mode}: ${(e as Error).message.split('\n')[0]}`); } }
        drawn.set(`${job.name} ${job.mode}`, shots);
        await stage.close();
      }
    }));
  };
  const row = ([wish, name]: [string, string], ms: Mode[]) => ({ title: `“${wish}”`, line: wordsLine(READY_LOOKS.find((x) => x.name === name)!.words), shots: ms.flatMap((m) => drawn.get(`${name} ${m}`) ?? []) });
  try {
    if (surfaces.length === 1) {
      const bar = surfaces[0].id === 'sidebar', across = Math.min(all.length, 7);
      await draw(all);
      await sheet(browser, all.map((w) => row(w, modes)), bar ? 330 * across * modes.length : 2000, value('note') ?? `${all.length} wishes`, join(out, `${value('name') ?? 'windows'}.jpg`), bar ? across : modes.length > 1 ? 2 : 3);
    } else for (let i = 0; i < all.length; i += 4) { // (Four at a time, each sheet written as it's done.)
      const four = all.slice(i, i + 4);
      await draw(four);
      for (const m of modes) await sheet(browser, four.map((w) => row(w, [m])), 2600, `Wishes ${from + i + 1} to ${from + i + four.length}, ${m}`, join(out, `wishes-${Math.floor((from + i) / 4) + 1}.${m}.jpg`));
    }
  } finally { await browser.close(); }
}
if (process.argv[1]?.endsWith('theme-wishes.ts')) await main(process.argv.slice(2));
