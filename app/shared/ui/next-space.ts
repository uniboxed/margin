// A space whose theme isn't the one on screen, drawn in its own theme while it slides in (decisions/
// 2026-12-27-the-next-space-in-its-own-theme.md): switching between two themes is then the one slide it is within a
// theme. Before, the slide was drawn by the theme on screen, and the other theme came once it had landed: a hold for the
// fingers, the old theme's picture over the window, the new one drawn, its transition: about a second in all.
//
// A still drawing of the whole window (ui/runtime.ts `still`: the same runtime, no listeners, nothing asked of the app
// but its reads) in a layer over the page's own, made ahead while nothing goes on and kept, hidden, up to date at the
// touch. In the slide its list moves beside the one shown and the layer comes in with it (`fadeAt`), so what stays in
// place (favorites, the bar, the page card) goes from one theme to the other as the fingers move. Asked for (the lift),
// its page area is the one told to the app, so windows are placed once, where they stay. Landed, it stays in front
// (`front`) until the page has drawn the theme under it, then goes: the same picture, nothing seen.
//
// A run of swipes goes on over it: the space in front is then the one swiped from, and one in the page's own theme comes
// in by this layer going. Its slide's steps are the swipe's own (behaviors/swipe.ts), its settle one CSS animation of
// each moving part and one of the layer, on the same curve.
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
// At most this many kept (the two spaces beside the one shown).
const LAYERS = 2;
// Of the other spaces' themes, this many read ahead (with the page's own, those host/overlay.ts keeps).
const THEMES = 3;
// What the still drawing may ask of the app: where a space's list was scrolled to.
const READS = new Set(['sidebarScroll']);
const TAG = 'margin-next-space';
const SLIDE = '@keyframes m-next-slide { from { transform: translateX(var(--m-next-from)); } to { transform: translateX(var(--m-next-to)); } }';
const FADE = '@keyframes m-next-fade { from { opacity: 0; } to { opacity: 1; } }';
const REST = 'position:fixed;inset:0;display:block;margin:0;padding:0;border:0;pointer-events:none;contain:strict;visibility:hidden;opacity:0;z-index:2147483000;';

type Layer = {
  el: HTMLElement, root: ShadowRoot, runtime: Runtime, theme: LoadedTheme, space: string,
  /** The state it's drawn from, and the page's it was made of. */
  raw: unknown, state: ReturnType<Host['getState']>,
  slot: SwipeSlot | null, shown: boolean,
  /** The colour between its panes, for a space with no background of its own (the app's own ground there at rest). */
  between: HTMLElement,
  /** Whether its ground is cut at the app's holes: those said since the app switched to its space. */
  cut: boolean,
  /** The light or dark its sheets are made for, the page's own being the other; null: the page's (the theme's own sheets). */
  scheme: Scheme | null, made: CSSStyleSheet[],
};

export type NextSpaces = ReturnType<typeof createNextSpaces>;

/** Where two page areas are both (a corner as round as the rounder of theirs); null: nowhere. */
export function bothAreas(a: PageBox, b: PageBox): PageBox | null {
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top);
  const width = Math.min(a.left + a.width, b.left + b.width) - left, height = Math.min(a.top + a.height, b.top + b.height) - top;
  return width > 0 && height > 0 ? { left, top, width, height, radii: a.radii.map((r, i) => Math.max(r, b.radii[i] ?? 0)) } : null;
}

