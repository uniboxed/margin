// A space whose theme isn't the one on screen comes in as one solid sheet: a drawing of the whole window in its own theme
// (its sidebar, its bars, its page card) slides over the one shown, all of it, from the side the space lies on
// (decisions/2026-12-27-the-next-space-in-its-own-theme.md). Nothing of the two themes is mixed: until then, what stays
// in place within one theme (favorites, the bar, the page card) went from one theme to the other as the list slid,
// drawn twice where the two put it in different places (2026-12-27: "it looks hideous").
//
// A still drawing (ui/runtime.ts `still`: the same runtime, no listeners, nothing asked of the app but its reads) in a
// layer over the page's own, made ahead while nothing goes on and kept, hidden, up to date at the touch. Its page area
// is a plain plate in the page's own colour while it slides (no window can be there yet, and none is pictured). Asked
// for near its end, that page area is the one told to the app, so windows are placed once, where they stay; once the app
// says they're there the plate goes. Landed, the sheet stays in front (`front`) until the page has drawn the theme under
// it, then goes: the same picture, nothing seen.
//
// A run of swipes goes on over it: with a sheet in front every other space comes in by a drawing of its own, one in the
// page's own theme too, and one in the theme in front by its list alone, as within one theme anywhere. The slide's steps
// are the swipe's own (behaviors/swipe.ts), its settle one CSS animation of the sheet.
import type { Geometry, Host } from './host.ts';
import type { LoadedTheme } from './theme-loader.ts';
import { drawsBackground } from '../../../extension/shared/space-background.ts';
import { cutOutAll, type PageBox } from './background.ts';
import type { UiState } from './view-model.ts';
import type { createRuntime } from './runtime.ts';
import { FADE_MS, closeSlot, fadeAt, openSlot, smooth, type SwipeSlot } from './swipe-slot.ts';
import { appearanceOf } from './background-look.ts';
import { baseSheet, baseSheetIn } from './render.ts';
import type { Scheme } from './scheme-css.ts';
import { spaceFrontRow } from './picks.ts';
import { spaceDark, spaceThemeId, spaceThemesOn } from './space-theme.ts';

type Runtime = ReturnType<typeof createRuntime>;
/** Margin.app's host as this needs it (host-app.ts). */
export type StillHost = Host & {
  holdLayout(on: boolean): void,
  reportLayout(geometry: Geometry, options?: { motion?: boolean }): void,
};

// A click's fade, its steps (`settle`'s `timed`).
const STEPS = Array.from({ length: 25 }, (_, i) => i / 24);
// A landed layer whose theme never comes (refused, another chosen meanwhile) goes by itself after this long.
const FRONT_MAX_MS = 4000;
// At most this many kept (the two spaces beside the one shown; and the one in front).
const LAYERS = 2;
// What the sheet comes in over is dimmed as it's covered, and the sheet's own edge has a soft shadow: two windows, one
// over the other, where both are as light (or as dark) and nothing else would tell them apart.
const DIM = 0.16;
const EDGE = '0 0 44px rgb(0 0 0 / .26)';
// The sidebar leads, whichever side the sheet comes from: from the other side its page area would, an empty plate over
// most of the way. There it's uncovered instead, its edge going over the window and itself but this far from its place.
const NUDGE = 90;
// Its plate goes over this long once the window is there; without word of the window, this long after it has landed.
const PLATE_MS = 120, PLATE_MAX_MS = 700;
// The rest of its way for a sheet the fingers caught past the middle, the next swipe under way already.
const GLIDE_MS = 160;
const GLIDE = 'cubic-bezier(.2, .8, .3, 1)';
// Of the other spaces' themes, this many read ahead (with the page's own, those host/overlay.ts keeps).
const THEMES = 3;
// What the still drawing may ask of the app: where a space's list was scrolled to.
const READS = new Set(['sidebarScroll']);
const TAG = 'margin-next-space';
const SLIDE = '@keyframes m-next-slide { from { transform: translateX(var(--m-next-from)); } to { transform: translateX(var(--m-next-to)); } }';
const SHEETS = `@keyframes m-next-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes m-next-dim { from { opacity: var(--m-next-from); } to { opacity: var(--m-next-to); } }
@keyframes m-next-sheet { from { transform: translateX(var(--m-next-from)); } to { transform: translateX(var(--m-next-to)); } }`;
const VEIL = 'position:fixed;inset:0;display:block;margin:0;padding:0;border:0;pointer-events:none;background:#000;visibility:hidden;opacity:0;';
const REST = 'position:fixed;inset:0;display:block;margin:0;padding:0;border:0;pointer-events:none;contain:strict;visibility:hidden;opacity:0;';
const INNER = 'position:absolute;inset:0;display:block;margin:0;padding:0;border:0;contain:strict;';
const LOW = 2147483000;

