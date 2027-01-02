// Reads out the parts of Arcadia's window a look can own (scripts/look-parts.ts; the guide: ui/themes/README.md "Margin's
// looks").
//   node scripts/look-part.ts                   every part: what it is, and how much of a look's sheet Arcadia's takes
//   node scripts/look-part.ts <part>            one to start from: Arcadia's HTML, what it does, every rule for it, its states
//   node scripts/look-part.ts --own <id> <part> make it that look's: Arcadia's HTML to change, and look.css's own rules for it, in <id>/parts/
//   node scripts/look-part.ts --shape           other shapes of window: a taskbar, a title bar, another order in the sidebar
//   node scripts/look-part.ts --shape <id> <shape>  give that look one to start from: its parts and its rules
//   node scripts/look-part.ts --check [<id>]    what the parts a look owns have lost (what they do, and what the store's
//                                               options find in them), and how much room it has left
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { LIMITS } from '../app/shared/ui/sanitize.ts';
import { ARCADIA_LOOKS } from '../app/shared/ui/themes/packages.ts';
import { builtinThemeCss, builtinThemeHtml, minifyThemeCss } from './build.ts';
import { optionsLostBy } from './look-options.ts';
import { FOUND, LOOK_PARTS, LOOK_SHAPES, SHARED, functionsOf, lostBy, ownParts, rulesFor, shapeFor, statesOf, templateParts, themeText, withoutUnplayed } from './look-parts.ts';

const [what, id, wanted] = process.argv.slice(2);
const isLook = () => { if (!Object.hasOwn(ARCADIA_LOOKS, id)) throw new Error(`${id} isn't a look (${Object.keys(ARCADIA_LOOKS).join(', ')})`); };
const isPart = (part: string) => { if (!Object.hasOwn(LOOK_PARTS, part)) throw new Error(`there's no part ${part} (${Object.keys(LOOK_PARTS).join(', ')})`); };
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
const all = SHARED.map(themeText).join('\n');
const keyframes = [...all.matchAll(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g)].map((m) => m[0]).join('\n');
const size = (css: string) => kb(minifyThemeCss(withoutUnplayed(`${css}\n${keyframes}`)).length).padStart(8);

