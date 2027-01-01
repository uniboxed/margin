// The site's films, recorded from the live window itself (pages/window.astro: Margin's real page over made-up tabs, pages and apps), in WebKit, the
// engine Margin.app draws with. Its clock is held (tests/theme/film-spaces.ts), so every frame is exactly a 60th of a second after the one before
// and none is missed, however slow this Mac is. Nothing on this Mac's screen is recorded, and nothing of anyone's is in it.
//   npm run build && node tools/film.ts frames <folder> <play> [phone]     each frame that differs, as a PNG, and strip.json: which, and for how long
//   node tools/film.ts make <folder> <name> <width> [round]                those as src/films/<name>.mp4, .av1.mp4 and .webp (the first frame);
//                                                                          round: a play that can't end where it began fades into its first frame
//                                                                          near=x,y,width,height: only this part of the window, close up
//                                                                          size=width,height: with frames, a window of another size
//                                                                          from=seconds: where in the round it begins, so its first frame shows what it's about
// play: what the hand does (PLAYS in src/scripts/live/tour.js), once round. src/films/README.md has the commands for all of them.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';

const near = process.argv.find((a) => a.startsWith('near='))?.slice(5).split(',').map((n) => +n * 2), size = process.argv.find((a) => a.startsWith('size='))?.slice(5).split(',').map(Number), start = +(process.argv.find((a) => a.startsWith('from='))?.slice(5) ?? 0), site = fileURLToPath(new URL('..', import.meta.url)), [, , job, where = '.', name, more, round] = process.argv.filter((a) => !/^(near|from|size)=/.test(a)), folder = resolve(where), FRAME = 1000 / 60;
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };

