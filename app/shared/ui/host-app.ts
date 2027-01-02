// Margin.app's host adapter (PLAN.md §1, §2, §6): the same interface as the
// in-page host (ui/host.ts), for the UI runtime drawn in one of the app's
// overlays (app/shared/host/overlay.ts, in a WKWebView over one browser window).
// The page talks only to the app (webkit.messageHandlers.margin: `post`
// here), and the app to the extension copy over the link (docs/PROTOCOL.md):
//
// - the state is the app's copy of the copy's stored values (its mirror):
//   whole in the page's `hello`, then as the app passes changes on
//   (`receive`: state, changes, windows), kept here as the stored keys and
//   turned into the pages' shape with shared/stored.ts fromStorage;
// - requests (`send`) go to the app as { op: 'send' } and on to the copy as
//   a `req` for this window; the reply's { ok, result } comes back;
// - layout reports (`reportLayout`: where `<m-page>` sits) go to the app as
//   { op: 'layout' }: it sends them to the copy as `setLayout` for this
//   window, and lets the pointer through to the page over that slot, except
//   over what the theme draws there that takes the pointer (`hitRects`,
//   reported as { op: 'hits' });
// - Margin's new-tab page in front of the window (it draws nothing of its
//   own while the app is linked: newtab/newtab.ts): the theme's launcher is
//   drawn here, in the page slot, with its Settings (`launcher`, `inNewTab`
//   and `tabId` follow the window's tab in front), and an address chosen there
//   opens in that tab (`openHere`);
// - what only the app can do (`perform`): the window's own buttons. History
//   (nav.*) isn't the app's: the runtime falls back to the copy's goBack,
//   goForward and reload. A notice's button goes to the overlay's notices
//   (`onNotice`: ui/app-feedback.ts), which tell the copy (`noticeAction`);
// - which of the window's tabs are loading (the copy's `push` `loading`:
//   background/page-loads.ts): the tab's status, a page being left, a site's
//   own same-page navigation; drawn as each tab's `loading` (the view model);
// - why the last request failed (`takeFailure`), for the notice of a switch
//   that didn't happen;
// - installed apps: the app's list, in the hello (`apps`) and as
//   `{ type: 'apps' }` when it changes (app/platforms/macos/shell/ShellApps.swift), checked (shared/apps.ts appsOf)
//   and kept as the state's `apps` (the palette finds them: shared/search.ts); one picked is the app's to open
//   in the page area (`app.open`, its bundle id only);
// - Margin's own window (docs/MARGIN-APP.md phase 2, app/platforms/macos/shell/MarginWindowController.swift):
//   the hello's `host` is 'app-window' (`appWindow`): the UI is drawn in Margin's window, not over a
//   browser's, its mode the window's own (windowed or full screen, from `windows`, which also says whether it's the
//   one in front: `focused`); the theme draws the window's buttons (`perform('window.close')`, `window.minimize`,
//   `window.fullscreen`), and its drag regions go to the app (`chromeRects`, { op: 'chrome' }).
//   While the window hosts another app's window beside it (app/platforms/macos/shell/HostedSession.swift: Margin's
//   window is then only its sidebar's tile in its full-screen Space, the page area a window of its own), the hello's
//   `pageOutside` is true, and `{ type: 'pageOutside', on }` says when that changes: the UI is laid out with no page
//   area of its own (`pageOutside`: the sidebar always shown, docked, never hidden or out over a page that isn't here,
//   its width not dragged: Margin's tile can't change size while it's a tile). Each layout says whether it was
//   measured that way (`pageOutside`), and a layout of another mode is reported even when its insets didn't change
//   (the app waits for the full-screen one). With nothing hosted in it (no `pageOutside`), Margin's window draws its
//   page area itself: the theme's launcher, opaque (`launcher`), as Margin's new-tab page draws it over a browser.
//   A hosted app's window in Margin's page area (Margin's window its whole width, in front of it since 2026-11-17:
//   the hosted window shows through the page's place): the hello's `pageHosted` and `{ type: 'pageHosted', on }`:
//   laid out as usual (its own layout), its sidebar as the person keeps it (Keep open, or hidden and out over the
//   app's window from the left edge: Margin's window is in front of it, 2026-11-17; docked whatever it is until
//   2026-11-20, from when the hosted window sat above Margin's), and no launcher in the page area. The sidebar's width is dragged there as anywhere (only a tile's is fixed: `sidebarFixed`):
//   the app hears when a change of it begins and ends (`perform('sidebar.resizing', { on })`, behaviors/resize.ts)
//   and places the hosted window once, when it's over. The hosted window's own minimum width (the hello's
//   `pageMinWidth`, `{ type: 'pageMin', width }`; null: none) is where a drag's edge stops: the page area never
//   narrower than the window can be (`pageMinWidth`, behaviors/resize.ts), as Split View's divider stops. The page card's state comes with it: the hello's `pageState`
//   and `pageOpening`, and `{ type: 'pageState', state, label, bundleId }` (`pageState`: `shown`, the hosted window is
//   in place and the page's place draws nothing; `loading`, an item is being opened or placed again, `label` its name:
//   the card opaque with the loader, `bundleId` (the hello's `pageOpeningBundleId`) the app whose icon it shows, looked
//   up in `apps`; `outside` and `failed`, its card, with `why` (page-card.ts); `empty`, nothing to show). The runtime puts it on the theme's root
//   (`m-page-state`, ui/runtime.ts).
//
// No browser API here: only the DOM and `post`.
import { WHY_CODE } from './page-card.ts';
import { checked as importRequest, type Push as ImportPush } from './start/messages.ts';
import { pageTranslation, type Geometry, type Host } from './host.ts';
import { fromStorage } from '../../../extension/shared/stored.ts';
import { UPDATE_ACTS } from './updates.ts';
import { isLauncherPage } from '../../../extension/shared/view.ts';
import { appsOf, isBundleId } from '../../../extension/shared/apps.ts';
import type { SearchSuggestions, HistoryAnswer, HistoryRow } from '../../../extension/shared/search.ts';
import { indexedHomepage } from '../../../extension/shared/websites.ts';
import { historyRowsOf } from '../../../extension/shared/search.ts';
import { capabilities } from '../../../extension/shared/capabilities.ts';
import { deviceOf } from './picker/feedback.ts';
import { USER_THEME_ID } from './themes/packages.ts';
import { REPORT_REASONS, keyDefaultsOf, CLEAR_HISTORY_PROMPT, HISTORY_RANGES, clearedText } from './settings-form.ts';
import { briefArg, briefState } from './brief-settings.ts';
import { ASK, answerOf, askPush, type Answer, type AskPush } from './ask/messages.ts';
import { THEME } from './theme-edit/messages.ts';
import { asPrivateWindow, isPrivateWindow, privateFeatures, privateHistory, privateRequest, PRIVATE_PERFORMS, REFUSED } from './private-window.ts';
import type { FeedbackDevice } from './picker/feedback.ts';
import { createToolbarTints } from './toolbar-tint.ts';
import { createPageHistory } from './page-history.ts';
import { DEFAULT_BROWSER, browsersOf, osName, type Feature } from './platform.ts';

// The engine as the app names it: `{ id, name }` (short words), else null.
function engineOf(v: any): { id: string, name: string } | null {
  return v && typeof v.id === 'string' && /^[a-z]{1,20}$/.test(v.id) && typeof v.name === 'string' && v.name.length > 0 && v.name.length <= 40 ? { id: v.id, name: v.name } : null;
}

// The bar drawn over an item's box (behaviors/chrome.ts): its height (pt).
export type HostChromeCovers = { bar: number };
// The keys that hold an app's start, in macOS's order (margin-core host/keys.rs `ORDER`).
const HELD_KEYS = ['⌃', '⌥', '⇧', '⌘'];
const pt = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, max) : null);

