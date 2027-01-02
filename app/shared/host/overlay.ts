// The page Margin.app draws its UI with (on the Mac, Margin's own window:
// app/platforms/macos/shell/MarginWindowController.swift; the overlay over a
// browser's window was removed 2026-11-16, and is still the Windows shell's): the
// UI runtime (app/shared/ui/runtime.ts) drawing the theme around the page
// slot, with the app's host
// (app/shared/ui/host-app.ts). Built into dist/app/overlay.js (scripts/
// build.js), served at margin-app://app/ with a policy that allows no
// network (app/platforms/macos/shell/OverlayWebView.swift).
//
// It asks the app for its window, the state and the theme (`hello`), draws,
// says it's drawn (`ready`: the app shows the overlay only then), and from
// then on tells the app where the page slot is (`layout`, through the host),
// what the theme draws over it that takes the pointer (`hits`), and when a
// text field of Margin's has the keyboard (`focus`: the overlay becomes a
// key panel without making Margin the active app, once it's shown; the app
// says `shown` as it shows and `blur` when the field must let go). It says what the copy
// tells it about the window's pages (ui/app-feedback.ts): Margin's notices,
// in the theme's guarded notice part, their buttons going back to the copy;
// the trackpad gestures' feedback; which tabs are loading (through the host).
//
// In Margin's own window (the hello's `host` 'app-window': app/platforms/macos/shell/MarginWindowController.swift)
// the same page draws the whole app: its mode is the window's (windowed or full screen), it says where the theme
// draws the window's buttons and its drag regions (`chrome`), a layer over the whole window (the palette's) takes the
// pointer there (hitRects keepEqual), it never says it's reconnecting to a browser, and with
// no theme package from the app it draws Arcadia, bundled beside it, as its own (no notice: nothing failed).
import { hoverAttribute, markHover } from '../ui/hover-marks.ts';
import { prepareControlRules } from '../ui/control-rules.ts';
import { panelAt } from '../ui/panel-root.ts';
import { createRuntime } from '../ui/runtime.ts';
import type { Host } from '../ui/host.ts';
import { createNextSpaces, type NextSpaces, type StillHost } from '../ui/next-space.ts';
import { createGestureMotion } from '../ui/gesture-motion.ts';
import { isPackaged } from '../ui/themes/packages.ts';
import { loadTheme, encodeStoredTheme, type CleanTheme, type LoadedTheme } from '../ui/theme-loader.ts';
import { checkDrawing, turnOffFailed } from '../ui/theme-code/ask.ts';
import { wearing, wornId } from '../ui/theme-names.ts';
import { themeOwnSettings, wantsSystemMaterials } from '../ui/theme-schema.ts';
import { readThemeFile } from '../ui/theme-import.ts';
import { motionSummary } from '../ui/theme-motion.ts';
import { createPreviewBar } from '../ui/theme-preview.ts';
import { showFromAsk } from './ask-show.ts';
import { accessOf, settingsFields, storeKey, storeWords } from '../ui/settings-form.ts';
import { briefKey, previewReply, calendarReply, briefActivity } from '../ui/brief-settings.ts';
import { chromeRects, cornerFill, createAppHost, hitRects, sidebarFixed } from '../ui/host-app.ts';
import type { Geometry } from '../ui/host.ts';
import { createAppNotices, createGestureFeedback, gestureInsets } from '../ui/app-feedback.ts';
import { describeSwitchRun } from '../../../extension/shared/switching.ts';
import { cycleSpace } from '../../../extension/shared/view.ts';
import { pickBridge } from '../ui/overlay-bridge.ts';
import { createMaterials } from './materials.ts';
import { watchScriptErrors } from './script-errors.ts';
import { numberedAction, numberedRows, togglePin } from '../ui/shortcut-targets.ts';
import { nextSplitPane } from '../ui/behaviors/split.ts';
import { cardParts, circleAt, holeOf, keptSize, mixLayout, motionBegins, motionOver, moveCard, revealCircle, sharedCard, revealDuration, type Cover } from '../ui/space-switch-motion.ts';
import { pickTransition, usesEffects } from '../ui/space-transitions.ts';
import { edgeOn } from '../ui/sidebar-side.ts';
import { spaceDark, spaceThemeId } from '../ui/space-theme.ts';
import { appearanceOf } from '../ui/background-look.ts';
import { ownMenusOnly } from '../ui/own-menus.ts';

// WebKit's handler on the Mac, WebView2's on Windows (ui/overlay-bridge.ts).
const bridge = pickBridge(globalThis);
// Margin.app's window reads what its page says as the JSON it is (its hello's `saidText`: margin-core reads each op
// as it comes, no object made of it first): each op's body as its text then, but the hello's, a request's (`send`,
// answered), the appearance's, a layout report's (its own text already: `layoutText`) and what the window reads
// itself, before the core (a split's preview, a cover, a space's theme, the tabs selected, the ground above the window, how its
// first drawing went, the theme's look for what's drawn outside the page). One missing here never reaches it
// (tests/ui-host-app.test.ts reads both lists).
let saidText = false;
const OWN_BODY = new Set(['hello', 'send', 'appearance', 'layout', 'cover', 'themePackage', 'tabSelection', 'topGround', 'ready', 'ownLook']);
const post = (op: string, body: Record<string, any> = {}): Promise<any> => {
  if (!bridge) return Promise.reject(new Error('no app'));
  return bridge(saidText && !OWN_BODY.has(op) ? { op, json: JSON.stringify(body) } : { op, ...body });
};
const log = (level: 'note' | 'warn' | 'error', ...args: any[]) => { void post('log', { level, text: args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ') }).catch(() => {}); };

let host: ReturnType<typeof createAppHost> | null = null;
watchScriptErrors((at) => host?.perform?.('scriptError', { at }));
let runtime: ReturnType<typeof createRuntime> | null = null;
let theme: any = null;
let saidReady = false;
let mounting: Promise<unknown> = Promise.resolve();
// The themes the app sent not done with yet (each drawn, skipped, or given way and drawn later): `marginApp.stats()`.
let swapsPending = 0;
// Margin's notices and the gestures' feedback, kept here: a runtime made
// again (another theme) shows them as they are.
const notices = createAppNotices({
  show: (notice) => runtime?.setUi({ notice }),
  send: (type, payload) => host?.send(type, payload),
  frontTab: () => host?.frontTabId ?? null,
  // The overlay's own notice (a theme it couldn't draw): Settings opens at the Theme row, which says why and changes it.
  local: (kind, action) => {
    // (Over an open command bar the other buttons leave it as it is: this one's page would come up behind it.)
    if (kind === 'theme-failed' && action === 'settings') { runtime?.closePalette(); runtime?.dispatch('settings.show', { id: 'themeStore' }, 'behavior'); }
    // Margin.app's picker on Safari's folder (app/engines/webkit/safari/SafariFolderGrant.swift).
    if (kind === 'safari-profile' && action === 'allow') void host?.send('allowSafariProfiles', {});
    // Why Margin has no Desktop of its own: the page of System Settings that helps.
    if (kind.startsWith('desktop-') && (action === 'access' || action === 'desktop')) host?.perform?.('browser.fix', { browser: 'margin', action });
    // Margin's links from other apps (margin-core session/links.rs): a rule's link moved back to the space it was opened
    // from; the question about the default browser answered once, whatever the answer (Use Margin: the OS's own
    // setting, macOS's changed by Margin.app, which asks the person to confirm; Windows' page in Settings opened).
    if (kind === 'link-routed' && action === 'change') runtime?.dispatch('library.section', 'routing', 'behavior');
    if (kind === 'unused-tabs' && action === 'open') runtime?.dispatch('library.section', 'archive', 'behavior');
    if (kind === 'unused-tabs' && action === 'keep') runtime?.dispatch('settings.show', { id: 'archiveAfterHours' }, 'behavior');
    if (kind === 'link-routed' && action === 'here') void host?.send('linkHere', {});
    // The person's downloads shown from now on (Downloads.swift; macOS asks for the folder itself).
    if (kind === 'downloads' && action === 'show') void host?.send('downloads', { allow: true });
    // Margin's own updates (app/platforms/macos/updates/): the notice's button does what Settings' does.
    if (kind.startsWith('update-') && ['restart', 'go', 'fetch', 'move'].includes(action)) host?.perform?.('updates', { do: action === 'go' ? 'restartNow' : action });
    if (kind === 'updated' && action === 'news') openSettings('news');
    // Margin's errors told to the people who make it, or never (app/platforms/macos/shell/ErrorReports.swift).
    if (kind === 'error-reports' && (action === 'send' || action === 'never')) void host?.send('updateSettings', { patch: { errorReports: action === 'send' } });
    if (kind === 'default-browser') void host?.send('updateSettings', { patch: action === 'use' ? { defaultBrowser: true, defaultBrowserAsked: true } : { defaultBrowserAsked: true } });
  },
});
/** Settings, at one of its categories. */
function openSettings(category: string) {
  runtime?.dispatch('settings.category', category, 'behavior');
  runtime?.dispatch('settings.open', undefined, 'behavior');
}
// How far a gesture has gone: eased every frame into --gesture-live (ui/gesture-motion.ts), the UI not drawn again.
const gestureMotion = createGestureMotion({ apply: (value) => document.documentElement.style.setProperty('--gesture-live', value.toFixed(3)) });
const gestures = createGestureFeedback({
  set: (gesture) => runtime?.setUi({ gesture }),
  // A gesture just shown comes in from nothing (its badge out of sight), then follows the fingers.
  progress: (value, fresh) => { if (fresh) gestureMotion.to(0, true); gestureMotion.to(value); },
});
// ---- what took long here (Margin.app's log: npm run log:app) --------------------------
// Lasting and quiet: a piece of work over SLOW_MS (the app's word handled, a
// measure of the slot or of what's over it), a key or a press not drawn
// within SLOW_MS, and WebKit's own long tasks where it reports them, each
// with what caused it; the same kind at most once every SAY_EVERY_MS (with
// how many more there were). Each palette opening is one line: how long its
// drawing took. `marginApp.stats()` has the counts (the app's tests read it).
const SLOW_MS = 50;
const SAY_EVERY_MS = 10_000;
const stats = { slow: 0, hits: 0, hitsMs: 0, hitsMaxMs: 0, measures: 0, measureMs: 0, received: 0, receivedMs: 0, receivedMaxMs: 0, pointers: 0, inputMaxMs: 0, palette: ([] as any[]), themeSwaps: ([] as any[]), themeHolding: '', themeComing: '',
  // (The theme whose swap waits for a swipe to land, or a run of them to end (`swipeLanded`), its id; the app's tests.)
  themeAfterSwipe: '',
  // Themes the app sent that weren't drawn (`swapTheme`): another came after it first, or it's the one drawn already.
  themesSkipped: { superseded: 0, drawn: 0 },
  // (Swaps given way to a swipe begun before their theme was drawn, tried again once it landed; of them, those whose theme
  // was read already, then let go: `themesReadUnused`.)
  themesDeferred: 0, themesReadUnused: 0,
  // The transitions asked of the app's cover, each switch's (ui/space-transitions.ts), the last 20.
  transitions: ([] as string[]) };
const saidAt = new Map();
const unsaid = new Map();
function slow(what: string, ms: number, cause: string) {
  stats.slow++;
  const now = Date.now();
  if (now - (saidAt.get(what) ?? -Infinity) < SAY_EVERY_MS) return void unsaid.set(what, (unsaid.get(what) ?? 0) + 1);
  const more = unsaid.get(what) ?? 0;
  unsaid.delete(what);
  saidAt.set(what, now);
  log('note', `slow: ${what} took ${Math.round(ms)} ms (${cause})${more ? `; ${more} more since the last line` : ''}`);
}
function timed<T>(what: string, cause: () => string, fn: () => T): T {
  const from = performance.now();
  try {
    return fn();
  } finally {
    const ms = performance.now() - from;
    if (ms > SLOW_MS) slow(what, ms, cause());
  }
}
// A key or a press until the frame after it: what the person feels.
for (const type of ['keydown', 'pointerdown']) {
  document.addEventListener(type, (e) => {
    const start = e.timeStamp;
    requestAnimationFrame(() => {
      const ms = performance.now() - start;
      stats.inputMaxMs = Math.max(stats.inputMaxMs, ms);
      if (ms > SLOW_MS) slow(`a ${type === 'keydown' ? 'key' : 'press'} until drawn`, ms, type === 'keydown' ? (runtime?.paletteOpen ? 'typing in the palette' : 'a key') : 'a press');
    });
  }, { capture: true, passive: true });
}
try {
  if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) slow('a task', e.duration, e.name || 'not known'); }).observe({ entryTypes: ['longtask'] });
  }
} catch {}

const decode = (text: string) => { const bin = atob(text); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
/** Two frames on; the window's size as the first was drawn, null if none came in time (the window not seen). */
const nextFrame = () => new Promise<[number, number] | null>((resolve) => {
  const t = setTimeout(() => resolve(null), 100);
  requestAnimationFrame(() => {
    const size: [number, number] = [innerWidth, innerHeight];
    requestAnimationFrame(() => { clearTimeout(t); resolve(size); });
  });
});

// ---- the Mac window's pointer --------------------------------------------------------------
// The window reports its latest point in CSS pixels, even when a menu has
// the keyboard. Keep using the same point for CSS, menus and hints. Ordinary
// WebView2 input and the browser runtime keep their own pointer events.
let hoverChain: Element[] = [];
let hoverX = NaN, hoverY = NaN;
let ignoreBefore = 0;
let pressed = false;
const preparedPanels = new WeakSet<ShadowRoot>();

function leaveHover() {
  pressed = false;
  ignoreBefore = Math.max(ignoreBefore, Date.now());
  hoverAt(null, null);
}

function trackWindowHover() {
  // A point sampled before a press, dismissal or keyboard selection can be
  // waiting for the next display tick. Only a subsequent move can take over.
  for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) {
    document.addEventListener(type, e => {
      if (!e.isTrusted) return;
      const at = performance.timeOrigin + e.timeStamp;
      if ('buttons' in e) {
        // Replayed panel presses can have buttons === 0 even on down.
        // The final native sample can precede WebKit's release and be
        // filtered out below. Retain the release point for the next hit
        // pass, without rearming a hint or retargeting the click.
        if (pressed && type === 'pointerup' && e.pointerType === 'mouse' && at >= ignoreBefore
            && (hoverX !== e.clientX || hoverY !== e.clientY)) {
          hoverX = e.clientX;
          hoverY = e.clientY;
          queueScroll();
        }
        pressed = type === 'pointerdown' || !!e.buttons;
      }
      ignoreBefore = Math.max(ignoreBefore, at);
    }, { capture: true, passive: true });
  }
  document.addEventListener('pointercancel', leaveHover, true);
  // Switching tabs can give the keyboard to a hosted app without moving
  // the mouse. The window still owns hover. Its exit, outside press and
  // explicit dismissal clear the point. The UI dismisses hints on blur.
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaveHover(); });
  document.addEventListener('scroll', queueScroll, { capture: true, passive: true });
}

function hoverAt(x: unknown, y: unknown, refresh = false) {
  const valid = typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y);
  // Native points are withheld during a drag. A new one also covers a
  // release outside the panel for which WebKit never received pointerup.
  if (!refresh) pressed = false;
  const moved = valid && (x !== hoverX || y !== hoverY);
  hoverX = valid ? x : NaN;
  hoverY = valid ? y : NaN;
  const hostAtPoint = valid ? document.elementFromPoint(hoverX, hoverY) : null;
  const panel = hostAtPoint && panelAt(hostAtPoint);
  if (panel && !preparedPanels.has(panel)) {
    for (const sheet of panel.styleSheets) prepareControlRules(sheet.cssRules);
    prepareSheets(panel.adoptedStyleSheets, false); // (the theme's word on it, shared by the panels of its kind)
    panel.addEventListener('scroll', queueScroll, { capture: true, passive: true });
    preparedPanels.add(panel);
  }
  const at = panel?.elementFromPoint?.(hoverX, hoverY) ?? hostAtPoint;
  if (at === (hoverChain[0] ?? null) && !refresh) {
    // After dismissal a move can be within the very same control.
    if (!valid || moved) runtime?.hostHover(at);
    return;
  }
  hoverChain = markHover(hoverChain, at, panel ? hostAtPoint : null);
  runtime?.hostHover(at, !moved);
}
// Layout already runs a hit pass after mutations, resizing and animations.
// Scrolling needs just one hit-test, even with several events in a frame.
function refreshHover() {
  if (!Number.isNaN(hoverX) && !pressed) hoverAt(hoverX, hoverY, true);
}
let scrollQueued = false;
function queueScroll() {
  if (Number.isNaN(hoverX) || scrollQueued || hitsQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    if (!hitsQueued) refreshHover();
  });
}

// ---- ⌃⇧= Add Split View (docs/PEEK-SPLIT.md §4, decided 2026-11-21) ----------------------------------------------
// The space's item used most recently (not the one in front, nor a pane already: behaviors/split.ts nextSplitPane) is
// added: to the split shown, else split with the item in front. Nothing else in the space: the palette opens for the new
// pane (its field says so), and what's taken there, a search, an address or a tab, is made one at once (ui/runtime.ts).
// An app the space doesn't have yet only opens in front: added once it's there, not after SPLIT_PICK_MS.
const SPLIT_PICK_MS = 15_000;
let splitPick: { front: number | string | null, until: number } | null = null;
function addSplitPane() {
  if (!runtime) return;
  const next = nextSplitPane(host?.getState(), runtime.vm);
  if (next != null) return void runtime.dispatch('split.add', next, 'behavior');
  openPaletteTimed({ newTab: true, split: true }, '⌃⇧= Add Split View');
}
function followSplitPick() {
  if (!splitPick || !runtime) return;
  if (Date.now() > splitPick.until) { splitPick = null; return; }
  const front = runtime.vm?.tab?.id ?? null;
  if (front == null || front === splitPick.front) return;
  splitPick = null;
  runtime.dispatch('split.add', front, 'behavior');
}

// ---- what the theme draws over the page slot ------------------------------------------

