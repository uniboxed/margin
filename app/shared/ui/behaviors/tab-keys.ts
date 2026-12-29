// The next/previous-tab keys (⌘⌥↓/↑, or whatever Settings has), in Margin's own window: from the row stood on to the one
// after or before it in the sidebar's line (shared/view.ts tabLine: the favorites, the pins with the folders' own, the
// tabs), over either end. The app hands the page each press (host/overlay.ts `command`, the menu's Next Tab the same
// way), and the highlight is moved here at once.
//
// A row whose page is open is switched to at each press. One whose page isn't (a favorite, a pin, a tab asleep) is
// opened as its click opens it: at once on a single press; in a run of them (a held key, or a press soon after another)
// it's only gone past, highlighted with nothing asked for (runtime.ts `pass`), and opened once the run rests on it. A
// key held over ten closed pins opens the one it stops at, not ten pages or apps. (margin-core has a like rule for an
// app that isn't running, session/requests.rs `passed_over`: the one the first press asked for is started only if the
// keys go no further. It counts from the key, so the one rested on doesn't wait twice.)
//
// A held key repeats faster than a highlight is drawn (reported 2026-11-08: "when i stop holding it, it still keeps
// moving"): the presses that come are added up and taken once a frame, one move for where they end, so none wait in
// line and it stops as the key is let go.
//
// Anything else in between (a click, another action, a space switch, the page in front closed or changed by something
// else) ends the run: what was waiting is dropped, and the next press goes from what's in front.
import * as V from '../../../../extension/shared/view.ts';
import type { Rt } from '../runtime.ts';
import type { ViewModel } from '../view-model.ts';
import { itemOfRow } from '../picks.ts';

/** A press this soon after another is in one run with it (a held key's always are). */
export const RUN_MS = 300;
/** A run rests on a row after this long with no press: its page is opened then. */
export const REST_MS = 250;
// Each press goes on from the row before it for this long, whatever is drawn; later, while that row is still the one lit.
const CHAIN_MS = 1500;
const OPENS = { favorite: 'favorite.open', pin: 'pin.open', tab: 'tab.activate', private: 'private.show' } as const;

/** A row drawn in front, by its key in the line (shared/view.ts Stop) and its own id. */
export type LitRow = { key: string, id: string | number };
/** The rows drawn in front: a private window's, a split's or tab's, a favorite's, a pin's; more than one where a split's pane is also a pin's
 *  or favorite's page (the split first). None: New Tab, a page with no row. */
export function litRows(vm: ViewModel, state: Rt['state']): LitRow[] {
  return [
    ...vm.space.privates.filter((p) => p.active).map((p) => ({ key: `private:${p.id}`, id: p.id })),
    ...vm.space.rows.filter((r) => r.active).map((r) => ({ key: r.kind === 'split' ? `split:${r.id}` : `tab:${itemOfRow(state, r.id) ?? r.id}`, id: r.id })),
    ...vm.favorites.items.filter((f) => f.active).map((f) => ({ key: `favorite:${f.id}`, id: f.id })),
    ...vm.space.pinnedFlat.filter((p) => p.kind === 'pin' && p.active).map((p) => ({ key: `pin:${p.id}`, id: p.id })),
  ];
}

