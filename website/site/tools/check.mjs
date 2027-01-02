// Whether the site is fit to be seen:
//   node tools/check.mjs                        the built one (dist/): every link leads somewhere, nothing of anyone's is in it, every page says what it is
//   node tools/check.mjs https://margin.style   the live one: it answers as it should, and nothing was added to it on the way
//   … --links                                   the links to other sites too
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OTHERS, OWNERS, WITHOUT } from '../src/others/list.js';

const wrong = [], bad = (...a) => wrong.push(a.join(' ')), dist = fileURLToPath(new URL('../dist', import.meta.url)), live = process.argv.find(a => a.startsWith('http')), HTML = /href="([^"]+)"|src="([^"]+)"|srcset="([^"\s]+)|poster="([^"]+)"|content="(https?:[^"]+)"/g;
// The card for a new version opens that version's place on the changelog, https://margin.style/changelog/#v0-2-1 (docs/UPDATES.md). That address is in every
// copy of Margin given out, so it stays as it is for good, and a version has its place before its release is public: every one with notes in docs/releases/, and
// the one the app is now. (0.1 had no card.)
const project = fileURLToPath(new URL('../../../', import.meta.url)), VERSIONS = [...new Set([...readdirSync(project + 'docs/releases').map(f => f.replace(/\.md$/, '')), /^version = "([\d.]+)"/m.exec(readFileSync(project + 'Cargo.toml', 'utf8'))?.[1]])].filter(v => /^\d+\.\d+\.\d+$/.test(v));
function places(html, where) {
  if (!VERSIONS.length) bad('no version found in docs/releases or Cargo.toml: the check of the changelog needs one'); const ids = [...html.matchAll(/<article\b[^>]*\sid="([^"]+)"/g)].map(m => m[1]);
  for (const v of VERSIONS) if (!ids.includes('v' + v.replaceAll('.', '-'))) bad(where, `has no place for ${v}: Margin opens #v${v.replaceAll('.', '-')} (src/data/releases.js)`); for (const i of ids) if (!/^v\d+-\d+-\d+$/.test(i)) bad(where, 'has a place Margin can’t open:', '#' + i);
}
const get = (u, more) => fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15', ...more }, signal: AbortSignal.timeout(15000) });

if (live) {
  const home = live.replace(/\/$/, ''), name = new URL(home).host;
  for (const [p, code] of [['/', 200], ['/features/', 200], ['/themes/', 200], ['/privacy/', 200], ['/changelog/', 200], ['/window/', 200], ['/sitemap.xml', 200], ['/robots.txt', 200], ['/og-image.png', 200], ['/favicon.ico', 200], ['/no-such-page', 404]]) {
    const r = await get(home + p), text = await r.text(); if (r.status !== code) bad(p, 'answers', r.status); if (/cloudflareinsights|googletagmanager|google-analytics/.test(text)) bad(p, 'has an analytics script in it'); if (!r.headers.get('content-security-policy')) bad(p, 'comes without its headers');
    if (p === '/changelog/') places(text, 'the changelog that is live'); if (p === '/no-such-page' && text.length < 500) bad('the 404 page is empty');
  }
  for (const u of [`http://${name}/`, `https://www.${name}/`]) { const r = await get(u); if (![301, 308].includes(r.status) || r.headers.get('location') !== `https://${name}/`) bad(u, 'answers', r.status, r.headers.get('location')); }
} else {
  const files = []; (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(dist);
  const pages = files.filter(f => f.endsWith('.html')), ids = f => new Set([...readFileSync(f, 'utf8').matchAll(/\sid="([^"]+)"/g)].map(m => m[1])), out = new Set();
  for (const f of pages) {
    const html = readFileSync(f, 'utf8'), at = f.slice(dist.length); if (!/<title>[^<]{4,}/.test(html)) bad(at, 'has no title'); if (!/<html lang=/.test(html)) bad(at, 'has no language'); if (!html.includes('noindex') && !(html.includes('rel="canonical"') && html.includes('og:image') && html.includes('name="description"'))) bad(at, 'lacks its description, address or picture');
    for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt[=\s>]/.test(m[0])) bad(at, 'has a picture without words:', m[0].slice(0, 90));
    for (const m of html.matchAll(HTML)) {
      const to = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]).replaceAll('&amp;', '&'); if (/^(data|blob):/.test(to) || /\.example\//.test(to)) continue; if (/^http/.test(to) && new URL(to).origin !== 'https://margin.style') { out.add(to); continue; }
      const u = new URL(to, 'https://margin.style' + at.replace(/index\.html$/, '')); let g = join(dist, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) g = join(g, 'index.html'); else if (!extname(g)) bad(at, 'links to a folder without its slash:', to); if (!existsSync(g)) bad(at, 'leads nowhere:', to); else if (u.hash.length > 1 && g.endsWith('.html') && !ids(g).has(u.hash.slice(1))) bad(at, 'no such place:', to);
    }
  }
  // The address as the app writes it, and a place for every version.
  const app = readFileSync(project + 'app/platforms/macos/updates/ShellUpdates.swift', 'utf8'); if (!app.includes(String.raw`"https://margin.style/changelog/#v\(version.replacingOccurrences(of: ".", with: "-"))"`)) bad('the app opens another address than https://margin.style/changelog/#v0-2-1 for what’s new: look at notes() in ShellUpdates.swift');
  places(readFileSync(join(dist, 'changelog/index.html'), 'utf8'), 'the changelog');
  // What belongs to others: every file is on the list, every entry says whose it is and where it's from, and what's taken out is really gone (src/others/list.js).
  const theirs = fileURLToPath(new URL('../src/others/', import.meta.url)), spots = JSON.parse(readFileSync(theirs + 'places.json', 'utf8')), asked = new Set();
  for (const o of OTHERS) {
    const who = o.slot ?? o.title; for (const k of ['slot', 'owner', 'title', ...(o.icon === false ? [] : ['icon']), 'when', 'license', ...(o.say === false ? [] : ['say']), ...(o.app ? [] : ['url'])]) if (!o[k]) bad('others:', who, 'doesn’t say its', k); if (!OWNERS[o.owner]?.name || !OWNERS[o.owner]?.link || !OWNERS[o.owner]?.rule) bad('others:', who, 'has no owner with a name, a link and a rule'); if (!/^\d{4}-\d\d-\d\d$/.test(o.when)) bad('others:', who, 'has no day');
    const its = [...(o.icon ? [`icons/${o.icon}`] : []), ...Object.keys(spots[o.slot] ?? {}).flatMap(w => [`pictures/${o.slot}-${w}.avif`, ...(o.dark === 'too' ? [`pictures/${o.slot}-${w}-dark.avif`] : [])])]; if (!its.some(f => f.startsWith('pictures/'))) bad('others:', who, 'has no pictures');
    for (const f of its) { asked.add(f); if (!existsSync(theirs + f)) bad('others:', f, 'is missing'); if (WITHOUT.includes(o.owner) ? existsSync(join(dist, 'others', f)) && !OTHERS.some(x => !WITHOUT.includes(x.owner) && x.icon === o.icon && f.startsWith('icons/')) : !existsSync(join(dist, 'others', f))) bad('others:', f, WITHOUT.includes(o.owner) ? 'goes out, though its owner is taken out' : 'doesn’t go out with the site'); }
  }
  for (const d of ['icons', 'pictures']) for (const f of existsSync(theirs + d) ? readdirSync(theirs + d) : []) if (!f.startsWith('.') && !asked.has(`${d}/${f}`)) bad('others:', `${d}/${f}`, 'isn’t on the list'); for (const f of files) if (f.startsWith(join(dist, 'others') + '/') && !asked.has(f.slice(join(dist, 'others').length + 1))) bad('others:', f.slice(dist.length), 'goes out without being on the list'); for (const slot of Object.keys(spots)) if (!OTHERS.some(o => o.slot === slot)) bad('others:', slot, 'has places but isn’t on the list');
  if (OTHERS.some(o => !WITHOUT.includes(o.owner)) !== existsSync(join(dist, 'credits/index.html'))) bad('/credits/ and the list don’t agree');
  // Nobody's name or folder; no other maker's browser Margin learned from; no themes that are gone; nothing left to fill in.
  const git = k => { try { return execFileSync('git', ['config', k], { encoding: 'utf8' }).trim(); } catch { return ''; } }, mine = [homedir(), userInfo().username, '/Users/', git('user.email'), ...git('user.name').split(' ')].filter(w => w.length > 3), words = /\b(Neubrutalism|Zen Browser|Dia Browser|Vivaldi|SigmaOS|lorem ipsum|TODO|FIXME)\b/i;
  for (const f of files) { const b = readFileSync(f), text = b.toString('latin1'), at = f.slice(dist.length); for (const w of mine) if (text.toLowerCase().includes(w.toLowerCase())) bad(at, 'has', JSON.stringify(w), 'in it'); if (/\.html$/.test(f) && words.test(text)) bad(at, 'says', words.exec(text)[0]); if (/\.(webp|png|jpg)$/.test(f) && /EXIF|<x:xmpmeta/.test(text)) bad(at, 'has notes about how it was made'); }
  if (process.argv.includes('--links')) await Promise.all([...out].map(async u => { const r = await get(u).catch(e => ({ status: e.message })); if (r.status >= 400 || typeof r.status === 'string') bad('elsewhere:', u, r.status); }));
  const size = p => Math.round(files.filter(f => f.slice(dist.length).startsWith(p)).reduce((n, f) => n + statSync(f).size, 0) / 1024); console.log(pages.length, 'pages,', files.length, 'files,', out.size, 'links elsewhere; films', Math.round(files.filter(f => f.endsWith('.mp4')).reduce((n, f) => n + statSync(f).size, 0) / 1024), 'KB, Margin', size('/margin/app.js'), 'KB, themes', size('/margin/themes'), 'KB');
}
if (wrong.length) { console.error([...new Set(wrong)].join('\n')); process.exit(1); } console.log('all right');