let hitsQueued = false;
let lastHits = '';
function reportHits() {
  hitsQueued = false;
  refreshHover();
  const root = runtime?.view.rootElement();
  const geometry = host?.layout;
  if (!root || !geometry) return;
  const { insets, container } = geometry;
  const slot = { left: insets.left, top: insets.top, right: container.width - insets.right, bottom: container.height - insets.bottom };
  const from = performance.now();
  const { rects, all } = timed('measuring what is over the page', () => `${root.getElementsByTagName('*').length} elements`, () => hitRects(root, slot, { keepEqual: !!host?.appWindow }));
  const ms = performance.now() - from;
  stats.hits++;
  stats.hitsMs += ms;
  stats.hitsMaxMs = Math.max(stats.hitsMaxMs, ms);
  // The preview's bar and Edit Theme Color's panel (Margin's own, outside the theme) take the pointer too.
  const bar = preview.bar.rect();
  if (bar && !all) rects.push(bar);
  const panel = runtime?.panelRect();
  if (panel && !all) rects.push(panel);
  // (Ask's, over the page while the page is in use beside it: an imported theme has it outside its root.)
  const ask = runtime?.askRect();
  if (ask && !all && !rects.some((r) => r.join() === ask.join())) rects.push(ask);
  reportChrome(root);
  reportPeekPage();
  const key = JSON.stringify([rects, all]);
  if (key === lastHits) return;
  lastHits = key;
  void post('hits', { rects, all }).catch(() => {});
}
// Where the theme's `<m-preview-page>` is (the preview card: Margin.app places the card's window there, docs/PEEK-SPLIT.md §2):
// said as it changes, null once there's none. Measured as laid out, never mid-animation (ui/render.ts measurePeekPage).
let lastPeekPage = 'null';
function reportPeekPage() {
  if (!host?.appWindow || !runtime) return;
  const r = runtime.measurePeekPage();
  const said = r ? JSON.stringify([[r.x, r.y, r.width, r.height], r.radius, r.above]) : 'null';
  if (said === lastPeekPage) return;
  lastPeekPage = said;
  void post('peekRect', r ? { rect: [r.x, r.y, r.width, r.height], radius: r.radius, ...(r.above == null ? {} : { above: r.above }) } : { rect: null }).catch(() => {});
}
// Margin's own window: where a drag moves it (host-app.ts chromeRects).
let lastChrome = '';
function reportChrome(root: Element) {
  if (!host?.appWindow) return;
  const chrome = chromeRects(root);
  const key = JSON.stringify(chrome);
  if (key === lastChrome) return;
  lastChrome = key;
  void post('chrome', chrome).catch(() => {});
}
function hitsSoon() {
  if (hitsQueued) return;
  hitsQueued = true;
  requestAnimationFrame(reportHits);
  setTimeout(() => { if (hitsQueued) reportHits(); }, 50); // no frames while the overlay is off screen
}
// The page slot measured after every change, not only at the runtime's own
// animation frame (ui/render.ts scheduleLayout): a window off screen, or
// hidden, gets no frames, and the page box must follow the theme at once.
let lastLayout = '';
/** A drawing's page area as it's told to the app: the page's own, or the next space's (ui/next-space.ts). */
function geometryOf(of: typeof runtime): Geometry | null {
  const g = of?.measure();
  if (!g || !host) return null;
  // (The mode too: Margin's own window learns it went full screen after its new size was measured, and the app
  // takes a layout as the window's only with the window's mode in it: MarginWindowController.)
  // (Margin's own window: the colour around the page's rounded corners too, the ground the app puts under the page area.)
  // (A space's background: Margin's ground under the theme, its colour there: runtime.backgroundAt.)
  const fills = host.appWindow ? cornerFill(of!.view.pageEl, { ground: of!.backgroundAt })?.fills ?? null : null;
  // (And the colour its loader draws in the page area: the ground there while an item opens, ui/host.ts Geometry `under`.)
  const under = host.appWindow ? of!.pageLoaderColor() ?? null : null;
  // (Said as none when the theme draws nothing there: a report that leaves them out keeps the last ones, host-app.ts.)
  return { ...g, windowId: host.windowId, mode: host.mode, ...(host.appWindow ? { fills, under } : {}) };
}
function measureNow() {
  const from = performance.now();
  const g = timed('measuring the page slot', () => 'after a change', () => geometryOf(runtime));
  stats.measures++;
  stats.measureMs += performance.now() - from;
  if (!g || !host) return;
  const { fills, under } = g;
  const key = JSON.stringify([g.insets, g.radius, g.radii, g.container, host.mode, !!host.pageOutside, !!(host as { pageHosted?: boolean }).pageHosted, fills, under, g.split ?? null, g.panes ?? null]);
  if (key === lastLayout) return;
  lastLayout = key;
  lastReport = g;
  host.reportLayout(lastReport);
  reportPeekPage();
}
// Where a gesture's badge comes in: at the edge of the page it's in, in a split its pane's (themes README `gesture`).
function placeGesture(tab: unknown) {
  if (!lastReport?.outer) return;
  const pane = runtime?.vm?.split?.panes.find((p) => p.tabId === tab)?.id ?? null;
  for (const [side, px] of Object.entries(gestureInsets(lastReport, pane))) document.documentElement.style.setProperty(`--gesture-${side}`, `${px}px`);
}
// The colour round the page's rounded corners alone, with the layout last measured (a swipe's frame: nothing measured
// moved, `swipeFrame`). Said once it changes; the next full measure says it all again.
let lastReport: Geometry | null = null;
let fillsQueued = false;
function fillsSoon() {
  if (fillsQueued) return;
  fillsQueued = true;
  queueMicrotask(() => { fillsQueued = false; followFills(); });
}
function followFills() {
  // A local page has no native hole to colour. The end of the slide and
  // any return to hosting both get a full layout report.
  if (!lastReport || !host?.appWindow || !runtime || localSettings()) return;
  const fills = cornerFill(runtime.view.pageEl, { ground: runtime.backgroundAt })?.fills ?? null;
  const under = runtime.pageLoaderColor() ?? null;
  const was = lastReport as { fills?: unknown, under?: unknown };
  if (JSON.stringify([fills, under]) === JSON.stringify([was.fills ?? null, was.under ?? null])) return;
  lastReport = { ...lastReport, fills, under };
  lastLayout = '';
  host.reportLayout(lastReport);
}

// Which pointer positions the app hands in (runtime.pointer: only peek uses
// them): none while the sidebar is docked (nothing to bring out), those in
// the reveal zone of the theme's peek edges while it's hidden, all of them
// while it's out over the page (to put it away once the pointer leaves: the
// app looks where that is by itself then, too, as no move may say so).
// Told to the app when it changes (app/platforms/macos/shell/MarginWindowController.swift pointerMoved). `over`: something of Margin's
// is open over the page (the sidebar brought out, the command bar, a menu): in front of an app's second window there too.
const floats = () => { const vm = runtime?.vm; return !!vm && (vm.window.sidebar === 'peek' || !!vm.palette?.open || !!(vm.menu || vm.folderCard || vm.picker || vm.editor || vm.prompt || vm.preview) || !!runtime?.panelOpen || !!runtime?.askRect()); };
let lastWant = '';
function reportWant() {
  const vm = runtime?.vm;
  if (!vm) return;
  // (Each as it is with the sidebar on its side: ui/sidebar-side.ts.)
  const edges = runtime?.view.marked('m-peek').map((el) => runtime?.view.behaviorOf(el)?.attrs?.['m-peek']).filter((e) => typeof e === 'string')
    .map((e) => edgeOn(e, runtime?.themeInfo?.layout, vm.window.side)) ?? [];
  // (The page alone: the display's top edge brings the sidebar out too, the window's buttons with it: ui/behaviors/peek.ts.)
  if (runtime?.ui.fullPage) edges.push('top');
  const mode = vm.window.sidebar === 'peek' ? 'all' : vm.window.sidebar === 'hidden' && edges.length ? 'edges' : 'none';
  const want = { mode, edges: [...new Set(edges)].sort(), zone: REVEAL_ZONE_MAX, over: floats() };
  const key = JSON.stringify(want);
  if (key === lastWant) return;
  lastWant = key;
  void post('pointerWant', want).catch(() => {});
}
// The widest reveal zone (shared/view.ts revealZone: 24 px in full screen); peek checks the exact one.
const REVEAL_ZONE_MAX = 24;
// What takes the pointer, measured again once a theme's animation ends (the sidebar sliding out over the page:
// measured at the slide's start, it was still off screen, and the pointer went through it to the page, a real
// session's recording 2026-11-07 2:11), and a moment after any change (an animation that ends unheard).
let hitsLater: Timer | 0 = 0;
function hitsAfter(ms: number) { clearTimeout(hitsLater); hitsLater = setTimeout(hitsSoon, ms); }
// A sweep over animated buttons can finish/cancel a fill on every move.
// These properties never change a control's hit area. Keep measuring after
// geometry, transform, visibility and unknown transitions as before.
const paintOnly = new Set(['background-color', 'color', 'outline-color', 'text-decoration-color',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'text-shadow', 'box-shadow']);
for (const type of ['transitionend', 'transitioncancel', 'animationend']) addEventListener(type, e => {
  if (e instanceof TransitionEvent && paintOnly.has(e.propertyName)) return;
  if (!(e.target instanceof Element && e.target.matches('m-tool-hint, .chip-tip'))) hitsSoon();
}, true);
// The space the sidebar shows, told to the app when it changes (its window's, by the view model: theme-blind), for the
// app's log beside the copy's own word (seen 2026-11-07: after a switch the sidebar showed another space's tabs).
let spaceTold = '';
function reportSpace() {
  const vm = runtime?.vm;
  if (!vm?.space) return;
  const told = JSON.stringify([host?.windowId ?? null, vm.space.id ?? null]);
  if (told === spaceTold) return;
  spaceTold = told;
  void post('shownSpace', { windowId: host?.windowId ?? null, space: vm.space.id ?? null }).catch(() => {});
}
// How many spaces and numbered rows (⌘1–9: ui/shortcut-targets.ts) the sidebar has, told to the app when it changes: it
// holds only the numbered keys with something behind them, so a press of another reaches the app in front
// (Shortcuts.swift ShortcutSet.held: Carbon's hot keys can't pass one on).
let countsTold = '';
function reportCounts() {
  const vm = runtime?.vm;
  if (!vm?.space) return;
  // (And whether the toolbar is shown in the theme drawn, for the View menu's words.)
  const toolbar = runtime && host?.platform?.features?.pageToolbar ? { toolbar: runtime.toolbarShown() } : {};
  const counts = { spaces: vm.spaces?.length ?? 0, items: numberedRows(vm).length, ...toolbar };
  const told = JSON.stringify(counts);
  if (told === countsTold) return;
  countsTold = told;
  void post('counts', counts).catch(() => {});
}
// What the windows outside the page are drawn in (the quit question, picture in picture, Ask): the theme's own word on
// what Margin draws (ui/own-tokens.ts), told to the app when it changes. Read a moment after the
// change, once: never in the way of a switch.
const LOOK_AFTER_MS = 500;
let lookKey: string | null = null, lookTold = '', lookLater: Timer | 0 = 0;
function reportLook() {
  if (!host?.appWindow || !runtime || preview.pkg) return;
  const key = runtime.ownLookKey();
  if (key === lookKey) return;
  lookKey = key;
  clearTimeout(lookLater);
  lookLater = setTimeout(() => {
    if (!runtime || preview.pkg) return void (lookKey = null);
    const look = runtime.ownLook(), told = JSON.stringify(look);
    if (told === lookTold) return;
    lookTold = told;
    void post('ownLook', { look }).catch(() => {});
  }, LOOK_AFTER_MS);
}
const SPLIT_ATTRS = new Set(['style', 'aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'm-dragging']);
// A hint is fixed and pointer-transparent. Showing or moving one must not
// remeasure the whole window, even when bundled with other hover changes.
function hoverOnly(r: MutationRecord) {
  if (r.type === 'attributes') return hoverAttribute(r.attributeName) || (r.target as Element).localName === 'm-tool-hint';
  return r.type === 'childList' && r.addedNodes.length + r.removedNodes.length === 1
    && ((r.addedNodes[0] ?? r.removedNodes[0]) as Element).localName === 'm-tool-hint';
}
const watcher = new MutationObserver((records) => {
  if (records.every(hoverOnly)) return;
  // The sidebar already measures these boxes once a frame. Pointer capture lasts until
  // release, when the root class changes and hit testing and the final layout refresh.
  if (records.every((r) => r.attributeName === 'style' && (r.target as Element).hasAttribute('m-resize-box'))
      && runtime?.view.rootElement()?.classList.contains('m-resizing')) return;
  // (A split's panes sized again, a divider's frame of a drag: measured and reported by the drag itself, ui/behaviors/
  // split.ts; what takes the pointer read once the dividers are still. Nothing else per frame.)
  if (records.every((r) => r.type === 'attributes' && SPLIT_ATTRS.has(r.attributeName ?? '') && ((r.target as Element).localName === 'm-pane' || (r.target as Element).localName === 'm-divider' || (r.target as Element).localName === 'm-split-group'))) return hitsAfter(150);
  // (A space swipe's frame: its slide's offset and the colour of the space coming in, ui/behaviors/swipe.ts draw. Nothing
  // measured moves (the slide is a transform, the colour a colour): only the colour round the page's corners followed.
  // All measured again as it ends (its class goes). Measured every frame, it laid the whole page out each frame, 2-4 ms
  // of a 120 Hz frame's 8: 2026-12-11, timed. The Library's swipe moves the page: never skipped.)
  if (swipeFrame(records)) return fillsSoon();
  // (A frame of the Library's slide: the page's place is told in it already, ui/behaviors/swipe.ts setLibrary. What takes the
  // pointer is read as it begins, as fingers holding it rest, and as it ends, never in between: 2-5 ms a frame.)
  if (libraryFrame(records)) return hitsAfter(150);
  hitsSoon(); hitsAfter(400); queueMicrotask(measureNow); queueMicrotask(reportWant); queueMicrotask(reportSpace); queueMicrotask(reportCounts); queueMicrotask(followPopup);
});
function libraryFrame(records: MutationRecord[]): boolean {
  return !!runtime?.view.rootElement()?.hasAttribute('m-library-swipe')
    && records.every((r) => hoverOnly(r) || (r.type === 'attributes' && (r.attributeName === 'style' || r.attributeName === 'm-library-clipped')));
}
function swipeFrame(records: MutationRecord[]): boolean {
  if (!sliding() || runtime?.view.rootElement()?.hasAttribute('m-library-swipe')) return false;
  return records.every((r) => hoverOnly(r) || (r.type === 'attributes'
    && (r.attributeName === 'style' || !!r.attributeName?.startsWith('m-space-blend'))));
}
// A menu or prompt of Margin's opened or closed: the keys taken or given back with it (`popupOpen`, as a field's).
function followPopup() { const want = stillHasKeys(); if (want !== hasKeys) setKeys(want); }
addEventListener('resize', () => { measureNow(); hitsSoon(); });
ownMenusOnly(document);

// Margin's own window as a tile beside a hosted one (host-app.ts sidebarFixed: the older pageOutside): the sidebar's
// width isn't dragged, so the theme's handle goes (render.ts `m-sidebar-fixed`). Under a hosted window above its page
// area (pageHosted) it's dragged as anywhere: the app places the hosted window once, when the drag is over.
function followOutside() {
  const root = runtime?.view.rootElement();
  if (!root) return;
  root.toggleAttribute('m-sidebar-fixed', sidebarFixed(host));
  // (The page area may pass the window's edge: a theme's Library slides the page past it, its width kept, rather than
  // making room. host-app.ts `pageSlides`; never over a browser's page.)
  root.toggleAttribute('m-page-slides', !!host?.pageSlides);
}

// ---- the theme --------------------------------------------------------------------------

// ---- falling back to Arcadia --------------------------------------------------------------
// A theme refused (loadTheme), missing or broken, or one whose page slot
// isn't usable (under 200 × 150 pt, or outside the window) is replaced by
// Arcadia, bundled with the app (dist/app/arcadia.js: scripts/build.ts
// fallbackPackage), and the overlay says so (the `theme-failed` notice).
// The profile's settings.theme stays: the theme is tried again the next time
// it comes. The log says the theme's id and the kinds of what was wrong,
// nothing from its files.
const MIN_PAGE = { width: 200, height: 150 };
let themeFailure: { id: string, why: string } | null = null;
/** What kinds of things were wrong, from the checks' errors (never their text). */
function reasonKinds(errors: string[]) {
  const kinds = new Set<any>();
  for (const e of errors ?? []) {
    const head = String(e).split(':')[0];
    kinds.add(head === 'package' ? 'its size or its files' : head === 'theme.json' ? 'its theme.json' : head === 'template' ? 'its theme.html' : head === 'css' ? 'its theme.css' : 'a bundled file');
  }
  return [...kinds].join(', ') || 'not known';
}
/** Is the theme's page slot one a page can be shown in? */
function usableLayout() {
  const g = runtime?.measure();
  if (!g) return true; // not measurable yet: nothing to judge
  const { insets, container } = g;
  if (container.width < MIN_PAGE.width * 2 || container.height < MIN_PAGE.height * 2) return true; // a window too small to judge
  const w = container.width - insets.left - insets.right;
  const h = container.height - insets.top - insets.bottom;
  const inside = [insets.left, insets.top, insets.right, insets.bottom].every((v) => Number.isFinite(v) && v >= 0);
  return inside && w >= MIN_PAGE.width && h >= MIN_PAGE.height;
}
/**
 * Arcadia's package, from the script beside this page (loaded when first
 * needed). Read only as the script's own property of the window, and only as
 * a package: a theme's element with that id is also `window.marginFallbackTheme`
 * (named access, from the window's prototype chain), and the sanitizer
 * removes such ids too. Nothing wrong is kept: the next fallback tries again.
 */
let fallbackLoad = (null as Promise<any> | null);
function fallbackFromScript() {
  if (!Object.hasOwn(globalThis, 'marginFallbackTheme')) return null;
  const p = (globalThis as any).marginFallbackTheme;
  const plain = p && typeof p === 'object' && Object.getPrototypeOf(p) === Object.prototype;
  return plain && p.id === 'arcadia' && ['manifest', 'html', 'css'].every((k) => typeof p[k] === 'string') && p.files && typeof p.files === 'object' ? p : null;
}
function fallbackPackage() {
  fallbackLoad ??= new Promise<any>((resolve) => {
    const have = fallbackFromScript();
    if (have) return resolve(have);
    const el = document.createElement('script');
    el.src = 'arcadia.js';
    el.onload = () => resolve(fallbackFromScript());
    el.onerror = () => resolve(null);
    document.head.append(el);
  }).then((pkg) => { if (!pkg) fallbackLoad = null; return pkg; });
  return fallbackLoad;
}
/** The script of Ask's panel (dist/app/ask.js: ui/ask/index.ts), read when it's first opened, and once: as Arcadia's above,
 *  only as the script's own word. One that didn't come is asked for again at the next opening. */
let askLoad: ReturnType<NonNullable<Host['askScript']>> | null = null;
function askScript() {
  const its = () => {
    const said = Object.hasOwn(globalThis, 'marginAsk') ? (globalThis as any).marginAsk : null;
    return typeof said?.askPanel === 'function' ? said : null;
  };
  askLoad ??= new Promise<any>((resolve) => {
    if (its()) return resolve(its());
    const el = document.createElement('script');
    el.src = 'ask.js';
    el.onload = () => resolve(its());
    el.onerror = () => { log('warn', 'Ask’s panel: its script is missing beside the overlay'); resolve(null); };
    document.head.append(el);
  }).then((script) => { if (!script) askLoad = null; return script; });
  return askLoad;
}
let startLoad: ReturnType<NonNullable<Host['startScript']>> | null = null;
function startScript() {
  const its = () => {
    const said = Object.hasOwn(globalThis, 'marginStart') ? (globalThis as any).marginStart : null;
    return typeof said?.startPage === 'function' ? said : null;
  };
  startLoad ??= new Promise<any>((resolve) => {
    if (its()) return resolve(its());
    const el = document.createElement('script');
    el.src = 'start.js';
    el.onload = () => resolve(its());
    el.onerror = () => { log('warn', 'Set Up: its script is missing beside the overlay'); resolve(null); };
    document.head.append(el);
  }).then((script) => { if (!script) startLoad = null; return script; });
  return startLoad;
}
async function fallBack(id: string, why: string) {
  themeFailure = { id, why };
  log('warn', `theme ${JSON.stringify(id.slice(0, 64))} couldn't be drawn (${why}): Arcadia instead`);
  const arcadia = await fallbackPackage();
  if (!arcadia) return log('error', 'Arcadia, the fallback theme, is missing beside the overlay');
  await mount(arcadia, { fallback: true });
  notices.say('theme-failed');
  return false;
}

// The system's materials (macOS's Liquid Glass: `-apple-visual-effect`): on while the theme drawn or Edit Theme
// Color's panel asks for them, each before its sheet is read (app/shared/host/materials.ts says why and how).
const knowsMaterials = () => typeof CSS !== 'undefined' && CSS.supports('-apple-visual-effect', '-apple-system-glass-material');
const materials = createMaterials((on) => post('appearance', { system: on }), knowsMaterials);

/** What Margin's build made of its own themes (ui/theme-loader.ts `cleanTheme`), by the package it came with: said by the app
 *  beside the package (`clean`), never read from the package itself, which anybody can write. */
const cleanOnes = new WeakMap<object, CleanTheme>();
/** The name a package is worn under where that isn't its own (ui/theme-names.ts), said beside it too (`worn`). */
const wornNames = new WeakMap<object, string>();
function withSaid(pkg: any, { clean, worn }: { clean?: any, worn?: unknown }) {
  if (!pkg || typeof pkg !== 'object' || !host?.appWindow) return pkg;
  if (clean && typeof clean.css === 'string' && clean.tree && clean.manifest?.id === pkg.id) cleanOnes.set(pkg, clean);
  if (typeof worn === 'string' && worn !== pkg.id && wearing(worn, host.platform.features).id === pkg.id) wornNames.set(pkg, worn);
  return pkg;
}
/** The theme a package is, as a space has it: what's saved for it, what's kept of it read and whether two are the same go
 *  by this name. ('' for no package.) */
const wornOf = (pkg: any): string => (pkg && typeof pkg === 'object' && wornNames.get(pkg)) || String(pkg?.id ?? '');
const readTheme = (pkg: any, files: Record<string, Uint8Array>, options: { settings: any, schemes: boolean }) =>
  loadTheme({ manifest: pkg.manifest, html: pkg.html, css: pkg.css, files }, { document, clean: cleanOnes.get(pkg) ?? null, worn: wornNames.get(pkg), ...options });
/** A package's files as bytes (the app sends each as base64). Throws: one isn't readable. */
const filesOf = (pkg: any): { [k: string]: Uint8Array<ArrayBuffer> } => Object.fromEntries(Object.entries(pkg.files ?? {}).map(([p, b64]) => [p, decode(String(b64))]));
// Read the selected package once. Normally wait for the cover so the read
// doesn't cost a frame under the fingers. After lift the confirmed page
// can draw its toolbar and local form while the old sidebar settles.
let early: { pkg: any, key: string | null, read: ReturnType<typeof loadTheme> | null, materials: boolean } | null = null;
function readEarly(pkg: any) {
  if (early?.pkg === pkg) return;
  dropEarly();
  if (!pkg || typeof pkg !== 'object' || typeof pkg.id !== 'string' || sameAsDrawn(pkg)) return;
  early = { pkg, key: settingsKey(pkg), read: null, materials: false };
}
/** The theme to come read now (none: nothing to read, or read already). */
function startEarly(forPage = false) {
  const e = early;
  if (!e || e.read || (!forPage && swipeComing())) return;
  // (Kept read already, `keptThemes`: that one, for the page's controls alone; `mount` takes it from there.)
  const kept = keptTheme(e.pkg);
  if (kept && !forPage) return;
  let files: ReturnType<typeof filesOf>;
  try { files = kept ? {} : filesOf(e.pkg); } catch { early = null; return; }
  e.materials = knowsMaterials();
  e.read = kept ? Promise.resolve(kept) : readTheme(e.pkg, files, { settings: ownSettings(e.pkg), schemes: bothSchemes(e.pkg) });
  if (!forPage) { void e.read.catch(() => {}); return; }
  void e.read.then(loaded => {
    if (early === e && loaded.ok && wornId(loaded) === wornOf(e.pkg) && e.key === settingsKey(e.pkg)) runtime?.showIncoming(loaded);
  }).catch(() => log('warn', 'Page controls will open with the full theme.'));
}

// Only the selected theme is read, and mount consumes the same checked package.
function startIncoming() {
  // (Not where the theme comes in over the page whole: ui/next-space.ts.)
  if (!early || early.read || themesComeIn() || fingersMoving || fingersResting || !isPackaged(early.pkg.id)) return;
  if (runtime?.needsIncoming(wornOf(early.pkg)) && (sliding() || swipeRun())) startEarly(true);
}
function takeEarly(pkg: any) {
  const e = early;
  if (!e || e.pkg !== pkg || !e.read) return null;
  // (Its settings changed since: read again with them.)
  if (e.key !== settingsKey(pkg)) { dropEarly(); return null; }
  early = null;
  return { read: e.read, materials: e.materials };
}
function dropEarly() {
  const e = early;
  early = null;
  if (!e?.read) return;
  runtime?.clearIncoming();
  void e.read.then((l: any) => l?.ok && letGoTheme(l), () => {});
}
// ---- the spaces' themes kept read, and the next space in its own (ui/next-space.ts) ----
// The theme drawn and those the spaces beside it use, read once (checked, their sheets and fonts made: 50-90 ms of the
// page each) and kept, so a switch to one reads nothing. The app gives a space's by its id (`themePackage`); one it
// sends as the window's own (`theme`) is read as it's drawn, and kept from there. By the package's own text: a theme
// changed meanwhile is another.
const KEPT_THEMES = 4;
const keptThemes = new Map<string, { text: string, theme: LoadedTheme }>(); // (the one used last, last)
const keptAsked = new Set<string>(); // asked of the app now, or never given (Margin for Windows)
const keptReads = new Map<string, Promise<void>>();
const hurried = new Set<string>(), keptHurry = new Map<string, () => void>(); // wanted now; those that wait for a slide's end
let worn: LoadedTheme | null = null; // the one a page of the theme store has on (`wearTheme`)
const packageText = new WeakMap<object, string>();
function textOf(pkg: object) {
  let text = packageText.get(pkg);
  if (text === undefined) { text = JSON.stringify(pkg); packageText.set(pkg, text); }
  return text;
}
/** A package's theme as it's kept; null: not kept, or changed since. */
function keptTheme(pkg: any): LoadedTheme | null {
  const kept = pkg && typeof pkg === 'object' ? keptThemes.get(wornOf(pkg)) : undefined;
  return kept && kept.text === textOf(pkg) && !kept.theme.outgrown(ownSettings(pkg)) ? kept.theme : null;
}
function keepTheme(pkg: any, loaded: LoadedTheme) {
  const name = wornOf(pkg), was = keptThemes.get(name);
  keptThemes.delete(name);
  keptThemes.set(name, { text: textOf(pkg), theme: loaded });
  if (was && was.theme !== loaded) letGoTheme(was.theme);
  for (const [id, k] of keptThemes) {
    if (keptThemes.size <= KEPT_THEMES) break;
    if (k.theme === theme || k.theme === worn || nextSpaces?.uses(k.theme)) continue;
    keptThemes.delete(id);
    letGoTheme(k.theme);
  }
}
/** The app's list of added themes is another (`list`; the one before: `host.userThemes`): those saved again or gone are read
 *  anew by whoever asks for them next. (One loaded from a folder had its look from before on its page in the store.) */
const saves = new Map<string, number>(); // how often each was, for a read already under way
function themesSaved(list: unknown) {
  if (!Array.isArray(list)) return;
  const by = (of: readonly any[]) => new Map(of.map((e) => [String(e?.id ?? ''), JSON.stringify([e?.savedAt ?? null, e?.version ?? null])]));
  const was = by(host?.userThemes ?? []), now = by(list);
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(id) === now.get(id)) continue;
    saves.set(id, (saves.get(id) ?? 0) + 1);
    keptAsked.delete(id);
    const kept = keptThemes.get(id);
    if (!kept) continue;
    keptThemes.delete(id);
    letGoTheme(kept.theme);
  }
}
/** A theme no longer drawn: its fonts go, unless it's kept (or still drawn beside the page's own). */
function letGoTheme(loaded: any) {
  if (!loaded?.unload || loaded === theme || loaded === worn || nextSpaces?.uses(loaded) || [...keptThemes.values()].some((k) => k.theme === loaded)) return;
  loaded.unload();
}
/** The class rules the page's own marks stand in for, once a sheet (ui/control-rules.ts). */
const preparedSheets = new WeakSet<CSSStyleSheet>();
/** A theme's sheet prepared, and again each time it's written anew (an option changed in the theme store): its rules are
 *  the theme's own then, and nothing would light up under the pointer. */
