// Split View's panes in Margin's own window (docs/PEEK-SPLIT.md §4; a tree since docs/FLEX-SPLIT.md step 3): while the
// item in front is a pane of a split and a hosted window is in the page area (Margin.app's `pageHosted`), Margin puts
// the split's boxes in the page's place. `<m-page m-split="row|column" m-split-id>` is the split's root; each node of
// its tree inside it is an `<m-split-group m-split="row|column" m-path>` (rows inside columns inside rows: `m-path` its
// kids' indexes from the root, dotted); each pane is an `<m-pane m-pane-id m-index [m-focused]>` (its index among all
// the panes, in order), each flexed by its node's ratios, with an `<m-divider m-index m-path m-axis>` between each two
// kids of a node. They're Margin's own elements (a theme can't write them: ui/sanitize.ts), never drawn by the
// renderer's template; a theme styles them (the gap, the divider and its hover and drag, the focused pane's ring) by
// its CSS. The view measures each pane with the page (ui/render.ts View.measure: `split`, `panes`), and Margin.app
// places each pane's window at its box (HostedSession.swift).
//
// - A pane is never laid out below its least size, Margin's core's (its `PANE_LEAST`, the state's `splitLimits`:
//   ui/picks.ts; Arc's 220 pt, `minimumPaneWidth` in Arc 1.174.0's split view, also its least height stacked); a node no
//   smaller than what's in it needs (`treeMin`): its box's `min-width` (in a row) or `min-height` (in a column). A page
//   area without room for that (a split made in a larger window): each its share of what there is (`floorCss`). Its window
//   may need more: Margin.app shows it cut, its window at its own minimum, the rest hidden (docs/PEEK-SPLIT.md §4b).
// - A divider dragged: the two kids of its node beside it change size with the pointer, at most once a frame, each
//   stopping at its least; within SNAP (14 pt) of an even split of the two, they're even (Arc's), with Margin's
//   alignment haptic as it snaps when the drag is slow (Arc's: 120 pt/s at most); the runtime measures every frame.
//   The panes' windows follow it live (docs/WINDOWED-HOSTING.md); let go, `split.resize`
//   saves that node's ratios (its `path`). Double-click: equal sizes. Focused (Tab), ←/→ (↑/↓ in a column) move it 2%
//   (⇧: 10%), Home/End to its ends, Enter makes them equal; each saved.
// - Nothing per frame but a drag's own frames; nothing at all while no split is shown (no listener does any work).
// - In a column, the gap above a pane hosted in a Safari window (a web item's) at the top of the kid below it is a band
//   at least SAFARI_TOOLBAR tall (`<m-divider m-band>`, the pane's name in its `<m-band-title>`): Safari's full-screen
//   toolbar window rests just above its window, and is drawn whenever its window was raised after the pane above (the
//   focused pane is raised last); in the band it rests under Margin's opaque ground, never in the hole of the pane
//   above. That toolbar window is never moved or parked (it broke Safari's full screen: DECISIONS.md). At the page's
//   top, the toolbars rest under Margin's top frame, as one window's does: no band. On Windows a web pane is a Chrome or
//   Edge window whose own top band (its title and address bar) lies above its page under Margin's window: the band is
//   as tall as Margin.app says that band is (`hostBand`, the host's `paneBand`), not Safari's 52, and Margin's core lays
//   a stacked split out only once the gap the page drew is that tall (margin-core session/layout.rs `band_short`).
//   Once Margin.app has taken Safari's toolbar off its windows (`hostBare`, the host's `safariBare`: SafariBare.swift),
//   there's no toolbar to rest there: a Safari pane is spaced as an app's, the gap alone, no band and no title.
// - Margin's bar over the page (`window.toolbar`: ui/toolbar-shown.ts; Margin's own window on the Mac): every stacked pane has its own bar in the
//   band above it (behaviors/toolbar.ts), a Safari pane's or an app's: the band is the bar's height and a gap (the top
//   panes' bars as tall), or Safari's toolbar's where that's taller (its toolbar still on: SafariBare.swift).
// - Each pane a card of its own: its corners where it meets another pane masked in the theme's ground, the page card's
//   own corners left to it (`--m-pane-clip`, `maskClip`).
// - A pane whose window is opening beside the panes shown (Margin.app's `paneLoading`: its item): `<m-pane m-loading>`
//   with Margin's loader in it (`<m-pane-loader>`: its app's icon, `<img m-pane-icon>`, when known; a spinner, "Opening
//   …"), over that pane's box only; the other panes stay shown and usable (never the page card's loader over the whole
//   page area). A split picked whose windows aren't all open yet (Margin.app's `panesCover`, margin-core page/cover.rs;
//   Tirth 2026-12-01: "it shows one loader with no split view and then loads the split view"): the split drawn at once,
//   its frames and dividers (no `m-moving`: Margin.app keeps the layout before out of sight), each pane still loading
//   its own loader, opaque, gone pane by pane as each window is let through. The theme styles it (`m-pane-loader`).
// - A pane kept in the split whose window didn't open (Margin.app's `paneUnopened`: Safari slow at a launch, its app not
//   starting; Tirth 2026-11-29: a slow window never ends a split made): `<m-pane m-unopened>` with Margin's card in it
//   (`<m-pane-unopened>`: what happened, `<m-pane-label>`, what to do, `<m-pane-detail>`, and its one button,
//   `<m-pane-retry>`: ui/page-card.ts, by the pane's `paneWhys`), which takes the pointer (`hitRects`). Try Again pressed (or
//   Enter, Space), the pane is picked (`split.focus`): the split shown again, its window asked again under its own loader.
//   The other panes stay at their boxes, shown and usable.
// - A pane narrower or lower than its app (its window at its own minimum, the rest past the display's edge, under the
//   sidebar or under the pane before it, docs/PEEK-SPLIT.md §4b) has Margin's arrow on the edge it's cut at
//   (`<m-pane-open m-edge>`: across, right for a pane at the page's end and left for any other; down, always the bottom),
//   pointing out; it takes the pointer (`hitRects`). Pressed, the pane opens to fit its app
//   (docs/FLEX-SPLIT.md step 1, Tirth 2026-11-28: never by itself, no hover, no folding): in each node on its way from
//   the root its kid gets its app's minimum along that node's axis (`expandSizes`), the others just narrower, none
//   below its own floor (or in a window too small for every floor: a strip of each, so one pane is as good as alone and
//   the others are an arrow away: `openFloors`), moving there over EXPAND_TIME through the drag's own path
//   (`split.resizing`). Its arrow then
//   points back (`m-opened`); pressed, the split is back at its sizes. A divider dragged keeps the sizes shown. The
//   ratios are never saved for it.
// - Another split shown (a switch to its row, a pane added or taken out), Margin's own window: the windows on screen
//   are the ones before until Margin.app has placed the new ones, and the page lays the new split out first (its panes'
//   boxes are what Margin.app places them by). Meanwhile its own drawing over them (the dividers, the panes' shadows,
//   corner masks and rings, the arrows) is held back (`<m-page m-moving>`, render.ts: hidden, taking no pointer), so the
//   new dividers never cross the windows before (Tirth's recording, 2026-11-29): the ground Margin.app draws around the
//   windows shown is the frame until then. Over once a window is in each pane (`placedIn`: the host's `hostedFrames`,
//   one each, holding the pane or inside it), or MOVING_MAX_MS on.
// - Adding a pane that can't fit (every pane's least size and the gaps, bands counted, more than the page area, either
//   way): refused with a toast before anything is opened (`refusesAdd`, `refusesDrop`, runtime.ts dispatch), the pane
//   it's split with the one Margin's core picks and its most panes the core's (the state's `picks`, `splitLimits`); so is
//   turning the split (`refusesAxis`). The sidebar's edge stops where the panes would no longer fit (`floor`,
//   behaviors/resize.ts).
import { besideLeaf, mapLeaves, paneToward, treeOf, turned, type SplitKid, type SplitNode, type SplitSide } from '../../../../extension/shared/split-tree.ts';
export { paneToward };
import type { Rt } from '../runtime.ts';
import { letGoWords, type ViewModel } from '../view-model.ts';
import { maxPanes, paneLeast, splitWith, type PaneLeast } from '../picks.ts';
import { appIcon, type InstalledApp } from '../../../../extension/shared/apps.ts';
import { checkIconUrl } from '../sanitize.ts';
import { paneCard, type PageCard } from '../page-card.ts';
import { DEFAULT_BROWSER } from '../platform.ts';
import { arcadiaBuilt } from '../themes/packages.ts';

/** No least size known (a state from before the core said it): panes laid out from nothing up. */
const NO_LEAST: PaneLeast = Object.freeze({ width: 0, height: 0 });
/** A pane's opening or the split's going back, eased out (ms). */
export const EXPAND_TIME = 200;
/** The longest a new split's own drawing waits for its windows (a pane that never shows: drawn anyway), ms. */
export const MOVING_MAX_MS = 1500;

/**
 * Whether a window is in each pane (`panes`, `frames`: boxes in one space, top left): each pane its own window (one
 * window never two panes), one that holds the pane (a cut pane's window is wider) or lies inside it centred (a
 * window-mode app's, `layout::inside`), within `e`. A card's window never counts.
 */
export function placedIn(panes: Box4[], frames: { role: string, box: Box4 }[], e = 2): boolean {
  const holds = (a: Box4, b: Box4) => a.left <= b.left + e && a.top <= b.top + e && a.right >= b.right - e && a.bottom >= b.bottom - e;
  const centred = (outer: Box4, inner: Box4) => Math.abs((inner.left - outer.left) - (outer.right - inner.right)) <= 2 * e
    && Math.abs((inner.top - outer.top) - (outer.bottom - inner.bottom)) <= 2 * e;
  const free = frames.filter((f) => f.role !== 'card').map((f) => f.box);
  for (const p of panes) {
    const i = free.findIndex((f) => holds(f, p) || (holds(p, f) && centred(p, f)));
    if (i < 0) return false;
    free.splice(i, 1);
  }
  return true;
}
type Box4 = { left: number, top: number, right: number, bottom: number };
/** A divider dragged within this of an even split of its two kids: even (Arc's, pt). */
export const SNAP = 14;
/** The fastest a drag snaps with the haptic (Arc's, pt/s). */
export const SNAP_HAPTIC_SPEED = 120;
/** The gap between panes when the theme doesn't set `--m-split-gap`. */
export const SPLIT_GAP = 8;
/** Safari's full-screen toolbar window's height (pt; measured on the real screen 2026-11-21: 1264×52 resting just above
 *  its window, its toolbar hidden). Margin.app's engine doesn't say it to the page (it never touches that window).
 *  A copy of margin-core's `TOOLBAR_ROOM` (app/shared/core/src/host/layout.rs): keep the two equal until the build
 *  writes the core's constants out for the UI. */
export const SAFARI_TOOLBAR = 52;
/** A page toolbar's height (px), the full bar's and the compact one's (Arcadia's): render.ts `--m-bar-height`, kept
 *  equal (tests/split-view.test.ts). A stacked pane's own bar (behaviors/toolbar.ts) is as tall as the top panes'. */
export const PAGE_BAR = { full: 40, compact: 32 } as const;
/** Whether `url` is one of the developer sites (Settings' `developerSites`): its page toolbar the full one, Arcadia's
 *  too (behaviors/toolbar.ts). */
export function developerSite(url: string | null | undefined, sites: unknown): boolean {
  if (!url || !Array.isArray(sites) || !sites.length) return false;
  try { return sites.includes(new URL(url).hostname); } catch { return false; }
}
/** A page toolbar's height as the page draws its top bars: by the theme root's `m-page-toolbar` mark where the toolbar
 *  set it (behaviors/toolbar.ts `beforeLayout`: compact in Arcadia, the theme coming in's during a theme's change, unless
 *  the focused page is a developer site's), else by the same rule (the theme's id, a developer site's). */
export function pageBarHeight(mark: string | null, themeId: string | null | undefined, developer: boolean): number {
  if (mark !== null) return mark === 'compact' ? PAGE_BAR.compact : PAGE_BAR.full;
  return arcadiaBuilt(themeId) && !developer ? PAGE_BAR.compact : PAGE_BAR.full;
}
const STEP = 0.02;
const BIG_STEP = 0.1;

