// A theme's own page in the theme store, in that theme's look while the window has another's on (docs/THEME-STORE.md
// "A theme's page"). What the store draws itself in is the theme's own variables, those on its root, and what its sheet
// says of the store (ui/own-surfaces.ts); so the root alone is made for a moment, out of sight, with that theme's sheet in
// the light or dark asked for, its variables are read, and the store's page has them as its own. Nothing else of the
// theme is drawn: no second sidebar, no second window.
import type { Rt } from '../runtime.ts';
import type { LoadedTheme } from '../theme-loader.ts';
import type { Scheme } from '../scheme-css.ts';
import { lendAgain, panelRoot } from '../panel-root.ts';

export type Worn = { theme: LoadedTheme, mode: Scheme };

const rootOf = (theme: LoadedTheme | null | undefined) => [...theme?.template.children ?? []].find((el) => el.localName !== 'template') ?? null;
const OUT_OF_SIGHT = 'all:initial!important;position:fixed!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:hidden!important;visibility:hidden!important;contain:strict!important;pointer-events:none!important';

/** That theme's root, as the window's would be with it on: what the window says there of its space and itself is the same. */
function shell(rt: Rt, { theme, mode }: Worn): HTMLElement | null {
  const { doc, view } = rt, its = rootOf(theme), now = view.rootElement() as HTMLElement | null;
  if (!its) return null;
  const root = doc.createElement(its.localName);
  root.className = its.className;
  const own = rootOf(rt.theme)?.classList;
  for (const name of now?.classList ?? []) if (!own?.contains(name)) root.classList.add(name);
  for (const { name, value } of now?.attributes ?? []) if (!['class', 'style', 'id'].includes(name)) root.setAttribute(name, name === 'm-appearance' ? mode : value);
  for (const name of now?.style ?? []) if (name.startsWith('--')) root.style.setProperty(name, now!.style.getPropertyValue(name));
  return root;
}

/** `use` with that theme's root there to be read; null: it has none. */
function withShell<T>(rt: Rt, worn: Worn, use: (root: HTMLElement) => T): T | null {
  const root = shell(rt, worn);
  if (!root) return null;
  const { doc } = rt, holder = doc.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.setAttribute('inert', '');
  holder.style.cssText = `${OUT_OF_SIGHT};color-scheme:${worn.mode}!important`;
  const closed = holder.attachShadow({ mode: 'closed' });
  closed.adoptedStyleSheets = [worn.theme.inScheme(worn.mode), worn.theme.settingsSheet];
  closed.append(root);
  doc.body.append(holder);
  try { return use(root); } finally { holder.remove(); }
}

/** The theme's variables on `host`, and none of the window's own theme's: one that theme doesn't say is as if never said. */
function lay(rt: Rt, host: HTMLElement, worn: Worn, root: HTMLElement) {
  const { win } = rt, its = win.getComputedStyle(root), around = win.getComputedStyle(host.parentElement ?? host);
  for (const name of new Set([...worn.theme.names(), ...rt.theme?.names?.() ?? []])) {
    const value = its.getPropertyValue(name).trim();
    if (value) host.style.setProperty(name, value);
    else if (around.getPropertyValue(name)) host.style.setProperty(name, 'initial');
    else host.style.removeProperty(name);
  }
}

/** A closed root for the store's page on `host` (in its place already), as ui/panel-root.ts makes one, in `worn`'s look;
 *  null: that theme has no root to read. */
export function wornRoot(rt: Rt, host: HTMLElement, css: string, worn: Worn): ShadowRoot | null {
  return withShell(rt, worn, (root) => {
    lay(rt, host, worn, root);
    return panelRoot(host, rt, 'theme-store', css, { id: worn.theme.id, own: worn.theme.own ?? null, root });
  });
}
/** The same again as it is now: an option of the theme's changed. */
export function wearAgain(rt: Rt, host: HTMLElement, worn: Worn) {
  // (An added theme's checked colors last, as when it was made: its own, laid over them, may be ones nobody can read.)
  withShell(rt, worn, (root) => { lay(rt, host, worn, root); lendAgain(host, root, worn.theme.id); });
}
