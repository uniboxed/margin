// One 24-unit outline per command. Keep the path in the menu, independent
// of the label, so renames, confirmation and localization do not change it.
const shapes = {
  space: 'M6 17H5a2 2 0 0 1-2-2L1.7 5a2 2 0 0 1 2-2L13 2a2 2 0 0 1 2 2v1M10 7h9q2 0 2 2v11q0 2-2 2h-9q-2 0-2-2V9q0-2 2-2ZM11.5 14.5h6m-3-3v6',
  folder: 'M2.5 7V6a2 2 0 0 1 2-2h5l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V7.5h16',
  easel: 'M2 15 12 5c3-3 6-1 4 2L8 17c-2 3 0 5 3 2l6-6c3-3 5-1 3 2l-2 3q-3 5 4 2',
  boost: 'm14 2 8 8-4 4-2-2-3 3 2 2-2 2-3-3-4 5a2 2 0 0 1-3-3l5-4-3-3 2-2 2 2 3-3-2-2ZM5 2v5M2.5 4.5h5',
  split: 'M20 17v1q0 2-2 2H5q-2 0-2-2V6q0-2 2-2h13q2 0 2 2v1M11 4v16m5-8h6m-3-3v6',
  tab: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Zm7 5v6m-3-3h6',
  more: 'M4 11a1 1 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0M20 11a1 1 0 1 0 .01 0',
  return: 'm14 5-7 7 7 7',
  move: 'M3 12h17m-7-7 7 7-7 7',
  edit: 'm4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1Zm10-10 5 5',
  trash: 'M3 6h18M9 3h6M6 6l1 14q0 1 2 1h6q2 0 2-1l1-14m-8 4v7m4-7v7',
  star: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  unpin: 'm3 3 18 18M7 10l-4 1 10 10 1-4m4-4 2 1 2-2L12 2l-2 2 1 2M8 16l-6 6',
  pin: 'm10 4 2-2 10 10-2 2-2-1-5 4v4L3 11h4l4-5ZM8 16l-6 6',
  close: 'M5 5l14 14M19 5 5 19',
  copy: 'M10 9h9q2 0 2 2v8q0 2-2 2h-9q-2 0-2-2v-8q0-2 2-2ZM4 15q-2 0-2-2V5q0-2 2-2h9q2 0 2 2',
  link: 'm9 9 5-5a4.25 4.25 0 0 1 6 6l-4 4m-1 1-5 5a4.25 4.25 0 0 1-6-6l4-4m0 6 8-8',
  preview: 'M2 12Q12-3 22 12 12 27 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  sound: 'M3 9h4l6-5v16l-6-5H3ZM17 9q3 3 0 6m3-9q5 6 0 12',
  sleep: 'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  palette: 'M12 3a9 9 0 0 0 0 18c5 0-2-6 4-6h2c6 0 3-12-6-12ZM7 12v.4M10 8v.4M15 8v.4',
  route: 'M5 20v-4C5 5 18 15 18 4m-4 3 4-4 4 4M5 11V3M2 6l3-3 3 3',
  swap: 'M3 8h17l-4-4m5 12H4l4 4',
  open: 'M10 5H4v15h15v-6M10 14 21 3m-7 0h7v7',
  profile: 'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0ZM4 21q0-7 8-7t8 7Z',
};
const commands: Record<string, keyof typeof shapes> = {
  'group-folders':'folder', 'group-spaces':'move', 'group-themes':'palette', 'group-split':'split', 'group-more':'more',
  rename:'edit', editBackground:'palette', update:'edit', setTheme:'palette', delete:'trash', copyUrl:'link', copyLinks:'link',
  markdown:'link', duplicate:'copy', mute:'sound', unload:'sleep', pinAt:'folder', icon:'palette',
  moveToSpace:'move', nest:'move', openIn:'open', 'newSpace.open':'space', 'quickTab.open':'open',
  'split.breakOut':'open', 'split.toggleAxis':'swap', 'split.remove':'close', 'favorite.remove':'star',
  'pin.move':'folder', favorite:'star', linkRules:'route',
};
export function drawMenuIcons(slot: HTMLElement) {
  for (const item of slot.querySelectorAll<HTMLElement>('.menu-item[data-icon]')) {
    const id = item.dataset.icon!;
    const mark = item.querySelector<HTMLElement>('.menu-icon');
    if (!mark || mark.dataset.glyph === id) continue;
    mark.dataset.glyph = id;
    // The choice already starts with its own pictogram.
    if (id === 'folder.setIcon' || /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})/u.test(item.textContent?.trim() ?? '')) {
      mark.replaceChildren();
      continue;
    }
    const [kind, verb] = id.split('.');
    const shape = commands[id] ?? commands[verb] ?? (verb in shapes ? verb : commands[kind] ?? kind);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = slot.ownerDocument.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = slot.ownerDocument.createElementNS(ns, 'path');
    path.setAttribute('d', shapes[shape as keyof typeof shapes] ?? shapes.more);
    svg.append(path);
    mark.replaceChildren(svg);
  }
}