function prepareTheme(loaded: LoadedTheme) {
  loaded.rewritten = (sheet) => { preparedSheets.delete(sheet); prepareSheets([sheet], !!host?.appWindow); };
  prepareSheets([loaded.sheet], !!host?.appWindow);
}
function prepareSheets(sheets: Iterable<CSSStyleSheet>, hints: boolean) {
  if (!host) return;
  for (const sheet of sheets) {
    if (preparedSheets.has(sheet)) continue;
    if (sheet !== theme?.settingsSheet) preparedSheets.add(sheet); // (the settings' is written again as they change)
    try { prepareControlRules(sheet.cssRules, !!host.windowHover, hints); } catch { /* An unreadable sheet keeps its native selectors. */ }
  }
}
/** A space's theme by its id: kept, or asked of the app and read for the next time (null meanwhile). `now`: with no wait for
 *  the slide under way to land. */
function themeFor(id: string, now = false): LoadedTheme | null {
  const kept = keptThemes.get(id);
  // (Another shape of window, or other icons, asked for since: read anew.)
  if (kept?.theme.outgrown(host?.getState()?.settings?.themes?.[id])) { keptThemes.delete(id); keptAsked.delete(id); letGoTheme(kept.theme); } else if (kept) return kept.theme;
  if (now) { hurried.add(id); keptHurry.get(id)?.(); }
  if (!keptAsked.has(id)) { keptAsked.add(id); keptReads.set(id, readAhead(id).catch(() => {}).finally(() => { keptReads.delete(id); hurried.delete(id); keptHurry.delete(id); })); }
  return null;
}
/** A theme for its page in the theme store (ui/host.ts `wearTheme`): kept as the spaces' are, so that it's drawn at once
 *  if it's used from there. */
function wearTheme(id: string | null): LoadedTheme | null | Promise<LoadedTheme | null> {
  const wear = (next: LoadedTheme | null) => {
    const was = worn;
    worn = next;
    if (was !== next) letGoTheme(was);
    return next;
  };
  if (!id || (theme && wornId(theme) === id && !drawn?.fallback)) return wear(id ? theme : null);
  const kept = themeFor(id);
  if (kept) return wear(kept);
  return (keptReads.get(id) ?? Promise.resolve()).then(() => { const read = keptThemes.get(id)?.theme ?? null; return read && wear(read); });
}
async function readAhead(id: string): Promise<void> {
  const at = saves.get(id), again = () => saves.get(id) !== at; // (saved again meanwhile)
  // (Its text, or, one of Margin's own, its text and what the build made of it.)
  const answer = await post('themePackage', { id });
  const [text, clean] = Array.isArray(answer) ? answer : [answer, null];
  if (typeof text !== 'string') return; // (never given: not asked again)
  let pkg: any = null;
  try { pkg = JSON.parse(text); withSaid(pkg, { clean: clean && JSON.parse(clean), worn: id }); } catch { return; }
  if (wornOf(pkg) !== id) return;
  // (A swap or a slide under way first: the page's own work.)
  await mounting;
  if (!hurried.has(id)) await Promise.race([swipeLanded(), new Promise<void>((now) => { keptHurry.set(id, now); })]);
  keptHurry.delete(id);
  hurried.delete(id);
  if (!again()) await readAside(pkg, again);
  if (again()) return readAhead(id);
}
/** A theme read beside the page's own, and kept. */
async function readAside(pkg: any, late: () => boolean = () => false) {
  const id = wornOf(pkg);
  const wants = wantsSystemMaterials(pkg.manifest);
  // (Read with the system's materials as it asks for them, `materials.ts`: one that doesn't ask but names them is read
  // only as it's drawn, with them off.)
  if (!wants && knowsMaterials() && String(pkg.css).includes('-apple-visual-effect')) { keptAsked.delete(id); return; }
  const settings = ownSettings(pkg);
  const loaded = await materials.readAside(wants, () => readTheme(pkg, filesOf(pkg), { settings, schemes: bothSchemes(pkg) }));
  if (!loaded.ok || keptThemes.has(id) || late()) { if (loaded.ok) loaded.unload(); return; }
  prepareTheme(loaded);
  keepTheme(pkg, loaded);
  keptAsked.delete(id);
  nextSpaces?.read(id);
  runtime?.prepareAhead();
}
let nextSpaces: NextSpaces | null = null;
/** The drawing coming in over the page (null: none): the ground above the window is its from its start. */
let drawnOver: ReturnType<typeof createRuntime> | null = null;
/** Whether a theme's sheets for either light or dark are made as it's read: one of the system's materials, for a space of
 *  it drawn beside the page's own (`dress` in ui/next-space.ts; any other theme's are made as they're needed). */
const bothSchemes = (pkg: any) => !!host?.appWindow && wantsSystemMaterials(pkg?.manifest) && knowsMaterials();
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Whether a space's own theme comes in over the page (ui/next-space.ts): Margin.app's own window on the Mac, on screen. */
const themesComeIn = () => !!motionOn && !!host?.appWindow && !preview.pkg && (host.platform.features as { spaceTransitions?: boolean } | undefined)?.spaceTransitions === true
  && (motionOn === 'always' || document.visibilityState === 'visible');
function makeNextSpaces() {
  if (!host || nextSpaces) return nextSpaces;
  nextSpaces = createNextSpaces({
    doc: document, host: host as unknown as StillHost, make: createRuntime, on: themesComeIn, less: lessMotion, themeFor,
    live: () => ({ theme: drawn && !drawn.fallback ? wornOf(drawn.pkg) : null, space: shownSpace(), ui: runtime?.ui ?? {}, ground: !!runtime?.groundDrawn() || !!runtime?.groundSlides() }),
    openings: (g) => g.panes?.map(({ rect: [left, top, width, height] }) => ({ left, top, width, height, radii: [0, 0, 0, 0] })) ?? [holeOf(g)],
    measure: (of) => geometryOf(of ?? runtime),
    edges: (of) => {
      const page = (of ?? runtime)?.view.pageEl;
      // (A split's: each pane's own, but one with its loader in it. Margin's own parts lie at the card's box too, what's
      // on it, not round it: Settings, a loader, the quiet colour over it. Faded as an edge, the loader's words shone
      // through that colour, and Settings went before the next theme's came, the bare ground between, 2026-12-28.)
      return page ? [...cardParts(page).slice(1).filter((p) => !p.localName.startsWith('m-')), ...[...page.querySelectorAll<HTMLElement>('m-pane, m-pane-card')].filter((p) => !p.childElementCount)] : [];
    },
    panels: (of) => { const its = of ?? runtime; return its?.vm?.window.sidebar === 'peek' ? its.view.marked('m-swipe', 'spaces') as HTMLElement[] : []; },
    floats,
    rings: (of) => [...((of ?? runtime)?.view.pageEl?.querySelectorAll('m-pane[m-focused]') ?? [])].map((p) => p.getBoundingClientRect()),
    cut: (path, ground) => {
      document.body.style.clipPath = path ?? '';
      runtime?.groundBetween(ground);
    },
    remeasure: () => { lastLayout = ''; measureNow(); },
    conceal: (on) => { document.body.style.opacity = on ? '0' : ''; runtime?.concealGround(on); },
    style: () => chooseTransition(),
    effects: () => usesEffects(transitionChosen()),
    picture: coverAsked() ? appCover : null,
    pointer: () => (Number.isNaN(hoverX) ? null : [hoverX, hoverY]),
    press: (name, arg) => { runtime?.dispatch(name, arg, 'behavior'); },
    cameIn: (over) => { drawnOver = over; sayTopGround(); },
    begun: () => queueMicrotask(() => runtime?.pageGoes()),
    ownPage: () => !!runtime?.ownPageUp(),
    ahead: () => runtime?.prepareAhead(),
    log: (text) => log('note', text),
  });
  host.onState(() => {
    nextSpaces?.stateChanged();
    // (In the page's own theme as well: another theme for it from here is a change of it, not a switch to it.)
    const space = shownSpace();
    if (space && !nextSpaces?.otherTheme(space)) drawnFor = space;
  });
  return nextSpaces;
}
// (A theme's way in for one of Margin's own pages is over by then, however long: played again as the mark goes, else.)
const ARRIVED_MS = 1000;
/**
 * @param pkg the theme package (scripts/build.ts themePackage)
 * @param options `fallback`: it's Arcadia standing in (never falls back again)
 */
