// The picture in the window that Margin's download opens (Margin.dmg, scripts/disk-image.sh), and behind the same step in
// Margin itself (app/platforms/macos/updates/MoveIn.swift): Margin's own window under the logo's sky. The app waits in
// its margin, and Applications is the page. Run on a Mac after a change here: `npm run disk-picture`. Writes, into
// app/platforms/macos/disk-image/:
//   picture.png, picture@2x.png   for the Finder, which draws the two icons and their names over it
//   move-in.webp                  without the line at the bottom, which Margin says itself there
//   volume.icns                   the disk's own icon: the logo's round sky
// The Finder writes an icon's name in black over a picture, whatever the Mac's appearance (looked at on 27.3, dark): so
// both stand where the ground is light. Somebody's Finder can have its tab, path and status bars on, and then shows some
// 120 points less: what has to be read or pressed is in the upper 340. Where the icons stand: settings.py there, and
// MoveIn.swift `places`, the same as here (tests/disk-image.test.ts).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { APP_ICON, appIconOf } from '../app/shared/ui/app-icons.ts';

/** In points from the top left: the window's inside, and the middles of the app's icon and the folder's (128 points each). */
export const DISK = { size: [720, 440], app: [116, 160], folder: [468, 200] } as const;
const [W, H] = DISK.size, [X, Y] = DISK.app, PAGE = 232; // PAGE: where the page begins
const OUT = new URL('../app/platforms/macos/disk-image/', import.meta.url);

const font = (name: string) => `@font-face{font-family:${name};src:url(data:font/woff2;base64,${readFileSync(new URL(`../website/site/public/fonts/${name}.woff2`, import.meta.url)).toString('base64')})}`;
/** Always the same stars. */
function stars(many: number, low: number) {
  let seed = 11;
  const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: many }, () => {
    const y = any() ** 1.6 * low;
    return `<circle cx="${(any() * W).toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.35 + any() * 0.8).toFixed(2)}" fill="#fff" opacity="${((1 - y / low) * (0.35 + any() * 0.6)).toFixed(2)}"/>`;
  }).join('');
}
const pen = (d: string, width: number) => `<path d="${d}" fill="none" stroke="#e2603a" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const tabs = [['#3f72cc', 96], ['#ef9a5c', 70], ['#6fae84', 112]].map(([color, width], i) => `<i style="left:22px;top:${272 + i * 33}px;width:188px;height:27px;border-radius:9px;background:rgba(255,255,255,${i ? 0.2 : 0.62})${i ? '' : ';box-shadow:0 1px 3px rgba(10,19,48,.12)'}"></i>
  <i style="left:31px;top:${279 + i * 33}px;width:13px;height:13px;border-radius:4px;background:${color};opacity:.9"></i><i style="left:52px;top:${282 + i * 33}px;width:${width}px;height:7px;border-radius:4px;background:rgba(18,34,80,${i ? 0.3 : 0.42})"></i>`).join('');
const spaces = [0, 1, 2].map((i) => `<i style="left:${X - 18.5 + i * 15}px;top:409px;width:7px;height:7px;border-radius:50%;background:rgba(18,34,80,${i ? 0.25 : 0.7})"></i>`).join('');
const html = (line: string) => `<style>${font('mynerve')}${font('alegreya-sans-medium')}
body{margin:0;width:${W}px;height:${H}px;overflow:hidden;position:relative;background:linear-gradient(#0a1330,#17306a 15%,#3f72cc 35%,#86b4f7 56%,#cfe1fa 78%,#fbf3e8)}
svg{position:absolute;inset:0}i{position:absolute}.page{left:${PAGE}px;top:12px;right:12px;bottom:12px;border-radius:14px;background:linear-gradient(#fffdf9,#fcf6ea);box-shadow:0 12px 34px rgba(6,14,40,.3),0 1px 3px rgba(6,14,40,.18)}
p{position:absolute;left:${PAGE}px;right:12px;margin:0;text-align:center}.hand{top:34px;font:28px/1.2 mynerve;color:#17306a;transform:rotate(-1.2deg)}.line{top:314px;font:17.5px/1.36 alegreya-sans-medium;color:#55638c}</style>
<svg width="${W}" height="${H}"><filter id="soft" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="14 7"/></filter>
<radialGradient id="glow"><stop offset="0" stop-color="#bcd6ff" stop-opacity=".6"/><stop offset=".5" stop-color="#86b4f7" stop-opacity=".28"/><stop offset="1" stop-color="#5c8fe6" stop-opacity="0"/></radialGradient>
${stars(110, 150)}<circle cx="${X}" cy="${Y}" r="128" fill="url(#glow)"/><g fill="#fff" filter="url(#soft)"><ellipse cx="70" cy="398" rx="150" ry="9" opacity=".6"/><ellipse cx="190" cy="372" rx="90" ry="6" opacity=".4"/></g></svg>
${tabs}${spaces}<i class="page"></i>
<svg width="${W}" height="${H}">${pen('M189 127C234 86 324 86 383 148', 3)}${pen('M192 126C240 88 326 90 382 147', 1.1)}${pen('M362 147C371 148 378 149 384 149C384 142 384 135 383 127', 3)}</svg>
<p class="hand">Out of the margin, into Applications.</p>${line && `<p class="line">${line}</p>`}`;

/** The logo's round opening alone, as a disk. */
const round = (size: number) => `<style>body{margin:0}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}" style="display:block"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${appIconOf(APP_ICON).sky.split(',').map((s, i, all) => { const [color, at] = s.split(' '); return `<stop offset="${at ?? (i / (all.length - 1))}" stop-color="${color}"/>`; }).join('')}</linearGradient></defs>
<circle cx="512" cy="530" r="436" fill="#0a1330" opacity=".22"/><circle cx="512" cy="512" r="436" fill="${appIconOf(APP_ICON).tile}"/><circle cx="512" cy="512" r="372" fill="url(#sky)"/></svg>`;

async function draw() {
  const browser = await chromium.launch({ args: ['--use-mock-keychain'] });
  const temp = mkdtempSync(join(tmpdir(), 'margin-disk-'));
  try {
    const shot = async (content: string, width: number, height: number, scale: number) => {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
      await page.setContent(content);
      await page.evaluate(() => document.fonts.ready);
      const png = await page.screenshot({ omitBackground: true });
      await page.close();
      return png;
    };
    const finder = html('Drag Margin onto the folder, then open it from there.');
    writeFileSync(new URL('picture.png', OUT), await shot(finder, W, H, 1));
    writeFileSync(new URL('picture@2x.png', OUT), await shot(finder, W, H, 2));
    const page = await browser.newPage(), bare = (await shot(html(''), W, H, 2)).toString('base64');
    writeFileSync(new URL('move-in.webp', OUT), Buffer.from(await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      c.getContext('2d')!.drawImage(img, 0, 0);
      return c.toDataURL('image/webp', 0.95).split(',')[1];
    }, bare), 'base64'));
    const set = join(temp, 'volume.iconset');
    mkdirSync(set);
    for (const points of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) writeFileSync(join(set, `icon_${points}x${points}${scale === 2 ? '@2x' : ''}.png`), await shot(round(points), points, points, scale));
    execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', fileURLToPath(new URL('volume.icns', OUT))]);
  } finally {
    await browser.close();
    rmSync(temp, { recursive: true, force: true });
  }
}
if (import.meta.main) await draw();
