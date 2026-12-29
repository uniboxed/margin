// The sidebar's lists by the keyboard alone: Tab stops once at each (the favorites, the pins, the tabs with New Tab),
// on its row in front, else its first; the arrows, Home and End go from row to row; Enter or Space opens the one with
// the ring, F2 renames it, ⌃Return (Shift+F10, the menu key) opens its menu, and Tab goes on to its own buttons.
// A row is made one to stop at as Tab is pressed, and no longer once the pointer is: a press on a row never takes the
// keys from where they are, and nothing is counted as the sidebar is drawn.
import type { Rt } from '../runtime.ts';

const LISTS = { pins: ['pin.open', 'folder.toggle'], tabs: ['tab.new', 'private.show', 'tab.activate', 'split.focus'] };
const KIND: Record<string, 'tab' | 'pin' | 'folder' | 'favorite' | 'private'> = { 'favorite.open': 'favorite', 'pin.open': 'pin', 'folder.toggle': 'folder', 'tab.activate': 'tab', 'split.focus': 'tab', 'private.show': 'private' };

export function installRowKeys(rt: Rt) {
  const { view, container } = rt;
  let armed: HTMLElement[] = []; // the rows given a tabindex
  // The one with the keys, as long as it has them: a press elsewhere, another window or a field lets go of it.
  let at: { list: number, row: number, el: HTMLElement, space: unknown } | null = null;

  const drawn = (el: Element) => el.getClientRects().length > 0 && !el.closest('[inert], [m-closing], .m-drag-ghost, .m-row-ghost');
  function lists(): HTMLElement[][] {
    const list = rt.behaviors.scroll?.element();
    const of = (names: string[], within?: Element | null) => (within ? names.flatMap((name) => view.actionElements(name, within) as HTMLElement[]) : [])
      .filter(drawn).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
    return [view.marked('m-drag', 'favorite').filter((el) => view.actionOf(el)?.name === 'favorite.open' && drawn(el)) as HTMLElement[],
      of(LISTS.pins, list), of(LISTS.tabs, list)];
  }
  function disarm() {
    for (const el of armed) { el.removeAttribute('m-row-stop'); if (view.actionOf(el)?.name === 'folder.toggle') el.tabIndex = 0; else el.removeAttribute('tabindex'); }
    armed = [];
  }
  function arm() {
    const now = container.activeElement;
    disarm();
    for (const rows of lists()) {
      const stop = rows.find((el) => el === now) ?? rows.find((el) => el.classList.contains('active')) ?? rows[0];
      for (const el of rows) {
        // (Folders are ones to stop at by their markup: only while they're the list's one here.)
        if (el !== stop && view.actionOf(el)?.name !== 'folder.toggle') continue;
        el.tabIndex = el === stop ? 0 : -1;
        el.toggleAttribute('m-row-stop', el === stop);
        armed.push(el);
      }
    }
  }
  function go(el: HTMLElement | undefined) {
    if (!el) return;
    for (const other of armed) if (other !== el && listOf(other) === listOf(el)) { other.tabIndex = -1; other.removeAttribute('m-row-stop'); }
    if (!armed.includes(el)) armed.push(el);
    el.tabIndex = 0;
    el.setAttribute('m-row-stop', '');
    el.focus({ preventScroll: true });
    rt.behaviors.scroll?.reveal?.(el);
  }
  const listOf = (el: Element) => { const name = view.actionOf(el)?.name ?? ''; return name === 'favorite.open' ? 0 : LISTS.pins.includes(name) ? 1 : 2; };
  /** The tile above or below one in the favorites' grid: the nearest in the next line of them. */
  function beside(rows: HTMLElement[], el: HTMLElement, down: boolean) {
    const box = el.getBoundingClientRect(), x = box.left + box.width / 2;
    const past = rows.map((r) => ({ r, b: r.getBoundingClientRect() })).filter(({ b }) => (down ? b.top >= box.bottom - 1 : b.bottom <= box.top + 1));
    const line = down ? Math.min(...past.map((p) => p.b.top)) : Math.max(...past.map((p) => p.b.top));
    return past.filter((p) => Math.abs(p.b.top - line) < 2).sort((a, b) => Math.abs(a.b.left + a.b.width / 2 - x) - Math.abs(b.b.left + b.b.width / 2 - x))[0]?.r;
  }

  // A press can switch spaces before the old row blurs. Retire its stop before the press runs.
  rt.listen(container, 'pointerdown', () => {
    at = null;
    if (armed.length) disarm();
  }, true);
  rt.listen(container, 'focus', (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!armed.includes(el)) { at = null; return; }
    const list = listOf(el);
    at = { list, row: lists()[list].indexOf(el), el, space: rt.vm?.space?.id };
  }, true);
  // (A row that goes takes the keys with it, in some engines with this event too: only one still there has let go of them.)
  rt.listen(container, 'blur', () => {
    const was = at;
    if (was) queueMicrotask(() => { if (at === was && was.el.isConnected) at = null; });
  }, true);
  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key === 'Tab') { if (!e.metaKey && !e.ctrlKey && !e.altKey && !rt.behaviors.rename?.active()) arm(); return; }
    const el = e.target as HTMLElement;
    const hit = view.actionOf(el);
    if (!hit || (!KIND[hit.name] && hit.name !== 'tab.new') || el.localName === 'button' && !armed.includes(el)) return;
    const rows = lists()[listOf(el)], i = rows.indexOf(el);
    if (i < 0) return;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
    const kind = KIND[hit.name];
    if (kind && ((e.key === 'Enter' && e.ctrlKey && !e.metaKey && !e.altKey) || (e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu')) rt.behaviors.menus.showAt(el);
    else if (!plain) return;
    else if (e.key === 'Enter' || e.key === ' ') { if (!e.repeat) rt.dispatch(hit.name, hit.arg, 'behavior'); }
    else if (e.key === 'F2' && kind && kind !== 'private') { if (rt.behaviors.rename.shown(kind, hit.arg as string)) rt.behaviors.rename.start(kind, hit.arg as string); }
    else if (e.key === 'Home') go(rows[0]);
    else if (e.key === 'End') go(rows.at(-1));
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const down = e.key === 'ArrowDown';
      go(kind === 'favorite' ? beside(rows, el, down) : rows[i + (down ? 1 : -1)]);
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && kind === 'folder') {
      // (As in the Mac's own lists: → opens a folder, ← shuts it.)
      if ((el.getAttribute('aria-expanded') === 'true') !== (e.key === 'ArrowRight')) rt.dispatch(hit.name, hit.arg, 'behavior');
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (kind === 'favorite' || hit.name === 'split.focus')) go(rows[i + (e.key === 'ArrowRight' ? 1 : -1)]);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });

  return {
    afterRender() {
      // (The row with the keys closed: the one now in its place has them; another space shown: its row in front.)
      const was = at;
      if (!was || was.el.isConnected) return;
      at = null;
      const now = container.activeElement;
      if (now && now !== rt.doc.body) return;
      const rows = lists()[was.list];
      const front = was.space === rt.vm?.space?.id ? null : rows.find((el) => el.classList.contains('active')) ?? rows[0];
      go(front ?? rows[Math.min(Math.max(was.row, 0), rows.length - 1)]);
    },
    destroy: disarm,
  };
}
