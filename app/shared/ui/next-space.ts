// How a space's own theme comes in, in Margin.app's own window, where each space has one
// (decisions/2026-12-28-the-slide-then-the-theme.md). The space slides in in the theme on screen, as between two spaces of
// one theme (behaviors/swipe.ts); as it lands the whole window goes over into its own theme in one blend: its sidebar, its
// frame, and the page card moving to its new place, the app's window in it.
//
// Nothing is waited for: the window in that theme is drawn ahead, a still drawing (ui/runtime.ts `still`: the same runtime,
// no listeners, nothing asked of the app but its reads) in a layer over the page's own, made while nothing goes on and
// kept hidden, up to date and painted as the slide settles. What moves then is its opacity, the browser's to run, and one
// opening cut through both drawings at the card in between, whose place the app is told each frame, as for a drag of the
// sidebar's edge. Whole, it stays in front until the page itself has drawn that theme under it, then goes: the same
// picture, nothing seen (tests/theme/next-space.test.ts).
//
// The other ways in Settings (ui/space-transitions.ts) are the same with another way in: in a circle, at once, or whole
// under the app's picture of the theme before, which the app takes apart. With less motion asked for, a short fade.
//
// It turns back from wherever it is: another slide begun, another space shown, its space's theme changed.
import type { Geometry, Host } from './host.ts';
import type { LoadedTheme } from './theme-loader.ts';
import { cutOutAll, type PageBox } from './background.ts';
import type { UiState } from './view-model.ts';
import type { createRuntime } from './runtime.ts';
import { appearanceOf } from './background-look.ts';
import { baseSheet, baseSheetIn } from './render.ts';
import type { Scheme } from './scheme-css.ts';
import { ownPageOf, spaceFrontRow, spaceShowsSplit, type OwnPage } from './picks.ts';
import { spaceDark, spaceThemeId, spaceThemesOn } from './space-theme.ts';
import { wornId } from './theme-names.ts';
import { markHover } from './hover-marks.ts';
import { FADE_MS, REVEAL_MS, keptSize, mixArea, revealCircle, revealDuration, sameArea, type Cover } from './space-switch-motion.ts';

type Runtime = ReturnType<typeof createRuntime>;
type Box = Pick<PageBox, 'left' | 'top' | 'width' | 'height'>;
/** Margin.app's host as this needs it (host-app.ts). */
export type StillHost = Host & {
  holdLayout(on: boolean): void,
  reportLayout(geometry: Geometry, options?: { motion?: boolean }): void,
  /** The window kept in the light or dark it's in, whatever space is switched to (Margin.app's own window). Whether it is. */
  holdAppearance?(on: boolean): boolean,
};

/** The blend, long enough to be seen as one (at 300 it was gone before the eye had followed it, 2026-12-28), and one with less motion asked for. */
export const BLEND_MS = FADE_MS, LESS_MS = 150;
/** Its way back, from all the way in; from less, less. */
const BACK_MS = 200;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const CURVE = 'cubic-bezier(0.3333, 0, 0.6667, 1)'; // (that very curve; as a `linear()`, WebKit moves it itself: shared/space-swipe.ts `bezierOf`)
// The part of the card's way that its shadow takes to go, and to come.
const RIM = 0.4;
// The sidebar out over the page, from here on: nearly all under the next theme's by then, it goes. (Till the end, what of it is
// beside a narrower one stood there, then was gone at once, 2026-12-29.)
const PANEL = 0.7;
// A whole one whose theme never comes (refused, another chosen meanwhile) goes back by itself after this long.
const WHOLE_MAX_MS = 4000;
// A split's windows are laid out under a screen the app holds still: what began before would stand, then jump.
const SPLIT_MAX_MS = 450;
// An app's window where one of Margin's own pages is: that page stays until the window is there, at most this long.
const WINDOW_MAX_MS = 700;
// At most this many kept (the two spaces beside the one shown; and what's over the page), and none that nobody has needed
// for this long: made again as they're needed, or the pointer comes back.
const LAYERS = 2;
const KEPT_MS = 120_000;
const COOL_MS = 1500;
// Of the other spaces' themes, this many read ahead (with the page's own, those host/overlay.ts keeps).
const THEMES = 3;
// What the still drawing may ask of the app: where a space's list was scrolled to.
const READS = new Set(['sidebarScroll']);
// A press on a drawing (the page's own is under it, laid out another way): these go to the page as from it; no other does.
const PRESSES = new Set(['space.switch', 'tab.activate', 'tab.close', 'tab.new', 'pin.open', 'favorite.open', 'split.focus', 'folder.toggle',
  'window.close', 'window.minimize', 'window.fullscreen']);
const TAG = 'margin-next-space';
// (Two names for the same: one under way begins afresh only under another.)
const SHEETS = ['a', 'b'].map((n) => `@keyframes m-next-${n} { from { opacity: var(--m-next-from); } to { opacity: var(--m-next-to); } }
@keyframes m-next-circle-${n} { from { clip-path: circle(var(--m-next-from) at var(--m-next-at)); } to { clip-path: circle(var(--m-next-to) at var(--m-next-at)); } }`).join('\n')
  // (Nothing in a drawing goes round and round: it's kept out of sight, for minutes, and is seen for a third of a second.)
  + '\n:host *, :host *::before, :host *::after { animation-iteration-count: 1 !important; }';
const REST = 'position:fixed;inset:0;display:block;margin:0;padding:0;border:0;pointer-events:none;contain:strict;visibility:hidden;opacity:0;';
const INNER = 'position:absolute;inset:0;display:block;margin:0;padding:0;border:0;contain:strict;';
const GROUND = 'position:fixed;inset:0;z-index:-2147483647;pointer-events:none;display:none;';
// (Nothing in the still drawing goes from one look to another by itself: a sidebar brought out since it was made slid in, half
// seen, over the one there, as the drawing came in, 2026-12-29.)
const STILL = '*, *::before, *::after { transition: none !important; }';
// (A layer of its own under the drawing: a plain colour, its opening a shape over it, so the opening moves and nothing is painted. In
// the drawing itself, all of that was painted anew for each step.)
const UNDER = 'position:absolute;inset:0;z-index:-1;pointer-events:none;display:none;will-change:transform;';
const LOW = 2147483000;
// A slide over, the space's own theme begins to come in within this.
const LANDS_MS = 150;
// A theme that wasn't read yet as its space came: the window keeps its light or dark for it this long.
const UNREAD_MS = 1000;
// How wide the edge of a focused pane is left uncut for its ring.
const RING = 4;
// (Nothing cut. An opening's shape added or taken off paints a drawing anew, another shape for it doesn't: always one.)
const WHOLE = 'inset(0px)';

