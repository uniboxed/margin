// Whether a mouse's wheel or a trackpad turns this page (Safari builds), so
// that both can: the guard's no-bounce rule (shared/gestures.ts) is for a
// trackpad and stops a mouse.
//
// WebKit (macOS 27.3) drops every wheel event without a phase, a mouse's, for
// a page whose root has `overscroll-behavior-y: none` (or `contain`) and
// which has a wheel listener that may cancel: the guard's, or a site's own.
// The page hears them and stays where it is; what scrolls inside it does
// scroll. A trackpad's have phases and scroll it either way. With the root
// at `auto` both do, whatever listeners there are, and the bounce is back
// with it, which only a trackpad makes. (Taking the listener off a page
// already open changes nothing.)
//
// A page isn't told which of the two it is (a smooth mouse's steps are a
// trackpad's), so it's seen by what happens, never guessed from the numbers:
//  - A mouse: the rule on, and the page stays where it is though the wheel
//    should have moved it (not cancelled, nothing under the pointer that
//    scrolls instead), LOOK_MS + SURE_MS after the event. The rule goes, and
//    the next event moves the page: then it's certain.
//  - A trackpad: the rule off, and the page is past its top or bottom, where
//    a mouse never takes it. The rule is back at once, in the midst of the
//    stretch, which settles by itself. (WebKit takes it up in full once the
//    page next scrolls: pulled again before that, it stretches again.)
// Either is told once certain (`tell`) and remembered for every page, the
// next ones from their start (shared/stored.ts MOUSE_WHEEL), so
// going from one to the other costs a turn of the wheel, or a few pixels of
// bounce, once. Wrong about one, a page finds the other the same way.
import { canScroll } from './gestures.ts';

// The page's own word of where it is comes a frame or three after the event.
export const LOOK_MS = 60;
export const SURE_MS = 60;
// Later than this, the page was busy: it may not have been told where it is yet.
export const LATE_MS = 60;
// A pause this long, or a turn the other way, and the next event is looked at afresh.
export const RUN_MS = 400;
// Less than this turned (px) says nothing: a mouse's smallest step is 4.
export const LEAST = 4;
export const STRETCH_LOOK_MS = 40;
export const TELL_MS = 500;

type Asked = { event: WheelEvent, path: Element[], y: number, turned: number, at: number };

// Should the page itself have scrolled with this event? Only a plain yes: not
// while anything under the pointer scrolls up and down (it takes the event,
// or did before it reached its end) or keeps it from the page, nor while the
// page can't scroll that way, is locked, magnified or in full screen.
function pageShouldMove({ event, path }: Asked, win: Window) {
  const doc = win.document;
  if (event.defaultPrevented || doc.fullscreenElement || (win.visualViewport?.scale ?? 1) > 1) return false;
  const html = doc.documentElement;
  const root = doc.scrollingElement ?? html;
  if (!canScroll(root, 'y', event.deltaY, root)) return false;
  for (const node of [html, doc.body]) {
    if (!node) continue;
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'hidden' || overflowY === 'clip') return false; // (<body>'s is the page's while <html> has none)
  }
  for (const node of path) {
    if (node.nodeType !== 1 || node === html || node === doc.body) continue;
    const style = getComputedStyle(node);
    if (style.overflowY !== 'auto' && style.overflowY !== 'scroll' && style.overflowY !== 'overlay') continue;
    if (node.scrollHeight - node.clientHeight > 1 || (style.overscrollBehaviorY || 'auto') !== 'auto') return false;
  }
  return true;
}

/**
 * `changed()`: `mouse()` isn't what it was (the guard's rule follows).
 * `tell(mouse)`: certain, and not what's remembered: to be, for every page.
 * Returns { mouse(), wheel(event), remembered(mouse) }: `wheel` with each
 * mostly up-and-down wheel event of the page while the guard is on,
 * `remembered` with what storage has.
 */
export function watchMouseWheel({ win, changed, tell, now = () => performance.now(), later = (fn: () => void, ms: number) => setTimeout(fn, ms), cancel = (t: Timer) => clearTimeout(t) }: { win: Window, changed: () => void, tell: (mouse: boolean) => void, now?: () => number, later?: (fn: () => void, ms: number) => Timer, cancel?: (t: Timer) => void }) {
  let mouse = false;
  let stored = false; // as remembered for every page
  let certain = true; // whether `mouse` was seen to be right (or told)
  let from = 0; // where the page was as the rule went
  let last = -Infinity; // the last event's time and way
  let way = 0;
  let known = false; // this turn of the wheel was looked at
  let asked: Asked | null = null;
  let looked = -Infinity;
  let telling: Timer | null = null;

  const take = (next: boolean) => {
    mouse = next;
    asked = null;
    known = false;
    changed();
  };
  // Once it has stayed so for a moment.
  const say = () => {
    if (telling != null) cancel(telling);
    telling = later(() => {
      telling = null;
      if (certain && mouse !== stored) tell(mouse);
    }, TELL_MS);
  };

  // The rule on: does the page move with the wheel?
  const look = (mine: Asked) => {
    if (asked !== mine) return;
    const late = now() - mine.at > LOOK_MS + LATE_MS;
    if (late || win.scrollY !== mine.y) {
      asked = null;
      known = !late;
      return;
    }
    mine.at = now();
    later(() => decide(mine), SURE_MS);
  };
  const decide = (mine: Asked) => {
    if (asked !== mine) return;
    asked = null;
    if (now() - mine.at > SURE_MS + LATE_MS) return; // asked again with the next event
    known = win.scrollY !== mine.y;
    if (known || mine.turned < LEAST) return;
    known = true;
    if (!pageShouldMove(mine, win)) return;
    from = win.scrollY;
    certain = false;
    take(true);
  };
  const ask = (event: WheelEvent) => {
    if (asked) {
      asked.turned += Math.abs(event.deltaY);
      return;
    }
    if (known || now() - event.timeStamp > LATE_MS) return; // (heard late: busy too)
    const mine = { event, path: event.composedPath() as Element[], y: win.scrollY, turned: Math.abs(event.deltaY), at: now() };
    asked = mine;
    later(() => look(mine), LOOK_MS);
  };

  // The rule off: did the page move at all, and is it past its top or bottom?
  const watch = (event: WheelEvent) => {
    if (event.timeStamp - looked < STRETCH_LOOK_MS) return;
    looked = event.timeStamp;
    const y = win.scrollY;
    if (!certain && y !== from) {
      certain = true;
      say();
    }
    if (y === 0) return;
    if (y > 0) {
      const root = win.document.scrollingElement ?? win.document.documentElement;
      if (y <= root.scrollHeight - root.clientHeight + 2) return; // (both whole numbers)
    }
    certain = true;
    take(false);
    say();
  };

  return {
    mouse: () => mouse,
    wheel(event: WheelEvent) {
      const next = Math.sign(event.deltaY);
      if (!next) return;
      if (event.timeStamp - last > RUN_MS || next !== way) known = false;
      last = event.timeStamp;
      way = next;
      if (mouse) watch(event);
      else ask(event);
    },
    remembered(next: boolean) {
      if (next === stored) return;
      stored = next;
      certain = true;
      if (next !== mouse) take(next);
    },
  };
}