async function mount(pkg: any, { fallback = false, preview: previewing = false, giveWay = null }: { fallback?: boolean, preview?: boolean, giveWay?: (() => boolean) | null } = {}): Promise<unknown> {
  if (!host) return false;
  const began = performance.now();
  const id = typeof pkg?.id === 'string' ? pkg.id : '(no id)';
  let loaded: Awaited<ReturnType<typeof loadTheme>> | null = null;
  let why: string | null = null;
  if (!pkg || typeof pkg !== 'object' || typeof pkg.id !== 'string') why = 'no package';
  else {
    // (Read ahead already while the cover went up, `readEarly`: that read.)
    const kept = previewing ? null : keptTheme(pkg);
    const ahead = takeEarly(pkg);
    if (kept && early?.pkg === pkg) early = null;
    let files: { [k: string]: Uint8Array<ArrayBuffer>; } | null = null;
    if (!ahead && !kept) { try { files = filesOf(pkg); } catch { why = 'its files aren\'t readable'; } }
    if (ahead || files || kept) {
      const read = files, settings = ownSettings(pkg);
      loaded = await materials.readTheme(wantsSystemMaterials(pkg.manifest), async () => {
        if (kept) return kept;
        if (!ahead) return readTheme(pkg, read ?? {}, { settings, schemes: !previewing && bothSchemes(pkg) });
        const ready = await ahead.read;
        // The outgoing sidebar keeps its appearance until handoff. WebKit
        // captures material support at sheet creation, even across replaceSync.
        // Reuse the checked CSS in a fresh sheet only if that support changed.
        if (ready.ok && ahead.materials !== knowsMaterials() && ready.report.css.includes('-apple-visual-effect')) ready.remake(bothSchemes(pkg));
        return ready;
      });
      if (!loaded.ok) why = `refused: ${(loaded as any).report.errors.length} problem(s) in ${reasonKinds((loaded as any).report.errors)}`;
    }
  }
  if (why) {
    if (previewing) return previewFailed(`Margin couldn’t draw it: ${why}.`);
    if (fallback) return void log('error', `Arcadia, the fallback theme, couldn't be drawn either (${why})`);
    return fallBack(id, why);
  }
  // A swap's theme read, a swipe begun meanwhile (`giveWay`; the input that came while it was read heard first): not
  // drawn, the runtime the swipe is in kept, the swap tried again once it has landed (DEFERRED). Its fonts go, and the
  // system's materials are as the theme drawn asks again (reading it set them for it).
  if (giveWay && loaded?.ok) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (giveWay()) {
      stats.themesReadUnused++;
      runtime?.clearIncoming(loaded);
      letGoTheme(loaded);
      void materials.restore(wantsSystemMaterials(drawn?.pkg?.manifest));
      return DEFERRED;
    }
  }
  const read = performance.now();
  if (!fallback && !previewing) themeFailure = null;
  // What a preview puts back: this, Arcadia standing in included.
  // (A preview on screen: never the package drawn, whatever it is.)
  if (!previewing) { drawn = { pkg, fallback }; drawnSettings = settingsKey(pkg); } else drawnSettings = null;
  const redrawFocus = runtime ? {
    settings: !runtime.vm?.launcher?.settingsPage || inSettings(document.activeElement),
    ask: runtime.askFocus(),
  } : undefined;
  const settingsView = loaded?.ok ? runtime?.takeSettings(loaded) : null;
  const keep = {
    ...(runtime ? {
      fullPage: runtime.ui.fullPage,
      ask: runtime.ui.ask,
      ...(settingsView ? { prompt: runtime.ui.prompt } : {}),
      palette: runtime.ui.palette,
      settingsOpen: runtime.ui.settingsOpen,
      settingsStatus: runtime.ui.settingsStatus,
      settingsCategory: localSettings() ? runtime.ui.settingsCategory : null,
      settingsBrowser: localSettings() ? runtime.ui.settingsBrowser : null,
      settingsSearch: runtime.ui.settingsSearch,
      settingsUndo: runtime.ui.settingsUndo,
    } : {}),
    notice: notices.view(), gesture: gestures.shown,
  };
  watcher.disconnect();
  // (The space in front drawn in this theme already, over the page: this one takes its place under it, its page area
  // the page's own again.)
  nextSpaces?.taking(wornOf(pkg));
  keepTurn(false);
  const again = !!runtime;
  // (The sidebar out over the page stays so, by the same rules: a space of another theme chosen in it, the pointer still on it.)
  const peek = runtime?.sidebar.kept() ?? null;
  runtime?.destroy();
  const before = theme;
  theme = loaded;
  if (!previewing && !fallback && theme) {
    keepTheme(pkg, theme);
    void turnOffFailed(host, theme);
  }
  letGoTheme(before);
  runtime = createRuntime({
    host, theme, container: document, ui: keep, peek, settingsView, redrawFocus, next: previewing ? null : makeNextSpaces(), onWarn: (message) => log('warn', message),
    // A space's own theme still to come: the app's last isn't it (it sends one as it changes, after the state that
    // shows it), or one is being drawn. Not while a theme is previewed: the app's isn't the one drawn.
    ...(previewing ? { preview: true } : { themeComing: (id: string) => wornOf(pendingTheme) !== id || swapsPending > 0 }),
    // A switch asked for here that didn't happen: why, as a notice (its request's error).
    onSwitchFailed: () => { notices.switchFailed(host?.takeFailure()?.error); },
    // Each chain of switches (keys pressed fast, a click during them) as it ends, in Margin.app's log:
    // whether the highlight ever went back (it must not). A lone switch that landed says nothing.
    onSwitchRun: (run) => { const line = describeSwitchRun(run); if (line) log('note', line); },
    // (⌃⇧= with nothing else to split with, and an app picked: the new pane once it's in front, `followSplitPick`.)
    onPalette: (what, request, split) => {
      splitPick = what === 'run' && split && request?.kind === 'host' && request.name === 'app.open' ? { front: runtime?.vm?.tab?.id ?? null, until: Date.now() + SPLIT_PICK_MS } : null;
    },
    // (What the UI opens as the palette's key does, a double-click on the sidebar's empty part: timed and logged as the
    // key's own, ui/behaviors/empty.ts.)
    openPalette: (options, by) => openPaletteTimed(options, by),
    // (The "+" menu's New Split (M2.10): as ⌃⇧= makes one.)
    addSplit: () => addSplitPane(),
    // (A space's background drawn, changed or gone: the colours around the page's corners told again.)
    onGround: () => measureNow(),
    onTopGround: () => { sayTopGround(); reportLook(); if (sliding()) fillsSoon(); },
    // (Edit Theme Color opened or closed: the keys taken or given back with it, and what takes the pointer told again.)
    // (An imported theme's panels aren't in its root, which is what `reportWant` watches: said from here.)
    onPanel: () => { hitsSoon(); queueMicrotask(followPopup); queueMicrotask(reportWant); },
    // (Edit Theme Color's glass: the system's materials while its panel is open.)
    materials: (on) => materials.panel(on),
  });
  // (Margin.app's holes as last said: the new runtime's background cut there too.)
  if (groundHoles) runtime.groundHoles(groundHoles, groundFilled);
  sayTopGround();
  reportLook();
  if (theme) prepareTheme(theme);
  prepareSheets(runtime.view.sheets ?? [], !!runtime.view.options.controlHints);
  if (host.windowHover) hoverChain = markHover(hoverChain, null);
  const root = runtime.view.rootElement();
  // The pointer over the page slot is the page's (the app lets it through); what the theme draws there keeps it.
  root?.setAttribute('m-passthrough', '');
  if (again && root) { root.setAttribute('m-arrived', ''); setTimeout(() => root.removeAttribute('m-arrived'), ARRIVED_MS); }
  followOutside();
  if (root) watcher.observe(root, { subtree: true, childList: true, attributes: true, characterData: false });
  lastHits = '';
  lastLayout = '';
  lastWant = '';
  lastChrome = '';
  measureNow();
  if (previewing && !usableLayout()) { previewFailed('Margin couldn’t use it: its page is too small to show, or outside the window.'); return false; }
  if (!fallback && !usableLayout()) return fallBack(id, 'its page slot is too small or outside the window');
  if (!previewing) drawnFor = shownSpace();
  // Settings says why Margin fell back to Arcadia (the theme field's status), until a theme draws.
  runtime.setUi({ settingsStatus: { ...(runtime.ui.settingsStatus ?? {}), theme: themeFailure ? { text: `Margin couldn’t draw the theme chosen here (${themeFailure.why}), so it’s using Arcadia.`, error: true } : undefined } });
  hitsSoon();
  reportWant();
  if (!saidReady && host.getState()) {
    const laidOut = performance.now();
    // (The size it was drawn at, by frames that came: Margin.app needs no other drawing when that's its window's by then. And
    // how long each part took since its script began, for the start's log.)
    const size = await nextFrame();
    saidReady = true;
    void post('ready', { size, ms: [began, read, laidOut, performance.now()].map(Math.round) }).catch(() => {});
  }
  return true;
}

// Another theme from the app while one is drawn (2026-11-20: a theme per space; chosen in the theme store). A space
// switched to in Margin.app's window: its theme comes in over the page, drawn ahead (`comesIn`, ui/next-space.ts), and the
// page's own is drawn under it (`swapUnder`). Else (the theme of the space shown changed; Margin for Windows; the page not on
// screen; a theme that can't be read ahead):
// drawn once a space swipe has landed (the space is asked for at the lift, its settle still sliding in the
// theme it started in), then with its motion (2026-12-08; before, 2026-11-20: none), ui/space-switch-motion.ts:
// - hosting one window or none (`movingSwap`): the page card goes from the old theme's place, size, corners, border and
//   shadow to the new one's, the hosted window following it each frame (the sidebar drag's live follow), a page of
//   Margin's own in it laid out with it (space-switch-motion.ts `followCard`), while the rest of the window turns into
//   the new theme in a circle growing from the new card's centre;
// - else (a split's or a card's several windows; the card not readable): the circle alone (`heldSwap`), the new theme
//   drawn whole in it.
// Without the motion (reduced motion, the page not on screen, no view transitions; `marginApp.setMotion(false)`) and
// with the circle alone: a page area bigger than the one before (Arcadia's 1264×933 after 1190×911), the
// theme before stays on screen (its picture: the app's cover, `appCover`, or else the document's view transition,
// overlay.html) until the hosted window has taken the new
// page area (the app's `hostedFrame`), at most HOSTED_WAIT_MS; then the new theme, the hosted window under it already its
// size (before: drawn first, the window was smaller than its card ~50-100 ms, 2026-11-20 20:18:23). A smaller one: drawn
// at once, the window bigger than it a moment, under the theme's frame. The first theme, the same theme again, or no
// picture to hold it with (no cover, no view transitions): drawn as before, at once.
const SWIPE_WAIT_MS = 4000;
// A trackpad phase's own time on this page's clock (performance.now()), from the app's (`up`, the event's, and `now`,
// as it was told, both on the system's clock): the two clocks' difference is the least ever seen of (when a message
// comes here - when it was told), a message's way here never quicker than it takes, and the clocks keeping step. (The
// least of the last few only, a run of swipes keeping the page busy, every one of them came late: each touch placed
// 10-30 ms after it happened, its first move taken for one before it, 2026-12-11, traced.) Learnt again if every one of
// the last few is half a second over it (a Mac woken from sleep: its clocks' difference may change). Undefined: not
// told (Margin for Windows, the tests), its phase placed as it comes.
let phaseOffset = Infinity;
const phaseRecent: number[] = [];
function phaseTime(up: unknown, now: unknown): number | undefined {
  if (typeof up !== 'number' || typeof now !== 'number' || !Number.isFinite(up) || !Number.isFinite(now)) return undefined;
  const here = performance.now();
  const sample = here - now;
  phaseRecent.push(sample);
  if (phaseRecent.length > 12) phaseRecent.shift();
  if (sample < phaseOffset) phaseOffset = sample;
  else if (phaseRecent.length === 12 && Math.min(...phaseRecent) - phaseOffset > 500) phaseOffset = Math.min(...phaseRecent);
  const at = up + phaseOffset;
  return at > here ? here : at < here - 5000 ? undefined : at;
}
const HOSTED_WAIT_MS = 300;
// The person's fingers moving on the trackpad over Margin's UI (the app's `wheelPhase`: `began`, its scroll under way,
// not lifted yet), and when that was last said: a swipe of theirs may be about to begin, a theme isn't drawn meanwhile
// (`swipeComing`). Fingers only resting (`mayBegin`, no scroll): held for only after a swipe (`swipeRun`).
let fingersMoving = false;
let fingersSaidAt = 0;
/** When the fingers last began to move (`began`): a swipe's touch. */
let touchedAt = -Infinity;
// After a swipe's lift: its momentum still coming (`momentum` till `momentumEnd`), or the fingers down again
// (`mayBegin`, before they move): the next swipe of a run through several spaces may begin. A theme drawn then took the
// page 100-280 ms as that swipe began, and was given up for it (2026-12-11: it got stuck when several spaces were
// swiped through). Held for only while a swipe's space is the one shown (`swipedTo`).
let momentumOn = false;
let fingersResting = false;
// The last space a swipe asked for or switched to (ui/behaviors/swipe.ts tells it: `m-swipe-switch`), and when.
let swipedTo: { spaceId: string, at: number } | null = null;
// (Told again as the swipe lands (its settle's own switch), no touch since: kept from when it was first told, the lift, so
// the momentum's hold runs from there, never restarted by the landing: 2026-12-11, measured ~1 s past the lift, not
// 0.5 s. A touch since (`touchedAt`): another swipe's, from now.)
document.addEventListener('m-swipe-switch', (e) => {
  const id = (e as CustomEvent).detail?.spaceId;
  if (typeof id !== 'string') { swipedTo = null; return; }
  if (swipedTo?.spaceId === id && touchedAt <= swipedTo.at && performance.now() - swipedTo.at < 1000) return; // (a landing: 0.25-0.5 s after its lift)
  swipedTo = { spaceId: id, at: performance.now() };
});
/** The space shown in this window now (as the sidebar draws it). */
const shownSpace = () => { const id = runtime?.vm?.space?.id; return typeof id === 'string' ? id : null; };
/** The space shown is the one a swipe went to, SWIPE_WAIT_MS ago at most (its swap is a swipe's). */
function swiped(): boolean {
  return !!swipedTo && performance.now() - swipedTo.at < SWIPE_WAIT_MS && shownSpace() === swipedTo.spaceId;
}
// A lifted swipe's momentum held for this long after it was let go at most (`swipedTo.at`, its lift): the next swipe
// of a run touches down within it (0.1-0.3 s after the lift; its settle is 0.25-0.4 s); a hard flick's momentum (1-2 s)
// doesn't keep its space's theme, and its transition, from coming. Fingers down again hold it however long, as said
// (`mayBegin`: the next swipe comes). (0.7 s before, restarted as the swipe landed: the transition came ~0.4 s after
// it landed; 2026-12-11: "don't delay too much".)
const MOMENTUM_HOLD_MS = 320;
/** A run of swipes may go on: after a swipe, its momentum (MOMENTUM_HOLD_MS from its lift at most) or the fingers resting
 *  again, said SWIPE_WAIT_MS ago at most. */
function swipeRun(): boolean {
  if (!swiped() || performance.now() - fingersSaidAt >= SWIPE_WAIT_MS) return false;
  // Settings can take input as soon as the sidebar lands. Residual wheel momentum alone used
  // to leave the controls waiting for the rest of the momentum hold. A slide or touch still holds.
  return fingersResting || (momentumOn && !localSettings() && performance.now() - swipedTo!.at < MOMENTUM_HOLD_MS);
}
/** The sidebar sliding: a swipe's slide under way or settling (ui/behaviors/swipe.ts `m-swiping`, `m-settling`). */
function sliding(): boolean {
  const root = runtime?.view.rootElement();
  return !!root && (root.matches('.m-swiping, .m-settling') || !!root.querySelector('.m-swiping, .m-settling'));
}
/** A swipe under way (sliding), or the fingers moving on the trackpad, or a run of swipes going on (`swipeRun`). A lift
 *  never said: not after SWIPE_WAIT_MS. */
function swipeComing(): boolean {
  return sliding() || (fingersMoving && performance.now() - fingersSaidAt < SWIPE_WAIT_MS) || swipeRun();
}
/** Once no swipe is coming (true), or SWIPE_WAIT_MS on (false: drawn anyway). */
function swipeLanded(sooner: () => boolean = () => false): Promise<boolean> {
  if (!swipeComing() || sooner()) return Promise.resolve(true);
  const from = performance.now();
  return new Promise((resolve) => {
    // (Timers, not frames: an overlay off screen gets none.)
    const check = () => (!swipeComing() || sooner() ? resolve(true) : performance.now() - from > SWIPE_WAIT_MS ? resolve(false) : void setTimeout(check, 10));
    setTimeout(check, 10);
  });
}
/** A swap given up before its theme was drawn (a swipe began meanwhile): tried again once it has landed. */
const DEFERRED = Symbol('deferred');
/** The swap under way waited SWIPE_WAIT_MS for a swipe already: it draws its theme now, whatever comes. */
let swapForced = false;
/** Whether the swap under way gives way to a swipe begun since it began (`swipeComing`), its theme not drawn yet. */
const swipeBegunSince = () => !swapForced && swipeComing();
/** How a swap mounts its theme: given way to a swipe begun while it was read. */
const SWAP_MOUNT = { giveWay: swipeBegunSince };
// A swipe begun while a switch's motion is under way (its card moving, the theme before pictured over the window for its
// circle or effect, up to 1.9 s): the motion at its end at once, the picture gone, so the fingers move the sidebar
// drawn, never under a picture of it. (After the sidebar's own listener: the swipe it began, if any, is on by then.)
addEventListener('wheel', () => { if (moving && sliding()) moving.finish(); }, { passive: true });
type Box = { left: number, top: number, right: number, bottom: number };
/** The hosted window's bounds in this page, as the app last said them (`hostedFrame`); null: none hosted. */
let hostedBox: Box | null = null;
const hostedWaiters = new Set<() => void>();
function wakeHostedWaiters() {
  for (const wake of [...hostedWaiters]) wake();
}
function hostedFrameSaid(rect: unknown) {
  hostedBox = Array.isArray(rect) && rect.length === 4 && rect.every((v) => Number.isFinite(v)) && rect[2] > 0 && rect[3] > 0
    ? { left: rect[0], top: rect[1], right: rect[0] + rect[2], bottom: rect[1] + rect[3] } : null;
  wakeHostedWaiters();
}
/** The ground above this window, which the app draws beside the display's camera (`topGround`: MarginWindowController
 *  .sayTopGround): how high it is, and how far down the window it reaches; null: none. Said as it changes (ui/top-ground.ts). */
let top: { above: number, below: number } | null = null;
let topKey: string | null = null;
let topOf = '';
let topDrawn = new Set<string>(); // the textures in what was said last: the app has them drawn, their pictures not sent again
function sayTopGround() {
  if (!top || !runtime) return;
  const now = (drawnOver ?? runtime).topGround(top.above, top.below, topKey);
  if (now === 'same') return;
  if (!now) { topKey = null; topOf = ''; void post('topGround', {}).catch(() => {}); return; }
  const { key, of, ...body } = now;
  // (Another space or theme all at once: faded to, as the ground's own.)
  const fade = topOf && of !== topOf && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 0;
  topKey = key;
  topOf = of;
  const textures = body.textures.map((t) => (topDrawn.has(t.key) ? { ...t, url: '' } : t));
  topDrawn = new Set(body.textures.map((t) => t.key));
  void post('topGround', { ...body, textures, fade }).catch(() => {});
}
/** The holes Margin.app cuts in its ground as it last said them (`groundHoles`: MarginWindowController.sayGroundHoles,
 *  the core's page `ground_holes_message`), each a box with its corners; null: none said yet. A space's background is
 *  cut there (ui/background.ts `holes`), kept here for the runtime a theme swap makes next. */
let groundHoles: { left: number, top: number, width: number, height: number, radii: number[] }[] | null = null;
let groundFilled = false; // what its windows leave of them it draws itself, a drag followed (ui/runtime.ts `filled`)
function groundHolesSaid(list: unknown, filled = false) {
  groundFilled = filled;
  groundHoles = (Array.isArray(list) ? list : []).flatMap((h) => {
    const r = h?.rect, c = h?.radii;
    if (!Array.isArray(r) || r.length !== 4 || !r.every((v) => Number.isFinite(v)) || r[2] <= 0 || r[3] <= 0) return [];
    const radii = Array.isArray(c) && c.length === 4 && c.every((v) => Number.isFinite(v) && v >= 0) ? c.map(Number) : [0, 0, 0, 0];
    return [{ left: r[0], top: r[1], width: r[2], height: r[3], radii }];
  });
  runtime?.groundHoles(groundHoles, groundFilled);
  nextSpaces?.groundHoles(groundHoles, groundFilled);
}
/** Every visible host's window in this page while more than one is (docs/PEEK-SPLIT.md §1: a card, a split's panes),
 *  as the app last said them (`hostedFrames`), back to front; empty: one host (its frame is `hostedBox`). */
type HostedFrame = { role: 'main' | 'pane' | 'card', focused: boolean, box: Box };
let hostedBoxes: HostedFrame[] = [];
function hostedFramesSaid(list: unknown) {
  hostedBoxes = (Array.isArray(list) ? list : []).flatMap((f): HostedFrame[] => {
    const r = f?.rect;
    if (!Array.isArray(r) || r.length !== 4 || !r.every((v) => Number.isFinite(v)) || r[2] <= 0 || r[3] <= 0) return [];
    const role = f.role === 'pane' || f.role === 'card' ? f.role : 'main';
    return [{ role, focused: f.focused === true, box: { left: r[0], top: r[1], right: r[0] + r[2], bottom: r[1] + r[3] } }];
  });
}
/** The windows on screen told to the page (a split waits for them before its own drawing shows: behaviors/split.ts):
 *  every visible host's when several are, else the one hosted. */
function tellHostedFrames() {
  const list = hostedBoxes.length ? hostedBoxes.map((f) => ({ role: f.role, box: f.box })) : hostedBox ? [{ role: 'main' as const, box: hostedBox }] : [];
  host?.setHostedFrames?.(list);
}
/** The page slot as the theme drawn now lays it out (the layout reported to the app). */
function slotBox(): Box | null {
  const g = host?.layout;
  if (!g) return null;
  return { left: g.insets.left, top: g.insets.top, right: g.container.width - g.insets.right, bottom: g.container.height - g.insets.bottom };
}
const covers = (a: Box, b: Box, e = 2) => a.left <= b.left + e && a.top <= b.top + e && a.right >= b.right - e && a.bottom >= b.bottom - e;
/** What the hosted windows cover of the page area: the one hosted, or a split's panes together (a card over it aside);
 *  null: none. */
