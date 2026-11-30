// Margin's covers over what Safari draws over a hosted window (Tirth, 2026-11-29: Safari's toolbar must never show,
// its own dialogs and find bar drawn in Margin's theme). Margin.app says them (`hostChrome`, margin-core
// host/chrome.rs) by item; each is drawn over that item's box (its split pane's `<m-pane>`, else the page area's
// `<m-page>`), inside `<m-chrome m-item>`:
// - `<m-chrome-bar>`: over the band of Safari's full-screen toolbar, its height (`--m-chrome-bar`), while a sheet
//   (Print, Save As, Export as PDF) holds it down: the item's title and site. Safari's sheet stays its own, under it.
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

export function installChrome(rt: Rt) {
  const { view, doc } = rt;
  const host = () => rt.host as typeof rt.host & { appWindow?: boolean, hostChrome?: Record<string, HostChromeCovers>, chromeAction?: (item: string, action: string, title?: string) => void };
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

  function draw(box: HTMLElement, item: string, c: HostChromeCovers, face: Face) {
    const key = JSON.stringify([c, face.title ?? '', face.host ?? '']);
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

  function sync() {
    const all = host().appWindow ? host().hostChrome ?? {} : {};
    const area = page();
    if (!area) return;
    for (const old of [...area.querySelectorAll('m-chrome')] as HTMLElement[]) {
      const item = old.getAttribute('m-item') ?? '';
      if (!all[item] || old.parentElement !== boxOf(item)) old.remove();
    }
    for (const [item, c] of Object.entries(all)) {
      const box = boxOf(item);
      if (box) draw(box, item, c, faceOf(item, box));
    }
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
