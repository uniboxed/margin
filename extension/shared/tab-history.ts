// Whether a tab has a page to go back or forward to, from what its pages say. No browser tells an extension: a page
// knows its own site's entries only (the Navigation API), and how many the tab has in all (`history.length`). Each page
// says its place as it comes (its entry's key, how it was reached), and the places are kept here in order, so a page
// gone back to is known by its key, whatever site it's on. Not known: null, never a guess (the toolbar's buttons lit).

/** What a page says of its place. `index` and `entries`: among its own site's entries round it. `how`: the entry
 *  was reached; null: said again, nothing went anywhere. (Not `type`: a message's own name.) */
export type HistorySeen = {
  key: string, length: number, index: number, entries: number, how: 'push' | 'replace' | 'reload' | 'traverse' | null,
};
/** The tab's entries' keys in order (null: a page that said nothing) and which it's at (null: not known). */
export type TabHistory = { keys: (string | null)[], at: number | null };
export type HistoryEnds = { back: boolean | null, forward: boolean | null };

/** How many entries a tab keeps at most: Chrome's, Safari's. */
const FULL = [50, 100];
const WAYS = ['push', 'replace', 'reload', 'traverse', null];
const count = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
export function historySeen(v: any): v is HistorySeen {
  return !!v && typeof v.key === 'string' && v.key.length > 0 && v.key.length <= 100 && count(v.length, 1000) && v.length > 0
    && count(v.entries, v.length) && v.entries > 0 && count(v.index, v.entries - 1) && WAYS.includes(v.how);
}

const blanks = (n: number): (string | null)[] => new Array(Math.max(0, n)).fill(null);

export function historyStep(was: TabHistory | null | undefined, seen: HistorySeen): TabHistory & HistoryEnds {
  const { key, length, index, entries, how } = seen;
  const later = entries - 1 - index; // its own site's entries after it
  const here = was?.at != null && was.keys[was.at] === key;
  let keys = was && was.keys.length === length ? [...was.keys] : blanks(length);
  let at: number | null = null, places: number[] = [];
  // (A full list loses its oldest at each page gone to: past one that said nothing, a page's place may be an earlier one.)
  const sure = how !== 'traverse' || !FULL.includes(length);
  if (entries === length && how !== 'push') at = index; // (every entry is its site's: the page knows its place itself)
  else if (here && was && length >= was.keys.length) {
    // Longer with the page never left: a frame in it went somewhere, an entry of the tab's each time, the later ones gone.
    // (Come back to: the pages between said nothing, and are after it.)
    const more = how === null ? length - was.keys.length : 0;
    at = was.at! + more;
    if (length > was.keys.length) keys = [...was.keys.slice(0, was.at! + 1), ...new Array(more).fill(key), ...blanks(length - at - 1)];
    // (A frame's entries went back over are the page's own key again: any of them it could be at.)
    else if (how !== 'push') places = keys.flatMap((k, i) => (k === key ? [i] : []));
  } else if (how === 'push') {
    // A page gone to is the last one, but for its own later entries. The ones before it stay in their places (a full
    // list's each move one down, its oldest gone).
    at = length - 1 - later;
    const before = was?.at != null ? was.keys.slice(0, was.at + 1) : [];
    const kept = (FULL.includes(length) ? before.slice(Math.max(0, before.length - at)) : before).slice(0, at);
    keys = [...kept, ...blanks(length - kept.length)];
  } else if (how === 'replace' && was?.at != null && was.keys.length === length) at = was.at;
  else {
    places = keys.flatMap((k, i) => (k === key ? [i] : []));
    if (places.length === 1) at = places[0];
  }
  if (at != null && (at < index || at > length - 1 - later)) at = null; // (what it said before can't be right)
  if (at != null) {
    keys[at] = key;
    if (!places.length) places = [at];
  }
  // (Several places it could be: known only when they all say the same.)
  const all = (is: (p: number) => boolean) => (!sure || !places.length || places.some(is) !== places.every(is) ? (length === 1 ? false : null) : places.every(is));
  return {
    keys, at,
    back: index > 0 || all((p) => p > 0),
    forward: later > 0 || all((p) => p < length - 1),
  };
}