function hostedCover(): Box | null {
  const panes = hostedBoxes.filter((f) => f.role !== 'card').map((f) => f.box);
  if (!panes.length) return hostedBox;
  return { left: Math.min(...panes.map((b) => b.left)), top: Math.min(...panes.map((b) => b.top)), right: Math.max(...panes.map((b) => b.right)), bottom: Math.max(...panes.map((b) => b.bottom)) };
}
// The outgoing window may disappear after a theme has started waiting for a frame. Once Settings owns
// the page, there is no replacement frame. While leaving Settings, pageHosted takes precedence as usual.
const localSettings = () => !!host?.appWindow && (host.settingsAsked || host.themesAsked || host.startAsked);
/** Whether the page area is all Margin's own now: no window of an app's in it, nor on its way there. */
const ownCard = () => !!host?.appWindow && !(host as { pageHosted?: boolean }).pageHosted && !hostedBoxes.length && !host.layout?.panes;
/** Wait for a hosted window (covering the new slot when given), or the local page taking its place. */
function waitForHostedFrame(pkg: unknown, slot?: Box): Promise<boolean> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (ok: boolean) => { hostedWaiters.delete(check); if (timer) clearTimeout(timer); resolve(ok); };
    function check() {
      if (pkg !== pendingTheme) finish(false);
      else {
        const box = hostedCover();
        if (localSettings() || (box && (!slot || covers(box, slot)))) finish(true);
      }
    }
    hostedWaiters.add(check);
    timer = setTimeout(() => finish(false), HOSTED_WAIT_MS);
    check();
  });
}
/** The motion's switch (`marginApp.setMotion`: the app's tests turn it off, or on even in a page that's hidden, as
 *  theirs are off every display). */
let motionOn: boolean | 'always' = true;
/** The motion under way (`finish`: to its end at once: another theme, the window resized); null: none. */
let moving: { finish(): void } | null = null;
const transitions = () => typeof (document as any).startViewTransition === 'function';
/** The old theme's picture while the new one is drawn: Margin.app's (ThemeCover.swift; the Mac's, 2026-12-08), asked
 *  first. A view transition's is the way only where the app gives none (Margin for Windows answers false): WebKit keeps
 *  every view transition's pictures for good (~46 MB each at 1512 × 982, nothing the page does frees them), which took
 *  Margin's page to 2.5 GB after a few minutes of switches between spaces with other themes. */
// The way the old theme goes (Settings › Appearance, "Space transition": ui/space-transitions.ts): the circle, or one of
// the app's effects (CoverEffects.swift), shuffle never the same one twice running. The app's shaders made once a style
// other than the circle is chosen, as a cover goes up (while the new theme is drawn), not as the first one is shown.
let lastTransition: string | null = null;
let coverWarm = false;
const transitionChosen = () => (host?.getState()?.settings as { spaceTransition?: unknown } | undefined)?.spaceTransition;
// The transition for the next reveal, chosen once (counted, and kept as the last for Shuffle's next).
let picked: string | null = null;
// A swap to the theme of a space a swipe landed on takes the transition chosen too, as a click's does (2026-12-11,
// decisions/2026-12-11-swipe-transition.md; for
// a day it was a 0.2 s fade instead). A run of swipes stays smooth by what's held: the theme drawn once the run
// has ended (`swipeLanded`), only the last space's, and a swipe begun during its motion ends that motion at once.
function chooseTransition() {
  const style = pickTransition(transitionChosen(), lastTransition);
  lastTransition = style;
  stats.transitions.push(style);
  if (stats.transitions.length > 20) stats.transitions.shift();
  return style;
}
/**
 * The space shown asked for in another theme (the store, Settings, a theme added): Margin.app turns its page to the light
 * or dark of what that theme's background says as the library has it, before the theme itself comes, and the one still on
 * screen went from dark to light first. Kept as it is from the ask until the new one is drawn, or the old one is in the
 * app's picture; for as long as the app keeps it, if none comes. The app's answer with nothing to draw: let go.
 */
const TURN_KEPT_MS = 3000; // (MarginWindowController.swift `pageHoldsAppearance`)
let turnKept = false, turnTimer: ReturnType<typeof setTimeout> | undefined;
function keepTurn(on: boolean) {
  if (on === turnKept) return;
  turnKept = host?.holdAppearance(on, 'theme') === true && on;
  clearTimeout(turnTimer);
  if (turnKept) turnTimer = setTimeout(() => keepTurn(false), TURN_KEPT_MS);
}
/** The space shown is in another theme than the one drawn, as the library has it: that one is on its way. */
function themeOnItsWay() {
  const state = host?.getState() as Record<string, any> | null, space = state?.spaces?.find((s: { id: string }) => s.id === shownSpace());
  return !!space && spaceThemeId(space, state!.settings, host?.platform?.features) !== wornOf(drawn?.pkg);
}
function themeAsked(type: string, payload: Record<string, any>, answered: Promise<unknown>) {
  const shown = shownSpace(), its = payload.spaceId === shown;
  const asks = (type === 'setSpaceTheme' && its) || (type === 'renameSpace' && its && 'theme' in payload)
    || (type === 'updateSettings' && 'theme' in (payload.patch ?? {})) || (type === 'theme.remove' && payload.id === wornOf(drawn?.pkg));
  if (!asks || !shown) return;
  keepTurn(true);
  void answered.then(() => { if (!swapsPending && !themeOnItsWay()) keepTurn(false); });
}
/** Once the window is in the light or dark of the space shown, a moment at the most. */
const TURN_MS = 250; // (as ui/next-space.ts `turned`)
async function windowTurned() {
  const dark = matchMedia('(prefers-color-scheme: dark)'), state = host?.getState() as Record<string, any> | null, id = shownSpace();
  const space = state?.spaces?.find((s: { id: string }) => s.id === id), system = typeof host?.systemDark === 'boolean' ? host.systemDark : dark.matches;
  if (!space || (appearanceOf(space.background, spaceDark(state, id, host?.platform?.features, system)) === 'dark') === dark.matches) return;
  await new Promise<void>((resolve) => {
    const over = () => { clearTimeout(late); dark.removeEventListener('change', over); resolve(); }, late = setTimeout(over, TURN_MS);
    dark.addEventListener('change', over);
  });
}
let coverUp = 0;
const appCover: Cover = {
  // (The Mac's answer: true, up; "none", no picture now (never a view transition then). Margin for Windows': false.)
  show: () => { coverUp++; const asked = post('cover', { step: 'show' }); startEarly(); return asked.then(async (up) => {
    // (The theme before is in the picture: the window turns under it, and then the next one is drawn. Drawn before that, what
    // of it fades between its colors went from light to dark in sight: Gray's edges, for 0.3 s, filmed 2026-12-29.)
    if (up === true && turnKept) { keepTurn(false); await windowTurned(); }
    if (up === true && !coverWarm && usesEffects(transitionChosen())) { coverWarm = true; void post('cover', { step: 'warm' }).catch(() => {}); }
    return up === true ? true : up === 'none' ? 'none' : false;
  }, () => 'none' as const); },
  cut: (box) => { void post('cover', { step: 'cut', box }).catch(() => {}); },
  pick: () => (picked = chooseTransition()),
  reveal: (c, ms, style) => {
    const as = style ?? picked ?? chooseTransition();
    picked = null;
    return post('cover', { step: 'reveal', x: c.x, y: c.y, r0: c.r0, r1: c.r1, ms, style: as }).then((grown) => grown === true, () => false);
  },
  underway: () => post('cover', { step: 'underway' }).then((yes) => yes === true, () => false),
  end: () => { void post('cover', { step: 'end' }).catch(() => {}); },
  up: () => coverUp,
};
const coverAsked = () => !!host?.appWindow;
function motionWanted(): boolean {
  return !!motionOn && !!host?.appWindow && (coverAsked() || transitions()) && (motionOn === 'always' || (document.visibilityState === 'visible'
    && !matchMedia('(prefers-reduced-motion: reduce)').matches));
}
async function swapTheme(pkg: any): Promise<unknown> {
  // Only the last theme the app sent is drawn, from the one on screen: swiped on through several spaces before the
  // first's landed, each one's theme came meanwhile (2026-12-08: from the first space's theme to the one stopped
  // at, never through each between). Already drawn, the very same package (back to a space with the theme on screen):
  // nothing to draw, nothing moves.
  if (pkg !== pendingTheme) return skipped(pkg, 'superseded');
  if (sameAsDrawn(pkg)) return skipped(pkg, 'drawn');
  const other = !!runtime && !!drawn && (wornOf(drawn.pkg) !== wornOf(pkg) || !!theme?.outgrown(ownSettings(pkg)));
  if (!other) return mount(pkg);
  // Drawn once no swipe is coming: its slide landed and the fingers lifted. A swipe begun before its theme is drawn
  // (the picture up, the new theme about to be drawn in its place): given way to, the swap tried again once it has
  // landed (`DEFERRED`). Drawing a theme takes the page 100–280 ms and makes a new sidebar: a swipe under way then was
  // frozen, then lost with the sidebar it was in, and the next ones went on under the theme's picture (2026-12-09:
  // swiping fast back and forth, it slowed down and stopped between spaces).
  for (;;) {
    const out = await swapOnce(pkg);
    if (out !== DEFERRED) return out;
    stats.themesDeferred++;
    log('note', `theme ${JSON.stringify(wornOf(pkg).slice(0, 64))} not drawn yet: a swipe began first, drawn once it has landed`);
  }
}
/** The theme on screen loaded and drawn anew, as a switch to another is (ui/host.ts `redrawTheme`). */
function redrawTheme() {
  const pkg = pendingTheme;
  if (!pkg || preview.pkg || drawn?.pkg !== pkg) return; // (one on its way is drawn as it's asked for now)
  swapsPending++;
  mounting = mounting.then(() => swapTheme(pkg)).finally(() => { swapsPending--; if (!swapsPending) runtime?.render(); });
}
async function swapOnce(pkg: any): Promise<unknown> {
  if (swipeComing()) stats.themeAfterSwipe = wornOf(pkg);
  // (Whole over the page already: drawn under it at once, whatever the fingers may do next.)
  swapForced = !(await swipeLanded(() => !!nextSpaces?.whole && nextSpaces.theme === wornOf(pkg)));
  stats.themeAfterSwipe = '';
  return swapLanded(pkg);
}
async function swapLanded(pkg: any): Promise<unknown> {
  if (pkg !== pendingTheme) return skipped(pkg, 'superseded');
  if (sameAsDrawn(pkg)) return skipped(pkg, 'drawn');
  if (await comesIn(pkg)) return swapUnder(pkg);
  if (pkg !== pendingTheme) return skipped(pkg, 'superseded');
  if (!motionWanted()) return heldSwap(pkg, false);
  // (An app's window on its way into the page area, the theme here first (a switch parks the one shown, then shows the
  // next: 2026-12-09, from Notes to a Safari tab, the theme came in the ~50 ms between): waited for, at most
  // HOSTED_WAIT_MS, so its card moves rather than the circle alone. Not for a page of Margin's own, nothing to wait for.)
  // (Nor for one that isn't coming: minimized, in another window, out of Margin's.)
  if (hostedBox == null && host?.pageHosted && !hostedBoxes.length && !['minimized', 'elsewhere', 'outside'].includes(String(host.pageState))) {
    stats.themeComing = wornOf(pkg); // (its id while it waits: the app's tests wait for it)
    await waitForHostedFrame(pkg);
    stats.themeComing = '';
    if (pkg !== pendingTheme) return skipped(pkg, 'superseded');
    if (sameAsDrawn(pkg)) return skipped(pkg, 'drawn');
  }
  const page = runtime?.view.pageEl;
  // (One hosted window, or none (a page of Margin's own in the card, Settings', the launcher's, the loader), the page
  // drawn whole: the card moves, what's in it laid out with it each frame. Before, a page of Margin's own took the
  // circle alone, the new one drawn at its card from the start: its part past the old card hidden until the picture
  // had gone, 2026-12-09. A split's panes, or a card's window too: the circle alone.)
  // (No window of an app's there, one of Margin's own pages or nothing: nothing shows through the card, so the theme before
  // goes as one picture, the page in it too. Its card kept out of that, the page was the new theme's in one frame while
  // the sidebar alone went over into it: a flicker as a theme was chosen in the theme store, 2026-12-28.)
  if (ownCard() && coverAsked()) return heldSwap(pkg, true);
  const card = (hostedBox != null || !!host?.appWindow) && !hostedBoxes.length && !host?.layout?.panes && page instanceof HTMLElement;
  return card ? movingSwap(pkg, page) : heldSwap(pkg, true);
}
/** Whether the theme comes in over the page with the space shown (ui/next-space.ts): on its way already, or from now, where
 *  another space is shown than the one the page's own was drawn for (its theme read first, if it wasn't). */
let drawnFor: string | null = null;
async function comesIn(pkg: any): Promise<boolean> {
  const next = makeNextSpaces(), space = shownSpace();
  if (!next || !pkg || !space) return false;
  const name = wornOf(pkg);
  if (next.theme === name) return true;
  if (space === drawnFor || next.otherTheme(space) !== name) return false;
  if (!keptTheme(pkg)) {
    const was = keptThemes.get(name); // (changed since)
    if (was) { keptThemes.delete(name); letGoTheme(was.theme); }
    await readAside(pkg);
  }
  return pkg === pendingTheme && shownSpace() === space && !swipeComing() && next.come(space);
}
const PICTURES_MAX_MS = 600;
/** The space shown has a picture under its theme. */
const pictured = () => !!host?.getState()?.spaces?.find((s: { id: string }) => s.id === shownSpace())?.background?.image;
/** The space's picture under the theme just drawn: read before the theme is seen, or it came in without it and the picture a moment later. */
async function groundRead() {
  const coming = runtime?.pictureComing();
  if (!coming) return;
  await Promise.race([coming, new Promise((resolve) => setTimeout(resolve, PICTURES_MAX_MS))]);
  await nextFrame();
}
/** The swap to the theme that comes in over the page: once it's whole, drawn under it, which then goes. Nothing moves then. */
async function swapUnder(pkg: any) {
  const asked = performance.now(), next = nextSpaces!;
  if (!(await next.arrived())) return DEFERRED;
  await next.turned();
  if (pkg !== pendingTheme) return skipped(pkg, 'superseded');
  // (Swiped on, or another space pressed, while the window turned to its light or dark: what was over the page goes back, and
  // drawn now, the theme would have ended that slide in the middle. Once it's in.)
  if (!next.whole || next.theme !== wornOf(pkg)) return DEFERRED;
  const from = performance.now();
  const result = await mount(pkg);
  recordSwap({ id: wornOf(pkg), ms: Math.round(performance.now() - from), waitedMs: Math.round(from - asked), covered: true, motion: 'blend', picture: 'none' }, null);
  // (One of Margin's own pages: with its pictures, as the drawing over it has them.)
  await Promise.race([runtime?.themeStoreDrawn(), new Promise((resolve) => setTimeout(resolve, PICTURES_MAX_MS))]);
  await nextFrame();
  next.release();
  return result;
}
function skipped(pkg: any, why: 'superseded' | 'drawn') {
  if (early?.pkg === pkg) dropEarly();
  stats.themesSkipped[why]++;
  log('note', `theme ${JSON.stringify(wornOf(pkg).slice(0, 64))} not drawn: ${why === 'superseded' ? 'another came after it first' : 'it\'s the one drawn'}`);
}
/** The package drawn now, exactly (its files and settings too; not Arcadia standing in for it, nor a runtime gone). */
function sameAsDrawn(pkg: any): boolean {
  if (!runtime || !drawn || drawn.fallback || !pkg || wornOf(drawn.pkg) !== wornOf(pkg)) return false;
  if (drawnSettings === null || drawnSettings !== settingsKey(pkg)) return false;
  try { return drawn.pkg === pkg || JSON.stringify(drawn.pkg) === JSON.stringify(pkg); } catch { return false; }
}
/** The theme's settings as its package was drawn with them (`mount`), to say whether drawing it again would differ;
 *  null while a preview is on screen. */
let drawnSettings: string | null = null;
/** A package's theme.json as an object (the app sends it as text; checked when it's loaded), kept per package; null: unreadable. */
const manifests = new WeakMap<object, any>();
function manifestOf(pkg: any) {
  if (!pkg || typeof pkg !== 'object') return null;
  if (typeof pkg.manifest !== 'string') return pkg.manifest ?? null;
  if (!manifests.has(pkg)) { let m = null; try { m = JSON.parse(pkg.manifest); } catch {} manifests.set(pkg, m); }
  return manifests.get(pkg);
}
/** A theme's own settings as saved, Margin's one sidebar width over them (ui/theme-schema.ts themeOwnSettings). */
const ownSettings = (pkg: any) => themeOwnSettings(host?.getState()?.settings, manifestOf(pkg), wornOf(pkg));
const settingsKey = (pkg: any) => { try { return JSON.stringify(ownSettings(pkg) ?? null); } catch { return null; } };
function recordSwap(entry: { id: string, ms: number, waitedMs: number, covered: boolean, motion: 'card' | 'circle' | 'blend' | 'none', frames?: number, motionMs?: number, picture: 'cover' | 'transition' | 'none' }, waited: string | null) {
  stats.themeSwaps.push(entry);
  if (stats.themeSwaps.length > 20) stats.themeSwaps.shift();
  const how = entry.motion === 'card' ? `, its card moved in ${entry.frames} frame(s) over ${entry.motionMs} ms` : entry.motion === 'circle' ? ', shown in its circle' : entry.motion === 'blend' ? ', come in over the one before' : '';
  const pictured = entry.picture === 'cover' ? ', the theme before pictured by the app' : entry.picture === 'transition' ? ', the theme before pictured by a view transition' : '';
  log('note', `theme ${JSON.stringify(entry.id.slice(0, 64))} drawn in ${entry.ms} ms${waited ? ` (${waited})` : ''}${how}${pictured}`);
}
/** The swap held for the hosted window (above), the new theme shown at once or (`circle`) in its circle. The theme before
 *  pictured by the app (`appCover`) or, where it gives none, by a view transition. */
