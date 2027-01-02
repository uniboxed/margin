// One 24-unit outline per command. Keep the path in the menu, independent
// of the label, so renames, confirmation and localization do not change it.
import { commandGlyphs, drawGlyph, menuGlyphs as shapes } from '../compact-glyphs.ts';
import { drawMark, type LookMarks } from '../look-marks.ts';

const commands: Record<string, keyof typeof shapes> = {
  'group-folders':'folder', 'group-spaces':'move', 'group-themes':'palette', 'group-split':'layout', 'group-more':'more',
  rename:'rename', editBackground:'palette', update:'edit', setTheme:'palette', delete:'trash', copyUrl:'link', copyLinks:'link',
  markdown:'markdown', duplicate:'duplicate', mute:'sound', unload:'sleep', pinAt:'folder', icon:'palette',
  moveToSpace:'move', nest:'move', openIn:'open', 'newSpace.open':'space', 'quickTab.open':'open',
  'split.breakOut':'detach', 'split.separate':'open', 'split.remove':'detach', 'split.closePane':'close', 'favorite.remove':'starOff',
  'space.icon':'grid', 'space.delete':'trash', 'themes.open':'swap', 'pin.move':'folder', favorite:'star', linkRules:'route', 'boost.open':'boost', 'easel.open':'easel', 'settings.open':'settings',
};
// New ones: a folder with a plus, where the menu lists folders beside them.
const NEW_FOLDER = ['folder.newIn', 'folder.newWithTab', 'folder.newWithPin'];
const NS = 'http://www.w3.org/2000/svg';

/** `markOf`: the row's folder's or space's own icon ('' for one with none), null for any other row. */
export function drawMenuIcons(slot: HTMLElement, marks: LookMarks | null | undefined, markOf: (item: HTMLElement) => string | null) {
  const doc = slot.ownerDocument;
  for (const item of slot.querySelectorAll<HTMLElement>('.menu-item[data-icon]')) {
    const id = item.dataset.icon!;
    const mark = item.querySelector<HTMLElement>('.menu-icon');
    if (!mark) continue;
    const its = markOf(item);
    const glyph = its === null ? id : `${id} ${its}`;
    if (mark.dataset.glyph === glyph) continue;
    mark.dataset.glyph = glyph;
    if (id === 'profile' && its?.startsWith('data:image/png;base64,')) {
      const image = doc.createElement('img');
      image.src = its; image.alt = ''; image.width = image.height = 16;
      mark.replaceChildren(image);
      continue;
    }
    if (its) { mark.replaceChildren(drawText(doc, its)); continue; }
    // (A space with no icon is a dot, as in the switcher.)
    if (its === '' && /\.(moveToSpace|openIn)$/.test(id)) { mark.replaceChildren(drawShape(doc, DOT)); continue; }
    if (NEW_FOLDER.includes(id)) { mark.replaceChildren(drawMark(doc, marks, 'command', 'folder-new') ?? drawShape(doc, commandGlyphs['folder-new'])); continue; }
    const [kind, verb] = id.split('.');
    const shape = its === '' ? 'folder' : commands[id] ?? commands[verb] ?? (verb in shapes ? verb : commands[kind] ?? kind);
    const known = Object.hasOwn(shapes, shape) ? shape as keyof typeof shapes : 'more';
    mark.replaceChildren(drawMark(doc, marks, 'menu', known) ?? drawShape(doc, shapes[known]));
  }
}
const DOT = { d: 'M8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0', weight: 0 };
function drawShape(doc: Document, glyph: Parameters<typeof drawGlyph>[1]) {
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = doc.createElementNS(NS, 'path');
  drawGlyph(path, glyph);
  svg.append(path);
  return svg;
}
// An icon that's text (an emoji): in a drawing's square, so every theme sizes and places it as its other icons.
function drawText(doc: Document, text: string) {
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const word = doc.createElementNS(NS, 'text');
  for (const [name, value] of Object.entries({ x: '12', y: '12', 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': '21', fill: 'currentColor', stroke: 'none' })) word.setAttribute(name, value);
  word.textContent = text;
  svg.append(word);
  return svg;
}
