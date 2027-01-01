// When two fingers touch the trackpad and when they lift. The Mac tells Margin.app; a browser tells a page only how far the wheel turned, and goes on
// telling it after the lift, while the scroll runs out by itself. What the app would have heard is read here from the turns themselves, so that Margin's
// own swipe (app/shared/ui/behaviors/swipe.ts) lets go where the fingers did, and nothing that comes after moves it.
//
// How it shows, on every trackpad looked at: the fingers' moves come 8 to 16 ms apart and are uneven. At the lift there's a break of 20 ms or more, then the
// turns come at an even pace, each a little smaller than the last, and never turn round or go up or down.
//
// Swipes right after each other: the next touch ends what still ran on. There's a short break, and then it begins again from almost nothing. That fall, and the rise
// after it, is a new touch. It's read from how fast the turns go, not from how large they are: a busy page is handed several of them as one.

const REST = 110, GAP = 140, OVER = 90, LONG = 45; // ms: fingers that lie still count as lifted; after this the next turn is a new touch; a scroll that ran out is over; after this several turns came as one
const FALLS = [.45, .6], RISES = [1.8, 1.5]; // how much slower it goes as fingers land, and then how much faster again: turn by turn, and where several came as one (fewer are heard, or some that aren't there, with others: tried on recorded and on made swipes)
const middle = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

