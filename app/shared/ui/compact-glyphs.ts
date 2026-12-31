// Hand-drawn marks for the compact toolbar, menus and command bar. All use a
// 24-point square. A solid shape has a zero line weight and even-odd counters.
// Keep only the path data at rest. Menus and tools create one node per drawing
// when shown, and command images are made lazily in command-view.ts.
type Glyph = Readonly<{ d: string, weight: number }>;
const line = (d: string, weight = 2): Glyph => ({ d, weight });
const solid = (d: string) => line(d, 0);

export function drawGlyph(path: SVGPathElement, glyph: Glyph) {
  path.setAttribute('d', glyph.d);
  if (glyph.weight) path.setAttribute('stroke-width', String(glyph.weight));
  else {
    path.setAttribute('stroke', 'none');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('fill-rule', 'evenodd');
  }
}

const tab = 'M5.8 4.4h12.4q2.6 0 2.6 2.6v10q0 2.6-2.6 2.6H5.8q-2.6 0-2.6-2.6V7q0-2.6 2.6-2.6Z';
const star = 'M12 2.8q.5 0 .8.9l2.1 5.6 6 .3q1.9.1.5 1.3l-4.7 3.8 1.6 5.7q.5 1.8-1.1.8L12 17.7l-5.2 3.5q-1.6 1-1.1-.8l1.6-5.7-4.7-3.8q-1.4-1.2.5-1.3l6-.3 2.1-5.6q.3-.9.8-.9Z';
const folder = 'M2 8V6.6q0-2.2 2.3-2.2h3.4q1 0 1.8.6l1.3.9q.6.5 1.7.5h7.1Q22 6.4 22 8.7v8.9q0 2.2-2.4 2.2H4.3Q2 19.8 2 17.6V8Zm0 1.5h20';
const stacked = 'M6.7 18.5q-2.3.3-2.6-1.9L2.3 5.3q-.4-2.1 1.8-2.5l8.2-1.4q2.1-.4 2.5 1.8l.35 2.3M9.1 5.7h9.3q2.4 0 2.4 2.5v12q0 2.4-2.4 2.4H9.1q-2.4 0-2.4-2.4v-12q0-2.5 2.4-2.5Z';
const speaker = 'M2 10.3q0-1.5 1.4-1.5h2.8l4.4-3.7q1.3-1.1 1.3.6v12.6q0 1.7-1.3.6l-4.4-3.7H3.4Q2 15.2 2 13.7Z';
// A private window: an eye with a line through it, its lids parted where the line runs.
const shut = 'M10 5.1q1-.2 2-.2 6.3 0 10.3 7.1-1.1 2-2.6 3.5M6.3 6.6Q3.6 8.6 1.7 12q4 7.1 10.3 7.1 2.9 0 5.3-1.5M9.7 9.3a3.5 3.5 0 0 0 4.9 5M3.5 3l17.2 18';
const space = line(stacked + 'M13.8 11.1v6.2m-3.1-3.1h6.2', 2);
const easel = line('M2.4 14.3c4-4.1 10.2-10.6 12.7-10.6 3.4 0-2 5.7-5.2 10.3-3.6 5.2-1.7 7.5 2.6 3.4 2.5-2.4 5.5-5.4 7.3-5.4 2.6 0-1.3 4.7-1.7 6.2-1 3.2 1.3 3.1 3.5 1', 1.9);
const boost = line('M7.8 9.3 9.5 7.6q.5-.5 1.1.1l.4.4.8-1.5 1.3-4.2q.4-1.2 1.3-.3l7.7 8q.9.9-.2 1.5l-4.8 3.3.7.7q.6.6.1 1.2l-1.4 1.4q-.6.6-1.2 0l-2.5-2.5-4.1 5.7a2.7 2.7 0 1 1-3.8-3.8l5.6-4.1-2.7-2.9q-.7-.7 0-1.3ZM11 8.1l6.1 6.8m2.6-7.1q-.3 2.7-2.8 4.1M6.8 19.5v.1M4.2 2.1q.1 2.7 2.6 2.9-2.5.2-2.6 2.9Q4 5.2 1.5 5q2.5-.2 2.7-2.9Z', 1.7);
const pin = line('M9 14.9 2.8 21M4.8 11.4c1.3-1.5 3.4-1.6 4.8-1.2l3.9-4.6-.5-1.7q-.2-.8.4-1.3.6-.5 1.3.2l6.5 6.5q.7.7.2 1.3-.5.6-1.3.4l-1.7-.5-4.6 3.9c.4 1.4.3 3.5-1.2 4.8Z', 1.9);
const link = line('M18.1 11.6l1.6-1.6a5 5 0 0 0-7.1-7.1L9 6.5a5 5 0 0 0 1.8 8.2M5.9 12.4 4.3 14a5 5 0 0 0 7.1 7.1l3.6-3.6a5 5 0 0 0-1.8-8.2', 2.05);
const split = line('M20.6 7q0-2.5-2.6-2.5H4.9q-2.5 0-2.5 2.5v10q0 2.5 2.5 2.5H18q2.6 0 2.6-2.5M11.1 4.5v15m4.4-7.5h6.2m-3.1-3.1v6.2', 2.12);
const more = solid('M3.2 12a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M10.2 12a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M17.2 12a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0');
const settings = solid('M10 2h4l.6 2.6 1.7.7 2.3-1.4 2.8 2.8L20 9l.7 1.7 2.3.5v3.6l-2.6.5-.7 1.7 1.3 2.2-2.8 2.7-2.3-1.5-1.6.6-.5 2h-3.6l-.5-2-1.6-.6-2.3 1.5L3 19.2 4.3 17l-.7-1.7-2.6-.5v-3.6l2.3-.5L4 9 2.6 6.7l2.8-2.8 2.3 1.4 1.7-.7ZM8.2 12.5a3.8 3.8 0 1 0 7.6 0 3.8 3.8 0 1 0-7.6 0');
const markdown = line('M4.5 5.2h15Q22 5.2 22 8v8q0 2.8-2.5 2.8h-15Q2 18.8 2 16V8Q2 5.2 4.5 5.2ZM5.5 15V9l3 3.6 3-3.6v6m5-6v6m-2.1-2.1 2.1 2.1 2.1-2.1', 1.75);
const sidebar = line(tab + 'M9.5 4.5v15M5.8 8h1.3M5.8 10.5h1.3M5.8 13h1.3', 1.7);
const move = line('M2.8 12h18.4M14 4.8l7.2 7.2-7.2 7.2', 2.2);
const duplicate = line('M11 8h7.5q3 0 3 3v7.5q0 3-3 3H11q-3 0-3-3V11q0-3 3-3ZM5 16c-1.8 0-2.5-1.2-2.5-2.8V5.5q0-3 3-3h7.7Q16 2.5 16 5M14.7 11.9v5.8m-2.9-2.9h5.8', 1.8);
const unpin = line('M3 3l18 18M8.4 9.9q-2 .1-3.6 1.6l7.9 7.8q1.4-1.6 1.5-3.6M17 12l1.5-1.3 2.1.4q1.9.2.8-1.4l-7.1-7.1q-1.6-1.1-1.4.8l.4 2.1L12 7M8.7 15.4l-5.8 5.8', 1.9);
const archive = line('M4.2 4h15.6Q22 4 22 6.2v1Q22 9 19.8 9H4.2Q2 9 2 7.2v-1Q2 4 4.2 4ZM4.1 9v8.2q0 3 3 3h9.8q3 0 3-3V9M9.8 12.5h4.4', 1.85);
const sound = line(speaker + 'M15.6 9a5 5 0 0 1 0 6M19 6.2a9 9 0 0 1 0 11.6', 1.85);

