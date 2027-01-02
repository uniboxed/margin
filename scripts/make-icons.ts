// Margin's icon in every size and place it's used, and the skies a person can choose instead, from one list
// (app/shared/ui/app-icons.ts). `npm run icons`: on a Mac with Xcode, whose Icon Composer gives the tile macOS's own shape and
// edge; Playwright's Chromium paints the sky. Writes:
//   brand/margin-logo/          the logo (README.md there: which file is for what): png/, svg/, web/, macos/AppIcon.appiconset
//                               (Margin.app's, put in by make-xcode.sh) and macos/Margin.icon; beside the name from
//                               wordmark.svg, which stays as it is
//   brand/margin-logo/choices/  every sky at 512 px, as the Dock shows it (scripts/build.ts puts them in the app)
//   extension/icons/            the browsers' lists and buttons, to its edges
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { APP_ICON, APP_ICONS, type AppIcon } from '../app/shared/ui/app-icons.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const COMPOSER = '/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool';
const LOGO = at('brand/margin-logo');
const R = 368; // the opening, on a tile of 1024

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The stops, with many small eased ones between them, so no band shows. */
function stops(sky: string) {
  const given = sky.split(',').map((s, i, all) => { const [c, p] = s.split(' '); return { c: rgb(c), o: p ? parseFloat(p) / 100 : i / (all.length - 1) }; });
  return Array.from({ length: 41 }, (_, k) => {
    const o = k / 40, n = Math.max(1, given.findIndex((g) => g.o >= o)), [a, b] = [given[n - 1], given[n]], t = (o - a.o) / (b.o - a.o);
    return `<stop offset="${o.toFixed(3)}" stop-color="#${a.c.map((v, i) => Math.round(v + (b.c[i] - v) * t).toString(16).padStart(2, '0')).join('')}"/>`;
  }).join('');
}
/** The opening alone: the sky, the shade its edge throws on it, the light on the edge below. */
const opening = (icon: AppIcon) => `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops(icon.sky)}</linearGradient>`
  + `<linearGradient id="light" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>`
  + `<clipPath id="round"><circle cx="512" cy="512" r="${R}"/></clipPath><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="26"/></filter></defs>`
  + `<circle cx="512" cy="516" r="${R + 5}" fill="url(#light)"/><g clip-path="url(#round)"><circle cx="512" cy="512" r="${R}" fill="url(#sky)"/>`
  + `<path d="M0 0H1024V1100H0Z M512 ${512 - R + 34}a${R + 14} ${R + 14} 0 1 0 .1 0Z" fill-rule="evenodd" fill="#040816" opacity=".${icon.id === APP_ICON ? 8 : 7}" filter="url(#soft)"/></g>`;
