// The app's own controls: Margin's bar over the page, where the toolbar is shown and the theme has none of its own there
// (`vm.window.toolbar`: ui/toolbar-shown.ts). The page content box (including split panes) starts below the bar.
// A theme can style the bar, but cannot dispatch a screenshot or a Safari command by name.
// A split shown in Margin's own window with the toolbar on (Tirth, 2026-12-19): each pane has its own toolbar along its
// top rather than one bar over all of them. The live one is the focused pane's and every other pane gets the same bar
// drawn for its own page (`m-face`), a press on it focusing that pane first and then doing what was pressed. Both are made
// by the same code (`pageParts`, `localParts`): the keys go with the pointer, and nothing in a bar may change as they do. Each is
// laid over its pane's column: a top pane's from the page area's top down past the strip Margin draws over Safari's own
// toolbar, a stacked pane's over its band. With the toolbar off there's no bar over the panes: the sidebar's address
// and site controls are the focused pane's (its tab is the one in front), as for a single page.
import type { Rt } from '../runtime.ts';
import type { SpaceChip, SplitPaneView, ViewModel } from '../view-model.ts';
import type { SplitKid, SplitNode } from '../../../../extension/shared/split-tree.ts';
import { topPanes, SAFARI_TOOLBAR, SPLIT_GAP } from './split.ts';
import type { LoadedTheme } from '../theme-loader.ts';
import { baseSheet } from '../render.ts';
import { checkCssValue } from '../sanitize.ts';
import { toolbarInk } from '../toolbar-tint.ts';
import { createOwnWarnings, warningColor } from '../own-warnings.ts';
import { drawGlyph, toolGlyphs } from '../compact-glyphs.ts';
import { drawMark } from '../look-marks.ts';
import { markCopied } from '../copied-mark.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import { arranged, ownBar } from '../own-layout.ts';
import { DEFAULT_BROWSER } from '../platform.ts';
import { localAddressOf, localTitleOf } from '../view-model.ts';
import { appOfItem } from '../../../../extension/shared/apps.ts';
import { isPrivateWindow } from '../private-window.ts';
import { ownToolbar, toolbarTitle } from '../toolbar-shown.ts';

type Destination = {
  theme: LoadedTheme, space: SpaceChip, appearance: 'light' | 'dark' | null, palette: Record<string, string> | null,
};

// Keep one set of live buttons. The outer box still belongs to the page for
// layout, clipping and motion. Only its contents take the incoming styles.
function inDestination(bar: HTMLElement, next: Destination, compact: boolean, instant: boolean) {
  const { theme, space, appearance, palette } = next;
  const doc = bar.ownerDocument;
  const slot = doc.createElement('m-page-toolbar');
  slot.style.cssText = 'padding:0;border:0;background:none;box-shadow:none;--m-space-blend:initial;--m-bg:initial;--m-fg:initial;--m-accent:initial';
  const shadow = slot.attachShadow({ mode: 'open' });
  shadow.adoptedStyleSheets = [baseSheet(doc), theme.sheet, theme.settingsSheet];
  const root = doc.createElement('div');
  root.className = theme.template.firstElementChild!.className;
  root.setAttribute('m-page-toolbar', compact ? 'compact' : '');
  root.toggleAttribute('m-instant-highlights', instant);
  root.style.cssText = 'position:absolute;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none';
  if (space.color && checkCssValue(space.color)) {
    root.style.setProperty('--space', space.color);
    root.style.setProperty('--space-color', space.color);
  }
  if (appearance) {
    root.setAttribute('m-background', '');
    root.setAttribute('m-appearance', appearance);
    for (const [name, value] of Object.entries(palette ?? {})) root.style.setProperty(name, value);
  }
  root.append(bar);
  shadow.append(root);
  return slot;
}

type ToolIcon = keyof typeof toolGlyphs;
// Existing themes keep their own line work. A mark only used by the
// compact panel does not need a second drawing here.
const paths: Partial<Record<ToolIcon, string>> = {
  sidebar: 'M4 4h16v16H4z M10 4v16',
  back: 'M20 12H4m7-7-7 7 7 7',
  forward: 'M4 12h16m-7-7 7 7-7 7',
  reload: 'M20 12a8 8 0 1 1-2-5.3L20 9m0-6v6h-6',
  controls: 'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5ZM7 9h5m3 0h2M7 15h2m3 0h5M12 9a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M9 15a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  add: 'M12 5v14M5 12h14',
  markdown: 'M3 6h18v12H3zM6 15V9l3 4 3-4v6m5-6v6m-2-2 2 2 2-2',
  easel: 'M2 15 12 5c3-3 6-1 4 2L8 17c-2 3 0 5 3 2l6-6c3-3 5-1 3 2l-2 3q-3 5 4 2',
  boost: 'M3 18L15 6L18 9L6 21Z M12 9L15 12M5 3V9M2 6H8M18 16V20M16 18H20',
  copy: 'M10 7l2.5-2.5a5 5 0 0 1 7 7L17 14a5 5 0 0 1-7 0M14 17l-2.5 2.5a5 5 0 0 1-7-7L7 10a5 5 0 0 1 7 0',
  warning: 'M12 3 2 21h20ZM12 9v5m0 3v.3',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM8.5 13a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0',
  extensions: 'M4 5h5a3 3 0 1 1 6 0h4v5a3 3 0 1 1 0 6v4h-5a3 3 0 1 0-6 0H4v-5a3 3 0 1 0 0-6z',
  developer: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  inspector: 'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14m5-2 6 6',
  console: 'M3 4h18v16H3zM7 9l3 3-3 3m6 0h4',
  permissions: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  pin: 'M8 4h8l-1 7 4 4H5l4-4zM12 15v6',
  top: 'M3 4h18v16H3zM3 10h18',
};

/** Where a split's pane has room for its own toolbar: `top`, along the page area's top (the toolbar's room above it and
 *  the strip over Safari's toolbar at its own top); `band`, a stacked pane under the band above it (a column's kid with
 *  a banded pane at its top: split.ts `nodeDividers`; the toolbar on, every pane); `none`, under a plain gap. By id. */
export type PaneRoom = 'top' | 'band' | 'none';
export function paneRooms(tree: SplitNode, safari: (id: string) => boolean): Map<string, PaneRoom> {
  const out = new Map<string, PaneRoom>();
  const walk = (k: SplitKid, room: PaneRoom) => {
    if (typeof k === 'string') { out.set(k, room); return; }
    k.kids.forEach((kid, i) => walk(kid, k.axis === 'horizontal' || i === 0 ? room : topPanes(kid).some(safari) ? 'band' : 'none'));
  };
  walk(tree, 'top');
  return out;
}

/** A site's name too long for the bar cut at its start, its end the part that says whose it is (Arc's; the drawing is the
 *  bar's CSS: the span right to left, the name in it left to right). */
function endShown(address: HTMLElement) {
  const span = address.querySelector('span');
  if (!span) return;
  const name = address.ownerDocument.createElement('bdi');
  name.dir = 'ltr';
  name.append(...span.childNodes);
  span.append(name);
}

/** A pane's toolbar's least height (px): a button's and a little room (a stacked pane's band). */
const PANE_TOOLS_MIN = 28;

type Pin = { id: string, name: string, profile?: string };
/** A bar's button: its label, its icon, what it does and its text. */
type Make = (label: string, icon: ToolIcon | null, run: (el: HTMLButtonElement) => void, text?: string) => HTMLButtonElement;
type Kit = { glyph(icon: ToolIcon): SVGElement, help(el: HTMLElement, label: string): void, button: Make };
/** What a press in a bar does, by its key (`back`, `controls`, `address`, `ext:<id>`…), and each key's own once the bar is made. */
type Act = (key: string, el: HTMLButtonElement) => void;
type Keys = Map<string, () => void>;
type ExtIcon = { src: string, plain: boolean };
// (Safari opens these only from its toolbar, which Margin brings in for a moment: not one started before Margin could.)
const TOOLBAR_LATER = 'Quit and reopen Margin once to use this.';
// (What Margin does itself, whatever the browser.)
const FAILED: Record<string, string> = {
  screenshot: 'Couldn’t copy a screenshot of this tab.', text: 'Couldn’t read the text on this page.', share: 'Couldn’t share this page.',
};
/** How many pinned extensions a toolbar shows, and the sidebar beside its address. */
const PINS_SHOWN = 4, SIDE_PINS_SHOWN = 2;
/** The least width of the sidebar's address (px) with them beside it, in a theme whose own bar over the page is hidden or put
 *  away with the sidebar. Narrower, the site's name has the room: they're in the site's panel. */
const SIDE_PINS_ROOM = 196;
function validPin(p: any): p is Pin {
  return typeof p?.id === 'string' && p.id.length > 0 && p.id.length <= 200 && typeof p.name === 'string' && !!p.name && p.name.length <= 96;
}

