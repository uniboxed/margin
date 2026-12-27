// Margin's own bar over a quick window (docs/LINK-ROUTING.md "Margin's bar over the quick window"; Tirth, 2026-12-05):
// Little Arc's one bar, measured on the real Mac, drawn by the theme as its preview card's bar is. Margin.app lays it
// over the quick window's Safari toolbar in a panel of its own and keeps it there (QuickBar.swift); what it shows and
// what its buttons do are margin-core's (session/quick.rs `quick_bar`: its profile, its page's host, the space Open in
// takes it to and the other spaces, its key); this page only draws it.
//
// - **The theme's look**: its `<template m-part="quick-bar">` (themes/README.md), drawn in `<m-quick-bar>` while
//   `quickBar` is set; without one, Margin's own (`DEFAULT`, its plain look below). Its classes are the theme's own (the
//   preview card's bar's, `.preview-bar`, `.preview-btn`, `.preview-host`, in every built-in theme), its variables the
//   theme's root's (each part's own root carries the theme's root class).
// - **Its buttons** (`m-action`): `quickBar.close`, `quickBar.minimize`, `quickBar.zoom` (its window's own buttons,
//   Little Arc's traffic lights), `quickBar.copy` (its field: the link copied, "Copied" for a moment, as Arc's),
//   `quickBar.open` (Open in ⟨space⟩, ⌘O), `quickBar.menu` (the spaces) and `quickBar.openIn` (one of them).
// - **Its space's own look** (Little Arc's): `--space-color`, `quickBar.color`, and, in a part with an element marked
//   `m-ground="space"` (the bar), the space's background drawn there (ui/background.ts `cards`), the part's root told as
//   the theme's is in Margin's window (`m-background`, `m-appearance`, `--m-fg` and the rest).
// - **Its menu typed in** (Arc's "Search Spaces…"): a part with `<input m-input="quick-space">` has the keys while its menu
//   is open (`keys`: the panel key then, and only then): what's typed picks among `quickBar.choices` (its own space
//   first), ↑ ↓ and the pointer move the one chosen, Return opens it there, Esc closes. Without it the menu is the
//   pointer's (`quickBar.spaces`: the others).
// - **Hover**: `[m-hover]` on what's under the pointer as the app says it (`hover`; ui/hover-marks.ts): the bar's panel
//   is hardly ever key, and WebKit's own :hover sticks in a window that isn't (picture in picture's finding, PipPanel.swift).
import { View } from './render.ts';
import { hoverMarks } from './hover-marks.ts';
import { prepareControlRules } from './control-rules.ts';
import { DEFAULT_BROWSER } from './platform.ts';
import { createBackground } from './background.ts';
import { appearanceOf } from './background-look.ts';
import { markCopied } from './copied-mark.ts';
import { backgroundOf, drawsBackground } from '../../../extension/shared/space-background.ts';

export type QuickBarSpace = { id: string, name: string, emoji?: string, color?: string };
export type QuickBar = {
  quickId: string, browser?: string, profile?: string | null, host?: string, url?: string, title?: string,
  space?: string | null, spaceName?: string | null, spaces?: QuickBarSpace[], key?: string, actions?: string[],
  /** Its space's own: its icon, its colour, its background as saved. */
  emoji?: string, color?: string, background?: unknown,
};
export type ProfileNames = { names?: Record<string, Record<string, unknown>>, fallback?: Record<string, unknown> } | null;

/** The bar's height in Little Arc (47 pt), the least the app gives it; it's as tall as the toolbar it covers. */
export const QUICK_BAR_HEIGHT = 47;
/** How long "Copied" shows after a press on its field. */
export const COPIED_MS = 1200;
/** The menu of the spaces, at most this many rows (each 30 pt), and its room under the bar; a theme's own as its root's
 *  `--quick-rows` and `--quick-row` say, with `--quick-menu` more for what isn't rows (its search field, its shadow). */
export const MENU_ROWS = 12;
export const MENU_ROW = 30;