const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${inner}</svg>\n`;

const temp = mkdtempSync(join(tmpdir(), 'margin-icons-'));
const browser = await chromium.launch({ args: ['--use-mock-keychain'] });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  const tiles = new Map<string, Buffer>();
  for (const icon of APP_ICONS) {
    const doc = join(temp, `${icon.id}.icon`), out = join(temp, `${icon.id}.png`);
    mkdirSync(join(doc, 'Assets'), { recursive: true });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:1024px;height:1024px}</style>${svg(opening(icon))}`);
    await page.locator('svg').screenshot({ path: join(doc, 'Assets/opening.png'), omitBackground: true });
    writeFileSync(join(doc, 'icon.json'), JSON.stringify({
      fill: { solid: `srgb:${rgb(icon.tile).map((v) => (v / 255).toFixed(5)).join(',')},1.00000` },
      groups: [{ layers: [{ 'image-name': 'opening.png', name: 'opening', glass: false }], shadow: { kind: 'none', opacity: 0.5 }, specular: false, translucency: { enabled: false, value: 0.5 } }],
      'supported-platforms': { squares: 'shared' },
    }, null, 1) + '\n');
    execFileSync(COMPOSER, [doc, '--export-image', '--output-file', out, '--platform', 'macOS', '--rendition', 'Default', '--width', '1024', '--height', '1024', '--scale', '1'], { stdio: 'ignore' });
    tiles.set(icon.id, readFileSync(out));
  }
  // `room`: macOS's own margin round a tile (824 of 1024) with its soft shadow; else the tile to its edges.
  const draw = async (id: string, size: number, room: boolean, type = 'image/png', ground = '') => Buffer.from(await page.evaluate(async ({ data, size, room, type, ground }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    // (Halved step by step, then to the size: a small one stays sharp and even.)
    let from: CanvasImageSource = img, side = 1024;
    const body = room ? 2 * Math.ceil(size * 412 / 1024) : size; // (whole pixels, as much of them at each side)
    while (side / 2 >= body) { const c = new OffscreenCanvas(side / 2, side / 2), x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, side / 2, side / 2); from = c; side /= 2; }
    const c = document.createElement('canvas'), x = c.getContext('2d')!;
    c.width = c.height = size;
    x.imageSmoothingQuality = 'high';
    if (ground) { x.fillStyle = ground; x.fillRect(0, 0, size, size); }
    if (room && size >= 64) { x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = size * 24 / 1024; x.shadowOffsetY = size * 10 / 1024; }
    x.drawImage(from, (size - body) / 2, (size - body) / 2, body, body);
    return c.toDataURL(type, 0.95).split(',')[1];
  }, { data: tiles.get(id)!.toString('base64'), size, room, type, ground }), 'base64');

  for (const d of ['png', 'svg', 'web', 'choices', 'macos']) rmSync(join(LOGO, d), { recursive: true, force: true });
  for (const d of ['png', 'svg', 'web', 'choices', 'macos/AppIcon.appiconset', 'macos/Margin.icon/Assets']) mkdirSync(join(LOGO, d), { recursive: true });
  const dawn = APP_ICONS.find((i) => i.id === APP_ICON)!;
  for (const size of [16, 32, 64, 128, 256, 512, 1024]) {
    writeFileSync(join(LOGO, `png/margin-icon-${size}.png`), await draw(APP_ICON, size, true));
    writeFileSync(join(LOGO, `png/margin-icon-full-${size}.png`), await draw(APP_ICON, size, false));
  }
  const images: object[] = [];
  for (const points of [16, 32, 128, 256, 512]) for (const scale of [1, 2]) {
    const filename = `icon_${points}x${points}${scale === 2 ? '@2x' : ''}.png`;
    writeFileSync(join(LOGO, 'macos/AppIcon.appiconset', filename), await draw(APP_ICON, points * scale, true));
    images.push({ size: `${points}x${points}`, idiom: 'mac', filename, scale: `${scale}x` });
  }
  writeFileSync(join(LOGO, 'macos/AppIcon.appiconset/Contents.json'), JSON.stringify({ images, info: { version: 1, author: 'xcode' } }, null, 2) + '\n');
  copyFileSync(join(temp, `${APP_ICON}.icon/icon.json`), join(LOGO, 'macos/Margin.icon/icon.json'));
  copyFileSync(join(temp, `${APP_ICON}.icon/Assets/opening.png`), join(LOGO, 'macos/Margin.icon/Assets/opening.png'));
  for (const icon of APP_ICONS) writeFileSync(join(LOGO, `choices/${icon.id}.webp`), await draw(icon.id, 512, true, 'image/webp'));

  const tile = `<rect width="1024" height="1024" rx="230" fill="${dawn.tile}"/>${opening(dawn)}`, vector = svg(tile);
  writeFileSync(join(LOGO, 'svg/margin-icon.svg'), vector);
  // (One colour, for a stamp or a print of one ink: the tile with its opening cut out.)
  for (const [name, ink] of [['black', '#000'], ['white', '#fff']]) {
    writeFileSync(join(LOGO, `svg/margin-mark-${name}.svg`), svg(`<path fill="${ink}" fill-rule="evenodd" d="M230 0H794A230 230 0 0 1 1024 230V794A230 230 0 0 1 794 1024H230A230 230 0 0 1 0 794V230A230 230 0 0 1 230 0ZM512 ${512 - R}a${R} ${R} 0 1 0 .1 0Z"/>`));
  }
  // The logo beside the name (Alegreya Sans Bold, outlined, its small letters on the tile's middle): on light, on dark, and as a page's picture
  // when shared.
  const word = readFileSync(join(LOGO, 'wordmark.svg'), 'utf8').match(/ d="([^"]+)"/)![1];
  const beside = (ink: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2657 730"><g transform="scale(${730 / 1024})">${tile}</g><path transform="translate(905 108.37)" d="${word}" fill="${ink}"/></svg>\n`;
  writeFileSync(join(LOGO, 'svg/margin-lockup.svg'), beside('#14274E'));
  writeFileSync(join(LOGO, 'svg/margin-lockup-white.svg'), beside('#FBFAF6'));
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<style>body{margin:0;height:630px;display:grid;place-items:center;background:${dawn.tile}}img{width:800px}</style><img src="data:image/svg+xml;base64,${Buffer.from(beside('#14274E')).toString('base64')}">`);
  writeFileSync(join(LOGO, 'web/og-image.png'), await page.screenshot());
  writeFileSync(join(LOGO, 'web/favicon.svg'), vector);
  writeFileSync(join(LOGO, 'web/apple-touch-icon.png'), await draw(APP_ICON, 180, false, 'image/png', dawn.tile));
  // (An .ico of PNGs: a header, an entry each, then the pictures.)
  const parts = await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await draw(APP_ICON, size, false) })));
  const head = Buffer.alloc(6 + 16 * parts.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(parts.length, 4);
  let offset = head.length;
  parts.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size, e); head.writeUInt8(size, e + 1); head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  writeFileSync(join(LOGO, 'web/favicon.ico'), Buffer.concat([head, ...parts.map((p) => p.png)]));
  for (const size of [16, 32, 48, 96, 128, 256, 512]) writeFileSync(at(`extension/icons/icon-${size}.png`), await draw(APP_ICON, size, false));
} finally {
  await browser.close();
  rmSync(temp, { recursive: true, force: true });
}