export const toolGlyphs = {
  sidebar, boost: line(boost.d, 1.5), easel, markdown, more, pin, permissions: settings,
  // (The page toolbar's, drawn at 18 pt: docs/ARC-SIDEBAR.md "The page toolbar".)
  back: line('M19.85 12H4.15M10.4 5.75 4.15 12l6.25 6.25', 1.9),
  forward: line('M4.15 12h15.7M13.6 5.75 19.85 12l-6.25 6.25', 1.9),
  reload: line('M19.45 13.81A7.45 7.45 0 1 1 13.79 6.57M11.72 2.72l3.91 3.95-3.91 3.95', 1.85),
  copy: line('M10.69 18.91A4.01 4.01 0 0 1 5.52 12.79L6.67 11.67M12.61 9.4A4.01 4.01 0 0 1 13.79 15.91L11.15 18.52A4.01 4.01 0 0 1 4.53 16.91M13.3 5.11A4.01 4.01 0 0 1 18.47 11.22L17.32 12.34M11.37 14.62A4.01 4.01 0 0 1 10.2 8.09L12.84 5.5A4.01 4.01 0 0 1 19.46 7.09', 1.65),
  stop: line('M5.25 5.25l13.5 13.5M18.75 5.25l-13.5 13.5', 1.87),
  close: line('M5.25 5.25l13.5 13.5M18.75 5.25l-13.5 13.5', 1.87),
  panes: line('M6.5 3.53h11a2.97 2.97 0 0 1 2.97 2.97v11a2.97 2.97 0 0 1-2.97 2.97h-11a2.97 2.97 0 0 1-2.97-2.97v-11A2.97 2.97 0 0 1 6.5 3.53ZM12 3.53v16.94', 1.73),
  controls: line('M8.53 2.27h6.94q6.26 0 6.26 6.26v6.94q0 6.26-6.26 6.26H8.53q-6.26 0-6.26-6.26V8.53q0-6.26 6.26-6.26ZM7.33 9.2h4.71m3.26 0h1.37M7.33 14.8h1.37m3.26 0h4.71M12.04 9.2a1.63 1.63 0 1 0 3.26 0 1.63 1.63 0 1 0-3.26 0M8.7 14.8a1.63 1.63 0 1 0 3.26 0 1.63 1.63 0 1 0-3.26 0', 1.7),
  add: line('M4.7 12h14.6M12 4.7v14.6', 2.45),
  warning: line('M10.5 4.2q1.5-2.7 3 0L22 18.8q1 1.9-1.3 1.9H3.3Q1 20.7 2 18.8ZM12 9v4m0 3.5v.1'),
  camera: line('M1.7 9.2q0-2.4 2.4-2.4h2.1q1.1 0 1.7-1L8.5 5q.7-1 1.9-1h3.2q1.2 0 1.9 1l.6.8q.6 1 1.7 1h2.1q2.4 0 2.4 2.4v8.1q0 2.5-2.5 2.5H4.2q-2.5 0-2.5-2.5ZM7.7 13a4.3 4.3 0 1 0 8.6 0 4.3 4.3 0 1 0-8.6 0m11-3.5v.1', 1.46),
  extensions: line('M8.2 5.3H7q-2.2 0-2.2 2.2v1.3a3.2 3.2 0 1 0 0 6.4v1.3q0 2.2 2.2 2.2h1.2a3.8 3.8 0 1 1 7.6 0H17q2.2 0 2.2-2.2v-1.3a3.2 3.2 0 1 0 0-6.4V7.5q0-2.2-2.2-2.2h-1.2a3.8 3.8 0 1 1-7.6 0Z', 1.7),
  developer: solid('M2.3 18.9 13 9.2l2.3 2.3-9.7 10.7q-1.4 1.5-3.2-.3-1.6-1.5-.1-3ZM10.4 3.8Q8.4 3.4 7 5.4q-.6.6-.7-.2Q7.5.5 12 1.4q2 .3 3.2 1.6l3.1 3.1q.8.8 1.4.2l.7-.7 2.2 2.2-4.3 4.3-2.1-2.2.6-.6-1.1-1.2-1.8.5-2.1-2.1 1-1.4Q12.2 4 10.4 3.8Z'),
  inspector: line(tab + 'M3.5 9h17M8 9v10.5M11.5 12h5.7M11.5 15.5h3.2', 1.8),
  console: line(tab + 'M7.3 9l3.6 3-3.6 3m5.5 0h4', 1.8),
  top: line(tab + 'M3.5 10h17', 1.9),
  pip: line(tab + 'M12 12h6v5h-6Z', 1.8),
  lock: solid('M6.2 9V6.3a5.8 5.8 0 1 1 11.6 0V9Q20 9.2 20 11.4v9.1q0 2.5-2.5 2.5h-11Q4 23 4 20.5v-9.1Q4 9.2 6.2 9Zm2.2 0h7.2V6.3a3.6 3.6 0 1 0-7.2 0Z'),
  share: line('M8 8H7q-3 0-3 3v8q0 3 3 3h10q3 0 3-3v-8q0-3-3-3h-1M12 14V1.8M8.7 5.1 12 1.8l3.3 3.3', 1.7),
  scan: line('M4 6.3V3.4q0-2 2-2H9M15 1.4h3q2 0 2 2v2.9M4 17.7v2.9q0 2 2 2H9M15 22.6h3q2 0 2-2v-2.9M8 8h8M8 10.8h8M8 13.6h5M8 16.4h8', 1.65),
};

