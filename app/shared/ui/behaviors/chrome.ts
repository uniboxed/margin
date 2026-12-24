// The bar Margin draws over the top band of a hosted Chrome or Edge window on Windows (the covered route: their tab strip
// reaches past the room above the page area, host-app.ts `withStrip`): the item's title and site, in the theme's look, over
// that item's box (its split pane's `<m-pane>`, else the page area's `<m-page>`): `<m-chrome m-item><m-chrome-bar>`, its
// height `--m-chrome-bar`. Themes style these elements (themes/README.md); nothing here is drawn outside the box.
// (Margin's own cards over Safari's dialogs, find bar and sheets went with Safari's full-screen windows, 2026-12-24.)

import type { Rt } from '../runtime.ts';
import type { HostChromeCovers } from '../host-app.ts';

type Face = { title?: string, host?: string, url?: string };

export function installChrome(rt: Rt) {
  const { view, doc } = rt;
  const host = () => rt.host as typeof rt.host & { appWindow?: boolean, hostChrome?: Record<string, HostChromeCovers> };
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

  const el = (name: string, text?: string) => {
    const e = doc.createElement(name);
    if (text != null) e.textContent = text;
    return e;
  };

  function draw(box: HTMLElement, item: string, height: number, face: Face) {
    const key = JSON.stringify([height, face.title ?? '', face.host ?? '']);
    let root = [...box.children].find((x) => x.localName === 'm-chrome' && x.getAttribute('m-item') === item) as HTMLElement | undefined;
    if (root && root.getAttribute('m-drawn') === key) return;
    if (!root) {
      root = el('m-chrome');
      root.setAttribute('m-item', item);
      box.appendChild(root);
    }
    root.setAttribute('m-drawn', key);
    // (The window is the box's whole border box; a theme's frame drawn over its edge: the bar starts inside it, so it ends
    // where the window's own band does.)
    root.style.setProperty('--m-chrome-edge', `${box.clientTop || 0}px`);
    const bar = el('m-chrome-bar');
    bar.style.setProperty('--m-chrome-bar', `${height}px`);
    bar.append(el('m-chrome-title', face.title || face.host || ''), el('m-chrome-host', face.title && face.host ? face.host : ''));
    root.replaceChildren(bar);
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
      if (box) draw(box, item, c.bar, faceOf(item, box));
    }
  }

  return {
    afterRender() { sync(); },
    destroy() { for (const old of [...(page()?.querySelectorAll('m-chrome') ?? [])]) old.remove(); },
  };
}
