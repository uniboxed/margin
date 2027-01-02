// The icon picker: the panel (Margin's own, as Edit Theme Color's: ui/picker/panel.ts), for a space's icon and a
// folder's, in every theme. A search field with the keys, the icons in groups under it, each group a press away along
// the foot, and No Icon while there's one. Typing finds icons by their words; an emoji typed or pasted there (macOS's own
// picker, ⌃⌘Space, types into it) is taken at once, and one letter or symbol is offered first. ←↑→↓ go from icon to
// icon, Return takes the one marked, Escape closes.
//
// Its content is in a closed shadow root, its host in the top layer with its own style pinned, so no theme's rule reaches
// it; a built-in theme draws it in its own design (ui/own-surfaces.ts `icon-picker`), and its colours, corners, type and
// light or dark are the theme's as for Margin's other panels (ui/easel-style.ts `panelTokens`). What opens it, and what a pick does: ui/behaviors/icon-picker.ts.
import { looks, panelTheme, panelTokens } from '../easel-style.ts';
import { iconsIn, isEmoji } from '../icon-text.ts';
import { followAppearance, panelRoot, placePanel } from '../panel-root.ts';
import { marginStyle } from '../own-surfaces.ts';
import { PINNED } from '../picker/panel.ts';
import type { Rt } from '../runtime.ts';
import { findIcons, iconGroups } from './icons.ts';
import type { Icon } from './icons.ts';

const TAG = 'margin-icon-picker';
const ACROSS = 8, CELL_W = 36, CELL_H = 34, HEAD = 26; // a row's icons, an icon's box, a group's heading
const SVG = 'http://www.w3.org/2000/svg';

const CSS = `:host{${PINNED}}:host::before,:host::after,:host::backdrop{display:none!important;content:none!important}
*{box-sizing:border-box}[hidden]{display:none!important}
.panel{all:initial;box-sizing:border-box;display:flex;flex-direction:column;width:${ACROSS * CELL_W + 16}px;height:min(372px,calc(100vh - 16px));overflow:hidden;color-scheme:light dark;
background:var(--m-paper);color:var(--m-ink);border:var(--m-edge);border-radius:var(--m-r);box-shadow:0 18px 50px rgba(0,0,0,.28),0 0 0 .5px light-dark(rgba(0,0,0,.2),rgba(0,0,0,.65));
font:13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;user-select:none;-webkit-user-select:none;cursor:default}
.top{flex:none;display:flex;gap:6px;padding:8px}
input,button{all:unset;box-sizing:border-box;font:inherit;color:inherit;cursor:default}
input{flex:1;min-width:0;height:30px;padding:0 10px;border-radius:calc(var(--m-r)*.6);background:var(--m-surface);box-shadow:inset 0 0 0 1px var(--m-line);cursor:text;user-select:text;-webkit-user-select:text}
input::placeholder{color:color-mix(in srgb,var(--m-ink) 74%,transparent);opacity:1}
input:focus{box-shadow:inset 0 0 0 1.5px var(--m-key)}
.none{flex:none;height:30px;padding:0 11px;border-radius:calc(var(--m-r)*.6);background:color-mix(in srgb,var(--m-ink) 8%,transparent);font-size:12.5px;line-height:30px}
.none:hover{background:color-mix(in srgb,var(--m-ink) 14%,transparent)}
.list{flex:1;min-height:0;overflow:hidden auto;overscroll-behavior:contain;padding:0 7px;scrollbar-width:none;outline:0}
.list::-webkit-scrollbar{display:none}
section{content-visibility:auto}
h3{all:unset;box-sizing:border-box;display:block;height:${HEAD}px;padding:7px 5px 0;font-size:11px;font-weight:600;line-height:14px;color:color-mix(in srgb,var(--m-ink) 74%,transparent)}
.icons{display:grid;grid-template-columns:repeat(${ACROSS},${CELL_W}px);grid-auto-rows:${CELL_H}px}
.icon{display:grid;place-items:center;border-radius:calc(var(--m-r)*.55);overflow:hidden;font:21px/1 -apple-system,"Apple Color Emoji","Segoe UI Emoji",system-ui,sans-serif}
.list:not([data-keys]) .icon:hover,.icon.on{background:color-mix(in srgb,var(--m-ink) 12%,transparent)}
.icon.on{box-shadow:inset 0 0 0 1.5px var(--m-key)}
.icon[aria-selected=true]{background:color-mix(in srgb,var(--m-key) 22%,transparent)}
/* (These looks' rule for a small button leaves an icon, no button, without the pointer's ground or the keys' ring.) */
.panel:is(${looks('luna', 'ubuntu')}) .list:not([data-keys]) .icon:not(.on,[aria-selected=true]):hover{background:color-mix(in srgb,var(--m-ink) 10%,transparent)!important}
.panel:is(${looks('adwaita', 'luna', 'plasma', 'platinum')}) .icon.on{outline:2px solid var(--m-key);outline-offset:-2px}
.icon:active{transform:scale(.92)}
.say{padding:34px 24px;text-align:center;color:color-mix(in srgb,var(--m-ink) 74%,transparent)}
.groups{flex:none;display:flex;justify-content:space-between;padding:5px 8px 6px;border-top:1px solid var(--m-line)}
.groups button{width:25px;height:26px;display:grid;place-items:center;border-radius:calc(var(--m-r)*.5);color:color-mix(in srgb,var(--m-ink) 74%,transparent)}
.groups button:hover{background:color-mix(in srgb,var(--m-ink) 9%,transparent);color:var(--m-ink)}
.groups button[aria-pressed=true]{color:var(--m-key);background:color-mix(in srgb,var(--m-key) 14%,transparent)}
.groups svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round}
button:focus-visible{outline:2px solid var(--m-key);outline-offset:-2px}
@media (prefers-reduced-motion:reduce){.icon:active{transform:none}}
@media (prefers-contrast:more){h3,.say,.groups button,input::placeholder{color:var(--m-ink)}}
${panelTokens('.panel')}`;

