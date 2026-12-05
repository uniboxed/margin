// A page's preview click (content/peek.ts) asked of Margin.app (docs/PEEK-SPLIT.md §2): the copy pushes
// `peekOpen { id, url, source, tabId, notAfter }` for the page's window, and Margin.app answers with the request
// `peekAnswer { id, ok }` (accepted: it shows the card; refused: not a window it hosts, nothing hosted there, ...).
// The page's click waits for this answer only until `notAfter` (its own time, a little under the page's own wait):
// no answer by then is a no, and the app is told `peekCancel { id }` (a card it opened late for it is closed again),
// so a link never opens twice, in the card and where the page would have opened it.
//
// Memory only, a few at a time: each one settles by its time.

export function createPeekAnswers({ now = () => Date.now(), later = (fn: () => void, ms: number) => setTimeout(fn, ms) as unknown, cancel = (t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>) } = {}) {
  const waiting = new Map<string, { settle: (ok: boolean | null) => void }>();
  let n = 0;
  return {
    /** A new id for a click. */
    id: () => `peek-${now().toString(36)}-${(n++).toString(36)}`,
    /** The app's answer for `id`, or null once `notAfter` passed without one. */
    wait(id: string, notAfter: number): Promise<boolean | null> {
      return new Promise((resolve) => {
        const left = Math.max(0, notAfter - now());
        const timer = later(() => { if (waiting.get(id)) { waiting.delete(id); resolve(null); } }, left);
        waiting.set(id, { settle: (ok) => { cancel(timer); waiting.delete(id); resolve(ok); } });
      });
    },
    /** The app's `peekAnswer`: false when no click waits for it any more (too late: the page opened the link). */
    answer(id: unknown, ok: unknown): boolean {
      const w = typeof id === 'string' ? waiting.get(id) : undefined;
      if (!w) return false;
      w.settle(ok === true);
      return true;
    },
    /** For the tests: clicks waiting now. */
    pending: () => waiting.size,
  };
}

/** The largest number a link's box may hold, each way (margin-core card.rs LINK_LIMIT). */
const LINK_LIMIT = 100_000;
/**
 * A page's word on where its clicked link is (content/peek.ts PeekFrom), as it goes on to the app: `rect` four numbers
 * and `view` two, each finite and within LINK_LIMIT, the sizes not negative and the view at least a pixel; anything
 * else (a page's own message is the page's to make up) is no box: the card opens as before.
 */
export function peekFrom(v: unknown): { rect: [number, number, number, number], view: [number, number] } | null {
  if (!v || typeof v !== 'object') return null;
  const { rect, view } = v as { rect?: unknown, view?: unknown };
  const nums = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= LINK_LIMIT);
  if (!nums(rect, 4) || !nums(view, 2)) return null;
  const r = rect as [number, number, number, number], w = view as [number, number];
  if (r[2] < 0 || r[3] < 0 || w[0] < 1 || w[1] < 1) return null;
  return { rect: [r[0], r[1], r[2], r[3]], view: [w[0], w[1]] };
}
