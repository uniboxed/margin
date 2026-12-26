// What's on a page stays where it is on the screen while its browser's toolbar comes in over its top, or goes (Margin.app's
// `hostHold { windowId, on }`, for an extension's panel or a site's settings). macOS lets no window lie higher than the menu
// bar's line, so the page's box starts lower for as long as the toolbar is there, and everything in it went down with it. Now
// what scrolls there is scrolled by just as much in the same frame, so only the page's top edge goes under, as beneath a
// bar that comes in over it; and back as the toolbar goes. A page that doesn't scroll (or snaps) moves with its box.
// - Told twice, before each change: it listens for the change itself, HOLD_MS at most, then nothing of it runs.
// - Nothing in the page is changed but how far it's scrolled, and nothing of it is read.

export const HOLD_MS = 2500;
/** How long the app is kept waiting for a page too busy to hear it. */
const WAIT_MS = 150;

/** Run in the page (the extension's own world). */
export function holdInPage(on: boolean, ms: number, panels = false): boolean {
  type Held = { box: Element, by: number, tall: number, at?: [scrolled: number, tall: number], stop?: () => void };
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
    const want = on ? (lower > 0 && lower <= 200 ? Math.max(0, lower + top() - from) : 0) : Math.min(had, Math.max(0, had + lower), Math.max(0, held.tall - innerHeight));
    if (Math.abs(want - held.by) >= 0.5) {
      box.scrollTo({ top: last + want - held.by, behavior: 'instant' as ScrollBehavior });
      held.by = on ? Math.max(0, held.by + box.scrollTop - last) : want;
      if (on) size = [innerWidth, innerHeight];
    }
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
    if (!on && world.marginHold === held) delete world.marginHold;
  };
  addEventListener('resize', resized, true);
  document.addEventListener('scroll', scrolled, { capture: true, passive: true });
  return true;
}

type Scripting = { executeScript?(o: { target: { tabId: number }, func: typeof holdInPage, args: [boolean, number, boolean] }): Promise<{ result?: unknown }[] | undefined> };
/** Whether the page heard it: it scrolls, and answered in time. */
export async function holdPage(scripting: Scripting | undefined, tabId: number, on: boolean, panels = false, wait = WAIT_MS): Promise<boolean> {
  if (!scripting?.executeScript) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((done) => { timer = setTimeout(() => done(false), wait); });
  // (A page no script may run in: the browser's own, the store.)
  const heard = scripting.executeScript({ target: { tabId }, func: holdInPage, args: [on, HOLD_MS, panels] }).then((r) => r?.[0]?.result === true, () => false);
  return Promise.race([heard, late]).finally(() => clearTimeout(timer));
}
