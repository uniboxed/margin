// The pictures of real pages and apps in the live window (src/others/, whose list says which).
//   node tools/others.ts pages [slot …]          each page on the list as anybody sees it who isn't signed in: a browser of its own with nothing in it, never
//                                                somebody's own. At each width a pane can have, light, and dark where the entry says so. Six at a time: about two minutes.
//   node tools/others.ts app <slot> <folder>     photographs of one app's window, <width>.png or <width>-dark.png, at twice the size
//   node tools/others.ts icon <slot> <file>      its icon, only made smaller
// Writes src/others/pictures/<slot>-<width>[-dark].avif, and what the site needs to know of them: src/others/places.json. Look at every picture before it's kept.
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { OTHERS } from '../src/others/list.js';

type Size = { h: number, under: string[], over?: string[], buttons?: { at: number[], y: number, r: number, bar: string[] }, links?: { to: string, at: number[] }[] };
const WIDTHS = [400, 540, 980], HEIGHT = 900; // a narrow pane or a phone's, half of the window, the window beside its sidebar. (Without the sidebar it's 1240: only the first page is shown like that by itself)
const here = fileURLToPath(new URL('../src/others/', import.meta.url)), rough = mkdtempSync(join(tmpdir(), 'others-')), [, , job, ...rest] = process.argv, run = promisify(execFile) as any;
const places = JSON.parse(readFileSync(here + 'places.json', 'utf8')) as Record<string, Record<string, Size>>;
const keep = () => writeFileSync(here + 'places.json', '{\n' + Object.entries(places).sort().map(([slot, sizes]) => ` "${slot}": {\n${Object.entries(sizes).map(([w, s]) => `  "${w}": ${JSON.stringify(s)}`).join(',\n')}\n }`).join(',\n') + '\n}\n');
const entry = (slot: string) => (OTHERS as any[]).find((o) => o.slot === slot) ?? (() => { throw Error(`${slot} isn't in src/others/list.js`); })();

/** The color at a spot of a picture. */
async function color(png: string, crop: string): Promise<string> {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', png, '-vf', `crop=${crop},scale=1:1,format=rgb24`, '-f', 'rawvideo', '-'], { encoding: 'buffer' });
  return '#' + [...stdout.subarray(0, 3)].map((v: number) => v.toString(16).padStart(2, '0')).join('');
}
/** The picture, small, with nothing in it but the picture. */
async function save(png: string, name: string) {
  const to = join(here, 'pictures', name + '.avif');
  await run('avifenc', ['-q', '58', '-s', '4', '-j', '2', '-y', '444', '--ignore-exif', '--ignore-xmp', '--ignore-icc', png, to]);
  console.log(' ', name, Math.round(statSync(to).size / 1024) + ' KB');
}

// A notice over a page is closed with its own cross, as anybody would. What an entry hides or keeps from loading, /credits/ says too (changed).
const CROSSES = ['.frb-close', '#frb-inline-close', '.cn-closeButton', '#centralNotice [title=Hide]', '.mw-dismissable-notice-close a', '.welcome .btn-close', '#sidebar .btn-close', 'text="Reject all"', 'text="Do not allow cookies"'];
async function pages(slots: string[]) {
  const list = (OTHERS as any[]).filter((o) => !o.app && (!slots.length || slots.includes(o.slot))), browser = await chromium.launch({ args: ['--use-mock-keychain'] }), got: Record<string, Record<string, Size>> = {};
  const jobs = list.flatMap((o) => ((o.widths ?? WIDTHS) as number[]).flatMap((width) => (o.dark === 'too' ? [false, true] : [o.dark === 'only']).map((dark) => ({ o, width, dark }))));
  async function one({ o, width, dark }: (typeof jobs)[number]) {
    const h = HEIGHT, second = dark && o.dark === 'too', name = `${o.slot}-${width}${second ? '-dark' : ''}`, png = join(rough, name + '.png');
    const context = await browser.newContext({ locale: 'en-US', viewport: { width, height: h }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' }), page = await context.newPage();
    for (const b of o.block ?? []) await page.route(b, (r) => r.abort());
    await page.goto(dark && o.darkUrl || o.url, { waitUntil: 'load', timeout: 40000 }).catch(() => {}); await page.waitForTimeout(3000);
    for (const q of CROSSES) for (const e of (await page.$$(q)).slice(0, 2)) await e.click({ timeout: 500 }).catch(() => {});
    if (o.hide) await page.evaluate((q) => { for (const e of document.querySelectorAll<HTMLElement>(q)) e.style.setProperty('display', 'none', 'important'); }, o.hide);
    await page.evaluate(() => { scrollTo(0, 0); (document.activeElement as HTMLElement | null)?.blur(); }); await page.waitForTimeout(900);
    if (await page.locator('input[type=password]:visible').count()) throw Error(`${o.slot}: this page asks for a password`);
    if (await page.title() !== o.title) console.log(`  ${name}: its title is “${await page.title()}”`);
    await page.screenshot({ path: png, caret: 'hide', animations: 'disabled' });
    const links: { to: string, at: number[] }[] = [];
    for (const l of o.links ?? []) { const b = await page.locator(l.find).first().boundingBox({ timeout: 5000 }).catch(() => null); if (b && b.y + b.height < h) links.push({ to: l.to, at: [b.x, b.y, b.width, b.height].map(Math.round) }); else console.log(`  ${name}: the link to ${l.to} isn't in sight`); }
    await context.close(); await save(png, name); const under = await color(png, '8:2:0:ih-2'), it = (got[o.slot] ??= {})[width] ??= { h, under: [], ...(links.length && { links }) }; it.under[second ? 1 : 0] = under;
  }
  await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = jobs.shift());) await one(j); })); await browser.close();
  Object.assign(places, got); keep();
}

