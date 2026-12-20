// Margin's covers over what Safari draws over a hosted window (Tirth, 2026-11-29: Safari's toolbar must never show,
// its own dialogs and find bar drawn in Margin's theme). Margin.app says them (`hostChrome`, margin-core
// host/chrome.rs) by item; each is drawn over that item's box (its split pane's `<m-pane>`, else the page area's
// `<m-page>`), inside `<m-chrome m-item>`:
// - `<m-chrome-bar>`: over the band of Safari's full-screen toolbar, its height (`--m-chrome-bar`), while it's down for
//   a reason not known yet, or while the keys are handed from its address field to its page: the item's title and
//   site.
// - `<m-chrome m-backdrop m-item>` in the page area, over the item's own box (its pane in a split, else the page area),
//   while a sheet (Print, Save As, Export as PDF) is up with Safari's toolbar down under it: `<m-chrome-backdrop>`,
//   opaque, in the theme's look, with one hole at the sheet's own box (`m-hole` while it has one: cut out by its clip
//   path), so only Safari's panel shows of that window (Tirth, 2026-11-30: neither Safari's toolbar nor a bar of
//   Margin's); a split's other panes stay in sight (Tirth, 2026-12-20). It never takes the pointer itself:
//   `<m-chrome-shield>`s around the hole do (one over all of it before the sheet's box is read), so a click in the hole
//   reaches Safari's panel and one beside it nothing under the backdrop. A sheet with nothing of Safari's to hide (its
//   windows have no toolbar) has no backdrop, only its box (`sheet`): the page keeps its own lines off it (below). Once
//   either is drawn, the app is told (host `chromeDrawn`: its print or save key's freeze may end).
// - `<m-chrome-find>`: over Safari's find banner, its height (`--m-chrome-find`): the find field as typed
//   (`<m-chrome-field m-find>`), Safari's count (`<m-chrome-matches>`), previous, next and Done
//   (`<m-chrome-button m-find="previous|next|done">`).
// - `<m-chrome-dialog m-kind="alert|confirm|prompt|leave">`: over the whole box (Safari dims it too), a card
//   (`<m-chrome-card>`) with Safari's line naming the page that asks (`<m-chrome-from>`: a page can't pass for Margin),
//   its message (`<m-chrome-message>`), a prompt's text as typed (`<m-chrome-field m-prompt>`) and its buttons in
//   Safari's order, the last its default (`<m-chrome-button m-title [m-default]>`).
// The keys stay in Safari's own dialog or find field all along: Return, Escape and typing are Safari's own, and what's
// typed comes back here. A click on a cover's button presses Safari's own; on a field, gives Safari's field the keys
// (host `chromeAction`). Themes style these elements (themes/README.md); nothing here is drawn outside the box.

import type { Rt } from '../runtime.ts';
import type { HostChromeCovers } from '../host-app.ts';

type Face = { title?: string, host?: string, url?: string };

// While a sheet is up (`m-sheet-up` on the page area), nothing of Margin's own is drawn or pressable in the page area
// where it could cross the sheet: a split's dividers, its panes' rings, loaders, titles and arrows (the real screen,
// 2026-11-30 22:58: a sheet wider than its pane crossed the split's divider; the real Mac, 2026-12-20 16:58:05: Print's
// panel taller than its pane, cut by the divider under it). One sheet of rules for every theme (adopted: the page's
// style policy allows it).
const SHEET_UP_CSS = `m-page[m-sheet-up] :is(m-divider, m-pane-loader, m-pane-unopened, m-band-title, m-pane-open),
m-page[m-sheet-up] m-pane::before, m-page[m-sheet-up] m-pane::after { visibility: hidden !important; pointer-events: none !important; }`;
let sheetUpSheet: CSSStyleSheet | null = null;