export const menuGlyphs = {
  space, easel, boost, split, more, move, pin, unpin, link, sound, markdown, duplicate, settings,
  folder: line(folder, 1.78),
  tab: line(tab + 'M12 8.9v6.2M8.9 12h6.2', 2.15),
  return: line('M15.3 5 8.2 12l7.1 7', 2.4),
  edit: line('M4.5 15.5 17 3q1.2-1.2 2.4 0l1.6 1.6q1.2 1.2 0 2.4L8.5 19.5 3 21ZM14.8 5.2l4 4', 1.95),
  rename: line('M7 3.5h1q4 0 4 3.5v10q0 3.5-4 3.5H7M17 3.5h-1q-4 0-4 3.5M17 20.5h-1q-4 0-4-3.5M8.5 12h7'),
  trash: line('M3.1 6.1h17.8M8.4 6V4.6q0-1.9 2-1.9h3.2q2 0 2 1.9V6M5 6.1l.9 13.2q.2 2.1 2.2 2.1h7.8q2 0 2.2-2.1L19 6.1M9.7 10l.2 7.4m4.4-7.4-.2 7.4', 1.9),
  star: line(star, 1.85),
  starOff: line(star + 'M3 3 21 21', 1.85),
  close: line('M5.4 5.4l13.2 13.2M18.6 5.4 5.4 18.6', 2.55),
  private: line(shut, 1.9),
  preview: line('M1.7 12q4-7.1 10.3-7.1T22.3 12q-4 7.1-10.3 7.1T1.7 12ZM8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0', 1.9),
  sleep: line('M20.9 14A9.1 9.1 0 0 1 10 3.1a9.1 9.1 0 1 0 10.9 10.9Z'),
  reset: line('M3.9 10A8.4 8.4 0 1 1 5 16.8M3.9 4.3V10h5.7'),
  palette: line('M12 2.4a9.6 9.6 0 0 0 0 19.2c4.7 0-1.7-6.1 4-6.1h1.6C25 15.5 22.2 2.4 12 2.4ZM6.3 12.5v.2M9 7.7v.2m5-.9v.2m3.8 3.3v.2', 1.95),
  route: line('M5.5 21v-6Q5.5 8 12 8h9m-4-4 4 4-4 4M5.5 14V3M2 6.5 5.5 3 9 6.5', 2.05),
  swap: line('M3 7.8h17.5l-4.4-4.4M21 16.2H3.5l4.4 4.4'),
  open: line('M10.8 5H6q-3 0-3 3v10q0 3 3 3h10q3 0 3-3v-4.8M10.3 13.7 20.8 3.2m-7.2 0h7.2v7.2'),
  profile: line('M7.5 7a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0ZM3.5 20Q4 14 12 14q8 0 8.5 6 0 1.5-2 1.5h-13q-2 0-2-1.5Z', 1.9),
  grid: line(tab + 'M12 4.5v15M3.3 12h17.4'),
  layout: line(tab + 'M12 4.5v15'),
  // (A split's layouts, and where a pane moves.)
  columns: line(tab + 'M9.1 4.5v15M14.9 4.5v15', 1.9), rows: line(tab + 'M3.3 9.5h17.4M3.3 14.5h17.4', 1.9),
  main: line(tab + 'M13.6 4.5v15M13.6 12h7.1', 1.9), stacked: line(tab + 'M3.3 12h17.4'),
  left: line('M21.2 12H2.8M10 4.8 2.8 12l7.2 7.2', 2.2), right: move,
  up: line('M12 21.2V2.8M4.8 10 12 2.8l7.2 7.2', 2.2), down: line('M12 2.8v18.4M4.8 14l7.2 7.2 7.2-7.2', 2.2),
  ask: line('M12 3.4c5.6 0 9.5 3.2 9.5 7.6s-3.9 7.6-9.5 7.6q-1.5 0-2.9-.3L4.4 20.9l.7-4.2Q2.5 14.4 2.5 11C2.5 6.6 6.4 3.4 12 3.4ZM8 11v.2m4-.2v.2m4-.2v.2', 1.9),
  detach: line('M8.6 4.5H4q-2 0-2 2v11q0 2 2 2h4.6q1.6 0 1.6-2v-11q0-2-1.6-2ZM15.4 4.5H20q2 0 2 2v11q0 2-2 2h-4.6q-1.6 0-1.6-2v-11q0-2 1.6-2Z', 1.8),
};

