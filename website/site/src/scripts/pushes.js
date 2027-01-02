// Two fingers on a trackpad push once, and then the wheel runs on by itself for up to a second and a half. This tells one push from the next, and early on where
// one will end. The dial (scripts/dial.js) and the homepage (scripts/home.js) both ask it, so that one push counts once, however hard it was.
const RUNS_ON = 300; // how much further a push goes, in ms at the speed it has now: measured on recorded ones

export function pushes() {
  let last = -1e4, way = 0, size = 0, peak = 0, low = 0, moved = 0, began = 0, recent = [], time = 0, notch = 0, group = null; // size: of a turn, evened out. notch: how large each is, for a wheel that turns by notches. group: how it was before the turn that came last, and that one
  return {
    /** One turn of the wheel: d in pixels, t its time. True when a new push begins with it: after a pause, the other way, or when a fading one swells again. */
    turn(d, t) {
      // A busy page hears nothing for a while, and then all of it at once: as one large turn, or as a bunch of them. A bunch counts as one large turn, and that one as so many small ones as fit in the while before it.
      if (!d) return false; const to = Math.sign(d), turned = to && way && to !== way && Math.abs(d) >= 2; let big = Math.abs(d), gone = Math.max(0, t - last), first = t; last = t; moved += big;
      if (group && !turned && (gone < 6 || (group.gone > 30 && t - group.from < 14))) {
        const from = group.from; big += group.big; gone += group.gone; ({ size, peak, low } = group); if (recent.length) time -= recent.pop()[0];
        if (group.fresh) { group.big = big; size = peak = low = Math.max(size, Math.min(40, Math.abs(d))); recent.push([big > 40 ? group.gap : 8, big]); time += recent.at(-1)[0]; Object.assign(group, { size, peak, low }); return false; }
        first = from;
      }
      const pace = big <= size * 1.15 ? big : big * Math.min(1, 16 / Math.max(1, gone)), held = gone < 450 && !notch && size > 2 && (pace <= size * 1.7 + 4 || size > peak * .9), rested = gone > 150 && !held; group = { size, peak, low, big, gone, from: first, fresh: false };
      size = rested || turned ? Math.min(40, big) : size * .6 + pace * .4; if (size >= peak) peak = low = size; else low = Math.min(low, size); const again = low < peak * .5 && size > low * 1.7 + 4, fresh = rested || turned || again;
      if (fresh) { peak = low = size; moved = big; time = 0; began = t; recent = []; way = to; group = { size, peak, low, big, gone: 0, from: first, gap: again || gone < 450 ? Math.max(8, gone) : 8, fresh: true }; notch = big >= 60 ? big : 0; } else if (big % notch) notch = 0;
      const took = !fresh ? gone : big > 40 ? group.gap : 8; recent.push([took, big]); time += took; while (recent.length > 1 && time - recent[0][0] > 90) time -= recent.shift()[0]; return fresh;
    },
    /** Which way it goes. */ get way() { return way; }, /** How far it has gone. */ get moved() { return moved; }, /** How far it will go. */ get will() { return recent.length < 3 && time < 40 ? moved : moved + recent.reduce((n, r) => n + r[1], 0) / Math.max(30, time) * RUNS_ON; },
    /** Whether fingers still move it, after a while: what runs on by itself has faded by then. */ get steady() { return last - began > 850 && size > peak * .6 && size > 4; }, get last() { return last; },
  };
}
/** A wheel event's turn in pixels. */
export const turned = (e, by = e.deltaY) => by * [1, 18, innerHeight][e.deltaMode];
/** A mouse's wheel, that turns by notches. */
export const notched = e => e.deltaMode > 0 || (Math.abs(e.deltaY) >= 60 && e.wheelDeltaY % 120 === 0);
