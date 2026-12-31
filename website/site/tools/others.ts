// The pictures of real pages and apps in the live window (src/others/, whose list says which).
//   node tools/others.ts pages [slot …]          each page on the list as anybody sees it who isn't signed in: a browser of its own with nothing in it, never
//                                                somebody's own. At each width a pane can have, light, and dark where the entry says so.
//   node tools/others.ts app <slot> <folder>     photographs of one app's window, <width>.png or <width>-dark.png, at twice the size
//   node tools/others.ts icon <slot> <file>      its icon, only made smaller
// Writes src/others/pictures/<slot>-<width>[-dark].avif, and what the site needs to know of them: src/others/places.json. Look at every picture before it's kept.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { OTHERS } from '../src/others/list.js';

type Size = { h: number, under: string[], links?: { to: string, at: number[] }[] };
const WIDTHS = [400, 540, 980, 1240], HEIGHT = 900; // a narrow pane or a phone's, half of the window, the window beside its sidebar, without it
const here = fileURLToPath(new URL('../src/others/', import.meta.url)), rough = mkdtempSync(join(tmpdir(), 'others-')), [, , job, ...rest] = process.argv;
const places = JSON.parse(readFileSync(here + 'places.json', 'utf8')) as Record<string, Record<string, Size>>;
const keep = () => writeFileSync(here + 'places.json', '{\n' + Object.entries(places).sort().map(([slot, sizes]) => ` "${slot}": {\n${Object.entries(sizes).map(([w, s]) => `  "${w}": ${JSON.stringify(s)}`).join(',\n')}\n }`).join(',\n') + '\n}\n');
const entry = (slot: string) => (OTHERS as any[]).find((o) => o.slot === slot) ?? (() => { throw Error(`${slot} isn't in src/others/list.js`); })();

/** The picture, small, with nothing in it but the picture. Says the color it ends in at the bottom, for a pane that's higher. */
function save(png: string, name: string) {
  const to = join(here, 'pictures', name + '.avif');
  execFileSync('avifenc', ['-q', '58', '-s', '3', '-y', '444', '--ignore-exif', '--ignore-xmp', '--ignore-icc', png, to], { stdio: 'ignore' });
  const [r, g, b] = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', png, '-vf', 'crop=8:2:0:ih-2,scale=1:1,format=rgb24', '-f', 'rawvideo', '-']);
  console.log(' ', name, Math.round(statSync(to).size / 1024) + ' KB');
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// A notice over a page is closed with its own cross, as anybody would. What an entry hides or keeps from loading, /credits/ says too (changed).
const CROSSES = ['.frb-close', '#frb-inline-close', '.cn-closeButton', '#centralNotice [title=Hide]', '.mw-dismissable-notice-close a', '.welcome .btn-close', '#sidebar .btn-close', 'text="Reject all"', 'text="Do not allow cookies"'];
async function pages(slots: string[]) {
  const list = (OTHERS as any[]).filter((o) => !o.app && (!slots.length || slots.includes(o.slot))), browser = await chromium.launch({ args: ['--use-mock-keychain'] });
  async function one(o: any) {
    const got: Record<string, Size> = {}, said: string[] = [];
    for (const width of WIDTHS) for (const dark of o.dark === 'too' ? [false, true] : [o.dark === 'only']) {
      const context = await browser.newContext({ locale: 'en-US', viewport: { width, height: HEIGHT }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' }), page = await context.newPage();
      for (const b of o.block ?? []) await page.route(b, (r) => r.abort());
      await page.goto(dark && o.darkUrl || o.url, { waitUntil: 'load', timeout: 40000 }).catch(() => {}); await page.waitForTimeout(3000);
      for (const q of CROSSES) for (const e of (await page.$$(q)).slice(0, 2)) await e.click({ timeout: 500 }).catch(() => {});
      if (o.hide) await page.addStyleTag({ content: `${o.hide}{display:none!important}` });
      await page.evaluate(() => { scrollTo(0, 0); (document.activeElement as HTMLElement | null)?.blur(); }); await page.waitForTimeout(900);
      if (await page.locator('input[type=password]:visible').count()) throw Error(`${o.slot}: this page asks for a password`);
      if (width === 980 && !dark) said.push(`its title is “${await page.title()}”`);
      const name = `${o.slot}-${width}${dark && o.dark === 'too' ? '-dark' : ''}`, png = join(rough, name + '.png'); await page.screenshot({ path: png, caret: 'hide', animations: 'disabled' });
      const links: { to: string, at: number[] }[] = [];
      for (const l of o.links ?? []) { const b = await page.locator(l.find).first().boundingBox({ timeout: 5000 }).catch(() => null); if (b && b.y + b.height < HEIGHT) links.push({ to: l.to, at: [b.x, b.y, b.width, b.height].map(Math.round) }); }
      const under = save(png, name); got[width] ??= { h: HEIGHT, under: [], ...(links.length && { links }) }; got[width].under.push(under); await context.close();
    }
    places[o.slot] = got; keep(); console.log(o.slot, o.url, said.join());
  }
  const waiting = [...list]; await Promise.all([0, 1, 2].map(async () => { for (let o; (o = waiting.shift());) await one(o); })); await browser.close();
}

function app(slot: string, folder: string) {
  const o = entry(slot), got: Record<string, Size> = {};
  for (const f of readdirSync(folder).filter((f) => /^\d+(-dark)?\.png$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b) || a.length - b.length)) {
    const [, width, dark] = /^(\d+)(-dark)?/.exec(f)!, png = join(folder, f), [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', png], { encoding: 'utf8' }).split(',').map(Number);
    const under = save(png, `${slot}-${width}${dark && o.dark === 'too' ? '-dark' : ''}`); got[width] ??= { h: Math.round(h / w * +width), under: [] }; got[width].under.push(under);
  }
  places[slot] = got; keep(); console.log(slot, o.title, Object.keys(got).join(', '));
}

function icon(slot: string, file: string) {
  const to = join(here, 'icons', entry(slot).icon);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-map_metadata', '-1', '-frames:v', '1', '-vf', 'scale=128:128:flags=lanczos:force_original_aspect_ratio=decrease,format=rgba,pad=128:128:-1:-1:color=0x00000000', '-update', '1', to]);
  console.log(slot, to);
}

if (job === 'pages') await pages(rest); else if (job === 'app') app(rest[0], rest[1]); else if (job === 'icon') icon(rest[0], rest[1]);
else console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport')[0]);
