// What a made theme's wall is papered with (ui/theme-made.ts): each pattern as a CSS `background`, in the wall's own ink and
// accent, faint enough to read on. Drawn here, a few lines each: nothing of these is a picture of anybody's.
import { contrast, hexToRgb, lerp, oklch, oklchOf, rgbCss, rgbToHex } from './color.ts';
import type { Palette } from './palette.ts';

/** How much nearer to the words a pattern's darkest spot brings the wall (0 to 1), at its normal strength: words are made to be read on that. */
export const SHADE: Readonly<Record<string, number>> = { paper: 0.03, grid: 0.03, dots: 0.02, stripes: 0.06, gingham: 0.1, linen: 0.05, wood: 0.07, tiles: 0.04, leaves: 0.05, waves: 0.05, clouds: 0.04, rain: 0.03, snow: 0.03, stars: 0.02, rays: 0.06, scanlines: 0.05, confetti: 0.03 };
const HOW: Readonly<Record<string, number>> = { faint: 0.5, normal: 1, strong: 1.7 };

const svg = (w: number, h: number, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${body}</svg>`).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%2C/g, ',').replace(/%27/g, "'")}") 0 0/${w}px ${h}px`;

/** Pattern `name` on a wall of these colors; `more`: four deeper colors that go with them; `pitch`: from one row to the next. Null: none. */
export function patternOf(name: string | number, p: Palette, more: readonly string[], pitch: number, how: string | number = 'normal'): string | null {
  const k = HOW[how] ?? 1, tone = (hex: string, a: number) => rgbCss(hexToRgb(hex)!, Math.min(1, Math.round(a * k * 1000) / 1000));
  const ink = (a: number) => tone(p.ink, a), accent = (a: number) => tone(p.accent, a);
  switch (name) {
    // Ruled so that the tabs stand on its lines, with a margin in the accent.
    case 'paper': return `linear-gradient(90deg,transparent 21px,${accent(0.4)} 21px 22px,transparent 22px),repeating-linear-gradient(transparent 0 ${pitch - 1}px,${ink(0.11)} ${pitch - 1}px ${pitch}px)`;
    case 'grid': return `linear-gradient(${ink(0.09)} 1px,transparent 1px) 0 0/72px 72px,linear-gradient(90deg,${ink(0.09)} 1px,transparent 1px) 0 0/72px 72px,linear-gradient(${ink(0.05)} 1px,transparent 1px) 0 0/12px 12px,linear-gradient(90deg,${ink(0.05)} 1px,transparent 1px) 0 0/12px 12px`;
    case 'dots': return `radial-gradient(${ink(0.17)} 1.3px,transparent 1.8px) 0 0/14px 14px,radial-gradient(${ink(0.17)} 1.3px,transparent 1.8px) 7px 7px/14px 14px`;
    case 'stripes': return `repeating-linear-gradient(90deg,${accent(0.13)} 0 13px,transparent 13px 26px)`;
    case 'gingham': return `linear-gradient(90deg,${accent(0.15)} 50%,transparent 50%) 0 0/26px 26px,linear-gradient(${accent(0.15)} 50%,transparent 50%) 0 0/26px 26px`;
    case 'linen': return `repeating-linear-gradient(90deg,${ink(0.07)} 0 1px,transparent 1px 3px),repeating-linear-gradient(${ink(0.07)} 0 1px,transparent 1px 3px),${svg(120, 90, `<g stroke='${ink(0.09)}' stroke-width='1' fill='none'><path d='M8 14.5h34M70 38.5h44M22 63.5h26M90 80.5h22M30.5 20v26M101.5 48v26M62.5 4v18'/></g>`)}`;
    case 'wood': return `${svg(420, 150, `<g fill='none' stroke='${ink(0.14)}' stroke-width='1'><path d='M0 .5h420M0 50.5h420M0 100.5h420M130.5 0v50M310.5 50v50M60.5 100v50' stroke='${ink(0.22)}'/><path d='M0 12q60 5 130 0M0 24q40-7 78 0 30 7 52 1M0 38q70 4 130-1M130 10q90 7 180 1t110 0M130 26q50-8 110 0 60 9 180-1M130 40q110-5 290 1M0 62q90 6 180 0t130 1M0 74q60-6 120 0t190-1M0 90q160-5 310 1M310 61q50 6 110 0M310 77q26-9 52 0t58-1M310 91q60-4 110 1M0 112q30 4 60 0M0 128q30-5 60 1M0 141q26 3 60-1M60 110q120 7 230 0t130 2M60 124q70-9 140 0 70 8 220-1M60 140q170-5 360 1'/><ellipse cx='245' cy='26' rx='17' ry='4'/><ellipse cx='245' cy='26' rx='8' ry='1.6'/><ellipse cx='338' cy='77' rx='13' ry='4'/></g>`)}`;
    case 'tiles': { const joint = tone('#ffffff', p.deep || oklchDark(p.ground) ? 0.07 : 0.5); return `linear-gradient(${joint} 2px,transparent 2px) 0 0/28px 28px,linear-gradient(90deg,${joint} 2px,transparent 2px) 0 0/28px 28px,${svg(168, 140, `<g fill='${p.deep ? accent(0.15) : tone(more[1], oklchDark(p.ground) ? 0.3 : 0.15)}'><path d='M28 0h28v28H28zM112 28h28v28h-28zM0 56h28v28H0zM84 84h28v28H84zM140 112h28v28h-28zM56 112h28v28H56z'/></g><g fill='${ink(0.05)}'><path d='M84 0h28v28H84zM28 56h28v28H28zM140 56h28v28h-28zM0 112h28v28H0z'/></g>`)}`; }
    case 'leaves': { const leaf = (x: number, y: number, turn: number, s: number) => `<g transform='translate(${x} ${y}) rotate(${turn}) scale(${s})'><path d='M0 0V-62' stroke-width='1.3'/><path d='M0-8q14-1 17-15Q3-22 0-8M0-8q-14-1-17-15Q-3-22 0-8M0-24q13-1 16-14Q3-37 0-24M0-24q-13-1-16-14Q-3-37 0-24M0-40q11-1 13-13Q2-51 0-40M0-40q-11-1-13-13Q-2-51 0-40M0-54q6-6 0-17q-6 11 0 17' fill='${ink(0.09)}' stroke='none'/></g>`; return svg(210, 190, `<g stroke='${ink(0.13)}' fill='none'>${leaf(46, 84, 14, 1)}${leaf(152, 70, -28, 0.8)}${leaf(100, 176, 40, 0.95)}${leaf(196, 180, -10, 0.85)}${leaf(20, 172, -46, 0.7)}</g>`); }
    case 'waves': return `radial-gradient(circle at 50% 100%,transparent 0 6px,${ink(0.13)} 6px 7px,transparent 7px 12px,${ink(0.13)} 12px 13px,transparent 13px 18px,${ink(0.13)} 18px 19px,transparent 19px) 0 0/40px 20px,radial-gradient(circle at 50% 100%,transparent 0 6px,${ink(0.1)} 6px 7px,transparent 7px 12px,${ink(0.1)} 12px 13px,transparent 13px 18px,${ink(0.1)} 18px 19px,transparent 19px) 20px 10px/40px 20px`;
    case 'clouds': { const cloud = (x: number, y: number, s: number, a: number) => `<path transform='translate(${x} ${y}) scale(${s})' fill='${tone(p.deep || p.ink[1] > '9' ? p.ink : '#ffffff', a)}' d='M14 40a13 13 0 0 1 1-26 20 20 0 0 1 38-5 15 15 0 0 1 23 8 12 12 0 0 1 2 23z'/>`; const lit = p.deep || oklchDark(p.ground); return svg(260, 220, lit ? `${cloud(12, 18, 1.2, 0.09)}${cloud(150, 78, 1, 0.07)}${cloud(40, 142, 1.35, 0.06)}` : `${cloud(12, 18, 1.2, 0.75)}${cloud(150, 78, 1, 0.6)}${cloud(40, 142, 1.35, 0.55)}`); }
    case 'rain': return svg(120, 150, `<g stroke='${ink(0.2)}' stroke-width='1.2' stroke-linecap='round'><path d='M20 10l-7 24M64 4l-5 17M104 30l-7 24M40 58l-6 20M84 72l-8 28M14 92l-5 17M54 112l-7 24M108 116l-6 21'/></g>`);
    case 'snow': { const dark = p.deep || oklchDark(p.ground), fl = (hex: string, a: number, at: string) => `<g fill='${tone(hex, a)}'>${at.split(' ').map((q) => { const [x, y, r] = q.split(','); return `<circle cx='${x}' cy='${y}' r='${r}'/>`; }).join('')}</g>`, near = dark ? p.ink : '#ffffff', far = dark ? p.ink : p.accent; return svg(230, 260, `${fl(near, dark ? 0.42 : 0.95, '28,40,2.6 122,22,2 196,74,2.8 74,112,2.2 156,150,2.6 30,196,2 104,226,2.8 206,222,2.1')}${fl(far, dark ? 0.24 : 0.16, '60,14,1.4 168,40,1.6 12,92,1.5 98,70,1.3 214,128,1.5 122,186,1.6 52,158,1.3 176,196,1.4 66,246,1.5')}`); }
    case 'stars': { const star = (x: number, y: number, r: number) => `<path d='M${x} ${y - r}q.${r > 5 ? 9 : 5} ${r - 0.8} ${r} ${r}-${r - 0.8} .9-${r} ${r}-.9-${r - 0.8}-${r}-${r} ${r - 0.8}-.9 ${r}-${r}'/>`; return svg(380, 412, `<g fill='${accent(0.65)}'>${star(292, 52, 7)}${star(252, 206, 5)}${star(226, 330, 6)}</g><g fill='${ink(0.6)}'><circle cx='142' cy='32' r='1'/><circle cx='221' cy='60' r='.8'/><circle cx='338' cy='41' r='1.2'/><circle cx='28' cy='155' r='.9'/><circle cx='104' cy='174' r='1.2'/><circle cx='190' cy='209' r='.8'/><circle cx='351' cy='237' r='1'/><circle cx='47' cy='253' r='.8'/><circle cx='253' cy='278' r='1.1'/><circle cx='325' cy='338' r='.9'/><circle cx='76' cy='367' r='1'/><circle cx='205' cy='379' r='1.2'/><circle cx='284' cy='111' r='.7'/><circle cx='19' cy='47' r='.9'/></g>`); }
    case 'rays': return `repeating-conic-gradient(from 0deg at 130px 102%,${accent(0.17)} 0 5deg,transparent 5deg 10deg)`;
    case 'scanlines': return `repeating-linear-gradient(${tone(p.deep || oklchDark(p.ground) ? '#000000' : p.ink, p.deep || oklchDark(p.ground) ? 0.28 : 0.06)} 0 1px,transparent 1px 3px),radial-gradient(120% 90% at 130px 40%,${accent(0.12)},transparent 70%)`;
    // Paper scraps in four colors, the accent's and three as strong; none behind the window's buttons.
    case 'confetti': { const [, , hue] = oklchOf(hexToRgb(p.accent)!), [a, b, c] = [90, 170, 250].map((turn) => rgbToHex(oklch(0.72, 0.15, hue + turn))), f = (hex: string, body: string) => `<g fill='${tone(hex, 0.62)}'>${body}</g>`, s = (hex: string, d: string) => `<path fill='none' stroke='${tone(hex, 0.62)}' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round' d='${d}'/>`; return svg(220, 264, `<g transform='translate(0 44)'>${s(a, 'M18 30q6-10 12 0t12 0 12 0')}${s(p.accent, 'M150 128q6-10 12 0t12 0 12 0')}${f(b, `<path d='M112 18l14 6-11 10z'/><path d='M34 128l12-9 4 15z'/><circle cx='186' cy='196' r='5'/>`)}${f(c, `<circle cx='176' cy='44' r='6.5'/><path d='M78 92l9-7 7 9-9 7z'/>`)}${f(p.accent, `<path d='M66 176l16-3-7 14z'/><circle cx='26' cy='84' r='4'/>`)}${s(b, 'M196 88l9 12M120 168l-13 6')}${s(c, 'M40 200h16M132 74l4-14')}</g>`); }
    default: return null;
  }
}
const oklchDark = (hex: string) => { const { r, g, b } = hexToRgb(hex)!; return r * 0.3 + g * 0.59 + b * 0.11 < 0.4; };

// ---- the picture at the foot ----

/** What a picture at the foot does to the words that come to lie on it (as `SHADE`). */
export const FOOT_SHADE: Readonly<Record<string, number>> = { lights: 0.16, city: 0.05, hills: 0.05, mountains: 0.05, trees: 0.05, sea: 0.05, flowers: 0.04 };
/** Its width before it comes again, and its height. */
const FOOT: Readonly<Record<string, [number, number]>> = { lights: [420, 150], city: [480, 150], hills: [520, 130], mountains: [560, 170], trees: [440, 130], sea: [400, 120], flowers: [330, 96] };

/** A small landscape along the wall's foot, in its own colors: shapes a little nearer or farther than the wall, never so near
 *  the words' color that they aren't read on it. `up`: what it stands on, a bar's height. Null: none. */
export function footOf(name: string | number, p: Palette, more: readonly string[], up = '0px'): string | null {
  const size = FOOT[name];
  if (!size) return null;
  const [w, h] = size, [gl, gc, gh] = oklchOf(hexToRgb(p.ground)!), [al, ac, ah] = oklchOf(hexToRgb(p.accent)!), dark = p.deep || oklchDark(p.ground), rgb = (x: string) => hexToRgb(x)!;
  // (Read on it: as the quiet words are on the wall. By day it's only a little deeper than the wall, by night it may be as dark as it likes.)
  const read = (hex: string) => contrast(rgb(p.muted), rgb(hex)) >= 4.5;
  const land = (drop: number, hue: number, c: number) => { for (let d = drop; ; d -= 0.01) { const hex = rgbToHex(oklch(Math.max(0.07, gl - d), c, hue)); if (d <= 0.02 || read(hex)) return hex; } };
  // Land has the wall's own hue where it has one, else the land's: green hills on a white wall, blue ones in a blue evening.
  // (All in ink where the wall and the accent are.)
  const drawn = gc < 0.03 && ac < 0.03, own = gc > (dark ? 0.02 : 0.05), field = own ? gh : 140, water = own ? gh : 230, chroma = drawn ? 0.004 : dark ? Math.max(gc, 0.025) : own ? gc * 1.15 + 0.01 : 0.055;
  const near = (hue: number) => land(dark ? 0.11 : 0.15, hue, chroma), mid = (hue: number) => land(dark ? 0.065 : 0.1, hue, chroma), far = (hue: number) => land(dark ? 0.03 : 0.055, hue, chroma * 0.9);
  const lit = (a: number) => rgbCss(rgb(dark ? rgbToHex(oklch(Math.max(al, 0.8), Math.min(Math.max(ac, 0.08), 0.14), ac < 0.04 ? 80 : ah)) : p.accent), a);
  const shape = (fill: string, d: string) => `<path fill='${fill}' d='${d}'/>`;
  const draw = (): string => {
    switch (name) {
      // Street lights out of focus, warm ones beside the accent.
      case 'lights': { const lamp = (x: number, y: number, r: number, hue: number, a: number) => { const lamp = rgb(rgbToHex(oklch(dark ? 0.8 : 0.78, 0.12, hue))); let much = Math.round(a * (dark ? 100 : 120)); while (much > 5 && !read(rgbToHex(lerp(rgb(p.ground), lamp, much / 100)))) much--; const c = rgbCss(lamp, much / 100); return `<circle cx='${x}' cy='${y}' r='${r}' fill='${c}'/><circle cx='${x}' cy='${y}' r='${r - 1.5}' fill='none' stroke='${c}' stroke-width='3'/>`; }; const warm = ac < 0.04 ? 75 : ah;
        return [[34, 148, 40, warm, 0.24], [118, 126, 24, warm + 22, 0.2], [214, 152, 50, warm - 24, 0.22], [262, 84, 15, warm + 10, 0.18], [72, 62, 13, warm - 20, 0.17], [168, 48, 9, warm + 24, 0.2], [312, 130, 30, warm + 16, 0.2], [384, 144, 38, warm - 12, 0.22], [356, 66, 11, warm + 20, 0.18]].map(([x, y, r, u, a]) => lamp(x, y, r, u, a)).join(''); }
      case 'city': { const hue = own ? gh : 255, houses = (fill: string, list: string) => shape(fill, `${list.split(' ').map((b) => { const [x, y, bw] = b.split(',').map(Number); return `M${x} 150V${y}h${bw}V150z`; }).join('')}`);
        const windows = 'M18 84h3v5h-3zM28 84h3v5h-3zM28 98h3v5h-3zM18 112h3v5h-3zM74 66h3v5h-3zM84 80h3v5h-3zM74 94h3v5h-3zM84 108h3v5h-3zM133 100h3v5h-3zM143 114h3v5h-3zM196 58h3v5h-3zM206 72h3v5h-3zM196 86h3v5h-3zM206 86h3v5h-3zM196 114h3v5h-3zM250 92h3v5h-3zM262 106h3v5h-3zM318 74h3v5h-3zM328 88h3v5h-3zM318 102h3v5h-3zM384 96h3v5h-3zM396 110h3v5h-3zM444 70h3v5h-3zM454 84h3v5h-3zM444 98h3v5h-3z';
        return `${houses(far(hue), '0,62,30 42,40,26 96,70,34 150,34,24 172,54,18 224,66,34 278,44,26 340,60,30 366,36,22 412,58,28 462,48,18')}${houses(near(hue), '8,74,32 40,104,24 64,56,32 104,120,20 124,90,32 160,112,26 186,48,32 188,42,2 220,108,18 242,82,34 278,120,28 308,64,32 342,112,26 376,86,34 412,122,20 434,60,34 470,110,10')}${shape(lit(dark ? 0.85 : 0.6), windows)}`; }
      case 'hills': return `${shape(far(field), 'M0 58Q70 14 150 44T300 40T430 30T520 58V130H0z')}${shape(mid(field), 'M0 92Q60 50 140 74T290 84T410 62T520 92V130H0z')}${shape(near(field), 'M0 112Q80 84 170 106T340 108T460 96T520 112V130H0z')}<g fill='${near(field)}'><path d='M118 72q-9-2-9-13 0-12 9-20 9 8 9 20 0 11-9 13v9h-1zM136 76q-6-2-6-9 0-9 6-14 6 5 6 14 0 7-6 9v7h-1zM396 62q-9-2-9-13 0-12 9-20 9 8 9 20 0 11-9 13v9h-1z'/></g>`;
      case 'mountains': { const snow = rgbCss(rgb(dark ? p.ink : '#ffffff'), dark ? 0.2 : 0.8), hue = own ? gh : 250; return `${shape(far(hue), 'M0 104L58 44 92 78 150 14 214 88 252 56 316 108 372 40 430 92 486 52 560 104V170H0z')}${shape(snow, 'M150 14l22 25-9-3-7 9-8-7-9 5-6-9zM372 40l18 16-9-1-6 7-7-6-8 2zM58 44l13 13-7-1-6 6-5-6-7 1z')}${shape(mid(hue), 'M0 132L70 82 122 126 196 74 262 134 330 92 398 136 470 84 560 132V170H0z')}${shape(near(hue), 'M0 152Q90 126 190 148T390 150T560 152V170H0z')}`; }
      case 'trees': { const fir = (x: number, y: number, s: number) => { const q = (a: number, b: number) => `${Math.round((x + a * s) * 10) / 10} ${Math.round((y + b * s) * 10) / 10}`; return `M${q(0, -52)}L${q(9, -34)} ${q(5, -34)} ${q(14, -18)} ${q(8, -18)} ${q(18, 0)} ${q(2, 0)} ${q(2, 8)} ${q(-2, 8)} ${q(-2, 0)} ${q(-18, 0)} ${q(-8, -18)} ${q(-14, -18)} ${q(-5, -34)} ${q(-9, -34)}z`; };
        const row = (list: [number, number, number][]) => list.map((t) => fir(...t)).join('');
        return `${shape(far(field), `${row([[20, 92, 0.9], [62, 96, 1.1], [104, 90, 0.8], [150, 94, 1.2], [196, 92, 0.9], [238, 96, 1.1], [286, 90, 0.85], [330, 95, 1.15], [376, 92, 0.9], [420, 94, 1]])}M0 96q110-10 220 0t220 0V130H0z`)}${shape(near(field), `${row([[40, 118, 1.25], [88, 120, 0.9], [176, 118, 1.35], [222, 121, 0.95], [308, 118, 1.2], [352, 121, 0.85], [402, 119, 1.3]])}M0 120q110-8 220 0t220 0V130H0z`)}`; }
      case 'sea': { const wave = (y: number, by: number, at: number) => `M0 ${y}${Array.from({ length: 10 }, (_, i) => `q${10} ${(i + at) % 2 ? by : -by} 20 0t20 0`).join('')}V120H0z`;
        return `${shape(far(water), wave(58, 5, 0))}<g transform='translate(150 60) rotate(-4)'>${shape(dark ? rgbCss(rgb(p.ink), 0.7) : p.surface, 'M1-40Q22-22 20-6H1zM-2-34V-6H-16Q-14-22-2-34z')}${shape(near(water), 'M-22-3H26l-7 10H-14z')}</g>${shape(mid(water), wave(74, 6, 1))}${shape(near(water), wave(96, 7, 0))}`; }
      // Grass with flowers in it, in the colors that go together.
      case 'flowers': { const heads = dark ? more.map((_, i) => rgbToHex(oklch(0.62, drawn ? 0.004 : 0.1, [ah, ah + 42, ah - 48, 95][i]))) : [ah, ah + 42, ah - 48, 85].map((u) => rgbToHex(oklch(drawn ? 0.6 : 0.74, drawn ? 0.004 : 0.13, u)));
        const flower = (x: number, y: number, r: number, i: number) => `<path d='M${x} ${y}Q${x + 3} ${(y + 96) / 2} ${x} 96' stroke='${near(140)}' stroke-width='2' fill='none'/><g fill='${heads[i]}'>${[0, 72, 144, 216, 288].map((t) => `<circle cx='${Math.round((x + Math.sin((t * Math.PI) / 180) * r) * 10) / 10}' cy='${Math.round((y - Math.cos((t * Math.PI) / 180) * r) * 10) / 10}' r='${r * 0.72}'/>`).join('')}</g><circle cx='${x}' cy='${y}' r='${r * 0.55}' fill='${dark || drawn ? p.ground : '#fff6d8'}'/>`;
        const blades = Array.from({ length: 33 }, (_, i) => { const x = i * 10 + (i % 3) * 2, t = 22 + ((i * 7) % 17); return `M${x} 96q${(i % 2 ? 1 : -1) * 3}-${t / 2} ${(i % 2 ? 1 : -1) * 7}-${t}q${i % 2 ? -1 : 1} ${t / 2} ${i % 2 ? -1 : 1} ${t}z`; }).join('');
        return `${flower(26, 44, 6, 0)}${flower(74, 58, 4.5, 1)}${flower(116, 34, 7, 2)}${flower(158, 60, 4.5, 3)}${flower(204, 42, 6, 0)}${flower(250, 56, 5, 2)}${flower(296, 38, 6.5, 1)}${shape(near(140), `${blades}M0 84q82-6 165 0t165 0V96H0z`)}`; }
      default: return '';
    }
  };
  // (The sky over it grows lighter toward the ground.)
  const sky = `linear-gradient(transparent 40%,${dark ? rgbCss(rgb(p.ink), Math.round(FOOT_SHADE[name] * 60) / 100) : 'rgba(255, 255, 255, 0.35)'})`;
  return `${svg(w, h, draw()).replace(` 0 0/${w}px ${h}px`, ` 0 calc(100% - ${up})/${w}px ${h}px repeat-x`)},${sky}`;
}
