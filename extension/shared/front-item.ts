// A space's item used last (the selected one breaks a tie, then its id): the item a split is made with when another is
// added to it (app/shared/library/library.ts `addToSplit`, the TS library the core's vectors come from). Margin.app's own
// copy is margin-core's (library/model/kept.rs `front_item_of`, library/picks.rs), which says its picks to the page in the
// state (app/shared/ui/picks.ts): the page never applies this rule itself. (The real screen, 2026-11-21 19:32: "Add to
// Split View" on the row of the Safari tab in front split it with Notes, used before it, while the page's own guess
// measured that tab beside itself.)
export type FrontCandidate = { id: string, spaceId?: unknown, lastActive?: unknown, wasActive?: unknown };

const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function frontItemOf<K extends FrontCandidate>(items: Iterable<K>, spaceId: unknown, except: string | null = null): K | null {
  let best: K | null = null;
  for (const k of items) {
    if (!k || k.spaceId !== spaceId || k.id === except) continue;
    if (!best) { best = k; continue; }
    const d = finite(k.lastActive) - finite(best.lastActive) || Number(!!k.wasActive) - Number(!!best.wasActive) || best.id.localeCompare(k.id);
    if (d > 0) best = k;
  }
  return best;
}