/** Its profile's name as Margin names its profiles (`profileNames`, ShellProfiles.swift); '' when not known. */
export function profileName(bar: QuickBar, known: ProfileNames) {
  const browser = typeof bar.browser === 'string' && bar.browser ? bar.browser : DEFAULT_BROWSER;
  const id = typeof bar.profile === 'string' && bar.profile ? bar.profile : known?.fallback?.[browser];
  const name = typeof id === 'string' ? known?.names?.[browser]?.[id] : null;
  return typeof name === 'string' ? name.slice(0, 40) : '';
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** The menu's spaces for what's typed: its own first, then the others; those that start so before those that have it. */
export function quickChoices(bar: QuickBar, query: string) {
  const all = [
    ...(typeof bar.space === 'string' && bar.space ? [{ id: bar.space, name: bar.spaceName ?? '', emoji: bar.emoji, color: bar.color }] : []),
    ...(Array.isArray(bar.spaces) ? bar.spaces : []),
  ].slice(0, 50).filter((s) => s && typeof s.id === 'string');
  const wanted = query.trim().toLocaleLowerCase();
  const rows = all.map((s) => ({ id: s.id, name: text(s.name, 80) || s.id, emoji: text(s.emoji, 8), color: HEX.test(text(s.color, 32)) ? text(s.color, 32) : '' }))
    .map((s) => ({ s, at: wanted ? s.name.toLocaleLowerCase().indexOf(wanted) : 0 })).filter((r) => r.at >= 0);
  return [...rows.filter((r) => r.at === 0), ...rows.filter((r) => r.at > 0)].map((r) => r.s);
}

/** The view model the theme's part draws (`quickBar`), null while there's none. */
export function quickBarModel(bar: QuickBar | null, { profiles = null, menuOpen = false, copied = false, focused = true, query = '', chosen = 0 }: { profiles?: ProfileNames, menuOpen?: boolean, copied?: boolean, focused?: boolean, query?: string, chosen?: number } = {}) {
  if (!bar || typeof bar.quickId !== 'string') return null;
  const spaces = (Array.isArray(bar.spaces) ? bar.spaces : []).slice(0, 50).filter((s) => s && typeof s.id === 'string')
    .map((s) => ({ id: s.id, name: text(s.name, 80) || s.id, emoji: text(s.emoji, 8), color: text(s.color, 32) }));
  const spaceName = text(bar.spaceName, 80);
  const profile = profileName(bar, profiles);
  const host = text(bar.host, 253);
  const choices = quickChoices(bar, query).map((s, i) => ({ ...s, iconless: !s.emoji.trim(), chosen: i === chosen }));
  return {
    id: bar.quickId,
    profile,
    host,
    // (The field: "Profile · host", or "Copied" for a moment after a press: Arc's.)
    field: copied ? 'Copied' : [profile, host].filter(Boolean).join(' · ') || text(bar.title, 120),
    // (The same in two parts: its profile apart, and what the field is of.)
    where: copied ? 'Copied' : host || text(bar.title, 120),
    copied,
    title: text(bar.title, 300),
    url: text(bar.url, 8192),
    openIn: spaceName ? `Open in ${spaceName}` : 'Open in Margin',
    spaceName: spaceName || 'Margin',
    color: HEX.test(text(bar.color, 32)) ? text(bar.color, 32) : '',
    key: text(bar.key, 8) || '⌘O',
    spaces,
    hasSpaces: spaces.length > 0,
    choices,
    hasChoices: choices.length > 0,
    menuOpen: menuOpen && spaces.length > 0,
    focused,
    blurred: !focused,
    labels: { close: 'Close', minimize: 'Minimize', zoom: 'Full Screen', copy: 'Copy Link', menu: 'Open in Another Space', openIn: 'Open in', search: 'Search Spaces…', none: 'No Spaces' },
  };
}

// Margin's own bar, for a theme with no part of its own: the traffic lights, the field, Open in with its key and the
// menu's chevron; the menu under them while it's open.
export const DEFAULT = `<div class="qb-root" m-class:menu-open="{{quickBar.menuOpen}}" m-class:blurred="{{quickBar.blurred}}">
<div class="qb-bar">
<div class="qb-lights">
<button class="qb-light qb-close" m-action="quickBar.close" m-attr:aria-label="{{quickBar.labels.close}}"></button>
<button class="qb-light qb-min" m-action="quickBar.minimize" m-attr:aria-label="{{quickBar.labels.minimize}}"></button>
<button class="qb-light qb-zoom" m-action="quickBar.zoom" m-attr:aria-label="{{quickBar.labels.zoom}}"></button>
</div>
<button class="qb-field" m-action="quickBar.copy" m-class:copied="{{quickBar.copied}}" m-attr:title="{{quickBar.labels.copy}}">{{quickBar.field}}</button>
<button class="qb-open" m-action="quickBar.open">{{quickBar.openIn}} <kbd>{{quickBar.key}}</kbd></button>
<m-if test="quickBar.hasSpaces"><button class="qb-more" m-action="quickBar.menu" m-attr:aria-label="{{quickBar.labels.menu}}"><svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg></button></m-if>
</div>
<m-if test="quickBar.menuOpen"><div class="qb-menu" role="menu"><m-for each="quickBar.spaces" as="sp"><button class="qb-menu-item" role="menuitem" m-action="quickBar.openIn" m-arg="{{sp.id}}">{{sp.emoji}} {{sp.name}}</button></m-for></div></m-if>
</div>`;

// Its own look (for Margin's default above) and the room every theme's bar is drawn in: its panel's whole box, the
// bar at the top as tall as the panel's `--qb-height` (the toolbar it covers), the menu under it. Light and dark as the
// system is; the traffic lights macOS's.
export const STYLE = `
html,body{margin:0;padding:0;background:transparent;overflow:hidden;width:100%;height:100%}
m-quick-bar{display:block;position:fixed;inset:0;font:13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color-scheme:light dark;-webkit-user-select:none;user-select:none;cursor:default}
m-quick-bar:empty{display:none}
m-quick-bar>*{height:100%}
.qb-root{display:flex;flex-direction:column;height:100%}
.qb-bar{flex:none;box-sizing:border-box;height:var(--qb-height,47px);display:flex;align-items:center;gap:8px;padding:0 10px 0 14px;background:Canvas;color:CanvasText;border-radius:var(--qb-radius,16px) var(--qb-radius,16px) 0 0;border-bottom:1px solid color-mix(in srgb,CanvasText 10%,transparent)}
.qb-lights{display:flex;gap:8px;margin-right:6px}
.qb-light{width:12px;height:12px;padding:0;border-radius:50%;border:.5px solid rgba(0,0,0,.18);background:#ff5f57}
.qb-min{background:#febc2e}.qb-zoom{background:#28c840}
.qb-root.blurred .qb-light:not([m-hover]){background:color-mix(in srgb,CanvasText 18%,Canvas)}
.qb-field{flex:1 1 0;min-width:0;height:28px;padding:0 10px;border:0;border-radius:8px;background:color-mix(in srgb,CanvasText 6%,transparent);color:color-mix(in srgb,CanvasText 70%,transparent);font:inherit;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qb-field[m-hover]{background:color-mix(in srgb,CanvasText 10%,transparent)}
.qb-open{height:28px;padding:0 10px;border:0;border-radius:8px;background:AccentColor;color:AccentColorText;font:inherit;font-weight:500;white-space:nowrap}
.qb-open kbd{font:inherit;opacity:.75;margin-left:4px}
.qb-more{width:24px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:inherit}
.qb-more svg{width:10px;height:6px;fill:none;stroke:currentColor;stroke-width:1.5}
.qb-more[m-hover],.qb-menu-item[m-hover]{background:color-mix(in srgb,CanvasText 10%,transparent)}
.qb-menu{align-self:flex-end;margin:4px 10px 0;min-width:200px;max-height:calc(100% - var(--qb-height,47px) - 8px);overflow:auto;padding:4px;border-radius:10px;background:Canvas;color:CanvasText;box-shadow:0 0 0 .5px color-mix(in srgb,CanvasText 18%,transparent),0 10px 30px rgba(0,0,0,.25)}
.qb-menu-item{display:block;width:100%;height:${MENU_ROW - 4}px;margin:2px 0;padding:0 10px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* A theme's part: its root as tall as the panel, its bar (the theme's preview card bar) as tall as the toolbar it
   covers, rounded at the top as the window is; the window's buttons macOS's; the menu under the bar. */
m-quick-bar>div.quick-bar-root{display:flex;flex-direction:column;box-sizing:border-box;height:100%;margin:0;padding:0;border:0;position:static;background:transparent}
m-quick-bar .quick-bar{flex:none;box-sizing:border-box;height:var(--qb-height,47px);margin:0;border-radius:var(--qb-radius,16px) var(--qb-radius,16px) 0 0;overflow:hidden;padding-left:14px;gap:8px}
m-quick-bar .quick-lights{display:flex;gap:8px;margin:0 6px 0 0;flex:none}
m-quick-bar button.quick-light{display:block;flex:none;width:12px;height:12px;min-width:0;margin:0;padding:0;border-radius:50%;border:.5px solid rgba(0,0,0,.18);background:#ff5f57;box-shadow:none}
m-quick-bar button.quick-minimize{background:#febc2e}m-quick-bar button.quick-zoom{background:#28c840}
m-quick-bar .quick-bar-root.blurred button.quick-light:not([m-hover]){background:color-mix(in srgb,currentColor 22%,transparent)}
m-quick-bar .quick-field{flex:1 1 0;min-width:0;justify-content:flex-start;text-align:left}
m-quick-bar .quick-field .preview-host{flex:1 1 auto}
m-quick-bar .quick-open{flex:none;white-space:nowrap}
m-quick-bar .quick-open kbd{font:inherit;opacity:.75;margin-left:4px}
m-quick-bar .quick-more{flex:none}
.quick-bar-menu{align-self:flex-end;display:flex;flex-direction:column;gap:2px;margin:4px 10px 0;min-width:200px;max-height:calc(100% - var(--qb-height,47px) - 8px);overflow:auto;padding:4px;border-radius:10px;background:var(--panel,Canvas);color:var(--panel-fg,CanvasText);box-shadow:0 0 0 .5px color-mix(in srgb,CanvasText 18%,transparent),0 10px 30px rgba(0,0,0,.25)}
m-quick-bar .quick-menu-item{flex:none;justify-content:flex-start;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

/** A theme's quick-bar part, if it has one: its `<template m-part="quick-bar">`. */
export function themePart(template: DocumentFragment | null): Element | null {
  if (!template) return null;
  for (const t of template.querySelectorAll('template')) if (t.getAttribute('m-part') === 'quick-bar') return t;
  return null;
}

type Env = {
  doc: Document,
  /** The theme's template (its parts) and sheets; none: Margin's own look. */
  theme?: { template: DocumentFragment, sheets: CSSStyleSheet[] } | null,
  /** The bar's buttons, for Margin.app (`quickBar.*`, a space's id for `quickBar.openIn`). */
  perform: (name: string, arg?: unknown) => void,
  /** The room the bar asks for: its menu open (its height), or the bar alone. */
  resize?: (height: number) => void,
  /** The keys for its menu's field, and given back as it closes. */
  keys?: (on: boolean) => void,
  /** Where a space's picture is served, by its id. */
  pictureUrl?: (id: string) => string | null,
  now?: () => number,
  setTimer?: (fn: () => void, ms: number) => unknown,
};

const GROUND_VARS = ['--m-bg', '--m-fg', '--m-fg-2', '--m-accent', '--m-hover', '--m-selected'];
const ACTIONS = new Set(['quickBar.close', 'quickBar.minimize', 'quickBar.zoom', 'quickBar.copy', 'quickBar.open', 'quickBar.menu', 'quickBar.openIn']);

/** The bar: drawn by the theme's part (or Margin's own), told its bar, its profiles' names and where the pointer is. */
export function createQuickBar({ doc, theme = null, perform, resize = () => {}, keys = () => {}, pictureUrl = () => null, setTimer = (fn, ms) => setTimeout(fn, ms) }: Env) {
  const win = doc.defaultView!;
  const own = doc.createElement('style');
  own.textContent = STYLE;
  doc.head.append(own);
  const holder = doc.createElement('template');
  const part = themePart(theme?.template ?? null);
  // (Margin's own as the slot's fallback: drawn where the theme has no part.)
  holder.innerHTML = `<m-quick-bar>${DEFAULT}</m-quick-bar>`;
  if (part) holder.content.append(part.cloneNode(true));
  let bar: QuickBar | null = null;
  let profiles: ProfileNames = null;
  let menuOpen = false;
  let query = '';
  let chosen = 0;
  let hasKeys = false;
  let moved = false; // (the press on it moved its window: its release is no click)
  let copied = false;
  let copiedRun = 0;
  let focused = true;
  let height = QUICK_BAR_HEIGHT;
  const view = new View(doc, holder.content, {
    sheets: theme?.sheets ?? [],
    onAction: (name, arg, { element }) => {
      if (moved) return;
      if (name === 'quickBar.copy' && bar) markCopied(element);
      press(name, arg);
    },
    onInput: (name, value) => {
      if (name !== 'quick-space' || !menuOpen) return;
      query = value.slice(0, 80);
      chosen = 0;
      draw();
    },
  });
  // This page hardly ever has the keys. Ignore the :hover left by the last click.
  if (part) for (const sheet of theme?.sheets ?? []) prepareControlRules(sheet.cssRules);
  const hover = hoverMarks(doc);
  const model = () => quickBarModel(bar, { profiles, menuOpen, copied, focused, query, chosen });
  const draw = () => {
    view.update({ quickBar: model() });
    doc.documentElement.style.setProperty('--qb-height', `${height}px`);
    ground();
    if (hover.marked().length) hover.refresh();
  };
  // Its space's background, where the part has a place for it, its root told as the theme's is in Margin's window.
  const media = (q: string) => win.matchMedia?.(q);
  const dark = media('(prefers-color-scheme: dark)'), contrast = media('(prefers-contrast: more)');
  const grounds = createBackground({ doc, container: doc, onChange: () => draw() });
  const rootOf = () => (view.rootElement()?.firstElementChild ?? null) as HTMLElement | null; // (the part's own, in <m-quick-bar>)
  function ground() {
    const root = rootOf();
    const el = view.marked('m-ground', 'space')[0] as HTMLElement | undefined;
    const background = backgroundOf(bar?.background);
    const drawn = !!el && drawsBackground(background);
    const opts = { systemDark: !!dark?.matches, moreContrast: !!contrast?.matches };
    grounds.cards(drawn ? [{ el, background, picture: background.image ? pictureUrl(background.image.id) : null }] : [], opts);
    if (!root || !el) return;
    root.toggleAttribute('m-background', drawn);
    if (background) root.setAttribute('m-appearance', appearanceOf(background, opts.systemDark));
    else root.removeAttribute('m-appearance');
    for (const k of GROUND_VARS) {
      if (drawn) root.style.setProperty(k, el.style.getPropertyValue(k));
      else root.style.removeProperty(k);
    }
  }
  for (const q of [dark, contrast]) q?.addEventListener?.('change', draw);
  win.addEventListener('resize', () => { if (bar) ground(); });
  // The room asked for: every space's row (typing hides some; the room stays).
  function room() {
    const root = rootOf();
    if (!menuOpen || !bar || !root) return resize(height);
    const own = win.getComputedStyle(root);
    const px = (name: string, or: number) => { const v = parseFloat(own.getPropertyValue(name)); return Number.isFinite(v) && v >= 0 ? v : or; };
    const rows = view.input('quick-space') ? quickChoices(bar, '').length : bar.spaces?.length ?? 0;
    resize(height + 8 + Math.min(px('--quick-rows', MENU_ROWS), rows) * px('--quick-row', MENU_ROW) + px('--quick-menu', 8));
  }
  // Its menu open or closed: drawn, its room asked for, and the keys taken for its field, or given back.
  function menu(open: boolean) {
    menuOpen = open;
    query = '';
    chosen = 0;
    draw();
    room();
    const field = open ? view.input('quick-space') : null;
    if (field) field.value = '';
    if (!!field !== hasKeys) { hasKeys = !!field; keys(hasKeys); }
    field?.focus({ preventScroll: true });
  }
  function choose(to: number) {
    const n = bar ? quickChoices(bar, query).length : 0;
    if (!n) return;
    chosen = (to + n) % n;
    draw();
    view.actionElements('quickBar.openIn')[chosen]?.scrollIntoView({ block: 'nearest' });
  }
  function typed(e: KeyboardEvent) {
    if (!menuOpen || !hasKeys || e.isComposing) return;
    if (e.key === 'Escape') menu(false);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') choose(chosen + (e.key === 'ArrowDown' ? 1 : -1));
    else if (e.key === 'Enter') { const to = bar && quickChoices(bar, query)[chosen]; if (to) press('quickBar.openIn', to.id); }
    else return;
    e.preventDefault();
  }
  doc.addEventListener('keydown', typed);
  doc.addEventListener('mousedown', () => { moved = false; }, true);
  function press(name: string, arg?: unknown) {
    if (!ACTIONS.has(name) || !bar) return;
    if (name === 'quickBar.menu') return menu(!menuOpen);
    if (menuOpen) menu(false);
    if (name === 'quickBar.copy') {
      copied = true;
      const run = ++copiedRun;
      setTimer(() => { if (run === copiedRun) { copied = false; draw(); } }, COPIED_MS);
    }
    if (name === 'quickBar.openIn') {
      if (typeof arg !== 'string' || !quickChoices(bar, '').some((s) => s.id === arg)) return draw();
      perform('quickBar.open', { spaceId: arg });
      return draw();
    }
    perform(name);
    draw();
  }
  // A scroll can put a different space under an unmoving pointer.
  doc.addEventListener('scroll', hover.refresh, { capture: true, passive: true });
  return {
    instantHighlights(on: boolean) { doc.documentElement.toggleAttribute('m-instant-highlights', on); },
    /** The core's bar for it (null: gone). */
    show(next: QuickBar | null) {
      if (!next || next.quickId !== bar?.quickId) hover.at();
      const other = next?.quickId !== bar?.quickId;
      bar = next;
      if (other) copied = false;
      if (other && menuOpen) menu(false);
      else draw();
    },
    /** Margin's profiles' names (the field's profile). */
    names(next: ProfileNames) { profiles = next; draw(); },
    /** The toolbar's height it covers (the panel's own), at least Little Arc's. */
    height(h: number) { if (Number.isFinite(h) && h > 0) { height = Math.max(20, Math.min(200, h)); draw(); } },
    /** Whether its window has the keys (its lights coloured, as a key window's are). */
    focus(on: boolean) { if (!on) hover.at(); focused = on; draw(); },
    /** The press on it turned into a drag of its window (the app's: its field is most of the bar). */
    dragged() { moved = true; },
    /** A press outside the bar (its menu closes). */
    pressOutside() { hover.at(); if (menuOpen) menu(false); },
    /** The pointer at that place on the bar (points, top left), none: it left. `[m-hover]` on what's under it and its
     *  ancestors (ui/hover-marks.ts). */
    hoverAt(x?: unknown, y?: unknown) {
      if (!bar) return;
      hover.at(x, y);
      if (!hasKeys) return;
      const row = view.actionElements('quickBar.openIn').findIndex((el) => hover.marked().includes(el));
      if (row >= 0 && row !== chosen) { chosen = row; draw(); }
    },
    /** Whether a point of the bar is one of its buttons (a press there is the page's; elsewhere it drags the window). */
    buttonAt(x: number, y: number) { return !!doc.elementFromPoint(x, y)?.closest?.('button'); },
    press,
    /** For the tests. */
    get model() { return model(); },
    view,
  };
}