/** tell(phase, more): what the app would say, `more` as it says it: up (when it happened, the page's clock), and for a lift the fingers' moves. */
export function fingers(tell) {
  let is = 'off', run = [], last = null, low = Infinity, odd = null, lifted = 0, few = [], fell = null, lump = false; // is: 'off', 'down' (sideways), 'off again' (that one's scroll running out), 'other' (up or down). fell: the turns since they suddenly went much slower, perhaps the first of a new touch. lump: several had come as one just before
  const size = e => Math.abs(e.dx), pace = (e, before) => size(e) / Math.max(6, e.t - before.t);

  function touch(events) { is = 'down'; run = events; odd = fell = null; lump = false; tell('mayBegin', { up: events[0].t - .5 }); tell('began', { up: events[0].t }); }
  // The lift, after so many of the moves. What came after them was the scroll running out.
  function lift(n, up = run[n - 1].t + 1) {
    const mine = run.slice(0, n), end = mine.at(-1), tail = [[mine[0].t - Math.min(60, mine[0].gap ?? 8), 0]]; /* (from when it began: a touch that came as one move has a pace too) */ let dx = 0, dy = 0; for (const e of mine) { dx += e.dx; dy += e.dy; if (e.t >= end.t - 150) tail.push([e.t, dx]); }
    tell('ended', { up, dx, dy, n, tail }); is = 'off again'; low = Infinity; lifted = up; odd = fell = null; lump = false; if (run[n]) tell('momentum', { up: run[n].t - .5 }); run = [];
  }
  const over = () => { if (is === 'off again') tell('momentumEnd', {}); is = 'off'; few = []; fell = null; };

  // One turn that could belong to a scroll running out, after the one before it.
  const follows = (e, b, more = 1.02) => Math.sign(e.dx) === Math.sign(b.dx) && Math.abs(e.dy) <= Math.max(1, size(e) * Math.max(.12, Math.abs(b.dy) / size(b) * 1.4 + .02)) && size(e) <= size(b) * more + .01 && size(e) >= size(b) * .78 - 1;
  function ran() { // after how many moves the fingers were gone, or 0
    const n = run.length, gaps = run.map((e, i) => i ? e.t - run[i - 1].t : 0), even = i => gaps[i] >= 6.5 && gaps[i] <= 19;
    // A break, a larger turn, and one that follows from it.
    for (const more of [1, 2]) { const i = n - 1 - more; if (i < 2) break; const usual = middle(gaps.slice(Math.max(1, i - 6), i)); if (gaps[i] >= (more === 1 ? 18 : 12.5) && gaps[i] >= usual * 1.5 && gaps[i] < 60 && size(run[i]) >= Math.max(3, size(run[i - 1]) * .9) && run.slice(i + 1).every((e, j) => even(i + 1 + j) && follows(e, run[i + j], 1.25))) return i; }
    // No break was seen: turns that run out evenly, for long enough that fingers wouldn't.
    let k = n - 1; while (k > 0 && n - k < 9 && follows(run[k], run[k - 1], 1) && gaps[k] <= 40) k--; const steps = n - 1 - k;
    if (steps >= 4 && run[n - 1].t - run[k].t >= 55 && size(run[k]) >= 4 && size(run[n - 1]) <= size(run[k]) * (size(run[k]) / (run[k + 1].t - run[k].t) > 3.5 ? .92 : .8)) return Math.max(1, k);
    // Slow ones: the pace of the turns itself changes, from the fingers' to the screen's.
    if (steps >= 3) { const usual = middle(gaps.slice(Math.max(1, k - 8), k + 1)), now = gaps.slice(-3); if (usual && usual <= 12 && now.every(g => g >= usual * 1.5 && g >= 14 && g <= 19)) return Math.max(1, k); }
    return 0;
  }

  // Whether fingers have landed again: after a break of `least` ms or more it goes much slower than the `was` (px a ms, its sign the way) before it, and then faster again.
  function landed(e, gap, was, least) {
    if (!fell) { if (Math.abs(was) >= .25 && gap >= least && e.v * Math.sign(was) < Math.abs(was) * FALLS[+(gap > LONG)] * .94 ** (gap / 32)) fell = [e]; return false; }
    fell.push(e); if (Math.abs(e.v) >= Math.max(.25, Math.abs(fell[0].v) * RISES[+(size(fell[0]) > 12)])) return true;
    if (fell.length > 3) { if (fell.some((f, i) => i && Math.abs(f.v) > Math.abs(fell[i - 1].v) * 1.1)) return true; fell = null; } return false; // (slowly, but up: fingers too)
  }

  return {
    /** One turn of the wheel: t its own time, dx and dy in pixels. Whether it belongs to a sideways swipe, its running out included. */
    turn(t, dx, dy) {
      const before = last, was = before?.was ?? 0, gap = before ? t - before.t : Infinity, e = { t, dx, dy, v: dx / Math.max(6, gap), gap }; last = e; e.was = before?.v ?? 0; if (gap > GAP && is === 'other') over();
      if (is === 'other') { if (size(e) >= 3 && size(e) > Math.abs(dy) * 2) { touch([e]); return true; } return false; }
      // (The page was busy, and what came meanwhile comes as one: still that scroll.)
      if (is === 'off' && low < Infinity && gap < 500 && Math.sign(dx) === Math.sign(before.dx) && pace(e, before) <= low * 1.2) { is = 'off again'; few = []; tell('momentum', { up: t - .5 }); low = Math.min(low, pace(e, before)); return true; }
      if (is === 'off') {
        few.push(e); const x = few.reduce((n, f) => n + size(f), 0), y = few.reduce((n, f) => n + Math.abs(f.dy), 0); if (x + y < 3 && few.length < 3) return x >= y; // (one pixel says nothing yet)
        if (x >= y) { touch(few); few = []; return true; } is = 'other'; few = []; return false;
      }
      if (is === 'off again') {
        const steady = Math.abs(before.v) < Math.abs(was) ? before.v : was;
        // It runs out. Turned round, up or down, or much faster again: the fingers are back.
        if (gap > GAP && size(before) < 4) { over(); return this.turn(t, dx, dy); } if (Math.sign(dx) === -Math.sign(before.dx) && size(e) >= 2) { touch([e]); return true; } if (Math.abs(dy) >= 3 && Math.abs(dy) > size(e)) { over(); is = 'other'; return false; } if (landed(e, gap, steady, 10)) { touch(fell); return true; } if (fell) return true; const now = pace(e, before); if (!before.dx || t - lifted < OVER) { low = Math.max(now, low === Infinity ? 0 : low); return true; }
        const more = lump || size(e) > size(before) * 1.15 + 1; if (more && size(e) >= 3 && now > low * 1.35) { if (now > low * 2.2 || odd) { touch(odd ? [odd, e] : [e]); return true; } odd = e; }
        else { odd = null; lump = gap > LONG; low = Math.min(low, now, gap > LONG ? Math.abs(steady) * .97 ** (gap / 16.7) : Infinity); } return true; // (several as one: perhaps a whole touch is in it, and then it goes on faster than this one could by now)
      }
      if (gap > GAP) { lift(run.length); return this.turn(t, dx, dy); } // (its rest wasn't heard of: the page was busy)
      const usual = middle(run.slice(-3).map(f => Math.abs(f.v))) * Math.sign(before.dx), on = (fell || gap > LONG || size(e) < size(before) * .7) && landed(e, gap, usual, 18); run.push(e);
      if (on) { const mine = run.slice(0, -fell.length), gaps = mine.map((f, i) => i ? f.t - mine[i - 1].t : 0); let n = mine.length; for (let i = n - 1; i > Math.max(1, n - 5); i--) if (gaps[i] >= 17 && gaps[i] >= middle(gaps.slice(Math.max(1, i - 6), i)) * 1.4) n = i; const first = fell; run = mine; lift(n); touch(first); return true; }
      const n = ran(); if (n) lift(n); return true;
    },
    /** Nothing came for so long (ms, wait). */
    rest() { if (is === 'down') { const [a, b] = run.slice(-2); lift(run.length, b && pace(b, a) > .5 ? undefined : run.at(-1).t + REST); } else over(); }, get wait() { return is === 'down' ? REST : OVER; },
    /** A move of fingers whose lift is told (lift), so nothing has to be read from it. */
    told(t, dx, dy) { const e = last = { t, dx, dy }; if (is === 'down') run.push(e); else touch([e]); },
    /** They lifted, now: a rest before that counts, so what they did before it no longer throws anything on. */
    lift(now = performance.now()) { if (is === 'down') { lift(run.length, Math.max(run.at(-1).t + 1, now)); over(); } },
    get is() { return is; }, get sideways() { return is === 'down' || is === 'off again'; },
  };
}
