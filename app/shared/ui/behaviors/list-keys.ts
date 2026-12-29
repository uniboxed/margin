// The keys of a list with a search over it, as each of the Library's sections is: Enter in the search opens the first of
// what was found, the arrows go from it into the rows and among them (in a grid by where they stand), and Delete takes
// out the row that has the keys, where one can be taken out and had back. The first is the first in sight: a list scrolled
// on has rows drawn above that.
export interface ListKeys {
  /** The rows drawn now, in order: what takes the keys in each. */
  rows: () => HTMLElement[];
  /** What pressing one does (none: its click). */
  open?: (row: HTMLElement) => void;
  remove?: (row: HTMLElement) => void;
}

function beside(rows: HTMLElement[], at: HTMLElement, key: string): HTMLElement | undefined {
  const i = rows.indexOf(at), here = at.getBoundingClientRect();
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const next = rows[key === 'ArrowLeft' ? i - 1 : i + 1];
    return next && Math.abs(next.getBoundingClientRect().left - here.left) > 1 ? next : undefined; // (one under another: a list)
  }
  const down = key === 'ArrowDown';
  let best: HTMLElement | undefined, top = 0, far = Infinity;
  for (let n = down ? i + 1 : i - 1; rows[n]; n += down ? 1 : -1) {
    const r = rows[n].getBoundingClientRect();
    if (Math.abs(r.top - here.top) < 1) continue; // (beside it)
    if (best && Math.abs(r.top - top) > 1) break; // (a line further)
    top = r.top;
    if (Math.abs(r.left - here.left) < far) { best = rows[n]; far = Math.abs(r.left - here.left); }
  }
  return best;
}

function firstSeen(rows: HTMLElement[]): HTMLElement | undefined {
  let list = rows[0]?.parentElement ?? null;
  while (list && !(list.scrollTop > 0)) list = list.parentElement;
  if (!list) return rows[0];
  const top = list.getBoundingClientRect().top;
  return rows.find((row) => row.getBoundingClientRect().top >= top - 1) ?? rows[0];
}

export function focusRow(row: HTMLElement) {
  // (An archived tab is a link without an address: WebKit gives it 0 for a tabIndex, and still no keys.)
  if (!row.hasAttribute('tabindex') && !row.matches('button, a[href]')) row.tabIndex = -1;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'nearest' });
}

/** Whether the key was one of these, and is done. */
export function listKeys(e: KeyboardEvent, search: HTMLInputElement | null, { rows: drawn, open, remove }: ListKeys): boolean {
  if (e.isComposing || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
  const target = e.target as HTMLElement;
  const typing = !!search && target === search;
  if (typing && e.key !== 'Enter' && e.key !== 'ArrowDown') return false;
  const rows = drawn();
  const at = rows.includes(target) ? target : null;
  if (!typing && !at) return false;
  if (e.key === 'Enter') {
    // (Nothing typed: nothing was looked for, and the first row isn't an answer.)
    if (typing && !search.value.trim()) return false;
    if (at?.localName === 'button') return false; // (the button's own)
    const row = at ?? firstSeen(rows);
    if (!row) return false;
    e.preventDefault();
    if (open) open(row); else row.click();
    return true;
  }
  if (at && remove && (e.key === 'Backspace' || e.key === 'Delete')) {
    e.preventDefault();
    // (The keys go to the row that takes its place, before this one is gone with them.)
    const i = rows.indexOf(at), next = rows[i + 1] ?? rows[i - 1];
    if (next) focusRow(next); else search?.focus({ preventScroll: true });
    remove(at);
    return true;
  }
  if (!e.key.startsWith('Arrow')) return false;
  const next = typing ? firstSeen(rows) : beside(rows, at!, e.key);
  if (next) focusRow(next);
  else if (at && e.key === 'ArrowUp') search?.focus({ preventScroll: true });
  else if (!at || !/Up|Down/.test(e.key)) return false;
  e.preventDefault();
  return true;
}
