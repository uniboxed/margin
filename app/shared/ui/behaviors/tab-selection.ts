// Selection belongs to one window. Only explicit edits cross the library boundary.
// Keep the durable item ID when a row wakes or sleeps and gets a different display ID.
import { commandsOf, type CoreCommand } from '../../../../extension/shared/search.ts';
import type { Rt } from '../runtime.ts';
import type { PinRow, TabRow, ViewModel } from '../view-model.ts';
import type { Target } from './drop-rules.ts';
import { itemOfRow, maxPanes } from '../picks.ts';
import { markdownLink } from '../easel-art.ts';
import { favoriteRefusal } from '../room.ts';
import { isPrivateWindow } from '../private-window.ts';

type Row = PinRow | TabRow;
type Pick = { tabId?: string, pinId?: string };
type Entry = { key: string, row: Row, pick: Pick };
export type Selection = {
  sourceSpace: string, picks: Pick[], loose: boolean, pinned: boolean, inFolder: boolean,
  canClose: boolean, closeKeys: string, canSleep: boolean, canSplit: boolean, web: boolean,
};

export function installTabSelection(rt: Rt, copyText: (text: string, label: string) => boolean) {
  const { view, host } = rt;
  const keys = new Set<string>();
  let selected: Selection | null = null;
  let anchor: string | null = null;
  let marked = new Set<Element>();
  let lastSpace: ViewModel['space'] | null = null;
  const mac = host.platform.os === 'mac';
  const toggle = (e: MouseEvent) => mac ? e.metaKey : e.ctrlKey;
  const keyOf = (kind: string, id: string | number, state = rt.state) => {
    if (kind === 'pin') return 'p:' + id;
    const mid = kind === 'tab' && itemOfRow(state, id);
    return mid ? 't:' + mid : null;
  };
  const includes = (kind: string, id: string | number) => !!selected && keys.has(keyOf(kind, id) ?? '');
  function entries(): Entry[] {
    const space = rt.vm?.space;
    if (!space) return [];
    const state = rt.state;
    const result: Entry[] = [];
    // The model also contains the rows outside the viewport of a windowed list.
    for (const row of space.pinnedFlat) {
      if (row.isFolder || row.away) continue;
      const tabId = itemOfRow(state, row.tabId);
      if (tabId && space.splits.some(s => s.panes.some(p => p.id === tabId))) continue;
      result.push({ key: 'p:' + row.id, row, pick: { pinId: row.id, ...(tabId ? { tabId } : {}) } });
    }
    for (const row of space.today) {
      if (row.away) continue;
      const tabId = itemOfRow(state, row.id);
      if (tabId) result.push({ key: 't:' + tabId, row, pick: { tabId } });
    }
    return result;
  }
  const chosen = () => entries().filter(r => keys.has(r.key));
  function paint() {
    if (!selected && !marked.size) return;
    const next = new Set<Element>();
    const state = rt.state;
    if (selected) for (const el of view.rowElements()) {
      const row = view.subjectOf(el);
      if (row && keys.has(keyOf(row.kind, row.id, state) ?? '')) {
        next.add(el);
        if (!marked.has(el)) {
          el.setAttribute('m-selected', '');
          el.setAttribute('aria-selected', 'true');
        }
      }
    }
    for (const el of marked) if (!next.has(el)) {
      el.removeAttribute('m-selected');
      el.removeAttribute('aria-selected');
    }
    marked = next;
  }
  function update(value: Selection | null) {
    const changed = !!value !== !!selected;
    selected = value;
    lastSpace = value ? rt.vm?.space ?? null : null;
    paint();
    if (changed) {
      host.perform?.('tabSelection', { active: !!value });
      rt.panelChanged();
    }
  }
  function clear() {
    anchor = null;
    if (!selected) return;
    keys.clear();
    update(null);
    if (!rt.destroyed && rt.ui.menu?.selection) rt.behaviors.menus.close();
  }
  function describe(rows: Entry[]): Selection | null {
    const space = rt.vm?.space;
    if (!space || !keys.size || rows.length !== keys.size) return null;
    const canClose = rows.every(e => !!e.pick.tabId);
    const picks = rows.map(e => e.pick);
    const web = rows.every(e => /^https?:\/\//i.test(address(e.row)));
    const apps = rows.filter(e => /^app:/i.test(e.row.url)).map(e => e.row.url);
    const canSplit = canClose && rows.length > 1 && rows.length <= (maxPanes(rt.state) ?? 4)
      && !rows.some(e => /^margin:/i.test(e.row.url)) && new Set(apps).size === apps.length;
    return { sourceSpace: space.id, picks, web, canClose, closeKeys: mac ? '⌘W' : 'Ctrl+W', canSplit,
      loose: rows.every(e => !e.pick.pinId), pinned: rows.every(e => !!e.pick.pinId),
      inFolder: rows.some(e => e.row.kind === 'pin' && !!e.row.folderId),
      canSleep: canClose && web && rows.every(e => e.row.open && !e.row.asleep),
    };
  }
  function reconcile(rows: Entry[]) {
    const group = describe(rows);
    if (group) update(group);
    else clear();
  }
  function address(row: Row) {
    return row.kind === 'pin' && !row.open ? row.rootUrl : row.url;
  }
  function valid(group: Selection, rows: Entry[]) {
    return selected === group && rt.vm?.space?.id === group.sourceSpace && rows.length === group.picks.length
      && rows.every(({ pick }, i) => pick.tabId === group.picks[i].tabId && pick.pinId === group.picks[i].pinId);
  }

  const ROWS = new Set(['folder.toggle', 'split.focus', 'favorite.open', 'space.switch', 'private.show']);
  const adds = (e: MouseEvent) => toggle(e) || e.shiftKey;
  function press(name: string, id: any, el: Element, event: MouseEvent, down: boolean) {
    // (With tabs chosen, a press that adds to them on a row that can't be chosen does nothing: they stay chosen.)
    if (selected && ROWS.has(name) && adds(event)) { event.preventDefault(); return 'select'; }
    if (!host.appWindow || isPrivateWindow(rt.state) || (name !== 'tab.activate' && name !== 'pin.open')) return false;
    const kind = name === 'pin.open' ? 'pin' : 'tab';
    if (!toggle(event) && !event.shiftKey) {
      if (down && includes(kind, id)) return 'defer'; // let the drag start without switching
      clear();
      return false;
    }
    const row = view.subjectOf(el);
    if (row?.kind !== kind || row.id !== id || row.pinned == null) { clear(); return false; }
    const key = keyOf(kind, id);
    const all = entries();
    const at = all.findIndex(r => r.key === key);
    if (!key || at < 0) { clear(); return false; }
    event.preventDefault();
    if (event.shiftKey) {
      let start = all.findIndex(r => r.key === anchor);
      if (start < 0) start = all.findIndex(r => r.row.active);
      if (start < 0) start = at;
      anchor = all[start].key;
      if (!toggle(event)) keys.clear();
      for (let i = Math.min(at, start); i <= Math.max(at, start); i++) keys.add(all[i].key);
    } else {
      if (keys.has(key)) keys.delete(key);
      else keys.add(key);
      anchor = key;
    }
    reconcile(all.filter(r => keys.has(r.key)));
    return 'select';
  }
  function menuFor(kind: string, id: any) {
    if (!includes(kind, id)) { clear(); return undefined; }
    return selected && selected.picks.length > 1 ? selected : undefined;
  }
  function run(group: Selection, action: string, arg?: any) {
    const rows = chosen();
    if (!valid(group, rows)) { clear(); return false; }
    const { picks, sourceSpace } = group;
    const payload = { selection: picks, sourceSpace, windowId: rt.windowId() };
    let type: string;
    let extra = {};
    switch (action) {
      case 'tab.copyUrl': case 'tab.markdown': {
        if (!group.web) return false;
        const text = rows.map(({ row }) => action === 'tab.copyUrl' ? address(row) : markdownLink(row.title, address(row)));
        return copyText(text.join('\n'), text.length === 1 ? 'Copied URL' : 'Copied ' + text.length + ' links');
      }
      case 'tab.close': if (!group.canClose) return false; type = 'closeTab'; break;
      case 'tab.unload': if (!group.canSleep) return false; type = 'unloadTab'; break;
      case 'tab.unpin': case 'pin.toTabs':
        if (!group.pinned) return false;
        type = 'unpin';
        if (action === 'pin.toTabs') extra = { keep: true };
        break;
      // (Dropped between two tabs: pins become tabs there, tabs picked with them go along.)
      case 'pin.toTabsAt': case 'tab.move':
        type = group.loose ? 'moveTab' : 'unpin';
        extra = { ...(group.loose ? {} : { keep: true }), nextTo: itemOfRow(rt.state, arg.nextTo), side: arg.side };
        break;
      case 'favorite.addAt': case 'favorite.addPinAt':
        type = 'addFavorite';
        extra = { beforeId: arg.before };
        break;
      case 'tab.pin': if (!group.loose) return false; type = 'pinTab'; break;
      case 'tab.pinAt': case 'pin.move':
        type = group.pinned ? 'movePin' : 'pinTab';
        extra = { folderId: arg.folder, beforeId: arg.before ?? null };
        break;
      case 'folder.new': type = 'createFolder'; break;
      // (Pins to its pinned area, tabs to its tabs, both together too.)
      case 'tab.moveToSpace': case 'pin.moveToSpace':
        type = group.pinned ? 'moveToSpace' : 'moveTabToSpace';
        extra = { spaceId: arg.space };
        break;
      case 'split.add': {
        if (!group.canSplit) return false;
        const panes = rows.map(e => ({ id: e.pick.tabId!, url: e.row.url }));
        const axis = rt.behaviors.split.selectionAxis(panes);
        if (!axis) { rt.showToast('Not enough room for these tabs'); return false; }
        type = 'createSplit';
        extra = { axis, focus: rows.find(e => e.row.active)?.pick.tabId ?? panes[0].id };
        break;
      }
      default: return false;
    }
    clear();
    if ((type === 'createFolder' || type === 'pinTab') && rt.vm?.space.pinsExpanded === false) {
      rt.setUi({ foldedPins: rt.ui.foldedPins?.filter(s => s !== sourceSpace) });
    }
    const failed = () => {
      if (!rt.destroyed && rt.vm?.space.id === sourceSpace) rt.showToast(type === 'pinTab' || type === 'createFolder'
        ? 'Couldn’t group these tabs. Check for duplicate pins.' : 'Couldn’t apply the change. Select the tabs again.');
    };
    void host.send(type, { ...payload, ...extra }).then(result => {
      if (rt.destroyed || rt.vm?.space.id !== sourceSpace) return;
      if (result == null || result === false) failed();
      else if (type === 'createFolder' && typeof result === 'string') rt.behaviors.rename.startWhenThere('folder', result);
    }, failed);
    return true;
  }

  function command(name: string) {
    if (!selected || rt.ui.editing || rt.ui.prompt || rt.ui.peek || rt.ui.palette.open) return name === 'close-selection';
    const action = name === 'copy-url' ? 'tab.copyUrl' : name === 'close-selection' ? 'tab.close'
      : name === 'toggle-pin' ? (selected.pinned ? 'tab.unpin' : 'tab.pin') : name === 'add-split' ? 'split.add' : null;
    if (!action) {
      if (name !== 'palette' && name !== 'focus-address') clear();
      return false;
    }
    rt.behaviors.menus.close();
    if (selected && !run(selected, action)) rt.showToast('This action isn’t available for the selected tabs');
    return true;
  }

  // Palette results, the menu and shortcuts share the same target. Use separate
  // command IDs so a state change cannot retarget Return to the foreground tab.
  function paletteState(state: Rt['state']) {
    if (!selected || !state) return state;
    const group = selected;
    const count = group.picks.length;
    const said = commandsOf(state);
    const list: CoreCommand[] = [];
    const add = (id: string, label: string, icon: string, action: string, aliases: string[], arg?: unknown, key: string | null = null) => {
      list.push({ id: 'selected-' + id, command: id, title: [{ text: label }], icon, key, on: true,
        words: [label.toLowerCase(), ...aliases], run: [['selection.run', { action, arg }]] });
    };
    const tabs = count === 1 ? '1 Tab' : count + ' Tabs';
    add('new-folder', 'New Folder with ' + tabs, 'folder-new', 'folder.new', ['new folder', 'create folder', 'create new folder']);
    if (group.web) add('copy-url', 'Copy ' + count + (count === 1 ? ' URL' : ' URLs'), 'copy', 'tab.copyUrl',
      ['copy urls', 'copy url', 'copy links'], undefined, 'copy-url');
    if (group.loose) add('pin', 'Pin ' + tabs, 'pin', 'tab.pin', ['pin', 'pin tabs'], undefined, 'toggle-pin');
    if (group.pinned) add('unpin', 'Unpin ' + tabs, 'unpin', 'tab.unpin', ['unpin', 'unpin tabs'], undefined, 'toggle-pin');
    if (group.canSplit) add('add-split', 'Open ' + tabs + ' in Split View', 'split', 'split.add', ['split', 'split view'], undefined, 'add-split');
    if (group.canSleep) add('sleep', 'Sleep ' + tabs, 'sleep', 'tab.unload', ['sleep tabs', 'unload tabs']);
    if (group.canClose) add('close-tab', 'Close ' + tabs, 'close', 'tab.close', ['close tabs', 'archive tabs']);
    for (const sp of state.spaces ?? []) if (sp.id !== group.sourceSpace) {
      add('move:' + sp.id, 'Move ' + tabs + ' to ' + sp.name, 'move', 'tab.moveToSpace',
        ['move to ' + sp.name.toLowerCase(), 'move tabs to ' + sp.name.toLowerCase()], { space: sp.id });
    }
    for (const f of state.folders ?? []) if (f.spaceId === group.sourceSpace) {
      add('folder:' + f.id, (group.loose ? 'Pin ' : 'Move ') + tabs + ' to ' + f.name, 'folder', 'pin.move',
        ['move to ' + f.name.toLowerCase(), 'pin to ' + f.name.toLowerCase()], { folder: f.id });
    }
    for (const c of said?.list ?? []) if (!c.front && c.command !== 'new-folder' && c.command !== 'clear-today') list.push(c);
    return { ...state, commands: { ...said, list } };
  }

  rt.listen(rt.container, 'pointerdown', (e: PointerEvent) => {
    if (!selected || e.button !== 0 || (mac && e.ctrlKey) || rt.ui.palette.open) return;
    const hit = view.actionAt(e.target);
    if (hit?.name === 'tab.activate' || hit?.name === 'pin.open' || hit && ROWS.has(hit.name) && adds(e) || (e.target as Element)?.closest?.('m-menu')) return;
    clear();
  }, true);
  rt.listen(rt.doc, 'keydown', (e: KeyboardEvent) => {
    if (!selected || e.defaultPrevented || rt.ui.palette.open || rt.ui.menu || rt.ui.editing || rt.behaviors.drag?.active()) return;
    if (e.key === 'Escape') { e.preventDefault(); clear(); }
  }, true);

  // Why the group can't be dropped there, in a few words (null: it can, or there's nothing to say).
  function refusal(group: Selection, where: Target): string | null {
    const state = rt.viewState();
    if (!('favoriteAdd' in where) || group !== selected) return null;
    // (Those the Favorites have already stay where they are; none left that they take: why.)
    let why: string | null = null;
    for (const { row } of chosen()) {
      why = favoriteRefusal(state, group.sourceSpace, address(row));
      if (!why) return null;
    }
    return why && group.picks.length > 1 && why.startsWith('Already') ? 'Already Favorites' : why;
  }

  return {
    press, clear, command, menuFor, run, paint, paletteState, refusal,
    current: () => selected,
    canDrop(group: Selection, where: Target) {
      if (group !== selected) return false;
      if ('tab' in where && where.tab != null) return !includes('tab', where.tab);
      if ('space' in where || 'favoriteAdd' in where) return true;
      if ('unpin' in where) return group.pinned;
      if ('folderId' in where) return !where.beforeId || !includes('pin', where.beforeId);
      return 'into' in where;
    },
    afterRender(vm: ViewModel) {
      if (!selected) return;
      if (vm.space?.id !== selected.sourceSpace || rt.ui.peek || rt.ui.editing || rt.ui.prompt) { clear(); return; }
      if (lastSpace === vm.space) return;
      const rows = chosen();
      if (!valid(selected, rows)) { clear(); return; }
      // Sleeping, waking or navigating can change the available actions. Keep the
      // target stable through unrelated draws, including opening its own menu.
      const group = describe(rows)!;
      if (group.web !== selected.web || group.canSleep !== selected.canSleep
          || group.canSplit !== selected.canSplit || group.inFolder !== selected.inFolder) {
        update(group);
        if (rt.ui.menu?.selection) rt.behaviors.menus.close();
      } else {
        lastSpace = vm.space;
        paint();
      }
    },
    destroy() {
      if (selected) host.perform?.('tabSelection', { active: false });
      selected = null;
      lastSpace = null;
      keys.clear();
      marked.clear();
    },
  };
}