if (what === '--check') {
  if (id) isLook();
  let bad = 0;
  for (const look of id ? [id] : Object.keys(ARCADIA_LOOKS)) {
    const own = ownParts(look), sheet = builtinThemeCss(look), lost = [...lostBy(look, own), ...optionsLostBy(look, sheet, own)], names = Object.keys(LOOK_PARTS).filter((n) => own.html.has(n) || own.css.has(n));
    bad += lost.length;
    if (!names.length && !id) continue;
    const [html, css] = [builtinThemeHtml(look), sheet].map((s) => kb(Buffer.byteLength(s)));
    console.log(`${look} owns ${names.join(', ') || 'no part'}. ${css} of CSS and ${html} of HTML, of the ${kb(LIMITS.cssBytes * 0.95)} a look may have of each.`);
    for (const l of lost) console.log(`  ${l}`);
  }
  process.exitCode = bad ? 1 : 0;
} else if (what === '--own') {
  isLook();
  isPart(wanted);
  const theme = new URL(`../app/shared/ui/themes/${id}/`, import.meta.url), file = (path: string) => new URL(path, theme);
  mkdirSync(file('parts/'), { recursive: true });
  const [html, css] = [file(`parts/${wanted}.html`), file(`parts/${wanted}.css`)];
  if (!LOOK_PARTS[wanted].css && !existsSync(html)) writeFileSync(html, templateParts(themeText('arcadia/theme.html')).get(wanted)!);
  const look = themeText(`${id}/look.css`);
  const its = (part: string | null, tokens: boolean) => !tokens && part === wanted;
  const moved = rulesFor(look, its).trim();
  if (moved || !existsSync(css)) writeFileSync(css, `${existsSync(css) ? `${themeText(`${id}/parts/${wanted}.css`).trimEnd()}\n` : ''}${moved}\n`);
  if (moved) writeFileSync(file('look.css'), `${rulesFor(look, (part, tokens) => !its(part, tokens)).trimEnd()}\n`);
  console.log(`${id} owns ${wanted}: app/shared/ui/themes/${id}/parts/${wanted}.*${moved ? ', with what its look.css said of it' : ''}. Now write its rules: Arcadia's are gone from it.`);
} else if (what === '--shape' && !id) {
  for (const [name, { what, look }] of Object.entries(LOOK_SHAPES)) console.log(`${name.padEnd(12)} ${what}${Object.keys(look).length ? ` (\`${Object.keys(look).join('`, `')}\` in packages.ts)` : ''}`);
} else if (what === '--shape') {
  isLook();
  const { html, css, rules } = shapeFor(id, wanted), theme = new URL(`../app/shared/ui/themes/${id}/`, import.meta.url), had = ownParts(id);
  for (const part of [...html.keys(), ...css.keys()]) if (had.html.has(part)) throw new Error(`${id} has a ${part} of its own already: take what you like from app/shared/ui/themes/looks/shapes/${wanted}/`);
  mkdirSync(new URL('parts/', theme), { recursive: true });
  for (const [part, text] of html) writeFileSync(new URL(`parts/${part}.html`, theme), text);
  // (With the sidebar's rules its own, its shape's are among them.)
  const sheet = had.css.has('sidebar') ? 'parts/sidebar.css' : 'look.css';
  writeFileSync(new URL(sheet, theme), `${themeText(`${id}/${sheet}`).trimEnd()}\n\n${rules}`);
  const flags = Object.keys(LOOK_SHAPES[wanted].look).filter((k) => !ARCADIA_LOOKS[id][k as keyof (typeof ARCADIA_LOOKS)[string]]);
  console.log(`${id} has ${wanted}: ${[...html.keys()].map((p) => `parts/${p}.html`).join(', ')}, and its rules at the end of ${sheet}.${flags.length ? ` Now give it \`${flags.map((f) => `${f}: true`).join(', ')}\` in app/shared/ui/themes/packages.ts.` : ''}`);
} else if (!what) {
  for (const [name, p] of Object.entries(LOOK_PARTS)) console.log(`${name.padEnd(14)} ${size(rulesFor(all, (part, tokens) => !tokens && part === name))}  ${p.css ? '(CSS only) ' : ''}${p.what}`);
  console.log(`${'(every look)'.padEnd(14)} ${size(rulesFor(all, (part, tokens) => tokens || part === null).replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ''))}  the tokens, resets, shared classes and states`);
} else {
  isPart(what);
  const html = templateParts(themeText('arcadia/theme.html')).get(what) ?? '';
  console.log(`<!-- ${what}: ${LOOK_PARTS[what].what} -->`);
  if (html.trim()) console.log(`\n${html}\n/* ---- What it does (an owned part does all of it) ----\n${[...functionsOf(html).keys()].filter((f) => f[0] !== '!').map((f) => `   ${f}`).join('\n')}${FOUND[what] ? `\n   found by Margin by their class: ${FOUND[what].join(', ')}` : ''} */`);
  for (const [stays, title] of [[false, `left out once a look has parts/${what}.css`], [true, 'these stay: the tokens handed to it']] as const) for (const sheet of SHARED) {
    const css = rulesFor(themeText(sheet), (part, tokens) => part === what && tokens === stays).trim();
    if (css) console.log(`\n/* ---- ${sheet}: ${title} ---- */\n${css}`);
  }
  const states = statesOf(rulesFor(all, (part, tokens) => !tokens && part === what), html);
  if (states.size) console.log(`\n/* ---- The states its rules know (an owned part's do too) ----\n   ${[...states].join('  ')} */`);
}
