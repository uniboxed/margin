// The window's three buttons: close, minimize and full screen (`window.close`, `window.minimize`, `window.fullscreen`),
// drawn by the theme where it likes, in Margin's own window alone (`window.buttons`). A theme's own go in its
// `<m-window-controls>` or its `window-controls` part (themes README, "The window's buttons"); one that says only where
// they are (an empty `<m-window-controls>`) gets these: three plain dots in its own ink, 12 pt and 20 apart, their signs
// while the pointer or the keys are on them.

/** Their signs, Margin's own shapes in a 12 × 12 box; the third's by its state (`full`: go back). */
export const WINDOW_SIGNS = {
  close: 'M3.7 3.7 8.3 8.3M8.3 3.7 3.7 8.3',
  minimize: 'M3.2 6H8.8',
  full: 'M6.9 3.3H8.7V5.1M8.5 3.5 6.7 5.3M5.1 8.7H3.3V6.9M3.5 8.5 5.3 6.7',
  back: 'M8.6 5.2H6.8V3.4M7 5 8.8 3.2M3.4 6.8H5.2V8.6M5 7 3.2 8.8',
};

const SVG = 'http://www.w3.org/2000/svg';
const BUTTONS: [action: string, label: string, signs: (keyof typeof WINDOW_SIGNS)[]][] = [
  ['window.close', 'closeLabel', ['close']],
  ['window.minimize', 'minimizeLabel', ['minimize']],
  ['window.fullscreen', 'fullLabel', ['full', 'back']],
];

/** The plain ones, as a template the view compiles like a theme's own (ui/render.ts). */
export function plainWindowButtons(doc: Document): Element {
  const el = doc.createElement('m-window-buttons');
  el.setAttribute('m-attr:data-front', '{{window.focused}}');
  el.setAttribute('m-attr:data-full', '{{window.full}}');
  for (const [action, label, signs] of BUTTONS) {
    const button = doc.createElement('button');
    button.setAttribute('m-action', action);
    button.setAttribute('m-attr:aria-label', `{{window.${label}}}`);
    button.setAttribute('m-attr:title', `{{window.${label}}}`);
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('aria-hidden', 'true');
    for (const sign of signs) {
      const path = doc.createElementNS(SVG, 'path');
      path.setAttribute('d', WINDOW_SIGNS[sign]);
      path.setAttribute('class', `m-sign-${sign}`);
      svg.append(path);
    }
    button.append(svg);
    el.append(button);
  }
  return el;
}

// (`!important` where a theme's own rules for every button would undo a round dot; its ink stays the theme's.)
export const WINDOW_BUTTONS_CSS = `
m-window-buttons{display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;width:100%;min-width:52px;height:100%;min-height:12px}
m-window-buttons>button{all:unset!important;position:relative!important;flex:none!important;display:block!important;box-sizing:border-box!important;width:12px!important;height:12px!important;border-radius:50%!important;background:color-mix(in srgb,currentColor 30%,transparent)!important;cursor:default!important}
m-window-buttons>button::before{content:"";position:absolute;inset:-6px -4px}
m-window-buttons>button:active{background:color-mix(in srgb,currentColor 46%,transparent)!important}
m-window-buttons>button:focus-visible{outline:2px solid currentColor!important;outline-offset:2px!important}
m-window-buttons>button>svg{position:absolute;inset:0;width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round;opacity:0;pointer-events:none}
m-window-buttons:is(:hover,[m-hover],:has(button:focus-visible))>button>svg{opacity:.9}
m-window-buttons:not([data-front],:hover,[m-hover])>button{opacity:.55!important}
m-window-buttons:not([data-full]) .m-sign-back,m-window-buttons[data-full] .m-sign-full{display:none}
`;
