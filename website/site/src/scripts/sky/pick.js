// Which sky comes next. As random as can be, with three rules: no thing comes back before the visitor has seen all the others (also on later visits),
// two that look alike never stand close together (the same family, or about the same colour), and when a thing does come back it's in colours and a shape not seen yet.
// Remembered in their own browser. TONES (tones.js, measured from the skies themselves): the main colour of each kind, in degrees; null is grey.
import { THINGS, kindsOf, dress } from './skies.js';
import { KINDS, FAMILY } from './kinds.js';
import { TONES } from './tones.js';
const KEY = 'skies-seen-4', read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return seen; } }, any = l => l[Math.random() * l.length | 0];
const sift = (list, ok) => { const l = list.filter(ok); return l.length ? l : list; }; // the good ones, or all of them when there are none
const family = name => FAMILY[name] || 'cloud', tone = (name, kind) => TONES[name]?.[kind], apart = (a, b) => a === b ? 0 : a == null || b == null ? 60 : Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
let seen = []; seen = read(); // each: name/colours/shape
export const id = k => k.name + '/' + k.kind;
export function note(k) { const x = id(k) + '/' + k.shape; seen = [...read().filter(y => y !== x), x].slice(-1500); try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch {} }
// names: the skies this part may take, or all of them. busy: skies that are anywhere on the page. beside: those that come just before or after this one.
export function pick(names, busy = [], beside = []) {
  const was = seen.map(x => x.split('/')), last = t => was.findLastIndex(x => x[0] === t.name), near = [...was.slice(-2).map(([n, k]) => [n, +k]), ...beside.map(b => [b.name, b.kind])], round = busy.map(b => [b.name, b.kind]);
  const count = n => [...Array(n).keys()], used = t => was.filter(x => x[0] === t.name), gap = (t, k, of = near) => Math.min(...of.map(([n, j]) => apart(tone(t.name, k), tone(n, j))), 180);
  const kinds = t => { const all = count(kindsOf(t)), mine = used(t), left = all.filter(k => !mine.some(x => +x[1] === k)); return left.length ? left : sift(all, k => !mine.slice(-3).some(x => +x[1] === k)); }; // colours not seen yet, else not lately
  const free = sift(THINGS.filter(t => !names || names.includes(t.name)), t => !busy.some(b => b.name === t.name)), fresh = free.filter(t => last(t) < 0), old = free.filter(t => last(t) >= 0).sort((a, b) => last(a) - last(b)), third = Math.ceil(free.length / 3), long = old.slice(0, third);
  const other = t => !near.some(([n]) => family(n) === family(t.name)), good = t => other(t) && kinds(t).some(k => gap(t, k) > 45);
  const thing = any([fresh.filter(good), long.filter(good), old.slice(0, 2 * third).filter(good), fresh.filter(other), old.filter(other), fresh, long, free].find(l => l.length)); // not seen yet, or else longest ago
  const kind = any(sift(sift(kinds(thing).sort((a, b) => gap(thing, b) - gap(thing, a)).slice(0, 4), k => gap(thing, k) > 45), k => gap(thing, k, round) > 45)), mine = used(thing);
  const shapes = sift(count(KINDS[thing.name]?.[1].length || 1), s => !mine.slice(-2).some(x => +x[2] === s));
  return dress(thing, kind, any(sift(shapes, s => !mine.some(x => +x[1] === kind && +x[2] === s))));
}