/** Each group's own drawing, along the foot (Margin's). */
const DRAWN: Readonly<Record<string, string>> = {
  suggested: 'M8 2.2 9.5 6.5 13.8 8 9.5 9.5 8 13.8 6.5 9.5 2.2 8 6.5 6.5z',
  symbols: 'M8 13.2S2.5 10 2.5 6.2A2.9 2.9 0 0 1 8 4.9a2.9 2.9 0 0 1 5.5 1.3C13.5 10 8 13.2 8 13.2z',
  smileys: 'M2.2 8a5.8 5.8 0 1 0 11.6 0 5.8 5.8 0 1 0-11.6 0M5.6 9.4c.6 1 1.4 1.5 2.4 1.5s1.8-.5 2.4-1.5M6 6.3v.4M10 6.3v.4',
  people: 'M5.4 5.2a2.6 2.6 0 1 0 5.2 0 2.6 2.6 0 1 0-5.2 0M2.8 13.4c.5-2.6 2.4-3.9 5.2-3.9s4.7 1.3 5.2 3.9',
  nature: 'M3 13C2.6 6.6 6 3 13 3c.2 7-3 10.4-8.6 8.8M3 13c1.6-3.2 3.6-5 6.4-6.2',
  food: 'M3 5.7h8v4a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM11 6.7h1a1.6 1.6 0 0 1 0 3.3h-1M5.4 3.8V2.6M8.4 3.8V2.6',
  activity: 'M2.2 8a5.8 5.8 0 1 0 11.6 0 5.8 5.8 0 1 0-11.6 0M3.9 3.9c2.1 2.4 2.1 5.8 0 8.2M12.1 3.9c-2.1 2.4-2.1 5.8 0 8.2',
  travel: 'M13.6 2.4 2.4 6.8l4.4 2.4 2.4 4.4zM6.8 9.2l2.8-2.8',
  objects: 'M5.8 11.3v-.9C4.5 9.7 3.8 8.4 3.8 6.9a4.2 4.2 0 0 1 8.4 0c0 1.5-.7 2.8-2 3.5v.9zM6.5 13.7h3',
  signs: 'M3 3h10v10H3zM5.6 8.2 7.2 9.9l3.3-3.8',
  flags: 'M3.6 14V2.6M3.6 3.2h8.5l-2 2.9 2 2.9H3.6',
};
export const ICON_WORDS = Object.freeze({ title: 'Choose an icon', search: 'Search, or type an emoji', none: 'No Icon' });