// Only the commands with their own compact artwork override the standard set.
export const commandGlyphs: Readonly<Record<string, Glyph>> = {
  'space-new': space, space: line(stacked), move, pin, unpin,
  'private-window': menuGlyphs.private,
  star: menuGlyphs.star, 'star-off': menuGlyphs.starOff,
  folder: menuGlyphs.folder, 'folder-new': line(folder + 'M12 11.7v5.6m-2.8-2.8h5.6', 1.8),
  'folder-open': line('M2 18V6.3Q2 4 4.3 4h4l2.4 2h7q2 0 2 2M2 18l3.4-7q.5-1 1.7-1h13.6q1.8 0 1.3 1.5L19.2 19q-.4 1-1.6 1H4q-2.3 0-2-2Z', 1.85),
  collapse: line('M7 3.7 12 8.7l5-5M7 20.3l5-5 5 5', 2.15),
  expand: line('M7 8.7 12 3.7l5 5M7 15.3l5 5 5-5', 2.15),
  rename: menuGlyphs.rename, duplicate, close: menuGlyphs.close, clear: menuGlyphs.trash,
  copy: line('M11 7.5h7.5q3 0 3 3v8q0 3-3 3H11q-3 0-3-3v-8q0-3 3-3ZM5 16c-1.8 0-2.5-1.2-2.5-2.8V5.5q0-3 3-3h7.7Q16 2.5 16 5', 1.8),
  restore: line('M3 8h12a6 6 0 1 1 0 12h-3M7.5 3.5 3 8l4.5 4.5'),
  flip: menuGlyphs.swap,
  'close-pane': line(tab + 'M9.5 4.5v15M12.8 9.8l4.4 4.4m0-4.4-4.4 4.4', 1.8),
  pip: line(tab + 'M5.7 7.4l3 3M6 10.6h2.9V7.7M12 12h6v5h-6Z', 1.7),
  'quick-tab': line('M6.5 18H5.3q-3 0-3-3V6q0-3 3-3h10q3 0 3 3v1M9 12q0-2 2-2h9q2 0 2 2v7q0 2-2 2h-9q-2 0-2-2Z', 1.85),
  appearance: solid('M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 1 0 0-21M12 3.5v17a8.5 8.5 0 1 1 0-17'),
  tabs: line(tab + 'M2.9 9.2h18.2M9 4.5v4.7m6-4.7v4.7', 1.8),
  browsing: line('M2.5 12h19M12 2.4C6.2 7 6.2 17 12 21.6 17.8 17 17.8 7 12 2.4ZM2.4 12a9.6 9.6 0 1 0 19.2 0 9.6 9.6 0 1 0-19.2 0', 1.9),
  apps: line('M4.3 2.4h6v7.8H2.5v-6q0-1.8 1.8-1.8ZM13.7 2.4h6q1.8 0 1.8 1.8v6h-7.8ZM2.5 13.8h7.8v7.8h-6q-1.8 0-1.8-1.8ZM13.7 13.8h7.8v6q0 1.8-1.8 1.8h-6Z', 1.85),
  keyboard: line('M1.5 7.5Q1.5 5 4 5h16q2.5 0 2.5 2.5v9Q22.5 19 20 19H4q-2.5 0-2.5-2.5ZM5 9h.3m3.1 0h.3m3.1 0h.3m3.1 0h.3m3.1 0h.3M6.7 12H7m3.1 0h.3m3.1 0h.3m3.1 0h.3M8 15.2h8', 1.75),
  reload: toolGlyphs.reload, back: toolGlyphs.back, forward: toolGlyphs.forward, reset: menuGlyphs.reset,
  history: line('M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6ZM12 7.2V12l3.3 2.1', 1.85),
  browser: line(tab + 'M3.5 9.6h17M6.4 7h.1m2.6 0h.1', 1.85),
  brief: line('M11.4 2.6c.9 6 3.4 8.6 9.3 9.4-5.9.8-8.4 3.4-9.3 9.4-.9-6-3.4-8.6-9.3-9.4 5.9-.8 8.4-3.4 9.3-9.4ZM19.8 2.2v4.2m-2.1-2.1h4.2', 1.8),
  split: menuGlyphs.layout, separate: menuGlyphs.detach, unmute: sound,
  mute: line(speaker + 'M15.8 9.1l5.8 5.8M21.6 9.1l-5.8 5.8', 1.85),
  sidebar, toolbar: toolGlyphs.top, window: line(stacked), boost, easel, archive, settings, themes: menuGlyphs.palette, link,
  library: solid('M4 10h16q1 0 1 1v6q0 4-4 4H7q-4 0-4-4v-6q0-1 1-1Zm5 3v2h6v-2ZM6 1.4l1 2.9h3L7.5 6l.9 2H3.6l.9-2L2 4.3h3Zm6 5.2a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0M18 2l3.7 5.7h-7.4Z'),
};