export function installTabKeys(rt: Rt) {
  let steps = 0; // the presses to take with the next frame, down above zero
  let inRun = false; // ...one of them in a run
  let pressedAt = -Infinity;
  let frame = 0;
  let frameTimer: Timer | null = null;
  // The row the keys landed on last, in which space.
  let stood: { key: string, space: string, at: number } | null = null;
  let resting: Timer | null = null; // its page not asked for yet: opened as this runs out
  let own = false; // (an action of the keys' own under way)
  // The page in front as last looked at, whether it was a row, and the rows whose pages come in front by these keys: any
  // other one there came some other way.
  let front: number | null = null;
  let listed = false;
  const ours = new Set<string>();

  function line() {
    const state = rt.viewState(), space = rt.spaceAsked, w = rt.windowId() as number;
    if (!state?.spaces || !state.tabs || space == null) return [];
    return V.tabLine({ ...state, activeSpaceByWindow: { ...state.activeSpaceByWindow, [w]: space } } as Parameters<typeof V.tabLine>[0], w, rt.frontTab(), { pinsFolded: rt.vm?.space.pinsExpanded === false });
  }
  // Where the line goes on from: the row landed on last, else the one drawn in front (a click's, ahead of the state),
  // else the page in front.
  function from(rows: readonly V.Stop[]) {
    const lit = rt.vm?.ready ? litRows(rt.vm, rt.state) : [];
    const at = (key: string) => rows.findIndex((r) => r.key === key);
    if (stood && stood.space === rt.spaceAsked && (Date.now() - stood.at < CHAIN_MS || lit.some((r) => r.key === stood!.key))) {
      const i = at(stood.key);
      if (i >= 0) return i;
    }
    for (const r of lit) { const i = at(r.key); if (i >= 0) return i; }
    return V.stopAt(rows, rt.frontTab());
  }

  function rest() {
    rt.cancel(resting);
    resting = rt.later(open, REST_MS);
  }
  function go(stop: V.Stop) {
    const lit = rt.pass(null, false);
    own = true;
    try { if (rt.dispatch(OPENS[stop.kind], stop.id, 'behavior') === false && lit) rt.render(); } finally { own = false; }
  }
  // The run rests on a row: opened, as a click on it does.
  function open() {
    resting = null;
    const stop = stood && !rt.behaviors.swipe?.busy?.() ? line().find((r) => r.key === stood!.key) : null;
    if (stop) go(stop); else drop();
  }

  function take() {
    cancelAnimationFrame(frame);
    clearTimeout(frameTimer);
    frame = 0;
    const by = steps, run = inRun || Math.abs(steps) > 1;
    steps = 0;
    inRun = false;
    if (!by || rt.destroyed) return;
    const rows = line(), at = from(rows), next = V.stepLine(rows, at, by);
    if (!next) return;
    if (!stood) ours.clear();
    if (at >= 0) ours.add(rows[at].key);
    ours.add(next.key);
    front = rt.frontTab();
    listed = V.stopAt(rows, front) >= 0;
    stood = { key: next.key, space: rt.spaceAsked!, at: Date.now() };
    rt.cancel(resting);
    resting = null;
    if (next.open || !run) return go(next);
    rest();
    rt.pass({ tab: next.kind === 'tab' ? next.id : null, pin: next.kind === 'pin' ? String(next.id) : null, favorite: next.kind === 'favorite' ? String(next.id) : null });
  }

  // The run over: nothing waits to be opened, and the highlight is where the page in front is.
  function drop(draw = true) {
    steps = 0;
    stood = null;
    rt.cancel(resting);
    resting = null;
    return rt.pass(null, draw);
  }

  rt.listen(rt.container, 'pointerdown', () => drop(), { capture: true, passive: true });

  return {
    /** A press: the next tab (1) or the one before (-1); `repeat`: a held key's. */
    press(dir: 1 | -1, repeat = false) {
      // (A page that isn't Margin's own window has no keys of Margin's.)
      if (!rt.host.appWindow || !Number.isInteger(rt.windowId())) return;
      const now = Date.now();
      if (repeat || now - pressedAt < RUN_MS) inRun = true;
      pressedAt = now;
      steps += dir;
      if (resting) rest();
      if (frame) return;
      frame = requestAnimationFrame(take);
      frameTimer = setTimeout(take, 50); // (no frames off screen)
    },
    /** Something else was done (an action, one of the app's other keys, a press on the page): the run is over. */
    acted() { if (!own) drop(); },
    /** The row the keys landed on, while they're what put it in front (behaviors/scroll.ts). */
    landed: () => stood?.key ?? null,
    /** Presses still coming (a held key, one soon after another). */
    running: () => resting != null || Date.now() - pressedAt < RUN_MS,
    afterRender() {
      if (!stood || own) return;
      const now = rt.frontTab();
      let over = rt.spaceAsked !== stood.space;
      if (!over && now !== front) {
        // (The page left closed: ⌘W, or it went by itself. A new tab's page goes by itself as it's left: no row.)
        over = listed && front != null && !rt.state?.tabs?.[front];
        if (now != null) {
          over ||= !line().some((r) => ours.has(r.key) && r.tabs.includes(now));
          front = now;
          listed = true;
        }
      }
      // (Drawn next turn: this is a draw.)
      if (over && drop(false)) queueMicrotask(() => { if (!rt.destroyed) rt.render(); });
    },
    busy: () => false,
    destroy() { cancelAnimationFrame(frame); clearTimeout(frameTimer); },
  };
}