async function heldSwap(pkg: any, circle: boolean) {
  const hold = !!host?.appWindow && hostedBox != null;
  if (swipeBegunSince()) return DEFERRED;
  // (Without the motion and nothing to hold for: at once, but where the window turns light or dark with it or a picture is read
  // for it. Those are waited for behind the app's picture of the theme before, or it came in the other one's light or dark for
  // a few frames: the theme store with less motion asked for, 2026-12-29.)
  if (!hold && !circle && !(coverAsked() && (turnKept || pictured()))) return mount(pkg, SWAP_MOUNT);
  if (coverAsked()) {
    const from = performance.now();
    const before = circle ? runtime?.view.measurePageOuter() ?? null : null;
    let cancelled = false;
    let finish!: () => void;
    const interrupted = circle ? new Promise<void>((resolve) => { finish = resolve; }) : null;
    // A newer request no longer needs this cover's native reply.
    if (circle) moving = { finish: () => { cancelled = true; finish(); appCover.end(); } };
    let shown: boolean | 'none' = false;
    try {
      shown = await appCover.show();
      if (shown === true) {
        try {
          // (A swipe begun while the picture went up: nothing drawn, the picture gone, the swap tried again.)
          if (swipeBegunSince()) return DEFERRED;
          const { result, waitMs, covered, waited } = await drawHeld(pkg);
          if (result === DEFERRED) return DEFERRED;
          recordSwap({ id: wornOf(pkg), ms: Math.round(performance.now() - from), waitedMs: waitMs, covered, motion: circle ? 'circle' : 'none', picture: 'cover' }, waited);
          if (circle && !cancelled) {
            const to = runtime?.view.measurePageOuter() ?? null;
            const viewport = { width: innerWidth, height: innerHeight };
            const centre = { left: viewport.width / 2, top: viewport.height / 2, width: 0, height: 0 };
            // (The old picture cut out where both themes draw the card: the circle grows around the card, never over it,
            // as when the card moves. Before, the circle went over the card too: 2026-12-09.)
            const hole = before && to && !ownCard() ? sharedCard(before, to) : null;
            if (hole) appCover.cut(hole);
            const style = appCover.pick!();
            const reveal = appCover.reveal(revealCircle(before ?? to ?? centre, to ?? centre, viewport), revealDuration(style), style);
            await Promise.race([reveal, interrupted]);
          }
          return result;
        } finally {
          appCover.end();
        }
      }
    } finally {
      if (circle) moving = null;
    }
    // (No picture now: drawn as it is, never with a view transition, which keeps its pictures for good.)
    if (swipeBegunSince()) return DEFERRED;
    if (shown === 'none' || !transitions()) return mount(pkg, SWAP_MOUNT);
  }
  if (swipeBegunSince()) return DEFERRED;
  if (!transitions()) return mount(pkg, SWAP_MOUNT);
  let result: unknown = false;
  const from = performance.now();
  let waited: string | null = null;
  let waitMs = 0;
  let covered = true;
  const before = circle ? runtime?.view.measurePageOuter() ?? null : null;
  if (circle) motionBegins(document.documentElement);
  let transition: any;
  try {
    transition = (document as any).startViewTransition(async () => {
      const drawn = await drawHeld(pkg);
      ({ result, waitMs, covered, waited } = drawn);
      if (result === DEFERRED) return;
      if (circle) circleAt(document.documentElement, before, runtime?.view.measurePageOuter() ?? null, { width: innerWidth, height: innerHeight });
    });
    if (circle) moving = { finish: () => transition.skipTransition?.() };
    await transition.updateCallbackDone.catch(() => {});
    // (Given way to a swipe: nothing changed, nothing to show.)
    if (result === DEFERRED) { try { transition.skipTransition?.(); } catch { /* over already */ } return DEFERRED; }
    recordSwap({ id: wornOf(pkg), ms: Math.round(performance.now() - from), waitedMs: waitMs, covered, motion: circle ? 'circle' : 'none', picture: 'transition' }, waited);
    if (circle) await transition.finished.catch(() => {});
  } finally {
    if (circle) { moving = null; motionOver(document.documentElement); }
  }
  return result;
}
/** The new theme drawn under the theme before's picture, held for the hosted window: a bigger page area shown once the
 *  window has taken it, at most HOSTED_WAIT_MS. */
async function drawHeld(pkg: any): Promise<{ result: unknown, waitMs: number, covered: boolean, waited: string | null }> {
  const result = await mount(pkg, SWAP_MOUNT);
  if (result !== DEFERRED) await groundRead();
  if (result === DEFERRED) return { result, waitMs: 0, covered: true, waited: null };
  // (The window covers the new slot already, a smaller one: shown at once.)
  const slot = slotBox();
  const box = hostedCover();
  if (!slot || !box || localSettings() || covers(box, slot)) return { result, waitMs: 0, covered: true, waited: null };
  const t = performance.now();
  // (The theme held for the hosted window: its id while it waits, '' again after. The app's tests wait for it.)
  stats.themeHolding = wornOf(pkg);
  const covered = await waitForHostedFrame(pkg, slot);
  stats.themeHolding = '';
  const waitMs = Math.round(performance.now() - t);
  return { result, waitMs, covered, waited: localSettings() ? null : covered ? `the hosted window took its page area in ${waitMs} ms first` : `the hosted window not at its page area within ${HOSTED_WAIT_MS} ms: shown anyway` };
}
/**
 * The swap with its card's motion (ui/space-switch-motion.ts `moveCard`). The page's own reports held meanwhile (the new
 * theme's measures, as it's drawn, would place the hosted window at once): the card's frames are the layouts said, the
 * app told a live follow begins (`sidebar.resizing`, as a drag of the sidebar's edge) once the new card is drawn. At the
 * end: the layout as it is said (the hold over), then the follow over (the app places the window once more, there).
 */
async function movingSwap(pkg: any, page: HTMLElement) {
  const app = host;
  const before = app?.layout;
  if (!app || !before) return heldSwap(pkg, true);
  let result: unknown = false;
  // (A swipe begun while the picture went up: nothing drawn, the picture gone at once, the swap tried again.)
  let deferred = false;
  let to: ReturnType<NonNullable<typeof runtime>['measure']> = null;
  let fills: (string | null)[] | null = null;
  let under: string | null = null;
  let following = false;
  // (The hosted window grows while the card moves (`settle`); placed at its own size, the follow over (`placeNow`).)
  let windowGrows = false;
  let placed = false;
  // The follow over: the page's own layout said again (the hold over) and the hosted window placed once at it.
  const placeNow = () => {
    placed = true;
    app.holdLayout(false);
    lastLayout = '';
    measureNow();
    if (following) app.perform('sidebar.resizing', { on: false });
    following = false;
  };
  // (The runtime drawing its own ground under it while the card moves: a page of Margin's own in the card.)
  const grounded: { by: NonNullable<typeof runtime> | null } = { by: null };
  const run = moveCard(window, page, {
    async draw() {
      if (swipeBegunSince()) { deferred = true; return null; }
      result = await mount(pkg, SWAP_MOUNT);
      if (result === DEFERRED) { deferred = true; result = false; return null; }
      await groundRead();
      const el = runtime?.view.pageEl;
      return result && el instanceof HTMLElement ? el : null;
    },
    drawn(card, from, next) {
      const g = runtime?.measure() ?? null;
      // (No card to move to: a split shown by now, or a card's window with it. The circle alone, from here.)
      if (!g || g.panes || hostedBoxes.length) return false;
      to = g;
      // (The colours around the page's corners read before its own are quieted. While the card doesn't only grow, the
      // old theme's: what shows past the hosted window outside the circle is the old theme's ground.)
      const newFills = cornerFill(card, { ground: runtime ? runtime.backgroundAt : null })?.fills ?? null;
      const a = from.box, b = next.box;
      const grows = b.left <= a.left && b.top <= a.top && b.left + b.width >= a.left + a.width && b.top + b.height >= a.top + a.height;
      fills = grows ? newFills : before.fills ?? newFills;
      // (The new theme's loader's colour from here: an item still opening is drawn with it under the picture.)
      under = runtime?.pageLoaderColor() ?? null;
      // (A page of Margin's own in the card (Settings, the launcher, a loader), no window of an app's: the new theme's
      // ground drawn whole under it while the card grows into its new place, never nothing (runtime.ts ownGround).)
      if (!app.pageHosted && hostedBox == null && runtime?.ownGround(true, newFills?.find((f) => typeof f === 'string') ?? null)) grounded.by = runtime;
      // The largest page area lets a Safari tile draw ahead where the card grows.
      // Hosts without live reflow keep that size until the card reaches its destination.
      const keep = keptSize(before, g);
      following = !localSettings() && app.perform('sidebar.resizing', { on: true, keep }) === true;
      const was = holeOf(before);
      windowGrows = !!keep && (keep.width > was.width + 0.5 || keep.height > was.height + 0.5);
      return true;
    },
    // Give the browser time to draw the first increase under the old card before
    // uncovering that edge. A window given no frames waits at most 100 ms per turn.
    async settle() {
      if (!following || !windowGrows || localSettings()) return;
      await nextFrame();
      await nextFrame();
    },
    async unmoved() {
      if (deferred) { run?.finish(); return; }
      app.holdLayout(false);
      lastLayout = '';
      measureNow();
      // (Held for the hosted window as without the motion: a bigger page area shown once it's there, at most 300 ms.)
      const slot = slotBox();
      if (slot && hostedBox && !covers(hostedBox, slot)) await waitForHostedFrame(pkg, slot);
    },
    layout: p => to && mixLayout(before, to, p),
    frame(_look, p, now) {
      if (!to || !now || placed) return;
      if (following && app.pageSlides && app.pageHosted) runtime?.moveGround(now, p === 0);
      app.reportLayout({ ...now, windowId: app.windowId, mode: app.mode, fills, under }, { motion: true });
      // The card in its new place (its edges at the new card's whole points; only its corners and colours still on their
      // way, by fractions of a point): the follow over at once, the hosted window placed at its own size there, as at
      // its end. Before, it was kept at the larger size until the old picture had gone, ~0.2-0.5 s later: a smaller new
      // card stood over the page not yet laid out at its size, its scroll bar cut off, until it jumped (2026-12-11).
      const g = to as NonNullable<typeof to>;
      const at = (k: 'left' | 'top' | 'right' | 'bottom') => Math.abs(now.insets[k] - g.insets[k]) <= 0.5;
      if (p > 0 && following && at('left') && at('top') && at('right') && at('bottom')) placeNow();
    },
  }, coverAsked() ? appCover : null);
  if (!run) return heldSwap(pkg, true);
  app.holdLayout(true);
  moving = run;
  const onResize = () => run.finish();
  addEventListener('resize', onResize);
  const from = performance.now();
  try {
    const out = await run.done;
    if (deferred) return DEFERRED;
    recordSwap({ id: wornOf(pkg), ms: out.drawnMs, waitedMs: 0, covered: true, motion: out.moved ? 'card' : out.picture === 'none' ? 'none' : 'circle', frames: out.frames, motionMs: Math.round(performance.now() - from), picture: out.picture }, null);
  } finally {
    runtime?.moveGround(null);
    grounded.by?.ownGround(false);
    removeEventListener('resize', onResize);
    if (moving === run) moving = null;
    if (!placed) placeNow();
  }
  return result;
}

// The palette opened: drawn how long after the word came (work, then frames until it's on screen), one line each time.
function openPaletteTimed(options: { newTab?: boolean, address?: boolean, split?: boolean }, by: string) {
  if (!runtime) return;
  const from = performance.now();
  runtime.openPalette(options);
  if (!runtime.paletteOpen) return; // (a question of Margin's is up)
  // Its style and layout worked out now (what the next frame would do first).
  document.querySelector('.palette-layer, [m-input="palette"]')?.getBoundingClientRect();
  const workMs = performance.now() - from;
  let frames = 0;
  let said = false;
  const say = (drawnMs: number | null) => {
    if (said) return;
    said = true;
    const round = (n: number) => Math.round(n * 10) / 10;
    const entry = { by, workMs: round(workMs), drawnMs: drawnMs == null ? null : round(drawnMs), field: document.activeElement?.localName === 'input' };
    stats.palette.push(entry);
    if (stats.palette.length > 20) stats.palette.shift();
    const drawn = entry.drawnMs == null ? 'no frame drawn within 500 ms (the overlay off screen?)' : `drawn ${entry.drawnMs} ms after the word`;
    log('note', `palette opened (${by}): ${drawn}, ${entry.workMs} ms of work, its field ${entry.field ? 'focused' : 'not focused'}`);
  };
  const frame = () => {
    if (++frames < 2) return void requestAnimationFrame(frame);
    say(performance.now() - from);
  };
  requestAnimationFrame(frame);
  setTimeout(() => say(null), 500);
}

// ---- previewing an imported theme (docs/phase6-themes.md §3) ----------------------------------
// Settings' Import Theme… asks the app for its file picker (`perform theme.import`); what was
// chosen comes back as `themeFile` (a folder's files or a .margintheme's bytes), is read and
// checked here (ui/theme-import.ts: the same checks as every load), and drawn over the live
// window under Margin's own bar (ui/theme-preview.ts). Use Theme hands the checked package to the
// app (`perform theme.save`), which keeps it and sets the profile's theme; Cancel, Escape, or 30 s
// with no answer put the theme from before back. After Use Theme the previewed theme stays drawn,
// and the theme from before is kept, until the app's package for it comes (`theme`): a refusal
// (`themeSaved` not ok), a package that can't be stored, or no package within SAVE_WAIT_MS put
// the theme from before back.
// Load Unpacked (docs/THEME-STORE.md §1, `perform theme.link`) is the same, on its own status line
// (`themeLink`), its Use Theme linking the folder (`theme.save` `linked`). Then each save in the
// folder comes as `themeFile` with `link` (its id): checked here with the same code, stored again
// (`theme.save` `link`) and drawn only when it passes and still names that id; else the reasons
// on that line, and the last good one stays drawn (`linkedChanged`).
/**
 * What's drawn now (not a preview): the profile's package, or Arcadia standing in for it (`fallback`).
 * */
let drawn: { pkg: any, fallback: boolean } | null = null;
const SAVE_WAIT_MS = 10_000;
/** Use Theme pressed, the app's word not in yet: the theme's id, and what to put back. */
let saving: { id: string, space: string | null, before: { pkg: any, fallback: boolean } | null, timer: any } | null = null;
/** The theme from before, drawn again (Arcadia again, as the fallback, if it was standing in). */
function putBack(before: { pkg: any, fallback: boolean } | null) {
  if (!before) return mounting;
  return (mounting = mounting.then(() => mount(before.pkg, { fallback: before.fallback })));
}
const preview = {
   pkg: null as any,
   before: null as any,
  /** Load Unpacked's preview: its Use Theme links the folder. */
  linking: false,
  /** A theme store theme's preview (its page's Try It or Update): its Use Theme installs it. */
  store: false,
  bar: createPreviewBar({
    onUse: () => usePreview(),
    // (What Escape closes first: a menu, a question, a panel, the command bar, an editor or a name being typed.)
    busy: () => popupOpen() || !!runtime?.ui.palette?.open || !!runtime?.busy(),
    onCancel: (why) => { void endPreview(why === 'timeout' ? 'The preview ended by itself after 30 seconds without a click or a key. Nothing changed.' : null); },
  }),
};
/** Which of Settings' theme lines the preview and its save report on: Import's, Load Unpacked's, or a store theme's
 *  Try (`storeTry:<id>`). */
let statusOf: string = 'themeImport';
function themeStatus(key: string, text: string | null, error: boolean = false) {
  runtime?.setUi({ settingsStatus: { ...(runtime.ui.settingsStatus ?? {}), [key]: text == null ? undefined : { text, error } } });
}
function importStatus(text: string | null, error: boolean = false) {
  themeStatus(statusOf, text, error);
}
function previewFailed(text: string) {
  preview.bar.hide();
  setKeys(editable(document.activeElement));
  const before = preview.before;
  preview.pkg = null;
  preview.before = null;
  preview.linking = false;
  preview.store = false;
  if (before) putBack(before).then(() => importStatus(text, true));
  else importStatus(text, true);
  return false;
}
const toBase64 = (bytes: Uint8Array) => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]); return btoa(bin); }; // (apply takes an array-like)
/** What the app read from the picker's choice (Import's or Load Unpacked's), or from a linked folder (`link`). */
async function themeFile(msg: any) {
  if (typeof msg?.link === 'string') return linkedChanged(msg);
  // (A store theme: its id is the one the app downloaded for this page's Try, and its theme.json must say it.)
  const storeId = typeof msg?.store?.id === 'string' && /^[a-z0-9][a-z0-9-]{0,40}$/.test(msg.store.id) ? msg.store.id as string : null;
  if (!preview.pkg) statusOf = storeId ? `storeTry:${storeId}` : msg?.linking === true ? 'themeLink' : 'themeImport';
  const read = await readThemeFile(msg);
  if (!read.ok) {
    log('note', `import: refused (${read.errors?.length ?? 0} problem(s))`);
    return importStatus(`Margin can’t use that theme: ${read.errors.slice(0, 2).map((e) => String(e).slice(0, 160)).join('; ')}.`, true);
  }
  const m = read.manifest;
  if (storeId && m.id !== storeId) return importStatus(`Margin can’t use that theme: the store’s list says “${storeId}”, its theme.json “${String(m.id).slice(0, 41)}”.`, true);
  const message = { id: m.id, manifest: read.pkg.manifest, html: read.pkg.html, css: read.pkg.css, files: Object.fromEntries(Object.entries(read.pkg.files).map(([p, b]) => [p, toBase64(b)])) };
  preview.before ??= drawn;
  preview.pkg = read.pkg;
  preview.linking = msg?.linking === true;
  preview.store = !!storeId;
  log('note', `import: previewing (${Object.keys(read.pkg.files).length} files, ${read.removed.length} kind(s) of thing removed)`);
  const shown = await (mounting = mounting.then(() => mount(message, { preview: true })));
  if (!shown || preview.pkg !== read.pkg) return;
  const installed = (host?.userThemes ?? []).find((e) => e?.id === m.id);
  preview.bar.show({ name: m.name, version: m.version, author: m.author, motion: motionSummary(read.pkg.css),
    replaces: installed && installed.version !== m.version ? String(installed.version) : null });
  setKeys(true);
  hitsSoon();
  importStatus(read.removed.length ? `Previewing. Margin removed: ${read.removed.join('; ')}.` : 'Previewing. Use it or cancel from the bar at the top.');
}
function usePreview() {
  const pkg = preview.pkg;
  const before = preview.before;
  const linking = preview.linking;
  const fromStore = preview.store;
  preview.pkg = null;
  preview.before = null;
  preview.linking = false;
  preview.store = false;
  setKeys(editable(document.activeElement));
  hitsSoon();
  if (!pkg) return;
  let stored;
  try { stored = encodeStoredTheme(pkg).value; } catch (err) {
    void putBack(before);
    return importStatus(`Margin couldn’t keep that theme (${String((err as Error | undefined)?.message ?? err).slice(0, 160)}).`, true);
  }
  const id = String(stored.id);
  if (saving) clearTimeout(saving.timer);
  // (Margin's own window: used in the space the theme store is for, and in it alone. Another than the one shown: what was
  // drawn here comes back at once.)
  const space = host?.appWindow ? runtime?.themeStoreSpace() ?? null : null;
  const here = !space || space === runtime?.vm?.space?.id;
  saving = here ? { id, space, before, timer: setTimeout(() => saveUnanswered(id), SAVE_WAIT_MS) } : null;
  // The app sets the theme itself after saving it, without a setSpaceTheme request through themeAsked.
  if (here) keepTurn(true);
  host?.perform('theme.save', { value: stored, ...(space ? { space } : {}), ...(linking ? { linked: true } : fromStore ? { store: true } : {}) });
  if (here) return importStatus(fromStore ? 'Installing…' : 'Saving…');
  const name = (host?.getState() as any)?.spaces?.find((s: any) => s.id === space)?.name || 'Its space';
  void putBack(before).then(() => importStatus(`Added. ${name} uses it now.`));
}
/** A linked folder read again after a save in it (`link`: the theme's id): checked as every load; stored again and drawn
 *  only when it passes and still names that id; else why, and the last good one stays drawn. Ignored while a preview
 *  is up (the next save comes after it). */
