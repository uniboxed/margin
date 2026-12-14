// Advice only, when a creator checks, imports, edits or shares a package.
// Reuse the sanitizer's tokenizer. No work on a theme switch or pointer move.
import { tokenizeCss, type Token } from './sanitize.ts';

const LAYOUT = ['left', 'right', 'top', 'bottom', 'inset', 'width', 'height', 'min-width', 'min-height', 'max-width',
  'max-height', 'margin', 'padding', 'border-width', 'font-size', 'line-height', 'flex', 'gap', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'letter-spacing', 'word-spacing'];
const PAINT = new Set(['filter', 'backdrop-filter', '-webkit-backdrop-filter', 'box-shadow', 'text-shadow']);
const TIMING = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end', 'normal', 'allow-discrete']);
const SKIP = new Set(['none', 'inherit', 'unset', 'initial', 'revert', 'revert-layer']);
const isLayout = (prop: string) => prop === 'all' || LAYOUT.some(p => prop === p || prop.startsWith(p + '-'));

export type MotionNote = {
  line: number, what: 'transition' | 'animation', property: string,
  reason: 'layout' | 'paint' | 'delay' | 'loop',
};

type Scope = { frames: boolean, hover: boolean, control: boolean, seen: Set<string> };
const CONTROL = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary', 'm-chrome-button', 'tab', 'row', 'menuitem', 'menu-item', 'option', 'data-highlight']);
const word = (token: Token) => token.t === 'ident' ? String(token.v).toLowerCase() : '';
const time = (token: Token) => token.t === 'dim' && /^(ms|s)$/i.test(token.unit ?? '');

/** Scan each declaration once. Only top-level commas split animation lists.
 * Keep source positions even in nested @media, keyframes and CSS nesting. */
export function motionNotes(source: string): MotionNote[] {
  const css = source.replace(/\r\n?|\f/g, '\n');
  if (!/(?:transition|animation|keyframes|\\)/i.test(css)) return [];
  const notes: MotionNote[] = [];
  const scopes: Scope[] = [];
  let line = 1, position = 0;
  function declaration(tokens: Token[]) {
    const scope = scopes.at(-1);
    if (!scope || tokens[1]?.t !== ':') return;
    const seen = scope.seen;
    const prop = word(tokens[0]);
    const what = prop.startsWith('transition') ? 'transition' : 'animation';
    if (!scope.frames && !prop.startsWith('transition') && !prop.startsWith('animation')) return;
    function note(reason: MotionNote['reason'], property: string) {
      const key = reason + ':' + property;
      if (seen.has(key)) return;
      seen.add(key);
      // Line numbers advance with the parser, even for a long minified file.
      while (position < tokens[0].s) if (css[position++] === '\n') line++;
      notes.push({ line, what, property, reason });
    }
    function property(name: string) {
      if (isLayout(name)) note('layout', name);
      else if (PAINT.has(name)) note('paint', name);
    }
    if (scope.frames) { property(prop); return; }
    if (tokens.at(-2)?.v === '!' && word(tokens.at(-1)!) === 'important') tokens.length -= 2;
    for (let start = 2, i = 2; i <= tokens.length; i++) {
      if (i < tokens.length && tokens[i].t !== ',') continue;
      const item = tokens.slice(start, i);
      start = i + 1;
      if (!item.length) continue;
      const words = item.map(word).filter(Boolean);
      const times = item.filter(time);
      const name = words.find(w => !TIMING.has(w));
      if (prop === 'transition' || prop === 'transition-property') {
        if (name === 'none' || (times[0]?.v === 0 && !(times[1]?.v > 0))) continue;
        if (name && !SKIP.has(name)) property(name);
        else if (!name && times.length) property('all');
      }
      if ((prop === 'animation' || prop === 'animation-iteration-count') && words.includes('infinite')
        && !(prop === 'animation' && (times[0]?.v === 0 || words.includes('none')))) {
        note('loop', 'infinite');
      }
      const delay = prop === 'animation' || prop === 'transition' ? times[1]
        : prop === 'animation-delay' || prop === 'transition-delay' ? times[0] : undefined;
      // The transition can live on the resting control, independent of
      // the rule that sets its hover colour. Include implicit "all".
      const fill = prop === 'transition-delay' || (prop === 'transition' &&
        (!name || name === 'all' || name.includes('color') || name === 'background' || (scope.control && name === 'opacity') || PAINT.has(name)));
      if (delay && delay.v > 0 && (scope.hover || fill)) note('delay', what + '-delay');
    }
  }
  let tokens: Token[] = [];
  let depth = 0, hover = false, control = false, colon = false;
  for (const token of tokenizeCss(css)) {
    if (token.t === 'ws') continue;
    if (colon && word(token) === 'hover') hover = true;
    if (!control && token.t === 'ident' && CONTROL.has(word(token))) control = true;
    colon = token.t === ':';
    if (token.t === 'func' || token.t === '(' || token.t === '[') {
      if (!depth) tokens.push(token);
      depth++;
    } else if (token.t === ')' || token.t === ']') {
      if (depth) depth--;
    } else if (!depth && token.t === '{') {
      const outer = scopes.at(-1);
      const frames = !!outer?.frames || (tokens[0]?.t === 'at' && /^(?:-webkit-)?keyframes$/i.test(tokens[0].v));
      // @media (hover: hover) describes the device, not a hovered control.
      const selector = tokens[0]?.t !== 'at';
      scopes.push({ frames, hover: (selector && hover) || !!outer?.hover,
        control: (selector && control) || !!outer?.control, seen: outer?.frames ? outer.seen : new Set() });
      tokens = [];
      hover = control = false;
    } else if (!depth && (token.t === '}' || token.t === ';')) {
      declaration(tokens);
      if (token.t === '}') scopes.pop();
      tokens = [];
      hover = control = false;
    } else if (!depth) tokens.push(token);
  }
  return notes;
}

const advice = {
  layout: 'May repeat layout each frame. Consider `transform`, `translate` or `opacity`.',
  paint: 'Animating filters or shadows can repaint large areas. Try fading a small overlay.',
  delay: 'A delay can make highlights trail the pointer. Consider animating a separate detail.',
  loop: 'This animation repeats continuously. Pause it when idle and respect reduced motion.',
};

export function motionAdvice(notes: MotionNote[], file = 'theme.css'): string[] {
  return notes.map(n => '  ' + file + ':' + n.line + ': ' +
    (n.reason === 'delay' ? '' : n.what === 'transition' ? 'a transition of ' : 'an animation using ') +
    '`' + n.property + '`: ' + advice[n.reason]);
}

/** No theme-supplied strings in the preview or the sharing prompt. */
export function motionSummary(css: string): string {
  const notes = motionNotes(css);
  const kinds = new Set(notes.map(n => n.reason));
  if (!kinds.size) return '';
  const items = [
    kinds.has('delay') && 'delayed feedback',
    kinds.has('layout') && 'layout changes',
    kinds.has('paint') && 'filters or shadows',
    kinds.has('loop') && 'looping animations',
  ].filter(Boolean);
  return 'Review ' + items.join(', ') + ' in theme.css, starting on line ' + notes[0].line + '.';
}