type Split = NonNullable<ViewModel['split']>;
type Axis = 'horizontal' | 'vertical';

/** The app a pane's window is of, as Margin.app names its known minimums (`appMin`): an app's bundle id, `web` for a
 *  web page (Safari's, the one browser hosted beside others). */
export function appKeyOf(url: unknown): string {
  const m = /^app:\/\/([^/?#]+)/i.exec(String(url ?? ''));
  return m ? m[1] : 'web';
}

/**
 * The ratios after divider `index` moved `delta` px: the two kids beside it, each kept at its floor at least, the
 * others as they are. `sizes`: every kid's size now (px), `floors` each one's least.
 */
export function dragRatios(sizes: number[], floors: number[], index: number, delta: number, snap = 0): number[] {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (!(total > 0) || index < 0 || index >= sizes.length - 1) return sizes.map((s) => s / (total || 1));
  const pair = sizes[index] + sizes[index + 1];
  // (Each at its own floor at least, more than half of the two even; no room for both: neither past the middle.)
  const [first, second] = [floors[index] ?? 0, floors[index + 1] ?? 0];
  const both = first + second <= pair + 0.5;
  const lo = both ? first : Math.min(first, pair / 2);
  const hi = Math.max(lo, both ? pair - second : Math.max(pair - second, pair / 2));
  let a = Math.min(hi, Math.max(lo, sizes[index] + delta));
  // (Within `snap` of an even split of the two: even, Arc's.)
  if (snap > 0 && Math.abs(a - pair / 2) <= snap && lo <= pair / 2 && hi >= pair / 2) a = pair / 2;
  const next = [...sizes];
  next[index] = a;
  next[index + 1] = pair - a;
  return next.map((s) => s / total);
}

/**
 * Each kid's size with kid `index` opened to fit its app (docs/FLEX-SPLIT.md step 1): it gets its app's minimum along
 * the axis (`needs`, null: not known), at most the room less each other kid's floor (`floors`, one a kid, or one for
 * all); the others share what's left by their sizes now, none below its floor. `sizes`: each kid's size
 * now (px, the gaps not counted). Nothing changes when it fits already, its need isn't known, or there's nothing to
 * share.
 */
export function expandSizes(sizes: number[], needs: (number | null | undefined)[], index: number, floors: number | number[]): number[] {
  const n = sizes.length;
  const total = sizes.reduce((a, b) => a + b, 0);
  const need = needs[index];
  if (n < 2 || index < 0 || index >= n || !(total > 0) || need == null || !(need > 0)) return [...sizes];
  const floorAt = (i: number) => Math.max(0, (Array.isArray(floors) ? floors[i] : floors) ?? 0);
  const want = Math.min(need, total - sizes.reduce((a, _, i) => a + (i === index ? 0 : floorAt(i)), 0));
  if (sizes[index] >= want - 0.5) return [...sizes];
  const out = [...sizes];
  out[index] = want;
  // (What's left shared by the others' sizes, any whose share falls below the fold held there and the rest shared again.)
  let free = sizes.map((_, i) => i).filter((i) => i !== index);
  let rest = total - want;
  for (;;) {
    const weight = free.reduce((a, i) => a + Math.max(0, sizes[i]), 0);
    const share = (i: number) => (weight > 0 ? rest * Math.max(0, sizes[i]) / weight : rest / free.length);
    const low = free.filter((i) => share(i) < floorAt(i));
    if (!low.length) { for (const i of free) out[i] = share(i); return out; }
    for (const i of low) out[i] = floorAt(i);
    rest -= low.reduce((a, i) => a + floorAt(i), 0);
    free = free.filter((i) => !low.includes(i));
    if (!free.length) return out;
  }
}

/** What's left of the other panes, px, with one opened where there's no room for them all: enough for their arrow. */
export const STRIP = 64;
/** The floors one kid opens against in `room` (px): each kid's own, or a strip of each where they don't all fit. */
export const openFloors = (floors: number[], room: number) => floors.reduce((a, b) => a + b, 0) <= room + 0.5 ? floors : floors.map((f) => Math.min(f, STRIP));

/** A pane's part at each edge where a row dropped goes beside it (the rest: in its place). */
export const DROP_EDGE = 0.25;
/** How long a drop's mark waits at most for the page to show the drop (behaviors/drag.ts: then the copy fades too). */
export const HANDOFF_MS = 1500;
export type DropBox = { left: number, top: number, width: number, height: number };
export type DropSide = SplitSide | 'middle';
/**
 * Where a row dropped at `x`, `y` goes (docs/FLEX-SPLIT.md steps 2, 3), from the panes' boxes (page pixels, in order):
 * one page alone (`alone`): beside it on its nearest edge (`side`: a new split, the half it takes); a split's panes: a
 * pane's edges (DROP_EDGE each, the nearest) are `beside` it on that side (`rect` the half of it the dropped one
 * takes), its middle is `replace` (`side` 'middle'; `rect` its box); in a gap between panes, beside the nearest pane on
 * the side facing the point. `canAdd` false (a split that can't take one more): every place in a pane its `replace`,
 * the gaps none. Null: not over the boxes.
 */
export function dropPlace(boxes: DropBox[], alone: boolean, x: number, y: number, canAdd = true): { kind: 'side' | 'beside' | 'replace', pane: number, side: DropSide, rect: DropBox } | null {
  if (!boxes.length) return null;
  const inside = (b: DropBox) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;
  const half = (b: DropBox, side: SplitSide): DropBox => side === 'left' ? { ...b, width: b.width / 2 }
    : side === 'right' ? { ...b, left: b.left + b.width / 2, width: b.width / 2 }
      : side === 'top' ? { ...b, height: b.height / 2 } : { ...b, top: b.top + b.height / 2, height: b.height / 2 };
  const nearest = (b: DropBox): { side: SplitSide, d: number } => {
    const fx = b.width > 0 ? (x - b.left) / b.width : 0.5;
    const fy = b.height > 0 ? (y - b.top) / b.height : 0.5;
    const all: [SplitSide, number][] = [['left', fx], ['right', 1 - fx], ['top', fy], ['bottom', 1 - fy]];
    const [side, d] = all.reduce((m, e) => (e[1] < m[1] ? e : m));
    return { side, d };
  };
  if (alone) {
    const b = boxes[0];
    if (!inside(b) || !(b.width > 0) || !(b.height > 0)) return null;
    const { side } = nearest(b);
    return { kind: 'side', pane: 0, side, rect: half(b, side) };
  }
  const i = boxes.findIndex(inside);
  if (i >= 0) {
    const b = boxes[i];
    const { side, d } = nearest(b);
    if (canAdd && d < DROP_EDGE) return { kind: 'beside', pane: i, side, rect: half(b, side) };
    return { kind: 'replace', pane: i, side: 'middle', rect: { ...b } };
  }
  // (In a gap: within the panes' bounds, beside the nearest one on the side facing the point.)
  if (!canAdd) return null;
  const left = Math.min(...boxes.map((b) => b.left));
  const top = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.left + b.width));
  const bottom = Math.max(...boxes.map((b) => b.top + b.height));
  if (x < left || x > right || y < top || y > bottom) return null;
  const away = (b: DropBox) => Math.hypot(Math.max(b.left - x, 0, x - (b.left + b.width)), Math.max(b.top - y, 0, y - (b.top + b.height)));
  let j = 0;
  boxes.forEach((b, k) => { if (away(b) < away(boxes[j])) j = k; });
  const b = boxes[j];
  const side: SplitSide = x < b.left ? 'left' : x > b.left + b.width ? 'right' : y < b.top ? 'top' : 'bottom';
  return { kind: 'beside', pane: j, side, rect: half(b, side) };
}

/** Equal ratios for `n` kids. */
export const equalRatios = (n: number) => Array.from({ length: n }, () => 1 / n);

/** A pane hosted in a Safari window: a web item's (not a Mac app's, nor one of Margin's own pages). */
export const inSafari = (pane: { url?: string | null }) => { const u = String(pane?.url ?? ''); return u !== '' && !/^(app|margin):/i.test(u); };
/** The panes along a kid's top edge (a leaf itself; a row's every kid's; a column's first kid's). */
export function topPanes(k: SplitKid): string[] {
  if (typeof k === 'string') return [k];
  return k.axis === 'horizontal' ? k.kids.flatMap(topPanes) : topPanes(k.kids[0]);
}

/** Each divider's size in node `n` (px): in a column, a band above a kid with a Safari pane at its top, else the gap. */
export function nodeDividers(n: SplitNode, safari: (id: string) => boolean, gap = SPLIT_GAP, band = SAFARI_TOOLBAR): number[] {
  return n.kids.slice(1).map((k) => (n.axis === 'vertical' && topPanes(k).some(safari) ? Math.max(gap, band) : gap));
}

/** A pane's own floor (docs/PEEK-SPLIT.md §4c: a window-mode window's size, by its id), null: none. */
export type PaneFloor = (id: string) => readonly [number, number] | null | undefined;
/**
 * The least size of `k` along `axis` (px): a pane's `least` (the core's, ui/picks.ts paneLeast), or its own floor
 * (`own`) where that's more; a node running that way its kids' and its dividers' together, one across it its largest
 * kid's.
 */
export function treeMin(k: SplitKid, axis: Axis, least: PaneLeast, safari: (id: string) => boolean = () => false, gap = SPLIT_GAP, band = SAFARI_TOOLBAR, own?: PaneFloor): number {
  if (typeof k === 'string') {
    const f = own?.(k);
    const l = axis === 'horizontal' ? least.width : least.height;
    return f ? Math.max(l, axis === 'horizontal' ? f[0] : f[1]) : l;
  }
  const kids = k.kids.map((c) => treeMin(c, axis, least, safari, gap, band, own));
  if (k.axis !== axis) return Math.max(...kids);
  return kids.reduce((a, b) => a + b, 0) + nodeDividers(k, safari, gap, band).reduce((a, b) => a + b, 0);
}

/**
 * The floors a tree is laid out with in `room` (px): each pane's own (`own`), as far as they fit with the rest at their
 * least. No room for them all: what's missing is taken off the last pane's, then the one before it. (A window larger than
 * its pane starts at its pane's corner: the last pane's goes on past the page's end, over no other pane. All given up at
 * once, as before 2026-12-24, one window lay over half of the next pane.)
 */
export function floorsWithin(tree: SplitNode, own: PaneFloor, least: PaneLeast, room: { width: number, height: number }, safari: (id: string) => boolean = () => false, gap = SPLIT_GAP, band = SAFARI_TOOLBAR): PaneFloor {
  const leaves = leavesOf(tree);
  const floors: Record<string, [number, number]> = {};
  for (const id of leaves) { const f = own(id); if (f) floors[id] = [f[0], f[1]]; }
  const at: PaneFloor = (id) => floors[id] ?? null;
  for (const [axis, i, most] of [['horizontal', 0, room.width], ['vertical', 1, room.height]] as const) {
    const need = () => treeMin(tree, axis, least, safari, gap, band, at);
    for (const id of [...leaves].reverse()) {
      const over = need() - most;
      if (over <= 0.5) break;
      const f = floors[id];
      if (!f) continue;
      const was = f[i];
      f[i] = Math.max(i === 0 ? least.width : least.height, was - over);
      if (f[i] >= was || need() >= most + over) f[i] = was; // (nothing won by it)
    }
  }
  return at;
}
/**
 * The least size of kid `i` of a node, as CSS: its floor (`floors`, px, one a kid), or, where the node hasn't room for them
 * all and its dividers (`gaps`, px), its share of what there is. A split made in a larger window ends at the page's edge in
 * a small one, and is as it was again in a larger one; the page's box says which, at each size the window passes through.
 */
export function floorCss(floors: number[], i: number, gaps: number): string {
  const all = floors.reduce((a, b) => a + b, 0), floor = floors[i] ?? 0;
  return all > 0 && floor > 0 ? `min(${floor}px, (100% - ${gaps}px) * ${Math.floor((floor / all) * 1e5) / 1e5})` : '0px';
}
/** The panes under a kid, in order. */
function leavesOf(k: SplitKid): string[] { return typeof k === 'string' ? [k] : k.kids.flatMap(leavesOf); }

