// The board is an app-owned panel like the space colour picker. Only its visual tokens vary by theme.
import { arcadiaBuilt } from './themes/packages.ts';
import { chosenOf } from './theme-options.ts';
import { painted, paintText } from './theme-own-options.ts';

/** Marks a panel with the theme it's drawn in: a look on Arcadia's window is laid out as Arcadia's, in the look's own
 *  colours and corners (`data-look`, below); in the color scheme chosen for the theme (`settings.themes`). */
export function panelTheme(dialog: HTMLElement, id: string, settings?: unknown) {
  dialog.dataset.theme = arcadiaBuilt(id) ? 'arcadia' : id;
  if (dialog.dataset.theme !== id) dialog.dataset.look = id;
  const colors = panelScheme(id, settings);
  for (const name of SCHEMED) if (colors[name]) dialog.style.setProperty(name, colors[name]); else dialog.style.removeProperty(name);
}
const SCHEMED = ['--paper', '--ink', '--surface', '--key', '--edge'] as const;
/** The panel's colors in the scheme chosen for theme `id`: none with none chosen (the rules below are its own). */
export function panelScheme(id: string, settings: unknown): Partial<Record<(typeof SCHEMED)[number], string>> {
  const paint = painted(id, chosenOf(settings, id));
  if (!paint) return {};
  const own = `;${BASE};${arcadiaBuilt(id) ? ARCADIA_PANEL : ''};${LOOK_PANELS[id] ?? ''}`;
  return Object.fromEntries(SCHEMED.map((name) => [name, own.slice(own.lastIndexOf(`;${name}:`) + name.length + 2).split(';')[0]]).filter(([, v]) => /#|rgb/.test(v)).map(([name, v]) => [name, paintText(v, paint)]));
}

/** Each look's own: its paper, ink, surface and key colour, corners, edges, shadow and type (its look.css's). */
const LOOK_PANELS: Readonly<Record<string, string>> = {
  'liquid-glass': "--paper:light-dark(#f8f8fa,#1d1e22);--ink:light-dark(#1d1d1f,#f5f5f7);--surface:light-dark(#fff,#2f3036);--key:light-dark(#0062cc,#74b4ff);--r:16px;--edge:1px solid light-dark(#0000001a,#ffffff24);--lift:0 1px 2px #0000000f,0 3px 12px #00000012",
  material: "--paper:light-dark(#f7f2fa,#1d1b20);--ink:light-dark(#1d1b20,#e6e0e9);--surface:light-dark(#fff,#2b2930);--key:light-dark(#6750a4,#d0bcff);--r:22px;--edge:1px solid transparent;--lift:0 1px 2px #0000001f;font-family:'Google Sans Flex','Google Sans',Roboto,system-ui,sans-serif",
  pixel: "--paper:light-dark(#fbf8f0,#1a1734);--ink:light-dark(#2b2340,#eceaf7);--surface:light-dark(#fff,#25214a);--key:light-dark(#1f6b45,#7fe0a8);--r:0px;--edge:2px solid light-dark(#2b2340,#5a549a);--lift:4px 4px 0 light-dark(#2b2340,#0d0c1f);font-family:'Pixelify Sans',ui-monospace,monospace",
  blocks: "--paper:light-dark(#fff,#141416);--ink:light-dark(#0c0c0e,#fff);--surface:light-dark(#fff,#1b1b1f);--key:light-dark(#1746a8,#8fb0ff);--r:0px;--edge:2px solid light-dark(#0c0c0e,#5a5a60);--lift:none;font-family:'Familjen Grotesk',system-ui,sans-serif",
  crowd: "--paper:light-dark(#f2f3f5,#1b1d21);--surface:light-dark(#fff,#26292f);--r:10px;font-family:'Instrument Sans',system-ui,sans-serif",
  fluent: "--paper:light-dark(#f7f7f9,#1c1c1f);--ink:light-dark(#1b1b1b,#fff);--surface:light-dark(#fbfbfb,#2c2c2c);--key:light-dark(#005fb8,#60cdff);--r:8px;font-family:Selawik,'Segoe UI',system-ui,sans-serif",
  adwaita: "--paper:light-dark(#fafafb,#222226);--ink:light-dark(#333338,#fff);--surface:light-dark(#fff,#36363a);--key:light-dark(#0461be,#81d0ff);--r:12px;font-family:Inter,'Adwaita Sans',system-ui,sans-serif",
  carbon: "--paper:light-dark(#f4f4f4,#161616);--ink:light-dark(#161616,#f4f4f4);--surface:light-dark(#fff,#262626);--key:light-dark(#0f62fe,#78a9ff);--r:0px;--lift:none;font-family:'IBM Plex Sans',system-ui,sans-serif",
  shadcn: "--paper:light-dark(#fff,#0a0a0a);--ink:light-dark(#0a0a0a,#fafafa);--surface:light-dark(#fff,#18181b);--key:light-dark(#171717,#e5e5e5);--r:10px;--lift:0 1px 2px #0000000d;font-family:Geist,Inter,system-ui,sans-serif",
  'one-ui': "--paper:light-dark(#f1f2f6,#0b0b0d);--ink:light-dark(#111114,#fafafa);--surface:light-dark(#fff,#202126);--key:light-dark(#0b57d0,#8ab4ff);--r:22px;--edge:1px solid transparent;--lift:none;font-family:Figtree,system-ui,sans-serif",
  dots: "--paper:light-dark(#f6f6f7,#0c0c0d);--ink:light-dark(#0b0b0c,#fff);--surface:light-dark(#fff,#1b1b1d);--key:light-dark(#d71921,#ff6b70);--r:20px;--edge:1px solid transparent;--lift:none;font-family:Geist,Inter,system-ui,sans-serif",
  metro: "--paper:light-dark(#fff,#000);--ink:light-dark(#000,#fff);--surface:light-dark(#f2f2f2,#1f1f1f);--key:light-dark(#0050ef,#6f9dff);--r:0px;--lift:none;font-family:Selawik,'Segoe UI',system-ui,sans-serif",
  aqua: "--paper:light-dark(#efeff1,#2a2b2f);--ink:light-dark(#111,#fff);--surface:light-dark(#fff,#1d1e21);--key:light-dark(#0a5fd0,#7db6ff);--r:8px;font-family:'Lucida Grande','Lucida Sans Unicode',Verdana,system-ui,sans-serif",
  aero: "--paper:light-dark(#f4f9fd,#121b25);--ink:light-dark(#0f2740,#f2f8fd);--surface:light-dark(#fff,#1b2733);--key:light-dark(#1f66ad,#86c3ff);--r:6px;font-family:Selawik,'Segoe UI',system-ui,sans-serif",
  luna: "--paper:light-dark(#fbfaf4,#1c1d21);--ink:light-dark(#101010,#f4f4f6);--surface:light-dark(#fff,#2f3037);--key:light-dark(#0a3fb5,#8db0ff);--r:3px;font-family:Tahoma,Verdana,system-ui,sans-serif",
  gray: "--paper:light-dark(#c8c8c8,#37373b);--ink:light-dark(#000,#ececee);--surface:light-dark(#fff,#1d1d1f);--key:light-dark(#000080,#a9b4ff);--r:0px;--edge:1px solid light-dark(#6a6a6a,#111);--lift:none;font-family:Tahoma,Verdana,system-ui,sans-serif",
};

// A panel's tokens with no theme's own over them: its ground, words, lines, raised surface, key colour, shadow, corners.
const BASE = '--paper:light-dark(#faf9f6,#24242a);--ink:light-dark(#23242b,#f0f0f5);--line:color-mix(in srgb,var(--ink) 15%,transparent);--surface:light-dark(#fff,#35363e);--key:light-dark(#4045ac,#b8baff);--lift:0 4px 14px #17192716,0 1px 3px #17192718;--r:14px;--edge:1px solid var(--line)';
/** Arcadia's own (every look has it under its own). */
const ARCADIA_PANEL = '--paper:light-dark(#f7f7f9,#23232a);--r:13px;--lift:0 1px 2px #00000012,0 7px 24px #15152d14';
/** The tokens every panel of Margin's is drawn with, on `selector` marked by `panelTheme`: each theme's own. */
export const panelTokens = (selector: string) => [
  `${selector}{${BASE}}`,
  `${selector}[data-theme=arcadia]{${ARCADIA_PANEL}}`,
  ...Object.entries(LOOK_PANELS).map(([id, own]) => `${selector}[data-look=${id}]{${own}}`),
].join('\n');

export const PANEL_STYLE = `
dialog{color-scheme:light dark;color:var(--ink);position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;
 padding:clamp(6px,2vw,32px);border:0;background:#15152666;overflow:hidden;font:500 14px/1.4 -apple-system,system-ui,sans-serif;user-select:none;-webkit-user-select:none}
dialog::backdrop{background:none}
*{box-sizing:border-box}
dialog[data-theme=arcadia] header{background:linear-gradient(112deg,color-mix(in srgb,var(--tint) 32%,var(--paper)),color-mix(in srgb,var(--tint) 11%,var(--paper)))}
dialog[data-theme=arcadia] nav{background:color-mix(in srgb,var(--surface) 88%,transparent);box-shadow:0 2px 5px #1018370a,0 10px 36px #1018371c}
dialog[data-theme=arcadia] header input{letter-spacing:-.02em}
dialog[data-theme=arcadia] button:active{transform:scale(.96)}
dialog[data-look=pixel] button svg{shape-rendering:crispEdges}
dialog[data-look=material] button.primary{background:var(--key)}
dialog[data-look=liquid-glass] nav{border-radius:30px}
main{height:100%;display:flex;flex-direction:column;background:var(--paper);border:var(--edge);border-radius:calc(var(--r)*1.4);overflow:hidden;box-shadow:0 24px 80px #0004}
header,footer,nav,.row{display:flex;align-items:center;gap:6px}
header{padding:10px 14px;background:color-mix(in srgb,var(--tint) 16%,var(--paper));border-bottom:1px solid var(--line);flex-wrap:wrap}
button,input,textarea{appearance:none;background:none;color:inherit;font:inherit;border:none;border-radius:calc(var(--r)*.62);padding:8px 10px;min-width:0}
button{cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px}
header>svg,.row svg,button svg{flex:none;width:18px;height:18px}
button:hover,button[aria-pressed=true],input:hover{background:var(--line)}
button[aria-pressed=true]{color:var(--key)}
button:disabled{opacity:.35;cursor:default}
:focus-visible{outline:2px solid var(--key);outline-offset:-2px}
button.primary{background:var(--ink);color:var(--paper);font-weight:650}
button.danger{color:light-dark(#ba2432,#ffa6ad)}
${panelTokens('dialog')}
dialog[data-look] header{background:var(--paper)}
dialog[data-look].editor main{border-radius:var(--r);background:var(--paper)}
dialog[data-look].editor header{background:var(--surface)}
dialog[data-look].editor :is(article,.well,.samples,.samples button){border-radius:var(--r)}
dialog[data-look=gray] main{box-shadow:inset 1px 1px 0 light-dark(#fff,#6a6a70),0 24px 80px #0004}
`;

export const EASEL_STYLE = PANEL_STYLE + `
.sharing{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px;background:var(--surface);border-bottom:var(--edge);font-size:13px}
.sharing span{flex:1;min-width:180px}
.sharing input{flex:2;min-width:180px;border:var(--edge);background:var(--paper);user-select:text;-webkit-user-select:text}
[hidden]{display:none!important}
header select{border:var(--edge);border-radius:calc(var(--r)*.6);color:inherit;background:var(--surface);padding:6px;width:92px;font:inherit}
figure{position:absolute;margin:0;cursor:move;border-radius:var(--r);box-shadow:var(--lift)}
figure img{display:block;border-radius:inherit}
figure button{position:absolute;top:4px;right:4px;padding:4px;background:var(--surface);opacity:0}
figure:hover button,figure:focus-within button{opacity:1;background:var(--surface)}
.drawing figure{pointer-events:none}
dialog[data-theme=arcadia] header{padding:8px 12px;font-weight:500;font-size:13px;background:color-mix(in srgb,var(--tint) 10%,var(--paper))}
dialog[data-theme=arcadia] header input{font-size:15px}
dialog[data-theme=arcadia] header button{padding:6px 9px}
dialog[data-theme=arcadia] .empty svg{width:46px;height:46px;color:var(--ink);opacity:.7}
dialog[data-theme=arcadia] nav{backdrop-filter:none;background:var(--surface)}
.more{position:relative}
.more summary{display:grid;place-items:center;list-style:none;cursor:default;letter-spacing:1px;width:32px;height:32px;border-radius:8px}
.more summary::-webkit-details-marker{display:none}
.more summary:hover,.more[open] summary{background:var(--line)}
.more>div{position:absolute;top:calc(100% + 4px);right:0;z-index:5;display:grid;width:166px;gap:5px;padding:7px;background:var(--surface);border:var(--edge);border-radius:12px;box-shadow:var(--lift)}
.more button{justify-content:start}
.more select{width:100%}
dialog.joining[open]{display:grid;place-items:center}
dialog.joining main{width:min(420px,100%);height:auto;max-height:100%;overflow:auto}
dialog.joining header{justify-content:space-between}
header input{font-size:16px;font-weight:650;flex:1;width:120px}
header output{font-size:12px;opacity:.8}
section{flex:1;min-height:0;position:relative;overflow:hidden;touch-action:none;cursor:grab;background-image:radial-gradient(var(--line) 1px,transparent 1.25px)}
section.drawing{cursor:crosshair}
section:active:not(.drawing){cursor:grabbing}
.world{position:absolute;left:50%;top:50%;transform-origin:0 0}
.ink{position:absolute;width:0;height:0}
.ink>svg{position:absolute;overflow:visible;width:1px;height:1px;pointer-events:none}
.ink>button{position:absolute;margin:-14px;width:28px;min-height:28px;padding:4px;background:var(--surface);box-shadow:var(--lift);opacity:0;pointer-events:none}
.ink:is(:hover,.picked,:focus-within)>button{opacity:1;pointer-events:auto}
.ink.picked{z-index:1}
.ink.picked path.stroke{stroke-width:6}
path.stroke{fill:none;stroke-width:4;stroke-linecap:round;stroke-linejoin:round;pointer-events:stroke;cursor:move}
.drawing path.stroke,.drawing article,.drawing .ink>button{pointer-events:none}
article{position:absolute;display:flex;flex-direction:column;padding:6px;width:228px;min-height:120px;color:#24232d;border:var(--edge);border-radius:var(--r);box-shadow:var(--lift);cursor:move}
article .row{height:28px;justify-content:space-between;font-size:12px;font-weight:650;padding-left:8px}
article button{min-height:24px;padding:4px 8px}
article textarea{resize:none;line-height:1.45;font-size:16px;cursor:text;height:120px;user-select:text;-webkit-user-select:text}
article.link{background:var(--surface);color:var(--ink);border-top:5px solid var(--stripe)}
article.link textarea{height:72px;font-size:14px}
article.link>button{background:var(--line);overflow:hidden;text-overflow:ellipsis;display:block;font-weight:650;text-align:left;padding:7px 10px}
article.link>button:hover{color:var(--key)}
article:focus-within{z-index:1}
.empty{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;text-align:center;gap:7px;pointer-events:none;color:color-mix(in srgb,var(--ink) 67%,transparent)}
.empty svg{width:60px;height:60px;color:var(--key)}
.empty strong{font-size:20px;color:var(--ink);letter-spacing:-.04em}
footer{position:absolute;z-index:2;bottom:18px;left:0;right:0;justify-content:center;flex-wrap:wrap;pointer-events:none}
nav{pointer-events:auto;background:var(--surface);backdrop-filter:blur(16px);padding:5px;gap:2px;border:var(--edge);border-radius:var(--r);box-shadow:var(--lift);max-width:97%;overflow:auto;cursor:default}
nav button{padding:7px 8px;flex:none}
.swatch{width:20px;height:20px;min-height:20px;border-radius:50%;margin:5px;border:1px solid #0002;flex:none}
.swatch[aria-pressed=true]{outline:2px solid var(--ink);outline-offset:2px}
.grid{overflow:auto;display:grid;padding:28px;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(220px,100%),1fr));align-content:start}
.grid button{align-items:start;flex-direction:column;min-height:148px;white-space:normal;overflow-wrap:anywhere;text-align:left;border:var(--edge);padding:18px;border-radius:var(--r);box-shadow:var(--lift);background:var(--surface)}
.grid button:hover{border-color:var(--key)}
.grid svg{color:var(--key);width:36px;height:36px}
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