/** The engine's suggestions as the app gives them (its `suggestions` push, a `search.suggest` answer), checked: null if not that. */
export function suggestionsOf(v: any): SearchSuggestions | null {
  if (!v || typeof v.query !== 'string' || v.query.length > 400 || !Array.isArray(v.items)) return null;
  const items = v.items.filter((s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 200 && !/[\u0000-\u001f\u007f]/.test(s)).slice(0, 8);
  return { query: v.query, items, engine: engineOf(v.engine) };
}

/**
 * The stored values with a change applied, as storage.onChanged reports it
 * (`{ key: { newValue } }`, no newValue for a key removed), and site icons
 * as a diff (`favicons: { set, del }`). A new object; the old is untouched.
 */
export function applyChanges(raw: Record<string, any>, changes: Record<string, { newValue?: any }>, favicons: { set?: Record<string, any>, del?: string[] } | null = null) {
  const next = { ...raw };
  for (const [key, change] of Object.entries(changes ?? {})) {
    if (key === 'favicons') continue; // only as a diff
    if (change && typeof change === 'object' && 'newValue' in change) next[key] = change.newValue;
    else delete next[key];
  }
  if (favicons && (Object.keys(favicons.set ?? {}).length || (favicons.del ?? []).length)) {
    const icons = { ...(raw.favicons ?? {}), ...(favicons.set ?? {}) };
    for (const site of favicons.del ?? []) delete icons[site];
    next.favicons = icons;
  }
  return next;
}

/**
 * Whether the sidebar's width is fixed (the theme's root marked `m-sidebar-fixed`, its handle hidden: ui/render.ts):
 * only while Margin's window is a tile beside a hosted one (`pageOutside`: a tile can't change size). Under a hosted
 * window in its page area (`pageHosted`) it's dragged as anywhere.
 */
export const sidebarFixed = (host: { pageOutside?: boolean } | null | undefined) => !!host?.pageOutside;

/** The mode a window's UI is drawn in, from its state (windows.get). */
export const modeOf = (w: any) => (w?.state === 'fullscreen' ? 'fullscreen' : 'windowed');
// A page's picture for the card (`pagePicture`) at most this long: the copy's is ~0.2–0.6 MB (1600 px wide, JPEG).
const PICTURE_MAX = 8 * 1024 * 1024;
/** The quiet loader's fills (`pageQuiet`): margin-core session/quiet_loader.rs. */
export type PageQuiet = { after: number, fills: { item: string, color: string | null }[] };
const QUIET_FILLS_MAX = 8;
/** A `pageQuiet` push read: its fills (at most QUIET_FILLS_MAX, an item each, a `#rrggbb` colour or null) and `after`
 * (seconds, 0.2–5; else 1); null: none (`fills` null, or not a list of them). */
export function pageQuietOf(msg: any): PageQuiet | null {
  if (!Array.isArray(msg?.fills)) return null;
  const fills = msg.fills.slice(0, QUIET_FILLS_MAX)
    .filter((f: any) => f && typeof f.item === 'string' && f.item.length > 0 && f.item.length <= 256)
    .map((f: any) => ({ item: f.item as string, color: typeof f.color === 'string' && /^#[0-9a-f]{6}$/.test(f.color) ? f.color as string : null }));
  const after = typeof msg.after === 'number' && Number.isFinite(msg.after) ? Math.min(5, Math.max(0.2, msg.after)) : 1;
  return { after, fills };
}

/** The computed style `hitRects` reads (only the first two are needed: a missing one is its initial value). */
/** A hosted window on screen in Margin's own window: its role and its box (the content's coordinates, top left). */
export type HostedWindowFrame = { role: 'main' | 'pane' | 'card', box: { left: number, top: number, right: number, bottom: number } };
export type HitStyle = {
  pointerEvents: string, visibility: string, position?: string, overflowX?: string, overflowY?: string, contain?: string,
  transform?: string, translate?: string, rotate?: string, scale?: string, perspective?: string, filter?: string,
  backdropFilter?: string, containerType?: string, willChange?: string, clipPath?: string,
};

/**
 * The box a computed `clip-path` leaves of an element drawn at `r` (its border box on screen, `w` × `h` its own size
 * before transforms), or null where it can't be told (none, `path()`, `url()`, a shape reaching past its box): what of
 * the element and of everything inside it, positioned or not, can be drawn at all. Its shape's bounds, read against the
 * border box (as `clip-path`'s default reference box; another box read as that one); `inset()`'s negative edges reach
 * out past it (a swipe's `--m-swipe-bleed`, ui/behaviors/swipe.ts).
 */
export function clipPathBox(value: string | undefined, r: { left: number, top: number, width: number, height: number }, w = r.width, h = r.height): { left: number, top: number, right: number, bottom: number } | null {
  const m = /^\s*(inset|rect|xywh|polygon|circle|ellipse)\(([^()]*)\)/.exec(value ?? '');
  if (!m || !(w > 0) || !(h > 0)) return null;
  const sx = r.width / w, sy = r.height / h;
  // A length (px or %, of the width or the height); NaN: not one.
  const len = (t: string | undefined, of: number) => !t ? NaN : /^-?[\d.]+(e-?\d+)?%$/.test(t) ? parseFloat(t) / 100 * of : /^-?[\d.]+(e-?\d+)?(px)?$/.test(t) ? parseFloat(t) : NaN;
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
  // The shape's bounds in the element's own pixels, onto the screen.
  const out = (left: number, top: number, right: number, bottom: number) => [left, top, right, bottom].every(Number.isFinite)
    ? { left: r.left + left * sx, top: r.top + top * sy, right: r.left + right * sx, bottom: r.top + bottom * sy } : null;
  const args = m[2].split(/\s+round\s+/)[0];
  if (m[1] === 'inset') {
    const v = words(args);
    const [t, rt = t, b = t, l = rt] = v;
    return out(len(l, w), len(t, h), w - len(rt, w), h - len(b, h));
  }
  if (m[1] === 'rect') {
    const [t, rt, b, l] = words(args);
    const edge = (x: string | undefined, of: number, auto: number) => (x === 'auto' ? auto : len(x, of));
    return out(edge(l, w, 0), edge(t, h, 0), edge(rt, w, w), edge(b, h, h));
  }
  if (m[1] === 'xywh') {
    const [x, y, ww, hh] = words(args);
    const left = len(x, w), top = len(y, h);
    return out(left, top, left + len(ww, w), top + len(hh, h));
  }
  if (m[1] === 'polygon') {
    const pts = args.replace(/^\s*(nonzero|evenodd)\s*,/, '').split(',').map((p) => words(p)).map(([x, y]) => [len(x, w), len(y, h)]);
    if (!pts.length || pts.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
    return out(Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])));
  }
  // circle(<r> at <x> <y>), ellipse(<rx> <ry> at <x> <y>): a radius given (px, %), else `closest-side` (the default:
  // never past the box); `farthest-side` may reach past it: not told.
  const [size, at] = args.split(/\bat\b/);
  const pos = words(at ?? '');
  const keyword = (t: string | undefined, of: number) => (t === undefined || t === 'center' ? of / 2 : t === 'left' || t === 'top' ? 0 : t === 'right' || t === 'bottom' ? of : len(t, of));
  const cx = keyword(pos[0], w), cy = keyword(pos[1], h);
  const radii = words(size);
  if (radii.some((t) => t === 'farthest-side' || t === 'farthest-corner')) return null;
  if (radii.every((t) => t === 'closest-side' || t === 'closest-corner') && radii.length) return out(0, 0, w, h);
  if (!radii.length) return out(0, 0, w, h);
  const rx = len(radii[0], m[1] === 'circle' ? Math.hypot(w, h) / Math.SQRT2 : w), ry = m[1] === 'circle' ? rx : len(radii[1], h);
  return out(cx - rx, cy - ry, cx + rx, cy + ry);
}

/**
 * What the theme draws over the page slot that takes the pointer: the boxes
 * of its elements (not the root, not `<m-page>`) that overlap the slot and
 * whose `pointer-events` isn't `none`, with the root passing the pointer
 * through as the in-page host's does (`m-passthrough`: its children keep
 * theirs). Each box only as far as its ancestors show it (an ancestor whose
 * `overflow` or paint containment clips, each axis apart, as CSS has it: a
 * box positioned `absolute` or `fixed` escapes the ancestors inside its
 * containing block, so a menu spilling out of the sidebar still counts): a space's list slid sideways by a
 * swipe under the page area, clipped by the sidebar, is nothing there
 * (2026-11-20: its rows counted, over 64 of them, and Margin.app covered the
 * hosted page with its own card and the sidebar's shadow for the whole
 * swipe). A `clip-path` clips all inside it, positioned or not (`clipPathBox`): a swipe whose rows reach the
 * sidebar's edges (`--m-swipe-bleed`) is cut by one, and its rows slid under the page
 * counted there shaded the hosted page with Margin.app's catch fill (2026-12-10). Boxes inside another are left out.
 * `all`: more than `limit` (the app then takes the whole window, never letting the page miss one).
 * `keepEqual`: of nested boxes with the same bounds (Arcadia's palette layer and its backdrop, over the whole
 * window) the first is kept, and what's inside it goes (Margin's own window: its palette takes the pointer).
 * Without it each counts as inside the other and all of them go, the palette with them: over a browser's
 * window a press on the page then still reaches the page, and closes the palette (the overlay's behaviour).
 * @param root the theme's root
 * @param slot in the container's pixels
 * [x, y, width, height] each
 */
export function hitRects(root: Element, slot: { left: number, top: number, right: number, bottom: number }, { limit = 64, keepEqual = false, getStyle = (el) => (el.ownerDocument.defaultView as any).getComputedStyle(el) }: { limit?: number, keepEqual?: boolean, getStyle?: (el: Element) => HitStyle } = {}): { rects: number[][], all: boolean } {
  type Box = { left: number, top: number, right: number, bottom: number, width: number, height: number };
  type Clip = Box | null; // null: nothing clips
  // The clips that apply to an element's children: in flow, positioned `absolute` (its containing block's), `fixed`.
  type Clips = { flow: () => Clip, abs: () => Clip, fixed: () => Clip };
  const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) });
  const meet = (a: Clip, b: Clip): Clip => !a ? b : !b ? a : box(Math.max(a.left, b.left), Math.max(a.top, b.top), Math.min(a.right, b.right), Math.min(a.bottom, b.bottom));
  const clipsAxis = (v?: string) => v === 'hidden' || v === 'clip' || v === 'scroll' || v === 'auto';
  const set = (v?: string) => !!v && v !== 'none' && v !== 'normal' && v !== 'auto';
  // A containing block for fixed (and absolute) descendants: a transform, filter, perspective, layout or paint containment.
  const holdsFixed = (st: HitStyle) => set(st.transform) || set(st.translate) || set(st.rotate) || set(st.scale) || set(st.perspective)
    || set(st.filter) || set(st.backdropFilter) || /layout|paint|strict|content/.test(st.contain || '')
    || set(st.containerType) || /transform|perspective|filter|translate|rotate|scale/.test(st.willChange || '');
  const ownClip = (el: Element, st: HitStyle): Clip => {
    const paint = /paint|strict|content/.test(st.contain || '');
    const x = paint || clipsAxis(st.overflowX), y = paint || clipsAxis(st.overflowY);
    if (!x && !y) return null;
    const r = el.getBoundingClientRect();
    return box(x ? r.left : -Infinity, y ? r.top : -Infinity, x ? r.right : Infinity, y ? r.bottom : Infinity);
  };
  // What's worked out of one element, each read once and only when needed (a box that overlaps the slot): its style,
  // the clip it gets (`mine`), and those its children get (`flow`, `abs`, `fixed`). Plain fields, no closures: one of
  // these per element with children (2026-12-08: thousands of rows, each allocating six closures, a fifth of the
  // walk's time with the JIT off).
  // Its `clip-path`'s box (null: none, or one not told): it clips the element itself and all inside it.
  const shapeClip = (el: Element, st: HitStyle): Clip => {
    const v = st.clipPath;
    if (!v || v === 'none') return null;
    const r = el.getBoundingClientRect();
    const own = el as Partial<HTMLElement>;
    const c = clipPathBox(v, r, own.offsetWidth || r.width, own.offsetHeight || r.height);
    return c ? box(c.left, c.top, c.right, c.bottom) : null;
  };
  const unset = undefined;
  class At implements Clips {
    private readonly el: Element; private readonly up: Clips;
    private s?: HitStyle; private m?: Clip; private f?: Clip; private a?: Clip; private x?: Clip; private h?: boolean; private c?: Clip;
    constructor(el: Element, up: Clips) { this.el = el; this.up = up; }
    st(): HitStyle { return this.s ??= getStyle(this.el); }
    // (Its own clip-path: on it, and on everything inside it however positioned.)
    private shape(): Clip { return this.c !== unset ? this.c : (this.c = shapeClip(this.el, this.st())); }
    mine(): Clip {
      if (this.m !== unset) return this.m;
      const p = this.st().position;
      return this.m = meet(p === 'absolute' ? this.up.abs() : p === 'fixed' ? this.up.fixed() : this.up.flow(), this.shape());
    }
    private holds(): boolean { return this.h ??= holdsFixed(this.st()); }
    flow(): Clip { return this.f !== unset ? this.f : (this.f = meet(this.mine(), ownClip(this.el, this.st()))); }
    abs(): Clip {
      if (this.a !== unset) return this.a;
      const p = this.st().position;
      return this.a = this.holds() || (!!p && p !== 'static') ? this.flow() : meet(this.up.abs(), this.shape());
    }
    fixed(): Clip { return this.x !== unset ? this.x : (this.x = this.holds() ? this.flow() : meet(this.up.fixed(), this.shape())); }
  }
  const none: Clips = { flow: () => null, abs: () => null, fixed: () => null };
  const found: Box[] = [];
  // (An indexed loop, the slot's edges in locals and its test written out: the walk visits every element the theme
  // draws, thousands with a long tab list, and with the JIT off each iterator step or call there counts.)
  const { left: x0, top: y0, right: x1, bottom: y1 } = slot;
  const walk = (el: Element, up: Clips) => {
    const kids = el.children;
    for (let i = 0, n = kids.length; i < n; i++) {
      const child = kids[i];
      const name = child.localName;
      if (name === 'template') continue;
      if (name === 'm-page') {
        // (Nothing of the page's place takes the pointer but a split's dividers, a pane's arrow and a kept pane's word
        // (its window didn't open: its Try Again), Margin's own: docs/PEEK-SPLIT.md §4, docs/FLEX-SPLIT.md step 1; none while the preview card is up over it, `m-card-clip`: its
        // page is the card's, the dim around it Margin's.)
        // (Nor while a new split's own drawing waits for its windows, `m-moving`: none of it is drawn.)
        if (child.hasAttribute?.('m-card-clip') || child.hasAttribute?.('m-moving')) continue;
        const add = (b: DOMRect) => { if (b.width > 0 && b.height > 0 && b.left < slot.right && b.right > slot.left && b.top < slot.bottom && b.bottom > slot.top) found.push(box(b.left, b.top, b.right, b.bottom)); };
        // (Margin's covers over Safari's own chrome, behaviors/chrome.ts: its bar, a dialog's card, its find bar, in the
        // page area's box or a pane's: they take the pointer, Safari's own under them never.)
        const chromeIn = (box: Element) => {
          for (const c of (box.children as any) as Element[]) {
            if (c.localName !== 'm-chrome') continue;
            for (const a of (c.children as any) as Element[]) {
              const st = getStyle(a);
              if (st.pointerEvents !== 'none' && st.visibility !== 'hidden') add(a.getBoundingClientRect());
            }
          }
        };
        chromeIn(child);
        // (Through a split's groups too: its tree, docs/FLEX-SPLIT.md step 3.)
        const inSplit = (g: Element) => {
          for (const d of (g.children as any) as Element[]) {
            // (A divider takes presses as it's drawn.)
            if (d.localName === 'm-divider') {
              const st = getStyle(d);
              if (st.pointerEvents !== 'none' && st.visibility !== 'hidden') add(d.getBoundingClientRect());
              continue;
            }
            if (d.localName === 'm-split-group') { inSplit(d); continue; }
            if (d.localName !== 'm-pane') continue;
            chromeIn(d);
            for (const a of (d.children as any) as Element[]) {
              if (a.localName !== 'm-pane-open' && a.localName !== 'm-pane-unopened') continue;
              const st = getStyle(a);
              if (st.pointerEvents !== 'none' && st.visibility !== 'hidden') add(a.getBoundingClientRect());
            }
          }
        };
        inSplit(child);
        continue;
      }
      // (Its record made only when it's needed: its box over the slot, or children to walk.)
      let c: At | null = null;
      const b = child.getBoundingClientRect();
      if (b.width > 0 && b.height > 0 && b.left < x1 && b.right > x0 && b.top < y1 && b.bottom > y0) {
        c = new At(child, up);
        const cut = c.mine();
        const r = cut ? meet(b, cut)! : b;
        if (r.width > 0 && r.height > 0 && r.left < x1 && r.right > x0 && r.top < y1 && r.bottom > y0) {
          const style = c.st();
          if (style.pointerEvents !== 'none' && style.visibility !== 'hidden') found.push(r);
        }
      }
      if (child.children.length > 0) walk(child, c ?? new At(child, up));
    }
  };
  walk(root, none);
  const inside = (a: Box, b: Box) => a !== b && a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
  const same = (a: Box, b: Box) => a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
  const kept = keepEqual
    ? found.filter((r, i) => !found.some((o, j) => j !== i && (same(r, o) ? j < i : inside(r, o))))
    : found.filter((r, i) => !found.some((o, j) => inside(r, o) || (j < i && same(o, r))));
  if (kept.length > limit) return { rects: [], all: true };
  return { rects: kept.map((r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2)), all: false };
}

// A computed colour that draws something (not transparent, nor alpha 0).
const drawn = (c: unknown): c is string => typeof c === 'string' && c.trim() !== '' && c.trim() !== 'transparent'
  && !/^rgba\([^)]*,\s*0(\.0+)?\s*\)$/.test(c.trim()) && !/\/\s*0(\.0+)?\s*\)$/.test(c.trim());

/** One computed box-shadow list split at its top-level commas (a colour's own commas kept). */
export function splitShadows(value: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) { out.push(value.slice(from, i).trim()); from = i + 1; }
  }
  const last = value.slice(from).trim();
  if (last) out.push(last);
  return out;
}

