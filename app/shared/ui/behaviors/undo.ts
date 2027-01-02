// Undo, for what a person does to the library (margin-core library/actions/undo.rs: closing, Clear, unpinning, a folder
// or a space deleted, a row moved…). The state says the last change that can be undone (`undo`: its id, its window, its
// words): new here and with words, they're the toast's, with an Undo button, for a few seconds; the words are the core's.
// ⌘Z (Ctrl+Z on Windows) undoes the last one, words or not, while Margin has the keys and no field of its does: a
// page or an app with the keys keeps its own ⌘Z, and so does a field, an Easel or Edit Theme Color.
//
// A change of a behavior's own that spans several requests is one undo when each says so in its payload:
// `rt.send(type, { …, undo: { group: 'an id', words: 'What the toast says' } })`.
import { panelAt } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';

/** An undo's toast stays this long (longer while the pointer is on it). */
export const UNDO_MS = 6000;

type Said = { id: number, window: number | null, words: string, at: number };

export function installUndo(rt: Rt) {
  let told: number | null = null; // the last change's id as of the last draw (null: nothing drawn yet)
  let toast: { id: string | null, of: number } | null = null;

  const last = (): Said | null => {
    const u = (rt.state as { undo?: Partial<Said> } | null)?.undo;
    return u && typeof u.id === 'number' ? { id: u.id, window: u.window ?? null, words: typeof u.words === 'string' ? u.words : '', at: Number(u.at) || 0 } : null;
  };
  const undo = (id?: number) => { void rt.send('undo', { windowId: rt.windowId() ?? undefined, ...(id == null ? {} : { id }) }); };

  function follow() {
    if (rt.still || !rt.vm?.ready) return;
    const u = last();
    const before = told;
    told = u?.id ?? 0;
    // (Undone some other way: its toast has nothing left to do.)
    if (toast && toast.of > told) { const { id } = toast; toast = null; rt.hideToast(id); }
    if (!u || !u.words || (u.window != null && u.window !== rt.windowId()) || u.id <= (before ?? 0)) return;
    // (The first draw, another theme's too: only a change of just now, for what's left of its time.)
    const left = before == null ? UNDO_MS - (Date.now() - u.at) : UNDO_MS;
    if (left < 800 || left > UNDO_MS) return;
    toast = { id: rt.showToast(u.words, { ms: left, instead: toast?.id, action: { label: 'Undo', run: () => { toast = null; undo(u.id); } } }), of: u.id };
  }

  const typing = (e: Event) => {
    // (In one of Margin's own panels, closed to this: what has the keys in it. The theme store's search.)
    const to = e.composedPath()[0], at = to instanceof rt.win.Element ? panelAt(to)?.activeElement ?? to : to;
    return at instanceof rt.win.Element && !!at.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  };
  const onKey = (e: KeyboardEvent) => {
    const mac = rt.host.platform?.os !== 'win';
    if (e.key.toLowerCase() !== 'z' || !(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) || e.shiftKey || e.altKey) return;
    if (e.defaultPrevented || e.repeat || typing(e) || rt.ui.palette.open || rt.busy() || !last()) return;
    e.preventDefault();
    rt.dispatch('undo', undefined, 'behavior');
  };
  // (In the app's window with nothing focused the key comes to the page itself, never to a theme's own tree in it.)
  rt.listen(rt.container, 'keydown', onKey);
  if (rt.host.appWindow && (rt.container as Node) !== rt.doc) rt.listen(rt.doc, 'keydown', onKey);

  return {
    // (Next turn: a toast is a draw of its own.)
    afterRender() { if (told !== (last()?.id ?? 0)) queueMicrotask(() => { if (!rt.destroyed) follow(); }); },
    busy: () => false,
  };
}
