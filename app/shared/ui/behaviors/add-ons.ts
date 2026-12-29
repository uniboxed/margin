// A person's add-ons travel with them, alongside the files coming in at the foot of every sidebar.
// Their names and the keys inside the editor stay inside Margin's own closed root.
import { addOns, marks, type AddOn } from '../add-ons.ts';
import { panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { installCode } from './add-on-code.ts';

const css = `
:host{display:block;position:relative;max-height:min(25vh,180px);overflow:auto;overscroll-behavior:contain;color:var(--fg,inherit);font:inherit}
*{box-sizing:border-box;min-width:0}
nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(106px,100%),1fr));gap:4px;padding:4px 2px}
article,form{border-radius:var(--download-r,9px);background:var(--field,color-mix(in srgb,currentColor 8%,transparent))}
[hidden]{display:none!important}
article.with-card,form{grid-column:1/-1}
header{display:flex;align-items:center}
button,input,select,textarea{appearance:none;border:0;margin:0;padding:0;background:none;color:inherit;font:inherit;font-size:13px;cursor:default;border-radius:min(7px,var(--download-r,7px))}
button{display:flex;align-items:center;justify-content:center;min-height:29px;padding:4px 7px;gap:6px}
button:is(:hover,[m-hover]){background:var(--hover,color-mix(in srgb,currentColor 10%,transparent))}
button:active{background:color-mix(in srgb,currentColor 18%,transparent)}
:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
.run{flex:1;justify-content:flex-start;padding-right:2px}
.more{width:27px;flex:none}
span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
form{display:grid;gap:6px;margin:4px 2px;padding:6px;font-size:12px}
input,textarea,select{width:100%;padding:5px;background:var(--field,color-mix(in srgb,currentColor 8%,transparent));border:1px solid currentColor;cursor:text}
textarea{resize:vertical}
footer{display:flex;justify-content:flex-end;gap:5px}
footer button:last-child{background:var(--fg,CanvasText);color:var(--bg,Canvas)}
@media(prefers-contrast:more){article,form{border:1px solid}}
`;

export function installAddOns(rt: Rt) {
  const { doc } = rt, code = installCode(rt);
  const all = () => addOns(rt.state, rt.host.platform?.features);
  const find = (id: unknown) => all().find(r => r.id === id);
  let host: HTMLElement | null = null, root: ShadowRoot | null = null, nav: HTMLElement | null = null;
  let form: HTMLFormElement | null = null;
  const entries = new Map<string, { el: HTMLElement, revision: number, unmount?: () => void }>();
  function forget() {
    for (const item of entries.values()) item.unmount?.();
    entries.clear();
    host?.remove();
    host = root = nav = form = null;
  }
  function button(label: string, run: () => void) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = run;
    return b;
  }
  function menu(row: AddOn, at: HTMLElement, e?: MouseEvent) {
    const box = at.getBoundingClientRect();
    rt.behaviors.menus.open({ kind: 'addOn', id: row.id }, { x: e?.clientX ?? box.left, y: e?.clientY ?? box.top }, { above: true });
  }
  function make(row: AddOn) {
    const el = doc.createElement('article'), head = doc.createElement('header');
    const main = button('', () => { if (row.on) press(row.id); else menu(row, main); });
    const more = button('•••', () => menu(row, more));
    more.className = 'more';
    more.setAttribute('aria-label', row.name + ' menu');
    more.setAttribute('aria-haspopup', 'menu');
    main.className = 'run';
    const title = row.name + (row.on ? '' : ' · Off');
    main.setAttribute('aria-label', title);
    rt.view.help(main, title);
    const ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', marks[row.icon] ?? marks.bolt);
    svg.append(path);
    const name = doc.createElement('span');
    name.textContent = title;
    main.append(svg, name);
    head.append(main, more);
    el.append(head);
    head.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); menu(row, main, e); };
    head.onkeydown = (e) => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      e.preventDefault();
      menu(row, main);
    };
    nav!.append(el);
    const item: { el: HTMLElement, revision: number, unmount?: () => void } = { el, revision: row.revision };
    entries.set(row.id, item);
    if (row.kind === 'code' && row.on && !rt.still) {
      const card = doc.createElement('div');
      card.className = 'card';
      el.className = 'with-card';
      el.append(card);
      item.unmount = code.mount(row, card);
    }
  }
  function draw() {
    if (!rt.host.appWindow || !rt.state?.addOns && !host) return;
    const rows = all().filter(r => r.place === 'sidebar');
    const place = (rows.length || form) && rt.view.rootElement()?.querySelector('.margin-sidebar .downloads-slot');
    if (!place) { if (host) forget(); return; }
    if (!host) {
      host = doc.createElement('div');
      host.setAttribute('data-add-ons', '');
      root = panelRoot(host, rt, 'add-ons', css);
      nav = doc.createElement('nav');
      nav.setAttribute('aria-label', 'Add-ons');
      root.append(nav);
    }
    if (host.parentNode !== place) place.append(host);
    for (const [id, item] of entries) {
      if (rows.some(r => r.id === id && r.revision === item.revision)) continue;
      item.unmount?.();
      item.el.remove();
      entries.delete(id);
    }
    for (const [i, row] of rows.entries()) {
      if (!entries.has(row.id)) make(row);
      const el = entries.get(row.id)!.el;
      if (nav!.children[i] !== el) nav!.insertBefore(el, nav!.children[i] ?? null);
    }
    nav!.hidden = !!form;
  }
  async function change(row: AddOn, patch: Record<string, unknown> | null, words: string) {
    const saved = await rt.host.send(patch ? 'addOn.save' : 'addOn.remove', {
      id: row.id, revision: row.revision, patch, windowId: rt.windowId(), undo: { words },
    });
    if (!saved && !rt.destroyed) rt.showToast('Couldn’t change that add-on. Open it again.');
    return !!saved;
  }
  function edit(row: AddOn, rename: boolean) {
    form?.remove();
    const box = form = doc.createElement('form');
    rt.behaviors.peek.bringOut('edit');
    draw();
    if (!root) { form = null; return; }
    const close = () => {
      box.remove();
      if (form === box) form = null;
      draw();
      entries.get(row.id)?.el.querySelector('button')?.focus();
    };
    const name = doc.createElement('input');
    name.value = row.name;
    name.maxLength = 40;
    name.required = true;
    name.setAttribute('aria-label', 'Add-on name');
    const footer = doc.createElement('footer'), save = button('Save', () => {});
    save.type = 'submit';
    footer.append(button('Cancel', close), save);
    box.append(name);
    const icon = doc.createElement('select');
    icon.setAttribute('aria-label', 'Icon');
    for (const key of Object.keys(marks)) icon.add(new rt.win.Option(key[0].toUpperCase() + key.slice(1), key));
    icon.value = row.icon;
    if (!rename) box.append(icon);
    box.append(footer);
    box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } };
    box.onsubmit = e => {
      e.preventDefault();
      if (!name.value.trim() || save.disabled) return;
      save.disabled = true;
      void change(row, { name: name.value.trim(), icon: icon.value }, (rename ? 'Renamed ' : 'Changed ') + row.name)
        .then(ok => { if (ok && form === box) close(); else save.disabled = false; });
    };
    root.append(box);
    name.select();
    name.focus();
  }
  function run(id: unknown, action: string) {
    const row = find(id);
    if (!row) return false;
    switch (action) {
      case 'rename': edit(row, true); break;
      case 'change': edit(row, false); break;
      case 'toggle': void change(row, { on: !row.on }, (row.on ? 'Turned off ' : 'Turned on ') + row.name); break;
      case 'remove': void change(row, null, 'Removed ' + row.name); break;
      case 'permissions': if (row.kind === 'code') code.permissions(row); break;
      default: return false;
    }
    return true;
  }
  function press(id: string) {
    const row = find(id);
    if (!row?.on) return;
    if (row.kind === 'code') return code.press(row);
    void rt.host.send('addOn.run', { id, revision: row.revision, windowId: rt.windowId() });
  }
  return { run, press, afterRender: draw, busy: () => !!form, destroy: forget };
}