/** Which of the page's edges each pane touches, by its id. */
export function paneEdges(tree: SplitNode): Map<string, { top: boolean, right: boolean, bottom: boolean, left: boolean }> {
  const out = new Map<string, { top: boolean, right: boolean, bottom: boolean, left: boolean }>();
  const walk = (k: SplitKid, e: { top: boolean, right: boolean, bottom: boolean, left: boolean }) => {
    if (typeof k === 'string') { out.set(k, e); return; }
    const last = k.kids.length - 1;
    k.kids.forEach((kid, i) => walk(kid, k.axis === 'horizontal'
      ? { ...e, left: e.left && i === 0, right: e.right && i === last }
      : { ...e, top: e.top && i === 0, bottom: e.bottom && i === last }));
  };
  walk(tree, { top: true, right: true, bottom: true, left: true });
  return out;
}

/**
 * A pane's mask's clip (its `::before`, the theme's ground painted outside its rounded corners): the corners where it
 * meets another pane, never the page card's own (a corner on two of the page's edges). Each part on a whole CSS pixel
 * (round()): on a fraction of a device pixel WebKit drew one column of the ground down the whole pane (2026-11-28,
 * tests/theme/pane-mask-seam).
 */
export function maskClip(e: { top: boolean, right: boolean, bottom: boolean, left: boolean }): string {
  const H = 'round(up,50%,1px)';
  const masked = { tl: !(e.top && e.left), tr: !(e.top && e.right), br: !(e.bottom && e.right), bl: !(e.bottom && e.left) };
  const n = Object.values(masked).filter(Boolean).length;
  if (n === 4) return 'inset(0)';
  if (n === 2) {
    if (masked.tr && masked.br) return `inset(0 0 0 ${H})`;
    if (masked.tl && masked.bl) return `inset(0 ${H} 0 0)`;
    if (masked.bl && masked.br) return `inset(${H} 0 0 0)`;
    if (masked.tl && masked.tr) return `inset(0 0 ${H} 0)`;
  }
  // (Three corners: all but the one on the page card's corner.)
  const keep = !masked.tl ? 'tl' : !masked.tr ? 'tr' : !masked.br ? 'br' : 'bl';
  const corners: Record<string, string> = {
    tl: `polygon(${H} 0,100% 0,100% 100%,0 100%,0 ${H},${H} ${H})`,
    tr: `polygon(0 0,${H} 0,${H} ${H},100% ${H},100% 100%,0 100%)`,
    br: `polygon(0 0,100% 0,100% ${H},${H} ${H},${H} 100%,0 100%)`,
    bl: `polygon(0 0,100% 0,100% 100%,${H} 100%,${H} ${H},0 ${H})`,
  };
  return corners[keep];
}

/**
 * What ⌃⇧= adds as a pane (Add Split View, decided 2026-11-21): the space's item used most recently, not the one in
 * front and not a pane of a split already (Arc pairs the tab you were on before), its row's id; null: none (the
 * palette opens to pick one: app/shared/host/overlay.ts).
 */