type Layer = {
  /** The sheet, and its drawing in it. */
  el: HTMLElement, inner: HTMLElement, root: ShadowRoot, runtime: Runtime, theme: LoadedTheme, space: string,
  /** The state it's drawn from, and the page's it was made of. */
  raw: unknown, state: ReturnType<Host['getState']>,
  slot: SwipeSlot | null, shown: boolean,
  /** Under its drawing: the ground around the page's corners and between a split's panes (`ground`; the app's own at
   *  rest), and its plates, one per window (`plates`, `plated` while they're there). */
  ground: HTMLElement, plates: HTMLElement, plated: boolean, plateTimer: ReturnType<typeof setTimeout> | null,
  /** Its page area, as last measured in its place. */
  area: Geometry | null,
  /** Its plates on their way out, the window under them there. */
  going: boolean,
  /** What it comes in over, dimmed under it. */
  veil: HTMLElement,
  /** Whether its ground is cut at the app's holes: those said since the app switched to its space. */
  cut: boolean,
  /** Those said while it was still on its way: cut there once it's in its place. */
  said: { holes: readonly PageBox[], filled: boolean } | null,
  /** The light or dark its sheets are made for, the page's own being the other; null: the page's (the theme's own sheets). */
  scheme: Scheme | null, made: CSSStyleSheet[],
};

export type NextSpaces = ReturnType<typeof createNextSpaces>;

