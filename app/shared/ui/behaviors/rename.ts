// A name edited in place (themes/arcadia/sidebar.js, "renaming a folder in
// place"): `m-rename="folder"` on the element showing a folder's name,
// `m-rename="space"` on a space's (its chip's, or the space shown's when
// it's in no list). A double-click on it, or on its folder's row (whose
// first click toggled the folder: undone; on the name itself it waits
// for the second, so nothing folds), the menu's Rename, or a folder
// just made, edits it there: the element itself becomes editable (plain
// text, the theme's own look, with the class `m-renaming`), its name
// selected. Nothing moves and nothing comes round it (Arc's; ui/render.ts,
// tests/theme/rename.test.ts). Enter or leaving the field saves (renameFolder / renameSpace,
// trimmed, not when empty or unchanged), and so does its row going away (another space shown); Escape
// puts it back. It takes 40 characters, a tab's or pin's name 80, and no more: a page's title longer than that is there to
// be edited as much of it as a name keeps, and a letter too many is said, never swallowed. Saved, the new name shows at once
// (ui/runtime.ts), not the old one until storage comes back. A double-click on a space's chip opens
// the space editor (as today).
import type { Rt } from '../runtime.ts';
import { NAME_MAX, TITLE_MAX } from '../actions.ts';

const UNDO_TOGGLE_MS = 800;
const KEYS_BACK_MS = 250;
/** How long a click on a folder's name waits for a second one before it opens or closes the folder. */
export const NAME_CLICK_MS = 220;
type RenameKind = 'folder' | 'space' | 'tab' | 'pin' | 'favorite';

// Count UTF-16 units as the library does, without cutting a surrogate pair in two.
function cut(text: string, max: number) {
  if (text.length <= max) return text;
  return text.slice(0, /[\ud800-\udbff]/.test(text[max - 1]) ? max - 1 : max);
}

// Start with as much of a page title as a name can keep. Prefer a word boundary near its end.
function editableName(text: string, max: number) {
  if (text.length <= max) return text;
  const at = cut(text, max + 1).search(/\s+\S*$/);
  return cut(text, at > max / 2 ? at : max).replace(/[\s,;:|·–—-]+$/, '');
}