export function nextSplitPane(state: any, vm: ViewModel | null): number | string | null {
  if (!vm?.space) return null;
  const front = vm.tab?.id ?? null;
  const panes = new Set((vm.split?.panes ?? []).flatMap((p) => [String(p.id), String(p.tabId)]));
  const last = (id: number | string) => Number((typeof id === 'string' ? state?.keptTabs?.[id] : state?.tabs?.[id])?.lastActive) || 0;
  const rows = vm.space.today.filter((t) => t.id !== front && !t.active && !panes.has(String(t.id)) && !/^margin:/i.test(t.url ?? ''));
  return rows.sort((a, b) => last(b.id) - last(a.id))[0]?.id ?? null;
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;
const sameRatios = (a: number[] | null | undefined, b: number[] | null | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.002);
const keyOf = (path: readonly number[]) => path.join('.');

export function installSplit(rt: Rt) {
  const { view, doc } = rt;
  // A divider dragged: its node (`key`, its path dotted), the index of the kid before it, the kids' sizes and floors.
  let drag: { el: Element, previous: typeof opened, pointerId: number, key: string, path: number[], axis: 'row' | 'column', index: number, start: number, sizes: number[], floors: number[], ratios: number[], told: boolean, split: string, snapped: boolean, at: number, pos: number, speed: number } | null = null;
  // The ratios drawn ahead of the state: a drag's, then the ones just saved until the state has them (or 2 s).
  let held: { split: string, key: string, ratios: number[], until: number } | null = null;
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let laidOut = '';
  // After the first frame a divider drag only changes the weights of its two neighbours.
  // Any intervening render invalidates these references and rechecks the tree and floors.
  let pair: [HTMLElement, HTMLElement] | null = null;
  let shape = '';
  // A pane opened to fit its app by its arrow (docs/FLEX-SPLIT.md step 1): the split's id, the pane's item, its app's
  // minimum when it opened (kept while it's open: an app may say a smaller one once it's wide, Reminders 570 narrow, 350
  // at 570: the real screen, 2026-11-28 17:33) and the edge its arrow was on (it stays there, pointing back); null: none.
  type Opened = { split: string, item: string, need: [number, number] | null, edge: SplitSide };
  let opened: Opened | null = null;
  // A pane that opened by itself, its browser's toolbar in it (Margin.app's `paneOpens`), and the one open before it;
  // `gone`: its panel has gone since, the split not yet back (another may come in the same frame: its own opening).
  let itself: { split: string, item: string, before: Opened | null, gone?: boolean } | null = null;
  // The move to or from it under way: each node's kids' sizes from and to (px, by the node's key), when it began (the
  // page's clock, ms).
  let motion: { split: string, from: Map<string, number[]>, to: Map<string, number[]>, t0: number, frame: number, timer: ReturnType<typeof setTimeout> | null } | null = null;
  // The panes (the split's id and its panes, in order) whose windows were last seen in place: another, `m-moving` until
  // its windows are; the fallback's timer and the panes it's for.
  let placedKey = '';
  let movingFor: { key: string, timer: ReturnType<typeof setTimeout> } | null = null;

  const host = () => rt.host as typeof rt.host & { appWindow?: boolean, paneTiles?: boolean, pageHosted?: boolean, paneBand?: number, safariBare?: boolean, paneMinimums?: Record<string, [number, number]>, paneFloors?: Record<string, [number, number]>, appMinimums?: Record<string, [number, number]>, paneLoading?: { item: string, name: string, bundleId?: string | null } | null, panesCover?: { item: string, name: string, bundleId?: string | null }[], keysHeld?: { keys: string[], app: string | null } | null, panesUnopened?: string[], paneWhys?: Record<string, string>, paneOpens?: { item: string, need: [number, number] } | null, hostedFrames?: { role: string, box: Box4 }[], note?: (text: string) => void };
  const page = () => view.pageEl as HTMLElement | null;
  /** The split shown here now: the item in front a pane of it, a window hosted in the page area. */
  const shown = (vm: ViewModel | null = rt.vm): Split | null => {
    const h = host();
    if (!h.appWindow || !h.pageHosted || !vm?.split || vm.window?.pageOutside) return null;
    return vm.split.panes.length >= 2 ? vm.split : null;
  };
  // Its tree (a flat split's: one node of its panes).
  const treeOfSplit = (split: Split): SplitNode => split.tree ?? { axis: split.axis, kids: split.panes.map((p) => String(p.id)), ratios: split.panes.map((p) => p.ratio) };
  const paneById = (split: Split, id: string) => split.panes.find((p) => String(p.id) === id) ?? null;
  // Each pane with a bar of its own, the toolbar on (behaviors/toolbar.ts `splitBars`: where the app has them,
  // its page hosted there).
  const paneBars = () => {
    const h = host();
    return rt.vm?.window?.toolbar === 'page' && !!h.appWindow && !!h.pageHosted && !rt.vm.window.pageOutside && !!h.platform?.features?.pageToolbar;
  };
  // A pane with a band above it when stacked: any, its bar's, the toolbar on; else a Safari pane, while Safari's windows
  // have their toolbar (Margin.app's `hostBare`: none once it took them off, SafariBare.swift; a bare Safari pane is
  // spaced as an app's, the gap alone).
  const banded = (p: { url?: string | null }) => paneBars() || (!host().safariBare && inSafari(p));
  const safariOf = (split: Split) => (id: string) => { const p = paneById(split, id); return !!p && banded(p); };
  // The band above a stacked web pane: its window's top band where Margin.app says it (Windows' Chrome and Edge, their
  // band under Margin's window in the gap: `hostBand`), else Safari's toolbar. The toolbar on: a bar's height and a gap
  // (the theme's), Safari's toolbar's where it's taller and still on.
  // (The bar as tall as the top panes' bars: render.ts `--m-bar-height`, by the root's mark (`pageBarHeight`).)
  const barOf = () => pageBarHeight(view.rootElement()?.getAttribute('m-page-toolbar') ?? null, rt.themeInfo?.id,
    developerSite(rt.vm?.tab?.url, rt.state?.settings?.developerSites));
  const bandOf = () => {
    const b = host().paneBand;
    const own = typeof b === 'number' && b > 0 ? b : SAFARI_TOOLBAR;
    if (!paneBars()) return own;
    const el = page();
    const tools = barOf() + (el ? gapOf(el) : SPLIT_GAP);
    return host().safariBare ? tools : Math.max(own, tools);
  };

  // ---- the drawn tree: a node's element, its kids', its dividers' ----

  const groupEl = (key: string): HTMLElement | null => {
    const el = page();
    if (!el || key === '') return el;
    return el.querySelector(`m-split-group[m-path="${key}"]`) as HTMLElement | null;
  };
  const kidsOf = (g: Element) => [...g.children].filter((c) => c.localName === 'm-pane' || c.localName === 'm-split-group') as HTMLElement[];
  const dividersOf = (g: Element) => [...g.children].filter((c) => c.localName === 'm-divider') as HTMLElement[];
  const allPanes = (el: Element) => [...el.querySelectorAll('m-pane')] as HTMLElement[];
  const paneEl = (id: string) => { const el = page(); return el ? allPanes(el).find((p) => p.getAttribute('m-pane-id') === id) ?? null : null; };
  // The nodes in order (root first), each with its path.
  function nodesOf(tree: SplitNode): { path: number[], key: string, node: SplitNode }[] {
    const out: { path: number[], key: string, node: SplitNode }[] = [];
    const walk = (n: SplitNode, path: number[]) => {
      out.push({ path, key: keyOf(path), node: n });
      n.kids.forEach((k, i) => { if (typeof k !== 'string') walk(k, [...path, i]); });
    };
    walk(tree, []);
    return out;
  }
  // The nodes from the root down to pane `id`, each with the index of its kid on the way; null: not a pane of it.
  function chainTo(tree: SplitNode, id: string): { key: string, node: SplitNode, index: number }[] | null {
    const walk = (n: SplitNode, path: number[]): { key: string, node: SplitNode, index: number }[] | null => {
      for (let i = 0; i < n.kids.length; i++) {
        const k = n.kids[i];
        if (k === id) return [{ key: keyOf(path), node: n, index: i }];
        if (typeof k !== 'string') { const rest = walk(k, [...path, i]); if (rest) return [{ key: keyOf(path), node: n, index: i }, ...rest]; }
      }
      return null;
    };
    return walk(tree, []);
  }
  const along = (axis: Axis) => (axis === 'horizontal' ? 'row' : 'column');
  // The theme's gap: a plain divider's size (a band is the toolbar's; its layout size, never its drawn one: a page
  // scaled or moving in a transition draws it otherwise), else its `--m-split-gap`.
  const gapOf = (el: HTMLElement) => {
    const d = [...el.querySelectorAll('m-divider')].find((x) => !x.hasAttribute('m-band')) as HTMLElement | undefined;
    const size = d ? (d.getAttribute('m-axis') === 'column' ? d.offsetHeight : d.offsetWidth) : 0;
    if (size > 0) return size;
    const v = parseFloat(rt.win.getComputedStyle(el).getPropertyValue('--m-split-gap'));
    return Number.isFinite(v) && v > 0 ? v : SPLIT_GAP;
  };
  // A pane's least size, as Margin's core says it (none said: none).
  const least = () => paneLeast(rt.state) ?? NO_LEAST;
  // Each pane's own floor (docs/PEEK-SPLIT.md §4c: a window-mode window's size, Margin.app's `paneMin` `[w,h,1]`, by
  // its item): its pane never laid out below it, its divider stopping there. Undefined: none.
  const floorsOf = (): PaneFloor | undefined => {
    const f = host().paneFloors;
    return f && Object.keys(f).length ? (id: string) => f[id] ?? null : undefined;
  };
  // The page area's room for the split (px), null: no layout from Margin.app yet.
  const roomOf = () => {
    const g = host().layout;
    return g ? { width: g.container.width - g.insets.left - g.insets.right, height: g.container.height - g.insets.top - g.insets.bottom } : null;
  };
  // The floors a split is laid out with: each pane's own, as far as they fit the page area with the rest at their least
  // (`floorsWithin`: never the panes past the page card).
  function ownOf(split: Split, gap: number): PaneFloor | undefined {
    const own = floorsOf();
    const room = roomOf();
    return own && room ? floorsWithin(treeOfSplit(split), own, least(), room, safariOf(split), gap, bandOf()) : own;
  }
  // What of the floors a layout depends on: each pane's as it's kept in the room now.
  const floorsKey = (split: Split, el: HTMLElement) => { const own = ownOf(split, gapOf(el)); return own ? leavesOf(treeOfSplit(split)).map((id) => own(id) ?? null) : null; };
  // A kid's least size along its node's axis (px): its panes' floors in it.
  const floorOf = (split: Split, kid: SplitKid, axis: Axis, gap: number) => treeMin(kid, axis, least(), safariOf(split), gap, bandOf(), ownOf(split, gap));
  // Each kid's size along a node's axis now (px), in order.
  const sizesOf = (key: string, axis: Axis) => { const g = groupEl(key); return g ? kidsOf(g).map((k) => { const b = k.getBoundingClientRect(); return axis === 'horizontal' ? b.width : b.height; }) : []; };

  function ratiosFor(split: Split, key: string, node: SplitNode): number[] {
    if (drag && drag.split === split.id && drag.key === key) return drag.ratios;
    if (held && held.split === split.id && held.key === key) {
      if (Date.now() < held.until && !sameRatios(held.ratios, node.ratios)) return held.ratios;
      held = null;
    }
    return node.ratios;
  }

  // The installed apps' icons as the state has them, for the loaders' (what changes them: their list).
  const appsOf = () => (rt.state as { apps?: InstalledApp[] | null } | null)?.apps ?? null;
  const appsKey = () => appsOf()?.length ?? 0;
  // A pane's own loader while its window opens (`name`: what's opening; null: none; `bundleId`: the app whose icon it
  // shows, the browser's for a web page, as the page card's loader): Margin's elements, its words, the installed app's
  // icon (never bytes of Margin.app's message; checked as a row's).
  function loader(p: HTMLElement, name: string | null, bundleId: string | null = null) {
    let el = [...p.children].find((c) => c.localName === 'm-pane-loader') as HTMLElement | undefined;
    if (name == null) {
      if (p.hasAttribute('m-loading')) p.removeAttribute('m-loading');
      el?.remove();
      return;
    }
    if (!p.hasAttribute('m-loading')) p.setAttribute('m-loading', '');
    if (!el) {
      el = doc.createElement('m-pane-loader');
      el.setAttribute('role', 'status');
      const icon = doc.createElement('img');
      icon.setAttribute('m-pane-icon', '');
      icon.setAttribute('alt', '');
      icon.setAttribute('aria-hidden', 'true');
      el.appendChild(icon);
      el.appendChild(doc.createElement('m-pane-spinner'));
      el.appendChild(doc.createElement('m-pane-label'));
      p.appendChild(el);
    }
    rt.followScheme(el, rt.loaderScheme(bundleId));
    const label = el.querySelector('m-pane-label')!;
    // (The keys an app reads as it starts held: its words say to let go of them, the start waits for them.)
    const text = letGoWords(host().keysHeld, name) ?? (name ? `Opening ${name}…` : 'Opening…');
    if (label.textContent !== text) label.textContent = text;
    const icon = el.querySelector('img[m-pane-icon]');
    const found = bundleId ? appIcon(appsOf(), bundleId) : null;
    const src = checkIconUrl(found) ? found : null;
    if (icon && icon.getAttribute('src') !== src) { if (src) icon.setAttribute('src', src); else icon.removeAttribute('src'); }
    if (src) { if (!el.hasAttribute('m-with-icon')) el.setAttribute('m-with-icon', ''); } else if (el.hasAttribute('m-with-icon')) el.removeAttribute('m-with-icon');
  }

  // A pane kept in the split whose window didn't open (null: it opened, or is opening): Margin's card in its box, as the
  // page's own (ui/page-card.ts: what happened, what to do, one button; Margin's elements, its words, never markup of the
  // item's).
  const paneCards = new WeakMap<Element, PageCard>();
  // The browser a pane is a page of; null: an app.
  const browserOf = (tabId: number | string) => {
    const tab = rt.state?.tabs?.[tabId as number] as { url?: string, browser?: string } | undefined;
    if (!tab || /^app:/i.test(tab.url ?? '')) return null;
    return rt.host.platform.browsers?.find((b) => b.id === (tab.browser || DEFAULT_BROWSER)) ?? null;
  };
  function unopened(p: HTMLElement, card: PageCard | null) {
    let el = [...p.children].find((c) => c.localName === 'm-pane-unopened') as HTMLElement | undefined;
    if (!card) {
      if (p.hasAttribute('m-unopened')) p.removeAttribute('m-unopened');
      el?.remove();
      return;
    }
    if (!p.hasAttribute('m-unopened')) p.setAttribute('m-unopened', '');
    if (!el) {
      el = doc.createElement('m-pane-unopened');
      el.setAttribute('role', 'status');
      el.appendChild(doc.createElement('m-pane-label'));
      el.appendChild(doc.createElement('m-pane-detail'));
      const retry = doc.createElement('m-pane-retry');
      retry.setAttribute('role', 'button');
      retry.setAttribute('tabindex', '0');
      el.appendChild(retry);
      p.appendChild(el);
    }
    paneCards.set(p, card);
    for (const [name, text] of [['m-pane-label', card.label], ['m-pane-detail', card.detail], ['m-pane-retry', card.button]]) {
      const part = el.querySelector(name)!;
      if (part.textContent !== text) part.textContent = text;
    }
  }

  // A divider as the band above a Safari pane (in a column): `m-band`, at least the toolbar's height, the pane's name in
  // it (Margin's own text, never markup); `pane` null: a plain divider again.
  function band(d: HTMLElement, pane: Split['panes'][number] | null) {
    let title = [...d.children].find((c) => c.localName === 'm-band-title') as HTMLElement | undefined;
    if (!pane) {
      if (d.hasAttribute('m-band')) d.removeAttribute('m-band');
      if (d.style.getPropertyValue('flex-basis')) d.style.removeProperty('flex-basis');
      title?.remove();
      return;
    }
    if (!d.hasAttribute('m-band')) d.setAttribute('m-band', '');
    const basis = `max(var(--m-split-gap, ${SPLIT_GAP}px), ${bandOf()}px)`;
    if (d.style.getPropertyValue('flex-basis') !== basis) d.style.setProperty('flex-basis', basis);
    if (!title) { title = doc.createElement('m-band-title'); title.setAttribute('aria-hidden', 'true'); d.appendChild(title); }
    const text = pane.host && pane.title && pane.title !== pane.host ? `${pane.title} — ${pane.host}` : pane.title || pane.host || '';
    if (title.textContent !== text) title.textContent = text;
  }

  // ---- a pane opened to fit its app (docs/FLEX-SPLIT.md step 1) ----

  // How a pane opens: on the pointer's rest (the default) or on a press only (Settings' `splitExpand`).
  const clock = () => rt.win.performance?.now?.() ?? Date.now();
  // A pane's app minimum along `axis` (Margin.app's `paneMin`, by its item), null: not known.
  const needOf = (id: string, axis: Axis) => {
    const along = (m?: [number, number]) => (m ? (axis === 'horizontal' ? m[0] : m[1]) : null);
    const its = host().paneOpens, wants = its?.item === id ? along(its.need) : null, app = along(host().paneMinimums?.[id]);
    const now = wants && wants > (app ?? 0) ? wants : app;
    // (The open pane's: at least what it opened with.)
    const kept = opened && opened.item === id && opened.need ? (axis === 'horizontal' ? opened.need[0] : opened.need[1]) : null;
    return now == null ? kept : kept == null ? now : Math.max(now, kept);
  };
  // A node's kids' sizes at its own ratios in the room they have now (px).
  const restOf = (split: Split, key: string, node: SplitNode) => {
    const room = sizesOf(key, node.axis).reduce((a, b) => a + b, 0);
    const r = ratiosFor(split, key, node);
    const sum = r.reduce((a, b) => a + b, 0) || 1;
    return node.kids.map((_, i) => room * (r[i] ?? 0) / sum);
  };
  // The sizes with `item` opened, by node (those that change), and the axis it's opened along first (its first node
  // that changes, from the root); null: it can't be opened (not a pane, its need not known, it fits already, or the
  // others are at their floors). `drawn`: from the sizes on the screen, not the split's own (another pane is open).
  function openedSizes(split: Split, item: string, drawn = false): { sizes: Map<string, number[]>, axis: Axis } | null {
    const tree = treeOfSplit(split);
    const chain = chainTo(tree, item);
    const el = page();
    if (!chain || !el) return null;
    const gap = gapOf(el);
    const sizes = new Map<string, number[]>();
    let axis: Axis | null = null;
    for (const { key, node, index } of chain) {
      const rest = drawn ? sizesOf(key, node.axis) : restOf(split, key, node);
      const floors = openFloors(node.kids.map((k) => floorOf(split, k, node.axis, gap)), rest.reduce((a, b) => a + b, 0));
      const to = expandSizes(rest, node.kids.map((_, i) => (i === index ? needOf(item, node.axis) : null)), index, floors);
      if (to.every((v, i) => Math.abs(v - rest[i]) < 0.5)) continue;
      sizes.set(key, to);
      axis ??= node.axis;
    }
    return sizes.size && axis ? { sizes, axis } : null;
  }
  // What's drawn now instead of the ratios: the move's frame, else the opened pane's sizes; null: the ratios.
  function openView(split: Split): { sizes: Map<string, number[]> } | null {
    if (motion && motion.split === split.id) {
      const k = Math.min(1, Math.max(0, (clock() - motion.t0) / EXPAND_TIME));
      const e = 1 - Math.pow(1 - k, 3);
      const sizes = new Map<string, number[]>();
      for (const [key, to] of motion.to) { const from = motion.from.get(key) ?? to; sizes.set(key, from.map((f, i) => f + ((to[i] ?? f) - f) * e)); }
      return { sizes };
    }
    if (!opened || opened.split !== split.id || drag) return null;
    const o = openedSizes(split, opened.item);
    if (!o && !(itself?.gone && itself.item === opened.item)) opened = null; // (`opensItself` puts that one back)
    return o;
  }
  // Opens `item` (null: the split back at its ratios), moving there over EXPAND_TIME, the windows following each frame (or at once).
  function openPane(item: string | null, edge: SplitSide = 'right'): void {
    const split = shown();
    if (!split || !page() || drag) return;
    const was = opened && opened.split === split.id ? opened.item : null;
    if (item === was) return;
    const target = item ? openedSizes(split, item) : null;
    // (It fits at the split's own sizes, cut only by the one that's open: back to those.)
    if (item && !target) { if (was && openedSizes(split, item, true)) openPane(null); return; }
    const tree = treeOfSplit(split);
    // (Every node that moves: those the target changes, and those the one open now had changed.)
    const nodes = nodesOf(tree);
    const before = motion?.to ?? (was ? openedSizes(split, was)?.sizes : null) ?? new Map<string, number[]>();
    const keys = new Set([...(target?.sizes.keys() ?? []), ...before.keys()]);
    const from = new Map<string, number[]>();
    const to = new Map<string, number[]>();
    for (const { key, node } of nodes) {
      if (!keys.has(key)) continue;
      from.set(key, sizesOf(key, node.axis));
      to.set(key, target?.sizes.get(key) ?? restOf(split, key, node));
    }
    const m = item ? host().paneMinimums?.[item] : null;
    opened = item ? { split: split.id, item, need: m ? [m[0], m[1]] : null, edge } : null;
    if (motion) { rt.win.cancelAnimationFrame(motion.frame); rt.cancel(motion.timer); }
    const told = !!motion;
    // (Margin.app on the Mac: at once. Other apps' windows can't keep up with a slide: strips of them where the others
    // had left, 0.35 s, 2026-12-24. A divider's release is one step too.)
    const atOnce = !!host().paneTiles;
    if (!atOnce) motion = { split: split.id, from, to, t0: clock(), frame: 0, timer: null };
    if (!atOnce && !told) tell(true);
    const said = [...to.entries()].map(([key, t]) => `${key || 'root'} ${(from.get(key) ?? []).map(Math.round).join('/')} → ${t.map(Math.round).join('/')}`).join('; ');
    host().note?.(`split: ${item ? `${item} opened to fit its app` : 'back at its sizes'} (${said})`);
    if (atOnce) { sync(rt.vm); view.flushLayout?.(); arrows(); } else step();
  }
  // A page's window goes no narrower than 500 points with its browser's toolbar in it, there for an extension's panel, nor than
  // some 780 with a side panel beside the page: it lay over the pane beside it. That pane opens to fit by itself (once: its arrow
  // and the dividers are the person's after that), and the split is as it was once that's gone.
  function opensItself(split: Split | null): void {
    const wants = host().paneOpens?.item ?? null;
    if (drag || motion || itself && !itself.gone && wants === itself.item) return;
    if (itself) {
      const { split: its, item, before } = itself;
      itself = null;
      if (split?.id === its && opened?.item === item) openPane(before?.split === its && before.item !== item ? before.item : null, before?.edge);
      if (wants) arrowsSoon();
    } else if (split && wants && opened?.item !== wants) {
      const o = openedSizes(split, wants, !!opened);
      if (!o) return; // (its need not known yet, or it fits)
      itself = { split: split.id, item: wants, before: opened };
      openPane(wants, edgeOf(wants, o.axis));
    }
  }
  // One frame of the move: drawn and measured (the windows follow it); its last puts the windows in place.
  function step() {
    const m = motion;
    if (!m) return;
    m.frame = 0;
    rt.cancel(m.timer);
    m.timer = null;
    sync(rt.vm);
    view.flushLayout?.();
    if (clock() - m.t0 >= EXPAND_TIME) {
      motion = null;
      sync(rt.vm);
      tell(false);
      arrowsSoon(); // (a panel opened or gone meanwhile: `opensItself`)
      return;
    }
    // (Each frame, and a timer for a window that gets no frames now, whichever comes first.)
    m.frame = rt.win.requestAnimationFrame(step);
    m.timer = rt.later(step, 50);
  }
  // The edge a pane's arrow is on, where its window is cut (along the axis it opens on first): across, a pane at the page's
  // end is cut past it, any other before it (a tile always past its end); down, always below: a window's top stays in view.
  function edgeOf(item: string, axis: Axis): SplitSide {
    if (axis === 'vertical') return 'bottom';
    if (host().paneTiles) return 'right';
    const el = page();
    const p = paneEl(item)?.getBoundingClientRect();
    // (At the page's end: no pane past it along that axis. The page's own box has the theme's border and padding.)
    const past = (q: DOMRect) => q.left >= p!.right - 1;
    const atEnd = !!p && !!el && !allPanes(el).some((q) => q.getAttribute('m-pane-id') !== item && past(q.getBoundingClientRect()));
    return atEnd ? 'right' : 'left';
  }
  // Each pane's arrow as it is now: on a pane that opening would widen (or lengthen), on its cut edge; on the one opened,
  // on the edge it was on, pointing back. Read again after each layout (the panes' sizes are the page's), each frame of
  // a divider's drag too, so an arrow comes and goes as its pane is cut, live (Tirth, 2026-12-20). Every pane's read
  // first, then drawn: a change to one never makes the page lay out again before the next is read.
  function arrows() {
    if (arrowsFrame) { rt.win.cancelAnimationFrame(arrowsFrame); arrowsFrame = 0; }
    moving();
    const split = shown();
    const el = page();
    if (!el) return;
    opensItself(split);
    const all = allPanes(el).map((p) => {
      const id = p.getAttribute('m-pane-id') ?? '';
      const pane = split ? paneById(split, id) : null;
      let at: { edge: SplitSide, back: boolean } | null = null;
      if (split && pane) {
        const other = !!opened && !drag && opened.split === split.id;
        if (other && opened!.item === id) at = { edge: opened!.edge, back: true };
        // (One cut because another is open has its arrow too, at once: Tirth, 2026-12-24.)
        else if (!motion) { const o = openedSizes(split, id, other); if (o) at = { edge: edgeOf(id, o.axis), back: false }; }
      }
      return [p, pane, at] as const;
    });
    for (const [p, pane, at] of all) arrow(p, pane, at);
  }
  // A new split's own drawing held back until its windows are in place (`m-moving`; the header's "Another split
  // shown"). Only in Margin's own window, once it has said its windows (never over a browser, nor in a page that hasn't
  // heard them); never for a divider dragged or a pane opening (the same panes: windows following).
  function moving() {
    const el = page();
    const split = shown();
    const frames = host().hostedFrames;
    const set = (on: boolean) => { if (el && on !== el.hasAttribute('m-moving')) { if (on) el.setAttribute('m-moving', ''); else el.removeAttribute('m-moving'); } };
    const done = (key: string) => { placedKey = key; if (movingFor) { rt.cancel(movingFor.timer); movingFor = null; } set(false); };
    if (!el || !split || !host().appWindow || !frames) { if (movingFor) { rt.cancel(movingFor.timer); movingFor = null; } set(false); return; }
    const panes = allPanes(el);
    const key = `${split.id}:${panes.map((p) => p.getAttribute('m-pane-id')).join(',')}`;
    if (key === placedKey) return set(false);
    // (Its panes covered by their own loaders while its windows come: nothing of the layout before is seen, Margin.app
    // lets each window through only once it's in its pane: the split drawn at once.)
    if (host().panesCover?.length) return done(key);
    const c = (rt.container as { host?: Element }).host?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    // (A pane kept whose window didn't open has none to wait for: its box is Margin's word.)
    const kept = host().panesUnopened ?? [];
    const boxes = panes.filter((p) => !kept.includes(p.getAttribute('m-pane-id') ?? '')).map((p) => { const b = p.getBoundingClientRect(); return { left: b.left - c.left, top: b.top - c.top, right: b.right - c.left, bottom: b.bottom - c.top }; });
    if (boxes.every((b) => b.right > b.left && b.bottom > b.top) && placedIn(boxes, frames)) return done(key);
    set(true);
    if (movingFor?.key !== key) {
      if (movingFor) rt.cancel(movingFor.timer);
      movingFor = { key, timer: rt.later(() => { if (movingFor?.key === key) { host().note?.(`split: ${split.id}: its windows not in place in ${MOVING_MAX_MS} ms: drawn anyway`); done(key); } }, MOVING_MAX_MS) };
    }
  }

  // A pane's arrow (`<m-pane-open>`, Margin's own element, never markup of the item's): `at` null, none.
  function arrow(p: HTMLElement, pane: Split['panes'][number] | null, at: { edge: SplitSide, back: boolean } | null) {
    let a = [...p.children].find((x) => x.localName === 'm-pane-open') as HTMLElement | undefined;
    if (!at || !pane) { a?.remove(); return; }
    if (!a) {
      a = doc.createElement('m-pane-open');
      a.setAttribute('role', 'button');
      p.appendChild(a);
    }
    if (a.getAttribute('m-edge') !== at.edge) a.setAttribute('m-edge', at.edge);
    if (at.back !== a.hasAttribute('m-opened')) { if (at.back) a.setAttribute('m-opened', ''); else a.removeAttribute('m-opened'); }
    const name = pane.title || pane.host || '';
    const label = at.back ? 'Back to the split’s sizes' : name ? `Open to fit ${name}` : 'Open to fit its app';
    if (a.getAttribute('aria-label') !== label) { a.setAttribute('aria-label', label); view.help(a, label); }
  }

  // ---- drawn ----

  // The tree's shape (its axes and its panes, in order): its elements made again when it changes.
  const shapeOf = (k: SplitKid): unknown => (typeof k === 'string' ? k : [k.axis, k.kids.map(shapeOf)]);
  // A node's elements made in `into`: its kids (each pane, each node's group) with a divider between each two.
  function build(into: HTMLElement, node: SplitNode, path: number[], panes: { n: number }) {
    const key = keyOf(path);
    node.kids.forEach((k, i) => {
      if (i > 0) {
        const d = doc.createElement('m-divider');
        d.setAttribute('m-index', String(i - 1));
        d.setAttribute('m-path', key);
        d.setAttribute('m-axis', along(node.axis));
        d.setAttribute('role', 'separator');
        d.setAttribute('tabindex', '0');
        d.setAttribute('aria-label', 'Resize panes');
        into.appendChild(d);
      }
      if (typeof k === 'string') {
        const p = doc.createElement('m-pane');
        p.setAttribute('m-index', String(panes.n++));
        into.appendChild(p);
      } else {
        const g = doc.createElement('m-split-group');
        g.setAttribute('m-path', keyOf([...path, i]));
        g.setAttribute('m-split', along(k.axis));
        into.appendChild(g);
        build(g, k, [...path, i], panes);
      }
    });
  }
  // (Each kid's least size as last written: read back, the engine's words for it aren't ours.)
  const mins = new WeakMap<Element, string>();
  const clear = (el: HTMLElement) => { for (const c of [...el.children]) if (c.localName === 'm-pane' || c.localName === 'm-divider' || c.localName === 'm-split-group') c.remove(); };

  // The page's place drawn as the split now: its tree, its panes, their order, ratios and least sizes, the focused one;
  // nothing new written when nothing changed.
  function sync(vm: ViewModel | null) {
    const el = page();
    if (!el) return;
    const split = shown(vm);
    if (!split) {
      if (opened || motion) { if (motion) { rt.win.cancelAnimationFrame(motion.frame); rt.cancel(motion.timer); motion = null; tell(false); } opened = null; }
      if (el.hasAttribute('m-split')) {
        el.removeAttribute('m-split');
        el.removeAttribute('m-split-id');
        clear(el);
        laidOut = '';
        shape = '';
        view.scheduleLayout();
      }
      return;
    }
    if (opened && opened.split !== split.id) opened = null;
    if (itself && host().paneOpens?.item !== itself.item) itself.gone = true;
    // (The arrows read after the layout this makes, whether or not anything below changes: an app's minimum may.)
    watch();
    arrowsSoon();
    const tree = treeOfSplit(split);
    const nodes = nodesOf(tree);
    const opening = host().paneLoading ?? null;
    const cover = host().panesCover ?? [];
    const kept = host().panesUnopened ?? [];
    const treeShape = JSON.stringify(shapeOf(tree));
    const sameShape = treeShape === shape && !!el.querySelector('m-pane');
    const open = sameShape ? openView(split) : null;
    const ratios = new Map(nodes.map(({ key, node }) => [key, ratiosFor(split, key, node)]));
    const key = JSON.stringify([split.id, treeShape, split.panes.map((p) => [p.id, p.active, p.url, p.title, p.host, p.icon, p.letter]), [...ratios], opening, cover, host().keysHeld ?? null,
      kept, host().paneWhys ?? null, rt.host.systemDark ?? null, open ? [...open.sizes] : null, appsKey(), bandOf(), !!host().safariBare, paneBars(), paneBars() ? barOf() : 0, floorsKey(split, el)]);
    if (key === laidOut && sameShape) return;
    laidOut = key;
    const axis = along(tree.axis);
    if (el.getAttribute('m-split') !== axis) el.setAttribute('m-split', axis);
    if (el.getAttribute('m-split-id') !== split.id) el.setAttribute('m-split-id', split.id);
    if (!sameShape) {
      clear(el);
      build(el, tree, [], { n: 0 });
      shape = treeShape;
    }
    const gap = gapOf(el);
    const edges = paneEdges(tree);
    for (const { key: k, node } of nodes) {
      const g = groupEl(k);
      if (!g) continue;
      const kids = kidsOf(g);
      const dividers = dividersOf(g);
      const r = ratios.get(k) ?? node.ratios;
      const sizes = open?.sizes.get(k) ?? null;
      const floors = node.kids.map((kid) => floorOf(split, kid, node.axis, gap));
      const gaps = nodeDividers(node, safariOf(split), gap, bandOf()).reduce((a, b) => a + b, 0);
      const [on, off] = node.axis === 'horizontal' ? ['min-width', 'min-height'] : ['min-height', 'min-width'];
      let acc = 0;
      node.kids.forEach((kid, i) => {
        const e = kids[i];
        if (!e) return;
        const s = e.style;
        // (Opened, or moving: each kid's size as a weight of the room, none held at its floor; else, and in a node the opened
        // one isn't in, the ratios. A pane of one beside it fell below its least size there and left the split, 2026-12-24.)
        const grow = String(sizes ? Math.round(Math.max(0, sizes[i] ?? 0) * 100) / 100 : round4(r[i] ?? 1 / node.kids.length));
        if (s.flexGrow !== grow) s.flexGrow = grow;
        const min = sizes ? '0px' : floorCss(floors, i, gaps);
        if (mins.get(e) !== on + min) { mins.set(e, on + min); s.setProperty(on, min); }
        if (s.getPropertyValue(off)) s.removeProperty(off);
        if (i < node.kids.length - 1) {
          acc += r[i] ?? 1 / node.kids.length;
          const d = dividers[i];
          if (!d) return;
          // (In a column: a band above a Safari pane at the top of the kid below.)
          const below = node.axis === 'vertical' ? topPanes(node.kids[i + 1]).map((id) => paneById(split, id)).find((p) => !!p && banded(p)) ?? null : null;
          band(d, below);
          const orient = node.axis === 'horizontal' ? 'vertical' : 'horizontal';
          if (d.getAttribute('aria-orientation') !== orient) d.setAttribute('aria-orientation', orient);
          const now = String(Math.round(acc * 100));
          if (d.getAttribute('aria-valuenow') !== now) { d.setAttribute('aria-valuenow', now); d.setAttribute('aria-valuemin', '0'); d.setAttribute('aria-valuemax', '100'); }
        }
      });
    }
    const leaves = leavesOf(tree);
    for (const p of allPanes(el)) {
      // (Its pane by its place among them: the tree's leaves in order.)
      const id = leaves[Number(p.getAttribute('m-index'))];
      const pane = id == null ? null : paneById(split, id);
      if (!pane || id == null) continue;
      if (p.getAttribute('m-pane-id') !== id) p.setAttribute('m-pane-id', id);
      if (pane.active) { if (!p.hasAttribute('m-focused')) p.setAttribute('m-focused', ''); } else if (p.hasAttribute('m-focused')) p.removeAttribute('m-focused');
      // (Its window opening beside the panes shown, or the split's panes covered while its windows come: its loader.)
      const loading = opening && opening.item === id ? opening : cover.find((c) => c.item === id) ?? null;
      loader(p, loading ? loading.name : null, loading?.bundleId ?? null);
      unopened(p, !loading && kept.includes(id) ? paneCard(pane.title || pane.host || '', browserOf(pane.tabId), host().paneWhys?.[id] ?? '') : null);
      const clip = maskClip(edges.get(id) ?? { top: true, right: true, bottom: true, left: true });
      if (p.style.getPropertyValue('--m-pane-clip') !== clip) p.style.setProperty('--m-pane-clip', clip);
    }
    view.scheduleLayout();
  }

  const tell = (on: boolean) => {
    if (!on) view.flushLayout?.();
    rt.resizePage(on);
    rt.host.perform?.('split.resizing', { on });
  };
  const save = (split: Split, path: number[], ratios: number[]) => {
    const norm = ratios.map(round4);
    held = { split: split.id, key: keyOf(path), ratios: norm, until: Date.now() + 2000 };
    rt.dispatch('split.resize', { split: split.id, ratios: norm, path }, 'behavior');
  };
  // New ratios for a node drawn now (a key, a double-click: no drag), measured and saved.
  const set = (split: Split, path: number[], ratios: number[]) => {
    held = { split: split.id, key: keyOf(path), ratios: ratios.map(round4), until: Date.now() + 2000 };
    sync(rt.vm);
    view.flushLayout?.();
    save(split, path, ratios);
  };

  // A divider of the split shown (the page's or a group's in it), with its node.
  const dividerAt = (target: EventTarget | null) => {
    const el = page();
    const d = (target as Element | null)?.closest?.('m-divider') as HTMLElement | null;
    if (!el || !d || !el.contains(d)) return null;
    const g = d.parentElement;
    if (!g || (g !== el && g.localName !== 'm-split-group')) return null;
    const key = d.getAttribute('m-path') ?? '';
    const path = key === '' ? [] : key.split('.').map(Number);
    return { d, key, path };
  };
  const nodeOf = (split: Split, path: number[]) => nodesOf(treeOfSplit(split)).find((n) => n.key === keyOf(path))?.node ?? null;

  // A pane's arrow pressed: it opens to fit its app, and its pane is focused (`split.focus`, its tab); the opened one's,
  // the split back at its sizes.
  rt.listen(rt.container, 'pointerdown', (e: PointerEvent) => {
    const a = (e.target as Element | null)?.closest?.('m-pane-open');
    const p = a?.parentElement;
    const split = shown();
    if (e.button !== 0 || !a || !p || p.localName !== 'm-pane' || !page()?.contains(p) || !split || drag) return;
    e.preventDefault();
    e.stopPropagation();
    const item = p.getAttribute('m-pane-id') ?? '';
    const pane = paneById(split, item);
    if (!pane) return;
    if (a.hasAttribute('m-opened')) { openPane(null); return; }
    openPane(item, (a.getAttribute('m-edge') as SplitSide | null) ?? 'right');
    if (!pane.active) rt.dispatch('split.focus', pane.tabId, 'behavior');
  }, true);
  // The arrows read again once the page has laid out (one frame at most, never more than one asked).
  let arrowsFrame = 0;
  function arrowsSoon() {
    if (arrowsFrame) return;
    arrowsFrame = rt.win.requestAnimationFrame(() => { arrowsFrame = 0; arrows(); });
  }
  // (The page area resized, by the sidebar's edge or the window: the panes' sizes change without the state's.)
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => arrowsSoon()) : null;
  let watched: Element | null = null;
  const watch = () => { const el = page(); if (el && el !== watched) { if (watched) sized?.unobserve(watched); sized?.observe(el); watched = el; } };
  rt.listen(rt.container, 'pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || drag) return;
    const at = dividerAt(e.target);
    const split = shown();
    const el = page();
    if (!at || !split || !el) return;
    const node = nodeOf(split, at.path);
    if (!node) return;
    e.preventDefault();
    e.stopPropagation();
    try { at.d.setPointerCapture(e.pointerId); } catch {}
    // (A pane opened: the drag starts from the sizes shown, and those are what it saves.)
    if (motion) { rt.win.cancelAnimationFrame(motion.frame); rt.cancel(motion.timer); motion = null; tell(false); }
    const previous = opened;
    opened = null;
    const index = Number(at.d.getAttribute('m-index'));
    const now = sizesOf(at.key, node.axis);
    const total = now.reduce((a, b) => a + b, 0) || 1;
    const gap = gapOf(el);
    const axis = along(node.axis);
    drag = { el: at.d, previous, pointerId: e.pointerId, key: at.key, path: at.path, axis, index, start: axis === 'row' ? e.clientX : e.clientY, sizes: now, floors: node.kids.map((k) => floorOf(split, k, node.axis, gap)), ratios: now.map((s) => s / total), told: false, split: split.id, snapped: false, at: e.timeStamp, pos: axis === 'row' ? e.clientX : e.clientY, speed: 0 };
    at.d.setAttribute('m-dragging', '');
    view.rootElement()?.classList.add('m-split-resizing');
  }, true);
  rt.listen(rt.container, 'pointermove', (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const split = shown();
    if (!split || split.id !== drag.split) return;
    const k = rt.scale?.() || 1;
    const pos = drag.axis === 'row' ? e.clientX : e.clientY;
    const delta = (pos - drag.start) * k;
    // (Its speed (pt/s) from the move before: the snap's haptic only for a slow drag, Arc's.)
    const dt = (e.timeStamp - drag.at) / 1000;
    if (dt > 0) { drag.speed = Math.abs(pos - drag.pos) * k / dt; drag.at = e.timeStamp; drag.pos = pos; }
    const next = dragRatios(drag.sizes, drag.floors, drag.index, delta, SNAP);
    const total = drag.sizes.reduce((a, b) => a + b, 0);
    const pairNow = (next[drag.index] + next[drag.index + 1]) * total;
    const snapped = Math.abs(next[drag.index] * total - pairNow / 2) < 0.5 && Math.abs(drag.sizes[drag.index] + delta - pairNow / 2) > 0.5;
    if (snapped && !drag.snapped && drag.speed <= SNAP_HAPTIC_SPEED) rt.host.perform?.('haptic.alignment');
    drag.snapped = snapped;
    if (sameRatios(next, drag.ratios) && next.every((v, i) => v === drag!.ratios[i])) return;
    drag.ratios = next;
    if (!drag.told) { drag.told = true; tell(true); }
    // (At most once a frame: the newest wins, drawn and measured in that frame; a timer too, for a window that gets no
    // frames now, whichever comes first.)
    if (frame) return;
    const apply = () => {
      if (!frame) return;
      rt.win.cancelAnimationFrame(frame);
      rt.cancel(timer);
      frame = 0;
      if (!drag) return;
      const { el, index, ratios } = drag;
      if (pair && el.isConnected && pair[0].isConnected && pair[1].isConnected) {
        pair[0].style.flexGrow = String(round4(ratios[index]));
        pair[1].style.flexGrow = String(round4(ratios[index + 1]));
        let acc = 0;
        for (let i = 0; i <= index; i++) acc += ratios[i];
        const now = String(Math.round(acc * 100));
        if (el.getAttribute('aria-valuenow') !== now) el.setAttribute('aria-valuenow', now);
        laidOut = ''; // A release back at the first frame's ratios must still reconcile.
      } else {
        sync(rt.vm);
        const group = el.parentElement;
        const kids = group && el.isConnected ? kidsOf(group) : [];
        pair = kids.length === ratios.length && kids[index + 1] ? [kids[index], kids[index + 1]] : null;
      }
      view.flushLayout?.();
      // (The arrows in the same frame as the sizes they're read from: live as the divider moves, never a frame behind.)
      arrows();
    };
    frame = rt.win.requestAnimationFrame(apply);
    timer = rt.later(apply, 50);
  });
  function end(commit: boolean) {
    if (!drag) return;
    const { el, previous, pointerId, told, ratios, split: id, key, path } = drag;
    drag = null;
    pair = null;
    try { el.releasePointerCapture(pointerId); } catch {}
    el.removeAttribute('m-dragging');
    view.rootElement()?.classList.remove('m-split-resizing');
    if (frame) { rt.win.cancelAnimationFrame(frame); rt.cancel(timer); frame = 0; }
    if (!told || !commit) opened = previous;
    if (!told) return;
    const split = shown();
    const saveTo = commit && split?.id === id && el.isConnected ? split : null;
    if (saveTo) held = { split: id, key, ratios: ratios.map(round4), until: Date.now() + 2000 };
    // A release may beat the scheduled frame. A cancellation instead lays
    // out the last committed ratios, including after a pointer reversal.
    laidOut = '';
    sync(rt.vm);
    tell(false);
    if (saveTo) save(saveTo, path, ratios);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    rt.listen(rt.container, type, (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointerId) end(type === 'pointerup');
    });
  }
  rt.listen(rt.win, 'keydown', (e: KeyboardEvent) => {
    if (drag && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
  }, true);
  rt.listen(rt.win, 'blur', () => end(false));
  rt.listen(doc, 'visibilitychange', () => { if (doc.hidden) end(false); });
  rt.listen(rt.container, 'dblclick', (e: MouseEvent) => {
    const split = shown();
    const at = dividerAt(e.target);
    const node = at && split ? nodeOf(split, at.path) : null;
    if (!at || !split || !node) return;
    e.preventDefault();
    e.stopPropagation();
    set(split, at.path, equalRatios(node.kids.length));
  });
  // A kept pane's button: Try Again picks the pane, the split shown again (its window asked again); another its card's own.
  const press = (pane: Split['panes'][number], el: Element) => {
    const again = () => { rt.dispatch('split.focus', pane.tabId, 'behavior'); };
    const card = paneCards.get(el);
    if (card) rt.runCard(card, again); else again();
  };
  const retryOf = (target: EventTarget | null) => {
    const r = (target as Element | null)?.closest?.('m-pane-retry');
    const p = r?.parentElement?.parentElement;
    const split = shown();
    if (!r || !p || p.localName !== 'm-pane' || !page()?.contains(p) || !split) return null;
    const pane = paneById(split, p.getAttribute('m-pane-id') ?? '');
    return pane ? { pane, el: p } : null;
  };
  rt.listen(rt.container, 'click', (e: MouseEvent) => {
    const at = e.button === 0 ? retryOf(e.target) : null;
    if (!at) return;
    e.preventDefault();
    e.stopPropagation();
    press(at.pane, at.el);
  }, true);
  rt.listen(rt.container, 'keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const at = retryOf(e.target);
    if (!at) return;
    e.preventDefault();
    e.stopPropagation();
    press(at.pane, at.el);
  }, true);
  rt.listen(rt.container, 'keydown', (e: KeyboardEvent) => {
    const at = dividerAt(e.target);
    const split = shown();
    const el = page();
    const node = at && split ? nodeOf(split, at.path) : null;
    if (!at || !split || !el || !node || drag) return;
    const index = Number(at.d.getAttribute('m-index'));
    const now = sizesOf(at.key, node.axis);
    const total = now.reduce((a, b) => a + b, 0) || 1;
    const gap = gapOf(el);
    const floors = node.kids.map((k) => floorOf(split, k, node.axis, gap));
    const back = node.axis === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
    const on = node.axis === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
    let delta: number | null = null;
    if (e.key === back) delta = -(e.shiftKey ? BIG_STEP : STEP) * total;
    else if (e.key === on) delta = (e.shiftKey ? BIG_STEP : STEP) * total;
    else if (e.key === 'Home') delta = -total;
    else if (e.key === 'End') delta = total;
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); return set(split, at.path, equalRatios(node.kids.length)); }
    if (delta == null) return;
    e.preventDefault();
    e.stopPropagation();
    set(split, at.path, dragRatios(now, floors, index, delta));
  });

  // ---- a sidebar row dropped on the page (docs/FLEX-SPLIT.md steps 2, 3) ----

  // The mark of where it goes: Margin's own element over the page (`m-kind`: side, beside, replace), drawn by the
  // theme's CSS (themes/README.md `m-drop-zone`); none: null.
  let dropMark: HTMLElement | null = null;
  // A drop on the page sent, its mark kept until the page shows it: the dropped row's id and item, what to do once it's
  // shown (the drag's copy fades), the fallback's timer.
  let handoff: { tab: unknown, item: string | null, known: Set<string>, done: (() => void) | null, timer: ReturnType<typeof setTimeout> } | null = null;
  // The dragged row's item: its id (an open one's UI number, else a kept item's id), its item's id, its address.
  function rowItem(id: unknown) {
    const st: any = rt.state;
    const live = typeof id === 'number' ? st?.tabs?.[id] : null;
    const kept = typeof id === 'string' ? st?.keptTabs?.[id] : null;
    if (!live && !kept) return null;
    return { id: id as number | string, item: String(live?.mid ?? kept?.id ?? id), url: String(live?.url ?? kept?.url ?? '') };
  }
  // A pin's or favorite's open page (its tab), null: not open.
  function openPageOf(kind: string, id: unknown): number | string | null {
    const rows = kind === 'pin' ? rt.vm?.space?.pins : rt.vm?.favorites.items;
    return rows?.find((r) => r.id === id)?.tabId ?? null;
  }
  // The same of any row that drops on the page: a pin or favorite that isn't open has no item yet (`item`, `tab` null).
  function dropped(kind: string, id: unknown): { tab: number | string | null, item: string | null, url: string } | null {
    if (kind === 'tab') { const it = rowItem(id); return it && { tab: it.id, item: it.item, url: it.url }; }
    if (kind !== 'pin' && kind !== 'favorite') return null;
    const own = ((kind === 'pin' ? rt.state?.pins : rt.state?.favorites) ?? []).find((x) => x.id === id);
    if (!own) return null;
    const open = rowItem(openPageOf(kind, id));
    return open ? { tab: open.id, item: open.item, url: open.url } : { tab: null, item: null, url: own.url ?? '' };
  }
  // What a drop's argument names (`split.drop`, `split.dropPin`, `split.dropFavorite`; the drag's own has a `tab` and its kind).
  const droppedBy = (arg: any) => (arg.pin != null ? dropped('pin', arg.pin) : arg.favorite != null ? dropped('favorite', arg.favorite)
    : dropped('tab', arg.tab) ?? dropped('pin', arg.tab) ?? dropped('favorite', arg.tab));
  // A box as dropPlace takes it.
  const boxOf = (e: Element): DropBox => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height }; };
  /**
   * Where a dragged row dropped at `x`, `y` (page pixels) goes: the `split.drop` it runs, with the mark's kind and box;
   * null: not on the page, or not one a drop takes. Only a tab's, pin's or favorite's row (open or not, the rows Add to
   * Split View is on), only in Margin's own window with a window hosted in the page area, never one of Margin's own pages,
   * the item shown, or a pane of the split shown.
   */
  function dropAt(x: number, y: number, row: { kind: string, id: unknown }) {
    const h = host();
    const vm = rt.vm;
    const el = page();
    if (!h.appWindow || !h.pageHosted || !vm || !el || vm.window?.pageOutside || drag) return null;
    const it = dropped(row.kind, row.id), id = row.id as number | string;
    if (!it || /^margin:/i.test(it.url)) return null;
    const split = shown();
    if (split) {
      if (it.item != null && split.panes.some((p) => p.tabId === it.tab || String(p.id) === it.item)) return null;
      // (Every pane's box, in the tree's order, and its pane's place in the split's: what the drop names.)
      const leaves = leavesOf(treeOfSplit(split));
      const panes = allPanes(el).sort((a, b) => Number(a.getAttribute('m-index')) - Number(b.getAttribute('m-index')));
      const place = dropPlace(panes.map(boxOf), false, x, y, split.panes.length < (maxPanes(rt.state) ?? Infinity));
      if (!place) return null;
      const pane = split.panes.findIndex((p) => String(p.id) === leaves[place.pane]);
      if (pane < 0) return null;
      return { kind: place.kind, rect: place.rect, drop: { tab: id, split: split.id, nextTo: null, pane, side: place.side } };
    }
    const front = vm.tab;
    if (front?.id == null || /^margin:/i.test(front.url ?? '')) return null;
    if (it.item != null && (front.id === it.tab || (rt.state as any)?.tabs?.[front.id]?.mid === it.item)) return null;
    const place = dropPlace([boxOf(el)], true, x, y);
    if (!place) return null;
    return { kind: place.kind, rect: place.rect, drop: { tab: id, split: null, nextTo: front.id, pane: null, side: place.side } };
  }
  // Whether `x`, `y` is over the page area where a row may drop (Margin's own window, a window hosted there).
  function onPage(x: number, y: number) {
    const h = host();
    const el = page();
    if (!h.appWindow || !h.pageHosted || !el || rt.vm?.window?.pageOutside) return false;
    const b = el.getBoundingClientRect();
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }
  // The mark drawn where `place` goes (null: taken away). Its box in Margin's pixels (the page's zoom: rt.scale). (A
  // drop's mark still kept: let go first.) `from`: the row dragged; its sidebar out over the page lies over the mark too.
  function markDrop(place: { kind: string, rect: DropBox } | null, from?: Element | null) {
    if (handoff) endHandoff();
    if (!place) { dropMark?.remove(); dropMark = null; return; }
    const root = view.rootElement();
    if (!root) return;
    if (!dropMark || !dropMark.isConnected) {
      dropMark = doc.createElement('m-drop-zone');
      dropMark.setAttribute('aria-hidden', 'true');
      root.appendChild(dropMark);
    }
    const k = rt.scale?.() || 1;
    const r = place.rect;
    let bar = from ?? null;
    while (bar && bar.parentElement !== root) bar = bar.parentElement;
    const b = bar?.getBoundingClientRect();
    const under = !!b && b.left < r.left + r.width && b.right > r.left && b.top < r.top + r.height && b.bottom > r.top;
    if (under && dropMark.nextSibling !== bar) root.insertBefore(dropMark, bar);
    dropMark.style.zIndex = under ? doc.defaultView!.getComputedStyle(bar!).zIndex : '';
    dropMark.setAttribute('m-kind', place.kind);
    Object.assign(dropMark.style, { left: `${r.left * k}px`, top: `${r.top * k}px`, width: `${r.width * k}px`, height: `${r.height * k}px` });
  }
  /**
   * A drop on the page sent (`split.drop`'s argument): its mark stays, so the screen Margin.app holds while the drop's
   * windows come still shows where it goes, and goes once the page shows it: the split shown has the dropped row's pane,
   * or its panes are covered by their loaders (`panesCover`); HANDOFF_MS at most. Then `done` (the drag's copy fades).
   * Whether there's a mark to keep.
   */
  function keepDrop(arg: { tab: unknown } | null, done: () => void) {
    if (handoff) endHandoff();
    if (!dropMark?.isConnected || !arg) return false;
    const it = droppedBy(arg), front = rowItem(rt.vm?.tab?.id)?.item;
    // (A pin or favorite that isn't open: its page is the pane that wasn't there before.)
    const known = new Set([...(shown()?.panes ?? []).map((p) => String(p.id)), ...(front ? [front] : [])]);
    handoff = { tab: it?.tab ?? null, item: it?.item ?? null, known, done, timer: rt.later(endHandoff, HANDOFF_MS) };
    return true;
  }
  function endHandoff() {
    const h = handoff;
    if (!h) return;
    handoff = null;
    rt.cancel(h.timer);
    dropMark?.remove();
    dropMark = null;
    h.done?.();
  }
  // Each redraw: the drop shown yet (its pane in the split shown, or the panes' loaders up)?
  function handedOver(vm: ViewModel | null) {
    const h = handoff;
    if (!h) return;
    const split = shown(vm);
    const there = (p: Split['panes'][number]) => (h.item == null ? !h.known.has(String(p.id)) : p.tabId === h.tab || String(p.id) === h.item);
    if (host().panesCover?.length || split?.panes.some(there)) endHandoff();
  }
  // Why a drop's panes (`split.drop`'s argument) can't be laid out, null: they can: the tree it would make, each pane at
  // its least size, as an add's (refusesAdd).
  function refusesDrop(arg: any): string | null {
    const h = host();
    const vm = rt.vm;
    if (!h.appWindow || !vm || !h.layout || !arg) return null;
    const it = droppedBy(arg), own = it?.item ?? 'new';
    if (!it) return null;
    const urls: Record<string, string> = { [own]: it.url };
    let tree: SplitKid | null;
    if (arg.split != null) {
      const split = vm.split;
      if (!split || split.id !== arg.split) return null;
      for (const p of split.panes) urls[String(p.id)] = p.url ?? '';
      const target = String(split.panes[arg.pane]?.id ?? '');
      const t = treeOfSplit(split);
      tree = arg.side === 'middle' ? mapLeaves(t, (l) => (l === target ? own : l)) : besideLeaf(t, target, arg.side, own);
    } else {
      const front = vm.tab;
      if (!front) return null;
      const shownOne = String((rt.state as any)?.tabs?.[front.id as number]?.mid ?? front.id);
      urls[shownOne] = front.url ?? '';
      tree = besideLeaf({ axis: 'horizontal', kids: [shownOne], ratios: [1] }, shownOne, arg.side, own);
    }
    if (!tree || typeof tree === 'string') return null;
    return fits(tree, urls, true) ? null : arg.side === 'middle' ? 'Not enough room for this pane' : 'Not enough room for another pane';
  }

  // ---- keys: the pane beside the focused one (docs/FLEX-SPLIT.md step 4) ----

  // The focused pane's index among the split's panes and its neighbour's toward `dir` (by their boxes), else null.
  function neighbour(dir: SplitSide): { split: Split, from: number, to: number } | null {
    const split = shown();
    const el = page();
    if (!split || !el || drag) return null;
    const leaves = leavesOf(treeOfSplit(split));
    const panes = allPanes(el).sort((a, b) => Number(a.getAttribute('m-index')) - Number(b.getAttribute('m-index')));
    const focused = split.panes.find((p) => p.active);
    const at = focused ? leaves.indexOf(String(focused.id)) : -1;
    if (at < 0) return null;
    const next = paneToward(panes.map(boxOf), at, dir);
    if (next < 0) return null;
    const from = split.panes.findIndex((p) => String(p.id) === leaves[at]);
    const to = split.panes.findIndex((p) => String(p.id) === leaves[next]);
    return from >= 0 && to >= 0 ? { split, from, to } : null;
  }
  /** The pane beside the focused one toward `dir` focused (its tab: `split.focus`). Whether there was one. */
  function focusToward(dir: SplitSide) {
    const n = neighbour(dir);
    if (!n) return false;
    rt.dispatch('split.focus', n.split.panes[n.to].tabId, 'behavior');
    return true;
  }
  /** The focused pane moved toward `dir`: it and the pane there trade places (`split.swapPanes`). Whether it moved. */
  function moveToward(dir: SplitSide) {
    const n = neighbour(dir);
    if (!n) return false;
    return !!rt.dispatch('split.swapPanes', { split: n.split.id, a: n.from, b: n.to }, 'behavior');
  }

  return {
    afterRender(vm: ViewModel) {
      pair = null;
      if (drag) {
        const current = shown(vm);
        if (!drag.el.isConnected || current?.id !== drag.split || JSON.stringify(shapeOf(treeOfSplit(current))) !== shape) end(false);
      }
      if (!drag) sync(vm);
      handedOver(vm);
    },
    focusToward,
    moveToward,
    selectionAxis(panes: { id: string, url: string }[]) {
      const urls = Object.fromEntries(panes.map(p => [p.id, p.url]));
      const kids = panes.map(p => p.id);
      const ratios = kids.map(() => 1 / kids.length);
      for (const axis of ['horizontal', 'vertical'] as const) {
        if (fits({ axis, kids, ratios }, urls)) return axis;
      }
      return null;
    },
    dropAt,
    onPage,
    markDrop,
    keepDrop,
    /** Whether a drop's mark is kept, waiting for the page to show it (tests). */
    keepingDrop: () => handoff != null,
    refusesDrop,
    openPageOf,
    busy: () => drag != null,
    /** The page area's least width while a split is shown (each pane's floor and the gaps): the sidebar's edge stops
     *  there (behaviors/resize.ts). 0: none. */
    floor() {
      const split = shown();
      const el = page();
      if (!split || !el) return 0;
      const width = (own?: PaneFloor) => treeMin(treeOfSplit(split), 'horizontal', least(), safariOf(split), gapOf(el), bandOf(), own);
      const room = roomOf(), all = width(floorsOf());
      // (No room for them all as it is: they'd hold the edge where it stands.)
      return !room || all <= room.width + 0.5 ? all : width();
    },
    /**
     * Why `tabId` can't be added to a split, null: it can (as far as the page can say). Said as a toast. Only in
     * Margin's own window, where the panes are laid out; the library refuses the rest (its most panes, one space, an
     * app once). A library item (every row in Margin's window) is added as Margin's core adds it: to the split of the
     * item the core pairs it with (the state's `picks.splitWith`), or a new split of that one and it, in that order;
     * the core's most panes (`splitLimits`). None said: let through (the core's answer shows what it does).
     */
    refusesAdd(tabId: unknown): string | null {
      const h = host();
      const vm = rt.vm;
      const g = h.layout;
      if (!h.appWindow || !vm || !g) return null;
      const st: any = rt.state;
      // (Every library item's address: the closed ones (`keptTabs`), and the ones open in Margin's window, rows of a
      // number there (HostedSession `liveTab`: `mid` the item).)
      const urls: Record<string, string> = {};
      for (const k of Object.values(st?.keptTabs ?? {}) as any[]) if (k && typeof k.id === 'string') urls[k.id] = String(k.url ?? '');
      for (const t of Object.values(st?.tabs ?? {}) as any[]) if (t && typeof t.mid === 'string' && !(t.mid in urls)) urls[t.mid] = String(t.url ?? '');
      // (Its item: by its id, or, open in Margin's window, by its row's number (the menu names it so): that row's `mid`.)
      const mid = typeof tabId === 'string' ? tabId : typeof tabId === 'number' ? st?.tabs?.[tabId]?.mid : null;
      const item = typeof mid === 'string' && mid in urls ? mid : null;
      const most = maxPanes(st);
      const full = `A split view has ${most} panes at most`;
      // (Added last among its root's kids, as the library adds it.)
      const added = (t: SplitNode, id: string): SplitNode => ({ ...t, kids: [...t.kids, id], ratios: [...t.kids, id].map(() => 1) });
      let tree: SplitNode;
      const room: Record<string, string> = {};
      if (item) {
        // (Each pane's address names its app for the log and its band, stacked.)
        const partner = splitWith(st, item);
        if (!partner) return null; // (the library's to refuse: no second item, or none said)
        const group = ((st?.splits ?? []) as { panes: string[], axis?: string, ratios?: number[], tree?: unknown }[]).find((x) => x.panes.includes(partner)) ?? null;
        if (group?.panes.includes(item)) return null;
        if (group && most != null && group.panes.length >= most) return full;
        for (const id of group ? group.panes : [partner]) room[String(id)] = urls[id] ?? '';
        room[item] = urls[item];
        tree = added(group ? treeOf(group) : { axis: 'horizontal', kids: [partner], ratios: [1] }, item);
      } else {
        // (A row of no library item (a page test's browser tabs): the split shown, or the tab in front, and it.)
        const split = vm.split;
        if (split && split.panes.some((p) => p.tabId === tabId || String(p.id) === String(tabId))) return null;
        if (split && most != null && split.panes.length >= most) return full;
        room[String(tabId)] = typeof tabId === 'number' ? st?.tabs?.[tabId]?.url ?? '' : '';
        if (split) for (const p of split.panes) room[String(p.id)] = p.url ?? '';
        else room[String(vm.tab?.id ?? 'front')] = vm.tab?.url ?? '';
        tree = added(split ? treeOfSplit(split) : { axis: 'horizontal', kids: [String(vm.tab?.id ?? 'front')], ratios: [1] }, String(tabId));
      }
      return fits(tree, room, true) ? null : 'Not enough room for another pane';
    },
    /**
     * Why a new page at `url` can't come in as a pane (a palette row taken with ⌥⏎, Arc's: the core makes its item and
     * adds it as `refusesAdd`'s are added), null: it can, as far as the page can say. A new item is split with the item
     * in front (the core's pair for an item used never: its space's item used last), in that one's split if it has one.
     */
    refusesNewPane(url: string): string | null {
      const h = host();
      const vm = rt.vm;
      if (!h.appWindow || !vm?.tab || !h.layout) return null;
      const st: any = rt.state;
      const front = vm.tab.id;
      const partner = typeof front === 'string' ? front : st?.tabs?.[front as number]?.mid;
      if (typeof partner !== 'string' || !partner) return null;
      const most = maxPanes(st);
      const group = ((st?.splits ?? []) as { panes: string[], axis?: string, ratios?: number[], tree?: unknown }[]).find((x) => x.panes.includes(partner)) ?? null;
      if (group && most != null && group.panes.length >= most) return `A split view has ${most} panes at most`;
      const urls: Record<string, string> = {};
      for (const k of Object.values(st?.keptTabs ?? {}) as any[]) if (k && typeof k.id === 'string') urls[k.id] = String(k.url ?? '');
      for (const t of Object.values(st?.tabs ?? {}) as any[]) if (t && typeof t.mid === 'string' && !(t.mid in urls)) urls[t.mid] = String(t.url ?? '');
      // (The new page's pane, by a name no item has.)
      const fresh = '\u0000new';
      const room: Record<string, string> = { [fresh]: String(url ?? '') };
      for (const id of group ? group.panes : [partner]) room[String(id)] = urls[id] ?? '';
      const base: SplitNode = group ? treeOf(group) : { axis: 'horizontal', kids: [partner], ratios: [1] };
      const tree: SplitNode = { ...base, kids: [...base.kids, fresh], ratios: [...base.kids, fresh].map(() => 1) };
      return fits(tree, room, true) ? null : 'Not enough room for another pane';
    },
    /**
     * Why the split shown can't be turned now (stacked, or put side by side), null: it can: its panes turned, each at
     * its least size, wouldn't fit the page area. Said as a toast.
     */
    refusesAxis(splitId: unknown): string | null {
      const h = host();
      const split = rt.vm?.split;
      if (!h.appWindow || !split || !h.layout || (splitId != null && String(splitId) !== split.id)) return null;
      const urls = Object.fromEntries(split.panes.map((p) => [String(p.id), p.url ?? '']));
      const tree = turned(treeOfSplit(split)) as SplitNode;
      return fits(tree, urls) ? null
        : tree.axis === 'vertical' ? 'Not enough room to stack these panes' : 'Not enough room for these panes side by side';
    },
    destroy() {
      end(false);
      if (frame) { rt.win.cancelAnimationFrame(frame); rt.cancel(timer); }
      if (motion) { rt.win.cancelAnimationFrame(motion.frame); rt.cancel(motion.timer); motion = null; }
      if (arrowsFrame) rt.win.cancelAnimationFrame(arrowsFrame);
      if (movingFor) rt.cancel(movingFor.timer);
      sized?.disconnect();
      markDrop(null);
    },
  };

  // Whether a tree of these panes (`urls`: each pane's address, by its id), each at its least size, fits the page area
  // both ways with the gaps between them (bands above Safari panes counted, in columns).
  // `said`: the check told to Margin.app's log (an add: each pane's app, the room, the answer), to read the real
  // screen's inputs back (2026-11-21 19:32: Notes let in beside a Safari tab where they couldn't fit).
  function fits(tree: SplitNode, urls: Record<string, string>, said = false) {
    const room = roomOf();
    const panes = leavesOf(tree);
    if (!room) { if (said) host().note?.(`split add: no layout from Margin.app yet: let through (${panes.length} panes)`); return true; }
    const at = paneLeast(rt.state);
    if (!at) { if (said) host().note?.(`split add: no pane's least from Margin's core yet: let through (${panes.length} panes)`); return true; }
    const { width, height } = room;
    const el = page();
    const gap = el ? gapOf(el) : SPLIT_GAP;
    const safari = (id: string) => banded({ url: urls[id] ?? '' });
    // (Each pane's own floor too: a window-mode window that can't be made smaller, §4c.)
    const own = floorsOf();
    const needW = treeMin(tree, 'horizontal', at, safari, gap, bandOf(), own);
    const needH = treeMin(tree, 'vertical', at, safari, gap, bandOf(), own);
    const ok = needW <= width + 0.5 && needH <= height + 0.5;
    if (said) host().note?.(`split add: ${panes.map((id) => `${appKeyOf(urls[id])}${urls[id] ? '' : ' (no address)'}`).join(' + ')} need ${Math.round(needW)}×${Math.round(needH)} in ${Math.round(width)}×${Math.round(height)} (${tree.axis}): ${ok ? 'fits' : 'refused'}; ${own ? `floors: ${Object.entries(host().paneFloors ?? {}).map(([k, f]) => `${k} ${f[0]}×${f[1]}`).join(', ')}; ` : ''}apps known: ${Object.keys(host().appMinimums ?? {}).join(', ') || 'none'}`);
    return ok;
  }
}
