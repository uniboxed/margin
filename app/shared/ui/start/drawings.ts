// Small drawings of what the next window looks like, so the button to press there is known before it opens. Plain shapes
// with Margin's own words: no screenshots, no other company's signs.
type Make = (tag: string, cls: string, ...kids: (Node | string)[]) => HTMLElement;

const SVG = (path: string, box = 24) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
export const GLYPHS = {
  file: SVG('<path d="M6 3h8l4 4v14H6zM14 3v4h4"/><path d="M9.5 11h5v6L12 15.3 9.5 17z" fill="currentColor" stroke="none"/>'),
  lock: SVG('<path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>'),
  back: SVG('<path d="M14.5 5.5 8 12l6.5 6.5"/>'),
  check: SVG('<path d="M5.5 12.5 10 17l8.5-9.5" stroke-width="2.4"/>'),
  folder: '<svg viewBox="0 0 48 40"><path d="M3 8a4 4 0 0 1 4-4h11l5 5h18a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="#5aa9ee"/><path d="M3 15h42v17a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="#86c5fb"/></svg>',
} as const;
export function glyph(doc: Document, name: keyof typeof GLYPHS, cls = 'glyph') {
  const el = doc.createElement('span');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = GLYPHS[name]; // (Margin's own constants, never words from outside)
  return el;
}

export function drawing(doc: Document, make: Make, kind: 'allow' | 'access' | 'sites' | 'extension' | 'compact' | 'newTabs', name = '') {
  const icon = () => { const i = doc.createElement('img'); i.src = 'margin-icon.png'; i.alt = ''; return i; };
  const dots = () => make('span', 'lights', make('i', ''), make('i', ''), make('i', ''));
  const inside = kind === 'allow' ? [make('p', 'line', glyph(doc, 'folder', 'folder'), make('b', '', name)), make('p', 'keys', make('span', 'b', 'Cancel'), make('span', 'b go', 'Allow'))]
    : kind === 'access' ? [make('p', 'line', icon(), make('b', '', 'Margin'), make('span', 'toggle', make('i', '')))]
    : kind === 'extension' ? [make('p', 'line', make('span', 'tick', glyph(doc, 'check')), icon(), make('b', '', 'Margin'))]
    : kind === 'compact' ? [make('p', 'bars', make('span', 'two', make('i', ''), make('i', '')), make('span', 'one on', make('i', '')))]
    : kind === 'newTabs' ? [make('p', 'line', make('span', 'plus', '+'), make('b', '', 'New tab'), icon(), make('span', '', 'Margin'))]
    : [make('p', 'line', make('span', 'tick', glyph(doc, 'check')), icon(), make('b', '', 'Margin'), make('span', 'b go', 'Edit Websites…'))];
  const el = make('div', 'sketch ' + kind, dots(), ...inside);
  el.setAttribute('aria-hidden', 'true');
  return el;
}