export function installChrome(rt: Rt) {
  const { view, doc } = rt;
  // (Its rules adopted by the page's own root, once.)
  const adoptSheetUp = (area: HTMLElement) => {
    const root = area.getRootNode() as Document | ShadowRoot;
    if (!('adoptedStyleSheets' in root) || typeof CSSStyleSheet === 'undefined') return;
    if (!sheetUpSheet) {
      sheetUpSheet = new CSSStyleSheet();
      sheetUpSheet.replaceSync(SHEET_UP_CSS);
    }
    if (!root.adoptedStyleSheets.includes(sheetUpSheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheetUpSheet];
  };
  const host = () => rt.host as typeof rt.host & { appWindow?: boolean, hostChrome?: Record<string, HostChromeCovers>, chromeAction?: (item: string, action: string, title?: string) => void, chromeDrawn?: (item: string) => void };
  const page = () => view.pageEl as HTMLElement | null;

  // The item's box: its pane while a split is drawn, else the page area's (one item shown there).
  const boxOf = (item: string): HTMLElement | null => {
    const el = page();
    if (!el) return null;
    const panes = [...el.querySelectorAll('m-pane')] as HTMLElement[];
    if (panes.length) return panes.find((p) => p.getAttribute('m-pane-id') === item) ?? null;
    return el;
  };
  // Its title and site, from the rows drawn: a split's pane by its item; the page area's, the active row (an open tab's
  // row is the page's own number, not its item's).
  const faceOf = (item: string, box: HTMLElement): Face => {
    const vm: any = rt.vm;
    if (box.localName === 'm-pane') return (vm?.split?.panes ?? []).find((p: any) => String(p?.id) === item) ?? {};
    for (const list of [vm?.space?.today ?? [], vm?.space?.pins ?? []] as any[][]) {
      const r = list.find((x: any) => String(x?.id) === item) ?? list.find((x: any) => x?.active);
      if (r) return r;
    }
    return {};
  };

  const el = (name: string, text?: string, attrs: Record<string, string> = {}) => {
    const e = doc.createElement(name);
    if (text != null) e.textContent = text;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };

  // The backdrop over the item's own box (its pane in a split, else the whole page area) with its sheet's hole (from the
  // item's box's top left; the root laid over the box, in the page area's padding box: the covers' own origin), and the
  // shields around it that take the pointer. (A split's other panes never under it: Tirth, 2026-12-20.)
  function drawBackdrop(area: HTMLElement, box: HTMLElement, item: string, hole: [number, number, number, number] | null) {
    const a = area.getBoundingClientRect(), b = box.getBoundingClientRect();
    const half = (v: number) => Math.round(v * 2) / 2;
    // For a single hosted tab the sheet's origin is below Margin's own toolbar.
    // Split panes already include that inset in their measured positions.
    const offset = area === box && area.querySelector(':scope > m-page-toolbar') ? parseFloat(rt.win.getComputedStyle(area).paddingTop) || 0 : 0;
    // (Its pane's box in the page area: the root laid there; the page area's own: the whole of it, as before.)
    const frame = area === box ? null : [b.left - a.left - area.clientLeft, b.top - a.top - area.clientTop, b.width, b.height].map(half);
    const at = hole ? (frame ? [hole[0], hole[1], hole[2], hole[3]] : [hole[0] + b.left - a.left - area.clientLeft, hole[1] + b.top - a.top - area.clientTop + offset, hole[2], hole[3]]).map(half) : null;
    const key = JSON.stringify([at, frame]);
    let root = [...area.children].find((x) => x.localName === 'm-chrome' && x.hasAttribute('m-backdrop') && x.getAttribute('m-item') === item) as HTMLElement | undefined;
    if (root && root.getAttribute('m-drawn') === key) return;
    if (!root) {
      root = el('m-chrome', undefined, { 'm-item': item, 'm-backdrop': '' });
      area.appendChild(root);
    }
    root.setAttribute('m-drawn', key);
    if (frame) Object.assign(root.style, { inset: 'auto', left: `${frame[0]}px`, top: `${frame[1]}px`, width: `${frame[2]}px`, height: `${frame[3]}px` });
    else for (const k of ['inset', 'left', 'top', 'width', 'height']) root.style.removeProperty(k);
    root.replaceChildren();
    const back = el('m-chrome-backdrop', undefined, { 'aria-hidden': 'true' });
    // (Never the pointer's: the shields are.)
    back.style.pointerEvents = 'none';
    root.appendChild(back);
    if (at) {
      const [x, y, w, h] = at;
      back.setAttribute('m-hole', '');
      back.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x}px ${y}px, ${x + w}px ${y}px, ${x + w}px ${y + h}px, ${x}px ${y + h}px, ${x}px ${y}px)`;
      const shield = (side: string, css: Record<string, string>) => {
        const e = el('m-chrome-shield', undefined, { 'm-side': side });
        Object.assign(e.style, css);
        root!.appendChild(e);
      };
      const px = (v: number) => `${Math.max(0, v)}px`;
      shield('top', { left: '0', right: '0', top: '0', height: px(y) });
      shield('bottom', { left: '0', right: '0', top: px(y + h), bottom: '0' });
      shield('left', { left: '0', width: px(x), top: px(y), height: px(h) });
      shield('right', { left: px(x + w), right: '0', top: px(y), height: px(h) });
    } else {
      const e = el('m-chrome-shield', undefined, { 'm-side': 'all' });
      Object.assign(e.style, { left: '0', right: '0', top: '0', bottom: '0' });
      root.appendChild(e);
    }
    // (Drawn: told once the frame with it is on its way, the app's freeze may end then.)
    drawnSoon(item);
  }

  // The app told, once the frame with the backdrop's change is on its way (two animation frames), that it's drawn.
  function drawnSoon(item: string) {
    const win = doc.defaultView;
    const said = () => host().chromeDrawn?.(item);
    if (win?.requestAnimationFrame) win.requestAnimationFrame(() => win.requestAnimationFrame(said));
    else said();
  }

  function draw(box: HTMLElement, item: string, c: HostChromeCovers, face: Face) {
    const key = JSON.stringify([{ bar: c.bar, dialog: c.dialog, find: c.find }, face.title ?? '', face.host ?? '']);
    let root = [...box.children].find((x) => x.localName === 'm-chrome' && x.getAttribute('m-item') === item) as HTMLElement | undefined;
    if (root && root.getAttribute('m-drawn') === key) return;
    if (!root) {
      root = el('m-chrome', undefined, { 'm-item': item });
      box.appendChild(root);
    }
    root.setAttribute('m-drawn', key);
    root.replaceChildren();
    // (Safari's window is the box's whole border box; a theme's frame drawn over its edge: the covers start inside it,
    // so they end where Safari's own band does.)
    root.style.setProperty('--m-chrome-edge', `${box.clientTop || 0}px`);
    if (c.find) {
      const find = el('m-chrome-find');
      find.style.setProperty('--m-chrome-find', `${c.find.height}px`);
      const field = el('m-chrome-field', c.find.value, { 'm-find': '', role: 'searchbox', 'aria-label': 'Find' });
      field.appendChild(el('m-chrome-caret'));
      find.append(
        field,
        el('m-chrome-matches', c.find.matches),
        el('m-chrome-button', '‹', { 'm-find': 'previous', role: 'button', 'aria-label': 'Previous' }),
        el('m-chrome-button', '›', { 'm-find': 'next', role: 'button', 'aria-label': 'Next' }),
        el('m-chrome-button', 'Done', { 'm-find': 'done', role: 'button' }),
      );
      root.appendChild(find);
    }
    if (c.bar != null) {
      const bar = el('m-chrome-bar');
      bar.style.setProperty('--m-chrome-bar', `${c.bar}px`);
      bar.append(el('m-chrome-title', face.title || face.host || ''), el('m-chrome-host', face.title && face.host ? face.host : ''));
      root.appendChild(bar);
    }
    if (c.dialog) {
      const d = c.dialog;
      const dim = el('m-chrome-dialog', undefined, { 'm-kind': d.kind });
      const card = el('m-chrome-card', undefined, { role: 'alertdialog', 'aria-label': d.from || 'Dialog' });
      // (Over Safari's own, whole: at its middle, at least its size. Its box is the window's; the cover starts inside a
      // theme's frame drawn over the window's edge.)
      if (d.rect) {
        const [x, y, w, h] = d.rect;
        card.setAttribute('m-at', '');
        card.style.left = `${x - box.clientLeft + w / 2}px`;
        card.style.top = `${y - box.clientTop + h / 2}px`;
        card.style.minWidth = `${w + 4}px`;
        card.style.minHeight = `${h + 4}px`;
      }
      card.append(el('m-chrome-from', d.from), el('m-chrome-message', d.message));
      if (d.kind === 'prompt') {
        const field = el('m-chrome-field', d.value ?? '', { 'm-prompt': '', role: 'textbox' });
        field.appendChild(el('m-chrome-caret'));
        card.appendChild(field);
      }
      const buttons = el('m-chrome-buttons');
      d.buttons.forEach((title, i) => {
        const b = el('m-chrome-button', title, { 'm-title': title, role: 'button' });
        if (i === d.buttons.length - 1) b.setAttribute('m-default', '');
        buttons.appendChild(b);
      });
      card.appendChild(buttons);
      dim.appendChild(card);
      root.appendChild(dim);
    }
  }

  // The sheets up with no backdrop, last drawn: each item's box, as said.
  let sheetsSaid = new Map<string, string>();

  // (Its box's covers: its bar, its find bar, a dialog's card; the backdrop is the page area's.)
  const boxed = (c: HostChromeCovers | undefined) => !!c && (c.bar != null || !!c.dialog || !!c.find);

  function sync() {
    const all = host().appWindow ? host().hostChrome ?? {} : {};
    const area = page();
    if (!area) return;
    for (const old of [...area.querySelectorAll('m-chrome')] as HTMLElement[]) {
      const item = old.getAttribute('m-item') ?? '';
      const gone = old.hasAttribute('m-backdrop') ? !all[item]?.backdrop || old.parentElement !== area || !boxOf(item) : !boxed(all[item]) || old.parentElement !== boxOf(item);
      if (gone) {
        old.remove();
        // (A backdrop taken down is said too, once its frame is on its way: the app holds its freeze till then, so its
        // sheet's window put back is never seen through the old hole.)
        if (old.hasAttribute('m-backdrop')) drawnSoon(item);
      }
    }
    let sheetUp = false;
    const sheets = new Map<string, string>();
    for (const [item, c] of Object.entries(all)) {
      const box = boxOf(item);
      if (!box) continue;
      if (boxed(c)) draw(box, item, c, faceOf(item, box));
      if (c.backdrop) {
        drawBackdrop(area, box, item, c.backdrop.hole);
        sheetUp = true;
      } else if (c.sheet) {
        sheets.set(item, JSON.stringify(c.sheet));
        sheetUp = true;
      }
    }
    // (A sheet with no backdrop: the page's lines kept off it; told drawn when that starts, moves or ends, as a backdrop
    // is, so the print or save key's freeze ends with it.)
    for (const [item, key] of sheets) if (sheetsSaid.get(item) !== key) drawnSoon(item);
    for (const item of sheetsSaid.keys()) if (!sheets.has(item)) drawnSoon(item);
    sheetsSaid = sheets;
    if (sheetUp) adoptSheetUp(area);
    if (sheetUp !== area.hasAttribute('m-sheet-up')) area.toggleAttribute('m-sheet-up', sheetUp);
  }

  // A cover's button or field: Safari's own under it.
  const onClick = (e: Event) => {
    // (The page is drawn in a shadow root: the event's own target, not the document's retargeted one.)
    const t = ((e.composedPath?.()[0] ?? e.target) as Element | null);
    if (!t || typeof (t as Element).closest !== 'function') return;
    const root = t?.closest?.('m-chrome');
    if (!root) return;
    const item = root.getAttribute('m-item') ?? '';
    const act = (action: string, title?: string) => { e.preventDefault(); e.stopPropagation(); host().chromeAction?.(item, action, title); };
    const button = t!.closest('m-chrome-button');
    if (button) {
      const find = button.getAttribute('m-find');
      if (find === 'previous') return act('findPrevious');
      if (find === 'next') return act('findNext');
      if (find === 'done') return act('findDone');
      const title = button.getAttribute('m-title');
      if (title) return act('press', title);
      return;
    }
    const field = t!.closest('m-chrome-field');
    if (field?.hasAttribute('m-prompt')) return act('focusField');
    if (field?.hasAttribute('m-find')) return act('focusFind');
  };
  rt.listen(doc, 'click', onClick, true);

  return {
    afterRender() { sync(); },
    destroy() { for (const old of [...(page()?.querySelectorAll('m-chrome') ?? [])]) old.remove(); },
  };
}
