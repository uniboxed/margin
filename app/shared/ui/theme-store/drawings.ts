// The drawings the theme store has out (./drawing.ts): each made as its box comes into view and given back as it leaves,
// one at a time and never while the page is opening, the list moving or a card turning over, so that all of it stays the
// display's own speed. The packages they're drawn from are asked of the app once and kept while the store is open.
import type { Rt } from '../runtime.ts';
import { drawTheme, readPackage, type Drawing, type DrawnShot, type StoredPackage } from './drawing.ts';
import type { StoreTheme } from './entries.ts';
import type { PictureMode } from './shots.ts';

/** How long the list has been still before a drawing is made: one takes a few frames. */
const STILL_MS = 120;
/** How far outside the list's edges a box is drawn ahead, and kept. */
const AHEAD = '240px';

type Slot = { box: HTMLElement, theme: string, /** Whose package it's drawn from, and with what of the theme's own. */ base: string, look: Record<string, any> | null, version: string, shot: DrawnShot, mode: PictureMode, near: boolean, drawing: Drawing | null, failed: boolean, onFail: () => void };

export function createDrawings(rt: Pick<Rt, 'host' | 'win' | 'later' | 'cancel'>) {
  const slots = new Map<Element, Slot>();
  const packages = new Map<string, Promise<StoredPackage | null>>();
  let seen: IntersectionObserver | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let quietUntil = -Infinity;
  let making = false;
  let turn = 0; // (the store left, or its page changed: a drawing on its way is for nobody)

  const read = (theme: string, version: string) => {
    const key = `${theme}:${version}`;
    if (!packages.has(key)) packages.set(key, (rt.host.themePackage?.(theme) ?? Promise.resolve(undefined)).then(readPackage, () => null));
    return packages.get(key)!;
  };
  const giveBack = (s: Slot) => { s.drawing?.remove(); s.drawing = null; };
  function soon(ms = STILL_MS) {
    rt.cancel(timer);
    timer = rt.later(() => void next(), ms);
  }
  async function next() {
    if (making) return;
    const wait = quietUntil - performance.now();
    if (wait > 0) return soon(wait);
    const s = [...slots.values()].find((x) => x.near && !x.drawing && !x.failed);
    if (!s) return;
    making = true;
    const mine = turn;
    const { base, look, version, shot, mode } = s;
    const pkg = await read(base, base === s.theme ? version : '');
    const wanted = () => mine === turn && slots.get(s.box) === s && s.near && s.box.isConnected;
    const drawing = pkg && wanted() ? await drawTheme(s.box, pkg, shot, mode, rt.host.platform, look) : null;
    making = false;
    if (!wanted()) drawing?.remove();
    else if (drawing) { s.drawing = drawing; if (s.mode !== mode) drawing.mode(s.mode); }
    else { s.failed = true; s.onFail(); }
    soon(0);
  }

  /** Something moves for `ms` yet: nothing made until then. */
  const quiet = (ms = STILL_MS) => { quietUntil = Math.max(quietUntil, performance.now() + ms); };

  return {
    /** The app gives a theme's package here: a theme with no pictures can be drawn. */
    can: () => typeof rt.host.themePackage === 'function',
    /** A new list or page, scrolled in `scroller`: none out, and none made for the `ms` it takes to open. */
    begin(scroller: HTMLElement, ms: number) {
      this.end();
      quiet(ms);
      seen = new rt.win.IntersectionObserver((all) => {
        for (const e of all) {
          const s = slots.get(e.target);
          if (!s) continue;
          s.near = e.isIntersecting;
          if (!s.near) giveBack(s);
        }
        soon(0);
      }, { root: scroller, rootMargin: AHEAD });
    },
    /** Theme `t` drawn in `box` as `shot`; again: only what changed. `onFail`: it can't be. */
    put(box: HTMLElement, t: StoreTheme, shot: DrawnShot, mode: PictureMode, onFail: () => void) {
      // (One made here is Margin's window with what's kept for it: another drawing as that changes.)
      const base = t.base ?? t.id, look = t.from === 'made' ? rt.host.getState()?.settings?.themes?.[t.id] ?? {} : null;
      const version = look ? JSON.stringify(look) : String(t.savedAt), had = slots.get(box);
      if (had && had.theme === t.id && had.version === version && had.shot === shot) {
        had.mode = mode;
        had.drawing?.mode(mode);
        // (Its card put elsewhere in the list: a frame moved is empty.)
        if (had.drawing && !had.drawing.whole) { giveBack(had); soon(0); }
        return;
      }
      if (had) giveBack(had);
      slots.set(box, { box, theme: t.id, base, look, version, shot, mode, near: had?.near ?? false, drawing: null, failed: false, onFail });
      if (had) soon(0); else seen?.observe(box);
    },
    quiet,
    end() {
      turn++;
      rt.cancel(timer);
      seen?.disconnect();
      seen = null;
      for (const s of slots.values()) giveBack(s);
      slots.clear();
    },
    /** The store left: the packages go too. */
    forget() { this.end(); packages.clear(); },
    /** For the tests: how many are out. */
    count: () => [...slots.values()].filter((s) => s.drawing?.whole).length,
  };
}