async function linkedChanged(msg: any) {
  const id = String(msg.link);
  const read = await readThemeFile(msg);
  const kept = 'The last version that passed is still drawn.';
  if (!read.ok) {
    log('note', `linked folder: refused (${read.errors?.length ?? 0} problem(s))`);
    return themeStatus('themeLink', `Not drawn: ${read.errors.slice(0, 2).map((e) => String(e).slice(0, 160)).join('; ')}. ${kept}`, true);
  }
  if (read.manifest.id !== id) {
    return themeStatus('themeLink', `Not drawn: its theme.json names “${String(read.manifest.id).slice(0, 41)}”, not “${id}”. Unlink it and load the folder again to use the new id. ${kept}`, true);
  }
  if (preview.pkg) return;
  let stored;
  try { stored = encodeStoredTheme(read.pkg).value; } catch (err) {
    return themeStatus('themeLink', `Not drawn: ${String((err as Error | undefined)?.message ?? err).slice(0, 160)}. ${kept}`, true);
  }
  host?.perform('theme.save', { value: stored, link: id });
  const at = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  log('note', `linked folder: stored again (${Object.keys(read.pkg.files).length} files, ${read.removed.length} kind(s) of thing removed)`);
  const changes = read.removed.length ? `Margin removed: ${read.removed.join('; ')}.` : '';
  themeStatus('themeLink', [`Drawn at ${at}.`, changes, motionSummary(read.pkg.css)].filter(Boolean).join(' '));
}
/** No package for the theme came in time: the theme from before back, and why. */
function saveUnanswered(id: string) {
  if (saving?.id !== id) return;
  const { before, space } = saving;
  saving = null;
  const kept = (host?.userThemes ?? []).some((e) => e?.id === id);
  log('note', `import: no package for the saved theme within ${SAVE_WAIT_MS / 1000} s (${kept ? 'kept' : 'not kept'}): the theme from before back`);
  void putBack(before).then(() => importStatus(kept ? space ? 'Margin kept the theme, but this space didn’t switch to it. Choose it here.' : 'Margin kept the theme, but this profile didn’t switch to it. Choose it under Theme.' : 'Margin couldn’t keep that theme: Margin.app didn’t answer.', true));
}
async function endPreview(text: string | null) {
  const before = preview.before;
  preview.pkg = null;
  preview.before = null;
  preview.linking = false;
  preview.store = false;
  setKeys(editable(document.activeElement));
  hitsSoon();
  if (before) await putBack(before);
  importStatus(text);
}

// ---- what the app sends -------------------------------------------------------------------

function onMessage(msg: any) {
  switch (msg.type) {
    case 'show': {
      const app = host, page = runtime;
      if (!app?.appWindow || !app.platform.features?.ask || !page) return;
      return showFromAsk(msg, (action, target, search) => {
        if (action === 'brief.open') { app.perform?.('brief.open'); return; }
        if (action === 'settings.open') page.setUi({ settingsSearch: search, recording: null });
        page.dispatch(action, undefined, 'behavior', { askTarget: target, askSearch: search });
      }, (id) => settingsFields(app.getState()?.settings ?? {}, app.platform.features, { os: app.platform.os })
        .find((field) => field.id === id)?.label);
    }
    case 'themeFile':
      void themeFile(msg);
      return;
    case 'themes':
      themesSaved(msg.list);
      return;
    // The theme store (ShellThemes.swift): its list came (Refresh's line back to what the list says); a request on its
    // way (`themeStoreBusy`, from the prompts) or come back (`themeStoreResult`), on its own Settings line.
    case 'themeStore':
      themeStatus('storeRefresh', null);
      return;
    // A Settings button's line from the app host's own work (Clear history…'s: ui/host-app.ts), its key one it says.
    case 'settingsStatus':
      if (msg.key === 'clearHistory') themeStatus(msg.key, String(msg.text ?? '').slice(0, 100), msg.error === true);
      return;
    // Settings › Brief (ShellBrief.swift): a choice refused, a key kept or removed, a Test's answer, on its own line.
    case 'briefCalendar': {
      const session = runtime?.ui.briefSession;
      const briefSession = session && calendarReply(session, msg);
      if (briefSession) runtime?.setUi({ briefSession });
      return;
    }
    case 'briefPage': {
      const page = runtime?.ui.briefSession;
      if (!page || page.request !== msg.request || page.space !== msg.space) return;
      const at = Number.isFinite(msg.at) ? msg.at : undefined;
      const briefSession = { ...page, activity: briefActivity(msg.activity), enabled: msg.enabled === true, elsewhere: msg.elsewhere === true,
        running: msg.running === true, changed: msg.changed === true, error: msg.error === true, at };
      let briefPreview = runtime?.ui.briefPreview;
      if (briefPreview?.automatic && (!briefSession.enabled || briefSession.changed)) briefPreview = null;
      if (briefSession.enabled && msg.result && at && at !== page.at && (!briefPreview || briefPreview.request < at)) {
        const request = Math.trunc(at);
        briefPreview = previewReply({ request, space: page.space, digest: true, automatic: true, page: page.request, mode: 'pending', groups: [] },
          { ...msg.result, request, space: page.space });
      }
      runtime?.setUi({ briefSession, briefPreview });
      return;
    }
    case 'briefSourceFailed':
    case 'briefPreview': {
      const briefPreview = previewReply(runtime?.ui.briefPreview, msg);
      if (briefPreview) runtime?.setUi({ briefPreview });
      return;
    }
    case 'briefAiResult':
      if (briefKey(msg.key)) themeStatus(msg.key, String(msg.message ?? '').slice(0, 300) || null, msg.ok !== true);
      return;
    case 'themeStoreBusy':
      if (storeKey(msg.key)) themeStatus(msg.key, String(msg.text ?? '').slice(0, 100));
      return;
    case 'themeStoreResult': {
      if (!storeKey(msg.key)) return;
      const words = storeWords(msg);
      themeStatus(msg.key, words.text, words.error);
      return;
    }
    case 'themeSaved':
      if (msg.ok !== false) return;
      // Refused by the app: the theme from before back (the previewed one stays drawn otherwise).
      if (saving) {
        const { before } = saving;
        clearTimeout(saving.timer);
        saving = null;
        void putBack(before).then(() => importStatus(String(msg.error ?? 'Margin couldn’t keep that theme.').slice(0, 300), true));
      } else importStatus(String(msg.error ?? 'Margin couldn’t keep that theme.').slice(0, 300), true);
      return;
    case 'theme':
      withSaid(msg.theme, msg);
      // A new package while previewing: drawn once the preview ends.
      if (preview.pkg) { pendingTheme = msg.theme; preview.before = { pkg: msg.theme, fallback: false }; return; }
      // The app's package after Use Theme: the save went through (another theme: drawn, as any).
      if (saving) {
        const ok = msg.theme?.id === saving.id;
        const space = saving.space;
        clearTimeout(saving.timer);
        saving = null;
        if (ok) importStatus(space && statusOf !== 'themeLink' ? 'Added. This space uses it now.' : statusOf === 'themeLink' ? 'Loaded. Margin follows its folder: each save is drawn once it passes Margin’s checks.' : 'Saved. This profile uses it now; choose it in other profiles’ Settings.');
      }
      pendingTheme = msg.theme;
      wakeHostedWaiters();
      // (A switch's motion under way: at its end at once, the next theme drawn after it.)
      moving?.finish();
      if (host?.getState()) {
        readEarly(msg.theme);
        swapsPending++;
        startIncoming();
        // (Each swap over: drawn again, so a page waiting for a theme that turned out drawn already isn't left waiting.)
        mounting = mounting.then(() => swapTheme(msg.theme)).finally(() => { swapsPending--; if (!swapsPending) { keepTurn(false); runtime?.render(); } });
      }
      return;
    case 'command':
      // The app's keys (app/platforms/macos/shell/Shortcuts.swift, following the Settings shortcuts). None while the
      // start screen is up (Margin's default browser getting ready: nothing of Margin's usable yet).
      if (host?.pageStarting) return;
      const tabKey = msg.name === 'next-tab' ? 1 : msg.name === 'prev-tab' ? -1 : null;
      if (!tabKey) runtime?.tabKeys.drop(); // (any other key ends a run of those)
      if (runtime?.selectionCommand(msg.name)) return;
      // Next or previous tab: the row it goes to is worked out in the page, highlighted at once (ui/behaviors/tab-keys.ts).
      if (tabKey) runtime?.tabKeys.press(tabKey, msg.repeat === true);
      else if (msg.name === 'palette') {
        if (runtime?.paletteOpen) runtime.closePalette();
        else if (runtime) openPaletteTimed(runtime.paletteKeyOptions(), 'the app\'s key');
      } else if (msg.name === 'toggle-sidebar') runtime?.sidebar.toggle();
      else if (msg.name === 'toggle-toolbar') runtime?.dispatch('toolbar.toggle', undefined, 'behavior');
      // ⌃⌘F, in an app Margin holds too, and the View menu's Full Page: as the window's third button.
      else if (msg.name === 'full-page') runtime?.dispatch('window.fullscreen', undefined, 'behavior');
      // Margin's own window: the next or previous space (the copy picks it over a browser: background/navigation.ts).
      else if ((msg.name === 'next-space' || msg.name === 'prev-space') && host?.appWindow) {
        const state = (host.getState() as any);
        const id = state && Number.isInteger(host.windowId) ? cycleSpace(state, (host.windowId as number), msg.name === 'next-space' ? 1 : -1) : null;
        if (id) runtime?.dispatch('space.switch', id, 'behavior');
      }
      // Margin's own window, its first run (app/platforms/macos/shell/HostedSession.swift): the space it made, in the
      // space editor for the person to name (the UI's own editor, as a new space opens in it). In a sidebar that stays:
      // hidden, as it is by default, a new person's first look was an empty window (this start alone: kept as they leave it).
      else if (msg.name === 'edit-space' && host?.appWindow && typeof msg.spaceId === 'string') {
        const settings = (host.getState() as any)?.settings;
        if ((accessOf(settings) ?? 'on') !== 'on') openSettings('browser'); // (what Margin needs, beside it)
        if (!settings?.sidebarPinnedOpen) runtime?.dispatch('sidebar.toggle', undefined, 'behavior');
        runtime?.dispatch('space.edit', msg.spaceId, 'behavior');
      }
      // Margin's own window, the palette's Settings while it hosted (HostedSession.swift openLauncher): its launcher is
      // in the page area again, with its Settings open.
      else if (msg.name === 'settings' && host?.appWindow) runtime?.setUi({ settingsOpen: true, recording: null });
      // The menu bar's Set Up Margin…, and Help › Keyboard Shortcuts.
      else if (msg.name === 'import-browser' && host?.appWindow) runtime?.dispatch('import.open', undefined, 'behavior');
      else if (msg.name === 'set-up' && host?.platform.features?.firstStart) runtime?.dispatch('setup.open', undefined, 'behavior');
      else if ((msg.name === 'set-up' || msg.name === 'keyboard-shortcuts') && host?.appWindow) openSettings(msg.name === 'set-up' ? 'browser' : 'keyboard');
      // The app menu's Check for Updates…: how it stands, in Settings, and a look at once.
      else if (msg.name === 'check-updates' && host?.platform.features?.updates) {
        runtime?.dispatch('settings.show', { id: 'updates' }, 'behavior');
        runtime?.dispatch('settings.open', undefined, 'behavior');
        host.perform?.('updates', { do: 'look' });
      }
      // Ask's panel and the theme's two (behaviors/ask.ts), where the app has them; the same key closes what it opened.
      else if (msg.name === 'ask-intelligence') runtime?.dispatch('ask.toggle', undefined, 'behavior');
      else if (msg.name === 'edit-theme') runtime?.dispatch('theme.edit', undefined, 'behavior');
      else if (msg.name === 'theme-changes') runtime?.dispatch('theme.changes', undefined, 'behavior');
      else if (msg.name === 'copy-url') runtime?.dispatch('tab.copyUrl', undefined, 'behavior');
      else if (msg.name === 'focus-address') openPaletteTimed({ address: true }, '⌘L');
      else if (msg.name === 'toggle-pin') {
        // The pin bound to the row in front, in a folder or not; the toast once the request has come back.
        host?.takeFailure(); // (an earlier request's failure isn't this one's)
        if (runtime) void togglePin(runtime.vm, runtime, () => host?.takeFailure() != null);
      } else if (msg.name === 'reopen-archived') runtime?.dispatch('archive.restoreLast', undefined, 'behavior');
      // Quick Tab (⌥⌘N): the preview card with Margin's own address field (ui/behaviors/card.ts; `little-arc`, the
      // app's command, keeps its first name).
      else if (msg.name === 'little-arc') runtime?.card.openLittleArc();
      // A browser's private window (⇧⌘N): its row at once (margin-core session/private.rs).
      else if (msg.name === 'new-private-window') runtime?.dispatch('private.new', undefined, 'behavior');
      else if (msg.name === 'add-split') addSplitPane();
      // A split's panes (docs/FLEX-SPLIT.md step 4): the pane beside the focused one, or the focused one moved there.
      else if (typeof msg.name === 'string' && /^(focus|move)-pane-(left|right|up|down)$/.test(msg.name)) {
        const [, verb, way] = /^(focus|move)-pane-(left|right|up|down)$/.exec(msg.name)!;
        const dir = way === 'up' ? 'top' : way === 'down' ? 'bottom' : way as 'left' | 'right';
        if (verb === 'focus') runtime?.splitPanes.focus(dir); else runtime?.splitPanes.move(dir);
      }
      else if (msg.name === 'space-index' && Number.isInteger(msg.index)) {
        const sp = runtime?.vm?.spaces?.[msg.index - 1];
        if (sp) runtime?.dispatch('space.switch', sp.id, 'behavior');
      } else if (msg.name === 'item-index' && Number.isInteger(msg.index)) {
        // Favorites, the pins as the sidebar shows them (folders included), today's rows.
        const target = numberedAction(runtime?.vm, msg.index);
        if (target) runtime?.dispatch(target.name, target.arg, 'behavior');
      }
      return;
    // Margin's own swipe or pull in a page this window shows (content/trackpad.ts), as the fingers go; `tabId`: the UI's
    // number for that page.
    case 'gesture':
      if (!gestures.shown || gestures.shown.state === 'leaving' || gestures.shown.state === 'done') placeGesture(msg.tabId);
      gestures.push(msg);
      return;
    // A download of the person's as the app sees it (Downloads.swift): coming in, done, or cancelled.
    case 'download':
      runtime?.download(msg.item);
      return;
    case 'toast':
      if (typeof msg.text === 'string' && msg.text) runtime?.showToast(msg.text);
      return;
    // The background mini player's sources for this window (the copy's `media` push, checked and given the UI's
    // numbers for its tabs by the app: app/platforms/macos/shell/UIPush.swift): the view model picks the one shown.
    case 'media':
      // (Each a tab's: the pages of every browser are the mini player's only sources so far, no apps.)
      runtime?.setUi({ media: Array.isArray(msg.sources) ? msg.sources.filter((m: any) => !!m && typeof m === 'object' && Number.isInteger(m.tabId)).slice(0, 8).map((m: any) => ({ ...m, id: `tab:${m.tabId}`, source: 'tab' })) : null });
      return;
    // The preview card as Margin.app has it (app/platforms/macos/shell/HostedPeek.swift): drawn, or (null) closed, animated
    // out (ui/behaviors/card.ts).
    case 'peek':
      // (`into`: closed by a person, back into its link; `gone`: a closed card's window is out of sight now.)
      runtime?.card.show(msg.peek ?? null, { into: msg.into === true, gone: msg.gone === true });
      queueMicrotask(reportPeekPage);
      return;
    case 'peekColor':
      runtime?.card.color(msg.url, msg.color);
      return;
    case 'link':
      // (Margin's own window has no copy's link to lose.)
      if (host?.appWindow) return;
      // The link to the copy dropped (`reconnecting`: the last picture stays,
      // dimmed, saying so, until it's back or the app closes the overlay) or came back.
      setReconnecting(msg.state === 'reconnecting');
      return;
    case 'pointer':
      runtime?.pointer({ x: Number(msg.x), y: Number(msg.y), held: msg.held === true });
      return;
    case 'pointerLeft':
      runtime?.pointerLeft({ x: Number(msg.x), y: Number(msg.y), held: msg.held === true, gone: msg.gone === true });
      return;
    case 'pressOutside':
      runtime?.tabKeys.drop();
      leaveHover();
      runtime?.resetDrag();
      runtime?.clearSelection();
      runtime?.closeSiteControls();
      // A press on the page or another app: the palette goes, the field lets go of the keyboard.
      runtime?.closePalette();
      letGo();
      runtime?.sidebar.pressedAway();
      return;
    case 'blur':
      leaveHover();
      runtime?.resetDrag();
      runtime?.clearSelection();
      runtime?.closeSiteControls();
      // The app put the overlay away, or showed it without the keyboard (not over the front window,
      // or a field focused too long before): nothing of Margin's keeps the focus, and the app hears so
      // (`focus` off), so no field shows focused while the keys go to the browser.
      // (The palette's close gives the focus back to what had it before: that lets go too.)
      runtime?.closePalette();
      letGo();
      setKeys(false);
      return;
    case 'shown':
      // The app showed this overlay (it wasn't): `palette`, over a new window in front (⌘N, New
      // Window): the palette opens over its new tab, as ⌘T's does (2026-11-09), never as the
      // page first draws. (`focus`: the launcher's field instead, for a host that asks for that.)
      if (host?.pageStarting) return;
      if (msg.palette === true) openPaletteTimed({ newTab: !!host?.appWindow || !host?.launcher }, 'a new window');
      else if (msg.focus === true) runtime?.focusLauncher();
      return;
    // The app's own word about what it hosts: its notice, its names filled in.
    case 'hostNote':
      if (msg.kind === 'safari-profile') notices.say(msg.kind, { space: msg.space });
      if (typeof msg.kind === 'string' && msg.kind.startsWith('desktop-')) notices.say(msg.kind);
      // (A link from another app a rule opened in another space, and the question whether Margin should be the default
      // browser: margin-core session/links.rs.)
      if (msg.kind === 'unused-tabs') notices.say(msg.kind, { count: msg.count });
      if (msg.kind === 'link-routed') notices.say(msg.kind, { space: msg.space, rule: msg.rule });
      // (Its `{how}` by the OS: macOS asks to confirm; Windows lets only the person choose, on Margin's page in Settings.)
      if (msg.kind === 'downloads') notices.say(msg.kind);
      if (msg.kind === 'updated' || typeof msg.kind === 'string' && msg.kind.startsWith('update-')) notices.say(msg.kind, { version: msg.version });
      if (msg.kind === 'error-reports') notices.say(msg.kind);
      if (msg.kind === 'default-browser') notices.say(msg.kind, { os: (host?.platform as any)?.os });
      return;
    case 'push':
      switch (msg.msg?.type) {
        // (The copy's own switches, 'switching' then 'switch-done' or 'switch-failed', went with its next/previous
        // keys in the TS copy's retirement, step f: nothing says them now.)
        // Margin's notice about this window's page (background/notices.ts): its kind's words.
        case 'notice': notices.push(msg.msg); return;
        // A trackpad gesture in the page in front (content/trackpad.ts), as it goes.
        case 'gesture': gestures.push(msg.msg); return;
        // Safari's own New Tab made a tab the copy closed again (background/handlers.ts
        // newTabHandOff), or Margin's new-tab page came up: the palette, here.
        case 'palette': if (!host?.pageStarting) openPaletteTimed({ newTab: msg.msg.newTab === true }, 'the copy'); return;
        default: return;
      }
    default:
      return;
  }
}

// ---- the keyboard -------------------------------------------------------------------------