/**
 * What the theme draws around `<m-page>`'s rounded corners, for Margin's own window: the ground Margin.app puts under
 * the page area (around a hosted window, in any gap it leaves, under the loader) is the colour most corners have
 * (app/platforms/macos/shell/MarginWindowController.swift `pageGround`). `fills`, each corner's colour outside the card
 * (top left, clockwise), and `edge`, the card's border (width and colour) when it has one. A corner's fill is the colour at the
 * page area's corner point (outside the card's own rounded edge; inside it, its border or what's behind it): of the
 * card's sharp box shadows (no blur, not inset) the first that covers it, as they're painted (a frame drawn as a spread: Mondrian's; an offset ink shadow at its bottom right, Pixel's), else
 * the nearest background an ancestor draws. A blurred shadow is left out (Arcadia's soft card shadow: a few levels
 * darker there on screen). Null: nothing found (the app's window colour is used). Computed styles only: no pixel read.
 * `ground`: the colour Margin draws under the theme at a point of the window (a space's background: ui/runtime.ts
 * backgroundAt; null where none shows), which is what's outside the card where no sharp shadow of the theme's covers it
 * (a theme's shadow is painted over Margin's ground), before an ancestor's background.
 * */
export function cornerFill(el: Element | null | undefined, { getStyle = (e: Element) => (e.ownerDocument.defaultView as any).getComputedStyle(e), getBox = (e: Element) => e.getBoundingClientRect(), ground }: { getStyle?: (e: Element) => any, getBox?: (e: Element) => { width: number, height: number, left?: number, top?: number }, ground?: ((x: number, y: number) => string | null) | null } = {}): { fills: (string | null)[], edge: { width: number, color: string } | null } | null {
  if (!el) return null;
  const cs = getStyle(el);
  const px = (v: unknown) => parseFloat(String(v ?? '')) || 0;
  const width = px(cs.borderTopWidth);
  const edge = width > 0 && cs.borderTopStyle !== 'none' && cs.borderTopStyle !== 'hidden' && drawn(cs.borderTopColor) ? { width: Math.round(width * 100) / 100, color: String(cs.borderTopColor).trim() } : null;
  const { width: w, height: h, left: boxLeft = 0, top: boxTop = 0 } = getBox(el);
  const radii = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => px(String(v ?? '0').split(' ')[0]));
  const inL = px(cs.borderLeftWidth) + px(cs.paddingLeft), inT = px(cs.borderTopWidth) + px(cs.paddingTop);
  const inR = px(cs.borderRightWidth) + px(cs.paddingRight), inB = px(cs.borderBottomWidth) + px(cs.paddingBottom);
  // Each corner's point of the page area, half a pixel in (the border box's own coordinates).
  const points = [[inL + 0.5, inT + 0.5], [w - inR - 0.5, inT + 0.5], [w - inR - 0.5, h - inB - 0.5], [inL + 0.5, h - inB - 0.5]];
  // The sharp shadows, first painted on top.
  const shadows: { x: number, y: number, spread: number, color: string }[] = [];
  for (const shadow of splitShadows(String(cs.boxShadow ?? ''))) {
    if (shadow === 'none' || /\binset\b/.test(shadow)) continue;
    const color = /(rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]{3,8}\b)/i.exec(shadow)?.[1];
    const lengths = shadow.replace(/(rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]{3,8}\b)/ig, ' ').trim().split(/\s+/).filter(Boolean).map((v) => parseFloat(v));
    if (!color || !drawn(color) || lengths.length < 2 || lengths.some((v) => !Number.isFinite(v))) continue;
    const [x, y, blur = 0, spread = 0] = lengths;
    if (blur === 0) shadows.push({ x, y, spread, color });
  }
  // Whether a shadow (the border box moved and grown by its spread, its corners rounded the same, grown too) covers p.
  const covers = (s: { x: number, y: number, spread: number }, [px0, py0]: number[]) => {
    const left = s.x - s.spread, top = s.y - s.spread, right = w + s.x + s.spread, bottom = h + s.y + s.spread;
    if (px0 < left || px0 > right || py0 < top || py0 > bottom) return false;
    const corner = [[left, top, 1, 1], [right, top, -1, 1], [right, bottom, -1, -1], [left, bottom, 1, -1]];
    for (const [i, [cx, cy, dx, dy]] of corner.entries()) {
      const r = radii[i] > 0 ? radii[i] + s.spread : 0;
      if (r <= 0) continue;
      const ox = cx + dx * r, oy = cy + dy * r; // the curve's centre
      if ((px0 - ox) * dx < 0 && (py0 - oy) * dy < 0 && Math.hypot(px0 - ox, py0 - oy) > r) return false;
    }
    return true;
  };
  let background: string | null = null;
  for (let up = el.parentElement; !background && up; up = up.parentElement) {
    const bg = getStyle(up).backgroundColor;
    if (drawn(bg)) background = String(bg).trim();
  }
  // (A point inside the card itself: no shadow is painted under a box; its border there, else what's behind it.)
  const outside = (p: number[]) => shadows.find((s) => covers(s, p))?.color.trim() ?? ground?.(boxLeft + p[0], boxTop + p[1]) ?? background;
  const fills = points.map((p) => covers({ x: 0, y: 0, spread: 0 }, p) ? edge?.color ?? background : outside(p));
  return fills.some(Boolean) || edge ? { fills, edge } : null;
}

/**
 * Where a drag moves the window (`<m-drag-region>`), in the container's pixels: for Margin's own window. [] none drawn.
 * [x, y, width, height] each, to the half pixel, and only as much as its row shows of it (one cut by its row: a press
 * past that would move the window). The window's buttons are the theme's own (`<m-window-controls>`), pressed as any
 * other of its: their box isn't the app's to know. The app takes a press there whole, so what the page itself would give
 * the press to (a button of the theme's over the region, a menu or a question reaching over it) is cut out of it.
 * */
const PRESSED = 'button, input, select, textarea, a, [role="button"], [role="menu"], [role="dialog"]';
export function chromeRects(root: Element | null): { drags: number[][] } {
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2) : null; };
  if (!root) return { drags: [] };
  const drags = [...root.querySelectorAll('m-drag-region')].map((el) => {
    const r = box(el), row = el.parentElement;
    if (!r || !row || getComputedStyle(row).overflow === 'visible') return r;
    const by = row.getBoundingClientRect(), left = Math.max(r[0], by.left), top = Math.max(r[1], by.top);
    const width = Math.min(r[0] + r[2], by.right) - left, height = Math.min(r[1] + r[3], by.bottom) - top;
    return width > 0 && height > 0 ? [left, top, width, height] : null;
  }).filter((r): r is number[] => !!r);
  return { drags: drags.length ? pressedCutOut(root, drags).slice(0, 32) : [] };
}
function pressedCutOut(root: Element, drags: number[][]): number[][] {
  const page = root.getRootNode?.() as Document | ShadowRoot | undefined;
  if (!page?.elementFromPoint) return drags;
  let left = drags;
  for (const el of root.querySelectorAll(PRESSED)) {
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) continue;
    left = left.flatMap((d) => {
      const x0 = Math.max(d[0], r.left), y0 = Math.max(d[1], r.top), x1 = Math.min(d[0] + d[2], r.right), y1 = Math.min(d[1] + d[3], r.bottom);
      if (x1 - x0 < 1 || y1 - y0 < 1) return [d];
      // (Only what's really there to press: not a row scrolled away under the region, nor one that's not to be seen.)
      if (!el.contains(page.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2))) return [d];
      const rest = [[d[0], d[1], x0 - d[0], d[3]], [x1, d[1], d[0] + d[2] - x1, d[3]], [x0, d[1], x1 - x0, y0 - d[1]], [x0, y1, x1 - x0, d[1] + d[3] - y1]];
      return rest.filter((q) => q[2] >= 4 && q[3] >= 4).map((q) => q.map((v) => Math.round(v * 2) / 2));
    });
  }
  return left;
}

/** The page's next animation frame (where there's none, a 60 Hz frame's time). */
const nextFrame = (cb: () => void) => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => cb()); else setTimeout(cb, 16); };

/**
 * The app's host for one window's overlay.
 *
 * `hello`: what the app answered the page's { op: 'hello' }: the window
 * (`windowId`), the copy (`profile`, `browser`), `mode`, `platform`, the
 * stored values (`state`, null before the first snapshot), the copy's
 * window list (`windows`) and the theme package (`theme`). `post(op, body)`:
 * a message to the app, resolving with its reply (webkit.messageHandlers
 * .margin.postMessage). `onMessage(msg)`: what the app sends that isn't the
 * state (theme, command, pointer, pressOutside, blur, shown, push), for the page.
 * `onNotice({ id, action })`: a button of a notice the overlay put up.
 * */
/** A split's cut pane (docs/PEEK-SPLIT.md §4b): its window, and its hidden sides its arrows slide into its pane. */