export function createIconPanel({ rt, value, near, pick, close }: {
  rt: Rt, /** The icon there is now; '' for none (No Icon isn't offered then). */ value: string,
  /** Where it goes: under this box (the page's pixels), kept in the window. */
  near: { left: number, top: number, bottom: number },
  pick: (icon: string) => void, close: () => void,
}) {
  const { doc, win, view } = rt;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const host = doc.createElement(TAG);
  host.setAttribute('style', PINNED);
  host.setAttribute('popover', 'manual');
  const root = panelRoot(host, rt, 'icon-picker', CSS);
  const place = el('style'); // (where it is: from inside, after the pin and in its layer)
  const panel = el('div', { class: 'panel', role: 'dialog', 'aria-label': ICON_WORDS.title });
  followAppearance(panel, rt);
  panelTheme(panel, rt.themeInfo, rt.state?.settings);
  const field = el('input', { type: 'text', placeholder: ICON_WORDS.search, 'aria-label': ICON_WORDS.search, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'list', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false' });
  const none = el('button', { type: 'button', class: 'none' }, ICON_WORDS.none);
  none.hidden = !value;
  const list = el('div', { class: 'list', id: 'list', role: 'listbox', 'aria-label': 'Icons' });
  const foot = el('div', { class: 'groups', role: 'group', 'aria-label': 'Groups' });

  // ---- what's shown ----------------------------------------------------------------------------------------------
  /** A row of icons under its heading; its place in the list known before it's drawn (`content-visibility`). */
  type Shown = { id: string, section: HTMLElement, icons: HTMLElement[] };
  let ids = 0;
  const cell = ({ icon, name }: Pick<Icon, 'icon' | 'name'>) => {
    const c = el('div', { class: 'icon', role: 'option', id: `i${ids++}`, 'aria-label': name, 'aria-selected': String(icon === value) }, icon);
    c.dataset.icon = icon;
    view.help(c, name);
    return c;
  };
  const group = (id: string, name: string, icons: readonly Pick<Icon, 'icon' | 'name'>[]): Shown => {
    const cells = icons.map(cell);
    const section = el('section', { role: 'group', 'aria-label': name }, el('h3', { 'aria-hidden': 'true' }, name), el('div', { class: 'icons', role: 'presentation' }, ...cells));
    section.style.containIntrinsicSize = `${ACROSS * CELL_W}px ${HEAD + Math.ceil(cells.length / ACROSS) * CELL_H}px`;
    return { id, section, icons: cells };
  };
  const all = iconGroups().map((g) => group(g.id, g.name, g.icons));
  let shown: Shown[] = all;
  let on: HTMLElement | null = null;
  /** The icon the keys are on (null: none), brought in sight. */
  function mark(next: HTMLElement | null, { keys = true } = {}) {
    list.toggleAttribute('data-keys', keys && !!next);
    if (on === next) return;
    on?.classList.remove('on');
    on = next;
    if (!next) { field.removeAttribute('aria-activedescendant'); return; }
    next.classList.add('on');
    field.setAttribute('aria-activedescendant', next.id);
    if (keys) next.scrollIntoView({ block: 'nearest' });
  }
  const buttons = new Map(iconGroups().map((g) => {
    const svg = doc.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(SVG, 'path');
    path.setAttribute('d', DRAWN[g.id]);
    svg.append(path);
    const b = el('button', { type: 'button', 'aria-label': g.name, 'aria-pressed': 'false' }, svg);
    b.tabIndex = 0;
    view.help(b, g.name);
    b.addEventListener('click', () => {
      field.value = '';
      find();
      list.scrollTop = all.find((x) => x.id === g.id)!.section.offsetTop - list.offsetTop;
      follow();
      field.focus({ preventScroll: true });
    });
    return [g.id, b] as const;
  }));
  /** The group in sight marked along the foot. */
  function follow() {
    const top = list.scrollTop + list.offsetTop + 2;
    const now = shown === all ? all.findLast((g) => g.section.offsetTop <= top) ?? all[0] : null;
    for (const [id, b] of buttons) { const is = String(id === now?.id); if (b.getAttribute('aria-pressed') !== is) b.setAttribute('aria-pressed', is); }
  }
  function show(next: Shown[], ...more: Node[]) {
    shown = next;
    mark(null);
    list.replaceChildren(...next.map((g) => g.section), ...more);
    list.scrollTop = 0;
    follow();
  }
  function find() {
    const typed = field.value.trim();
    if (!typed) { if (shown !== all) show(all); return; }
    const one = iconsIn(typed);
    const emoji = one.find(isEmoji);
    if (emoji) { pick(emoji); return; }
    const found: Pick<Icon, 'icon' | 'name'>[] = findIcons(typed).slice(0, ACROSS * 12);
    if (one.length === 1 && !found.some((x) => x.icon === one[0])) found.unshift({ icon: one[0], name: `“${one[0]}”` });
    if (!found.length) { show([], el('div', { class: 'say', role: 'status' }, `No icon for “${typed.slice(0, 40)}”. You can paste any emoji here.`)); return; }
    show([group('found', 'Found', found)]);
    mark(shown[0].icons[0]);
  }
  /** From icon to icon as they lie: `dx` along (into the row before or after), `dy` rows, the same place across. */
  function move(dx: number, dy: number) {
    const cells = shown.flatMap((g) => g.icons);
    if (!cells.length) return;
    if (!on) { mark(cells.find((c) => c.dataset.icon === value && shown === all && list.scrollTop > 0) ?? cells[0]); return; }
    if (dx) { mark(cells[Math.min(cells.length - 1, Math.max(0, cells.indexOf(on) + dx))]); return; }
    let g = shown.findIndex((x) => x.icons.includes(on!));
    const at = shown[g].icons.indexOf(on), across = at % ACROSS;
    let row = Math.floor(at / ACROSS) + dy;
    if (row < 0) { if (!g) return; g--; row = Math.floor((shown[g].icons.length - 1) / ACROSS); } else if (row * ACROSS >= shown[g].icons.length) { if (g === shown.length - 1) return; g++; row = 0; }
    mark(shown[g].icons[Math.min(shown[g].icons.length - 1, row * ACROSS + across)]);
  }

  // ---- the keys and the pointer --------------------------------------------------------------------------------------
  const iconAt = (e: Event) => (e.target as Element).closest<HTMLElement>('.icon');
  panel.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    const go = (dx: number, dy: number) => { e.preventDefault(); move(dx, dy); };
    if (e.key === 'Escape') {
      e.preventDefault();
      if (field.value) { field.value = ''; find(); field.focus(); } else close();
    } else if (e.key === 'Tab') {
      // (The keys stay in the panel.)
      e.preventDefault();
      const order: HTMLElement[] = [field, ...(none.hidden ? [] : [none]), ...buttons.values()];
      order[(order.indexOf(root.activeElement as HTMLElement) + (e.shiftKey ? -1 : 1) + order.length) % order.length].focus();
    } else if (root.activeElement !== field) return;
    else if (e.key === 'ArrowDown') go(0, 1);
    else if (e.key === 'ArrowUp') go(0, -1);
    // (Along a row once the keys are on an icon; else in what's typed.)
    else if (e.key === 'ArrowRight' && (on || !field.value)) go(1, 0);
    else if (e.key === 'ArrowLeft' && (on || !field.value)) go(-1, 0);
    else if (e.key === 'Enter') { e.preventDefault(); if (on) pick(on.dataset.icon!); }
  });
  field.addEventListener('input', (e) => { if (!(e as InputEvent).isComposing) find(); });
  field.addEventListener('compositionend', find);
  none.addEventListener('click', () => pick(''));
  // (A press on an icon leaves the keys in the field.)
  list.addEventListener('pointerdown', (e) => e.preventDefault());
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => { const c = iconAt(e); if (c) pick(c.dataset.icon!); });
  list.addEventListener('pointermove', (e) => { if (!list.hasAttribute('data-keys') || e.movementX || e.movementY) mark(null, { keys: false }); });
  list.addEventListener('scroll', follow, { passive: true });

  // ---- its place ---------------------------------------------------------------------------------------------------
  panel.append(el('div', { class: 'top' }, field, none), list, foot);
  foot.append(...buttons.values());
  root.append(place, panel);
  placePanel(host, rt);
  try { host.showPopover?.(); } catch { /* not in a document's top layer: it's fixed and lifted anyway */ }
  show(all);
  // (In the page's pixels, placed in Margin's, as its menus are: `rt.scale`. Over the box where there's no room under it.)
  function position() {
    const k = rt.scale?.() || 1, r = panel.getBoundingClientRect(), w = r.width * k, h = r.height * k, vw = win.innerWidth * k, vh = win.innerHeight * k;
    const under = near.bottom * k + 6, over = near.top * k - 6 - h;
    const y = under + h <= vh - 8 || over < 8 ? Math.min(under, vh - h - 8) : over;
    place.textContent = marginStyle(`:host{left:${Math.max(8, Math.floor(Math.min(near.left * k, vw - w - 8)))}px!important;top:${Math.max(8, Math.floor(y))}px!important}`);
  }
  position();
  win.addEventListener('resize', position);
  field.focus({ preventScroll: true });

  return {
    owns: (target: EventTarget | null) => target === host,
    /** Its box in the window's pixels, [x, y, width, height] (what Margin.app is told takes the pointer). */
    rect(): number[] | null {
      if (!host.isConnected) return null;
      const r = panel.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2);
    },
    /** For the tests: its parts are closed to the page. */
    root,
    destroy() {
      win.removeEventListener('resize', position);
      try { host.hidePopover?.(); } catch { /* not shown as one */ }
      host.remove();
    },
  };
}