const editable = (el: any) => {
  // Focus inside a Settings page shown during a swipe is retargeted to its host.
  const field = el?.shadowRoot?.activeElement ?? el;
  return !!field && (field.localName === 'input' || field.localName === 'textarea' || field.localName === 'select' || field.isContentEditable || !!panelAt(el));
};
// What's focused lets go of the keys (one of Margin's private panels': the field inside it, which its host can't blur).
const letGo = () => { const el = document.activeElement as HTMLElement | null; ((el && panelAt(el)?.activeElement as HTMLElement | null) ?? el)?.blur?.(); };
let hasKeys = false;
// A field that has the keys and is then taken out of the page (an editor closed, the launcher gone) fires no focusout
// in WebKit, which left the app thinking a field of Margin's still had them (seen 2026-11-15 in the hosted e2e: a
// window-mode app was never put back in front of Margin's window). While a field has them, the page's changes say
// when it's gone (one check per turn, only then).
let keysWatch: MutationObserver | null = null;
let keysCheck = false;
// (A menu or prompt of Margin's open takes the keys too, as a field does (2026-11-20): its ↑/↓, Return and Escape
// are Margin's while it's up, and the app doesn't hand them back to the hosted app at the press that opened it, which
// made the page lose its focus and the menu close as it came. The hosted app stays the front app throughout: Margin's
// panel takes the keys without making Margin active. Closed: the keys back to the app.)
// (The command bar too: its field has the keys while it's open, and a press beside it leaves them there.)
const popupOpen = () => !!(runtime?.vm?.menu || runtime?.vm?.prompt || runtime?.panelOpen || runtime?.paletteOpen);
// (Settings' buttons, categories and rows too, reached with Tab: the keys stay for the whole page, not only its fields.)
const inSettings = (el: any) => !!(el?.shadowRoot?.activeElement ?? el)?.closest?.('m-launcher')?.querySelector('m-settings');
// (The Library opened by a press has them, a part of it with no field focused itself, its Spaces: until a press on the
// page, which lets go of what's focused.)
const inLibrary = (el: any) => !!runtime?.vm?.library?.open && !!el?.closest?.('.library');
const inOwn = (el: any) => editable(el) || inSettings(el) || inLibrary(el);
const stillHasKeys = () => inOwn(document.activeElement) || preview.bar.shown || popupOpen() || !!runtime?.selectingTabs;
const setKeys = (on: boolean) => {
  if (on === hasKeys) return;
  hasKeys = on;
  if (on && !keysWatch && typeof MutationObserver === 'function') {
    keysWatch = new MutationObserver(() => {
      if (keysCheck) return;
      keysCheck = true;
      setTimeout(() => { keysCheck = false; if (hasKeys && !stillHasKeys()) setKeys(false); }, 0);
    });
    keysWatch.observe(document.documentElement, { childList: true, subtree: true });
  } else if (!on) {
    keysWatch?.disconnect();
    keysWatch = null;
  }
  void post('focus', { on }).catch(() => {});
};
document.addEventListener('focusin', (e) => { if (inOwn(e.target)) setKeys(true); });
document.addEventListener('focusout', (e) => {
  // Moving focus from item to item inside a menu keeps the keys throughout.
  if (runtime?.vm?.menu && (e.relatedTarget as Element | null)?.closest?.('m-menu')) return;
  if (!editable(e.relatedTarget) && !inSettings(e.relatedTarget)) setTimeout(() => setKeys(stillHasKeys()), 0);
});

// ---- start ----------------------------------------------------------------------------------

/** The app's words on its own windows, taken here and not by the host; false: another one. (Their number, if they carry one,
 *  said back once drawn, as the host's own pushes are: host-app.ts `drawnAfter`.) */
function windowsWord(msg: any): boolean {
  switch (msg?.type) {
    // The hosted window's bounds in this page, as they change (MarginWindowController.readHosted): a theme with a bigger
    // page area waits for them (swapTheme).
    case 'hostedFrame': host?.drawnAfter(msg.seq); hostedFrameSaid(msg.rect); tellHostedFrames(); return true;
    // Every visible host's window while several are (MarginWindowController.sayHostedFrames): kept for the preview card and
    // split view's panes (docs/PEEK-SPLIT.md §2-§4).
    case 'hostedFrames': host?.drawnAfter(msg.seq); hostedFramesSaid(msg.frames); wakeHostedWaiters(); tellHostedFrames(); return true;
    // The holes it cuts in its ground (MarginWindowController.sayGroundHoles): a space's background drawn everywhere but
    // there, its number said back once drawn.
    case 'groundHoles': host?.drawnAfter(msg.seq); groundHolesSaid(msg.holes, msg.filled === true); return true;
    default: return false;
  }
}

/** The app's way in (OverlayController.pushJSON): one message as JSON text. */
 (globalThis as any).marginApp = {
  receive(json: string, sampledAt?: number) {
    const from = performance.now();
    let msg;
    try { msg = JSON.parse(json); } catch { return; }
    if (!host) return;
    if (msg?.type === 'hoverAt') {
      if (!host.windowHover || (sampledAt != null && sampledAt < ignoreBefore)) return;
      if (sampledAt != null) ignoreBefore = sampledAt;
      hoverAt(msg.x, msg.y);
      return;
    }
    if (windowsWord(msg)) return;
    if (msg?.type === 'topGround') {
      top = msg.above > 0 && msg.above < 200 ? { above: Number(msg.above), below: Math.min(20, Math.max(0, Number(msg.below) || 0)) } : null;
      topKey = null;
      topDrawn = new Set();
      sayTopGround();
      return;
    }
    // The trackpad's phases over Margin's UI (MarginWindowController.wheelPhase): for the space swipe (ui/behaviors/
    // swipe.ts), which web pages' wheel events don't tell.
    if (msg?.type === 'wheelPhase') {
      const phase = ['mayBegin', 'began', 'ended', 'cancelled', 'momentum', 'momentumEnd'].includes(msg.phase) ? msg.phase : null;
      const at = phaseTime(msg.up, msg.now);
      if (phase === 'began') {
        touchedAt = performance.now();
        fingersMoving = true;
        fingersResting = false;
        momentumOn = false;
        fingersSaidAt = performance.now();
      } else if (phase === 'mayBegin') {
        fingersResting = true;
        momentumOn = false;
        fingersSaidAt = performance.now();
      } else if (phase === 'ended' || phase === 'cancelled') {
        fingersMoving = false;
        fingersResting = false;
        fingersSaidAt = performance.now();
      } else if (phase === 'momentum') {
        momentumOn = true;
        fingersSaidAt = performance.now();
      } else if (phase === 'momentumEnd') {
        momentumOn = false;
        fingersSaidAt = performance.now();
      }
      // (A lift's: the fingers' moves as the app saw them, their times on its clock, `up` the lift's.)
      const moves = typeof msg.dx === 'number' && typeof msg.n === 'number' && Array.isArray(msg.tail)
        ? { dx: msg.dx, dy: Number(msg.dy) || 0, n: msg.n, up: Number(msg.up), tail: msg.tail.filter((p: unknown) => Array.isArray(p) && p.length === 2).map((p: number[]) => [Number(p[0]), Number(p[1])] as [number, number]) } : undefined;
      if (phase) document.dispatchEvent(new CustomEvent('m-wheel-phase', { detail: { phase, at, moves } }));
      if (early && phase === 'ended') startIncoming();
      return;
    }
    // The device a gesture over Margin's UI comes from (MarginWindowController.tellPointer): Edit Theme Color's ticks
    // (ui/picker/feedback.ts). The host's alone: nothing drawn for it.
    if (msg?.type === 'pointerKind') { host.receive(msg); return; }
    if (msg?.type === 'ask.draw') {
      void checkDrawing(host, () => preview.pkg || drawn?.fallback || swapsPending ? null : theme, msg);
      return;
    }
    // Ask's own two, many a second while an answer comes: the panel's alone too.
    if (msg?.type === 'ask' || msg?.type === 'ask.sent' || msg?.type === 'ai') { host.receive(msg); return; }
    if (msg?.type === 'pointer') stats.pointers++;
    // (One change said in several parts, MarginWindowController `together`: each taken as if it came alone, drawn once.)
    const parts: any[] = msg?.type === 'together' && Array.isArray(msg.parts) ? msg.parts : [msg];
    const said = (...types: string[]) => parts.some((p) => types.includes(p?.type));
    const cause = () => (msg?.type === 'together' ? parts.map((p) => p?.type).join(' and ') : msg?.type === 'changes' ? `changes to ${Object.keys(msg.changes ?? {}).join(', ') || 'site icons'}` : msg?.type === 'push' ? `the copy's ${msg.msg?.type}` : String(msg?.type));
    timed('taking the app\'s word', cause, () => {
      const before = !!host?.getState();
      if (parts[0] === msg) host?.receive(msg);
      else {
        host?.drawnAfter(msg.seq);
        host?.together(() => { for (const p of parts) if (!windowsWord(p)) host?.receive(p); });
      }
      if (early && said('marginPage', 'pageHosted', 'state', 'pageState')) startIncoming();
      if (hostedWaiters.size && said('pageHosted', 'marginPage') && localSettings()) wakeHostedWaiters();
      // A notice about one tab's page goes once another tab is in front.
      if (said('windows', 'state', 'changes')) notices.front(host?.frontTabId ?? null);
      // The window's mode, or the sidebar alone in Margin's own window: measured again after this drawing (a theme
      // whose drawing doesn't change with it changes nothing the watcher sees, and the app waits for that layout).
      if (said('windows', 'pageOutside', 'pageHosted', 'pageSlides', 'pageState')) { followOutside(); queueMicrotask(measureNow); }
      // The app asks for a measure now: the window took a size its page hasn't drawn yet (no frame since, so no resize
      // event; seen 2026-11-15 after a hosted tile left: 4.8 s), and the web view's size is what a measure reads.
      if (msg?.type === 'measure') measureNow();
      // The first state after a hello without one: the theme can draw now.
      if (!before && host?.getState() && !runtime && pendingTheme) mounting = mounting.then(() => mount(pendingTheme));
    });
    const ms = performance.now() - from;
    stats.received++;
    stats.receivedMs += ms;
    stats.receivedMaxMs = Math.max(stats.receivedMaxMs, ms);
  },
  // The counts above (the app's tests read them).
  // (With the device the last gesture came from, as the app told it: Edit Theme Color's ticks.)
  /** A switch to another theme with its motion (on, as Margin draws it) or without (the app's tests of the hold). */
  setMotion(on: boolean | 'always') { motionOn = on === 'always' ? 'always' : !!on; },
  stats: () => ({ ...JSON.parse(JSON.stringify(stats)), themeDrawn: wornOf(drawn?.pkg) || null, swapsPending, drawnAhead: nextSpaces?.layers.map(({ space, theme, shown }) => ({ space, theme, shown })) ?? [], layoutHeld: !!(host as { layoutHeld?: boolean } | null)?.layoutHeld, device: host?.feedbackDevice ?? null, profileNames: (host?.platform as any)?.features?.profileNames ?? null }),
  // DEV-HOOK: an action run as a theme's behaviour would (DevHooks.swift `host { ui }`, the on-screen checks of the preview card
  // and split view), and what the page shows of them: its tab in front, its card, its split. Never addresses.
  devDispatch: (action: string, arg?: unknown) => (runtime ? !!runtime.dispatch(action, arg, 'behavior') : false), // DEV-HOOK
  // DEV-HOOK: an empty point of the sidebar, by the double-click's own rule (ui/empty.ts): DevHooks.swift `say: spot`.
  devEmptySpot: () => { const p = runtime?.emptySpot(); return p ? `${p.x},${p.y}` : 'none'; }, // DEV-HOOK
  // DEV-HOOK: the middle of a tab's row (its number, as `devState`'s today lists it), as `devEmptySpot` gives a point:
  // DevHooks.swift `say: row`, the on-screen drop of a row on the page (docs/FLEX-SPLIT.md step 2).
  devRowSpot: (id: unknown) => { // DEV-HOOK
    const v = runtime?.view;
    const el = v?.marked('m-drag', 'tab').find((e) => String(v.subjectOf(e)?.id) === String(id) && !e.classList.contains('m-drag-ghost'));
    if (!el) return 'none';
    const r = el.getBoundingClientRect();
    return `${Math.round(r.left + r.width / 2)},${Math.round(r.top + r.height / 2)}`;
  },
  devState: () => { // DEV-HOOK
    const vm: any = runtime?.vm;
    if (!vm) return 'no view model';
    const rows = [...(vm.favorites?.items ?? []), ...(vm.space?.pinnedFlat ?? []).filter((p: any) => !p.isFolder), ...(vm.space?.today ?? [])];
    const name = (id: unknown) => { const r = rows.find((x: any) => x.id === id || x.tabId === id); return r ? String(r.title ?? '').slice(0, 24) : String(id); };
    return JSON.stringify({ space: vm.space?.name, spaceId: vm.space?.id, theme: wornOf(drawn?.pkg) || null, tab: vm.tab ? { id: vm.tab.id, title: String(vm.tab.title ?? '').slice(0, 24) } : null,
      today: (vm.space?.today ?? []).map((t: any) => ({ id: t.id, title: String(t.title ?? '').slice(0, 24), active: !!t.active })),
      preview: vm.preview ? { host: vm.preview.host, quickTab: !!vm.preview.isQuickTab, loading: !!vm.preview.loading } : null,
      // (Each pane's `tabId`: its row's number while it's open, what an action on it takes; `id` the split's own name for it.)
      split: vm.split ? { axis: vm.split.axis, panes: (vm.split.panes ?? []).map((p: any) => ({ id: p.id, tabId: p.tabId ?? p.id, title: name(p.tabId ?? p.id), focused: !!(p.focused ?? p.active) })) } : null,
      splits: (vm.space?.splits ?? []).map((sp: any) => ({ id: sp.id, count: sp.count })),
      hostedFrames: hostedBoxes.length });
  },
  // The visible hosts' windows as the app last said them (`hostedFrames`), empty with one host. The app's tests read it.
  hostedFrames: () => hostedBoxes.map((f) => ({ ...f, box: { ...f.box } })),
  // The window this page draws for, and the space shown in it. The app's tests read them.
  windowId: () => host?.windowId ?? null,
  shownSpace: () => shownSpace(),
  // Drawn in Margin's own window, in which mode, and whether its palette is open (the app's tests read them).
  appWindow: () => ({ appWindow: !!host?.appWindow, mode: host?.mode ?? null, palette: !!runtime?.paletteOpen, pageHosted: !!host?.pageHosted }),
  // The theme the overlay couldn't draw, if it fell back to Arcadia (the app's tests read it).
  themeFailure: () => (themeFailure ? { ...themeFailure } : null),
  // The preview's bar, for the app's tests: what it says, and a press of one of its buttons.
  preview: () => ({ shown: preview.bar.shown, text: preview.bar.text(), rect: preview.bar.rect() }),
  previewPress: (which: 'use' | 'cancel') => preview.bar.press(which),
  // What Settings says about the last import (the app's tests read it).
  importStatus: () => runtime?.ui.settingsStatus?.themeImport ?? null,
  // …and Load Unpacked's line (a linked folder's saves report there too).
  linkStatus: () => runtime?.ui.settingsStatus?.themeLink ?? null,
  // The theme store as its page has it (its state, each row's id and state) and a line of it (the app's tests).
  storeState: () => { const s = (host as any)?.themeStore; return s && typeof s === 'object' ? { state: s.state ?? null, rows: (s.rows ?? []).map((r: any) => ({ id: r.id, state: r.state, version: r.version })) } : null; },
  storeStatus: (key: string) => runtime?.ui.settingsStatus?.[key] ?? null,
  // …and its page's own parts, closed to the document: what a theme from outside was drawn as (the app's tests).
  storeParts: () => runtime?.themeStoreParts() ?? null,
  // Use Theme pressed and the app's word not in yet (the app's tests read it).
  saving: () => (saving ? saving.id : null),
};
let pendingTheme: any = null;

// ---- the link dropped ----------------------------------------------------------------------
// (Still clickable and hovered: a link back in a moment is the usual case; the dim and the note come only after
// 1.5 s, overlay.html. A press meanwhile that needs the copy is lost, as one in a dropped link always was.)
// Dimmed with a note (not the theme's: Margin's own, over everything) while
// the app waits for the copy to come back (an overlay over a browser's window: never Margin's own).
let reconnectNote: HTMLElement | null = null;
function setReconnecting(on: boolean) {
  document.documentElement.toggleAttribute('data-reconnecting', on);
  if (on && !reconnectNote) {
    reconnectNote = document.createElement('div');
    reconnectNote.id = 'margin-reconnecting';
    reconnectNote.setAttribute('role', 'status');
    reconnectNote.textContent = 'Reconnecting to Safari…';
    document.body.append(reconnectNote);
  } else if (!on && reconnectNote) {
    reconnectNote.remove();
    reconnectNote = null;
  }
}

// Margin's new-tab page asked with its Settings open (#settings): open here too, once per page.
// Another of Margin's pages in front starts with its Settings closed: the overlay outlives each
// page, and its Settings kept open (a theme chosen there: mount's `keep`) would show open over
// the next new tab, its Settings button closing them.
let settingsFor: number | null = null;
let launcherFor: number | null = null;
function followPage() {
  const page = host?.pageTabId ?? null;
  const asked = host?.settingsAsked ? page : null;
  if (page != null && page !== launcherFor) {
    launcherFor = page;
    if (asked == null && runtime?.ui.settingsOpen) runtime.setUi({ settingsOpen: false, recording: null });
  }
  if (asked != null && asked !== settingsFor) runtime?.setUi({ settingsOpen: true });
  settingsFor = asked;
}

async function start() {
  const text = await post('hello');
  const hello = typeof text === 'string' ? JSON.parse(text) : text;
  if (!hello) return log('warn', 'no window for this overlay');
  saidText = hello.host === 'app-window' && hello.saidText === true;
  host = createAppHost({ hello, post, onMessage, onNotice: (arg) => notices.run(arg), onAsk: themeAsked, warn: (...args) => log('warn', ...args), note: (...args) => log('note', ...args) });
  if (host.appWindow) Object.assign(host as { wearTheme?: typeof wearTheme, askScript?: typeof askScript, startScript?: typeof startScript }, { wearTheme, askScript, startScript });
  (host as { redrawTheme?: typeof redrawTheme }).redrawTheme = redrawTheme;
  if (host.windowHover) trackWindowHover();
  hostedFrameSaid(hello?.hostedFrame);
  // (Several visible as it starts: the preview card, a split's panes. `hostedFrames` pushes keep it as they change.)
  hostedFramesSaid(hello?.hostedFrames);
  tellHostedFrames();
  host.onState((_, only) => { if (!only) { followPage(); followSplitPick(); } });
  // What the copy pushed for this window before this page was there (a
  // notice, the tabs loading: an app that holds them says so in its hello's `held`), as if it came now.
  for (const msg of Array.isArray(hello.held) ? hello.held : []) host.receive({ type: 'push', msg });
  pendingTheme = withSaid(hello.theme ?? null, hello);
  // Margin's own window with no package from the app (no copy has said its theme): Arcadia, as its own.
  if (!pendingTheme && host.appWindow) {
    const arcadia = await fallbackPackage();
    // (A package the app pushed meanwhile is the one, drawn as it came.)
    if (pendingTheme) return;
    pendingTheme = arcadia;
  }
  if (pendingTheme && host.getState()) { const pkg = pendingTheme; mounting = mounting.then(() => mount(pkg)); }
}

start().catch((err) => log('error', 'the overlay failed to start:', String(err?.stack ?? err)));