export function createAppHost({ hello, post: posted, onMessage = () => {}, onNotice = () => {}, onAsk = () => {}, warn = (...args) => console.warn('[margin]', ...args), note = (...args) => console.info('[margin]', ...args), frame = nextFrame }: {
  hello: any,
  post: (op: string, body?: Record<string, any>) => Promise<any>,
  /** The page's next animation frame (requestAnimationFrame; a test's own clock). */
  frame?: (cb: () => void) => void,
  onMessage?: (msg: any) => void,
  onNotice?: (arg: { id?: string, action?: string }) => void,
  /** A request on its way to the app (`send` or a theme removed), before it's sent; `answered` once it's over, however it went. */
  onAsk?: (type: string, payload: Record<string, any>, answered: Promise<unknown>) => void,
  warn?: (...args: any[]) => void,
  /** A line for Margin.app's log (a decision worth reading back from the real screen, never per frame). */
  note?: (...args: any[]) => void,
}): Host & { readonly platform: Host['platform'] & { app: boolean, features: Record<string, any> }, readonly appWindow: boolean, readonly pageOutside: boolean, readonly pageHosted: boolean, readonly pageSlides: boolean, readonly marginPage: 'settings' | 'brief' | 'themes' | 'start' | null, readonly pageMinWidth: number, readonly paneMinimums: Record<string, [number, number]>, readonly paneFloors: Record<string, [number, number]>, readonly paneBand: number, readonly safariBare: boolean, readonly hostedFrames: HostedWindowFrame[] | undefined, setHostedFrames(list: HostedWindowFrame[]): void, readonly appMinimums: Record<string, [number, number]>, note(text: string): void, readonly paneLoading: { item: string, name: string, bundleId: string | null } | null, readonly panesCover: { item: string, name: string, bundleId: string | null }[], readonly keysHeld: { keys: string[], app: string | null } | null, readonly paneOpens: { item: string, need: [number, number] } | null, readonly panesUnopened: string[], readonly paneWhys: Record<string, string>, readonly hostChrome: Record<string, HostChromeCovers>, readonly pageStuck: string | null, readonly sidebarDocked: boolean, perform(name: string, arg?: any): boolean | undefined, staysOnScreen: boolean, receive(msg: any): void, readonly windows: any[], readonly layout: Geometry | null, holdLayout(on: boolean): void, readonly layoutHeld: boolean, holdAppearance(on: boolean, by?: 'space' | 'theme'): boolean, reportLayout(geometry: Geometry, options?: { motion?: boolean }): void, readonly settingsAsked: boolean, readonly pageTabId: number | null, readonly frontTabId: number | null, readonly loading: number[], readonly userThemes: any[], readonly feedbackDevice: FeedbackDevice | null, readonly systemDark: boolean | null, takeFailure(): { type: string, error: string } | null, drawnAfter(seq: unknown): void, together(take: () => void): void, destroy(): void } {
  const windowId = Number.isInteger(hello?.windowId) ? hello.windowId : null;
  let raw: Record<string, any> | null = hello?.state && typeof hello.state === 'object' ? hello.state : null;
  let state: any = null;
  let windows = Array.isArray(hello?.windows) ? hello.windows : [];
  // A private window (private-window.ts): said once, it stays one. What it may not ask for never leaves the page, and what
  // it asks is put as the app takes it from one.
  let privateWindow = isPrivateWindow(raw);
  const post = (op: string, body?: Record<string, any>): Promise<any> => {
    if (!privateWindow) return posted(op, body);
    if (op === 'send') {
      const asks = privateRequest(String(body?.type ?? ''), body?.payload, { windowId, rows: raw?.private });
      return asks ? posted(op, asks) : Promise.resolve(REFUSED);
    }
    if (op === 'perform' && !PRIVATE_PERFORMS.has(body?.name) || op === 'tabSelection') return Promise.resolve(null);
    return posted(op, body);
  };
  let mode = hello?.mode === 'windowed' ? 'windowed' : 'fullscreen';
  // Drawn in Margin's own window (its hello's `host`), not over a browser's: never changes for a page.
  const appWindow = hello?.host === 'app-window';
  // Its entry in the list of windows; whether it's the one in front (none said: it is), for its buttons' look.
  const ownWindow = () => windows.find((w: { windowId?: number, id?: number } | null) => (w?.windowId ?? w?.id) === windowId);
  const inFrontNow = () => !appWindow || ownWindow()?.focused !== false;
  let focused = inFrontNow();
  // What this OS's app can do that not every one does, as its hello lists it (margin-core page/features.rs: each OS's app
  // has its own list), in Margin's own window. Asked by name everywhere here, never worked out from the OS.
  const offered = new Set<unknown>(appWindow && Array.isArray(hello?.platform?.features) ? hello.platform.features : []);
  const can = (feature: Feature) => offered.has(feature);
  const turnsHeld = new Set<string>(); // (who keeps the window's light or dark: `holdAppearance`)
  // Margin's window hosting another app's window beside it: no page area of its own (only in Margin's own window).
  let pageOutside = appWindow && hello?.pageOutside === true;
  // A hosted app's window in the page area: no launcher there.
  let pageHosted = appWindow && hello?.pageHosted === true;
  // Whether the page area may pass the window's edge (the app's `pageSlides`, margin-core's `page_slides`): Margin's own
  // page, or a hosted window in a tile of Margin's Space; not one its own Space places. A theme's Library slides the
  // page past the edge then, its width kept, or makes room (the root's `m-page-slides`, overlay.ts). Never over a
  // browser's page.
  let pageSlides = appWindow && hello?.pageSlides !== false;
  // The app reads each layout report as the JSON it is (its hello's `layoutText`: Margin.app's window, whose core parses
  // the report as it comes, every frame of a drag, with no object made of it first): sent as its text then.
  const layoutText = appWindow && hello?.layoutText === true;
  // One of Margin's own pages in the page area while nothing's hosted there (Settings: its tab, margin://settings,
  // HostedSession.swift ItemTarget.margin), null: the launcher.
  const marginPageOf = (v: unknown) => (appWindow && (v === 'settings' || v === 'themes' || (v === 'start' && can('importing')) || (v === 'brief' && can('briefAi'))) ? v : null);
  let marginPage: 'settings' | 'brief' | 'themes' | 'start' | null = marginPageOf(hello?.marginPage);
  // The hosted window's own minimum width (Margin's points; 0: none): a drag of the sidebar's edge stops there.
  const minOf = (v: unknown) => (appWindow && typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.ceil(v) : 0);
  let pageMinWidth = minOf(hello?.pageMinWidth);
  // A split's panes' windows' own minimums (item id: [width, height], Margin's points): its page never lays a pane below
  // its own and its divider stops there (behaviors/split.ts). At most 4, each a sane size.
  // A pane's `[w, h, 1]` is its floor instead (docs/PEEK-SPLIT.md §4c: a window-mode window's own size, which its pane is
  // never laid out below), `[w, h, fw, fh]` both: `floors` true reads those alone, else the minimums.
  const paneMinOf = (v: unknown, most = 8, floors = false): Record<string, [number, number]> => {
    if (!appWindow || !v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, [number, number]> = {};
    for (const [k, m] of Object.entries(v as Record<string, unknown>).slice(0, most)) {
      if (!/^[A-Za-z0-9_.:-]{1,256}$/.test(k) || !Array.isArray(m) || m.length < 2 || m.length > 4) continue;
      if (m.length === 3 && m[2] !== 1 || m.length < 4 && (m.length === 3) !== floors) continue;
      const [w, h] = m.slice(m.length === 4 && floors ? 2 : 0).slice(0, 2).map((x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 20000 ? Math.ceil(x) : 0));
      out[k] = [w, h];
    }
    return out;
  };
  let paneMinimums = paneMinOf(hello?.paneMin);
  let paneFloors = paneMinOf(hello?.paneMin, 8, true);
  // Every app's windows' known minimum (its bundle id; `web`: the web pages Safari hosts), whether a window of it is open
  // or not (docs/PEEK-SPLIT.md §4): no pane laid out below its app's, a pane that can't fit refused before anything is
  // opened (behaviors/split.ts `refusesAdd`). At most 64, each a sane size.
  let appMinimums = paneMinOf(hello?.appMin, 64);
  // A split's pane whose window is opening beside the panes shown (its item, its name, its app): its loader over that
  // pane's box only (behaviors/split.ts), never the page card's over all of them. Margin's own window only.
  const paneLoadingOf = (v: any): { item: string, name: string, bundleId: string | null } | null => {
    if (!appWindow || !v || typeof v !== 'object' || typeof v.item !== 'string' || !/^[A-Za-z0-9_.:-]{1,256}$/.test(v.item)) return null;
    return { item: v.item, name: typeof v.label === 'string' ? v.label.slice(0, 120) : '', bundleId: isBundleId(v.bundleId) ? v.bundleId : null };
  };
  let paneLoading = paneLoadingOf(hello?.paneLoading);
  // A split's panes covered by their own loaders while its windows come (Margin.app's `panesCover`, margin-core
  // page/cover.rs: a split picked whose windows aren't all open yet): the ones still loading, each its loader over its own
  // box (behaviors/split.ts), the split drawn at once, never the page card's loader over it. Each gone once its window
  // is let through. Margin's own window only; each checked as `paneLoading`'s, 16 at most (of the first 64 said).
  const panesCoverOf = (v: any): { item: string, name: string, bundleId: string | null }[] =>
    (appWindow && Array.isArray(v) ? v.slice(0, 64).map(paneLoadingOf).filter((p): p is { item: string, name: string, bundleId: string | null } => !!p).slice(0, 16) : []);
  let panesCover = panesCoverOf(hello?.panesCover);
  // The keys an app reads as it starts still held as Margin.app is to start it (margin-core host/keys.rs: ⌥ ⌘ held
  // open Music in safe mode): their symbols, the app's name; the loader says to let go of them (view-model.ts
  // `letGoWords`), the start waits for them. Margin's own window only; only those four symbols, in their order.
  const keysHeldOf = (v: any): { keys: string[], app: string | null } | null => {
    if (!appWindow || !v || typeof v !== 'object' || !Array.isArray(v.keys)) return null;
    const keys = HELD_KEYS.filter((k) => v.keys.includes(k));
    if (!keys.length) return null;
    return { keys, app: typeof v.app === 'string' && v.app ? v.app.slice(0, 120) : null };
  };
  let keysHeld = keysHeldOf(hello?.keysHeld);
  // A split's panes kept in it whose window didn't open (their items, Margin.app's `paneUnopened`): their boxes say so,
  // with a way to try again (behaviors/split.ts). Margin's own window only; at most a split's panes.
  // Each with why, when there's one to tell (`[item, why]`: `paneWhys`).
  const panesUnopenedOf = (v: any): { ids: string[], whys: Record<string, string> } => {
    const out: { ids: string[], whys: Record<string, string> } = { ids: [], whys: {} };
    if (!appWindow || !Array.isArray(v)) return out;
    for (const x of v) {
      const [id, why] = Array.isArray(x) ? x : [x, null];
      if (typeof id !== 'string' || !/^[A-Za-z0-9_.:-]{1,256}$/.test(id) || out.ids.includes(id) || out.ids.length >= 8) continue;
      out.ids.push(id);
      if (typeof why === 'string' && /^[a-z]{1,20}$/.test(why)) out.whys[id] = why;
    }
    return out;
  };
  let unopened = panesUnopenedOf(hello?.paneUnopened);
  let paneOpens: { item: string, need: [number, number] } | null = null;
  // The covered route's strip (Windows' Chrome and Edge: margin-core host/layout.rs `covered_strip`): the browser's top band
  // past the room above the page area, which lies under Margin's window; drawn as the page area's bar (the item shown
  // there's title and site, the theme's `<m-chrome-bar>`) while hosting, the window's page below it. 0: none.
  let hostStrip = 0;
  // The band drawn above a stacked Chrome or Edge pane (margin-core page/mod.rs `set_pane_band`): their windows' top band,
  // which lies in the gap above the pane under Margin's window (behaviors/split.ts). 0: none (Safari's toolbar band).
  let hostBand = 0;
  // Safari's windows have no toolbar (Margin.app's `hostBare`, SafariBare.swift): no band above a stacked Safari pane.
  let hostBare = false;
  const withStrip = (): Record<string, HostChromeCovers> => {
    if (!(appWindow && pageHosted && hostStrip > 0)) return {};
    const bar = { bar: hostStrip };
    // (A split laid out: each pane along its top has its own bar (behaviors/chrome.ts draws one in a pane's box), the
    // strip being each one's top; side by side, every pane.)
    const panes = layout?.split && Array.isArray(layout.panes) ? layout.panes : [];
    if (panes.length > 1) {
      const top = Math.min(...panes.map((p) => p.rect[1]));
      return Object.fromEntries(panes.filter((p) => Math.abs(p.rect[1] - top) < 0.5).map((p) => [p.id, bar]));
    }
    return { 'm-page': bar };
  };
  // The hosted windows on screen in Margin's own window (the overlay's, from Margin.app's `hostedFrame` and `hostedFrames`:
  // overlay.ts), each one's box in the page's coordinates (the content's top left); undefined: never said (over a
  // browser, or not yet). A split drawn waits for them before its own drawing shows (behaviors/split.ts).
  let hostedFrames: HostedWindowFrame[] | undefined;
  // The page card's state (Margin's own window only), and the name of what's opening while it's `loading`.
  const pageStateOf = (v: unknown) => (v === 'shown' || v === 'loading' || v === 'elsewhere' || v === 'minimized' || v === 'outside' || v === 'failed' ? v : 'empty');
  // (Its item's name and app said while it opens, while it's in another Margin window, while its app has only
  // minimized windows, while its app is open outside Margin, and when it couldn't be shown: their cards.)
  const named = (s: string) => s !== 'empty' && s !== 'shown';
  const nameOf = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 120) : null);
  let pageState: 'empty' | 'loading' | 'shown' | 'elsewhere' | 'minimized' | 'outside' | 'failed' = pageStateOf(hello?.pageState);
  // ...the minimized card's window can be brought back (its Show it here: margin-core page `minimized_restorable`).
  let pageRestorable = pageState === 'minimized' && hello?.pageRestorable === true;
  // ...and on the outside and the failed card, why (margin-core session/failed.rs's codes, page-card.ts's words).
  const whyOf = (s: string, v: unknown) => ((s === 'outside' || s === 'failed') && typeof v === 'string' && WHY_CODE.test(v) ? v : null);
  let pageWhy = whyOf(pageState, hello?.pageWhy);
  let pageOpening: string | null = named(pageState) ? nameOf(hello?.pageOpening) : null;
  let pageOpeningBundleId: string | null = named(pageState) && isBundleId(hello?.pageOpeningBundleId) ? hello.pageOpeningBundleId : null;
  // Margin's start (its default browser starting first): the loader's own words, "Getting you started…".
  let pageStarting = pageState === 'loading' && hello?.pageStarting === true;
  // ...held up (the browser not ready within the app's limit, or its extension didn't connect): what's wrong, in the
  // app's words; the start screen's Try Again and Continue Without Safari meanwhile (ui/runtime.ts followStartup).
  const stuckOf = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 300) : null);
  let pageStuck: string | null = pageStarting ? stuckOf(hello?.pageStuck) : null;
  // The browser's copy asked to show the item is slow (Margin.app's, docs/LINK-RESILIENCE.md §1 rule 8): only while
  // it's `loading` and not Margin's start; "Safari is taking a while…" under the loader (ui/runtime.ts followSlow).
  let pageSlow = pageState === 'loading' && !pageStarting && hello?.pageSlow === true;
  // Its item's page as Safari last showed it (a web item in another Margin window): only a picture's data URL, kept
  // while the card shows (the app sends null as it goes), never stored.
  const pictureOf = (v: unknown) => (typeof v === 'string' && v.length <= PICTURE_MAX && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);
  let pagePicture: string | null = pageState === 'elsewhere' ? pictureOf(hello?.pagePicture) : null;
  // The quiet loader (margin-core session/quiet_loader.rs, issue #43): the wait only a browser bringing an open tab in
  // front, its loader covered by its pages' colours for `after` seconds (ui/runtime.ts followQuiet); null: the loader as
  // it is. Each fill an item (a split's pane's) and its page's colour (`#rrggbb`; null: not known). Never in the hello:
  // a page drawn again meanwhile shows the loader.
  let pageQuiet: PageQuiet | null = null;
  const toolbarTints = createToolbarTints();
  const pageHistory = createPageHistory();
  // Installed apps, as the app read them (null: none read yet).
  let apps = appsOf(hello?.apps);
  // The palette's search (core/session/suggest.rs): the engine macOS names and its suggestions for what was typed
  // (`search.suggest`'s answer, or the app's `suggestions` push once the engine answered), kept as the state's
  // `search` (shared/search.ts rankPalette). `typed`: what was typed last (a push for another query is old).
  let search: SearchSuggestions | null = null;
  let typed = '';
  let searchRequest = 0;
  // Margin's own history (margin-core library/history.rs): the core's best pages for what was typed (`history.search`'s
  // answer), with the ones before it that may still match, kept as the state's `history` (shared/search.ts
  // historyItems). Discard replies to older requests even on a quick backspace and retype.
  let history: HistoryAnswer | null = null;
  let historyRequest = 0;
  let layout: Geometry | null = null;
  // The page's own reports held (a theme switch's motion, app/shared/host/overlay.ts `movingSwap`: its frames are
  // the layouts said meanwhile, each `{ motion: true }`; the page's measures of the new theme as it's drawn wait).
  let layoutHeld = false;
  // Both the theme and the outer overlay report measurements. Keep the
  // latest locally and publish at most one native layout on pointer release.
  const layoutKey = (g: Geometry & { pageOutside?: boolean, pageHosted?: boolean }) => JSON.stringify([g.insets, g.radius, g.radii ?? null, g.container, g.mode ?? null, !!g.pageOutside, !!g.pageHosted, g.fills ?? null, g.under ?? null, g.split ?? null, g.panes ?? null]);
  // A display callback can run before WebKit presents its pixels. Let the Mac
  // present the covering sidebar or Library edge before moving the tile away.
  let sliding = false;
  let resizing = false;
  let covering = false;
  let destroyed = false;
  const listeners = new Set<any>();
  // What Settings offers for this browser (ui/settings-form.ts): the build's
  // capabilities (scripts/build.ts builds the overlay with Safari's), as the new-tab
  // page gave them when Settings were drawn there.
  const platform = {
    browser: String(hello?.platform?.browser ?? hello?.browser ?? DEFAULT_BROWSER),
    // The app's OS as its hello says it (core page/hello.rs), for its keys and its words alone; the Mac's when it says none.
    os: osName(hello?.platform?.os), app: true,
    // The browsers a page can be of (app/engines/browsers, in the hello): each one's name and what it is.
    browsers: browsersOf(hello?.platform?.browsers),
    features: { sleepTabs: capabilities?.sleepTabs ?? false,
      blockGestures: osName(hello?.platform?.os) !== 'win' && !!capabilities?.blockGestures,
      newTabHint: osName(hello?.platform?.os) !== 'win' && !!capabilities?.newTabHint, search: capabilities?.search },
  };
  // The keyboard shortcuts' defaults for this OS, the core's (its hello's `shortcuts`: core shortcuts.rs
  // settings_defaults), which Settings shows and resets to; null: none said (Settings draws no shortcuts then).
  (platform.features as any).shortcuts = keyDefaultsOf(hello?.shortcuts);
  // Themes: Margin.app imports them (its file picker), and keeps the index (`themes`: docs/PROTOCOL.md "User themes").
   (platform.features as any).importThemes = true;
   (platform.features as any).userThemes = Array.isArray(hello?.themes) ? hello.themes : [];
  // The themes made here (`madeThemes`, in each state beside its settings: core library/made_themes.rs), each drawn with one
  // of Margin's own.
  const takeMade = () => { (platform.features as any).madeThemes = Array.isArray(raw?.madeThemes) ? raw.madeThemes : []; };
  takeMade();
  // The theme store (docs/THEME-STORE.md §4): in Margin.app's own window (its app asks the store):
  // what it was last told (`themeStore`), `{}` until then (Settings asks for it when Themes is drawn).
  (platform.features as any).themeStore = can('themeStore') ? {} : false;
  // Settings › Smart Intelligence (docs/BRIEF.md §5; its app runs the AI chosen): what it was last told (`briefAi`), `{}`
  // until then (Settings asks when Brief is drawn).
  (platform.features as any).briefAi = can('briefAi') ? {} : false;
  // A theme per space (2026-11-20): Margin.app's own window draws each space's (its app picks the package by the space
  // the window shows); a browser's overlay draws its profile's, so it doesn't offer them (ui/space-theme.ts).
  (platform.features as any).spaceThemes = appWindow;
  // What only some OSes' apps do, on or off as this one's says (each explained in margin-core page/features.rs): Edit Theme
  // Color's ticks (`haptic.*`), the space transitions besides the circle (ui/space-transitions.ts), a split's windows
  // followed live (ui/runtime.ts `ahead`), picture in picture, Settings' rows for each.
  for (const feature of ['pageToolbar', 'haptics', 'spaceTransitions', 'liveResize', 'fillsPanes', 'pip', 'appDock', 'browserChoice',
    'saveMemory', 'defaultBrowser', 'quickWindows', 'privateWindows', 'openAtSignIn', 'mediaFolders', 'easelFiles', 'bareCards', 'themeScheme', 'windowLook', 'ask', 'themeChanges', 'updates', 'errorReports', 'importing', 'firstStart', 'addOns'] as const) (platform.features as any)[feature] = can(feature);
  // A new Split View from a menu (the "+" menu's New Split, M2.10): the overlay makes it as ⌃⇧= does (`split.new`).
  (platform.features as any).newSplit = true;
  // The palette's search in Margin.app's own window (core/session/suggest.rs): the engine macOS names, its suggestions.
  (platform.features as any).appSearch = appWindow;
  // Margin's own history (margin-core library/history.rs): kept by Margin.app, searched from its own window's palette,
  // cleared from its Settings › Browsing.
  (platform.features as any).history = appWindow;
  (platform.features as any).nestedTabs = appWindow;
  // A split's panes laid out in Margin.app's own window (behaviors/split.ts): Settings › Apps offers how a pane opens to
  // fit its app (docs/FLEX-SPLIT.md step 1).
  (platform.features as any).splitPanes = appWindow;
  // The window's tabs loading, as the copy last said (`push` `loading`).
  let loading: Set<number> = new Set();
  let failure: { type: string, error: string, at: number } | null = null;
  // The device the person's gestures come from, as Margin.app says it (`pointerKind`, M2.9 step 6): Edit Theme
  // Color's ticks (ui/picker/feedback.ts). None until it's said.
  let device: FeedbackDevice | null = null;
  // The system's light or dark, as Margin.app says it (`systemAppearance`): none until it's said.
  let systemDark: boolean | null = null;

  // This window's own open row in front, as last told.
  let inFront: number | null = null;
  const rebuild = () => {
    privateWindow ||= isPrivateWindow(raw);
    // The browser owns a private window, including its loader and its card. Hide Ask as long
    // as that row is in front, then restore only what the app originally offered.
    const privateFront = Array.isArray(raw?.private) && raw.private.some((row: any) => row?.active === true);
    (platform.features as any).ask = can('ask') && !privateFront;
    const next = raw ? fromStorage(raw) : null;
    let built = next?.spaces?.length ? next : null;
    if (privateWindow) {
      privateFeatures(platform.features as any);
      for (const page of privateHistory(raw)) pageHistory.receive(page);
      state = asPrivateWindow(built, windowId);
      return;
    }
    if (built && apps) built = { ...built, apps };
    if (built && search) built = { ...built, search } as typeof built;
    if (built && history) built = { ...built, history } as typeof built;
    // (Another Margin window has the item shown: the open rows are told as that one's, none of them in front here. This
    // window's own stays in front, with its split: turned back to, none of it has to be drawn again. Not over its launcher
    // or the Archive: with nothing shown in any window the rows are told as the first one's, and none is in front here.
    // Settings is a page of Margin's own, nothing hosted either: its own row alone.)
    if (built?.tabs && appWindow && windowId != null) {
      const open = Object.values(built.tabs) as { id: number, windowId: number, active?: boolean }[];
      if (open.some((t) => t.windowId === windowId)) inFront = open.find((t) => t.windowId === windowId && t.active)?.id ?? null;
      else if (inFront != null && built.tabs[inFront] && (pageHosted || pageState !== 'empty' || marginPage && /^margin:/i.test(built.tabs[inFront].url ?? ''))) {
        built = { ...built, tabs: Object.fromEntries(open.map((t) => [t.id, { ...t, windowId, active: t.id === inFront }])) } as typeof built;
      }
    }
    if (built && loading.size && built.tabs) {
      const tabs = { ...built.tabs };
      for (const id of loading) if (tabs[id]) tabs[id] = { ...tabs[id], loading: true };
      built = { ...built, tabs };
    }
    state = built;
  };
  // (Under `together`: once, when all of it is taken.)
  let held: { due: boolean } | null = null;
  const emit = (only?: 'palette') => {
    if (held) { held.due = true; return; }
    if (state && !destroyed) for (const cb of [...listeners]) cb(state, only);
  };
  // One key's answers (the suggestions, the history, the engine's push) that come in one frame: drawn once.
  let paletteDue = false;
  const emitPalette = () => {
    if (paletteDue) return;
    paletteDue = true;
    frame(() => { paletteDue = false; emit('palette'); });
  };
  // Margin.app's pushes that change what the page area shows carry a number (`seq`, margin-core page/drawn.rs): once
  // the frame with the highest one taken is on its way (the frame after the one it was drawn in: two animation frames),
  // it's said back (`drawn`), and the windows for its new holes come up (HostEngine `drawn`). Once a frame at most,
  // the highest number then; nothing without such a push. A number taken after the first frame waits for the next round.
  let seqTaken = 0;
  let seqSaid = 0;
  let drawnAsked = false;
  const drawnRound = () => {
    if (drawnAsked || destroyed || seqTaken <= seqSaid) return;
    drawnAsked = true;
    frame(() => {
      const ready = seqTaken;
      frame(() => {
        drawnAsked = false;
        if (destroyed) return;
        if (ready > seqSaid) {
          seqSaid = ready;
          void post('drawn', { seq: ready }).catch(() => {});
        }
        drawnRound();
      });
    });
  };
  const drawnAfter = (seq: unknown) => {
    if (!appWindow || typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq <= seqTaken) return;
    seqTaken = seq;
    drawnRound();
  };
  rebuild();
  // The window's tab in front, if it's Margin's new-tab page (its launcher is drawn here then).
  const frontPage = () => {
    const own = ownWindow();
    const id = (privateWindow ? null : own?.activeTabId) ?? Object.values((state?.tabs ?? {}) as Record<string, { id: number, windowId: number, active?: boolean } | null>).find((t) => t?.windowId === windowId && t?.active)?.id;
    const tab = id != null ? state?.tabs?.[id] : null;
    return tab && isLauncherPage(tab.url) ? { id: tab.id, url: String(tab.url) } : null;
  };
  const pageKey = () => JSON.stringify(frontPage());

  // Settings' Clear History… (its prompt's answer): the range's visits removed by the core (`today`: since this
  // computer's midnight, which only the page knows), the rows kept for the palette dropped. How many went.
  async function clearHistoryNow(range: 'hour' | 'today' | 'all') {
    if (destroyed || !appWindow || !HISTORY_RANGES.includes(range)) return undefined;
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const done = await send('historyClear', range === 'today' ? { range, since: midnight.getTime() } : { range });
    if (range === 'all' && typeof done?.removed === 'number') await send('paletteForget');
    history = null;
    if (state) state = { ...state, history: null } as typeof state;
    emit();
    return typeof done?.removed === 'number' ? done.removed as number : undefined;
  }

  function asking(type: string, payload: Record<string, any>) {
    let over!: () => void;
    onAsk(type, payload, new Promise<void>((resolve) => { over = resolve; }));
    return over;
  }
  function send(type: string, payload: Record<string, any> = {}): Promise<any> {
    if (destroyed) return Promise.resolve(undefined);
    const over = asking(type, payload);
    return sent(type, payload).finally(over);
  }
  async function sent(type: string, payload: Record<string, any>): Promise<any> {
    // An archived tab restored from the launcher takes the new-tab page's place (as there).
    const page = type === 'restoreArchive' ? frontPage() : null;
    if (page && payload.replaceTabId == null) payload = { ...payload, replaceTabId: page.id };
    // A request naming a tab carries its address and place (as the in-page
    // host's does): the copy trusts the id only if it's its own.
    if (Number.isInteger(payload.tabId) && !payload.hint) {
      const tab = state?.tabs?.[payload.tabId];
      if (tab) payload = { ...payload, hint: { url: tab.url, index: tab.index, title: tab.title, from: state?.openTabsBy ?? null } };
    }
    try {
      const text = await post('send', { type, payload });
      const res = typeof text === 'string' ? JSON.parse(text) : text;
      if (res?.ok) return res.result;
      if (res && !res.stale) warn(type, res.error);
      failure = res && !res.stale ? { type, error: String(res.error ?? ''), at: Date.now() } : null;
      return undefined;
    } catch (err) {
      const error = String((err as any)?.message ?? err);
      warn(type, error);
      failure = { type, error, at: Date.now() };
      return undefined;
    }
  }

  // Ask, the AIs and a theme's list of changes (ui/ask/messages.ts, ui/theme-edit/messages.ts): only while the app has
  // them, each argument checked, and an answer the page can tell apart, unlike `send`'s, which says why only in the log.
  const imports = new Set<(msg: ImportPush) => void>();
  const askTakers = new Set<(msg: AskPush) => void>();
  // A window can always read its settings changes. Without theme editing, it can turn only those rows.
  const settingChanges = new Set<string>();
  function askArg(name: string, arg: any) {
    if (appWindow && (name === 'theme.changes' && arg?.of === 'settings' || name === 'theme.turn' && Array.isArray(arg?.rows) &&
        arg.rows.length === 1 && settingChanges.has(arg.rows[0]))) return THEME[name](arg);
    const [list, feature] = Object.hasOwn(ASK, name) ? [ASK, 'ask' as const] : [THEME, 'themeChanges' as const];
    return Object.hasOwn(list, name) && can(feature) ? list[name](arg) : null;
  }
  async function ask(name: string, arg?: any): Promise<Answer> {
    const checked = askArg(name, arg);
    if (!checked || destroyed) return { ok: false, code: checked ? 'gone' : 'refused', error: checked ? 'the window is closing' : 'not a request' };
    try {
      const said = await post('send', { type: name, payload: { ...checked, windowId } });
      const answer = answerOf(typeof said === 'string' ? JSON.parse(said) : said);
      if (answer.ok && name === 'theme.changes' && arg?.of === 'settings') {
        settingChanges.clear();
        const changes = (answer.result as any)?.changes;
        if (Array.isArray(changes)) for (const row of changes.slice(0,100)) if (typeof row?.id === 'string') settingChanges.add(row.id);
      }
      return answer;
    } catch (err) {
      return { ok: false, code: 'gone', error: String((err as any)?.message ?? err).slice(0, 300) };
    }
  }

  return {
    platform,
    get windowId() { return windowId; },
    get appWindow() { return appWindow; },
    windowHover: can('windowHover'),
    // A space's picture: served by Margin.app's scheme by its id alone (OverlayWebView.swift `/background/<id>`).
    pictureUrl: (id: string, small?: boolean) => (/^[0-9a-f]{64}$/.test(id) ? `margin-app://app/background/${id}${small ? '?small' : ''}` : null),
    /** The page area is another window's, beside Margin's (Margin's own window hosting): the sidebar alone here. */
    get pageOutside() { return pageOutside; },
    /** The page area is a hosted app's window, under Margin's: no launcher there. */
    get pageHosted() { return pageHosted; },
    get pageSlides() { return pageSlides; },
    /** Margin's own page in the page area (Settings), null: the launcher. Hosting covers it, as it covers the launcher. */
    get marginPage() { return marginPage; },
    /** The hosted window's own minimum width (0: none): the page area is never dragged narrower (behaviors/resize.ts). */
    get pageMinWidth() { return pageMinWidth; },
    get paneMinimums() { return paneMinimums; },
    get paneFloors() { return paneFloors; },
    /** The band above a stacked pane's window (Chrome's and Edge's, Windows), points; 0: Safari's own. */
    get paneBand() { return hostBand; },
    /** Safari's windows have no toolbar (Margin.app took it off): a stacked Safari pane has no band above it. */
    get safariBare() { return hostBare; },
    get appMinimums() { return appMinimums; },
    /** A line in Margin.app's log. */
    note(text: string) { note(text); },
    /**
     * What's typed in the palette, at each change: the engine's suggestions for it (core/session/suggest.rs), in the
     * answer when the app knows them, else pushed (`suggestions`) once the engine answered.
     */
    suggest(query: string) {
      if (destroyed || !appWindow || privateWindow) return;
      const request = ++searchRequest;
      typed = String(query ?? '').slice(0, 400);
      void post('send', { type: 'search.suggest', payload: { query: typed, windowId } }).then((text) => {
        const res = typeof text === 'string' ? JSON.parse(text) : text;
        const r = res?.ok ? res.result : null;
        if (!r || request !== searchRequest) return;
        const engine = engineOf(r.engine);
        // (Known, or nothing to show: in the answer. Asked of the engine: the push brings them; the engine kept meanwhile.)
        const next: SearchSuggestions | null = Array.isArray(r.items)
          ? suggestionsOf({ query: typeof r.query === 'string' ? r.query : typed.trim(), items: r.items, engine })
          : { query: search?.query ?? '', items: search?.items ?? [], engine };
        if (!next || destroyed) return;
        const website = indexedHomepage(typed, r.website);
        if (website) next.website = website;
        if (JSON.stringify(next) === JSON.stringify(search)) return;
        search = next;
        if (state) state = { ...state, search } as typeof state;
        emitPalette();
      }).catch(() => {});
    },
    /**
     * What's typed in the palette, at each change: the core's best pages of Margin's history for it
     * (`history.search`), kept with the ones before that may still match (at most sixteen), the ones new to this
     * answer marked `fresh` (drawn below what's shown: shared/search.ts `held`). A new text clears `fresh` at once.
     */
    searchHistory(query: string) {
      if (destroyed || !appWindow || privateWindow) return;
      const asked = String(query ?? '').slice(0, 100);
      const request = ++historyRequest;
      const setHistory = (next: HistoryAnswer | null) => {
        history = next;
        if (state) state = { ...state, history } as typeof state;
        emitPalette();
      };
      // (Not drawn for it: they're no longer late for the new text, which is drawn already.)
      if (history?.fresh.length) {
        history = { ...history, fresh: [] };
        if (state) state = { ...state, history } as typeof state;
      }
      if (!asked.trim()) return;
      void post('send', { type: 'history.search', payload: { query: asked, windowId } }).then((text) => {
        const res = typeof text === 'string' ? JSON.parse(text) : text;
        const r = res?.ok ? res.result : null;
        if (!r || destroyed || request !== historyRequest) return;
        // ("Keep history" off, the core says: nothing kept here either.)
        if (r.off === true) { if (history) setHistory(null); return; }
        const rows = historyRowsOf(r.rows);
        const had = history?.rows ?? [];
        const before = new Set(had.map((x: HistoryRow) => x.key));
        const now = new Set(rows.map((x) => x.key));
        const kept = [...rows, ...had.filter((x: HistoryRow) => !now.has(x.key))].slice(0, 16);
        const fresh = rows.filter((x) => !before.has(x.key)).map((x) => x.url);
        if (!fresh.length && kept.length === had.length && kept.every((x, i) => x.key === had[i].key)) return;
        setHistory({ query: asked, rows: kept, fresh });
      }).catch(() => {});
    },
    /** A history row's ✕ ("Delete Suggestion"): gone from the rows at once, and its page's visits from Margin's history. */
    forgetHistory(url: string) {
      if (destroyed || !appWindow || typeof url !== 'string' || !url) return;
      if (history) {
        history = { ...history, rows: history.rows.filter((r) => r.url !== url), fresh: history.fresh.filter((u) => u !== url) };
        if (state) state = { ...state, history } as typeof state;
        emit('palette');
      }
      void send('historyDelete', { url });
    },
    /** Settings' Clear History…: the range's visits removed (`today`: since this computer's midnight), the rows kept dropped. */
    clearHistory: (range: 'hour' | 'today' | 'all') => clearHistoryNow(range),
    /**
     * Settings' Preview of a space transition: the window's picture put up (the app's cover, ThemeCover.swift), then taken
     * apart in `style` from the window's middle (the circle from nothing), nothing changed under it; the cover gone at
     * its end. False: no cover now (its window not on screen) or none here.
     */
    async previewTransition(style: string) {
      if (destroyed || !can('spaceTransitions')) return false;
      const up = await post('cover', { step: 'show' }).catch(() => false);
      if (up !== true) return false;
      try {
        const w = window.innerWidth, h = window.innerHeight;
        await post('cover', { step: 'warm' }).catch(() => {});
        return await post('cover', { step: 'reveal', x: w / 2, y: h / 2, r0: 0, r1: Math.ceil(Math.hypot(w, h) / 2) + 2, ms: 560, style }).then((done) => done === true, () => false);
      } finally {
        void post('cover', { step: 'end' }).catch(() => {});
      }
    },
    /**
     * A row picked in the palette (`key`: what it's learned by) for what was typed: told to the core, which learns it
     * (library/learned.rs, `palettePicked`) and keeps it on this Mac only. Nothing typed: nothing to learn.
     */
    picked(query: string, key: string) {
      if (destroyed || !appWindow) return;
      // (Longer than the core learns, library/learned.rs QUERY_MAX: not sent.)
      const typed = String(query ?? '').trim();
      if (!typed || typed.length > 64 || typeof key !== 'string' || !key || key.length > 120) return;
      void send('palettePicked', { query: typed, key });
    },
    get paneLoading() { return paneLoading; },
    get panesCover() { return panesCover; },
    get keysHeld() { return keysHeld; },
    get panesUnopened() { return unopened.ids; },
    get paneWhys() { return unopened.whys; },
    get paneOpens() { return paneOpens; },
    get hostChrome() { return withStrip(); },
    get hostedFrames() { return hostedFrames; },
    setHostedFrames(list: HostedWindowFrame[]) {
      if (!appWindow) return;
      if (hostedFrames && JSON.stringify(list) === JSON.stringify(hostedFrames)) return;
      hostedFrames = list.map((f) => ({ role: f.role, box: { ...f.box } }));
      emit();
    },
    /** The page card's state (Margin's own window; undefined over a browser: its page is always there). */
    get pageState() { return appWindow ? pageState : undefined; },
    get pageOpening() { return pageOpening; },
    get pageOpeningBundleId() { return pageOpeningBundleId; },
    get pageStarting() { return pageStarting; },
    get pageStuck() { return pageStarting ? pageStuck : null; },
    get pageSlow() { return pageSlow; },
    get pageRestorable() { return pageRestorable; },
    get pageWhy() { return pageWhy; },
    outsideActivates: appWindow && hello?.outsideActivates === true,
    // (A split's panes are tiles in Margin's Space: a cut one's rest across past its pane's end, `behaviors/split.ts` `edgeOf`.)
    paneTiles: appWindow && hello?.paneTiles === true,
    get pagePicture() { return pageState === 'elsewhere' ? pagePicture : null; },
    /** The quiet loader's fills (Margin's own window; null: none). */
    get pageQuiet() { return appWindow ? pageQuiet : null; },
    toolbarTints,
    pageHistory,
    /**
     * The sidebar kept docked whatever its setting: only beside another app's window (`pageOutside`: Margin's window is
     * the sidebar alone then). An app's window in the page area (`pageHosted`) leaves it as the person keeps it: hidden,
     * it comes out over that window from the left edge (Margin's window is in front of it), and its page area is the
     * frame's (2026-11-20).
     */
    get sidebarDocked() { return pageOutside; },
    // The overlay stays on screen through a switch (ui/runtime.ts: the highlight waits for the state).
    staysOnScreen: true,
    // Not on screen as it first draws: its launcher takes the focus only when the app says (the `shown` push's `focus`).
    focusLauncherAtMount: false,
    get tabId() { return frontPage()?.id ?? null; },
    get mode() { return (mode as 'fullscreen' | 'windowed'); },
    get focused() { return focused; },
    // Margin's start page (#launcher, #settings) chooses a new tab; a new-tab page opens it there.
    get inNewTab() { const p = frontPage(); return !!p && !/#(launcher|settings)\b/.test(p.url); },
    // Margin's own window with nothing hosted beside it: its page area is the launcher (never a see-through hole). Not
    // while it draws a card for an item (`minimized`, `elsewhere`, `outside`), which comes with nothing hosted: the
    // launcher drew over that card in every theme (found on the PC, 2026-12-03).
    get launcher() { return appWindow ? !pageOutside && !pageHosted && pageState !== 'minimized' && pageState !== 'elsewhere' && pageState !== 'outside' && pageState !== 'failed' : !!frontPage(); },
    // Its Settings asked for: Margin's window's Settings tab (margin://settings) in its page area; over a browser, the
    // new-tab page's #settings (a Settings button elsewhere).
    get briefAsked() { return marginPage === 'brief' && !pageOutside && !pageHosted; },
    /** The theme store in its page area (margin://themes, ui/theme-store/). */
    get startAsked() { return marginPage === 'start' && !pageOutside && !pageHosted; },
    get themesAsked() { return marginPage === 'themes' && !pageOutside && !pageHosted; },
    get settingsAsked() { return appWindow ? marginPage === 'settings' && !pageOutside && !pageHosted : !!frontPage()?.url.includes('#settings'); },
    get pageTabId() { return frontPage()?.id ?? null; },
    // The window's tab in front, Margin's new-tab page or not.
    get frontTabId() {
      const own = ownWindow();
      const id = (privateWindow ? null : own?.activeTabId) ?? Object.values((state?.tabs ?? {}) as Record<string, { id: number, windowId: number, active?: boolean } | null>).find((t) => t?.windowId === windowId && t?.active)?.id;
      return Number.isInteger(id) ? id : null;
    },
    get loading() { return [...loading]; },
    // Why the last request failed, if it failed in the last 2 s (taken once).
    get feedbackDevice() { return device; },
    get systemDark() { return systemDark; },
    takeFailure() {
      const f = failure;
      failure = null;
      return f && Date.now() - f.at < 2000 ? { type: f.type, error: f.error } : null;
    },
    getState: () => state,
    onState(cb: (state: any, only?: 'palette') => void) { listeners.add(cb); return () => listeners.delete(cb); },
    send,
    ask,
    onImport(take: (msg: ImportPush) => void) { imports.add(take); return () => { imports.delete(take); }; },
    onAsk(take: (msg: AskPush) => void) { askTakers.add(take); return () => { askTakers.delete(take); }; },
    /** The page's own layout reports held (on) or not (off): only a report `{ motion: true }` is said meanwhile. */
    holdLayout(on: boolean) { layoutHeld = on; },
    get layoutHeld() { return layoutHeld; },
    /** The window kept in the light or dark it's in until all who asked let go (`by`: a space of another theme coming in,
     *  ui/next-space.ts; the space shown given another theme, host/overlay.ts): whether this app can. It lets go by itself
     *  after a while (MarginWindowController.swift `pageHoldsAppearance`). */
    holdAppearance(on: boolean, by: 'space' | 'theme' = 'space') {
      if (destroyed || !can('spaceTransitions')) return false;
      if (on) turnsHeld.add(by); else turnsHeld.delete(by);
      if (on || !turnsHeld.size) void post('appearance', { hold: on }).catch(() => {});
      return true;
    },
    reportLayout(geometry: Geometry, { motion = false }: { motion?: boolean } = {}) {
      if (layoutHeld && !motion) return;
      // Twice for one change (the runtime's own frame, and the page's measure after it): once. Its mode and whether it
      // was measured with the sidebar alone count too (seen 2026-11-15: the window's full-screen layout, at the size
      // the windowed one was already measured at, never reached the app).
      // What the theme draws around the page's corners (`fills`: the page's own measure adds them,
      // app/shared/host/overlay.ts measureNow) stays as last said when a report doesn't say it (the runtime's own
      // frame measures the box only: a width being dragged reports from there, and the ground under the page area
      // would lose its colour until the next measure).
      // (Its loader's colour, `under`, the same.)
      const kept = {
        ...(appWindow && geometry.fills === undefined && layout?.fills ? { fills: layout.fills } : {}),
        ...(appWindow && geometry.under === undefined && layout?.under ? { under: layout.under } : {}),
      };
      // (Whether it was measured hosting, too: the app places a hosted window only by a layout its page drew for hosting,
      // never the launcher's from before, whose sidebar is always docked: 2026-11-20, a hidden sidebar's page area.)
      const next = { ...geometry, ...kept, mode: geometry.mode ?? mode, pageOutside, pageHosted: geometry.pageHosted ?? pageHosted };
      if (layout && layoutKey(layout) === layoutKey(next)) return;
      const before = layout;
      layout = next;
      const edge = (g: Geometry) => Math.max(g.insets.left, g.insets.right);
      covering = !!(sliding && !motion && before && pageHosted && pageSlides && !pageOutside && pageState === 'shown'
        && before.mode === next.mode && pageTranslation(before, next) !== null
        && (edge(next) > edge(before) || (covering && edge(next) === edge(before))));
      // Cover before the native window shrinks. Expansion can start now:
      // the opening follows its confirmed bounds on the way back.
      if (resizing && !motion && before && pageHosted && pageSlides && !pageOutside && pageState === 'shown'
          && !before.panes && !next.panes && before.mode === next.mode
          && before.container.width === next.container.width && before.container.height === next.container.height
          && before.insets.top === next.insets.top && before.insets.bottom === next.insets.bottom) {
        const left = next.insets.left - before.insets.left;
        covering = (left > 0 && next.insets.right === before.insets.right)
          || (next.insets.right > before.insets.right && left === 0);
      }
      const body = layoutText ? { json: JSON.stringify(next) } : { geometry: next };
      void post('layout', covering ? { ...body, afterPaint: true } : body).catch(() => {});
    },
    get layout() { return layout; },
    get windows() { return windows; },
    /** Margin.app's index of imported themes. */
    get userThemes() { return (platform.features as any).userThemes; },
    shareCSS: can('themeStore') ? async (id: string) => {
      if (!USER_THEME_ID.test(id)) return;
      const css = await send('theme.shareCSS', { id });
      return typeof css === 'string' ? css : undefined;
    } : undefined,
    themePackage: can('themeStore') ? async (id: string) => {
      if (!USER_THEME_ID.test(id)) return;
      const kept = await send('theme.package', { id });
      return typeof kept === 'string' && kept ? kept : undefined;
    } : undefined,
    get themeStore() { return (platform.features as any).themeStore; },
    perform(name: string, arg: any) {
      if (name.startsWith('import.') || name.startsWith('start.')) {
        if (!appWindow || !can('importing') || (name.startsWith('start.') && !can('firstStart'))) return false;
        const clean = importRequest(name, arg);
        if (!clean) return false;
        void post('perform', { name, arg: clean }).catch(() => {
          for (const take of imports) take({ step: 'failed', from: String(clean.from ?? ''), why: 'broken' });
        });
        return true;
      }
      switch (name) {
        case 'navigate': {
          // An address chosen in the launcher or palette over Margin's new-tab page: opened in that tab.
          const page = frontPage();
          if (!page || typeof arg?.url !== 'string') return false;
          void send('openHere', { tabId: page.id, url: arg.url });
          return true;
        }
        case 'window.close':
        case 'window.minimize':
          if (!appWindow) return false;
          void post('perform', { name, arg: null }).catch(() => {});
          return true;
        case 'window.fullscreen':
          void post('perform', { name, arg: arg ?? null }).catch(() => {});
          return true;
        case 'tabSelection':
          if (!appWindow || typeof arg?.active !== 'boolean') return false;
          void post('tabSelection', { active: arg.active }).catch(() => {});
          return true;
        case 'copyUrl':
          if (typeof arg?.url !== 'string' || !arg.url) return false;
          void post('perform', { name, arg: { url: arg.url } }).catch(() => {});
          return true;
        // The preview card and Quick Tab (ui/behaviors/card.ts; app/platforms/macos/shell/HostedPeek.swift): only
        // Margin's own window has one. Close, back, forward and reload say nothing more; Expand its space; Quick Tab's field its
        // address or search (`peek.go`), and that it's open (`peek.littleArc`: ⌘W and Esc are the card's then). These
        // `peek.*` names are the app's (Margin.app's perform), not the theme's `preview.*` actions: kept.
        case 'peek.close':
        case 'peek.back':
        case 'peek.forward':
        case 'peek.reload':
        // (The card grew out of its link: its window may be put in place now.)
        case 'peek.grown':
          if (!appWindow) return false;
          void post('perform', { name, arg: {} }).catch(() => {});
          return true;
        case 'peek.expand':
        case 'peek.littleArc':
          if (!appWindow) return false;
          void post('perform', { name, arg: { spaceId: typeof arg?.spaceId === 'string' ? arg.spaceId : null } }).catch(() => {});
          return true;
        // Picture in picture for the item shown (the command bar's; margin-core session/pip.rs): Margin's own window only.
        // Its own buttons are its panel's page's (app/shared/host/pip.ts), never this one's.
        case 'pip.open':
          if (!appWindow) return false;
          void post('perform', { name, arg: {} }).catch(() => {});
          return true;
        case 'peek.go': {
          if (!appWindow) return false;
          const url = typeof arg?.url === 'string' && /^https?:\/\//i.test(arg.url) && arg.url.length <= 2048 ? arg.url : null;
          const query = typeof arg?.query === 'string' && arg.query.trim() ? arg.query.trim().slice(0, 1000) : null;
          if (!url && !query) return false;
          void post('perform', { name, arg: { ...(url ? { url } : { query }), spaceId: typeof arg?.spaceId === 'string' ? arg.spaceId : null } }).catch(() => {});
          return true;
        }
        // Themes (app/platforms/macos/shell/ShellThemes.swift): the file picker; a checked theme kept; one removed.
        // Load Unpacked (docs/THEME-STORE.md §1): the folder picker; a linked theme's folder followed no more. A save
        // says whether it links the folder just picked (`linked`) or stores a linked folder's theme again (`link`).
        case 'theme.import':
        case 'theme.link':
          void post('perform', { name, arg: null }).catch(() => {});
          return true;
        case 'theme.unlink':
          if (typeof arg?.id !== 'string' || !USER_THEME_ID.test(arg.id)) return false;
          void post('perform', { name, arg: { id: arg.id } }).catch(() => {});
          return true;
        case 'theme.save': {
          if (!arg?.value || typeof arg.value !== 'object') return false;
          const link = typeof arg.link === 'string' && USER_THEME_ID.test(arg.link) ? arg.link : null;
          // (`store`: a theme from the theme store, installed as the version and package the app downloaded. `space`: the
          // space it's for (the theme store's), which alone uses it then; none: Margin's own settings' theme.)
          const space = appWindow && !link && typeof arg.space === 'string' && arg.space.length <= 64 ? arg.space : null;
          void post('perform', { name, arg: { value: arg.value, ...(space ? { space } : {}), ...(link ? { link } : arg.linked === true ? { linked: true } : arg.store === true ? { store: true } : {}) } }).catch(() => {});
          return true;
        }
        // The theme store (ShellThemes.swift, ShellThemeStore.swift): its list; a theme tried (downloaded and previewed),
        // reported, one of the person's shared, or one saved as a file. Only a theme's id ever goes: where its package is and its SHA-256 are
        // the store's list's, which the app checked.
        case 'theme.store.open':
          if (!appWindow) return false;
          void post('perform', { name, arg: null }).catch(() => {});
          return true;
        case 'theme.store.try':
        case 'theme.share':
        case 'theme.export':
          if (!appWindow || typeof arg?.id !== 'string' || !USER_THEME_ID.test(arg.id)) return false;
          void post('perform', { name, arg: { id: arg.id } }).catch(() => {});
          return true;
        // Settings › Smart Intelligence (ShellBrief.swift): a tier's AI chosen, a model, port or key asked for in the app's own prompt,
        // a key removed, a tier tested. Only ids go: a key is typed in the app's prompt, never here.
        case 'brief.open':
        case 'brief.page':
        case 'brief.activity':
        case 'brief.morning':
        case 'brief.calendar':
        case 'brief.digest':
        case 'brief.source':
        case 'brief.preview':
        case 'brief.ai.open':
        case 'brief.ai.set':
        case 'brief.ai.ask':
        case 'brief.ai.forget':
        case 'brief.ai.test': {
          const checked = (platform.features as any).briefAi ? briefArg(name, arg) : null;
          if (!checked) return false;
          void post('perform', { name, arg: checked }).catch(() => {
            if (name === 'brief.calendar') onMessage({ type: 'briefCalendar', ...checked, calendar: { status: 'unavailable' } });
            if (name === 'brief.page' || name === 'brief.morning') onMessage({ type: 'briefPage', ...checked, error: true });
            if (name === 'brief.source') onMessage({ type: 'briefSourceFailed', ...checked });
            if (name === 'brief.preview' || name === 'brief.digest') onMessage({ type: 'briefPreview', ...checked, mode: 'error' });
          });
          return true;
        }
        // The start screen's choices while Margin's start is held up (HostedSession.swift startupRetry, startupSkip).
        case 'startup.retry':
        case 'startup.skip':
          if (!appWindow || !pageStarting) return false;
          void post('perform', { name }).catch(() => {});
          return true;
        // The minimized card's Show it here (margin-core session/minimized.rs): only while it's up and its window can be
        // brought back.
        case 'minimized.restore':
          if (!appWindow || pageState !== 'minimized' || !pageRestorable) return false;
          void post('perform', { name }).catch(() => {});
          return true;
        // The outside card's Open in Margin (margin-core session/outside.rs): only while it's up.
        case 'outside.take':
          if (!appWindow || pageState !== 'outside') return false;
          void post('perform', { name }).catch(() => {});
          return true;
        // The card of an item that couldn't be shown (margin-core session/failed.rs): asked for again; or what macOS has in
        // the way, opened (CardFixes.swift), also from a pane's box.
        case 'failed.retry':
          if (!appWindow || pageState !== 'failed') return false;
          void post('perform', { name }).catch(() => {});
          return true;
        case 'failed.fix':
          if (!appWindow || !['accessibility', 'protection', 'off', 'privateLimited'].includes(arg?.why)) return false;
          void post('perform', { name, arg: { why: arg.why } }).catch(() => {});
          return true;
        // A private window's card (page-card.ts, margin-core session/private.rs): its row taken away again, or one opened in its
        // browser as it is, outside Margin.
        case 'private.dismiss':
        case 'private.outside':
          if (!appWindow || pageState !== 'failed') return false;
          void post('send', { type: name, payload: { windowId } }).catch(() => {});
          return true;
        // Settings › Browser's buttons (settings-form.ts BROWSER_NEEDS; app/engines/chromium/mac/ChromiumSetup.swift) and the
        // page's cards': a browser's host file written again, its Extensions page opened, or one open outside Margin quit or shown.
        case 'settings.login':
        case 'settings.about':
          if (!appWindow) return false;
          void post('perform', { name, arg: {} }).catch(() => {});
          return true;
        // Margin's own updates (ui/updates.ts): looked for, downloaded, Margin restarted for one or moved to Applications.
        case 'updates':
          if (!appWindow || !(platform.features as any).updates || !UPDATE_ACTS.includes(arg?.do)) return false;
          void post('perform', { name, arg: { do: arg.do } }).catch(() => {});
          return true;
        // An error in one of this page's own scripts: where (app/shared/host/script-errors.ts).
        case 'scriptError':
          if (!appWindow || !(platform.features as any).errorReports || typeof arg?.at !== 'string') return false;
          void post('perform', { name, arg: { at: arg.at } }).catch(() => {});
          return true;
        case 'browser.fix':
          if (!appWindow || typeof arg?.browser !== 'string' || !/^[a-z]{2,12}$/.test(arg.browser) || !['register', 'extensions', 'quit', 'show', 'access', 'desktop', 'get', 'settings', 'check', 'replace', 'cancel', 'move', 'compact', 'newTabs'].includes(arg?.action)) return false;
          void post('perform', { name, arg: { browser: arg.browser, action: arg.action } }).catch(() => {});
          return true;
                // An installed app picked in the palette (app/platforms/macos/shell/ShellApps.swift): opened in the page area.
        case 'app.open':
          if (!isBundleId(arg?.bundleId)) return false;
          void post('perform', { name, arg: { bundleId: arg.bundleId } }).catch(() => {});
          return true;
        case 'notice':
          // The runtime closed it; the overlay's notices tell the copy what was chosen.
          onNotice(arg ?? {});
          return true;
        // The sidebar's width being dragged, or let go (behaviors/resize.ts): Margin's own window holds a hosted
        // window's placing until it's over (app/platforms/macos/shell/HostedSession.swift sidebarResizing).
        case 'sidebar.resizing':
        // A split's divider dragged: its panes' windows follow it the same way.
        case 'split.resizing': {
          if (!appWindow || typeof arg?.on !== 'boolean') return false;
          covering = false;
          const sidebar = name === 'sidebar.resizing' && arg.on && can('liveResize');
          sliding = sidebar && arg.slide === true;
          resizing = sidebar && !sliding && !arg.keep;
          // (The largest page area of a theme switch's moving card, overlay.ts movingSwap.)
          const keep = arg.on && arg.keep && Number.isFinite(arg.keep.width) && Number.isFinite(arg.keep.height) && arg.keep.width > 0 && arg.keep.height > 0
            ? { width: arg.keep.width, height: arg.keep.height } : null;
          void post('perform', { name, arg: keep ? { on: arg.on, keep } : { on: arg.on } }).catch(() => {});
          return true;
        }
        // A shortcut field in Settings records: the app's own keys wait (behaviors/settings.ts).
        case 'keys.recording':
          if (typeof arg?.on !== 'boolean') return false;
          void post('perform', { name, arg: { on: arg.on } }).catch(() => {});
          return true;
        // A space swipe's detent (behaviors/swipe.ts): the trackpad's alignment tick; Edit
        // Theme Color's detents too, and its texture a level's change (ui/picker/feedback.ts).
        case 'haptic.alignment':
        case 'haptic.level':
          if (!appWindow) return false;
          void post('perform', { name }).catch(() => {});
          return true;
        case 'prompt': {
          // The runtime closes it. Settings' Remove asked first (ui/settings-form.ts removePrompt): removed only on Remove.
          const m = /^remove-theme:([a-z0-9][a-z0-9-]{0,40})$/.exec(String(arg?.id ?? ''));
          if (m && arg?.action === 'remove') {
            const remove = { id: m[1] }, over = asking('theme.remove', remove);
            void post('perform', { name: 'theme.remove', arg: remove }).then(over, over);
          }
          // Report “Name”… (its reason) and Share “Name”… (ui/settings-form.ts storePrompt): sent only on a reason, or Share.
          const report = /^report-theme:([a-z0-9][a-z0-9-]{0,40})$/.exec(String(arg?.id ?? ''));
          if (report && appWindow && REPORT_REASONS.some((r) => r.id === arg?.action)) {
            onMessage({ type: 'themeStoreBusy', key: `storeReport:${report[1]}`, text: 'Reporting it…' });
            void post('perform', { name: 'theme.store.report', arg: { id: report[1], reason: arg.action } }).catch(() => {});
          }
          // Remove your … key (ui/brief-settings.ts forgetKeyPrompt): gone from the Keychain only on Remove.
          const forget = /^forget-key:([a-z][a-z-]{1,19})$/.exec(String(arg?.id ?? ''));
          if (forget && appWindow && arg?.action === 'remove') void post('perform', { name: 'brief.ai.forget', arg: { backend: forget[1] } }).catch(() => {});
          // Clear history… (ui/settings-form.ts clearHistoryPrompt): the range chosen cleared; its line under the button.
          if (arg?.id === CLEAR_HISTORY_PROMPT && appWindow && HISTORY_RANGES.includes(arg?.action)) {
            onMessage({ type: 'settingsStatus', key: 'clearHistory', text: 'Clearing…' });
            void clearHistoryNow(arg.action).then((n) => onMessage({ type: 'settingsStatus', key: 'clearHistory', text: clearedText(n), error: n === undefined }));
          }
          const share = /^share-theme:([a-z0-9][a-z0-9-]{0,40})$/.exec(String(arg?.id ?? ''));
          if (share && appWindow && arg?.action === 'share') {
            onMessage({ type: 'themeStoreBusy', key: `themeShare:${share[1]}`, text: 'Sharing it…' });
            void post('perform', { name: 'theme.share', arg: { id: share[1] } }).catch(() => {});
          }
          return true;
        }
        default:
          // Ask's, the AIs' and a theme's list of changes: asked as `ask` does, their answer left.
          if (Object.hasOwn(ASK, name) || Object.hasOwn(THEME, name)) {
            if (!askArg(name, arg)) return false;
            void ask(name, arg);
            return true;
          }
          return false; // history goes to the copy (goBack, goForward, reload); the window's other buttons are Phase 4's
      }
    },
    /** A push's number taken (`seq`): said back once its frame is on its way (the overlay's for the ones it takes itself). */
    drawnAfter,
    /** Several of the app's pushes for one change (its `together`, host/overlay.ts), taken in `take` and drawn once. */
    together(take: () => void) {
      if (held) return take();
      held = { due: false };
      let due = false;
      try { take(); } finally { due = held.due; held = null; }
      if (due) emit();
    },
    /** What the app passes on (app/platforms/macos/shell/MarginWindowController.swift push). */
    receive(msg: any) {
      if (destroyed || !msg || typeof msg !== 'object') return;
      // (Taken now: its drawing below is in this task, and the frames come after it.)
      if (msg.seq !== undefined) drawnAfter(msg.seq);
      switch (msg.type) {
        case 'pointerKind':
          device = deviceOf(msg);
          return;
        // A piece of a talk, or the AIs there are: the panel's own, nothing else drawn for it.
        case 'ask':
        case 'ask.sent':
        case 'ai': {
          const said = askPush(msg);
          if (said) for (const take of [...askTakers]) take(said);
          return;
        }
        case 'systemAppearance': {
          const dark = typeof msg.dark === 'boolean' ? msg.dark : null;
          if (dark === systemDark) return;
          systemDark = dark;
          return emit();
        }
        case 'state': {
          // (No `favicons` in it: the ones it has, which didn't change.)
          const icons = raw?.favicons;
          raw = msg.state && typeof msg.state === 'object' ? msg.state : null;
          if (raw && icons && !('favicons' in raw)) raw.favicons = icons;
          takeMade();
          if (Array.isArray(msg.windows)) { windows = msg.windows; focused = inFrontNow(); }
          rebuild();
          return emit();
        }
        case 'changes':
          if (!raw) return;
          raw = applyChanges(raw, msg.changes, msg.favicons);
          takeMade();
          rebuild();
          return emit();
        case 'apps':
          apps = appsOf(msg.apps);
          rebuild();
          return emit();
        case 'suggestions': {
          if (privateWindow) return;
          const next = suggestionsOf(msg);
          if (!next || next.query.toLowerCase() !== typed.trim().toLowerCase()) return;
          // A network push can update search words only. Keep the local hit.
          if (search?.website) next.website = search.website;
          if (JSON.stringify(next) === JSON.stringify(search)) return;
          search = next;
          if (state) state = { ...state, search } as typeof state;
          return emitPalette();
        }
        case 'pageOutside': {
          const next = appWindow && msg.on === true;
          if (next === pageOutside) return;
          pageOutside = next;
          return emit();
        }
        case 'pageHosted': {
          const next = appWindow && msg.on === true;
          if (next === pageHosted) return;
          pageHosted = next;
          return emit();
        }
        case 'pageSlides': {
          const next = appWindow && msg.on === true;
          if (next === pageSlides) return;
          pageSlides = next;
          return emit();
        }
        case 'import':
          if (appWindow && can('importing')) for (const take of imports) take(msg);
          return;
        case 'marginPage': {
          const next = marginPageOf(msg.page);
          if (next === marginPage) return;
          marginPage = next;
          // The session names Settings before returning the page area, and clears it after hosting resumes.
          // While covered, only remember the name. The hosting change draws the page and toolbar together.
          if (pageHosted || pageOutside) return;
          return emit();
        }
        case 'pageMin':
          // (Read by the drag itself, at each move: nothing to draw.)
          pageMinWidth = minOf(msg.width);
          return;
        case 'paneMin': {
          // A split's panes' windows' minimums (docs/PEEK-SPLIT.md §4: the arrow that opens a pane to fit its app) and
          // floors (§4c: no pane laid out below its own).
          const next = paneMinOf(msg.items), floors = paneMinOf(msg.items, 8, true);
          if (JSON.stringify(next) === JSON.stringify(paneMinimums) && JSON.stringify(floors) === JSON.stringify(paneFloors)) return;
          paneMinimums = next;
          paneFloors = floors;
          return emit();
        }
        case 'appMin': {
          const next = paneMinOf(msg.apps, 64);
          if (JSON.stringify(next) === JSON.stringify(appMinimums)) return;
          appMinimums = next;
          return emit();
        }
        case 'paneLoading': {
          const next = paneLoadingOf(msg.pane);
          if (JSON.stringify(next) === JSON.stringify(paneLoading)) return;
          paneLoading = next;
          return emit();
        }
        case 'panesCover': {
          const next = panesCoverOf(msg.panes);
          if (JSON.stringify(next) === JSON.stringify(panesCover)) return;
          panesCover = next;
          return emit();
        }
        case 'keysHeld': {
          const next = keysHeldOf(msg.held);
          if (JSON.stringify(next) === JSON.stringify(keysHeld)) return;
          keysHeld = next;
          return emit();
        }
        case 'hostBand': {
          const next = appWindow ? (pt(msg.height, 200) ?? 0) : 0;
          if (next === hostBand) return;
          hostBand = next;
          return emit();
        }
        case 'hostBare': {
          const next = appWindow && msg.on === true;
          if (next === hostBare) return;
          hostBare = next;
          return emit();
        }
        case 'hostStrip': {
          const next = pt(msg.height, 120) ?? 0;
          if (next === hostStrip) return;
          hostStrip = next;
          return emit();
        }
        case 'paneUnopened': {
          const next = panesUnopenedOf(msg.items);
          if (JSON.stringify(next) === JSON.stringify(unopened)) return;
          unopened = next;
          return emit();
        }
        case 'paneOpens': {
          // A pane whose window has its browser's toolbar in it, for as long as that: it opens to fit by itself.
          const [k, need] = Object.entries(paneMinOf(msg.items, 1))[0] ?? [];
          const next = k && need ? { item: k, need } : null;
          if (JSON.stringify(next) === JSON.stringify(paneOpens)) return;
          paneOpens = next;
          return emit();
        }
        case 'pageState': {
          if (!appWindow) return;
          const next = pageStateOf(msg.state);
          const name = named(next) ? nameOf(msg.label) : null;
          const bundleId = named(next) && isBundleId(msg.bundleId) ? msg.bundleId : null;
          const starting = next === 'loading' && msg.starting === true;
          const stuck = starting ? stuckOf(msg.stuck) : null;
          const slow = next === 'loading' && !starting && msg.slow === true;
          const restorable = next === 'minimized' && msg.restorable === true;
          const why = whyOf(next, msg.why);
          if (next === pageState && name === pageOpening && bundleId === pageOpeningBundleId && starting === pageStarting && stuck === pageStuck && slow === pageSlow && restorable === pageRestorable && why === pageWhy) return;
          pageWhy = why;
          pageRestorable = restorable;
          pageStuck = stuck;
          pageSlow = slow;
          pageState = next;
          pageOpening = name;
          pageOpeningBundleId = bundleId;
          pageStarting = starting;
          return emit();
        }
        case 'toolbarTint':
          if (appWindow) toolbarTints.receive(msg);
          return;
        case 'pageHistory':
          if (appWindow) pageHistory.receive(msg);
          return;
        case 'pageQuiet': {
          if (!appWindow) return;
          const next = pageQuietOf(msg);
          if (JSON.stringify(next) === JSON.stringify(pageQuiet)) return;
          pageQuiet = next;
          // (Drawn only while it's loading: a fill told before its loader comes waits for the state's own push.)
          return pageState === 'loading' ? emit() : undefined;
        }
        case 'pagePicture': {
          if (!appWindow) return;
          const next = pictureOf(msg.data);
          if (next === pagePicture) return;
          pagePicture = next;
          return pageState === 'elsewhere' ? emit() : undefined;
        }
        case 'profiles': {
          // The profiles' names (MarginWindowController.tellProfiles, M2.10): a space's tooltip shows its profile's
// (ui/view-model.ts). `{ names: { browser: { id: name } }, fallback: { browser: id } }`.
          const p = msg.profiles;
          if (!p || typeof p !== 'object' || !p.names || typeof p.names !== 'object') return;
          (platform.features as any).profileNames = { names: p.names, fallback: p.fallback && typeof p.fallback === 'object' ? p.fallback : {} };
          rebuild();
          return emit();
        }
        case 'themes':
          // Margin.app's index of imported themes changed (Settings lists them).
          if (!Array.isArray(msg.list)) return;
          onMessage(msg); // (the overlay's first: one it keeps read that was saved again goes, while the list is still the one before)
          (platform.features as any).userThemes = msg.list;
          rebuild();
          return emit();
        case 'themeStore': {
          // The theme store as its page shows it (ShellThemes.swift `theme.store.open`): its themes, each with
          // what it is to this install; or why there are none. The overlay hears it too (Refresh's line).
          if (!appWindow || !['ready', 'closed', 'error'].includes(msg.state)) return;
          (platform.features as any).themeStore = {
            state: msg.state,
            rows: Array.isArray(msg.rows) ? msg.rows.slice(0, 500) : [],
            message: typeof msg.message === 'string' ? msg.message.slice(0, 300) : '',
          };
          rebuild();
          emit();
          return onMessage(msg);
        }
        case 'briefAi':
          // Settings › Smart Intelligence as Margin.app says it (ShellBrief.swift): its AIs, each tier's choice, which keys it keeps.
          if (!(platform.features as any).briefAi) return;
          (platform.features as any).briefAi = briefState(msg);
          rebuild();
          return emit();
        case 'windows': {
          if (!Array.isArray(msg.list)) return;
          const page = pageKey();
          windows = msg.list;
          const own = ownWindow();
          const before = mode, was = focused;
          if (own) mode = modeOf(own);
          focused = inFrontNow();
          if (mode !== before || focused !== was || pageKey() !== page) emit();
          return;
        }
        case 'push':
          // The window's tabs loading (background/page-loads.ts): each one's row and the tab in front.
          if (msg.msg?.type === 'loading') {
            const next = new Set<number>((Array.isArray(msg.msg.tabIds) ? msg.msg.tabIds : []).filter((id: unknown): id is number => Number.isInteger(id)));
            if (next.size === loading.size && [...next].every((id) => loading.has(id))) return;
            loading = next;
            rebuild();
            return emit();
          }
          return onMessage(msg);
        default:
          return onMessage(msg);
      }
    },
    destroy() {
      destroyed = true;
      listeners.clear();
    },
  };
}