type Layer = {
  /** The drawing: how much of it is in is `el`'s, the opening through it `inner`'s. */
  el: HTMLElement, inner: HTMLElement, root: ShadowRoot, runtime: Runtime, theme: LoadedTheme, space: string,
  /** The state it's drawn from, and the page's it was made of. */
  raw: unknown, state: ReturnType<Host['getState']>,
  /** Under it, the colour round its page card (none with the space's own background there). */
  ground: HTMLElement,
  shown: boolean,
  /** How much of it is in: from one to the other, since when, how long; in a circle, or by its opacity (null). */
  from: number, to: number, at: number, ms: number, circle: { x: number, y: number, r0: number, r1: number } | null,
  /** What's marked under the pointer in it (hover-marks.ts). */
  hover: Element[],
  /** Where its focused pane is, as it comes in. */
  rings: Box[],
  /** The light or dark its sheets are made for, the page's own being the other; null: the page's (the theme's own sheets). */
  scheme: Scheme | null, made: CSSStyleSheet[],
};

export type NextSpaces = ReturnType<typeof createNextSpaces>;

export function createNextSpaces({ doc, host, make, on, less, themeFor, live, openings, measure, edges, panels, rings, floats, cut, remeasure, conceal, style, effects, picture, pointer, press, cameIn, begun, ownPage, ahead, log }: {
  doc: Document,
  host: StillHost,
  /** `createRuntime`, given (this module is one of its own parts). */
  make: typeof createRuntime,
  /** Whether a space's own theme comes in this way now (Margin's own window, on screen). */
  on(): boolean,
  /** Less motion asked for. */
  less(): boolean,
  /** A theme by its id, read and ready; null: not yet (it's asked for then), or it can't be. `now`: read at once, a slide under way or not. */
  themeFor(id: string, now?: boolean): LoadedTheme | null,
  /** What the page draws now: its theme's id, its space, what of its UI the still drawing follows. */
  live(): { theme: string | null, space: string | null, ui: Partial<UiState> & Record<string, any>, ground?: boolean },
  /** Where windows show in a page area: all of it, or a split's panes. */
  openings(area: Geometry): PageBox[],
  /** A drawing's page area as the page tells it to the app (its corners' colours too); null: the page's own. */
  measure(runtime: Runtime | null): Geometry | null,
  /** What a theme draws round its card and round a split's panes, their shadows and rings; null: the page's own. */
  edges(runtime: Runtime | null): HTMLElement[],
  /** A drawing's sidebar while it's out over the page; null: the page's own. */
  panels(runtime: Runtime | null): HTMLElement[],
  /** Whether something of the page's floats over its page area now (the sidebar out over it, the command bar, a menu): nothing is
   *  cut through that, each drawing's card is as it is. */
  floats(): boolean,
  /** Where a drawing's focused panes are, whose ring is inside them, over their windows; null: the page's own. */
  rings(runtime: Runtime | null): Box[],
  /** The page's own drawing cut by `path`, the card in between, and the space's background under it at `ground`; null: as it is. */
  cut(path: string | null, ground: readonly PageBox[] | null): void,
  /** The page's own layout told again. */
  remeasure(): void,
  /** The page's own drawing out of sight (it stays as it is), or back. */
  conceal(on: boolean): void,
  /** The way chosen for the next one (ui/space-transitions.ts), taken once. */
  style(): string,
  /** Whether the way chosen is one of those effects. */
  effects(): boolean,
  /** The app's picture of the window, for the effects it takes it apart with; null: it has none. */
  picture: Cover | null,
  /** Where the pointer is; null: not over the window. */
  pointer(): readonly [number, number] | null,
  /** A press on the drawing, for the page to do. */
  press(name: string, arg: unknown): void,
  /** One begins to come in over the page, or turns back (null): what's above the window follows. */
  cameIn?(runtime: Runtime | null): void,
  /** Its way in has begun: what waited for that (one of Margin's own pages, in the page's own drawing) goes. */
  begun?(): void,
  /** Whether the page's own drawing has one of Margin's own pages in its page area now. */
  ownPage?(): boolean,
  /** The drawings asked for again (`early`), after a while with nobody there. */
  ahead(): void,
  log?(text: string): void,
}) {
  const layers: Layer[] = []; // the one used last first
  // Over the page now, the lowest first: the one on its way in, or whole, last (`aim`); none is with all of them going.
  let stack: Layer[] = [];
  let aim: Layer | null = null, whole = false, taken = false; // (`taken`: the page draws the same under it)
  // The card's way: from one page area to another. (`held`: the page's own layout kept from the app meanwhile; `follows`: the
  // app's window follows the ones told.)
  let way: { from: Geometry, to: Geometry, at: number, ms: number, rings: Box[] } | null = null;
  let held = false, follows = false;
  let standing: readonly PageBox[] | null = null; // where the app's window stands, seen under one with none until it's whole (`marginPageOf`)
  let stands: Geometry | null = null; // where the card is with nothing moving, when that isn't the page's own place (one whole over it)
  let frame = 0, timer: ReturnType<typeof setTimeout> | null = null, wholeTimer: ReturnType<typeof setTimeout> | null = null;
  // What a split's windows are waited for with (`come`).
  let begin: (() => void) | null = null;
  let sliding = false;
  // The one painted already with nothing going on (`warmUp`), so a slide has no such work in it: while the pointer is over what
  // slides, as it is for a swipe or a press on a space's chip. One at the most, and none COOL_MS after it has gone: it's as much memory as the window.
  let warm: Layer | null = null, near = false, coolTimer: ReturnType<typeof setTimeout> | null = null;
  let sheet: CSSStyleSheet | null = null, stillSheet: CSSStyleSheet | null = null;
  // On reversal a reused animation keeps its old time. Alternate on each element: other moving
  // pieces can take any number of turns between this one's two directions.
  const nextName = (style: CSSStyleDeclaration, base = 'm-next-') => base + (style.animationName === base + 'a' ? 'b' : 'a');
  let pictured = 0; // the app's picture over the window, by its number (`Cover.up`); 0: none of this one's

  const features = () => (host.platform as { features?: Record<string, any> }).features;
  const active = (state: any): string | null => state?.activeSpaceByWindow?.[host.windowId as number] ?? null;
  function themeOf(id: string): string | null {
    const state = host.getState();
    const space = state?.spaces?.find((s) => s.id === id);
    return space && spaceThemesOn(features()) ? spaceThemeId(space, state!.settings, features()) : null;
  }
  /** The theme a space has, when it isn't the one the page draws: it comes in once the space has slid in. */
  function otherTheme(id: string | null | undefined): string | null {
    if (!id || !on()) return null;
    const theme = themeOf(id);
    return theme && theme !== live().theme ? theme : null;
  }

  // What the app will have in a space's page area: its own window, one of the space shown now that stays (a space with
  // nothing in front: the core's `setSpace` with no item leaves the hosted windows as they are), or nothing (the launcher).
  // (Drawn as the launcher whatever stayed, a split went dark for 0.3 s and came back, 2026-12-27.)
  const pageHosted = () => (host as { pageHosted?: boolean }).pageHosted === true;
  // One of Margin's own (Settings, the Brief, the theme store) is drawn in it from the start, and hides what's there now.
  const marginPageOf = (space: string): OwnPage | null => {
    const state = host.getState(), page = ownPageOf(state, spaceFrontRow(state, space, host.windowId));
    return page === 'brief' && !features()?.briefAi ? null : page;
  };
  const pageOf = (space: string) => (marginPageOf(space) ? 'margin' : spaceFrontRow(host.getState(), space, host.windowId) != null ? 'own' : pageHosted() ? 'stays' : 'none');
  const switchedTo = (layer: Layer) => active(host.getState()) === layer.space;
  /** Whether a window of the app's stands in the page area now, seen through both drawings. */
  const windowThere = (layer: Layer) => (switchedTo(layer) ? pageHosted() && host.pageState === 'shown' : ['own', 'stays'].includes(pageOf(layer.space)));

  // The state as it'll be with `space` shown: it the window's, and its front row's tab the one in front (its row lit, its
  // address, its split laid out: only a tab in front has one, and a split came in as one window, 2026-12-27). With nothing of
  // its own, what's in front stays (`pageOf`), but Margin's own page: none is then.
  function switchedState(raw: any, space: string, windowId: number) {
    const row = spaceFrontRow(raw, space, windowId);
    const known = typeof row === 'number' ? !!raw.tabs?.[row] : row == null && !pageHosted();
    const tabs = !known ? raw.tabs : Object.fromEntries(Object.entries(raw.tabs as Record<string, any>).map(([id, t]) =>
      [id, t?.windowId === windowId && !!t.active !== (t.id === row) ? { ...t, active: t.id === row } : t]));
    return { ...raw, tabs, activeSpaceByWindow: { ...raw.activeSpaceByWindow, [windowId]: space } };
  }

  // The page as this space has it: its own state, with this space the window's; before the app has switched to it, a page
  // area with a window in it (what's there now shows through), or the launcher.
  function hostFor(layer: { space: string, raw: unknown, state: Layer['state'] }): Host {
    const there = () => active(host.getState()) === layer.space;
    const empty = () => ['none', 'margin'].includes(pageOf(layer.space)), asked = (page: OwnPage) => () => marginPageOf(layer.space) === page;
    const own = {
      stillOf: host, // (what the window keeps of a page of Margin's own: ui/theme-store/page.ts)
      getState: () => {
        const raw = host.getState();
        if (layer.raw !== raw) {
          layer.raw = raw;
          layer.state = raw && host.windowId != null && active(raw) !== layer.space ? switchedState(raw, layer.space, host.windowId) : raw;
        }
        return layer.state;
      },
      onState: () => () => {},
      send: (type: string, payload?: Record<string, any>) => (READS.has(type) ? host.send(type, payload) : Promise.resolve(undefined)),
      perform: () => false,
      reportLayout: () => {},
      holdLayout: () => {},
    };
    const out = Object.create(host);
    for (const [k, value] of Object.entries(own)) Object.defineProperty(out, k, { value });
    const now = (k: string, before: () => unknown) => Object.defineProperty(out, k, { get: () => (there() ? (host as any)[k] : before()) });
    now('launcher', empty);
    now('settingsAsked', asked('settings'));
    now('briefAsked', asked('brief'));
    now('themesAsked', asked('themes'));
    now('startAsked', asked('start'));
    now('pageHosted', () => !empty());
    now('pageState', () => ({ own: 'shown', stays: host.pageState, none: 'empty', margin: 'empty' })[pageOf(layer.space)]);
    for (const k of ['pageStarting', 'pageSlow', 'pageRestorable']) now(k, () => false);
    for (const k of ['pageOpening', 'pageOpeningBundleId', 'pagePicture', 'pageQuiet', 'pageWhy']) now(k, () => null);
    return out;
  }

  // What the still drawing follows of the page's own UI: the sidebar and its folded groups, what stays open as the page
  // draws the theme itself (host/overlay.ts mount); the row its space puts in front, one not open (an open one:
  // `switchedState`).
  function uiFor(layer: { space: string }): Partial<UiState> & Record<string, any> {
    const { ui } = live(), row = spaceFrontRow(host.getState(), layer.space, host.windowId);
    return {
      sidebar: ui.sidebar, foldedPins: ui.foldedPins, focused: ui.focused, fullPage: ui.fullPage, palette: ui.palette, notice: ui.notice,
      settingsCategory: ui.settingsCategory, settingsBrowser: ui.settingsBrowser, settingsSearch: ui.settingsSearch,
      switchingTo: typeof row === 'string' ? row : null,
    };
  }

  function makeLayer(space: string, theme: LoadedTheme): Layer | null {
    const el = doc.createElement(TAG);
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    el.setAttribute('style', REST);
    const inner = doc.createElement('div');
    inner.setAttribute('style', INNER);
    const ground = doc.createElement('div');
    ground.setAttribute('style', UNDER);
    el.append(inner, ground);
    const root = inner.attachShadow({ mode: 'closed' });
    if (!sheet) {
      sheet = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
      sheet.replaceSync(SHEETS);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      stillSheet = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
      stillSheet.replaceSync(STILL);
    }
    root.adoptedStyleSheets = [sheet, stillSheet!];
    doc.documentElement.append(el);
    const layer = { el, inner, root, theme, space, ground, raw: null, state: null, shown: false, from: 0, to: 0, at: 0, ms: 0, circle: null, hover: [], rings: [], scheme: null, made: [] } as unknown as Layer;
    try {
      const ui = uiFor(layer);
      drawnOf.set(layer, sourcesOf(layer, ui));
      layer.runtime = make({ host: hostFor(layer), theme, container: root, ui, still: true, onWarn: () => {} });
    } catch (e) {
      el.remove();
      log?.(`the next space's theme ${JSON.stringify(wornId(theme).slice(0, 64))} couldn't be drawn ahead (${e instanceof Error ? e.message : e})`);
      return null;
    }
    dress(layer);
    layer.runtime.view.rootElement()?.setAttribute('m-passthrough', '');
    return layer;
  }
  // In its space's own light or dark, or the system's. The page's own is the shown space's (Margin.app's web view): where
  // that's the other, the theme's sheets made for this one take their place (scheme-css.ts), kept while it's shown.
  // (A dark space came in light, then turned dark all at once, 2026-12-27.)
  const pageDark = doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
  function schemeOf(id: string): Scheme {
    const space = host.getState()?.spaces?.find((s) => s.id === id);
    const system = typeof host.systemDark === 'boolean' ? host.systemDark : !!pageDark?.matches;
    return appearanceOf(space?.background, spaceDark(host.getState(), id, features(), system));
  }
  function dress(layer: Layer) {
    const scheme = schemeOf(layer.space);
    if (layer.el.style.colorScheme !== scheme) layer.el.style.colorScheme = scheme;
    const its = (scheme === 'dark') === !!pageDark?.matches && !(layer.shown && layer.scheme === scheme) ? null : scheme;
    if (layer.scheme === its) return;
    layer.scheme = its;
    const sheets: CSSStyleSheet[] = layer.runtime.view.sheets, base = baseSheet(doc);
    const others = layer.root.adoptedStyleSheets.filter((s) => !sheets.includes(s) && !layer.made.includes(s));
    layer.made = its ? [baseSheetIn(doc, its), layer.theme.inScheme(its)] : [];
    const [madeBase, madeTheme] = layer.made;
    layer.root.adoptedStyleSheets = [...others, ...sheets.map((s) => (s === base ? madeBase ?? s : s === layer.theme.sheet ? madeTheme ?? s : s))];
  }
  /** Whether the space `id` is in the other light or dark than the page is now. */
  const turns = (id: string) => (schemeOf(id) === 'dark') !== !!pageDark?.matches;
  // Margin.app turns its page to a space's light or dark as it switches to it: not while the theme before still shows, which went
  // white, or dark, all at once before the next one had come in over it (2026-12-28). Turned under that, once it's whole.
  let holdsTurn = false;
  function holdTurn(on: boolean): boolean {
    if (on !== holdsTurn) holdsTurn = host.holdAppearance?.(on) === true && on;
    return holdsTurn;
  }
  const schemeChanged = () => { for (const l of layers) if (l.shown || l === warm) dress(l); };
  pageDark?.addEventListener?.('change', schemeChanged);

  // ---- the drawings kept ----

  // Somebody there: the pointer over Margin, a touch, a switch. For KEPT_MS after it the neighbours are kept drawn; then
  // they go, and are made again at the next.
  let there = 0, dropTimer: ReturnType<typeof setTimeout> | null = null;
  const later = () => {
    const left = there + KEPT_MS - performance.now();
    dropTimer = left > 0 || stack.length ? setTimeout(later, Math.max(1000, left)) : null;
    if (!dropTimer) for (const l of [...layers]) drop(l);
  };
  function seen() {
    const now = performance.now(), away = !dropTimer;
    if (!away && now - there < 1000) return;
    there = now;
    if (!away) return;
    dropTimer = setTimeout(later, KEPT_MS);
    if (on()) ahead();
  }
  there = performance.now();
  dropTimer = setTimeout(later, KEPT_MS);
  const pointed = (e: Event) => {
    seen();
    const on = e.type === 'pointerover' && e.target instanceof Element && !!e.target.closest('[m-swipe]');
    if (on === near) return;
    near = on;
    clearTimeout(coolTimer!);
    if (on) ahead(); else coolTimer = setTimeout(cool, COOL_MS);
  };
  doc.addEventListener('pointerover', pointed, { capture: true, passive: true });
  doc.defaultView?.addEventListener('resize', unpicture);
  doc.documentElement.addEventListener('pointerleave', pointed, { passive: true });
  function cool() { if (warm) hide(warm); }
  /** Nothing goes on, the neighbours are drawn: the one used last is painted. */
  function warmUp() {
    if (warm || !near || sliding || stack.length || layers.some((l) => l.shown)) return;
    const layer = layers.find((l) => otherTheme(l.space) === wornId(l.theme));
    if (!layer) return;
    warm = layer;
    layer.el.setAttribute('m-ready', '');
    paint(layer);
  }

  function drop(layer: Layer) {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
    stack = stack.filter((l) => l !== layer);
    if (aim === layer) aim = null;
    if (warm === layer) warm = null;
    layer.runtime.destroy();
    layer.el.remove();
  }
  // (Drawn again only where something it's drawn from is another: twice in a switch otherwise, once in the card's way.)
  let said = 0; // how often the app has said anything of the state or of its page
  const drawnOf = new WeakMap<Layer, unknown[]>();
  const sourcesOf = (layer: Layer, ui: object) => [layer.space, said, host.getState(), ...Object.values(ui)];
  function sync(layer: Layer) {
    const ui = uiFor(layer), of = sourcesOf(layer, ui), was = drawnOf.get(layer);
    if (was && of.every((v, i) => v === was[i])) return dress(layer);
    drawnOf.set(layer, of);
    layer.runtime.setUi(ui);
    dress(layer);
    if (layer.shown) grounds(layer);
  }
  const kept = (id: string, theme: string) => layers.find((l) => l.space === id && wornId(l.theme) === theme) ?? null;
  const used = (layer: Layer) => { layers.splice(layers.indexOf(layer), 1); layers.unshift(layer); };
  /** The space `id` drawn ahead, while somebody's there. Whether it was drawn now (kept from before, it's brought up to date
   *  as it's needed). `beside`: the ones drawn ahead now, each of which keeps its own. */
  function early(id: string, beside: readonly (string | undefined)[] = []): boolean {
    const theme = dropTimer && otherTheme(id), it = theme && themeFor(theme);
    if (!theme || !it) return false;
    const layer = kept(id, theme);
    if (layer?.theme === it) { used(layer); return false; }
    return !!drawing(id, beside);
  }
  /** The drawing of the space `id` in its own theme, up to date; null: its theme isn't read yet, or is the page's. */
  function drawing(id: string | null | undefined, beside: readonly (string | undefined)[] = []): Layer | null {
    const themeId = otherTheme(id);
    const theme = themeId && themeFor(themeId);
    if (!id || !theme) return null;
    let layer = kept(id, themeId);
    if (layer && layer.theme !== theme && !layer.shown) { drop(layer); layer = null; }
    if (!layer) {
      // (Those of the page's own theme go first; then one of the same theme shows this space instead; then the one used
      // longest ago makes room.)
      for (const l of [...layers]) if (wornId(l.theme) === live().theme && !l.shown) drop(l);
      const spare = layers.length >= LAYERS + stack.length ? layers.filter((l) => !l.shown && !beside.includes(l.space)) : [];
      const again = spare.reverse().find((l) => l.theme === theme);
      if (again) {
        again.space = id;
        again.raw = null;
        layer = again;
        sync(layer);
      } else {
        if (spare.length) drop(spare[0]);
        layer = makeLayer(id, theme);
        if (!layer) return null;
        layers.push(layer);
      }
    } else sync(layer);
    used(layer);
    return layer;
  }

  /** The themes of the spaces `ids` (the nearest first) read, so any of them, a click's too, has its own ready. */
  function readThemes(ids: Iterable<string>) {
    const themes = new Set<string>();
    for (const id of ids) {
      const theme = otherTheme(id);
      if (theme) themes.add(theme);
      if (themes.size >= THEMES) break;
    }
    for (const theme of themes) themeFor(theme);
  }

  // ---- how much of it is in ----

  const inAt = (l: Layer, now = performance.now()) => l.from + (l.to - l.from) * (l.ms > 0 ? smooth((now - l.at) / l.ms) : 1);
  function show(layer: Layer) {
    if (layer.shown) return;
    layer.shown = true;
    layer.from = layer.to = layer.ms = 0;
    layer.circle = null;
    if (warm !== layer) cool();
    warm = null;
    layer.el.removeAttribute('m-ready');
    paint(layer);
  }
  /** Painted, out of sight, all its layers as they'll be on its way in: none is added, taken off or painted anew as it begins. */
  function paint(layer: Layer) {
    const { style } = layer.el;
    style.willChange = 'opacity';
    style.visibility = 'visible';
    style.zIndex = String(LOW + stack.length);
    layer.inner.style.clipPath = WHOLE;
    layer.ground.style.display = 'block';
    dress(layer);
    grounds(layer);
  }
  function hide(layer: Layer) {
    if (!layer.shown && warm !== layer) return;
    layer.shown = false;
    if (warm === layer) warm = null;
    layer.el.removeAttribute('m-ready');
    const { style } = layer.el;
    style.animation = style.willChange = style.clipPath = layer.inner.style.clipPath = '';
    style.visibility = 'hidden';
    style.opacity = '0';
    layer.ground.style.display = 'none';
  }
  /** It comes in as far as `to` (0 to 1) from as far as it is, in `ms` (0: at once). */
  function bring(layer: Layer, to: number, ms: number) {
    const from = inAt(layer), { style } = layer.el, { circle } = layer;
    Object.assign(layer, { from, to, ms, at: performance.now() });
    const put = (p: number) => (circle ? `${Math.round(circle.r0 + (circle.r1 - circle.r0) * p)}px` : String(Math.round(p * 1000) / 1000));
    style.opacity = circle ? '1' : put(to);
    style.clipPath = circle && to < 1 ? `circle(${put(to)} at ${circle.x}px ${circle.y}px)` : '';
    if (!ms || from === to) { style.animation = ''; return; }
    style.setProperty('--m-next-from', put(from));
    style.setProperty('--m-next-to', put(to));
    if (circle) style.setProperty('--m-next-at', `${circle.x}px ${circle.y}px`);
    style.animation = `${nextName(style, circle ? 'm-next-circle-' : 'm-next-')} ${ms}ms ${CURVE} both`;
  }

  // ---- the page area ----

  let windows: readonly PageBox[] = [], filled = false, windowsOf: string | null = null; // the app's holes, as it last said them, and in which space
  /** A drawing's ground: the space's background, or the theme's own colour round its card, whole while the card moves (what
   *  shows through is cut in all of it), else cut where the app's windows are. */
  function grounds(layer: Layer) {
    const area = measure(layer.runtime), said = whole && layer === aim && windowsOf === layer.space;
    const holes = way ? [] : said ? windows : area && windowThere(layer) ? openings(area) : [];
    layer.runtime.groundHoles(holes, said && filled);
    const { style } = layer.ground, color = layer.runtime.groundDrawn() ? null : area?.fills?.find((c) => typeof c === 'string') ?? area?.under;
    // (Round one window the app's own ground is there, in the colour told with its place; none round a square page.)
    style.visibility = color && area && (way || holes.length !== 1 || !said) ? '' : 'hidden'; // (its layer stays)
    if (!color || !area) return;
    style.backgroundColor = color;
    const { insets: i, container: c } = area;
    style.clipPath = way ? '' : `path(evenodd, 'M${i.left} ${i.top}H${c.width - i.right}V${c.height - i.bottom}H${i.left}Z${cutOutAll(0, 0, holes)}')`;
  }
  // The same for the page's own drawing, under it in the document.
  const ownGround = doc.createElement('div');
  ownGround.setAttribute('style', GROUND);

  /** Where the card is this instant (null: at the page's own place). */
  const area = (now = performance.now()) => (way ? mixArea(way.from, way.to, smooth(way.ms ? (now - way.at) / way.ms : 1)) : stands);
  /** The card at `g`: the opening through every drawing over the page and the page's own, the app told (`standing`: as it's `over`). */
  function put(g: Geometry, over = false) {
    const top = aim ?? stack[stack.length - 1];
    const holes = top && windowThere(top) ? openings(g) : null, floating = floats();
    // (A box within an opening is drawn again: a focused pane's ring, where that drawing has it. It came on all at once at the end.)
    const through = (boxes: readonly PageBox[]) => `path(evenodd, "${cutOutAll(doc.defaultView!.innerWidth, doc.defaultView!.innerHeight, [...boxes])}")`;
    const cutAt = (its: Box[] = []) => (holes ? through([...holes, ...ringIn(its, holes)]) : '');
    const path = cutAt();
    // (What floats over the page is in the drawings themselves: only the grounds under them are cut then, or the window under
    // it all was gone until the end.)
    for (const l of stack) {
      l.inner.style.clipPath = floating ? WHOLE : cutAt(l.rings) || WHOLE;
      l.ground.style.clipPath = path;
      if (floating && l.runtime.groundDrawn()) l.runtime.groundHoles(holes ?? []);
    }
    cut(floating || !holes ? null : cutAt(way?.rings), holes ?? standing);
    ownGround.style.clipPath = holes ? path : standing ? through(standing) : '';
    if (pictured) picture?.cut({ ...cardBox(g), radii: Array(4).fill(g.outer.radius) });
    // (Told that nothing stands there, the app closes its own opening at once: the web page went grey, and Safari stopped drawing
    // it, before Settings had come in over it, 2026-12-29.)
    if (over || !standing) host.reportLayout({ ...g, ...(top ? { pageHosted: windowThere(top) } : {}) }, { motion: true });
  }
  /** The edges of `its` that lie in the openings `holes`. */
  const ringIn = (its: Box[], holes: readonly PageBox[]): PageBox[] => its.flatMap(({ left: x, top: y, width: w, height: h }) =>
    [[x, y, w, RING], [x, y + h - RING, w, RING], [x, y + RING, RING, h - 2 * RING], [x + w - RING, y + RING, RING, h - 2 * RING]].flatMap(([l, t, bw, bh]) => holes.flatMap((o) => {
      const left = Math.max(l, o.left), top = Math.max(t, o.top), width = Math.min(l + bw, o.left + o.width) - left, height = Math.min(t + bh, o.top + o.height) - top;
      return width > 0 && height > 0 ? [{ left, top, width, height, radii: [0, 0, 0, 0] }] : [];
    })));
  const cardBox = ({ outer: o, container: c }: Geometry) => ({ left: o.left, top: o.top, width: c.width - o.left - o.right, height: c.height - o.top - o.bottom });
  // The card's shadow (a pane's ring) in each theme stays where that theme's card is: gone before the card is far from the old one, in as it
  // comes to the new one.
  type Edge = { els: HTMLElement[], from: number, to: number, at: number, ms: number };
  const rims: { old: Edge | null, next: Edge | null, panel: Edge | null } = { old: null, next: null, panel: null };
  const rimAt = (e: Edge | null, rest: number) => (e ? e.from + (e.to - e.from) * Math.min(1, Math.max(0, (performance.now() - e.at) / e.ms)) : rest);
  function rim(which: 'old' | 'next' | 'panel', els: HTMLElement[], to: number, wait: number, ms: number) {
    const was = rims[which], from = rimAt(was, (which !== 'next') === (to === 0) ? 1 : 0);
    for (const el of was?.els ?? []) if (!els.includes(el)) unrim(el);
    rims[which] = { els, from, to, at: performance.now() + wait, ms };
    for (const { style } of els) {
      style.setProperty('--m-next-from', String(from));
      style.setProperty('--m-next-to', String(to));
      style.animation = `${nextName(style)} ${ms}ms linear ${wait}ms both`;
    }
  }
  function unrim({ style }: HTMLElement) { for (const p of ['animation', '--m-next-from', '--m-next-to']) style.removeProperty(p); }
  function unpanel() { rims.panel?.els.forEach(unrim); rims.panel = null; }
  /** The card begins its way to `to` from where it is (the page's own place, at rest); `at`: later (Infinity: not yet). */
  function move(to: Geometry | null, ms: number, at = performance.now()) {
    const own = measure(null), from = area() ?? own, top = aim ?? stack[stack.length - 1];
    if (!held) { held = true; host.holdLayout(true); }
    if (!from || !to || (sameArea(from, to) && !way)) { way = null; return; }
    if (!way) {
      standing = own && top && !switchedTo(top) && pageOf(top.space) === 'margin' && pageHosted() && host.pageState === 'shown' ? openings(own) : null;
      const color = live().ground ? null : own?.fills?.find((c) => typeof c === 'string') ?? own?.under;
      ownGround.style.backgroundColor = color ?? '';
      ownGround.style.display = color ? 'block' : 'none';
      doc.documentElement.insertBefore(ownGround, doc.body);
      if (top && windowThere(top) && ms) {
        const size = from.panes || to.panes ? null : keptSize(from, to);
        follows = host.perform?.('sidebar.resizing', { on: true, ...(size ? { keep: size } : {}) }) === true;
      }
    }
    way = { from, to, at, ms, rings: way?.rings ?? rings(null) };
    if (aim) aim.rings = rings(aim.runtime);
    if (ms && at < Infinity) {
      const part = Math.round(ms * RIM);
      if (aim) { rim('old', edges(null), 0, 0, part); rim('next', edges(aim.runtime), 1, ms - part, part); }
      else { rim('old', edges(null), 1, ms - part, part); rim('next', rims.next?.els ?? (top ? edges(top.runtime) : []), 0, 0, part); }
    }
    for (const l of stack) grounds(l);
    put(ms ? from : to);
  }
  /** The card at its end: nothing cut, nothing followed. */
  function moved() {
    if (!way) return;
    way = null;
    standing = null;
    for (const l of stack) { l.inner.style.clipPath = WHOLE; grounds(l); }
    cut(null, null);
    ownGround.remove();
    for (const which of ['old', 'next'] as const) { rims[which]?.els.forEach(unrim); rims[which] = null; }
    if (follows) host.perform?.('sidebar.resizing', { on: false });
    follows = false;
  }

  // ---- on its way ----

  let first = false, began = 0; // (the clock starts with the first frame, as the browser's own of its animations does)
  function step() {
    frame = 0;
    const now = performance.now(), top = aim ?? stack[stack.length - 1];
    if (!top) return;
    if (first) {
      first = false;
      const late = now - began;
      for (const l of stack) l.at += late;
      if (way) way.at += late;
      for (const e of [rims.old, rims.next, rims.panel]) if (e) e.at += late;
    }
    // Turning back restores the sidebar before the page finishes. Release its animation as soon as it's whole.
    if (rims.panel?.to === 1 && now >= rims.panel.at + rims.panel.ms) unpanel();
    const over = now >= top.at + top.ms && (!way || now >= way.at + way.ms);
    if (over) return arrive();
    const g = area(now);
    if (g) put(g);
    frame = doc.defaultView!.requestAnimationFrame(step);
  }
  function go(ms: number) {
    cancelAnimationFrame(frame);
    clearTimeout(timer!);
    first = true;
    began = performance.now();
    frame = doc.defaultView!.requestAnimationFrame(step);
    timer = setTimeout(arrive, ms + 250); // (a window given no frames)
  }
  function arrive() {
    cancelAnimationFrame(frame);
    clearTimeout(timer!);
    frame = 0;
    const g = way?.to ?? (aim && !whole ? measure(aim.runtime) : null);
    if (way) put(way.to, true);
    if (!aim) return rest();
    if (whole) return;
    whole = true;
    stands = g;
    if (!way && g) host.reportLayout({ ...g, pageHosted: windowThere(aim) }, { motion: true }); // (its colours round the card)
    bring(aim, 1, 0);
    conceal(true);
    unpanel();
    holdTurn(false);
    for (const l of stack) if (l !== aim) hide(l);
    stack = [aim];
    moved();
    const at = aim;
    tell(at);
    wholeTimer = setTimeout(() => { if (aim === at) { log?.('the next space\'s own theme let go: its theme never came'); back(); } }, WHOLE_MAX_MS);
  }
  function unhold() {
    if (!held) return;
    held = false;
    host.holdLayout(false);
  }
  /** Nothing over the page any more. `picture`: but the app's, which goes by itself once it has all come apart. */
  function rest({ picture: stays = false } = {}) {
    cancelAnimationFrame(frame);
    clearTimeout(timer!);
    clearTimeout(wholeTimer!);
    frame = 0;
    begin = null;
    const over = !!stack.length;
    aim = null;
    whole = taken = false;
    if (!sliding) holdTurn(false); // (else as that slide ends)
    unpanel();
    conceal(false);
    for (const l of layers) hide(l);
    stack = [];
    stands = null;
    if (over) cameIn?.(null);
    const wasHeld = held;
    unhold();
    if (wasHeld) remeasure(); // (its last layout before the follow is over)
    moved();
    if (!stays) unpicture();
    tell(null);
    while (layers.length > LAYERS) drop(layers[layers.length - 1]);
  }
  function unpicture() {
    if (!pictured) return;
    // (Another in its place meanwhile, whoever asked for it: that one stays.)
    const mine = picture?.up?.() === pictured;
    pictured = 0;
    if (mine) picture!.end();
  }

  // The space a slide goes to, or one just switched to, whose theme isn't read yet.
  let unread: string | null = null, unreadTimer: ReturnType<typeof setTimeout> | null = null;
  /** The slide settles toward the space `id`: its drawing up to date and painted, out of sight still. */
  function arm(id: string | null | undefined) {
    seen();
    const layer = aim ? null : drawing(id);
    unread = !aim && !layer && id && otherTheme(id) ? id : null;
    if (!layer) return;
    show(layer);
    hovered(layer);
  }
  /** The element of a drawing at a point (it takes no pointer itself). */
  function under({ el, root }: Layer, x: number, y: number) {
    el.style.pointerEvents = 'auto';
    el.removeAttribute('inert');
    const at = root.elementFromPoint(x, y);
    el.style.pointerEvents = 'none';
    el.setAttribute('inert', '');
    return at;
  }
  // (What lights up under the pointer is lit in it too, or it came on all at once as the page drew the theme.)
  function hovered(layer: Layer) {
    const at = pointer();
    layer.hover = markHover(layer.hover, at && under(layer, ...at));
  }

  /**
   * The space `id`'s own theme comes in over the page: on its way, or in already (true); false: it's the page's own, or
   * not read yet.
   */
  function come(id: string | null | undefined): boolean {
    const theme = otherTheme(id);
    if (aim && aim.space === id && wornId(aim.theme) === theme) return true;
    const layer = theme ? drawing(id) : null;
    unread = theme && !layer ? id! : null;
    clearTimeout(unreadTimer!);
    // (Not read yet: it comes in once it is. Let go meanwhile, the window turned light or dark under the theme before, 2026-12-29.)
    if (unread) unreadTimer = setTimeout(() => { unread = null; if (!aim && !sliding) holdTurn(false); }, UNREAD_MS);
    if (!layer || !id) { back({ on: !!unread }); return false; }
    cancelAnimationFrame(frame);
    clearTimeout(timer!);
    clearTimeout(wholeTimer!);
    tell(null);
    // (One on its way before it stays as it is, under this one.)
    for (const l of stack) if (l !== layer) bring(l, inAt(l), 0);
    if (!layer.shown) { show(layer); hovered(layer); }
    for (const l of layers) if (l !== layer && l.shown && !stack.includes(l)) hide(l);
    stack = [...stack.filter((l) => l !== layer), layer];
    stack.forEach((l, i) => { l.el.style.zIndex = String(LOW + i); });
    aim = layer;
    if (turns(id)) holdTurn(true);
    whole = false;
    begin = () => {
      begin = null;
      clearTimeout(timer!);
      const how = less() ? 'fade' : style();
      if (picture && !['fade', 'circle', 'off'].includes(how)) return void takeApart(layer, how);
      unpicture();
      const to = measure(layer.runtime), from = measure(null);
      if (how === 'circle' && from && to) {
        const c = revealCircle(cardBox(from), cardBox(to), to.container);
        layer.circle = { ...c, r0: windowThere(layer) ? c.r0 : 0 };
      }
      begun?.();
      // (At once: the card alone still goes to its place.)
      const ms = less() ? LESS_MS : how === 'circle' ? REVEAL_MS : BLEND_MS, comes = how === 'off' ? 0 : ms;
      move(to, less() ? 0 : BLEND_MS);
      bring(layer, 1, comes);
      if (!comes) conceal(true);
      const out = comes ? [null, ...stack.filter((l) => l !== layer).map((l) => l.runtime)].flatMap(panels) : [];
      if (out.length) rim('panel', out, 0, Math.round(comes * PANEL), Math.round(comes * (1 - PANEL)));
      cameIn?.(layer.runtime);
      go(ms);
    };
    // (A split's windows first: SPLIT_MAX_MS. The one window that takes the place of one of Margin's own pages: WINDOW_MAX_MS.)
    if (spaceShowsSplit(host.getState(), id) && !(windowsOf === id && windows.length > 1)) timer = setTimeout(() => begin?.(), SPLIT_MAX_MS);
    else if (awaited(layer)) timer = setTimeout(() => begin?.(), WINDOW_MAX_MS);
    else begin();
    return true;
  }

  /** An app's window still to come where one of Margin's own pages is now. */
  const awaited = (layer: Layer) => !!ownPage?.() && pageOf(layer.space) === 'own' && !(switchedTo(layer) && windowThere(layer));

  // One of the app's effects (CoverEffects.swift): its picture of the theme before goes up, this one stands whole under it,
  // and the picture is taken apart. The card keeps its place, the picture's own, until about half of that has come apart,
  // then goes to its own (moved at once, or once it had all gone, it was seen in the other theme: 2026-12-09). The rest of
  // the picture comes apart over the page drawn in the new theme meanwhile (`release`).
  async function takeApart(layer: Layer, how: string) {
    const asked = picture!.show(), mine = picture!.up?.() ?? 1;
    const up = await asked.catch(() => false);
    pictured = up === true ? mine : 0;
    if (aim !== layer || whole) return unpicture();
    const from = measure(null), to = measure(layer.runtime), ms = BLEND_MS;
    move(to, ms, pictured ? Infinity : undefined);
    bring(layer, 1, pictured ? 0 : ms);
    if (pictured) conceal(true);
    if (pictured && !way && from) picture!.cut({ ...cardBox(from), radii: Array(4).fill(from.outer.radius) }); // (the card stays where it is)
    cameIn?.(layer.runtime);
    go(pictured ? WHOLE_MAX_MS : ms);
    if (!pictured) return;
    const circle = from && to ? revealCircle(cardBox(from), cardBox(to), to.container) : { x: 0, y: 0, r0: 0, r1: 0 };
    const over = () => { if (pictured === mine) unpicture(); };
    const gone = picture!.reveal(circle, revealDuration(how), how).then(over, over);
    await Promise.race([picture!.underway?.().catch(() => false), gone]);
    if (aim !== layer || whole || !way) return;
    way.at = performance.now();
    go(ms);
  }

  /** What's over the page goes back, from as far in as it is: the page's own drawing is under it. (`on`: to another slide, which
   *  says itself whether the window turns.) */
  function back({ on = false } = {}) {
    if (taken) return rest();
    if (!on) holdTurn(false);
    if (!aim) { unpicture(); if (!stack.length) for (const l of layers) if (l !== warm) hide(l); return; }
    const most = Math.max(...stack.map((l) => inAt(l)));
    aim = null;
    whole = false;
    begin = null;
    clearTimeout(wholeTimer!);
    tell(null);
    unpicture();
    conceal(false);
    if (!most) return rest();
    const ms = less() ? LESS_MS : Math.round(60 + BACK_MS * most * 0.7);
    if (held) move(measure(null), ms);
    for (const l of stack) bring(l, 0, ms);
    if (rims.panel) rim('panel', rims.panel.els, 1, 0, Math.round(ms * (1 - PANEL)));
    cameIn?.(null);
    go(ms);
  }

  // Whoever waits for the one coming in to be whole (true), or to have turned back (false).
  let waiting: ((layer: Layer | null) => void)[] = [];
  function tell(layer: Layer | null) { for (const w of waiting.splice(0)) w(layer); }
  function arrived(): Promise<boolean> {
    if (!aim) return Promise.resolve(false);
    if (whole) return Promise.resolve(true);
    return new Promise((resolve) => { waiting.push((l) => resolve(!!l)); });
  }

  // Once the page is in the light or dark of the space that's in (`holdTurn` let go), a moment at the most.
  const TURN_MS = 250;
  function turned(): Promise<void> {
    if (!aim || !pageDark || !switchedTo(aim) || !turns(aim.space)) return Promise.resolve();
    return new Promise((resolve) => {
      const over = () => { clearTimeout(late); pageDark.removeEventListener('change', over); resolve(); }, late = setTimeout(over, TURN_MS);
      pageDark.addEventListener('change', over);
    });
  }

  /** The page's own drawing drew again (its state, its page, what's typed in the command bar): what's over it follows, or
   *  goes back where it isn't its space's any more. */
  function follow() {
    if (taken) return;
    // (The one waited for drawn by the page itself, or another space shown.)
    if (unread && !aim && !sliding && !(otherTheme(unread) && active(host.getState()) === unread)) { unread = null; holdTurn(false); }
    if (begin && aim && !spaceShowsSplit(host.getState(), aim.space) && switchedTo(aim) && !awaited(aim)) begin();
    // (While it slides in still, the page shows the space it left.)
    if (aim && (otherTheme(aim.space) !== wornId(aim.theme) || (!sliding && live().space !== aim.space))) return back();
    const was = aim && drawnOf.get(aim);
    for (const l of layers) if (l.shown) sync(l);
    if (!way || !aim || drawnOf.get(aim) === was) return;
    const to = measure(aim.runtime);
    if (to) way.to = to;
  }

  // Pressed on a drawing: the page's own is under it, laid out another way.
  let down: Layer | null = null; // (the one the press began on)
  const presses = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const;
  function pressed(e: Event) {
    if (e.type === 'pointerdown') down = begin ? null : aim;
    if (!aim || (begin && !whole)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== 'click' || !e.isTrusted || down !== aim) return;
    const { clientX: x, clientY: y } = e as MouseEvent;
    const hit = aim.runtime.view.actionAt(under(aim, x, y));
    if (hit && PRESSES.has(hit.name)) press(hit.name, hit.arg);
  }
  for (const type of presses) doc.addEventListener(type, pressed, true);

  return {
    otherTheme, early, readThemes, warmUp, arm, come, arrived, turned, follow,
    /** A click's or a key's slide to the space `id` begins: its theme read now, where it's too far along the list to have been. (The
     *  system moves that slide, whatever the page does. Read only once it was over, the next theme stood off for 0.2 s.) */
    hurry(id: string) {
      const theme = otherTheme(id);
      if (theme) themeFor(theme, true);
    },
    /** A theme has been read: drawn ahead of its slide's end, if one goes to a space of it. */
    read(theme: string) { if (sliding && unread && otherTheme(unread) === theme) arm(unread); },
    /** The app has said something of the state or of its page (`follow` once the page has drawn it). */
    stateChanged() { said++; },
    /** Whether the window turns to a space's light or dark as the app switches to it, the theme before still in sight. Where the app
     *  can, it's kept as it is from here until the space's own theme is in: false. */
    turnsBefore(id: string | null | undefined) {
      if (id && otherTheme(id)) return turns(id) && !holdTurn(true);
      // (Swiped on from one in the other to one of the page's own theme: turned with that, or not at all.)
      if (id && turns(id)) holdTurn(false);
      return false;
    },
    /** A slide of the sidebar's begins (what's over the page turns back: the fingers move the page's own), or is over. */
    slides(on: boolean) {
      sliding = on;
      if (on) { unread = null; clearTimeout(unreadTimer!); return back({ on }); }
      if (aim) return;
      for (const l of layers) if (!stack.includes(l) && l !== warm) hide(l);
      // (Its theme comes in as it's switched to, a split's: just after this.)
      if (holdsTurn) setTimeout(() => { if (!aim && !sliding && !unread) holdTurn(false); }, LANDS_MS);
    },
    /** The page area is about to move by itself (the Library, a drag of the sidebar's edge): it's the page's own from here. */
    still() { if (stack.length) rest(); else unpicture(); },
    /** Whether the space `id` has one of Margin's own pages in front: nothing of the app's is waited for, what's there now
     *  stays under its drawing until that's whole. */
    ownPage: (id: string | null | undefined) => !!id && !!otherTheme(id) && pageOf(id) === 'margin',
    /** Whether one waits still for what's to be in its page area. */
    get waits() { return !!begin; },
    /** The theme on its way in, or whole, over the page: its id; null: none. */
    get theme() { return aim ? wornId(aim.theme) : null; },
    get whole() { return whole; },
    /** Whether the next one comes in under the app's picture of the window: as it stands then, so once nothing moves in it. */
    get pictures() { return !!picture && !less() && effects(); },
    /** What the page's own drawing, made anew in the theme `theme`, takes the place of: true, it's in front and stays until
     *  `release`; anything else over the page goes. */
    taking(theme: string) {
      if (!aim || !whole || wornId(aim.theme) !== theme) { if (stack.length) rest(); else unpicture(); return false; }
      clearTimeout(wholeTimer!);
      taken = true;
      conceal(false);
      unhold();
      return true;
    },
    release: () => rest({ picture: true }),
    /** The app's holes for the space it has switched to: a split's windows are there with them. */
    groundHoles(list: readonly PageBox[], fill: boolean) {
      windows = list;
      filled = fill;
      windowsOf = active(host.getState());
      if (!aim || windowsOf !== aim.space) return;
      if (begin && list.length > 1) begin();
      else if (whole) grounds(aim);
    },
    /** Somebody's there (a touch): the neighbours kept drawn from here. */
    seen,
    /** The themes drawn here now (kept read while they are). */
    uses: (theme: LoadedTheme) => layers.some((l) => l.theme === theme),
    /** For the tests: each one kept, its layer, its drawing. */
    get layers() { return layers.map((l) => ({ space: l.space, theme: wornId(l.theme), el: l.el, runtime: l.runtime, shown: l.shown })); },
    destroy() {
      rest();
      clearTimeout(dropTimer!);
      clearTimeout(coolTimer!);
      pageDark?.removeEventListener?.('change', schemeChanged);
      doc.removeEventListener('pointerover', pointed, true);
      doc.defaultView?.removeEventListener('resize', unpicture);
      doc.documentElement.removeEventListener('pointerleave', pointed);
      for (const type of presses) doc.removeEventListener(type, pressed, true);
      for (const l of [...layers]) drop(l);
      if (sheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet);
    },
  };
}
