// A look's own icons for what Margin draws itself: its menus, the bar over the page, the command bar's commands, the
// Easel, Boost and Library panels. (Those in the template are swapped as it's built.) They come with the look's template,
// one `<g class="mark-name">` each in its `<svg class="look-marks">` (scripts/build.ts, from the theme's icons/icons.svg), and are
// taken out of it as the theme loads: drawn one by one where they're shown, never in place.
type MarkSet = 'tool' | 'menu' | 'command' | 'panel';
export interface LookMarks { id: string, box: string, held: ReadonlyMap<string, Element> }

// The icons' names where they aren't the drawing's own (compact-glyphs.ts, easel-style.ts BOARD_ICONS).
const NAMES: Record<MarkSet, Record<string, string>> = {
  tool: { copy: 'link', add: 'plus', stop: 'close', permissions: 'settings', panes: 'layout' },
  menu: { space: 'space-new', tab: 'tab-new', return: 'chevron-left', starOff: 'star-off', ask: 'bulb', left: 'back', right: 'forward' },
  command: { 'private-window': 'private', space: 'spaces', clear: 'trash', flip: 'swap', browsing: 'globe', separate: 'detach', unmute: 'sound', themes: 'palette', browser: 'top', toolbar: 'top', brief: 'bulb', history: 'restore' },
  panel: { tab: 'tab-new', easels: 'easel', routing: 'route', boosts: 'boost' },
};
export const markName = (set: MarkSet, name: string): string => (Object.hasOwn(NAMES[set], name) ? NAMES[set][name] : name);

/** The marks a theme's template carries, taken out of it; null for a theme with none. */
export function takeMarks(id: string, template: ParentNode): LookMarks | null {
  const store = template.querySelector('svg.look-marks');
  if (!store) return null;
  store.remove();
  return { id, box: store.getAttribute('viewBox') ?? '0 0 24 24', held: new Map([...store.children].map((g) => [/^mark-([\w-]+)/.exec(g.getAttribute('class') ?? '')?.[1] ?? '', g])) };
}

const SVG = 'http://www.w3.org/2000/svg';
/** The look's icon for a mark, ready to place; null when it has none (Margin's own is drawn then). */
export function drawMark(doc: Document, marks: LookMarks | null | undefined, set: MarkSet, name: string): SVGSVGElement | null {
  const held = marks?.held.get(markName(set, name));
  if (!marks || !held) return null;
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'k-i');
  svg.setAttribute('viewBox', marks.box);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.append(doc.importNode(held, true));
  return svg;
}
/** The same as an image's text, in one colour. */
export function markImage(marks: LookMarks | null | undefined, set: MarkSet, name: string, ink: string): string | null {
  const held = marks?.held.get(markName(set, name));
  return marks && held ? `<svg xmlns="${SVG}" width="24" height="24" viewBox="${marks.box}" color="${ink}" fill="none" stroke="${ink}">${held.innerHTML}</svg>` : null;
}