/** Where a window's three buttons are, in points: the middle of the red, the yellow and the green one, and how big a cover has to be. */
async function lights(png: string) {
  const W = 200, { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', png, '-vf', `crop=${W}:80:0:0,format=rgb24`, '-f', 'rawvideo', '-'], { encoding: 'buffer' }), found = [[(r: number, g: number, b: number) => r > 200 && g < 120 && b < 120], [(r: number, g: number, b: number) => r > 200 && g > 150 && b < 90], [(r: number, g: number, b: number) => r < 110 && g > 160 && b < 110]].map(([is]) => { const xs: number[] = [], ys: number[] = []; for (let i = 0; i < W * 80; i++) if (is(stdout[i * 3], stdout[i * 3 + 1], stdout[i * 3 + 2])) { xs.push(i % W); ys.push(Math.floor(i / W)); } return { x: (Math.min(...xs) + Math.max(...xs) + 1) / 4, y: (Math.min(...ys) + Math.max(...ys) + 1) / 4, r: (Math.max(...xs) - Math.min(...xs) + 1) / 4 }; });
  if (found.some((f) => !(f.r > 5 && f.r < 9)) || found[2].x - found[0].x > 60) throw Error(`${png}: its three buttons weren't found`);
  return { at: found.map((f) => f.x), y: found[0].y, r: Math.max(...found.map((f) => f.r)) + 2 };
}
async function app(slot: string, folder: string) {
  const o = entry(slot), got: Record<string, Size> = {};
  for (const f of readdirSync(folder).filter((f) => /^\d+(-dark)?\.png$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b) || a.length - b.length)) {
    const [, width, dark] = /^(\d+)(-dark)?/.exec(f)!, png = join(folder, f), [w, h] = (await run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', png])).stdout.split(',').map(Number);
    // The window's own round corners stay empty in the picture. The color of its top and of its bottom goes behind them.
    await save(png, `${slot}-${width}${dark && o.dark === 'too' ? '-dark' : ''}`); const it = got[width] ??= { h: Math.round(h / w * +width), under: [], over: [] }; it.under.push(await color(png, '8:2:80:ih-4')); it.over!.push(await color(png, '8:2:80:3'));
    const b = await lights(png), bar = await color(png, `2:2:${Math.round(b.at[1] + b.at[2]) - 1}:${Math.round(b.y * 2) - 1}`); (it.buttons ??= { ...b, bar: [] }).bar.push(bar);
  }
  places[slot] = got; keep(); console.log(slot, o.title, Object.keys(got).join(', '));
}

async function icon(slot: string, file: string) {
  const to = join(here, 'icons', entry(slot).icon);
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-map_metadata', '-1', '-frames:v', '1', '-vf', 'scale=128:128:flags=lanczos:force_original_aspect_ratio=decrease,format=rgba,pad=128:128:-1:-1:color=0x00000000', '-update', '1', to]);
  console.log(slot, to);
}

if (job === 'pages') await pages(rest); else if (job === 'app') await app(rest[0], rest[1]); else if (job === 'icon') await icon(rest[0], rest[1]);
else console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport')[0]);