export function createNextSpaces({ doc, host, make, on, themeFor, live, openings, measure, tintOf, remeasure, conceal, log }: {
  doc: Document,
  host: StillHost,
  /** `createRuntime`, given (this module is one of its own parts). */
  make: typeof createRuntime,
  /** Whether the next space comes in its own theme now (the transition chosen, motion allowed, Margin's own window). */
  on(): boolean,
  /** A theme by its id, read and ready; null: not yet (it's asked for then), or it can't be. */
  themeFor(id: string): LoadedTheme | null,
  /** What the page draws now: its theme's id, its space, what of its UI the still drawing follows. */
  live(): { theme: string | null, space: string | null, ui: Partial<UiState> & Record<string, any> },
  /** Where windows show in a page area: all of it, or a split's panes. */
  openings(area: Geometry): PageBox[],
  /** A drawing's page area as the page tells it to the app (its corners' colours too); null: the page's own. */
  measure(runtime: Runtime | null): Geometry | null,
  /** The page's own layout told again. */
  remeasure(): void,
  /** What the window of the item `row` (a pane's, a space's front one) will look like, as far as it's known (ui/plate-color.ts); null: not. */
  tintOf(row: string | number | null): string | null,
  /** The page's own drawing out of sight (it stays as it is), or back. */
  conceal(on: boolean): void,
  log?(text: string): void,
}) {
  const layers: Layer[] = []; // the one used last first
  let sliding = false;
  let front: Layer | null = null;
  // The one asked of the app (its page area is the one told, the page's own held meanwhile).
  let asked: Layer | null = null;
  let holding = false;
  let frontTimer: ReturnType<typeof setTimeout> | null = null;
  let fadeSheet: CSSStyleSheet | null = null;
  // A click's fade under way: the layer's opacity by time, not by where the slide is.
  let fading: { from: number, to: number, at: number, ms: number } | null = null;
  // The sheet's side: 1 from the right (the next space), -1 from the left.
  let side = 1;
  // One caught past the middle: its rest of the way by itself, over the one it came in over (null: the page's own).
  let gliding: { layer: Layer, under: Layer | null, timer: ReturnType<typeof setTimeout> } | null = null;
  // The one coming in now.
  let coming: Layer | null = null;
  // How many have come in one over the other since nothing was in front (each above the last).
  let high = 0;

  const features = () => (host.platform as { features?: Record<string, any> }).features;
  const active = (state: any): string | null => state?.activeSpaceByWindow?.[host.windowId as number] ?? null;
  function themeOf(id: string): string | null {
    const state = host.getState();
    const space = state?.spaces?.find((s) => s.id === id);
    return space && spaceThemesOn(features()) ? spaceThemeId(space, state!.settings, features()) : null;
  }
  /** The theme a space has, when it isn't the one the page draws; null: the page's own draws it. */
  function otherTheme(id: string | null | undefined): string | null {
    if (!id || !on()) return null;
    const theme = themeOf(id);
    return theme && theme !== live().theme ? theme : null;
  }
  /** The theme a space comes in in by a drawing of its own: one that isn't the page's; any with a sheet in front (the
   *  page's own drawing lies under it, in the theme before still); null: the page's own list brings it. */
  function drawnApart(id: string | null | undefined): string | null {
    if (!id || !on()) return null;
    return front ? themeOf(id) : otherTheme(id);
  }
  /** The theme on screen: the one in front's, else the page's. */
  const seen = () => front?.theme.id ?? live().theme;

  // What the app will have in a space's page area: its own window, one of the space shown now that stays (a space with
  // nothing in front: the core's `setSpace` with no item leaves the hosted windows as they are), or nothing (the launcher).
  // (Drawn as the launcher whatever stayed, a split went dark for 0.3 s and came back, 2026-12-27.)
  const pageHosted = () => (host as { pageHosted?: boolean }).pageHosted === true;
  const pageOf = (space: string) => (spaceFrontRow(host.getState(), space, host.windowId) != null ? 'own' : pageHosted() ? 'stays' : 'none');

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
  function hostFor(layer: { space: string, raw: unknown, state: Layer['state'] }, runtime: () => Runtime | null): Host {
    const there = () => active(host.getState()) === layer.space;
    const empty = () => pageOf(layer.space) === 'none';
    const own = {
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
      reportLayout: () => { if (asked && asked.runtime === runtime()) tellAsked(); },
      holdLayout: () => {},
    };
    const out = Object.create(host);
    for (const [k, value] of Object.entries(own)) Object.defineProperty(out, k, { value });
    const now = (k: string, before: () => unknown) => Object.defineProperty(out, k, { get: () => (there() ? (host as any)[k] : before()) });
    now('launcher', empty);
    now('settingsAsked', () => false);
    now('briefAsked', () => false);
    now('themesAsked', () => false);
    now('pageHosted', () => !empty());
    now('pageState', () => ({ own: 'shown', stays: host.pageState, none: 'empty' })[pageOf(layer.space)]);
    for (const k of ['pageStarting', 'pageSlow', 'pageRestorable']) now(k, () => false);
    for (const k of ['pageOpening', 'pageOpeningBundleId', 'pagePicture', 'pageQuiet', 'pageWhy']) now(k, () => null);
    return out;
  }

  // What the still drawing follows of the page's own UI: the sidebar and its folded groups; the row its space puts in
  // front, one not open (an open one: `switchedState`).
  function uiFor(layer: { space: string }): Partial<UiState> & Record<string, any> {
    const { ui } = live(), row = spaceFrontRow(host.getState(), layer.space, host.windowId);
    return {
      sidebar: ui.sidebar, foldedPins: ui.foldedPins, focused: ui.focused, fullPage: ui.fullPage,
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
    el.append(inner);
    const root = inner.attachShadow({ mode: 'closed' });
    const sheet = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
    sheet.replaceSync(SLIDE);
    root.adoptedStyleSheets = [sheet];
    if (!fadeSheet) {
      fadeSheet = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
      fadeSheet.replaceSync(SHEETS);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, fadeSheet];
    }
    // (Under the background's own layer, which is as low as can be: before it, as low.)
    const ground = doc.createElement('div'), plates = doc.createElement('div');
    for (const under of [ground, plates]) under.setAttribute('style', 'position:fixed;inset:0;z-index:-2147483647;display:none');
    root.append(ground, plates);
    const veil = doc.createElement('div');
    veil.setAttribute('aria-hidden', 'true');
    veil.setAttribute('style', VEIL);
    doc.documentElement.append(veil, el);
    const layer = { el, inner, veil, root, theme, space, ground, plates, plated: false, plateTimer: null, going: false, area: null, raw: null, state: null, slot: null, shown: false, cut: false, said: null, scheme: null, made: [] } as unknown as Layer;
    let runtime: Runtime | null = null;
    try {
      runtime = make({ host: hostFor(layer, () => runtime), theme, container: root, ui: uiFor(layer), still: true, onWarn: () => {} });
    } catch (e) {
      el.remove();
      veil.remove();
      log?.(`the next space's theme ${JSON.stringify(theme.id.slice(0, 64))} couldn't be drawn ahead (${e instanceof Error ? e.message : e})`);
      return null;
    }
    layer.runtime = runtime;
    dress(layer);
    uncut(layer);
    runtime.view.rootElement()?.setAttribute('m-passthrough', '');
    return layer;
  }
  // In its space's own light or dark, or the system's. The page's own is the shown space's (Margin.app's web view): where
  // that's the other, the theme's sheets made for this one take their place (scheme-css.ts), kept while it's shown.
  // (A dark space came in light, then turned dark all at once, 2026-12-27.)
  const pageDark = doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
  function dress(layer: Layer) {
    const space = host.getState()?.spaces?.find((s) => s.id === layer.space);
    const system = typeof host.systemDark === 'boolean' ? host.systemDark : !!pageDark?.matches;
    const scheme = appearanceOf(space?.background, spaceDark(host.getState(), layer.space, features(), system));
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
  const schemeChanged = () => { for (const l of layers) if (l.shown) dress(l); };
  pageDark?.addEventListener?.('change', schemeChanged);
  // (Not while the browser moves it: WebKit reads each box at the instant it's asked for, so two of them, the sheet and
  // its page area, are up to a pixel apart, and the app was told as much.)
  function areaOf(layer: Layer): Geometry | null {
    if (!layer.area || !layer.el.style.animation) layer.area = measure(layer.runtime);
    return layer.area;
  }
  const openingsOf = (layer: Layer) => { const area = areaOf(layer); return area ? openings(area) : []; };
  // Its page area until the app says its windows are there: open, for the plates under it (a sheet's), or for what's
  // there now (one in the theme in front, its list alone coming in); whole for a space with nothing there.
  function uncut(layer: Layer) {
    layer.cut = false;
    cutAt(layer, pageOf(layer.space) === 'none' ? [] : openingsOf(layer));
    if (layer.plated && !layer.going) plate(layer);
  }
  const hasBackground = (layer: Layer) => drawsBackground(host.getState()?.spaces?.find((s) => s.id === layer.space)?.background);
  const path = (list: readonly PageBox[]) => cutOutAll(0, 0, list);
  // Its ground (the space's background, or the theme's own colour round the page) cut at `holes`.
  function cutAt(layer: Layer, holes: readonly PageBox[], filled = false) {
    layer.runtime.groundHoles(holes, filled);
    const { style } = layer.ground;
    const page = hasBackground(layer) ? null : areaOf(layer);
    const color = page?.fills?.find((c) => typeof c === 'string') ?? page?.under; // (none round a square page: its loader's)
    style.display = page && color ? 'block' : 'none';
    if (!page || !color) return;
    const { insets: i, container: c } = page;
    style.backgroundColor = color;
    style.clipPath = `path(evenodd, 'M${i.left} ${i.top}H${c.width - i.right}V${c.height - i.bottom}H${i.left}Z${path(holes)}')`;
  }
  // Its windows as plain plates while it slides, in the colour each page last said it has (an app's: the system's light or
  // dark), else the one its theme's loader draws there: what's seen there next in either case.
  function plate(layer: Layer) {
    const what = pageOf(layer.space);
    layer.plated = what !== 'none';
    layer.going = false;
    const { style } = layer.plates;
    style.transition = '';
    style.opacity = '1';
    style.display = layer.plated ? 'block' : 'none';
    if (!layer.plated) { layer.plates.replaceChildren(); return; }
    const page = areaOf(layer), corners = page?.panes ? layer.runtime.view.measurePaneCorners() : [];
    // (Rounded by the space's background over them; on the theme's own ground, by themselves.)
    const own = hasBackground(layer);
    const front = spaceFrontRow(host.getState(), layer.space, host.windowId);
    layer.plates.replaceChildren(...openingsOf(layer).map((o, i) => {
      const at = doc.createElement('div');
      const radii = own ? [] : corners[i]?.radii ?? o.radii;
      Object.assign(at.style, {
        position: 'absolute', left: `${o.left}px`, top: `${o.top}px`, width: `${o.width}px`, height: `${o.height}px`,
        borderRadius: radii.map((r) => `${r}px`).join(' '),
        backgroundColor: (what === 'own' ? tintOf(page?.panes?.[i]?.id ?? front) : null) ?? page?.under ?? 'Canvas',
      });
      return at;
    }));
  }
  // The window's there: its plate goes, over it.
  function unplate(layer: Layer) {
    clearTimeout(layer.plateTimer!);
    if (!layer.plated || layer.going) return;
    layer.going = true;
    layer.plates.style.transition = `opacity ${PLATE_MS}ms ease-out`;
    layer.plates.style.opacity = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => tell('seen')));
    layer.plateTimer = setTimeout(() => plateGone(layer), PLATE_MS + 20);
  }
  function plateGone(layer: Layer) {
    clearTimeout(layer.plateTimer!);
    layer.plated = layer.going = false;
    layer.plates.style.display = 'none';
    layer.plates.replaceChildren();
    // (Round one window the app's own ground is there now, in the colour told with its place.)
    if (layer.cut && windows.length < 2) layer.ground.style.display = 'none';
    tell('seen', 'gone');
  }
  // Whoever waits for the plate in front (`settled`).
  const waiting: Record<'seen' | 'gone', (() => void)[]> = { seen: [], gone: [] };
  const tell = (...steps: ('seen' | 'gone')[]) => { for (const step of steps) for (const go of waiting[step].splice(0)) go(); };
  let windows: readonly PageBox[] = [], filled = false; // the app's holes, as it last said them
  /** The app's holes for the space it has switched to, in its drawing (`list`): once it's in its place. */
  function holesIn(layer: Layer, list: readonly PageBox[], filled: boolean) {
    // (None while a window is on its way there: not yet.)
    if (layer.plated && !list.length && pageOf(layer.space) !== 'none') return;
    if (layer === front ? gliding?.layer === layer : sliding) { layer.said = { holes: list, filled }; return; }
    layer.said = null;
    layer.cut = true;
    cutAt(layer, list, filled);
    unplate(layer);
  }
  const switchedTo = (layer: Layer) => active(host.getState()) === layer.space;
  function sync(layer: Layer) {
    layer.runtime.setUi(uiFor(layer));
    dress(layer);
    if (!layer.cut || !switchedTo(layer)) uncut(layer);
  }
  function drop(layer: Layer) {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
    if (front === layer) front = null;
    if (asked === layer) asked = null;
    clearTimeout(layer.plateTimer!);
    layer.runtime.destroy();
    layer.el.remove();
    layer.veil.remove();
  }
  const layerOf = (id: string | null | undefined) => {
    const theme = drawnApart(id);
    return theme ? layers.find((l) => l.space === id && l.theme.id === theme) ?? null : null;
  };

  /**
   * A space made ready to come in in a drawing of its own, up to date (`ahead`: only made, brought up to date at the
   * touch). False: the page's own list brings it, or its theme isn't read yet.
   */
  function ready(id: string | null | undefined, ahead = false): boolean {
    const themeId = drawnApart(id);
    if (!id || !themeId) return false;
    const theme = themeFor(themeId);
    if (!theme) return false;
    let layer = layerOf(id);
    if (layer && layer.theme !== theme && !layer.shown) { drop(layer); layer = null; }
    if (!layer) {
      // (Those of the page's own theme go first; then one of the same theme shows this space instead; then the one used
      // longest ago makes room.)
      if (!front) for (const l of [...layers]) if (l.theme.id === live().theme && !l.shown) drop(l);
      const spare = layers.length >= LAYERS + (front ? 1 : 0) ? layers.filter((l) => !l.shown) : [];
      const again = spare.reverse().find((l) => l.theme === theme);
      if (again) {
        again.space = id;
        again.raw = null;
        layer = again;
        sync(layer);
      } else {
        if (spare.length) drop(spare[0]);
        layer = makeLayer(id, theme);
        if (!layer) return false;
        layers.push(layer);
      }
    } else if (ahead) dress(layer);
    else sync(layer);
    layers.splice(layers.indexOf(layer), 1);
    layers.unshift(layer);
    return true;
  }

  /** The themes of the spaces `ids` (the nearest first) read, so any of them, a click's too, comes in in its own. */
  function readThemes(ids: Iterable<string>) {
    const themes = new Set<string>();
    for (const id of ids) {
      const theme = otherTheme(id);
      if (theme) themes.add(theme);
      if (themes.size >= THEMES) break;
    }
    for (const theme of themes) themeFor(theme);
  }

  // ---- the slide ----

  // One in front, in its place: the page's own drawing, the theme before still, is out of sight under it.
  let concealed = false;
  function cover(on = !!front && !(gliding && !gliding.under)) {
    if (on === concealed) return;
    concealed = on;
    conceal(on);
  }
  const width = () => doc.defaultView?.innerWidth || 1;
  function show(layer: Layer, opacity: number) {
    const { style } = layer.el;
    if (style.animation && gliding?.layer !== layer) style.animation = layer.inner.style.animation = '';
    if (!layer.shown) {
      layer.shown = true;
      const z = LOW + 2 * Math.min(300, ++high);
      style.zIndex = String(z);
      layer.veil.style.zIndex = String(z - 1);
      style.visibility = 'visible';
      style.willChange = 'transform, opacity';
      layer.inner.style.willChange = 'transform';
    }
    style.opacity = String(Math.round(opacity * 1000) / 1000);
  }
  /** Its drawing's own way against the sheet's: none where its sidebar leads, else all of it but NUDGE. */
  const against = (layer: Layer) => ((side > 0) === (layer.runtime.vm?.window.side === 'right') ? -(1 - NUDGE / width()) : 0);
  // (By whole pixels: Chromium keeps a layer's text and edges as far between two as they were when it was first moved.)
  const shift = (x: number) => (Math.round(x) ? `translateX(${Math.round(x)}px)` : '');
  /** As a sheet, `q` (0 to 1) of the way over what's shown, which is dimmed as far. */
  function over(layer: Layer, q: number) {
    const { style } = layer.el, veil = layer.veil.style;
    if (!layer.shown) plate(layer);
    show(layer, 1);
    const x = side * (1 - q) * width();
    style.transform = shift(x);
    if (layer.inner.style.animation) layer.inner.style.animation = '';
    layer.inner.style.transform = shift(x * against(layer));
    style.boxShadow = q < 1 ? EDGE : '';
    if (veil.animation) veil.animation = '';
    veil.visibility = q > 0 && q < 1 ? 'visible' : 'hidden';
    veil.opacity = String(Math.round(DIM * q * 1000) / 1000);
  }
  /** Its way from `a` to `b` (as `over`'s `q`) as one animation, its end held; `curve`: its easing. */
  function overBy(layer: Layer, a: number, b: number, ms: number, curve: string) {
    over(layer, b);
    const { style } = layer.el, veil = layer.veil.style, w = width(), other = against(layer);
    style.boxShadow = EDGE;
    for (const [on, part] of [[style, 1], [layer.inner.style, other]] as const) {
      if (!part) continue;
      on.setProperty('--m-next-from', `${Math.round(side * (1 - a) * w * part)}px`);
      on.setProperty('--m-next-to', `${Math.round(side * (1 - b) * w * part)}px`);
      on.animation = `m-next-sheet ${ms}ms ${curve} both`;
    }
    veil.visibility = 'visible';
    veil.setProperty('--m-next-from', String(DIM * a));
    veil.setProperty('--m-next-to', String(DIM * b));
    veil.animation = `m-next-dim ${ms}ms ${curve} both`;
  }
  function hide(layer: Layer) {
    rest(layer);
    if (!layer.shown) return;
    layer.shown = false;
    const { style } = layer.el, veil = layer.veil.style;
    const inner = layer.inner.style;
    style.animation = style.willChange = style.transform = style.boxShadow = veil.animation = inner.animation = inner.transform = inner.willChange = '';
    style.visibility = veil.visibility = 'hidden';
    style.opacity = '0';
    layer.said = null;
    layer.cut = false;
    if (layer.plated) plateGone(layer);
  }
  /** Its moving parts at rest, its slot as it was. */
  function rest(layer: Layer) {
    const { slot } = layer;
    if (!slot) return;
    layer.slot = null;
    for (const p of slot.panes) for (const k of ['transform', 'animation', '--m-next-from', '--m-next-to']) p.style.removeProperty(k);
    slot.el.classList.remove('m-swiping');
    closeSlot(slot);
  }
  function slotOf(layer: Layer): SwipeSlot | null {
    // (Its list drawn anew mid-slide: measured again.)
    if (layer.slot && !layer.slot.panes.every((p) => p.isConnected)) rest(layer);
    if (!layer.slot) {
      const el = layer.runtime.view.marked('m-swipe', 'spaces')[0] as HTMLElement | undefined;
      if (!el) return null;
      layer.slot = openSlot(el);
      el.classList.add('m-swiping');
    }
    return layer.slot;
  }
  /** Its moving parts `at` slots away (0: in place). */
  function move(layer: Layer, at: number) {
    const slot = slotOf(layer);
    if (!slot) return;
    for (const p of slot.panes) {
      if (p.style.animation) p.style.animation = '';
      p.style.transform = `translateX(${Math.round(at * slot.width * 10) / 10}px)`;
    }
  }
  /** Who takes part toward `to` (null: past the ends): the space coming in, the one in front; whether it comes as a
   *  sheet (another theme than the one on screen), or by its list alone. */
  function parts(to: string | null) {
    const at = layerOf(to), top = at === front ? null : at;
    return { top, base: front, sheet: !!top && top.theme.id !== seen() };
  }

  /** A slide begins (a swipe's, a click's), from the space shown. */
  function begin() {
    sliding = true;
    fading = null;
    clearTimeout(frontTimer!);
  }
  /**
   * The slide with the space shown `at` of a slot from its place (> 0: to the right, the previous space coming in), `to`
   * the space that way. How much of it is in (0 to 1); null: the page's own slide alone.
   */
  function place(at: number, to: string | null): number | null {
    fading = null;
    const { top, base, sheet } = parts(to);
    for (const l of layers) if (l !== top && l !== base && l !== gliding?.under) hide(l);
    cover();
    if (!top && !base) { coming = null; return null; }
    const q = Math.min(1, Math.abs(at));
    side = at > 0 ? -1 : 1;
    // (Under a sheet everything stays as it is.)
    if (base) { show(base, 1); if (sheet) rest(base); else move(base, at); }
    coming = top;
    if (!top) return 0;
    if (sheet) { over(top, q); return q; }
    if (base?.plated && !top.plated && !top.cut) plate(top);
    show(top, fadeAt(q));
    move(top, at + side);
    return fadeAt(q);
  }
  /** As `place` says, nothing moved (a settle under way moves it: `settle`). */
  function shows(at: number, to: string | null): number | null {
    const { top, base, sheet } = parts(to);
    if (!top) return base ? 0 : null;
    const q = Math.min(1, Math.abs(at));
    if (sheet) return q;
    return fading ? fading.from + (fading.to - fading.from) * smooth((performance.now() - fading.at) / fading.ms) : fadeAt(q);
  }
  /** Where the sheet is drawn this instant, as `place`'s `at`; null: none is under way toward `to`. */
  function drawn(to: string | null): number | null {
    const { top, sheet } = parts(to);
    if (!top || !sheet || !top.shown) return null;
    const x = /matrix\(([^)]+)\)/.exec(doc.defaultView!.getComputedStyle(top.el).transform)?.[1].split(',')[4];
    return -side * (1 - Math.min(1, Math.abs(parseFloat(x ?? '0')) / width()));
  }
  /**
   * The settle from `from` to `end` (of a slot), `ms` long, `points` its curve (0 to 1, evenly spaced in time). `timed`:
   * a click's or a key's slide of the list, two thirds of the way in by its second frame (Arc's switch): the layer comes
   * in over FADE_MS instead.
   */
  function settle(from: number, end: number, to: string | null, ms: number, points: readonly number[] | null, timed = false) {
    const { top, base, sheet } = parts(to);
    if (!top && !base) return;
    if (!ms || !points?.length) { place(end, to); return; }
    const curve = `linear(${points.join(', ')})`;
    side = (end || from) > 0 ? -1 : 1;
    coming = top;
    if (top && sheet) {
      if (base) { show(base, 1); rest(base); }
      const part = (x: number) => (x * side > 0 ? 0 : Math.min(1, Math.abs(x)));
      overBy(top, part(from), part(end), ms, curve);
      return;
    }
    // (The layer's own, from the slide's place at each point: nothing of a space on the other side.)
    const fadeMs = timed ? Math.min(ms, FADE_MS) : ms;
    const fade = () => {
      if (timed) {
        fading = { from: fadeAt(Math.abs(from)), to: fadeAt(Math.abs(end)), at: performance.now(), ms: fadeMs };
        return `linear(${STEPS.map((t) => Math.round((fading!.from + (fading!.to - fading!.from) * smooth(t)) * 1000) / 1000).join(', ')})`;
      }
      return `linear(${points.map((p) => {
        const x = from + (end - from) * p;
        return Math.round(fadeAt(x * side > 0 ? 0 : Math.min(1, Math.abs(x))) * 1000) / 1000;
      }).join(', ')})`;
    };
    const run = (layer: Layer, a: number, b: number, opacity: string | null) => {
      show(layer, 1);
      move(layer, b);
      const slot = layer.slot;
      for (const p of slot?.panes ?? []) {
        p.style.setProperty('--m-next-from', `${a * slot!.width}px`);
        p.style.setProperty('--m-next-to', `${b * slot!.width}px`);
        p.style.animation = `m-next-slide ${ms}ms ${curve} both`;
      }
      if (opacity) layer.el.style.animation = `m-next-fade ${fadeMs}ms ${opacity} both`;
    };
    if (top) run(top, from + side, end + side, fade());
    if (base) run(base, from, end, null);
  }
  /**
   * The slide is over, `id` the space shown: one drawn apart stays in front until the page has drawn it. `left`: that
   * much of its way (0 to 1) still to go, the fingers on already (a sheet caught past the middle): it goes by itself.
   */
  function land(id: string | null, left = 0) {
    endGlide();
    sliding = false;
    fading = coming = null;
    const before = front, next = layerOf(id);
    front = next?.shown ? next : null; // (switched to without its slide: the page draws it as before)
    clearTimeout(frontTimer!);
    if (!front) high = 0;
    if (front && front !== before && left > 0) {
      gliding = { layer: front, under: before, timer: setTimeout(endGlide, GLIDE_MS) };
      for (const l of layers) if (l !== front && l !== before) hide(l);
      overBy(front, 1 - left, 1, GLIDE_MS, GLIDE);
      cover();
    } else arrive();
    if (front) frontTimer = setTimeout(() => { if (!sliding && front) { log?.(`the next space's own theme let go: its theme never came`); release(); } }, FRONT_MAX_MS);
    if (asked && asked !== front) asked = front;
    if (asked) tellAsked(); else unhold();
  }
  function endGlide() {
    if (!gliding) return;
    clearTimeout(gliding.timer);
    gliding = null;
    arrive();
  }
  /** The one in front in its place: nothing under it is seen from here, and its window comes in once it's there. */
  function arrive() {
    for (const l of layers) if (l !== front && l !== coming) hide(l);
    cover();
    const at = front;
    if (!at) return;
    show(at, 1);
    if (!sliding) rest(at);
    at.el.style.transform = at.el.style.boxShadow = at.veil.style.animation = at.inner.style.animation = at.inner.style.transform = '';
    at.veil.style.visibility = 'hidden';
    if (at.said) holesIn(at, at.said.holes, at.said.filled);
    if (at.plated && !at.going) {
      // (A space with nothing of its own in front: the window that stays, there already.)
      clearTimeout(at.plateTimer!);
      const stays = pageOf(at.space) === 'stays';
      at.plateTimer = setTimeout(() => { if (stays && windows.length) { at.cut = true; cutAt(at, windows, filled); } unplate(at); }, stays ? PLATE_MS : PLATE_MAX_MS);
    }
    home();
  }
  /** One in front in the page's own theme (a run of swipes that came back to it): no theme of its own comes for it. It
   *  goes once the page has drawn its space. */
  let homing = false;
  function home() {
    const at = front;
    const there = () => front === at && !!at && !sliding && !gliding && at.theme.id === live().theme && live().space === at.space && switchedTo(at);
    if (homing || !there()) return;
    homing = true;
    void settled('gone').then(() => requestAnimationFrame(() => { homing = false; if (there()) release(); }));
  }
  /** Once the window is seen in the one in front (`seen`: its plate on its way out), or its plate has gone. */
  function settled(step: 'seen' | 'gone' = 'gone'): Promise<void> {
    if (!front?.plated) return Promise.resolve();
    return new Promise((resolve) => { waiting[step].push(resolve); });
  }

  // ---- its page area ----

  function unhold() {
    asked = null;
    if (!holding) return;
    holding = false;
    host.holdLayout(false);
    remeasure();
  }
  /**
   * A drawing's page area for the space `id`, one for a hosted window where that space will have one, whatever the app
   * hosts now: it places a window only at an area said to be for one (from a space with nothing in front, the area went
   * unused until the app had answered and the page was measured again, tools/app-tests/e2e-hosted.swift, 2026-12-27).
   */
  function areaFor(id: string, of: Layer | null): Geometry | null {
    const g = of ? areaOf(of) : measure(null);
    return g && { ...g, pageHosted: pageOf(id) !== 'none' };
  }
  function tellAsked() {
    const g = asked && areaFor(asked.space, asked);
    if (g) host.reportLayout(g, { motion: true });
  }
  /**
   * The space `id` asked of the app: the page area it'll have, to go with the request (its windows placed once, there);
   * null: the page's own. Told as any layout after it (`told`).
   */
  function ask(id: string): Geometry | null {
    const layer = sliding || front ? layerOf(id) : null;
    if (!layer?.shown) {
      if (!holding) return null;
      asked = null;
      return areaFor(id, null);
    }
    asked = layer;
    holding = true;
    host.holdLayout(true);
    sync(layer);
    return areaFor(id, layer);
  }
  function told() {
    if (asked) tellAsked(); else unhold();
  }

  /** The page's state or its page changed: what's on screen drawn again. */
  function stateChanged() {
    for (const l of layers) if (l.shown) {
      sync(l);
      if (sliding && l.slot && !l.slot.panes.every((p) => p.isConnected)) rest(l);
    }
    // (Another space shown meanwhile, not by a slide: its own drawing.)
    if (front && !sliding && live().space !== front.space) release();
    else home();
  }
  /** What's in front goes, the page's own drawing under it (a slide on from it: once that has landed, `home`). */
  function release() {
    if (sliding) return;
    clearTimeout(frontTimer!);
    if (gliding) clearTimeout(gliding.timer);
    gliding = front = null;
    high = 0;
    cover();
    for (const l of layers) hide(l);
    while (layers.length > LAYERS) drop(layers[layers.length - 1]);
    unhold();
  }

  // The landed layer is a drawing: a press meanwhile isn't one on the page's own under it.
  const presses = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const;
  const swallow = (e: Event) => { if (front && !sliding) { e.preventDefault(); e.stopImmediatePropagation(); } };
  for (const type of presses) doc.addEventListener(type, swallow, true);

  return {
    otherTheme, ready, readThemes, begin, place, shows, drawn, settle, land, settled, ask, told, stateChanged, release,
    /** The page draws the front space's theme now (`theme`): its own layout told from here, `release` once it's drawn. */
    taking(theme: string) {
      if (!front || front.theme.id !== theme) return false;
      cover(false);
      asked = null;
      if (holding) { holding = false; host.holdLayout(false); }
      return true;
    },
    groundHoles(list: readonly PageBox[], fill: boolean) {
      windows = list;
      filled = fill;
      for (const l of layers) if (l.shown && switchedTo(l)) holesIn(l, list, fill);
    },
    /** Whether a space comes in in a drawing of its own (made: `ready`). */
    has: (id: string | null | undefined) => !!layerOf(id),
    /** Whether it comes over what's shown as a sheet, which stays as it is under it. */
    comesOver: (id: string | null | undefined) => parts(id ?? null).sheet,
    /** The space in front in its own theme, the page's own drawing under it still another's; null: none. */
    get front() { return front ? { space: front.space, theme: front.theme.id } : null; },
    /** A click's fade goes on by the clock (`shows` changes though the slide stands). */
    get timed() { return !!fading; },
    /** A slide with one of them, or one in front. */
    get active() { return !!front || (sliding && layers.some((l) => l.shown)); },
    /** The themes drawn here now (kept read while they are). */
    uses: (theme: LoadedTheme) => layers.some((l) => l.theme === theme),
    /** For the tests: each one kept, its layer, its drawing. */
    get layers() { return layers.map((l) => ({ space: l.space, theme: l.theme.id, el: l.el, runtime: l.runtime, shown: l.shown })); },
    destroy() {
      clearTimeout(frontTimer!);
      pageDark?.removeEventListener?.('change', schemeChanged);
      for (const type of presses) doc.removeEventListener(type, swallow, true);
      if (gliding) clearTimeout(gliding.timer);
      gliding = front = null;
      cover();
      tell('seen', 'gone');
      for (const l of [...layers]) drop(l);
      if (fadeSheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== fadeSheet);
    },
  };
}
