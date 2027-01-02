// What's on a page stays where it is on the screen while its browser's toolbar comes in over its top, or goes (Margin.app's
// `hostHold { windowId, on }`, for an extension's panel or a site's settings). macOS lets no window lie higher than the menu
// bar's line, so the page's box starts lower for as long as the toolbar is there, and everything in it went down with it. Now
// what scrolls there is scrolled by just as much in the same frame, so only the page's top edge goes under, as beneath a
// bar that comes in over it; and back as the toolbar goes. A short page, all in view, is made as much taller for as long. One
// laid out to its window's height moves with its box, and one that snaps.
// - Told twice, before each change: it listens for the change itself, HOLD_MS at most, then nothing of it runs.
// - With no `on` it answers once the page is drawn in its window, one just made: the app's cover over it goes then. What's
//   still held as the toolbar has gone goes back then too (a split's pane made lower meanwhile: not as tall as it was).
// - Nothing in the page is changed but how far it's scrolled (a short one's least height, put back after), and nothing of it
//   is read.

export const HOLD_MS = 2500;
/** How long the app is kept waiting for a page too busy to hear it. */
const WAIT_MS = 150;
/** How long a page just moved to another window may take to draw there: the app's cover over it goes then all the same. */
const DRAWN_MS = 200;

/** Run in the page (the extension's own world). */
export function holdInPage(on: boolean, ms: number, panels = false): boolean {
  type Held = { box: Element, by: number, tall: number, at?: [scrolled: number, tall: number], stop?: () => void, shrink?: () => void, ends?: () => void };
  const world = globalThis as unknown as { marginHold?: Held };
  let its = world.marginHold;
  its?.stop?.();
  const root = document.scrollingElement;
  if (on) {
    let box = root;
    for (let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); e; e = e.parentElement ?? (e.getRootNode() as ShadowRoot).host ?? null) {
      if (e === root || e === document.body || e.scrollHeight <= e.clientHeight + 1 || e.clientHeight < innerHeight / 2) continue;
      if (/auto|scroll/.test(getComputedStyle(e).overflowY)) { box = e; break; }
    }
    its?.shrink?.();
    if (!box || !/^(none|)$/.test(getComputedStyle(box).scrollSnapType ?? '')) { delete world.marginHold; return false; }
    its = world.marginHold = { box, by: 0, tall: innerHeight };
  } else if (!its?.by || !its.box.isConnected) {
    delete world.marginHold;
    return false;
  }
  const held = its!, { box } = held, tall = innerHeight;
  // (Grown a little since it was last held, a side panel's frame gone: at the page's end the browser took as much back itself.)
  const taken = !on && held.at ? held.at[0] - box.scrollTop : 0;
  if (taken > 0 && taken <= tall - held.at![1] + 1 && box.scrollTop + box.clientHeight >= box.scrollHeight - 1) held.by = Math.max(0, held.by - taken);
  const had = held.by;
  const top = () => (box === root ? 0 : box.getBoundingClientRect().top);
  const from = top();
  // A page all in view, with nothing to scroll: it's followed by something on it, and made as much taller as it takes, only
  // where nothing would show that: below its foot, and behind it, is its plain colour. One laid out to the window's height (a
  // map, a chat) is left to that, as in any window made smaller.
  let mark: { its: Element, top: number, tall: number } | undefined;
  if (on && box === root && root.scrollHeight <= tall + 1) {
    const grounds = [root, document.body], own = (e: Element | null) => !!e && !grounds.includes(e as HTMLElement);
    const bare = (e: Element) => { const s = getComputedStyle(e); return s.backgroundImage === 'none' && /^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor); };
    let foot = document.elementFromPoint(innerWidth / 2, tall - 2);
    while (own(foot) && bare(foot!)) foot = foot!.parentElement;
    if (!own(foot) && grounds.every((e) => !e || getComputedStyle(e).backgroundImage === 'none')) {
      for (const at of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.1]) {
        const its = document.elementFromPoint(innerWidth / 2, tall * at) ?? null, r = own(its) ? its!.getBoundingClientRect() : null;
        if (r && r.height < tall * 0.7) { mark = { its: its!, top: r.top, tall: r.height }; break; }
      }
    }
  }
  const none = !!mark && !root!.hasAttribute('style'); // (as it was: once taken away, Safari says there's an empty one)
  const grow = (by: number) => {
    const style = (root as HTMLElement).style, was = [style.getPropertyValue('min-height'), style.getPropertyPriority('min-height')] as const;
    // (Its scroll bar, always there with a mouse, would make it narrower.)
    const bar = style.getPropertyValue('scrollbar-width');
    style.setProperty('min-height', `${innerHeight + by}px`, 'important');
    style.setProperty('scrollbar-width', 'none');
    held.shrink = () => {
      held.shrink = undefined;
      if (none) return root!.removeAttribute('style');
      style.setProperty('min-height', ...was);
      style.setProperty('scrollbar-width', bar);
    };
  };
  let last = box.scrollTop, size: [wide: number, tall: number] | undefined;
  const resized = () => {
    // (`panels`, a browser with side panels. The toolbar's in and it's held: what comes after that comes at its side or its
    // foot, and nothing on it goes down for it. Narrower: a side panel opened. Taller but no wider: its window grew to the
    // least it takes with that. Safari's window goes up a little once its toolbar is in.)
    if (on && panels && size) {
      if (innerWidth < size[0]) return stop();
      if (innerWidth === size[0] && innerHeight >= size[1]) return;
    }
    const lower = tall - innerHeight; // (how much lower the page's box starts than as this was told)
    // (A box in the middle of the page went part of the way by itself. Back: as tall as it was then it's all the way, however
    // tall it was in between, a side panel's frame there and gone.)
    let want = on ? (lower > 0 && lower <= 200 ? Math.max(0, lower + top() - from) : 0) : Math.min(had, Math.max(0, had + lower), Math.max(0, held.tall - innerHeight));
    if (mark && want > 0) {
      // (Taller again than at the last change, Safari's window gone up a little: the browser has scrolled some of it back itself.)
      const now = mark.its.getBoundingClientRect(), its = lower + now.top - mark.top + box.scrollTop;
      want = Math.abs(now.height - mark.tall) > 1 ? 0 : Math.round(2 * Math.min(lower, Math.max(0, its))) / 2;
      held.shrink?.();
      if (want) grow(want);
      last = held.by = box.scrollTop;
    }
    if (Math.abs(want - held.by) >= 0.5) {
      box.scrollTo({ top: last + want - held.by, behavior: 'instant' as ScrollBehavior });
      held.by = on ? Math.max(0, held.by + box.scrollTop - last) : want;
      if (on) size = [innerWidth, innerHeight];
    }
    // (Not where it was for all that: it stays with its window, as it was made.)
    if (mark && held.by && Math.abs(mark.its.getBoundingClientRect().top + lower - mark.top) > 1.5) {
      box.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      mark = undefined;
      held.by = 0;
    }
    if (!held.by) held.shrink?.();
    last = box.scrollTop;
  };
  // (At the page's end the browser scrolls it back itself as it grows: where it was before that counts.)
  const scrolled = () => { last = box.scrollTop; };
  const timer = setTimeout(() => stop(), ms);
  const stop = held.stop = () => {
    clearTimeout(timer);
    removeEventListener('resize', resized, true);
    document.removeEventListener('scroll', scrolled, true);
    held.stop = undefined;
    held.at = [box.scrollTop, innerHeight];
    if (!on) held.shrink?.();
    if (!on && world.marginHold === held) delete world.marginHold;
  };
  held.ends = on ? undefined : () => {
    if (held.by >= 0.5) box.scrollTo({ top: last - held.by, behavior: 'instant' as ScrollBehavior });
    held.by = 0;
    stop();
  };
  addEventListener('resize', resized, true);
  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  return true;
}

