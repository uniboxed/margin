// Margin's own panels' tokens and what they share. A built-in theme says its own as `--own-*` on its root (OWN_TOKENS,
// themes/README.md "What Margin draws itself"): each token here is that one, else Margin's for the theme.
import { arcadiaBuilt } from './themes/packages.ts';
import { chosenOf } from './theme-options.ts';
import type { Worn } from './theme-names.ts';
import { painted, paintText } from './theme-own-options.ts';
import { repaint } from './theme-repaint.ts';

/** Marks a panel with the theme it's drawn in: a look on Arcadia's window is laid out as Arcadia's, in the look's own
 *  colours and corners (`data-look`, below); in the color scheme chosen for the theme (`settings.themes`). */
export function panelTheme(dialog: HTMLElement, theme: Worn, settings?: unknown) {
  const { id } = theme;
  dialog.dataset.theme = arcadiaBuilt(id) ? 'arcadia' : id;
  if (dialog.dataset.theme !== id) dialog.dataset.look = id;
  const colors = panelScheme(theme, settings);
  // (A theme's own `--own-*` come painted already: they're in its sheet.)
  for (const name of SCHEMED) if (colors[name]) dialog.style.setProperty(name, `var(${ownName(name)},${colors[name]})`); else dialog.style.removeProperty(name);
}
/** What a theme may say of every panel of Margin's, on its root, and what each is. */
export const OWN_TOKENS = Object.freeze({
  '--own-paper': 'its ground', '--own-ink': 'its words', '--own-line': 'lines between things', '--own-surface': 'fields, cards: what lies on the ground',
  '--own-key': 'the accent: what’s chosen, what has the keys', '--own-on-key': 'words on the accent', '--own-lift': 'a card’s shadow', '--own-r': 'its corners',
  '--own-edge': 'the line round it (a `border`)', '--own-font': 'its type (a `font-family`)',
  '--own-button': 'a button’s ground', '--own-on-button': 'its words', '--own-main': 'the main button’s ground', '--own-on-main': 'its words',
  '--own-button-r': 'a button’s corners', '--own-button-edge': 'the line round a button', '--own-bar': 'a title bar’s ground', '--own-on-bar': 'its words',
  '--own-hi': 'the light side of edges that stand up', '--own-lo': 'their dark side',
});
const ownName = (name: string) => `--own-${name.replace(/^--m-/, '')}`;
const SCHEMED = ['--m-paper', '--m-ink', '--m-surface', '--m-key', '--m-edge'] as const;
/** The panel's colors in the scheme chosen for its theme: none with none chosen (the rules below are its own). */
export function panelScheme(theme: Worn, settings: unknown): Partial<Record<(typeof SCHEMED)[number], string>> {
  const { id } = theme, chosen = chosenOf(settings, theme), paint = painted(id, chosen), re = repaint(id, chosen);
  if (!paint && !re) return {};
  const own = `;${BASE};${arcadiaBuilt(id) ? ARCADIA_PANEL : ''};${LOOK_PANELS[id] ?? ''}`;
  return Object.fromEntries(SCHEMED.map((name) => [name, own.slice(own.lastIndexOf(`;${name}:`) + name.length + 2).split(';')[0]]).filter(([, v]) => /#|rgb/.test(v)).map(([name, v]) => { const own = paint ? paintText(v, paint) : v; return [name, re ? re.value(own, name) : own]; }));
}

/** Each look's own: its paper, ink, surface and key colour, corners, edges, shadow and type (its look.css's). A look that
 *  says its own `--own-*` there needs none here. */
const LOOK_PANELS: Readonly<Record<string, string>> = {
  'liquid-glass': "--m-paper:light-dark(#f8f8fa,#1d1e22);--m-ink:light-dark(#1d1d1f,#f5f5f7);--m-surface:light-dark(#fff,#2f3036);--m-key:light-dark(#0062cc,#74b4ff);--m-r:16px;--m-edge:1px solid light-dark(#0000001a,#ffffff24);--m-lift:0 1px 2px #0000000f,0 3px 12px #00000012",
  blocks: "--m-paper:light-dark(#fff,#141416);--m-ink:light-dark(#0c0c0e,#fff);--m-surface:light-dark(#fff,#1b1b1f);--m-key:light-dark(#1746a8,#8fb0ff);--m-r:0px;--m-edge:2px solid light-dark(#0c0c0e,#5a5a60);--m-lift:none;font-family:'Familjen Grotesk',system-ui,sans-serif",
  fluent: "--m-paper:light-dark(#f7f7f9,#1c1c1f);--m-ink:light-dark(#1b1b1b,#fff);--m-surface:light-dark(#fbfbfb,#2c2c2c);--m-key:light-dark(#005fb8,#60cdff);--m-r:8px;font-family:Selawik,'Segoe UI',system-ui,sans-serif",
  adwaita: "--m-paper:light-dark(#fafafb,#222226);--m-ink:light-dark(#333338,#fff);--m-surface:light-dark(#fff,#36363a);--m-key:light-dark(#0461be,#81d0ff);--m-r:12px;font-family:Inter,'Adwaita Sans',system-ui,sans-serif",
  carbon: "--m-paper:light-dark(#f4f4f4,#161616);--m-ink:light-dark(#161616,#f4f4f4);--m-surface:light-dark(#fff,#262626);--m-key:light-dark(#0f62fe,#78a9ff);--m-r:0px;--m-lift:none;font-family:'IBM Plex Sans',system-ui,sans-serif",
  shadcn: "--m-paper:light-dark(#fff,#0a0a0a);--m-ink:light-dark(#0a0a0a,#fafafa);--m-surface:light-dark(#fff,#18181b);--m-key:light-dark(#171717,#e5e5e5);--m-r:10px;--m-lift:0 1px 2px #0000000d;font-family:Geist,Inter,system-ui,sans-serif",
  dots: "--m-paper:light-dark(#f4f4f5,#0a0a0b);--m-ink:light-dark(#0b0b0c,#f2f2f3);--m-surface:light-dark(#fff,#141416);--m-key:light-dark(#0b0b0c,#f2f2f3);--m-r:22px;--m-edge:1px solid light-dark(#cfcfd4,#2f2f33);--m-lift:none;font-family:'Hanken Grotesk',Inter,system-ui,sans-serif",
  metro: "--m-paper:light-dark(#fff,#000);--m-ink:light-dark(#000,#fff);--m-surface:light-dark(#f2f2f2,#1f1f1f);--m-key:light-dark(#0050ef,#6f9dff);--m-r:0px;--m-lift:none;font-family:Selawik,'Segoe UI',system-ui,sans-serif",
  omarchy: "--m-paper:light-dark(#fffcf0,#1a1b26);--m-ink:light-dark(#110f0f,#aab1d6);--m-surface:light-dark(#f5f3e7,#20212d);--m-key:light-dark(#215ea6,#7ba2f7);--m-r:0px;--m-lift:none;font-family:'JetBrains Mono',ui-monospace,Menlo,monospace",
  'teenage-engineering': "--m-paper:light-dark(#e5e4e1,#141415);--m-ink:light-dark(#121114,#ededeb);--m-surface:light-dark(#f4f3f0,#202022);--m-key:light-dark(#8f3a1c,#ff8a5c);--m-r:4px;--m-edge:1px solid light-dark(#a9a7a2,#55555a);--m-lift:none;font-family:'Inter Tight',Helvetica,Arial,sans-serif",
  dos: '--m-surface:light-dark(#fefefe,#35363e)', // (Its look.css says the rest. Not quite white: its screens of one color paint white.)
};

// A panel's tokens with no theme's own over them: its ground, words, lines, raised surface, key colour, shadow, corners.
const BASE = '--m-paper:light-dark(#faf9f6,#24242a);--m-ink:light-dark(#23242b,#f0f0f5);--m-line:color-mix(in srgb,var(--m-ink) 15%,transparent);--m-surface:light-dark(#fff,#35363e);--m-key:light-dark(#4045ac,#b8baff);--m-lift:0 4px 14px #17192716,0 1px 3px #17192718;--m-r:14px;--m-edge:1px solid var(--m-line);--m-main:var(--m-ink);--m-on-main:var(--m-paper);--m-button-r:calc(var(--m-r)*.62);font-family:-apple-system,system-ui,sans-serif';
/** Arcadia's own (every look has it under its own). */
const ARCADIA_PANEL = '--m-paper:light-dark(#f7f7f9,#23232a);--m-r:13px;--m-lift:0 1px 2px #00000012,0 7px 24px #15152d14';
// (`--m-paper: x` as `--m-paper: var(--own-paper, x)`: the theme's own word first.)
const asked = (tokens: string) => tokens.replace(/(^|;)(--[a-z-]+|font-family):([^;]+)/g, (_, before: string, name: string, value: string) => `${before}${name}:var(${name === 'font-family' ? '--own-font' : ownName(name)},${value})`);
/** The tokens every panel of Margin's is drawn with, on `selector` marked by `panelTheme`: each theme's own. */
export const panelTokens = (selector: string) => [
  `${selector}{${asked(BASE)}}`,
  `${selector}[data-theme=arcadia]{${asked(ARCADIA_PANEL)}}`,
  ...Object.entries(LOOK_PANELS).map(([id, own]) => `${selector}[data-look=${id}]{${asked(own)}}`),
].join('\n');

/** A control's face under the pointer where its theme gave it a ground and said nothing of the pointer (what a theme says
 *  of the ground is over a panel's own): a light one a little darker, a dark one lighter. */
export const LIT = 'filter:contrast(.9)';
/** The ring round a picture pointed at (one that's chosen has the key color's). */
export const POINTED = '2px solid color-mix(in srgb,var(--m-ink) 38%,transparent)';
/** A panel in one of these looks (`panelTheme`), for what only they need. */
export const looks = (...ids: string[]) => ids.map((id) => `[data-look=${id}]`).join();
/** A check box in `panel` pointed at, or its words (Aero's and Luna's light up in their own way). */
export const checkPointed = (panel: string) => `${panel}:not(${looks('aero', 'luna')}) label:hover>input[type=checkbox]:enabled:not(:focus-visible){outline:3px solid color-mix(in srgb,var(--m-ink) 13%,transparent);outline-offset:0}`;

export const PANEL_STYLE = `
dialog{color-scheme:light dark;color:var(--m-ink);position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;
 padding:clamp(6px,2vw,32px);border:0;background:#15152666;overflow:hidden;font:500 14px/1.4 -apple-system,system-ui,sans-serif;user-select:none;-webkit-user-select:none}
dialog::backdrop{background:none}
*{box-sizing:border-box}
dialog[data-theme=arcadia] header{background:linear-gradient(112deg,color-mix(in srgb,var(--m-tint) 32%,var(--m-paper)),color-mix(in srgb,var(--m-tint) 11%,var(--m-paper)))}
dialog[data-theme=arcadia] nav{background:color-mix(in srgb,var(--m-surface) 88%,transparent);box-shadow:0 2px 5px #1018370a,0 10px 36px #1018371c}
dialog[data-theme=arcadia] header input{letter-spacing:-.02em}
dialog[data-theme=arcadia] button:active:where(:enabled){transform:scale(.96)}
dialog[data-look=pixel] button svg{shape-rendering:crispEdges}
dialog[data-look=liquid-glass] nav{border-radius:30px}
main{height:100%;display:flex;flex-direction:column;background:var(--m-paper);border:var(--m-edge);border-radius:calc(var(--m-r)*1.4);overflow:hidden;box-shadow:0 24px 80px #0004}
header,footer,nav,.row{display:flex;align-items:center;gap:6px}
header{padding:10px 14px;background:color-mix(in srgb,var(--m-tint) 16%,var(--m-paper));border-bottom:1px solid var(--m-line);flex-wrap:wrap}
button,input,textarea{appearance:none;background:none;color:inherit;font:inherit;border:none;border-radius:var(--m-button-r);padding:8px 10px;min-width:0}
:is(input,textarea)::placeholder{color:color-mix(in srgb,currentColor 74%,transparent);opacity:1}
button{cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px}
header>svg,.row svg,button svg{flex:none;width:18px;height:18px}
button:hover:where(:enabled),button:is([aria-pressed=true],[aria-expanded=true]),input:hover{background:var(--m-line)}
button[aria-pressed=true]{color:var(--m-key)}
button:disabled{opacity:.35;cursor:default}
:focus-visible{outline:2px solid var(--m-key);outline-offset:-2px}
/* (The panel itself has the keys until something in it does: no ring round the window.) */
dialog:focus-visible{outline:none}
button.primary{background:var(--m-main);color:var(--m-on-main);font-weight:650}
button.primary:where(:enabled):hover{background:color-mix(in srgb,var(--m-main) 86%,var(--m-on-main))}
.grid>button:hover{outline:${POINTED}}
button.danger{color:var(--m-danger,light-dark(#ba2432,#ffa6ad))}
${panelTokens('dialog')}
dialog[data-look] header{background:var(--m-paper)}
dialog[data-look].editor main{border-radius:var(--m-r);background:var(--m-paper)}
dialog[data-look].editor header{background:var(--m-surface)}
dialog[data-look].editor :is(article,.well,.samples,.samples button){border-radius:var(--m-r)}
`;

export const EASEL_STYLE = PANEL_STYLE + `
.sharing{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px;background:var(--m-surface);border-bottom:var(--m-edge);font-size:13px}
.sharing span{flex:1;min-width:180px}
.sharing input{flex:2;min-width:180px;border:var(--m-edge);background:var(--m-paper);user-select:text;-webkit-user-select:text}
[hidden]{display:none!important}
header select{border:var(--m-edge);border-radius:calc(var(--m-r)*.6);color:inherit;background:var(--m-surface);padding:6px;width:92px;font:inherit}
figure{position:absolute;margin:0;cursor:move;border-radius:var(--m-r);box-shadow:var(--m-lift)}
figure img{display:block;border-radius:inherit}
figure button{position:absolute;top:4px;right:4px;padding:4px;background:var(--m-surface);opacity:0}
figure:hover button,figure:focus-within button{opacity:1;background:var(--m-surface)}
.drawing figure{pointer-events:none}
dialog[data-theme=arcadia] header{padding:8px 12px;font-weight:500;font-size:13px;background:color-mix(in srgb,var(--m-tint) 10%,var(--m-paper))}
dialog[data-theme=arcadia] header input{font-size:15px}
dialog[data-theme=arcadia] header button{padding:6px 9px}
dialog[data-theme=arcadia] .empty svg{width:46px;height:46px;color:var(--m-ink);opacity:.7}
dialog[data-theme=arcadia] nav{backdrop-filter:none;background:var(--m-surface)}
.more{position:relative}
.more summary{display:grid;place-items:center;list-style:none;cursor:default;letter-spacing:1px;width:32px;height:32px;border-radius:8px}
.more summary::-webkit-details-marker{display:none}
.more summary:hover,.more[open] summary{background:var(--m-line)}
.more>div{position:absolute;top:calc(100% + 4px);right:0;z-index:5;display:grid;width:166px;gap:5px;padding:7px;background:var(--m-surface);border:var(--m-edge);border-radius:12px;box-shadow:var(--m-lift)}
.more button{justify-content:start}
.more select{width:100%}
dialog.joining[open]{display:grid;place-items:center}
dialog.joining main{width:min(420px,100%);height:auto;max-height:100%;overflow:auto}
dialog.joining header{justify-content:space-between}
header input{font-size:16px;font-weight:650;flex:1;width:120px}
header output{font-size:12px;opacity:.8}
section{flex:1;min-height:0;position:relative;overflow:hidden;touch-action:none;cursor:grab;background-image:radial-gradient(var(--m-line) 1px,transparent 1.25px)}
section.drawing{cursor:crosshair}
section:active:not(.drawing){cursor:grabbing}
.world{position:absolute;left:50%;top:50%;transform-origin:0 0}
.ink{position:absolute;width:0;height:0}
.ink>svg{position:absolute;overflow:visible;width:1px;height:1px;pointer-events:none}
.ink>button{position:absolute;margin:-14px;width:28px;min-height:28px;padding:4px;background:var(--m-surface);box-shadow:var(--m-lift);opacity:0;pointer-events:none}
.ink:is(:hover,.picked,:focus-within)>button{opacity:1;pointer-events:auto}
.ink.picked{z-index:1}
.ink.picked path.stroke{stroke-width:6}
path.stroke{fill:none;stroke-width:4;stroke-linecap:round;stroke-linejoin:round;pointer-events:stroke;cursor:move}
.drawing path.stroke,.drawing article,.drawing .ink>button{pointer-events:none}
article{position:absolute;display:flex;flex-direction:column;padding:6px;width:228px;min-height:120px;color:#24232d;border:var(--m-edge);border-radius:var(--m-r);box-shadow:var(--m-lift);cursor:move}
article .row{height:28px;justify-content:space-between;font-size:12px;font-weight:650;padding-left:8px}
article button{min-height:24px;padding:4px 8px}
article textarea{resize:none;line-height:1.45;font-size:16px;cursor:text;height:120px;user-select:text;-webkit-user-select:text}
article.link{background:var(--m-surface);color:var(--m-ink);border-top:5px solid var(--m-stripe)}
article.link textarea{height:72px;font-size:14px}
article.link>button{background:var(--m-line);overflow:hidden;text-overflow:ellipsis;display:block;font-weight:650;text-align:left;padding:7px 10px}
article.link>button:where(:enabled):hover{background:color-mix(in srgb,var(--m-ink) 12%,var(--m-line))}dialog:is(${looks('airbnb', 'crowd', 'dots', 'material', 'omarchy', 'vercel')}) article.link>button:where(:enabled):hover{${LIT}}
article:focus-within{z-index:1}
.empty{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;text-align:center;gap:7px;pointer-events:none;color:color-mix(in srgb,var(--m-ink) 72%,transparent)}
.empty svg{width:60px;height:60px;color:var(--m-key)}
.empty strong{font-size:20px;color:var(--m-ink);letter-spacing:-.04em}
footer{position:absolute;z-index:2;bottom:18px;left:0;right:0;justify-content:center;flex-wrap:wrap;pointer-events:none}
nav{pointer-events:auto;background:var(--m-surface);backdrop-filter:blur(16px);padding:5px;gap:2px;border:var(--m-edge);border-radius:var(--m-r);box-shadow:var(--m-lift);max-width:97%;overflow:auto;cursor:default}
nav button{padding:7px 8px;flex:none}
.swatch{width:20px;height:20px;min-height:20px;border-radius:50%;margin:5px;border:1px solid #0002;flex:none}
.swatch:hover{transform:scale(1.15)}
.swatch[aria-pressed=true]{outline:2px solid var(--m-ink);outline-offset:2px}
.grid{overflow:auto;display:grid;padding:28px;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(220px,100%),1fr));align-content:start}
.grid button{align-items:start;flex-direction:column;min-height:148px;white-space:normal;overflow-wrap:anywhere;text-align:left;border:var(--m-edge);padding:18px;border-radius:var(--m-r);box-shadow:var(--m-lift);background:var(--m-surface)}
.grid button:hover{border-color:var(--m-key);outline:0}
/* (Without a line of their own to color, or with one of their theme's that stays.) */
dialog:is(${looks('adwaita', 'blocks', 'dos', 'duolingo', 'linear', 'one-ui', 'pixel', 'plasma', 'shadcn', 'ubuntu')}) .grid button:hover{outline:2px solid var(--m-key);outline-offset:-1px}
.grid svg{color:var(--m-key);width:36px;height:36px}
.grid strong{font-size:17px}
small{opacity:.76}
[hidden]{display:none!important}
@media(max-width:680px){nav button span{display:none}header{gap:2px;padding:6px}button{padding:6px}}
@media(prefers-reduced-motion:reduce){button{transition:none}}
`;

export const BOARD_ICONS: Record<string, string> = {
  easel: 'M7 4h10q4 0 4 4v8q0 4-4 4H7q-4 0-4-4V8q0-4 4-4ZM6 14c5-12 10-7 5-1s5 1 7-3',
  photo: 'M4 4h16v16H4zM5 17l5-6 4 4 2-2 4 4M15 8a1 1 0 1 1 2 0 1 1 0 1 1-2 0',
  box: 'M4 5h16v14H4z',
  oval: 'M3 12a9 8 0 1 0 18 0 9 8 0 1 0-18 0',
  arrow: 'M4 20 19 5M9 5h10v10',
  note: 'M5 3h14q2 0 2 2v9l-7 7H5q-2 0-2-2V5q0-2 2-2Zm9 18v-7h7M7 8h9M7 12h4',
  link: 'M10 14a5 5 0 0 1 0-7l3-3a5 5 0 1 1 7 7l-2 2M14 10a5 5 0 0 1 0 7l-3 3a5 5 0 0 1-7-7l2-2',
  tab: 'M3 4h18v16H3zM3 9h18M8 5v3M12 12v5M9.5 14.5h5',
  draw: 'M4 16 16 4q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20l-5 1zM14 6l4 4M4 16l4 4',
  undo: 'M8 5 3 10l5 5M3 10h11q7 0 7 8',
  redo: 'M16 5l5 5-5 5M21 10H10q-7 0-7 8',
  close: 'm6 6 12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
};