export function installToolbar(rt: Rt) {
  if (!rt.host.platform.features?.pageToolbar) return {};
  const { view, doc, host } = rt;
  // The browser a page is in: its toolbar's own controls (Safari: its pages are tabs), or those the others' pages have (docs/PROTOCOL.md
  // `hostToolbar`, `hostBrowserPage`): its settings for a site, its extensions and its developer tools open from here.
  const browserNamed = (id: string) => host.platform.browsers?.find((b) => b.id === id);
  // A private window's bar: Back, Forward, Reload, the address and its link. A page Margin keeps nothing of has no site
  // controls, pictures, extensions or colour of its own there.
  const privately = isPrivateWindow(rt.state);
  let bar: HTMLElement | null = null, panel: HTMLElement | null = null, anchor: HTMLElement | null = null;
  let slot: HTMLElement | null = null;
  let tintTab: { id: number, url: string, loading: boolean } | null = null;
  const strongInk = () => !!rt.win.matchMedia?.('(prefers-contrast: more)').matches;
  // (Safari's own warning over a page has its own colour, and nothing to go forward to: only the page it's over, if any.)
  const warnings = createOwnWarnings({
    ask: (tabId) => Promise.resolve(rt.send('pageWarns', { tabId })),
    changed(id) {
      if (rt.destroyed) return;
      if (id === tintTab?.id) paintTint();
      if (id === historyTab?.id) paintHistory();
      for (const f of faces.values()) if (f.tab === id) { paintFace(f.el, id, f.url); paintFaceHistory(f.el, id, f.url); }
    },
  });
  const warned = (id: number) => warnings.has(id) ? warningColor(dark()) : null;
  // A page that hasn't said its colour yet: on a dark Mac Safari's page is empty and as dark as its warnings till then, never
  // the theme's white.
  // (An open page says its browser when it isn't its space's: one of another space's kept since.)
  const browserOf = (id: number) => (rt.state?.tabs?.[id] as { browser?: string } | undefined)?.browser || rt.state?.spaces?.[lastSpace]?.browser || DEFAULT_BROWSER;
  const empty = (id: number, url: string) => !privately && dark() && browserNamed(browserOf(id))?.engine === 'webkit'
    && !host.toolbarTints?.said(id, url) ? warningColor(true) : null;
  let lastSpace = -1;
  const endsOf = (id: number, url: string, loading?: boolean) => warnings.has(id)
    ? { back: !!host.pageHistory?.has(id), forward: false } : host.pageHistory?.get(id, url, loading);
  function paintTint() {
    if (!bar || slot?.inert || !tintTab) return;
    const color = warned(tintTab.id) ?? host.toolbarTints?.get(tintTab.id, tintTab.url, tintTab.loading) ?? empty(tintTab.id, tintTab.url);
    bar.style.setProperty('--m-tab-color', color ?? '');
    bar.style.setProperty('--m-tab-ink', color ? toolbarInk(color, strongInk()) : '');
  }
  // Back and Forward with nowhere to go: faded and off, as Arc's (`m-nowhere`, render.ts), in the bar, a pane's own bar,
  // site controls and the theme's sidebar.
  let historyTab: { id: number, url: string, loading: boolean } | null = null;
  function offWhen(buttons: Iterable<Element>, off: boolean) {
    for (const b of buttons as Iterable<HTMLButtonElement>) {
      if (b.hasAttribute('m-nowhere') === off) continue;
      b.toggleAttribute('m-nowhere', off);
      b.disabled = off;
    }
  }
  // (The sidebar's, hidden while there's a toolbar: found once, and again when the theme draws them anew.)
  let sideNav: { root: Element, back: Element[], forward: Element[] } | null = null;
  function paintHistory() {
    const at = historyTab && endsOf(historyTab.id, historyTab.url, historyTab.loading);
    const root = view.rootElement();
    if (root && !root.hasAttribute('m-page-toolbar') && (sideNav?.root !== root || [...sideNav.back, ...sideNav.forward].some((el) => !el.isConnected))) {
      sideNav = { root, back: view.actionElements('nav.back', root), forward: view.actionElements('nav.forward', root) };
    }
    // (A private window with none of its pages in front, or one that can't be steered, has nothing of Margin's to go back in.)
    const none = privately && !(historyTab && steered(historyTab.id));
    for (const name of ['back', 'forward'] as const) {
      const off = none || (!!at && !at[name]);
      for (const el of [bar, panel]) if (el) offWhen(el.querySelectorAll(`[data-tool=${name}]`), off);
      if (sideNav) offWhen(sideNav[name], off);
    }
    if (privately && bar) offWhen(bar.querySelectorAll('[data-tool=reload]'), none);
  }
  // A private window's page that Margin can steer: there, and still known (private-window.ts). Its other buttons that need one, or
  // need any page, are off as Back and Forward are while there's none: Reload, the page's menu, its link, and Close Tab with
  // nothing open to close. (A row's own act on that row.)
  const steered = (id: number) => !(rt.state?.tabs?.[id] as { unsteered?: boolean } | undefined)?.unsteered;
  function paintPrivate(vm: ViewModel) {
    const root = view.rootElement(), tab = vm.tab;
    if (!root) return;
    const reload = !tab || !steered(tab.id);
    const off = {
      'nav.reload': reload, 'nav.reloadOrStop': reload, 'nav.stop': reload, 'menu.open': !tab, 'tab.copyUrl': !tab?.url,
      'tab.close': !tab && !vm.space.privates.some((p) => p.active),
    };
    const its = (el: Element) => { const { name, arg } = view.actionOf(el)!; return name === 'menu.open' || !arg || arg === tab?.id; };
    for (const [name, is] of Object.entries(off)) offWhen(view.actionElements(name, root).filter(its), is);
    paintHistory();
  }
  const offHistory = host.pageHistory?.onChange((id) => {
    if (id === historyTab?.id) paintHistory();
    for (const f of faces.values()) if (f.tab === id) paintFaceHistory(f.el, id, f.url);
  });
  const loads = (id: number | null) => id != null && !!(rt.state?.tabs?.[id] as { loading?: boolean } | undefined)?.loading;
  function paintFaceHistory(el: HTMLElement, id: number | null, url: string) {
    const at = id == null ? null : endsOf(id, url, loads(id));
    for (const name of ['back', 'forward'] as const) offWhen(el.querySelectorAll(`[data-tool=${name}]`), !!at && !at[name]);
  }
  // Stop in Reload's place, as Arc's, once a load has gone on for half a second (the drawing's wait is the theme's: a quick
  // load never flashes it). Arcadia's own bar only.
  const loadingSince = new Map<number, number>();
  const STOP_AFTER_MS = 500;
  const stops = (id: number) => Date.now() - (loadingSince.get(id) ?? Infinity) > STOP_AFTER_MS;
  function paintStop(el: HTMLElement | null, id: number | null | undefined, on: boolean) {
    const reload = el?.querySelector<HTMLElement>('[data-tool=reload]:has(.m-tool-stop)');
    if (id != null) { if (!on) loadingSince.delete(id); else if (!loadingSince.has(id)) loadingSince.set(id, Date.now()); }
    if (!el || !reload) return;
    el.toggleAttribute('m-loading', on);
    const label = on ? 'Stop' : 'Reload';
    if (reload.getAttribute('aria-label') === label) return;
    reload.setAttribute('aria-label', label);
    if (reload.title) reload.title = label;
    else view.help(reload, label);
  }
  // The pinned extensions' own icons, read from their apps on the Mac (`extensionIcons`: ExtensionIcons.swift), asked once
  // each. A plain one (one colour) is drawn in the bar's ink, as Safari's toolbar draws it; none found: its first letter.
  const extIcons = new Map<string, ExtIcon | null>();
  const iconsAsked = new Set<string>();
  function drawExt(el: HTMLElement) {
    const icon = extIcons.get(el.dataset.ext!);
    if (icon === undefined) return; // (not known yet: nothing, rather than a letter that changes)
    if (!icon) { el.textContent = el.dataset.letter!; return; }
    el.replaceChildren();
    const set = el.style;
    set.setProperty(icon.plain ? 'mask-image' : 'background-image', `url(${icon.src})`);
    if (icon.plain) set.setProperty('background-color', 'currentColor');
  }
  function extMark(p: Pin) {
    const el = doc.createElement('m-ext-icon');
    el.setAttribute('aria-hidden', 'true');
    el.dataset.ext = p.id;
    el.dataset.letter = Array.from(p.name)[0]?.toUpperCase() ?? '';
    drawExt(el);
    if (!iconsAsked.has(p.id)) {
      iconsAsked.add(p.id);
      if (toAsk.push(p.id) === 1) queueMicrotask(askIcons); // (all the ones drawn now in one request)
    }
    return el;
  }
  const toAsk: string[] = [];
  function askIcons() {
    const ids = toAsk.splice(0);
    if (rt.destroyed) return;
    void Promise.resolve(rt.send('extensionIcons', { ids })).catch(() => null).then((found: any) => {
      if (rt.destroyed) return;
      for (const id of ids) {
        const icon = found && typeof found === 'object' ? found[id] : null;
        extIcons.set(id, typeof icon?.src === 'string' && icon.src.length <= 200_000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(icon.src)
          ? { src: icon.src, plain: icon.plain === true } : null);
      }
      for (const el of [bar, panel, ...[...faces.values()].map((f) => f.el)]) for (const mark of el?.querySelectorAll<HTMLElement>('m-ext-icon') ?? []) if (ids.includes(mark.dataset.ext!)) drawExt(mark);
    });
  }
  const offTint = host.toolbarTints?.onChange((id, url) => {
    warnings.said(id);
    if (id === tintTab?.id && url === tintTab.url) paintTint();
    for (const f of faces.values()) if (f.tab === id && f.url === url) paintFace(f.el, id, url);
  });
  function paintFace(el: HTMLElement, id: number | null, url: string) {
    const color = id == null ? null : warned(id) ?? host.toolbarTints?.get(id, url, false) ?? empty(id, url);
    el.style.setProperty('--m-tab-color', color ?? '');
    el.style.setProperty('--m-tab-ink', color ? toolbarInk(color, strongInk()) : '');
  }

  // The split shown in Margin's own window, its panes' rooms and its focused pane; null: none.
  function splitBars(vm: ViewModel) {
    const h = host as typeof host & { pageHosted?: boolean };
    const split = vm.split;
    if (!h.appWindow || !h.pageHosted || !split || vm.window.pageOutside || split.panes.length < 2) return null;
    const tree: SplitNode = split.tree ?? { axis: split.axis, kids: split.panes.map((p) => String(p.id)), ratios: split.panes.map((p) => p.ratio) };
    const byId = new Map(split.panes.map((p) => [String(p.id), p]));
    // (The toolbar on, every stacked pane has a band above it for its bar, a Safari pane's or an app's, whether or not
    // Safari's windows have their toolbar: split.ts `banded`.)
    const rooms = paneRooms(tree, (id) => byId.has(id));
    return { split, rooms, focused: split.panes.find((p) => p.active) ?? null };
  }
  // The strip Margin draws along a top pane over Safari's toolbar (host-app.ts `withStrip`: the covered route's): its height.
  const stripOf = (id: string) => {
    const b = (host as typeof host & { hostChrome?: Record<string, { bar?: number | null }> }).hostChrome?.[id]?.bar;
    return typeof b === 'number' && Number.isFinite(b) && b > 0 ? b : 0;
  };
  // Whether a pane has room for a toolbar of its own (the toolbar on: its room kept above the page area's top panes).
  const roomy = (bars: NonNullable<ReturnType<typeof splitBars>>, id: string) => {
    const room = bars.rooms.get(id);
    return room === 'top' || room === 'band';
  };
  let previous: unknown[] = [], generation = 0;
  // A split's panes each with a toolbar (the focused pane has the live one): set by `beforeLayout`, laid out after the
  // split's panes are drawn (`afterRender`). The other panes' bars (`m-face`) by pane id; a press on one waiting for its
  // pane to be the focused one (its tab in front) before it's done.
  let paneMode = false;
  const faces = new Map<string, { el: HTMLElement, key: string, tab: number | null, url: string }>();
  // Each pane with a bar's card round its bar and page (`m-pane-card`, by pane id).
  const cards = new Map<string, HTMLElement>();
  let pendingPress: { tab: string, key: string, at: number } | null = null;
  let liveKeys: Keys = new Map(); // the live bar's own, for a press on another pane's
  let lastVm: ViewModel | null = null;
  let watcher: ResizeObserver | null = null, watched: Element[] = [];
  let sideWatcher: ResizeObserver | null = null, sideRoom = true;
  // State pushes often repeat the same values in new arrays. Skip rebuilding controls, parsing
  // addresses or serializing the user's site list during gestures and unrelated tab updates.
  const same = (a: unknown, b: unknown) => a === b || (Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((v, i) => v === b[i]));
  // The browser's control asked for now, till it's answered (`pageTool`; one at a time).
  let pending: { key: string, done: Promise<unknown> } | null = null;

  // The panel open now: whose page, which of the two, its button's name in the bar, and where it stands. What's changed in it
  // (a pin, Developer Mode, Picture in Picture) comes back as a new state, which draws the bar anew: the panel stays, its
  // contents drawn again with the change, in the same place and as unfolded, scrolled and sorted as it was, the row pressed
  // still under the pointer: a second press takes back the first (Back, Forward and Reload, for a page in Developer Mode,
  // are there from the panel's opening or not at all: added over the rows, they put Site Settings under it).
  type Open = { popup: HTMLElement, tab: number, url: string, extensions: boolean, tool: string,
    rect: DOMRect | null, left: number, up: boolean, shift: number, navigation: boolean, more: boolean, pressed: string | null, found: { items: Pin[], bare: boolean } | null, order: string[] };
  let open: Open | null = null;
  // (Unpin is the same button as Pin, pressed again.)
  const nameOf = (el: Element | null | undefined) => el?.getAttribute('aria-label')?.replace(/^Unpin /, 'Pin ') ?? null;

  function close() {
    if (!panel) return;
    panel.remove();
    panel = open = null;
    anchor?.setAttribute('aria-expanded', 'false');
    anchor = null;
    rt.panelChanged();
  }
  rt.listen(rt.container, 'pointerdown', (e: PointerEvent) => {
    if (panel && !panel.contains(e.target as Node) && (!anchor || !e.composedPath().includes(anchor))) close();
  }, true);
  rt.listen(rt.win, 'blur', close);
  rt.listen(rt.win, 'resize', close);
  rt.listen(rt.container, 'keydown', (e: KeyboardEvent) => {
    if (!panel) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      anchor?.focus({ preventScroll: true });
      close();
    } else if (['ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) {
      e.preventDefault();
      const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button:enabled:not([hidden])')];
      const at = buttons.indexOf(rt.container.activeElement as HTMLButtonElement);
      const step = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    }
  }, true);

  function webPage(vm: ViewModel) {
    return vm.tab && !vm.localAddress && !vm.window.pageOutside && /^https?:\/\//i.test(vm.tab.url)
      && (host.pageState === 'shown' || host.pageState === 'loading');
  }

  function wantsBar(vm: ViewModel) {
    if (vm.window.pageOutside) return false;
    const settings = rt.state?.settings;
    if (vm.window.toolbar === 'page') return true;
    if (privately) return false;
    if ((vm.split?.panes.length ?? 0) > 1) return false; // (as `dev` there)
    if (!Array.isArray(settings?.developerSites) || !settings.developerSites.length || !vm.tab || !webPage(vm)) return false;
    try { return settings.developerSites.includes(new URL(vm.tab.url).hostname); } catch { return false; }
  }

  function hold() {
    if (!slot || slot.inert) return;
    close();
    generation++;
    slot.inert = true;
  }

  // `m-bar-away` on the theme's root: the sidebar is docked and the theme's own bar isn't over the page, hidden or with a
  // developer site's in its place. The theme draws what was in it in the sidebar, as while that's out over the page.
  function beforeLayout(vm: ViewModel, next?: Destination) {
    layBar(vm, next);
    const root = view.rootElement();
    root?.toggleAttribute('m-bar-away', vm.window.sidebar === 'open' && !vm.window.pageOutside && ownToolbar(rt.themeInfo, rt.state?.settings)
      && (vm.window.toolbar !== 'theme' || root.hasAttribute('m-page-toolbar')));
  }

  function layBar(vm: ViewModel, next?: Destination) {
    const page = view.pageEl, root = view.rootElement();
    if (!page || !root) return;
    if (vm.menu || vm.prompt || vm.palette.open || vm.picker || vm.preview || vm.editor) close();
    const tab = vm.tab, settings = rt.state?.settings;
    const web = tab && webPage(vm);
    const loading = host.pageState === 'loading' || !!tab?.loading;
    if (!next) {
      const silent = (id: number, url: string) => host.toolbarTints?.get(id, url) == null;
      const pages = web ? [{ id: tab.id, url: tab.url, loading: !!tab.loading, silent: silent(tab.id, tab.url) }] : [];
      for (const { tabId: id, url } of vm.split?.panes ?? []) {
        if (typeof id === 'number' && id !== tab?.id && /^https?:/i.test(url)) pages.push({ id, url, loading: loads(id), silent: silent(id, url) });
      }
      warnings.show(wantsBar(vm) && !privately ? pages : []);
    }
    historyTab = web ? { id: tab.id, url: tab.url, loading } : null;
    const paneId = vm.split && vm.split.panes.length > 1 ? vm.split.panes.find((p) => p.active)?.tabId ?? null : null;
    const addsSplit = host.platform.features?.newSplit === true && paneId == null && !!tab && (!vm.localAddress || vm.localAddress.startsWith('app://'));
    const compact = arcadiaBuilt(next?.theme.id ?? rt.themeInfo.id);
    const shown = next?.space ?? vm.space;
    const space = rt.state?.spaces?.[shown.index];
    lastSpace = shown.index;
    const browser = tab ? browserOf(tab.id) : DEFAULT_BROWSER, tabbed = !!browserNamed(browser)?.tabbed, its = browserNamed(browser)?.name ?? 'your browser';
    // (A pin belongs to its profile. Chrome's and Edge's by their browser too: with none chosen, each has one of its own.)
    const profile = profileOf(browser, space);
    // (A split with the toolbar on: the focused pane's own bar, where its pane has room for one. Off: the sidebar's.)
    const over = vm.window.toolbar === 'page', bars = over ? splitBars(vm) : null;
    paneMode = !!bars?.focused && roomy(bars, String(bars.focused.id));
    // (Nothing of Margin's over a private window: its address is its browser's own.)
    const persistent = over && !vm.window.pageOutside && !vm.space.privates.some((p) => p.active);
    const localTitle = vm.localAddress || tab?.host || host.pageOpening || 'New Tab';
    const key = web ? [compact, tab.id, tab.url, browser, profile, shown.color, vm.window.side, vm.window.pinnedOpen, host.pageState, host.systemDark, strongInk(),
      vm.window.toolbar, paneMode, paneId, addsSplit, settings?.developerSites, settings?.toolbarPins, settings?.autoPip] : persistent
      ? ['local', compact, vm.window.side, vm.window.pinnedOpen, host.systemDark, vm.localAddress, localTitle, paneMode, paneId, addsSplit] : [];
    if (next) key.push(next.theme, shown.id, shown.color, next.appearance, next.palette?.['--m-bg'], next.palette?.['--m-fg'], settings?.instantHighlights);
    if (privately) paintPrivate(vm);
    if (!slot?.inert && key.length === previous.length && key.every((v, i) => same(v, previous[i])) && (!bar || bar.isConnected)) {
      if (tintTab && tintTab.loading !== loading) { tintTab.loading = loading; paintTint(); paintStop(bar, tintTab.id, loading); }
      return;
    }
    // (Only what the panel itself changes, the key's last three: it stays.)
    const stays = panel && open && !next && web && open.tab === tab.id && open.url === tab.url && !slot?.inert && key.length === previous.length
      && key.every((v, i) => same(v, previous[i]) || i >= key.length - 3) ? open : null;
    previous = key;
    if (stays) panel = anchor = open = null;
    else close();
    slot?.remove();
    slot = null;
    bar = null;
    tintTab = null;
    liveKeys = new Map();
    const token = ++generation;
    root.removeAttribute('m-page-toolbar');
    root.removeAttribute('m-site-tools');
    if (!web && !persistent) return;

    const marks = next ? next.theme.marks : rt.themeInfo.marks;
    const help = (el: HTMLElement, label: string) => {
      if (next) el.title = label;
      else view.help(el, label);
    };
    const tools_ = kit(marks, compact, help), { button, glyph: iconOnly } = tools_;

    const showBar = (dev: boolean, leading: HTMLElement[], middle: HTMLElement[], trailing: HTMLElement[]) => {
      root.setAttribute('m-page-toolbar', compact && !dev ? 'compact' : '');
      bar = doc.createElement('m-page-toolbar');
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Page toolbar');
      if (dev) {
        bar.setAttribute('m-developer', '');
        if (compact) bar.style.setProperty('--m-space-ink', toolbarInk((next?.space ?? vm.space).color, strongInk()));
      } else {
        if (typeof host.systemDark === 'boolean') bar.setAttribute('m-system', dark() ? 'dark' : 'light');
        // (Over an app: light or dark as the app under it is, the system's, not the Space's.)
        bar.toggleAttribute('m-app', !!vm.localAddress?.startsWith('app://'));
        paintTint();
      }
      // Keep the theme's pin control in its header, including while the sidebar
      // is tucked away. Themes without one still get a way to pin the sidebar.
      const toggle = root.querySelector('.margin-sidebar .top .keep-open, .sidebar .toolbar .side-toggle, .sidebar .toolbar .sidebar-toggle, .m-toolbar-toggle');
      if (!next && (!toggle || view.actionOf(toggle)?.name !== 'sidebar.toggle')) {
        const side = button('Toggle sidebar', 'sidebar', () => rt.dispatch('sidebar.toggle', undefined, 'behavior'));
        side.setAttribute('aria-pressed', String(vm.window.pinnedOpen));
        if (vm.window.side === 'left') leading.unshift(side);
        else trailing.push(side);
      }
      if (compact && !dev) {
        for (const group of [leading, middle, trailing]) {
          const row = doc.createElement('div');
          row.append(...group);
          bar.append(row);
        }
      } else bar.append(...leading, ...middle, ...trailing);
      if (tintTab) paintStop(bar, tintTab.id, tintTab.loading);
      paintHistory();
      slot = next ? inDestination(bar, next, compact && !dev, settings?.instantHighlights === true) : bar;
      page.append(slot);
    };

    const dispatch = (name: string, arg?: number | string) => { close(); return rt.dispatch(name, arg, 'behavior'); };
    // The bar's end, as Arc's: Add Split View, or in a split the pane's options and its close. Arcadia's own bar only.
    const ends = !compact ? [] : paneId != null ? [
      button('Split View Options', 'panes', (el) => { close(); paneMenu(el, paneId); }),
      button('Close Split Pane', 'close', () => dispatch('split.closePane', paneId)),
    ] : addsSplit ? [button('Add Split View', 'panes', () => dispatch('split.new'))] : [];
    let url: URL | null = null;
    if (web && tab) {
      try { url = new URL(tab.url); } catch { /* Show the generic search action. */ }
    }
    if (!url || !tab) {
      if (!persistent) return;
      // A launcher can still have the previous tab in the host snapshot.
      // Open searches in a new tab, keeping the app or Settings in place.
      const act: Act = (key, el) => {
        if (key === 'address') dispatch(vm.localAddress ? 'palette.open' : 'tab.new');
        else if (dispatch('tab.copyUrl')) markCopied(el);
      };
      const middle = localParts(tools_, act, vm.localAddress, localTitle, liveKeys);
      showBar(false, [], middle, ends);
      return;
    }
    url.username = url.password = '';
    const { id: tabId, url: currentUrl } = tab;
    const site = url.hostname;
    const sites = !privately && Array.isArray(settings?.developerSites) ? settings.developerSites : [];
    // (Its own bar is taller, and its page shorter for it: not in a split, where each pane the pointer came into would have
    // moved every window. The tools are in site controls there.)
    const developer = sites.includes(site), dev = developer && paneId == null;
    const above = over || dev;
    const { pins, others } = pinsOf(profile);
    // (Pressed in the panel, which stays and shows it changed.)
    const save = (patch: Record<string, unknown>, el: HTMLElement) => {
      if (open) open.pressed = nameOf(el);
      void rt.send('updateSettings', { patch });
    };
    const toggleDev = (el: HTMLElement) => {
      if (!developer && sites.length >= 500) return rt.showToast('Turn off Developer Mode for another site first.');
      save({ developerSites: developer ? sites.filter((s) => s !== site) : [...sites, site] }, el);
    };
    const togglePin = (p: Pin, el: HTMLElement) => {
      const next = pins.some((x) => x.id === p.id) ? pins.filter((x) => x.id !== p.id) : [...pins, p];
      const toolbarPins = [...others, ...next.map(({ name, id }) => JSON.stringify({ profile, name, id }))];
      if (toolbarPins.length > 500 || toolbarPins.some((s) => s.length > 500)) return rt.showToast('This extension can’t be pinned.');
      save({ toolbarPins }, el);
    };
    const asks = (action: string, id = '') => `${tabId} ${action} ${id}`;
    // (Something else under way: after it. `at`: Share's, whose menu hangs from that button.)
    function native(action: string, id?: string, at?: HTMLElement | null): Promise<unknown> {
      const key = asks(action, id);
      if (pending) return pending.key === key ? pending.done : pending.done.then(() => native(action, id, at));
      if (token !== generation || host.pageState !== 'shown') return Promise.resolve(false);
      const box = at?.getBoundingClientRect(), k = rt.scale?.() || 1;
      const done = Promise.resolve(rt.send('pageTool', { action, tabId, url: currentUrl, ...(id ? { id } : {}),
        ...(box ? { title: tab?.title ?? '', at: [box.left, box.top, box.width, box.height].map((n) => Math.round(n * k)) } : {}) }))
        .catch(() => false).finally(() => { pending = null; });
      pending = { key, done };
      return done;
    }
    async function perform(action: string, el?: HTMLElement | null, id?: string) {
      // The same press again, its answer still to come: that one does it.
      if (pending?.key === asks(action, id)) return;
      // (Seen as pressed till then. A button of the panel, which closes: the one the panel hangs from.)
      const button = el && !panel?.contains(el) ? el : anchor;
      button?.setAttribute('aria-busy', 'true');
      // (Something else under way, the panel's own reading of the extensions: after it.)
      if (pending) await pending.done;
      // Send first so the host can hand focus to the native window before
      // closing this panel would normally raise the page underneath it.
      const request = native(action, id, action === 'share' ? button : null);
      close();
      const ok = await request;
      button?.removeAttribute('aria-busy');
      if (rt.destroyed || token !== generation || ok === 'busy') return;
      if (ok === true) {
        if (action === 'screenshot') rt.showToast('Screenshot copied');
        if (action === 'text') rt.showToast('Text copied');
        if (action === 'settings' && tabbed) rt.showToast(`Choose Extensions in ${its} Settings`);
      } else rt.showToast(ok === 'no text' ? 'No text found on this page' : (!tabbed ? {
        inspector: `Couldn’t open ${its}’s developer tools.`,
        console: `Couldn’t open ${its}’s developer tools.`,
        permissions: `Couldn’t open ${its}’s settings for this site.`,
        settings: `Couldn’t open ${its}’s extensions page.`,
        extension: `This extension isn’t available in ${its} now.`,
      } as Record<string, string> : {
        inspector: `Enable web developer features in ${its} Settings › Advanced.`,
        console: `Enable web developer features in ${its} Settings › Advanced.`,
        permissions: ok === 'no toolbar' ? TOOLBAR_LATER : `Use ${its} Settings › Websites to manage permissions.`,
        settings: `Open ${its} Settings › Extensions to manage extensions.`,
        extension: ok === 'no toolbar' ? TOOLBAR_LATER : `This button is unavailable in ${its}’s current toolbar.`,
      } as Record<string, string>)[action] ?? FAILED[action] ?? 'Unavailable on this page', 4000);
    }
    const pinButton = (pin: Pin) => {
      const b = button(pin.name, null, (el) => void perform('extension', el, pin.id));
      b.append(extMark(pin));
      return b;
    };
    const camera = (el?: HTMLButtonElement) => void perform('screenshot', el);
    const share = (el: HTMLButtonElement) => void perform('share', el), text = (el: HTMLButtonElement) => void perform('text', el);
    const copy = (el?: HTMLButtonElement) => { if (dispatch('tab.copyUrl')) markCopied(el); };
    const navigate = (name: string) => { dispatch(name === 'reload' && stops(tabId) ? 'nav.stop' : 'nav.' + name); };
    const navigation = () => (['back', 'forward', 'reload'] as const).map(name =>
      button(name[0].toUpperCase() + name.slice(1), name, () =>
        navigate(name)));
    // (`was`: the panel that stays, drawn again.)
    const tools = (where: HTMLElement, extensions = false, was: Open | null = null) => {
      const again = !was && anchor === where;
      if (!was) close();
      if (again) return;
      // (Its button left out of a narrow bar: from the pane's own.)
      if (!where.offsetWidth) where = bar?.querySelector<HTMLElement>('[data-tool=panes]') ?? where;
      const popup = was?.popup ?? doc.createElement('m-site-panel');
      const active = was ? rt.container.activeElement : null;
      const held = was ? popup.contains(active) ? nameOf(active) : was.pressed : null, scrolled = popup.scrollTop;
      const spot = () => [...popup.querySelectorAll('button')].find((b) => was?.pressed && nameOf(b) === was.pressed)?.getBoundingClientRect().top;
      const at = spot();
      if (was) {
        popup.replaceChildren();
        popup.className = '';
      }
      const here: Open = was ?? { popup, tab: tabId, url: currentUrl, extensions, tool: where.dataset.tool ?? 'controls', rect: null, left: 0, up: false,
        shift: 0, navigation: dev, more: false, pressed: null, found: null, order: [] };
      open = here;
      panel = popup;
      anchor = where;
      where.setAttribute('aria-expanded', 'true');
      popup.setAttribute('role', 'dialog');
      const title = extensions ? 'Extensions' : 'Site controls';
      popup.setAttribute('aria-label', title);
      // Its parts by what they're for: one after another, or as the theme arranges them (ui/own-layout.ts).
      const own = (next ? next.theme : rt.theme)?.own;
      const head = ownBar(own, 'site-panel', doc, title, iconOnly('close'), () => { close(); where.focus(); });
      const parts: Record<'title' | 'actions' | 'navigation' | 'extensions' | 'settings' | 'foot' | 'more', HTMLElement[]> = { title: head ? [head] : [], actions: [], navigation: [], extensions: [], settings: [], foot: [], more: [] };
      let into = parts.actions;
      function heading(label: string) {
        const h = doc.createElement('strong');
        h.textContent = label;
        into.push(h);
      }
      function row(label: string, icon: ToolIcon, run: (el: HTMLButtonElement) => void) {
        const b = button(label, icon, run, label);
        into.push(b);
        return b;
      }
      // Keep commands available when a narrow toolbar hides its shortcuts.
      const visible = (selector: string) => !!bar?.querySelector<HTMLElement>(selector)?.offsetWidth;
      if (compact && !extensions) {
        popup.className = 'site-card';
        const actions = doc.createElement('section');
        actions.className = 'site-actions';
        const cameraHere = !visible('[data-tool=camera]');
        actions.append(
          button('Share', 'share', share),
          button('Site Boosts', 'boost', () => dispatch('boost.open')),
          cameraHere ? button('Copy screenshot', 'camera', camera) : button('Copy URL', 'copy', copy),
          button('Capture Text', 'scan', text),
        );
        into.push(actions);
        if (here.navigation) {
          const nav = doc.createElement('section');
          nav.className = 'site-actions';
          nav.append(...navigation());
          parts.navigation.push(nav);
        }

        // Saved, profile-scoped pins appear immediately. Only the management
        // view asks the browser to enumerate its toolbar.
        const manager = () => { close(); tools(where, true); };
        into = parts.extensions;
        heading('Extensions');
        const tiles = doc.createElement('section');
        tiles.className = 'site-tiles';
        for (const p of pins.slice(0, 7)) {
          const tile = pinButton(p);
          tile.className = 'site-pin';
          const cell = doc.createElement('div');
          const pin = button('Unpin ' + p.name, 'pin', (el) => togglePin(p, el));
          pin.setAttribute('aria-pressed', 'true');
          cell.append(tile, pin);
          tiles.append(cell);
        }
        const manage = button('Manage Extensions', 'add', manager, pins.length ? '' : 'Manage Extensions');
        if (!pins.length) manage.className = 'site-manage';
        tiles.append(manage);
        into.push(tiles);
        into = parts.settings;
        heading('Settings');
        function setting(label: string, icon: ToolIcon, title: string, detail: string, run: (el: HTMLElement) => void) {
          const b = button(label, icon, run, title);
          b.className = 'site-setting';
          const line = doc.createElement('small');
          line.textContent = detail;
          b.querySelector('span')!.append(line);
          b.setAttribute('aria-description', detail);
          into.push(b);
          return b;
        }
        setting('Site Settings in ' + its, 'permissions', 'Site Settings', 'Manage in ' + its, () => void perform('permissions'));
        setting('Developer Mode', 'developer', 'Developer Mode', developer ? 'On' : 'Off', toggleDev).setAttribute('aria-pressed', String(developer));
        // (One setting for every site, as Settings has it.)
        if (host.platform.features?.pip) {
          const on = rt.state?.settings?.autoPip !== false;
          setting('Auto Picture in Picture', 'pip', 'Auto Picture in Picture', on ? 'On for all sites' : 'Off for all sites', (el) => save({ autoPip: !on }, el)).setAttribute('aria-pressed', String(on));
        }
        if (developer && !visible('[data-tool=inspector]')) {
          row('Web Inspector', 'inspector', () => void perform('inspector'));
          row('JavaScript Console', 'console', () => void perform('console'));
        }
        const footer = doc.createElement('footer');
        const secure = url.protocol === 'https:';
        const status = doc.createElement('div');
        status.className = 'site-host';
        help(status, url.origin);
        status.append(iconOnly(secure ? 'lock' : 'warning'));
        const hostLabel = doc.createElement('span');
        hostLabel.dir = 'ltr';
        hostLabel.textContent = secure ? 'HTTPS' : 'HTTP · ' + url.host;
        hostLabel.setAttribute('aria-label', url.origin);
        status.append(hostLabel);
        const unfold = (on: boolean) => {
          here.more = on;
          more.setAttribute('aria-expanded', String(on));
          help(more, on ? 'Fewer site actions' : 'More site actions');
          origin.hidden = !on;
          for (const item of additional) item.hidden = !on;
        };
        const more = button('More site actions', 'more', () => {
          unfold(!here.more);
          place();
          if (here.more) additional[0]?.focus();
          else more.focus({ preventScroll: true });
          rt.panelChanged();
        });
        footer.append(status, more);
        const origin = doc.createElement('small');
        origin.className = 'site-origin';
        origin.dir = 'ltr';
        origin.textContent = url.origin;
        origin.hidden = true;
        parts.foot.push(footer, origin);
        const additional = into = parts.more;
        if (cameraHere) row('Copy URL', 'copy', copy);
        row('Copy Markdown link', 'markdown', () => dispatch('tab.markdown', tabId));
        row('New Easel from Tab', 'easel', () => dispatch('tab.easel', tabId));
        // (The panel closes: the bar it hangs from goes or comes.)
        if (!dev) row(toolbarTitle(rt.toolbarShown()), 'top', () => dispatch('toolbar.toggle'));
        unfold(here.more);
      } else if (!extensions) {
        heading(url.host);
        const more = () => into.push(doc.createElement('hr'));
        row('Site Boosts', 'boost', () => dispatch('boost.open'));
        row('Site Settings in ' + its, 'permissions', () => void perform('permissions'));
        row('Developer Mode', 'developer', toggleDev).setAttribute('aria-pressed', String(developer));
        if (developer && !visible('[data-tool=inspector]')) {
          row('Web Inspector', 'inspector', () => void perform('inspector'));
          row('JavaScript Console', 'console', () => void perform('console'));
        }
        if (!visible('[data-tool=camera]')) {
          more();
          row('Copy URL', 'copy', copy);
          row('Copy screenshot', 'camera', camera);
        }
        row('Capture Text', 'scan', text);
        row('Share…', 'share', share);
        if (!visible('[data-tool=extensions]')) row('Extensions…', 'extensions', () => { close(); tools(where, true); });
        if (!dev) {
          more();
          row(toolbarTitle(rt.toolbarShown()), 'top', () => dispatch('toolbar.toggle'));
        }
      } else {
        into = parts.extensions;
        heading(its + ' extensions');
        row(tabbed ? `${its} Settings…` : `Manage in ${its}…`, 'extensions', () => void perform('settings'));
        const list = doc.createElement('div');
        into.push(list);
        function show(items: Pin[] | null, bare = false) {
          list.replaceChildren();
          // (The pinned first as it opens. A pin pressed leaves its row where it is: the pointer's still on it.)
          const rank = (p: Pin) => (here.order.indexOf(p.id) + 1) || Infinity;
          const all = [...pins, ...(items ?? []).filter((p) => !pins.some((x) => x.id === p.id))].sort((a, b) => rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0);
          here.order = all.map((p) => p.id);
          for (const p of all) {
            const line = doc.createElement('div');
            const pinned = pins.some((x) => x.id === p.id);
            const open = button(p.name, null, () => void perform('extension', null, p.id), p.name);
            open.prepend(extMark(p));
            // (Not readable: the browser's own menu opens for it, to pick from.)
            open.disabled = !(bare && !tabbed) && !items?.some((x) => x.id === p.id);
            const pin = button((pinned ? 'Unpin ' : 'Pin ') + p.name, 'pin', (el) => togglePin(p, el));
            pin.setAttribute('aria-pressed', String(pinned));
            line.append(open, pin);
            list.append(line);
          }
          const note = doc.createElement('small');
          const room = above ? PINS_SHOWN : SIDE_PINS_SHOWN;
          const pinNote = pins.length <= room ? 'Pin a button to this profile’s toolbar.'
            : above ? 'The first four pinned show in the toolbar, the rest here.' : 'The first two pinned show in the sidebar where there’s room, the rest here.';
          note.textContent = !tabbed ? items == null ? `Checking ${its}’s extensions…` : bare
            ? `Margin couldn’t read which extensions are on. Choose Manage in ${its}… to see them.` : items.length
            ? pinNote : 'No extensions with a button are on in this profile.'
            : items == null ? `Checking ${its}’s toolbar…` : bare
            ? `Margin couldn’t read which extensions are on. Check ${its} Settings › Extensions.` : items.length
            ? pinNote : `No extension buttons available. Check ${its} Settings › Extensions and ${its}’s toolbar.`;
          list.append(note);
        }
        show(here.found?.items ?? null, here.found?.bare);
        // (Asked once as it opens, not at each pin.)
        if (!here.found) void native('extensions').then((result) => {
          if (panel !== popup || token !== generation) return;
          here.found = { items: Array.isArray(result) ? result.filter(validPin) : [], bare: result === 'no toolbar' || result === 'unread' || result === 'busy' };
          show(here.found.items, here.found.bare);
          place();
          rt.panelChanged();
        });
      }
      popup.append(...arranged(own, 'site-panel', doc, parts));
      if (!was) root.append(popup);
      paintHistory();
      function place() {
        const first = !here.rect, at = where.getBoundingClientRect(), rect = here.rect ??= at;
        const k = rt.scale?.() || 1;
        const width = rt.win.innerWidth * k, height = rt.win.innerHeight * k;
        const pill = where.closest('.address-bar');
        const center = (rect.left + rect.width / 2) * k;
        const bounds = compact ? where.closest('m-page-toolbar')?.getBoundingClientRect() : null;
        const from = bounds ? Math.min(bounds.right * k, center + 54) - popup.offsetWidth
          : (compact ? pill?.getBoundingClientRect().left ?? rect.left : rect.left) * k;
        const left = here.left = first ? Math.max(6, Math.min(from, width - popup.offsetWidth - 6)) : here.left;
        // Keep the anchor in place as extra commands or a long list of
        // extensions appear. In short windows the list scrolls instead.
        // (Over its button where a theme has the address low in the window.)
        const gap = compact ? 12 : 5;
        const below = Math.floor(height - rect.bottom * k - gap - 6), over = Math.floor(rect.top * k - gap - 6);
        // (Decided as it opens, by the height it asks for, an extensions list still to be read counted as a long one: it never
        // jumps to the other side.)
        if (first) here.up = over > below && below < Math.max(popup.scrollHeight, extensions ? 360 : 180);
        const up = here.up;
        if (compact) popup.style.maxHeight = Math.max(below, over) >= 180 ? (up ? over : below) + 'px' : '';
        const top = Math.max(6, Math.min((up ? rect.top * k - gap - popup.offsetHeight : rect.bottom * k + gap) + here.shift, height - popup.offsetHeight - 6));
        popup.style.left = Math.round(left) + 'px';
        popup.style.top = Math.round(top) + 'px';
        popup.style.setProperty('--tip', Math.round(center - left) + 'px');
        popup.toggleAttribute('m-pointed', compact && Math.abs(at.left - rect.left) < 1 && Math.abs(at.top - rect.top) < 1 && top >= rect.bottom * k + 9 && popup.scrollHeight <= popup.clientHeight);
      }
      place();
      const buttons = [...popup.querySelectorAll<HTMLButtonElement>('button:enabled:not(.own-bar>*)')];
      (was && buttons.find((b) => nameOf(b) === held) || buttons.find((b) => !b.hidden))?.focus({ preventScroll: true });
      popup.scrollTop = scrolled;
      // (Rows come under the one pressed, in a panel over its button: that one stays, the panel's end moves.)
      const now = spot();
      if (at != null && now != null && Math.abs(at - now) >= 1) {
        here.shift += (at - now) * (rt.scale?.() || 1);
        place();
      }
      rt.panelChanged();
    };
    // The panel that stays, under its button in the bar as it is now; the bar gone, so is the panel.
    const stay = () => {
      if (!stays) return;
      const to = bar?.querySelector<HTMLElement>(`[data-tool="${stays.tool}"]`) ?? bar?.querySelector<HTMLElement>('[data-tool=controls]');
      if (to) return tools(to, stays.extensions, stays);
      stays.popup.remove();
      rt.panelChanged();
    };

    if (privately && !above) return;
    const siteButton = opensPanel(button('Site controls', 'controls', (b) => tools(b)));
    if (!above) {
      const address = root.querySelector('.address, .m-toolbar-address');
      if (!address || view.actionAt(address)?.name !== 'palette.open') return stay();
      let wrapper = address.closest('.address-bar, m-site-row');
      if (!wrapper) {
        wrapper = doc.createElement('m-site-row');
        address.before(wrapper);
        wrapper.append(address);
      }
      root.setAttribute('m-site-tools', '');
      bar = doc.createElement('m-site-tools');
      const tools = bar, row = wrapper as HTMLElement, side = pins.slice(0, SIDE_PINS_SHOWN).map((pin) => pinButton(pin));
      const RO = side.length && ownToolbar(rt.themeInfo, rt.state?.settings) ? (rt.win as typeof rt.win & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver : null;
      if (!RO) sideRoom = true;
      tools.append(...(sideRoom ? side : []), siteButton);
      slot = tools;
      row.append(slot);
      sideWatcher?.disconnect();
      if (RO) {
        // (Before the frame is painted. As it was meanwhile, the row's width being its place's, never what's in it.)
        sideWatcher = new RO(() => {
          if (rt.destroyed || !row.offsetWidth || sideRoom === row.offsetWidth >= SIDE_PINS_ROOM) return;
          sideRoom = !sideRoom;
          if (sideRoom) tools.prepend(...side); else for (const pin of side) pin.remove();
        });
        sideWatcher.observe(row, { box: 'border-box' });
      }
      return stay();
    }
    if (!dev) tintTab = { id: tabId, url: currentUrl, loading };
    const act: Act = (key, el) => {
      if (key.startsWith('ext:')) void perform('extension', el, key.slice(4));
      else if (key === 'back' || key === 'forward' || key === 'reload') navigate(key);
      else if (key === 'controls' || key === 'extensions') tools(el, key === 'extensions');
      else if (key === 'address') { close(); rt.openAddress(tab); }
      else if (key === 'copy') copy(el);
      else if (key === 'camera') camera(el);
      else void perform(key, el);
    };
    showBar(dev, ...pageParts(tools_, act, { url, compact, dev, pins, ends }, liveKeys));
    stay();
  }

  // ---- what a toolbar holds -----------------------------------------------------------------------------------------

  // A browser's profile a pin belongs to, and the pins saved for one (`others`: the rest, kept as they are).
  function profileOf(browser: string, space: { profile?: string | null, browser?: string | null } | undefined) {
    return browserNamed(browser)?.tabbed ? space?.profile || host.platform.features?.profileNames?.fallback?.[browser] || ''
      : `${browser}:${(space?.browser || DEFAULT_BROWSER) === browser ? space?.profile || '' : ''}`;
  }
  function pinsOf(profile: string) {
    const saved = privately ? null : rt.state?.settings?.toolbarPins, pins: Pin[] = [], others: string[] = [];
    for (const entry of Array.isArray(saved) ? saved : []) {
      try {
        const p = JSON.parse(entry);
        if (validPin(p) && p.profile === profile) pins.push(p);
        else if (validPin(p)) others.push(entry);
      } catch { /* Ignore a damaged preference. */ }
    }
    return { pins, others };
  }

  function kit(marks: LoadedTheme['marks'], compact: boolean, help: Kit['help']): Kit {
    const glyph = (icon: ToolIcon) => {
      const own = drawMark(doc, marks, 'tool', icon);
      if (own) {
        // (Its checkmark in the link's place once it's copied.)
        if (icon === 'copy') own.append(...drawMark(doc, marks, 'tool', 'check')?.childNodes ?? []);
        return own;
      }
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const outline = !compact && paths[icon];
      if (outline) path.setAttribute('d', outline);
      else drawGlyph(path, toolGlyphs[icon]);
      svg.append(path);
      // (The checkmark a theme can draw in the link's place once it's copied, `m-copied`; unseen without one.)
      if (icon === 'copy') {
        const check = doc.createElementNS(ns, 'path');
        check.setAttribute('d', 'M6 13.1 9.6 18 18 6');
        check.setAttribute('pathLength', '1');
        check.setAttribute('opacity', '0');
        svg.append(check);
      }
      return svg;
    };
    const button: Make = (label, icon, run, text = '') => {
      const el = doc.createElement('button');
      el.type = 'button';
      // (Words of its own say what it is: a hint would say them again, over the next row.)
      if (!text) help(el, label);
      el.setAttribute('aria-label', label);
      if (icon) {
        el.append(glyph(icon));
        el.dataset.tool = icon;
      }
      if (text) {
        const span = doc.createElement('span');
        span.textContent = text;
        el.append(span);
      }
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.isTrusted && el.isConnected && !rt.destroyed) run(el);
      });
      return el;
    };
    return { glyph, help, button };
  }
  function opensPanel(b: HTMLButtonElement) {
    b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-expanded', 'false');
    return b;
  }

  // A page's: what stands at the bar's start, in its middle and at its end.
  function pageParts(k: Kit, act: Act, { url, compact, dev, pins, ends }: { url: URL, compact: boolean, dev: boolean, pins: Pin[], ends: HTMLElement[] }, keys: Keys): [HTMLElement[], HTMLElement[], HTMLElement[]] {
    const put = (key: string, label: string, icon: ToolIcon | null, text?: string) => {
      const b = k.button(label, icon, (el) => act(key, el), text);
      keys.set(key, () => act(key, b));
      return b;
    };
    const scheme = compact && dev ? (url.protocol === 'https:' ? 'lock' : 'warning') : null;
    const display = compact && !dev ? url.host : url.href;
    // Only shorten a leading host label. Keep domains like www.com intact.
    const shown = !dev && /^www\.[^.]+\.[^.]/.test(url.hostname) ? display.replace('www.', '') : display;
    const address = put('address', 'Search or enter address', scheme, shown);
    k.help(address, url.href);
    address.dir = 'ltr';
    address.className = 'm-tool-url';
    const nav = compact && dev ? [] : (['back', 'forward', 'reload'] as const).map((n) => put(n, n[0].toUpperCase() + n.slice(1), n));
    const link = put('copy', 'Copy URL', 'copy');
    const stop = compact && !dev ? k.glyph('stop') : null;
    if (stop) {
      stop.classList.add('m-tool-stop');
      nav[2].append(stop);
      endShown(address);
    }
    if (privately) return compact ? [nav, [link, address], ends] : [nav, [address], [link]];
    const site = opensPanel(put('controls', 'Site controls', 'controls'));
    const pinned = pins.slice(0, PINS_SHOWN).map((p) => {
      const b = put('ext:' + p.id, p.name, null);
      b.append(extMark(p));
      return b;
    });
    if (compact && !dev) {
      // (More pinned than there's room for: all of them, a press away. The other bars have that button always.)
      const more = pins.length - PINS_SHOWN;
      if (more > 0) pinned.push(opensPanel(put('extensions', `${more} more ${more === 1 ? 'extension' : 'extensions'}`, 'extensions')));
      return [nav, [link, address], [...pinned, site, ...ends]];
    }
    const actions: HTMLElement[] = [link];
    if (dev) actions.push(put('inspector', 'Web Inspector', 'inspector'));
    const screenshot = put('camera', 'Copy screenshot', 'camera');
    if (compact) actions.push(screenshot);
    if (dev) actions.push(put('console', 'JavaScript Console', 'console'));
    if (!compact) actions.push(screenshot);
    const extensions = opensPanel(put('extensions', 'Extensions', 'extensions'));
    actions.push(...(compact ? [extensions, ...pinned] : [...pinned, extensions]));
    if (compact) actions.push(site, ...ends);
    return [compact ? [] : [...nav, site], [address], actions];
  }
  // An app's, or a page of Margin's own: its address (none: `title`) in the middle.
  function localParts(k: Kit, act: Act, address: string, title: string, keys: Keys): HTMLElement[] {
    title = localTitleOf(address) || title;
    const label = k.button('Search or enter address', null, (el) => act('address', el), title);
    keys.set('address', () => act('address', label));
    label.className = 'm-tool-url m-tool-title';
    label.dir = 'ltr';
    k.help(label, title + ' — Search or enter address');
    if (!address) return [label];
    const link = k.button('Copy URL', 'copy', (el) => act('copy', el));
    keys.set('copy', () => act('copy', link));
    return [link, label];
  }

  // A pane's Split View Options, under its button.
  // (Its bar too narrow for the site controls' button: they open from here.)
  function paneMenu(el: HTMLElement, tabId: string | number) {
    const r = el.getBoundingClientRect();
    const site = el.closest('m-page-toolbar')?.querySelector<HTMLElement>('[data-tool=controls]');
    rt.behaviors.menus.open({ kind: 'pane', id: tabId, controls: !!site && !site.offsetWidth }, { x: r.left, y: r.bottom + 4 }, { button: el,
      // (Its bar is drawn anew with its page's title: the same button there. The pane in front has the page's own bar.)
      again: () => {
        const pane = lastVm?.split?.panes.find((p) => String(p.tabId) === String(tabId));
        return (pane && faces.get(String(pane.id))?.el || bar)?.querySelector<HTMLElement>('[data-tool=panes]') ?? null;
      } });
  }
  /** The site controls of a split's pane, from its menu: at once for the pane with the keys, another's once it has them. */
  function controls(tabId: string | number) {
    if (!paneMode || !lastVm?.split?.panes.some((p) => p.tabId === tabId)) return false;
    pendingPress = { tab: String(tabId), key: 'controls', at: Date.now() };
    if (lastVm.tab && String(lastVm.tab.id) === String(tabId)) afterRender(lastVm);
    else rt.dispatch('split.focus', tabId, 'behavior');
    return true;
  }

  // ---- a split's panes' bars ----------------------------------------------------------------------------------------

  const px = (v: number) => `${Math.round(v * 2) / 2}px`;
  const PLACED = ['left', 'top', 'width', 'height', 'right', '--m-tools-height'];

  // Each pane's look as its theme draws it on the pane's own box (its box-shadow and border-radius: edge, ring, shadow),
  // copied onto its card. Read with the pane's `m-tools-card` off, and only when what it hangs on changed (`lookKey`:
  // the theme, the pane's own attributes (m-focused), the theme root's (its class, data-sidebar, m-appearance, the
  // space's colour and a slide's blend in its style, m-space-blend-*), the system's light or dark), never once a frame
  // while a divider's dragged. A change made with no render (the system's appearance, a space's slide) restyles the
  // cards at once (`restyleCards`: the theme root's attributes watched, and prefers-color-scheme).
  const looks = new Map<string, { shadow: string, radius: string }>();
  let lookRoot: Element | null = null, lookWatch: MutationObserver | null = null;
  let darkQuery: MediaQueryList | null = null;
  const lookChanged = () => { if (cards.size) restyleCards(); };
  const dark = () => privately || (typeof host.systemDark === 'boolean' ? host.systemDark : !!rt.win.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const attrs = (el: Element, skip: (n: string) => boolean) =>
    el.getAttributeNames().filter((n) => !skip(n)).sort().map((n) => n + '=' + (n === 'style' ? (el.getAttribute(n) ?? '').replace(/--m-library-[\w-]+:[^;]*;?/g, '') : el.getAttribute(n)));
  function lookKey(el: HTMLElement, root: Element) {
    return JSON.stringify([rt.themeInfo.worn, dark(), attrs(el, (n) => n === 'style' || n === 'm-pane-id' || n.startsWith('m-tools')), attrs(root, () => false)]);
  }
  function lookOf(el: HTMLElement, root: Element) {
    const key = lookKey(el, root);
    let look = looks.get(key);
    if (!look) {
      const had = el.hasAttribute('m-tools-card');
      if (had) el.removeAttribute('m-tools-card');
      const cs = rt.win.getComputedStyle(el);
      look = { shadow: cs.boxShadow, radius: cs.borderRadius };
      if (had) el.setAttribute('m-tools-card', '');
      if (looks.size >= 64) looks.clear();
      looks.set(key, look);
    }
    return look;
  }
  function paintCard(c: HTMLElement, look: { shadow: string, radius: string }) {
    const st = c.style;
    if (st.getPropertyValue('border-radius') !== look.radius) st.setProperty('border-radius', look.radius);
    if (st.getPropertyValue('box-shadow') !== look.shadow) st.setProperty('box-shadow', look.shadow);
  }
  function restyleCards() {
    const page = view.pageEl as HTMLElement | null, root = view.rootElement();
    if (!page || !root || rt.destroyed) return;
    for (const [id, c] of cards) {
      const el = [...page.querySelectorAll<HTMLElement>('m-pane[m-pane-id]')].find((p) => p.getAttribute('m-pane-id') === id);
      if (el) paintCard(c, lookOf(el, root));
    }
  }
  function watchLooks(root: Element | null) {
    if (root === lookRoot) return;
    lookWatch?.disconnect();
    lookRoot = root;
    if (root) {
      const MO = (rt.win as typeof rt.win & { MutationObserver?: typeof MutationObserver }).MutationObserver;
      if (MO) {
        lookWatch ??= new MO(lookChanged);
        lookWatch.observe(root, { attributes: true });
      }
      if (!darkQuery && rt.win.matchMedia) {
        darkQuery = rt.win.matchMedia('(prefers-color-scheme: dark)');
        darkQuery.addEventListener?.('change', lookChanged);
      }
    }
  }

  function unplace() {
    for (const f of faces.values()) f.el.remove();
    faces.clear();
    for (const c of cards.values()) c.remove();
    cards.clear();
    watchLooks(null);
    const page = view.pageEl as HTMLElement | null;
    for (const p of page?.querySelectorAll<HTMLElement>('m-pane[m-tools]') ?? []) { p.removeAttribute('m-tools'); p.removeAttribute('m-tools-card'); p.style.removeProperty('--m-tools-above'); }
    for (const d of page?.querySelectorAll('m-divider[m-tools-over]') ?? []) d.removeAttribute('m-tools-over');
    if (slot?.hasAttribute('m-in-pane') || slot?.hasAttribute('m-pane-unplaced')) {
      slot.removeAttribute('m-in-pane');
      slot.removeAttribute('m-tools-for');
      slot.removeAttribute('m-pane-unplaced');
      for (const name of PLACED) slot.style.removeProperty(name);
    }
    watcher?.disconnect();
    watched = [];
  }

  // A pane's bar for a pane not focused: its page's controls as the live bar draws them, each press
  // focusing the pane first (`split.focus`), what was pressed done once it's the focused one (`pendingPress`).
  function faceOf(p: SplitPaneView, compact: boolean): HTMLElement {
    const el = doc.createElement('m-page-toolbar');
    el.setAttribute('m-face', '');
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', `Toolbar of ${p.title || p.host || 'this pane'}`);
    if (typeof host.systemDark === 'boolean') el.setAttribute('m-system', host.systemDark ? 'dark' : 'light');
    el.toggleAttribute('m-app', p.url.startsWith('app://'));
    const press = (key: string | null) => {
      close();
      pendingPress = key ? { tab: String(p.tabId), key, at: Date.now() } : null;
      rt.dispatch('split.focus', p.tabId, 'behavior');
    };
    // (A press on the bar itself, not a button: its pane focused, as a press on its page would.)
    el.addEventListener('click', (e) => {
      if (!e.isTrusted || !el.isConnected || rt.destroyed || (e.target as Element | null)?.closest?.('button')) return;
      e.stopPropagation();
      press(null);
    });
    const k = kit(rt.themeInfo.marks, compact, (b, label) => view.help(b, label));
    // (Its options and its close are this pane's own: done at once, the focus left where it is.)
    const ends = compact ? [
      k.button('Split View Options', 'panes', (b) => { close(); paneMenu(b, p.tabId); }),
      k.button('Close Split Pane', 'close', () => { close(); rt.dispatch('split.closePane', p.tabId, 'behavior'); }),
    ] : [];
    let url: URL | null = null;
    if (/^https?:\/\//i.test(p.url)) { try { url = new URL(p.url); } catch { /* Show the generic search action. */ } }
    if (url) url.username = url.password = '';
    const local = localAddressOf(rt.state?.apps, appOfItem(p), p.url);
    const rows = url ? pageParts(k, press, { url, compact, dev: false, pins: facePins(p), ends }, new Map())
      : [[], localParts(k, press, local, local || p.host || 'New Tab', new Map()), ends];
    if (compact) for (const group of rows) {
      const row = doc.createElement('div');
      row.append(...group);
      el.append(row);
    } else el.append(...rows.flat());
    return el;
  }
  const facePins = (p: SplitPaneView) => typeof p.tabId === 'number' ? pinsOf(profileOf(browserOf(p.tabId), rt.state?.spaces?.[lastSpace])).pins : [];

  // Each pane's bar laid over its pane's column (after the split's panes are drawn, and again as they're resized).
  function place(vm: ViewModel) {
    lastVm = vm;
    const page = view.pageEl as HTMLElement | null, root = view.rootElement();
    const bars = paneMode && page && slot && !slot.inert ? splitBars(vm) : null;
    if (!bars?.focused || !page || !root || !slot) { unplace(); return; }
    const pr = page.getBoundingClientRect();
    const k = page.offsetWidth > 0 ? pr.width / page.offsetWidth : 1;
    const gap = parseFloat(rt.win.getComputedStyle(page).getPropertyValue('--m-split-gap')) || SPLIT_GAP;
    const bands = [...page.querySelectorAll<HTMLElement>('m-divider[m-band]')];
    type Box = { el: HTMLElement, left: number, top: number, width: number, height: number, above: number, over: HTMLElement | null, bottom: number };
    const boxes = new Map<string, Box>();
    for (const el of page.querySelectorAll<HTMLElement>('m-pane[m-pane-id]')) {
      const id = el.getAttribute('m-pane-id')!;
      const room = bars.rooms.get(id);
      const r = el.getBoundingClientRect();
      const left = (r.left - pr.left) / k - page.clientLeft, top = (r.top - pr.top) / k - page.clientTop, width = r.width / k;
      if (room === 'top') {
        // (From the page area's top, the toolbar's room kept there, down past the strip.)
        const above = Math.max(0, top);
        const height = above + stripOf(id);
        if (height >= PANE_TOOLS_MIN) boxes.set(id, { el, left, top: top - above, width, height, above, over: null, bottom: top + r.height / k });
      } else if (room === 'band') {
        // (Over the band above it, a gap's width left at the band's top: the pane above's edge and the divider's grip.)
        const over = bands.find((d) => { const b = d.getBoundingClientRect(); return Math.abs(b.bottom - r.top) < 2 && b.right > r.left + 1 && b.left < r.right - 1; }) ?? null;
        const band = over ? over.getBoundingClientRect().height / k : SAFARI_TOOLBAR;
        const height = band - gap >= PANE_TOOLS_MIN ? band - gap : band;
        if (height >= PANE_TOOLS_MIN) boxes.set(id, { el, left, top: top - height, width, height, above: height, over, bottom: top + r.height / k });
      }
    }
    const marked = new Set<HTMLElement>(), overs = new Set<HTMLElement>(), carded = new Set<string>();
    // (Its card: the pane's own edge, ring and shadow, as its theme draws them on the pane's box (`lookOf`), drawn round
    // its bar and page together (`m-pane-card`), the pane's own taken off (`m-tools-card`).)
    watchLooks(root);
    const card = (id: string, b: Box) => {
      const look = lookOf(b.el, root);
      if (!b.el.hasAttribute('m-tools-card')) b.el.setAttribute('m-tools-card', '');
      let c = cards.get(id);
      if (!c || c.parentElement !== page) {
        c?.remove();
        c = doc.createElement('m-pane-card');
        c.setAttribute('m-tools-for', id);
        c.setAttribute('aria-hidden', 'true');
        cards.set(id, c);
        page.prepend(c);
      }
      const st = c.style;
      const set = (k: string, v: string) => { if (st.getPropertyValue(k) !== v) st.setProperty(k, v); };
      set('left', px(b.left));
      set('top', px(b.top));
      set('width', px(b.width));
      set('height', px(Math.max(b.height, b.bottom - b.top)));
      paintCard(c, look);
      carded.add(id);
    };
    const put = (bar: HTMLElement, b: Box, band: boolean) => {
      bar.setAttribute('m-in-pane', band ? 'band' : 'top');
      bar.setAttribute('m-tools-for', b.el.getAttribute('m-pane-id') ?? '');
      bar.style.left = px(b.left);
      bar.style.top = px(b.top);
      bar.style.width = px(b.width);
      bar.style.height = px(b.height);
      bar.style.right = 'auto';
      bar.style.setProperty('--m-tools-height', px(b.height));
      b.el.setAttribute('m-tools', '');
      b.el.style.setProperty('--m-tools-above', px(b.above));
      card(b.el.getAttribute('m-pane-id') ?? '', b);
      marked.add(b.el);
      if (b.over) overs.add(b.over);
    };
    const focusedId = String(bars.focused.id);
    const mine = boxes.get(focusedId);
    if (mine) {
      slot.removeAttribute('m-pane-unplaced');
      put(slot, mine, bars.rooms.get(focusedId) === 'band');
    } else {
      // (Its pane not drawn yet: the bar kept out of sight till it is, never across the page area's top.)
      slot.removeAttribute('m-in-pane');
      slot.removeAttribute('m-tools-for');
      slot.setAttribute('m-pane-unplaced', '');
    }
    const compact = root.getAttribute('m-page-toolbar') === 'compact';
    const wanted = new Set<string>();
    if (mine) {
      for (const p of bars.split.panes) {
        const id = String(p.id), b = boxes.get(id);
        if (id === focusedId || !b) continue;
        wanted.add(id);
        const tab = typeof p.tabId === 'number' ? p.tabId : null;
        const key = JSON.stringify([p.tabId, p.url, p.title, p.host, compact, host.systemDark, strongInk(), rt.themeInfo.worn, localAddressOf(rt.state?.apps, appOfItem(p), p.url), facePins(p)]);
        let f = faces.get(id);
        if (!f || f.key !== key || !f.el.isConnected || f.el.parentElement !== page) {
          f?.el.remove();
          f = { el: faceOf(p, compact), key, tab, url: p.url };
          faces.set(id, f);
          page.append(f.el);
          paintFace(f.el, tab, p.url);
          paintFaceHistory(f.el, tab, p.url);
        }
        if (f.el.hasAttribute('m-loading') !== loads(tab)) paintFaceHistory(f.el, tab, p.url);
        paintStop(f.el, tab, loads(tab));
        put(f.el, b, bars.rooms.get(id) === 'band');
      }
    }
    for (const [id, f] of faces) if (!wanted.has(id)) { f.el.remove(); faces.delete(id); }
    for (const p of page.querySelectorAll<HTMLElement>('m-pane[m-tools]')) if (!marked.has(p)) { p.removeAttribute('m-tools'); p.removeAttribute('m-tools-card'); p.style.removeProperty('--m-tools-above'); }
    for (const [id, c] of cards) if (!carded.has(id)) { c.remove(); cards.delete(id); }
    if (!cards.size) watchLooks(null);
    for (const d of page.querySelectorAll('m-divider[m-tools-over]')) if (!overs.has(d as HTMLElement)) d.removeAttribute('m-tools-over');
    for (const d of overs) if (!d.hasAttribute('m-tools-over')) d.setAttribute('m-tools-over', '');
    // (Followed as the panes and the page area are resized: a divider dragged, the sidebar's edge.)
    const RO = (rt.win as typeof rt.win & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    // (Only when what's watched changes: a new watch reports at once, and one asked from its own report loops.)
    const watch = [page, ...[...boxes.values()].map((b) => b.el)];
    if (RO && (watch.length !== watched.length || watch.some((el, i) => el !== watched[i]))) {
      watcher ??= new RO(() => { if (!rt.destroyed && lastVm) place(lastVm); });
      watcher.disconnect();
      for (const el of watch) watcher.observe(el);
      watched = watch;
    }
  }

  function afterRender(vm: ViewModel) {
    place(vm);
    paintHistory();
    // (A press on a pane's bar not focused: done once its pane is the focused one, or forgotten.)
    const press = pendingPress;
    if (!press) return;
    if (Date.now() - press.at > 3000) { pendingPress = null; return; }
    if (!vm.tab || String(vm.tab.id) !== press.tab || !paneMode) return;
    // (By the live bar's own button. Its page not there yet: as it comes.)
    const run = liveKeys.get(press.key);
    if (!run) return;
    pendingPress = null;
    rt.win.setTimeout(() => { if (!rt.destroyed) run(); }, 0);
  }

  return { beforeLayout, afterRender, wantsBar, hold, close, controls, busy: () => !!panel, hangsFrom: () => anchor, destroy() {
    offTint?.(); offHistory?.(); warnings.stop(); close(); unplace(); watcher = null; sideWatcher?.disconnect();
    lookWatch = null;
    darkQuery?.removeEventListener?.('change', lookChanged);
    darkQuery = null;
  } };
}