/** Run in the page, its window just made: once it's seen there (drawn, and those frames on the screen), or after `ms` all the same. */
export function drawnInPage(ms: number): Promise<boolean> {
  return new Promise((done) => {
    setTimeout(() => done(true), ms);
    const held = (globalThis as unknown as { marginHold?: { ends?: () => void } }).marginHold;
    const next = (left: number) => { requestAnimationFrame(() => { if (left === 3) held?.ends?.(); if (left > 1) next(left - 1); else done(true); }); };
    next(4);
  });
}

type Scripting = { executeScript?(o: { target: { tabId: number }, func: typeof holdInPage | typeof drawnInPage, args: unknown[] }): Promise<{ result?: unknown }[] | undefined> };
/** Whether the page heard it: it scrolls, and answered in time. */
export function holdPage(scripting: Scripting | undefined, tabId: number, on: boolean, panels = false, wait = WAIT_MS): Promise<boolean> {
  return heard(scripting, tabId, holdInPage, [on, HOLD_MS, panels], wait);
}
/** Whether the page has said that it's drawn in its window (`hostHold` with no `on`). */
export function pageDrawn(scripting: Scripting | undefined, tabId: number): Promise<boolean> {
  return heard(scripting, tabId, drawnInPage, [DRAWN_MS], 2 * DRAWN_MS);
}
async function heard(scripting: Scripting | undefined, tabId: number, func: typeof holdInPage | typeof drawnInPage, args: unknown[], wait: number): Promise<boolean> {
  if (!scripting?.executeScript) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((done) => { timer = setTimeout(() => done(false), wait); });
  // (A page no script may run in: the browser's own, the store.)
  const said = scripting.executeScript({ target: { tabId }, func, args }).then((r) => r?.[0]?.result === true, () => false);
  return Promise.race([said, late]).finally(() => clearTimeout(timer));
}
