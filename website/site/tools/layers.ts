// The layers of the homepage's first screen (src/scripts/layers.js): Margin's own part of the window, with real openings where the page and the app
// stand, once in each theme it goes through there. Taken from the live window in WebKit, as the films are (tools/film.ts). The page and the app are no
// pictures: they're the live window's own (src/components/Layers.astro).
//   npm run build && node tools/layers.ts && npm run build     src/films/layers/<theme>[-phone].avif and .webp, and src/data/layers.json: where the openings are
// Make them again when the interface or one of these themes changes.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';

const THEMES = process.argv[2]?.split(',') ?? ['arcadia', 'dots', 'crowd', 'material']; // the first is the one the live window starts in
const site = fileURLToPath(new URL('..', import.meta.url)), out = join(site, 'src/films/layers'), rough = mkdtempSync(join(tmpdir(), 'layers-'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const browser = await webkit.launch(), wrong: string[] = [];

async function take(phone: boolean) {
  const [width, height] = phone ? [620, 900] : [1240, 800], page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 }), spots: Record<string, number[][]> = {};
  page.on('pageerror', (e) => wrong.push(e.message));
  await page.route('http://margin.test/**', (r) => { let f = join(site, 'dist', decodeURIComponent(new URL(r.request().url()).pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); return existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: TYPES[extname(f)] ?? 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  // (the same minute as in the films, for a theme with a clock)
  await page.addInitScript(() => { const Real = Date, day = new Real(2026, 5, 13, 10, 9).getTime(); (window as any).Date = class extends Real { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(day); } static now() { return day + performance.now(); } }; });
  await page.goto('http://margin.test/window/'); await page.waitForSelector('html[data-ready]', { state: 'attached' });
  for (const theme of THEMES) {
    await page.evaluate(async (t) => { const m = (window as any).margin; await m.warm(t); m.tour.stop(); m.tour.stand('weekend', t); }, theme);
    for (let i = 0; i < 80 && !await page.evaluate((t) => { const a = (window as any).margin.app.about; return a.themeDrawn === t && !a.swapsPending; }, theme); i++) await page.waitForTimeout(100);
    await page.waitForTimeout(1200);
    const rects = await page.evaluate(() => { const r = [...document.querySelector('#pages')!.shadowRoot!.querySelectorAll<HTMLElement>('.page')].map((e) => ({ app: !!e.querySelector('.app'), b: e.getBoundingClientRect() })); return r.sort((a, b) => +a.app - +b.app).map(({ b }) => [b.x, b.y, b.width, b.height]); });
    await page.evaluate(() => { for (const id of ['#pages', '#base']) document.querySelector<HTMLElement>(id)!.style.visibility = 'hidden'; document.documentElement.style.background = 'transparent'; });
    const png = await page.screenshot({ omitBackground: true, caret: 'hide' }), name = theme + (phone ? '-phone' : ''); writeFileSync(join(rough, name + '.png'), png);
    // How round an opening is: how far in from its corner the picture is still there.
    const round = await page.evaluate(async ({ data, rects }) => { const i = new Image(); i.src = 'data:image/png;base64,' + data; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!; c.drawImage(i, 0, 0); return rects.map(([x, y, w, h]) => { const cut = [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]].map(([x, y, a, b]) => { let n = 0; while (n < 80 && c.getImageData(Math.round(x * 2 + a * (n + .5) - .5), Math.round(y * 2 + b * (n + .5) - .5), 1, 1).data[3] > 127) n++; return n / 2; }); return cut.sort((a, b) => a - b).map((n) => Math.round(n / (1 - Math.SQRT1_2)))[2]; }); }, { data: png.toString('base64'), rects });
    if (Math.min(...round) > 60) throw Error(`${name}: its openings aren't open`);
    spots[theme] = rects.map((r) => [...r.map((v) => +v.toFixed(1)), Math.min(...round)]); // (the ring round the one in front makes its corners look rounder)
    await page.evaluate(() => { for (const id of ['#pages', '#base']) document.querySelector<HTMLElement>(id)!.style.visibility = ''; document.documentElement.style.background = ''; });
    const small = join(rough, 'small.png'); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(rough, name + '.png'), '-vf', `scale=${phone ? 930 : 1984}:-2:flags=lanczos,format=rgba`, small]);
    execFileSync('avifenc', ['-q', '62', '--qalpha', '80', '-s', '2', '-y', '444', '--ignore-exif', '--ignore-xmp', '--ignore-icc', small, join(out, name + '.avif')], { stdio: 'ignore' }); execFileSync('cwebp', ['-quiet', '-q', '84', '-m', '6', '-metadata', 'none', small, '-o', join(out, name + '.webp')]);
    console.log(name, ['.avif', '.webp'].map((e) => Math.round(statSync(join(out, name + e)).size / 1024) + ' KB').join(', '), JSON.stringify(spots[theme]));
  }
  await page.close(); return spots;
}

const [wide, phone] = await Promise.all([take(false), take(true)]);
await browser.close(); rmSync(rough, { recursive: true }); if (wrong.length) throw Error(wrong.join('\n'));
writeFileSync(join(site, 'src/data/layers.json'), JSON.stringify({ wide, phone }) + '\n');