async function frames(play: string, phone: boolean) {
  process.chdir(join(site, '../..')); const { holdClock } = await import('../../../tests/theme/film-spaces.ts'); // (which builds from the project's own folder)
  rmSync(folder, { recursive: true, force: true }); mkdirSync(folder, { recursive: true });
  const browser = await webkit.launch(), page = await browser.newPage({ viewport: size ? { width: size[0], height: size[1] } : phone ? { width: 620, height: 900 } : { width: 1240, height: 800 }, deviceScaleFactor: 2 }), wrong: string[] = [];
  page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
  // The built site, from its folder: no server.
  await page.route('http://margin.test/**', (r) => { let f = join(process.env.FILM_DIST ?? join(site, 'dist'), decodeURIComponent(new URL(r.request().url()).pathname)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); return existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: TYPES[extname(f)] ?? 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  // The same day and minute in every film; every closed root kept, for the clock (holdClock) and to see when something changes.
  await page.addInitScript(() => {
    const w = window as any, Real = Date, day = new Real(2026, 5, 13, 10, 9).getTime(); w.roots = new WeakMap(); w.touched = 0; w.film = []; // (film: what the mouse is to do)
    w.Date = class extends Real { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(day); } static now() { return day + performance.now(); } };
    const seen = new MutationObserver(() => { w.touched++; }), what = { subtree: true, childList: true, attributes: true, characterData: true }, attach = Element.prototype.attachShadow; w.every = [];
    Element.prototype.attachShadow = function (o) { const root = attach.call(this, o); w.roots.set(this, root); w.every.push(new WeakRef(root)); seen.observe(root, what); return root; };
    document.addEventListener('DOMContentLoaded', () => seen.observe(document, what));
    // The clock asks the document what moves: that's everything in Margin's own roots too (the first start, a card, a menu).
    const inRoots = () => w.every.map((r: WeakRef<ShadowRoot>) => r.deref()).filter((r: ShadowRoot) => r?.host.isConnected), all = Document.prototype.getAnimations;
    document.getAnimations = () => [...new Set<Animation>([...all.call(document), ...inRoots().flatMap((r: ShadowRoot) => r.getAnimations())])];
    // Whether the next frame can differ from this one.
    w.moving = () => { const was = w.touched; w.touched = 0; return was > 0 || document.getAnimations().some((a) => a.playState !== 'finished' && a.timeline === document.timeline); };
  });
  await page.goto('http://margin.test/window/' + (play === 'begin' ? '#first' : play === 'ask' || play === 'say' ? '#ask' : '')); await page.waitForSelector('html[data-ready]', { state: 'attached' });
  await page.evaluate(async () => { const m = (window as any).margin; await Promise.all(m.SPACES.map((s: any) => m.warm(s.theme))); await document.fonts.ready; }); await page.waitForTimeout(2500); // (the space beside the first is drawn ahead by then, as in the app)
  await holdClock(page); await page.evaluate((p) => (window as any).margin.tour.go(p), play);
  const tick = () => page.evaluate(async (ms) => { const w = window as any; await w.tick(ms); await Promise.all(w.every.flatMap((r: WeakRef<ShadowRoot>) => [...r.deref()?.querySelectorAll('.page img') ?? []]).filter((i: HTMLImageElement) => i.offsetWidth && !(i.complete && i.naturalWidth)).map((i: HTMLImageElement) => { i.loading = 'eager'; return i.decode().catch(() => {}); })); const a = w.margin.app.about; return { moving: w.moving(), rounds: w.margin.tour.rounds, drawn: a.themeDrawn === w.margin.app.theme && !a.swapsPending, mouse: w.film.splice(0) }; }, FRAME).then(async (at) => { for (const [what, x, y] of at.mouse) await (what === 'move' ? page.mouse.move(x, y) : what === 'down' ? page.mouse.down() : page.mouse.up()); return at; });
  // (A picture in a page that's still loading is waited for: with the clock held, no time passes in the film.)
  // From the middle of a rest to the same place one round later, so the end meets the beginning. (The round before it is drawn in the same way, and not kept: a photo stays as fine or as coarse as WebKit painted it while it last moved. The first start only comes once.)
  const first = play === 'begin' ? 1 : 2; let at = await tick(), still = 0; const before = async () => { still = at.moving ? 0 : still + 1; if (first > 1 && still < 3) { await page.screenshot({ caret: 'hide' }); await page.evaluate(() => { (window as any).touched = 0; }); } at = await tick(); };
  while (at.rounds < first) await before(); const into = play === 'themes' ? 130 : 0; for (let i = 0; i < into; i++) await before();
  const strip: { file: string, frames: number }[] = []; let n = 0, last = '', quiet = 0, checked = 0, after = 0;
  for (; (at.rounds <= first || after++ < into) && n < 60 * 60; n++) {
    // A picture of each frame that can differ, two more after it comes to rest, and one now and then to be sure.
    if (at.moving) quiet = 0; else quiet++;
    if (quiet < 3 || quiet % 20 === 0) {
      const png = await page.screenshot({ caret: 'hide' }); await page.evaluate(() => { (window as any).touched = 0; }); // (it hides the caret with a sheet of its own)
      const hash = createHash('sha1').update(png).digest('hex');
      if (hash === last) strip.at(-1)!.frames++; else { if (quiet >= 3) checked++; const file = `${String(strip.length).padStart(5, '0')}.png`; writeFileSync(join(folder, file), png); strip.push({ file, frames: 1 }); last = hash; }
    } else strip.at(-1)!.frames++;
    at = await tick();
  }
  await browser.close(); if (wrong.length) throw Error(wrong.join('\n'));
  const same = (a: string, b: string) => readFileSync(join(folder, a)).equals(readFileSync(join(folder, b)));
  writeFileSync(join(folder, 'strip.json'), JSON.stringify({ play, frames: n, strip }, null, 1));
  console.log(play, phone ? 'phone' : '', `${(n / 60).toFixed(1)} s, ${strip.length} pictures`, checked ? `(${checked} changed while it seemed to rest)` : '', same(strip[0].file, strip.at(-1)!.file) ? 'ends as it begins' : 'ends on another picture');
}

function make(name: string, width: string) {
  const { strip } = JSON.parse(readFileSync(join(folder, 'strip.json'), 'utf8')) as { strip: { file: string, frames: number }[] }, row = join(folder, 'row'), out = join(site, 'src/films', name);
  rmSync(row, { recursive: true, force: true }); mkdirSync(row); let n = 0; for (const { file, frames } of strip) for (let i = 0; i < frames; i++) linkSync(join(folder, file), join(row, `${String(n++).padStart(5, '0')}.png`));
  const begin = join(row, `${String(Math.round(start * 60)).padStart(5, '0')}.png`), turned = start ? `split[head][tail];[tail]trim=start=${start},setpts=PTS-STARTPTS[t];[head]trim=end=${start},setpts=PTS-STARTPTS[h];[t][h]concat=n=2:v=1,` : '';
  const part = near ? `crop=${near[2]}:${near[3]}:${near[0]}:${near[1]},` : '', looks = `${part}scale=${width}:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`, FADE = .4;
  const from = ['-y', '-loglevel', 'error', '-framerate', '60', '-i', join(row, '%05d.png'), ...(round ? ['-loop', '1', '-framerate', '60', '-t', String(FADE), '-i', join(folder, strip[0].file), '-filter_complex', `[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]xfade=transition=fade:duration=${FADE}:offset=${n / 60 - FADE},${turned}${looks}`] : ['-filter_complex', `[0:v]${turned}${looks}`]), '-an', '-map_metadata', '-1', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-movflags', '+faststart'];
  execFileSync('ffmpeg', [...from, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '23', '-g', '600', '-bf', '3', '-tune', 'animation', out + '.mp4'], { stdio: 'inherit' });
  execFileSync('ffmpeg', [...from, '-c:v', 'libsvtav1', '-preset', '4', '-crf', '46', '-g', '600', '-svtav1-params', 'scm=2:tune=0', out + '.av1.mp4'], { stdio: 'inherit' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', begin, '-vf', `${part}scale=${width}:-2:flags=lanczos`, join(folder, 'first.png')]); execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', '-metadata', 'none', join(folder, 'first.png'), '-o', out + '.webp']);
  rmSync(row, { recursive: true }); for (const e of ['.mp4', '.av1.mp4', '.webp']) console.log(name + e, Math.round(statSync(out + e).size / 1024), 'KB');
}

if (job === 'frames') await frames(name, more === 'phone'); else if (job === 'make') make(name, more ?? '1984'); else console.log('node tools/film.ts frames <folder> <play> [phone] | make <folder> <name> <width> [round]');
