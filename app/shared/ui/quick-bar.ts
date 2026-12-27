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
//   `quickBar.open` (Open in ⟨space⟩, ⌘O), `quickBar.menu` (the other spaces) and `quickBar.openIn` (one of them).
// - **Hover**: `[m-hover]` on what's under the pointer as the app says it (`hover`; ui/hover-marks.ts): the bar's panel
//   is never key, and WebKit's own :hover sticks in a window that isn't (picture in picture's finding, PipPanel.swift).
import { View } from './render.ts';
import { hoverMarks } from './hover-marks.ts';
import { prepareControlRules } from './control-rules.ts';
import { DEFAULT_BROWSER } from './platform.ts';

export type QuickBarSpace = { id: string, name: string, emoji?: string, color?: string };
export type QuickBar = {
  quickId: string, browser?: string, profile?: string | null, host?: string, url?: string, title?: string,
  space?: string | null, spaceName?: string | null, spaces?: QuickBarSpace[], key?: string, actions?: string[],
};
export type ProfileNames = { names?: Record<string, Record<string, unknown>>, fallback?: Record<string, unknown> } | null;

/** The bar's height in Little Arc (47 pt), the least the app gives it; it's as tall as the toolbar it covers. */
export const QUICK_BAR_HEIGHT = 47;
/** How long "Copied" shows after a press on its field. */
export const COPIED_MS = 1200;
/** The menu of the other spaces, at most this many rows (each 30 pt), and its room under the bar. */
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

/** The view model the theme's part draws (`quickBar`), null while there's none. */
export function quickBarModel(bar: QuickBar | null, { profiles = null, menuOpen = false, copied = false, focused = true }: { profiles?: ProfileNames, menuOpen?: boolean, copied?: boolean, focused?: boolean } = {}) {
  if (!bar || typeof bar.quickId !== 'string') return null;
  const spaces = (Array.isArray(bar.spaces) ? bar.spaces : []).slice(0, 50).filter((s) => s && typeof s.id === 'string')
    .map((s) => ({ id: s.id, name: text(s.name, 80) || s.id, emoji: text(s.emoji, 8), color: text(s.color, 32) }));
  const spaceName = text(bar.spaceName, 80);
  const profile = profileName(bar, profiles);
  const host = text(bar.host, 253);
  return {
    id: bar.quickId,
    profile,
    host,
    // (The field: "Profile · host", or "Copied" for a moment after a press: Arc's.)
    field: copied ? 'Copied' : [profile, host].filter(Boolean).join(' · ') || text(bar.title, 120),
    copied,
    title: text(bar.title, 300),
    url: text(bar.url, 8192),
    openIn: spaceName ? `Open in ${spaceName}` : 'Open in Margin',
    key: text(bar.key, 8) || '⌘O',
    spaces,
    hasSpaces: spaces.length > 0,
    menuOpen: menuOpen && spaces.length > 0,
    focused,
    blurred: !focused,
    labels: { close: 'Close', minimize: 'Minimize', zoom: 'Full Screen', copy: 'Copy Link', menu: 'Open in Another Space' },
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
m-quick-bar .quick-bar{box-sizing:border-box;height:var(--qb-height,47px)}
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
  now?: () => number,
  setTimer?: (fn: () => void, ms: number) => unknown,
};

const ACTIONS = new Set(['quickBar.close', 'quickBar.minimize', 'quickBar.zoom', 'quickBar.copy', 'quickBar.open', 'quickBar.menu', 'quickBar.openIn']);

/** The bar: drawn by the theme's part (or Margin's own), told its bar, its profiles' names and where the pointer is. */
export function createQuickBar({ doc, theme = null, perform, resize = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms) }: Env) {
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
  let copied = false;
  let copiedRun = 0;
  let focused = true;
  let height = QUICK_BAR_HEIGHT;
  const view = new View(doc, holder.content, {
    sheets: theme?.sheets ?? [],
    onAction: (name, arg) => press(name, arg),
  });
  // This page never takes the keys. Ignore the :hover left by the last click.
  if (part) for (const sheet of theme?.sheets ?? []) prepareControlRules(sheet.cssRules);
  const hover = hoverMarks(doc);
  const draw = () => {
    view.update({ quickBar: quickBarModel(bar, { profiles, menuOpen, copied, focused }) });
    doc.documentElement.style.setProperty('--qb-height', `${height}px`);
    if (hover.marked().length) hover.refresh();
  };
  const room = () => resize(menuOpen ? height + 8 + Math.min(MENU_ROWS, bar?.spaces?.length ?? 0) * MENU_ROW + 8 : height);
  function press(name: string, arg?: unknown) {
    if (!ACTIONS.has(name) || !bar) return;
    if (name === 'quickBar.menu') { menuOpen = !menuOpen; room(); return draw(); }
    if (menuOpen) { menuOpen = false; room(); }
    if (name === 'quickBar.copy') {
      copied = true;
      const run = ++copiedRun;
      setTimer(() => { if (run === copiedRun) { copied = false; draw(); } }, COPIED_MS);
    }
    if (name === 'quickBar.openIn') {
      if (typeof arg !== 'string' || !bar.spaces?.some((s) => s.id === arg)) return draw();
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
      if (next && bar && next.quickId !== bar.quickId) { menuOpen = false; copied = false; }
      bar = next;
      if (!bar && menuOpen) { menuOpen = false; room(); }
      draw();
    },
    /** Margin's profiles' names (the field's profile). */
    names(next: ProfileNames) { profiles = next; draw(); },
    /** The toolbar's height it covers (the panel's own), at least Little Arc's. */
    height(h: number) { if (Number.isFinite(h) && h > 0) { height = Math.max(20, Math.min(200, h)); draw(); } },
    /** Whether its window has the keys (its lights coloured, as a key window's are). */
    focus(on: boolean) { if (!on) hover.at(); focused = on; draw(); },
    /** A press outside the bar (its menu closes). */
    pressOutside() { hover.at(); if (menuOpen) { menuOpen = false; room(); draw(); } },
    /** The pointer at that place on the bar (points, top left), none: it left. `[m-hover]` on what's under it and its
     *  ancestors (ui/hover-marks.ts). */
    hoverAt(x?: unknown, y?: unknown) { if (bar) hover.at(x, y); },
    /** Whether a point of the bar is one of its buttons (a press there is the page's; elsewhere it drags the window). */
    buttonAt(x: number, y: number) { return !!doc.elementFromPoint(x, y)?.closest?.('button'); },
    press,
    /** For the tests. */
    get model() { return quickBarModel(bar, { profiles, menuOpen, copied, focused }); },
    view,
  };
}
