// One 24-unit outline per command. Keep the path in the menu, independent
// of the label, so renames, confirmation and localization do not change it.
import { drawGlyph, menuGlyphs as shapes } from '../compact-glyphs.ts';
import { drawMark, type LookMarks } from '../look-marks.ts';

const commands: Record<string, keyof typeof shapes> = {
  'group-folders':'folder', 'group-spaces':'move', 'group-themes':'palette', 'group-split':'layout', 'group-more':'more',
  rename:'rename', editBackground:'palette', update:'edit', setTheme:'palette', delete:'trash', copyUrl:'link', copyLinks:'link',
  markdown:'markdown', duplicate:'duplicate', mute:'sound', unload:'sleep', pinAt:'folder', icon:'palette',
  moveToSpace:'move', nest:'move', openIn:'open', 'newSpace.open':'space', 'quickTab.open':'open',
  'split.breakOut':'detach', 'split.separate':'open', 'split.toggleAxis':'swap', 'split.remove':'detach', 'split.closePane':'close', 'split.arrange':'grid', 'favorite.remove':'starOff',
  'pin.move':'folder', favorite:'star', linkRules:'route', 'boost.open':'boost', 'easel.open':'easel', 'settings.open':'settings',
};
export function drawMenuIcons(slot: HTMLElement, marks?: LookMarks | null) {
  for (const item of slot.querySelectorAll<HTMLElement>('.menu-item[data-icon]')) {
    const id = item.dataset.icon!;
    const mark = item.querySelector<HTMLElement>('.menu-icon');
    if (!mark) continue;
    // The choice already starts with its own pictogram.
    if (id === 'folder.setIcon' || /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})/u.test(item.textContent?.trim() ?? '')) {
      if (mark.firstChild) mark.replaceChildren();
      delete mark.dataset.glyph;
      continue;
    }
    if (mark.dataset.glyph === id) continue;
    mark.dataset.glyph = id;
    const [kind, verb] = id.split('.');
    const shape = commands[id] ?? commands[verb] ?? (verb in shapes ? verb : commands[kind] ?? kind);
    const own = drawMark(slot.ownerDocument, marks, 'menu', Object.hasOwn(shapes, shape) ? shape : 'more');
    if (own) { mark.replaceChildren(own); continue; }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = slot.ownerDocument.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = slot.ownerDocument.createElementNS(ns, 'path');
    drawGlyph(path, Object.hasOwn(shapes, shape) ? shapes[shape as keyof typeof shapes] : shapes.more);
    svg.append(path);
    mark.replaceChildren(svg);
  }
}
