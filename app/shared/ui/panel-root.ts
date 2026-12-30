import { HINT_STYLE } from './render.ts';
import type { Rt } from './runtime.ts';
import { marginStyle, type OwnName, type OwnStyle } from './own-surfaces.ts';
import { groundScheme, ownVars, readOwnLook } from './own-tokens.ts';
import { OWN_TOKENS } from './easel-style.ts';
import { isPackaged } from './themes/packages.ts';
import { ownMenusOnly } from './own-menus.ts';

// These panels keep their DOM private from the theme. The app's pointer bridge
// still needs to hit-test their controls while the browser owns keyboard focus.
const panels = new WeakMap<Element, ShadowRoot>();

/** A closed root for one of Margin's own panels (ui/own-surfaces.ts): `css` Margin's style for it, and over it what a
 *  built-in theme says of it. `as`: another theme's than the window's, its root to be read (ui/theme-store/worn.ts). */
export function panelRoot(host: HTMLElement, rt: Rt, name: OwnName, css: string, as: { id: string, own: OwnStyle | null, root: Element } | null = null) {
  const root = host.attachShadow({ mode: 'closed' });
  panels.set(host, root);
  rt.behaviors.hover.panel(root);
  if (rt.host.appWindow) ownMenusOnly(root);
  const style = host.ownerDocument.createElement('style');
  const id = as?.id ?? rt.themeInfo.id;
  const its = (rt.view.options.controlHints ? HINT_STYLE : '') + css;
  if (isPackaged(id)) style.textContent = marginStyle(its);
  else { borrowed.set(host, { style, css: its }); lendAgain(host, as ? as.root : rt.view.rootElement(), id); }
  root.append(style);
  const own = (as ? as.own : rt.theme?.own)?.sheet(name);
  if (own) root.adoptedStyleSheets = [own];
  return root;
}

/** A press beside a panel dismisses it: begun there and let go there. (Words marked in a field and let go past the panel's
 *  edge are a click on its dialog too, and took the panel with what was typed.) */
export function dismissBeside(dialog: HTMLElement, dismiss: () => void) {
  let beside = false;
  dialog.addEventListener('pointerdown', (e) => { beside = e.target === dialog; }, true);
  dialog.addEventListener('pointerup', (e) => { if (e.target !== dialog) beside = false; }, true);
  dialog.onclick = (e) => { if (beside && e.target === dialog) dismiss(); };
}

const borrowed = new WeakMap<HTMLElement, { style: HTMLStyleElement, css: string }>();
/** What an imported theme lends the panel on `host`, read and checked from `root` as it is now (a built-in theme's: nothing). */
export function lendAgain(host: HTMLElement, root: Element | null, id: string) {
  const at = borrowed.get(host);
  if (at) at.style.textContent = marginStyle(at.css + lend(host, root, id));
}

/** An imported theme's colours and corners for a panel, each checked (own-tokens.ts) and put on the panel's own element,
 *  where nothing the theme's sheet says comes over them: one it doesn't say is Margin's. What more its style needs. */
function lend(host: HTMLElement, root: Element | null, id: string): string {
  const look = root && readOwnLook(root, id, { plain: true }), vars = look ? ownVars(look) : {};
  for (const name of [...Object.keys(OWN_TOKENS), '--m-danger']) host.style.setProperty(name, vars[name] ?? 'initial', 'important');
  const scheme = look && groundScheme(look);
  return scheme ? `dialog,.panel,.store,.try{color-scheme:${scheme}!important}` : '';
}

/** A panel in the light or dark its space's ground is drawn in (the theme's root: `m-appearance`), and in the other as that turns with
 *  the Mac's while the panel is open: taken once, half its words stayed as they were (2026-12-28). None there: the page's own. */
export function followAppearance(panel: HTMLElement, rt: Rt) {
  const root = rt.view.rootElement(), win = rt.doc.defaultView;
  const put = (el: HTMLElement) => { const a = rt.view.rootElement()?.getAttribute('m-appearance'); el.style.colorScheme = a === 'light' || a === 'dark' ? a : ''; };
  put(panel);
  if (!root || !win) return;
  let at = following.get(rt);
  if (!at) {
    const open = new Set<HTMLElement>();
    at = { open, seen: new win.MutationObserver(() => { for (const el of open) if (el.isConnected) put(el); else open.delete(el); }) };
    following.set(rt, at);
  }
  for (const el of at.open) if (!el.isConnected) at.open.delete(el);
  at.open.add(panel);
  at.seen.observe(root, { attributes: true, attributeFilter: ['m-appearance'] });
}
const following = new WeakMap<Rt, { open: Set<HTMLElement>, seen: MutationObserver }>();

export function panelAt(host: Element) {
  return panels.get(host);
}

/** A panel's host put over the page. In a built-in theme it's in the theme's root, so that the theme's own variables
 *  reach it; an imported theme's rules are kept further off. */
export function placePanel(host: HTMLElement, rt: Rt) {
  const { container, doc, view } = rt;
  const root = isPackaged(rt.themeInfo.id) ? view.rootElement() : null;
  if (root) root.append(host);
  else (container.nodeType === 9 ? doc.body : container).appendChild(host);
}