export function createNextSpaces({ doc, host, make, on, themeFor, live, openings, measure, remeasure, conceal, log }: {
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
  /** Where windows show in a drawing (null: the page's own): its page area, or a split's panes; none: it has none. */
  openings(runtime: Runtime | null): PageBox[],
  /** A drawing's page area as the page tells it to the app (its corners' colours too); null: the page's own. */
  measure(runtime: Runtime | null): Geometry | null,
  /** The page's own layout told again. */
  remeasure(): void,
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

  // What the app will have in a space's page area: its own window, one of the space shown now that stays (a space with
  // nothing in front: the core's `setSpace` with no item leaves the hosted windows as they are), or nothing (the launcher).
  // (Drawn as the launcher whatever stayed, a split went dark for 0.3 s and came back, 2026-12-27.)
  const pageHosted = () => (host as { pageHosted?: boolean }).pageHosted === true;
  const pageOf = (space: string) => (spaceFrontRow(host.getState(), space, host.windowId) != null ? 'own' : pageHosted() ? 'stays' : 'none');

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
          layer.state = raw && host.windowId != null && active(raw) !== layer.space
            ? { ...raw, activeSpaceByWindow: { ...raw.activeSpaceByWindow, [host.windowId]: layer.space } } : raw;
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
    for (const k of ['pageOpening', 'pageOpeningBundleId', 'pagePicture', 'pageQuiet']) now(k, () => null);
    return out;
  }

  // What the still drawing follows of the page's own UI: the sidebar and its folded groups; the row its space puts in
  // front, once it's asked for (as the page lights it).
  function uiFor(layer: { space: string }): Partial<UiState> & Record<string, any> {
    const { ui } = live();
    return {
      sidebar: ui.sidebar, foldedPins: ui.foldedPins, focused: ui.focused,
      switchingTo: asked && asked.space === layer.space ? spaceFrontRow(host.getState(), layer.space, host.windowId) : null,
    };
  }

  function makeLayer(space: string, theme: LoadedTheme): Layer | null {
    const el = doc.createElement(TAG);
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    el.setAttribute('style', REST);
    const root = el.attachShadow({ mode: 'closed' });
    const sheet = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
    sheet.replaceSync(SLIDE);
    root.adoptedStyleSheets = [sheet];
    if (!fadeSheet) {
      fadeSheet = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
      fadeSheet.replaceSync(FADE);
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, fadeSheet];
    }
    const between = doc.createElement('div');
    between.setAttribute('style', 'position:fixed;inset:0;z-index:-1;display:none');
    root.append(between);
    doc.documentElement.append(el);
    const layer = { el, root, theme, space, between, raw: null, state: null, slot: null, shown: false, cut: false, scheme: null, made: [] } as unknown as Layer;
    let runtime: Runtime | null = null;
    try {
      runtime = make({ host: hostFor(layer, () => runtime), theme, container: root, ui: uiFor(layer), still: true, onWarn: () => {} });
    } catch (e) {
      el.remove();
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
  // Its ground until the app says its holes for its space: cut where its own windows will be and where one is now (that
  // one shows there until its own is in), at its own alone once the app has switched to it; whole for a space with nothing
  // there. (Cut at either alone, a strip of the space shown came through beside the card where the two themes' cards
  // differ; at the page area for a split's panes, the line between them stayed as it was till the end: 2026-12-27.)
  let windows: readonly PageBox[] = []; // the app's holes, as it last said them
  function uncut(layer: Layer) {
    layer.cut = false;
    const what = pageOf(layer.space);
    if (what === 'none') { cutAt(layer, []); return; }
    const own = openings(layer.runtime);
    const others = front && front !== layer && !front.cut ? openings(front.runtime) : pageHosted() && windows.length ? windows : openings(null);
    const both = what === 'own' && switchedTo(layer) ? []
      : own.flatMap((o) => others.map((n) => bothAreas(o, n))).filter((b) => b != null);
    cutAt(layer, both.length ? both : own.length > 1 ? own : null);
  }
  function cutAt(layer: Layer, holes: readonly PageBox[] | null, filled = false) {
    layer.runtime.groundHoles(holes, filled);
    const { style } = layer.between;
    const page = holes && holes.length > 1 && !drawsBackground(host.getState()?.spaces?.find((s) => s.id === layer.space)?.background) ? measure(layer.runtime) : null;
    const color = page?.fills?.find((c) => typeof c === 'string') ?? page?.under; // (none round a square page: its loader's)
    style.display = color ? 'block' : 'none';
    if (!page || !color) return;
    const { insets: i, container: c } = page;
    style.backgroundColor = color;
    style.clipPath = `path(evenodd, 'M${i.left} ${i.top}H${c.width - i.right}V${c.height - i.bottom}H${i.left}Z${cutOutAll(0, 0, holes!)}')`;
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
    layer.runtime.destroy();
    layer.el.remove();
  }
  const layerOf = (id: string | null | undefined) => {
    const theme = otherTheme(id);
    return theme ? layers.find((l) => l.space === id && l.theme.id === theme) ?? null : null;
  };

  /**
   * A space of another theme made ready to come in, drawn up to date (`ahead`: only made, brought up to date at the
   * touch). False: the page's own theme draws it, or its theme isn't read yet.
   */
  function ready(id: string | null | undefined, ahead = false): boolean {
    const themeId = otherTheme(id);
    if (!id || !themeId) return false;
    const theme = themeFor(themeId);
    if (!theme) return false;
    let layer = layerOf(id);
    if (layer && layer.theme !== theme && !layer.shown) { drop(layer); layer = null; }
    if (!layer) {
      // (Those of the page's own theme go first; then one of the same theme shows this space instead; then the one used
      // longest ago makes room.)
      for (const l of [...layers]) if (l.theme.id === live().theme && !l.shown) drop(l);
      const spare = layers.length >= LAYERS ? layers.filter((l) => !l.shown) : [];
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

  // One of them all the way in: the page's own drawing under it goes out of sight. Its ground is cut where its own page
  // is, and a theme whose page area is another (a bar over it, another sidebar's width) showed through there, over the
  // window, until its drawing was replaced (seen in tests/theme/next-space.test.ts, 2026-12-27). Not before the app has
  // switched to its space: until then its ground is cut within the page area shown now (`uncut`), and what's there stays
  // (Settings gone early left the window's bare ground there for three frames, dark, then white: 2026-12-27).
  let whole: (Layer | null)[] = [], concealed = false;
  function cover(...by: (Layer | null)[]) {
    whole = by;
    const on = whole.some((l) => l && switchedTo(l));
    if (on === concealed) return;
    concealed = on;
    conceal(on);
  }
  function show(layer: Layer, opacity: number, above: boolean) {
    const { style } = layer.el;
    if (style.animation) style.animation = '';
    if (!layer.shown) { layer.shown = true; style.visibility = 'visible'; style.willChange = 'opacity'; }
    style.opacity = String(Math.round(opacity * 1000) / 1000);
    style.zIndex = above ? '2147483001' : '2147483000';
  }
  function hide(layer: Layer) {
    rest(layer);
    if (!layer.shown) return;
    layer.shown = false;
    const { style } = layer.el;
    style.animation = style.willChange = '';
    style.visibility = 'hidden';
    style.opacity = '0';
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
  /** Who takes part toward `to` (null: past the ends): the space coming in, the one in front. */
  function parts(to: string | null) {
    const top = layerOf(to);
    return { top: top === front ? null : top, base: front, back: !!to && !otherTheme(to) };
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
    const { top, base, back } = parts(to);
    for (const l of layers) if (l !== top && l !== base) hide(l);
    if (!top && !base) { cover(); return null; }
    const q = Math.min(1, Math.abs(at)), side = at > 0 ? -1 : 1;
    cover(back ? null : base, fadeAt(q) >= 1 ? top : null);
    if (top) { show(top, fadeAt(q), true); move(top, at + side); }
    if (base) { show(base, back ? fadeAt(1 - q) : 1, false); move(base, at); }
    return back ? 1 - fadeAt(1 - q) : fadeAt(q);
  }
  /** As `place` says, nothing moved (a settle under way moves it: `settle`). */
  function shows(at: number, to: string | null): number | null {
    const { top, base, back } = parts(to);
    if (!top && !base) return null;
    const q = Math.min(1, Math.abs(at));
    const now = fading ? fading.from + (fading.to - fading.from) * smooth((performance.now() - fading.at) / fading.ms) : fadeAt(back ? 1 - q : q);
    cover(back ? null : base, now >= 1 ? top : null);
    return back ? 1 - now : now;
  }
  /**
   * The settle from `from` to `end` (of a slot), `ms` long, `points` its curve (0 to 1, evenly spaced in time). `timed`:
   * a click's or a key's slide, two thirds of the way in by its second frame (Arc's switch): the layer comes in over
   * FADE_MS instead, or one theme would be the other between two frames.
   */
  function settle(from: number, end: number, to: string | null, ms: number, points: readonly number[] | null, timed = false) {
    const { top, base, back } = parts(to);
    if (!top && !base) return;
    if (!ms || !points?.length) { place(end, to); return; }
    const side = (end || from) > 0 ? -1 : 1;
    const curve = `linear(${points.join(', ')})`;
    // (The layer's own, from the slide's place at each point: nothing of a space on the other side.)
    const fadeMs = timed ? Math.min(ms, FADE_MS) : ms;
    const fade = (of: (q: number) => number) => {
      if (timed) {
        fading = { from: of(Math.abs(from)), to: of(Math.abs(end)), at: performance.now(), ms: fadeMs };
        return `linear(${STEPS.map((t) => Math.round((fading!.from + (fading!.to - fading!.from) * smooth(t)) * 1000) / 1000).join(', ')})`;
      }
      return byPlace(of);
    };
    const byPlace = (of: (q: number) => number) => `linear(${points.map((p) => {
      const x = from + (end - from) * p;
      return Math.round(of(x * side > 0 ? 0 : Math.min(1, Math.abs(x))) * 1000) / 1000;
    }).join(', ')})`;
    const run = (layer: Layer, a: number, b: number, opacity: string | null, above: boolean) => {
      show(layer, 1, above);
      move(layer, b);
      const slot = layer.slot;
      for (const p of slot?.panes ?? []) {
        p.style.setProperty('--m-next-from', `${a * slot!.width}px`);
        p.style.setProperty('--m-next-to', `${b * slot!.width}px`);
        p.style.animation = `m-next-slide ${ms}ms ${curve} both`;
      }
      if (opacity) layer.el.style.animation = `m-next-fade ${fadeMs}ms ${opacity} both`;
    };
    if (top) run(top, from + side, end + side, fade(fadeAt), true);
    if (base) run(base, from, end, back ? fade((q) => fadeAt(1 - q)) : null, false);
  }
  /** The slide is over, `id` the space shown: one of another theme stays in front until its theme is drawn. */
  function land(id: string | null) {
    sliding = false;
    fading = null;
    front = layerOf(id);
    if (front && !front.shown) front = null; // (switched to without its slide: the page draws it as before)
    for (const l of layers) if (l !== front) hide(l);
    clearTimeout(frontTimer!);
    if (front) {
      show(front, 1, false);
      rest(front);
      frontTimer = setTimeout(() => { if (!sliding && front) { log?.(`the next space's own theme let go: its theme never came`); release(); } }, FRONT_MAX_MS);
    }
    cover(front);
    if (asked && asked !== front) asked = front;
    if (asked) tellAsked(); else unhold();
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
  function areaFor(id: string, of: Runtime | null): Geometry | null {
    const g = measure(of);
    // (The app's own ground, seen between a split's panes, keeps the colour of the space shown till the slide is over:
    // the drawing brings the next one's in. It was the next one's at once, 2026-12-27.)
    return g && { ...g, pageHosted: pageOf(id) !== 'none', ...(of && sliding ? { fills: measure(null)?.fills ?? null } : {}) };
  }
  function tellAsked() {
    const g = asked && areaFor(asked.space, asked.runtime);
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
    return areaFor(id, layer.runtime);
  }
  function told() {
    if (asked) tellAsked(); else unhold();
  }

  /** The page's state or its page changed: what's on screen drawn again. */
  function stateChanged() {
    cover(...whole);
    for (const l of layers) if (l.shown) {
      sync(l);
      if (sliding && l.slot && !l.slot.panes.every((p) => p.isConnected)) rest(l);
    }
    // (Another space shown meanwhile, not by a slide: its own drawing.)
    if (front && !sliding && live().space !== front.space) release();
  }
  /** What's in front goes, the page's own drawing under it. */
  function release() {
    clearTimeout(frontTimer!);
    front = null;
    if (sliding) return;
    cover();
    for (const l of layers) hide(l);
    unhold();
  }

  // The landed layer is a drawing: a press meanwhile isn't one on the page's own under it.
  const presses = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const;
  const swallow = (e: Event) => { if (front && !sliding) { e.preventDefault(); e.stopImmediatePropagation(); } };
  for (const type of presses) doc.addEventListener(type, swallow, true);

  return {
    otherTheme, ready, readThemes, begin, place, shows, settle, land, ask, told, stateChanged, release,
    /** The page draws the front space's theme now (`theme`): its own layout told from here, `release` once it's drawn. */
    taking(theme: string) {
      if (!front || front.theme.id !== theme) return false;
      cover();
      asked = null;
      if (holding) { holding = false; host.holdLayout(false); }
      return true;
    },
    groundHoles(list: readonly PageBox[], filled: boolean) {
      windows = list;
      for (const l of layers) if (switchedTo(l)) { l.cut = true; cutAt(l, list, filled); }
    },
    /** Whether a space comes in in its own theme (made: `ready`). */
    has: (id: string | null | undefined) => !!layerOf(id),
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
      cover();
      for (const l of [...layers]) drop(l);
      if (fadeSheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== fadeSheet);
    },
  };
}