export function installRename(rt: Rt) {
  const { view, doc, container } = rt;
  let editing: { kind: RenameKind, id: string | number, el: HTMLElement, saved: Node[], hidden: string | null, role: string | null, was: string, hadCustom: boolean, ending: boolean } | null = null;
  let wanted: { kind: RenameKind, id: string | number, until: number } | null = null; // one to edit once it's drawn (a folder just made)
  let leaving: ReturnType<typeof setTimeout> | null = null; // the window's keys gone, the name still its field

  // Whose name an m-rename element shows. (A split's part is a tab by its `tabId`.)
  const idAt = (el: Element, kind: string) => {
    const item = view.subjectOf(el) as { id?: string | number, tabId?: string | number } | null;
    return kind === 'space' ? item?.id ?? rt.vm?.space?.id : kind === 'tab' ? item?.tabId ?? item?.id : item?.id;
  };
  // The m-rename element for a folder, space, tab, pin or favorite, if it's drawn and seen (a theme can hide a name, the
  // open Library hides the sidebar's: the one on its card then).
  function elementFor(kind: RenameKind, id: string | number) {
    for (const el of view.marked('m-rename', kind)) {
      if (idAt(el, kind) === id && el.getClientRects().length && rt.win.getComputedStyle(el).visibility !== 'hidden') return (el as HTMLElement);
    }
    return null;
  }
  const infoOf = (kind: RenameKind, id: string | number): { name: string, hadCustom: boolean } | null => {
    const state = rt.viewState();
    if (!state) return null;
    if (kind === 'folder') {
      const f = state.folders?.find((x) => x.id === id);
      return f ? { name: f.name ?? '', hadCustom: false } : null;
    }
    if (kind === 'space') {
      const sp = state.spaces?.find((x) => x.id === id);
      return sp ? { name: sp.name ?? '', hadCustom: false } : null;
    }
    if (kind === 'pin') {
      const p = state.pins?.find((x) => x.id === id);
      return p ? { name: (p.customTitle || p.title || ''), hadCustom: !!p.customTitle } : null;
    }
    if (kind === 'favorite') {
      const fav = state.favorites?.find((x) => x.id === id);
      return fav ? { name: (fav.customTitle || fav.title || ''), hadCustom: !!fav.customTitle } : null;
    }
    const t = typeof id === 'string' ? state.keptTabs?.[id] : state.tabs?.[id];
    return t ? { name: (t.customTitle || t.title || ''), hadCustom: !!t.customTitle } : null;
  };
  const maxOf = (kind: RenameKind) => (kind === 'tab' || kind === 'pin' ? TITLE_MAX : NAME_MAX);
  const labelFor = (kind: RenameKind) => (kind === 'folder' ? 'Folder name' : kind === 'space' ? 'Space name' : kind === 'pin' ? 'Pin name' : kind === 'favorite' ? 'Favorite name' : 'Tab name');

  function start(kind: RenameKind, id: string | number) {
    if (editing) commit();
    const info = infoOf(kind, id);
    if (info == null) return false;
    rt.behaviors.peek?.bringOut('edit');
    const el = elementFor(kind, id);
    if (!el) { wanted = { kind, id, until: Date.now() + 3000 }; return true; }
    wanted = null;
    // (Made or asked for further down the list: there at once, not typed out of sight.)
    rt.behaviors.scroll?.reveal?.(el);
    rt.behaviors.menus?.close();
    const saved = [...el.childNodes], hidden = el.getAttribute('aria-hidden'), role = el.getAttribute('role');
    const name = editableName(info.name, maxOf(kind));
    editing = { kind, id, el, saved, hidden, role, was: name, hadCustom: info.hadCustom, ending: false };
    full = false;
    el.replaceChildren(doc.createTextNode(name));
    try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.spellcheck = false;
    el.removeAttribute('aria-hidden');
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-label', labelFor(kind));
    el.classList.add('m-renaming');
    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', onBlur);
    el.addEventListener('focus', stays);
    el.addEventListener('paste', onPaste);
    el.addEventListener('beforeinput', onLimit);
    el.focus({ preventScroll: true });
    try { (container as any).getSelection?.()?.selectAllChildren?.(el) ?? doc.getSelection()?.selectAllChildren(el); } catch {}
    rt.setUi({ editing: { kind, id } });
    return true;
  }
  function stop() {
    const e = editing;
    if (!e) return null;
    editing = null;
    e.ending = true;
    stays();
    e.el.removeEventListener('keydown', onKey);
    e.el.removeEventListener('blur', onBlur);
    e.el.removeEventListener('focus', stays);
    e.el.removeEventListener('paste', onPaste);
    e.el.removeEventListener('beforeinput', onLimit);
    const typed = e.el.textContent ?? '';
    e.el.removeAttribute('contenteditable');
    if (e.role != null) e.el.setAttribute('role', e.role); else e.el.removeAttribute('role');
    e.el.removeAttribute('aria-label');
    e.el.removeAttribute('spellcheck');
    if (e.hidden != null) e.el.setAttribute('aria-hidden', e.hidden);
    e.el.classList.remove('m-renaming');
    e.el.replaceChildren(...e.saved);
    e.el.scrollLeft = 0; // (a long name, its end typed at: back to its start)
    if (e.el.isConnected && (container as any).activeElement === e.el) e.el.blur();
    rt.setUi({ editing: null });
    return { ...e, typed };
  }
  function commit() {
    const e = stop();
    if (!e) return;
    const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
    const typed = plain(e.typed), name = cut(typed, maxOf(e.kind));
    // (Left as it was: nothing's saved, a long title stays the page's own, whole.)
    if (typed === plain(e.was)) return;
    if (!name && !e.hadCustom) return; // (nothing typed: a name of one's own given up, and only that)
    const { id } = e;
    if (e.kind === 'folder') rt.dispatch('folder.setName', { folder: id, name }, 'behavior');
    else if (e.kind === 'space') rt.dispatch('space.setName', { space: id, name }, 'behavior');
    else if (e.kind === 'pin') rt.dispatch('pin.setTitle', { pin: id, name }, 'behavior');
    else if (e.kind === 'favorite') rt.dispatch('favorite.setTitle', { favorite: id, name }, 'behavior');
    else rt.dispatch('tab.setTitle', { tab: id, name }, 'behavior');
  }
  const cancel = () => { stop(); };
  function onKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); commit(); }
    else if (event.key === 'Escape') { event.preventDefault(); cancel(); }
  }
  // Left: saved. (Still the field there is, only the window's keys went: the tab double-clicked wasn't the one in front, and
  // its app took them as it came up. Margin gives them back a few ms later; saved if they stay away.)
  function onBlur() {
    if (!editing || editing.ending) return;
    if ((container as any).activeElement !== editing.el) return commit();
    stays();
    leaving = setTimeout(commit, KEYS_BACK_MS);
  }
  function stays() { if (leaving != null) clearTimeout(leaving); leaving = null; }
  // Plain text only, on one line, where 'plaintext-only' isn't supported.
  function onPaste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text/plain');
    if (text == null) return;
    event.preventDefault();
    const line = text.replace(/\s+/g, ' '), left = Math.max(0, room());
    if (line.trimEnd().length > left) sayFull();
    doc.execCommand?.('insertText', false, cut(line, left));
  }
  // How many more characters the field takes, the ones selected in it not counted.
  function room() {
    const e = editing;
    if (!e) return 0;
    const picked = String((container as any).getSelection?.() ?? doc.getSelection?.() ?? '');
    return maxOf(e.kind) - (e.el.textContent ?? '').length + picked.length;
  }
  // At the limit the field takes no more, and says so once: nothing typed is lost later, or without a word.
  let full = false;
  function sayFull() {
    if (!full && editing) rt.showToast(`A name can have up to ${maxOf(editing.kind)} characters`);
    full = true;
  }
  function onLimit(event: InputEvent) {
    if (!editing || event.isComposing || !event.inputType.startsWith('insert') || event.inputType === 'insertCompositionText') return;
    if ((event.data ?? '').length <= room()) return;
    event.preventDefault();
    sayFull();
  }

  // A folder's name pressed, its words themselves: the folder opens or closes once no second press came (that one renames
  // it), so its rows don't go and come back under the name being edited. Anywhere else on its row, the room after the words
  // too, and by the keyboard, at once.
  let toggling: { id: unknown, timer: ReturnType<typeof setTimeout> } | null = null;
  let spared: unknown = null; // the folder whose double-click toggled nothing: its first click was still waiting
  const holdOff = () => { const t = toggling; if (t) rt.cancel(t.timer); toggling = null; return t; };
  /** Whether a press is on a name's own words (a little beside them too), not in the room its element has after them. */
  function onWords(name: Element, event: MouseEvent) {
    const words = doc.createRange();
    words.selectNodeContents(name);
    const box = words.getBoundingClientRect();
    return event.clientX >= box.left - 4 && event.clientX <= box.right + 4;
  }

  rt.listen(container, 'dblclick', (e: MouseEvent) => {
    if (!view.owns(e.target) || (editing && editing.el.contains((e.target as Node)))) return;
    const own = view.behaviorAt(e.target, 'm-rename');
    if (own) {
      const kind = own.value, id = idAt(own.el, kind);
      if ((kind === 'folder' || kind === 'space' || kind === 'tab' || kind === 'pin' || kind === 'favorite') && id != null) {
        e.stopPropagation();
        if (kind === 'folder') undoToggle(id);
        start(kind, id);
      }
      return;
    }
    const hit = view.actionAt(e.target);
    if (hit?.name === 'folder.toggle') {
      // A folder's row: its name.
      const el = view.marked('m-rename', 'folder').find((r) => hit.el.contains(r) || r.contains(hit.el));
      if (!el) return;
      e.stopPropagation();
      undoToggle(hit.arg);
      start('folder', hit.arg as string); // (its folder's id; none: no folder has it)
    } else if (hit?.name === 'space.switch' || hit?.name === 'space.edit') {
      e.stopPropagation();
      // (Its first click is on its way there.)
      rt.dispatch('space.edit', hit.arg, 'behavior', { coming: hit.name === 'space.switch' });
    }
  });
  // Its first click toggled it: back as it was.
  function undoToggle(folderId: unknown) {
    const t = rt.lastToggle, none = holdOff()?.id === folderId || spared === folderId;
    spared = null;
    if (!none && t && t.folderId === folderId && Date.now() - t.at < UNDO_TOGGLE_MS) void rt.host.send('setFolderOpen', { folderId, open: t.wasOpen });
  }

  return {
    start,
    /** A click on a folder's row, on its name's words (`target`): whether it waits for a second one (its folder toggled
     *  later). */
    waitsForSecond(folderId: unknown, target: EventTarget | null, event: MouseEvent) {
      const name = event.detail > 0 ? view.behaviorAt(target, 'm-rename', 'folder') : null;
      if (!name || (toggling?.id !== folderId && !onWords(name.el, event))) return false;
      const was = holdOff();
      if (was && was.id !== folderId) rt.dispatch('folder.toggle', was.id, 'behavior');
      // (The second click: its double-click renames, and undoes what a first one long before it did.)
      spared = was?.id === folderId ? folderId : null;
      if (spared != null || event.detail > 1) return true;
      toggling = { id: folderId, timer: rt.later(() => { toggling = null; rt.dispatch('folder.toggle', folderId, 'behavior'); }, NAME_CLICK_MS) };
      return true;
    },
    /** Whether its name is on screen to be edited (a favorite's tile shows none in most themes). */
    shown: (kind: RenameKind, id: string | number) => !!elementFor(kind, id),
    /** Edit it once it's drawn (a folder just made: sidebar.js pendingRename). */
    startWhenThere(kind: RenameKind, id: string | number) {
      if (infoOf(kind, id) != null && elementFor(kind, id)) return start(kind, id);
      wanted = { kind, id, until: Date.now() + 3000 };
      rt.behaviors.peek?.bringOut('edit');
      return true;
    },
    /** Whether a node is in the name being edited (its clicks aren't the row's). */
    // (`node`: an event's target in Margin's UI.)
    editingContains: (node: EventTarget | null | undefined) => !!editing && !!node && editing.el.contains(node as Node),
    active: () => editing != null,
    afterRender() {
      // (Its row went, another space shown: saved, as leaving the field is. The thing itself gone: nothing to save.)
      if (editing && infoOf(editing.kind, editing.id) == null) { cancel(); return; }
      if (editing && !editing.el.isConnected) { commit(); return; }
      if (wanted && !editing) {
        if (Date.now() > wanted.until) wanted = null;
        else if (infoOf(wanted.kind, wanted.id) != null && elementFor(wanted.kind, wanted.id)) start(wanted.kind, wanted.id);
      }
    },
    busy: () => editing != null || wanted != null && Date.now() <= wanted.until,
    destroy() { holdOff(); if (editing) commit(); },
  };
}
