// What a context menu holds (ui/behaviors/menus.ts draws it from the theme's
// `menu` part): today's right-click menu on tabs, pins and folders
// (themes/arcadia/sidebar.js menuItems), the "+" menu, and one for spaces.
// Each item runs one of Margin's checked actions (ui/actions.ts), two-value
// ones included: the view model shows only the label (ui/view-model.ts),
// the runtime keeps the action. Pure: runs in Node.

import { spacePlaces } from '../browsers/places.ts';
import type { State } from '../../../../types/margin';
import type { FavoriteRow, FolderRow, PinRow, SpaceView } from '../view-model.ts';
import type { Selection } from './tab-selection.ts';
import { addOns } from '../add-ons.ts';
import { commandKeys } from '../command-view.ts';
import { MAX_FOLDER_DEPTH, folderDepth } from '../../../../extension/shared/pinned-rules.ts';
import { favoriteRefusal, pinRefusal } from '../room.ts';
import { layoutOf, panesLie, paneToward, treeOf } from '../../../../extension/shared/split-tree.ts';
import { spaceThemesOn } from '../space-theme.ts';
import { appKeysFor, formatAppKey } from '../../../../extension/shared/app-keys.ts';
import { smartState } from '../brief-settings.ts';
import { DEFAULT_BROWSER } from '../platform.ts';
import { isPrivateWindow } from '../private-window.ts';

// What a menu says of a folder or a space, by its name, with the icon the person gave it.
const placed = (words: string, emoji: string | null | undefined, name: string) => {
  const mark = (emoji ?? '').trim();
  return { label: `${words} ${mark ? `${mark} ` : ''}${name}`.trim(), extra: { mark, plain: `${words} ${name}`.trim() } };
};

// A site's name for a menu, whose rows have the room for about this much of one: no `www.`, a longer one its two ends.
const HOST_ROOM = 22;
const shortHost = (host: string) => {
  const name = host.replace(/^www\./, '');
  return name.length <= HOST_ROOM ? name : `${name.slice(0, HOST_ROOM - 13)}…${name.slice(-12)}`;
};

// Margin.app's key for a new split (Settings' `appKeys.addSplit`, ⌃⇧= by default), '' when it's off.
const splitKeys = (settings: unknown) => formatAppKey('addSplit', appKeysFor(settings).addSplit);
import { keepThisSite } from '../browsers/places.ts';
import { matchAirTrafficRule } from '../../../../extension/shared/air-traffic.ts';

// The space editor's swatches (Arcadia's).
export const SPACE_COLORS = Object.freeze(['#6c5ce7', '#0984e3', '#00b894', '#fdcb6e', '#e17055', '#d63031', '#e84393', '#636e72']);
export const SPACE_COLOR_NAMES = Object.freeze(['Purple', 'Blue', 'Green', 'Yellow', 'Orange', 'Red', 'Pink', 'Gray']);

export type MenuItem = { id: string, label: string, separator: boolean, danger: boolean, confirm: boolean, action: string | null, arg?: any,
  /** The one that's so now, of several to choose from. */
  chosen?: boolean,
  /** Drawn, doing nothing (a feature Margin doesn't have yet: Arc's "+"); `hint` says so. */
  inert?: boolean, hint?: string, group?: string,
  /** Its key, shown at its right (`⌘T`); its glyph's name, for a theme that draws one (`space`, `folder`, `boost`, `split`, `tab`). */
  keys?: string, icon?: string,
  /** A folder's or a space's own icon ('' for one with none), and the label without it: for a menu that draws icons, where
   *  it goes in the icon's place (one with none: the theme's own folder, a space's dot). `label` has it in its words. */
  mark?: string, plain?: string };
/** The profiles a space's new tabs can open in (Margin.app's, of its browser: `features.profileNames`), and the one they
 *  do: the one picked (`picked`), else its own, else the browser's default. */
export function profilesOf(space: unknown, features: Record<string, any> | null | undefined, picked: unknown = null): { list: { id: string, name: string }[], id: string } {
  const sp = space as { browser?: unknown, profile?: unknown } | null | undefined, known = features?.profileNames;
  const browser = typeof sp?.browser === 'string' && sp.browser ? sp.browser : DEFAULT_BROWSER;
  const names = known?.names?.[browser];
  const list = Object.entries((names && typeof names === 'object' ? names : {}) as Record<string, unknown>)
    .flatMap(([id, name]) => (typeof name === 'string' && id.length <= 40 ? [{ id, name: name.slice(0, 40) }] : []));
  const has = (id: unknown): id is string => list.some((p) => p.id === id);
  return { list, id: [picked, sp?.profile, known?.fallback?.[browser]].find(has) ?? list[0]?.id ?? '' };
}
/** `look`: the theme's way of drawing it (`arc`: Arc's "+" menu, the theme's `--m-add-menu`; ui/behaviors/menus.ts). */
export type MenuTarget = { kind: 'addOn' | 'tab' | 'pin' | 'favorite' | 'folder' | 'preview' | 'space' | 'add' | 'profile' | 'pane' | 'archived' | 'private', id?: string | number | null, look?: string | null, group?: string, /** The profile picked so far (`profile`'s menu). */ profile?: string | null, selection?: Selection, /** The theme draws Create a Space (`newSpace`): New Space opens it, nothing made yet. */ creates?: boolean, /** Its name is on screen (false: not, so there's nothing to rename in place). */ named?: boolean, /** A pane's bar with no room for the site controls' button. */ controls?: boolean };

/**
 * The items of the menu for `target`, from the stored state and the space
 * as the sidebar shows it (ui/view-model.ts `space`: its `pinned` area, the
 * folders and pins in the order shown). None: no menu (its subject is gone).
 * */
// (`features`: the host's (Margin.app's imported themes: a space may have one). Every caller gives the same,
// so the items and their ids are the same where they're drawn and where one is run.)
export function menuItems(target: MenuTarget | null | undefined, { state, space, favorites = null, features = null }: { state: (Omit<Partial<State>, 'settings'> & { settings?: Partial<State['settings']> } & Record<string, any>) | null, space: SpaceView | null | undefined, favorites?: { items: FavoriteRow[] } | null, features?: Record<string, any> | null }): MenuItem[] {
  if (!target || !state) return [];
  const list: MenuItem[] = [];
  let n = 0;
  let s = 0;
  const item = (label: string, action: string, arg?: unknown, extra = {}) => list.push({ id: `i${n++}`, label, separator: false, danger: false, confirm: false, action, ...(arg === undefined ? {} : { arg }), ...extra });
  const place = (words: string, emoji: string | null | undefined, name: string, action: string, arg: unknown) => {
    const { label, extra } = placed(words, emoji, name);
    item(label, action, arg, extra);
  };
  const separator = () => { if (list.length && !list.at(-1)!.separator) list.push({ id: `s${s++}`, label: '', separator: true, danger: false, confirm: false, action: null }); };
  if (target.kind === 'addOn') {
    const row = addOns(state, features).find(r => r.id === target.id);
    if (!row) return [];
    item('Rename', 'rename');
    item('Change…', 'change');
    if (row.kind === 'code') item('What It May Do', 'permissions');
    item(row.on ? 'Turn Off' : 'Turn On', 'toggle');
    separator();
    item('Remove', 'remove', undefined, { danger: true });
    return list;
  }
  // (A split names its panes by their items: an open tab's `mid`, never its number.)
  const paneOf = (tabId: unknown) => state.tabs?.[tabId as number]?.mid ?? String(tabId);
  const splitOf = (tabId: unknown) => (state.splits ?? []).find((g) => g.panes.includes(paneOf(tabId)) || g.panes.includes(String(tabId)));
  const splitItems = (split: NonNullable<State['splits']>[number], tabId: unknown) => {
    item('Separate from Split View', 'split.breakOut', tabId);
    if (split.panes.length > 2) item('Separate All Tabs', 'split.separate', tabId);
    const two = split.panes.length < 3, tree = treeOf(split), pane = split.panes.includes(String(tabId)) ? String(tabId) : paneOf(tabId);
    // (Two change places. Of more, this pane with the one beside it, each way there is one: as the keys that move it.)
    if (two) item('Swap Panes', 'split.swap', split.id);
    else {
      const at = split.panes.indexOf(pane), boxes = panesLie(tree);
      for (const [side, label, icon] of [['left', 'Move Left', 'left'], ['right', 'Move Right', 'right'], ['top', 'Move Up', 'up'], ['bottom', 'Move Down', 'down']] as const) {
        const to = paneToward(boxes, at, side);
        if (to >= 0) item(label, 'split.swapPanes', { split: split.id, a: at, b: to }, { icon });
      }
    }
    // (Three or more in one row or column: Arrange in Columns and in Rows below say the same.)
    const now = layoutOf(tree);
    if (two || (now !== 'columns' && now !== 'rows')) item(split.axis === 'vertical' ? 'Side by Side' : 'Stacked', 'split.toggleAxis', split.id, { icon: split.axis === 'vertical' ? 'layout' : 'stacked' });
    // (Its layouts, docs/FLEX-SPLIT.md step 4: from three panes a grid, and this pane as the main one. The one it's in has a checkmark.)
    if (two) return;
    const arrange = (label: string, preset: string, main: unknown, on: boolean) =>
      item(label, 'split.arrange', { split: split.id, preset, main }, { icon: preset, ...(on ? { keys: '✓' } : {}) });
    arrange('Arrange in Columns', 'columns', null, now === 'columns');
    arrange('Arrange in Rows', 'rows', null, now === 'rows');
    arrange('Arrange in a Grid', 'grid', null, now === 'grid');
    arrange('Make This the Main Pane', 'main', tabId, typeof now === 'object' && now?.main === pane);
  };
  const pinned = space?.pinned ?? [];
  const flat = space?.pinnedFlat ?? null;
  // Include destinations under collapsed parents. Keep the complete path for duplicate names.
  const folders = (state.folders ?? []).filter(f => f.spaceId === space?.id);
  const byId = new Map(folders.map(f => [f.id, f]));
  const destination = (folder: typeof folders[number]) => {
    const path = [folder.name];
    const seen = new Set([folder.id]);
    let parent = folder.parentId;
    while (parent && !seen.has(parent)) {
      const row = byId.get(parent);
      if (!row) break;
      path.unshift(row.name);
      seen.add(parent);
      parent = row.parentId;
    }
    return path.join(' › ');
  };
  if (target.selection) {
    const group = target.selection;
    if (space?.id !== group.sourceSpace) return [];
    const tabs = group.picks.length + ' Tabs';
    const keys = (command: string) => commandKeys(command, state.settings, features?.shortcuts);
    // Name each command by its operation and destination. A state push that
    // removes a destination must never turn the same click into another edit.
    const add = (label: string, action: string, arg?: { folder?: string | null, space?: string }, shortcut?: string, extra = {}) => {
      item(label, action, arg, { ...extra, id: action.replace('.', '-') + (arg?.folder || arg?.space ? ':' + (arg.folder || arg.space) : ''), keys: shortcut });
    };
    if (group.loose) add('Pin ' + tabs, 'tab.pin', undefined, keys('toggle-pin'));
    if (group.pinned) add('Unpin ' + tabs, 'tab.unpin', undefined, keys('toggle-pin'));
    add('New Folder with ' + tabs, 'folder.new');
    const to = (words: string, emoji: string | null | undefined, name: string, action: string, arg: { folder?: string, space?: string }) => {
      const { label, extra } = placed(words, emoji, name);
      add(label, action, arg, undefined, extra);
    };
    for (const f of folders) to(group.loose ? 'Pin to' : 'Move to', f.emoji, destination(f), group.loose ? 'tab.pinAt' : 'pin.move', { folder: f.id });
    if (group.pinned && group.inFolder) add('Remove from Folder', 'pin.move', { folder: null });
    for (const sp of state.spaces ?? []) {
      if (sp.id !== space.id) to('Move to', sp.emoji, sp.name, group.pinned ? 'pin.moveToSpace' : 'tab.moveToSpace', { space: sp.id });
    }
    if (group.canSplit) add('Open in Split View', 'split.add', undefined, splitKeys(state.settings));
    separator();
    if (group.web) {
      add('Copy ' + group.picks.length + ' URLs', 'tab.copyUrl', undefined, keys('copy-url'));
      add('Copy as Markdown', 'tab.markdown');
    }
    if (group.canSleep) add('Sleep ' + tabs, 'tab.unload');
    if (group.canClose) { separator(); add('Close ' + tabs, 'tab.close', undefined, group.closeKeys); }
    if (list.at(-1)?.separator) list.pop();
    return target.look === 'compact' ? grouped(list, target) : list;
  }
  const shownPins: PinRow[] = flat
    ? flat.filter((p): p is PinRow => !p.isFolder)
    : pinned.flatMap((p) => (p.isFolder ? p.pins : [p]));
  // Add to Favorites, drawn saying why where it can't (the grid is full).
  const addFavorite = (url: string, action: string, arg: unknown) => {
    if (!url) return;
    const why = favoriteRefusal(state, space?.id, url);
    item('Add to Favorites', action, arg, why ? { inert: true, hint: why } : {});
  };
  // A pin's or favorite's page beside the one in front: not for that one itself, Margin's own pages, or with none there.
  const addSplit = (row: { active: boolean } | null, url: string, action: string, id: string) => {
    const front = Object.values(state.tabs ?? {}).find((t) => t.active);
    if (row?.active || !front || /^margin:/i.test(front.url) || /^margin:/i.test(url)) return;
    item('Add to Split View', action, id);
  };
  const toSpaces = (own: string | undefined, action: string, arg: (space: string) => unknown, url?: string) => {
    const others = (state.spaces ?? []).filter((sp) => sp.id !== own);
    if (others.length) separator();
    for (const sp of others) {
      const why = url ? pinRefusal(state, sp.id, url) : null;
      const { label, extra } = placed('Move to', sp.emoji, sp.name);
      item(label, action, arg(sp.id), { ...extra, ...(why ? { inert: true, hint: why } : {}) });
    }
  };
  // Ask about the page or app shown, while Ask is on: the active
  // row's menu, an open tab's, a pin's or a favorite's.
  const smart = smartState(state.settings);
  const ask = (row: { active: boolean; away: boolean } | null | undefined, tabId: number | null | undefined, url: string) => {
    const live = tabId != null ? state.tabs?.[tabId] : null;
    if (!features?.ask || !smart.on || !smart.ask || !live?.active || !row?.active || row.away || /^margin:/i.test(live.url || url)) return;
    item('Ask', 'tab.ask', tabId);
    separator();
  };
  const privateKeys = () => commandKeys('new-private-window', state.settings, features?.shortcuts);
  // The page at that address in a private window (the Mac's: `privateWindows`).
  const inPrivate = (url: string, action: string, id?: string | number) => {
    if (features?.privateWindows && /^https?:\/\//i.test(url)) item('Open in Private Window', action, id, { icon: 'private' });
  };
  switch (target.kind) {
    case 'favorite': {
      const fav = (state.favorites ?? []).find((f) => f.id === target.id);
      if (!fav) return [];
      const shown = favorites?.items?.find((f) => f.id === fav.id) ?? null;
      const isWeb = /^https?:\/\//i.test(fav.url ?? '');
      const liveTab = shown?.tabId != null ? state.tabs?.[shown.tabId] : null;
      ask(shown, shown?.tabId, fav.url ?? '');
      if (shown?.drifted) item('Reset to Favorite URL', 'favorite.reset', fav.id);
      item('Remove from Favorites', 'favorite.remove', fav.id);
      if (target.named !== false) item('Rename Favorite', 'favorite.rename', fav.id);
      if (isWeb) item('Copy URL', 'favorite.copyUrl', fav.id);
      inPrivate(fav.url ?? '', 'private.favorite', fav.id);
      addSplit(shown, fav.url ?? '', 'split.addFavorite', fav.id);
      if (liveTab && shown?.tabId != null) {
        separator();
        if (isWeb) item(liveTab.muted ? 'Unmute Tab' : 'Mute Tab', 'tab.mute', shown.tabId);
        item(isWeb ? 'Sleep Tab' : 'Unload App', 'tab.unload', shown.tabId);
        item('Close Tab', 'tab.close', shown.tabId);
      }
      break;
    }
    case 'folder': {
      const folder = (state.folders ?? []).find((f) => f.id === target.id);
      if (!folder) return [];
      item('Rename Folder', 'folder.rename', folder.id);
      item('Change Icon…', 'folder.icon', folder.id);
      item(folder.open === false ? 'Open Folder' : 'Close Folder', 'folder.toggle', folder.id);
      const depth = folderDepth(state as State, folder.id, folder.spaceId);
      if (depth < MAX_FOLDER_DEPTH - 1) item('New Subfolder', 'folder.newIn', folder.id);
      if (folder.parentId) item('Move Out of Folder', 'folder.nest', { folder: folder.id, parent: null, before: null });
      toSpaces(folder.spaceId, 'folder.moveToSpace', (sp) => ({ folder: folder.id, space: sp }));
      separator();
      const links = flat?.find((f): f is FolderRow => f.isFolder && f.id === folder.id)?.pins;
      if (links?.some(p => /^https?:\/\//i.test(p.url))) {
        item('Copy All Links', 'folder.copyLinks', folder.id);
        item('New Easel from Folder', 'folder.easel', folder.id);
        separator();
      }
      item('Delete Folder (pins stay)', 'folder.delete', folder.id, { danger: true });
      break;
    }
    case 'pin': {
      const pin = (state.pins ?? []).find((p) => p.id === target.id);
      if (!pin) return [];
      const shown = shownPins.find((p) => p.id === pin.id);
      const isWeb = /^https?:\/\//i.test(pin.url ?? '');
      const liveTab = shown?.tabId != null ? state.tabs?.[shown.tabId] : null;
      ask(shown, shown?.tabId, pin.url ?? '');
      if (shown?.drifted) item('Reset to Pinned URL', 'pin.reset', pin.id);
      if (shown?.drifted) item('Separate From Pinned Tab', 'pin.separate', pin.id);
      item('Unpin', 'tab.unpin', pin.id);
      addFavorite(pin.url, 'favorite.addPin', pin.id);
      item('Rename Pin', 'pin.rename', pin.id);
      if (isWeb) item('Copy URL', 'pin.copyUrl', pin.id);
      inPrivate(pin.url ?? '', 'private.pin', pin.id);
      addSplit(shown ?? null, pin.url ?? '', 'split.addPin', pin.id);
      separator();
      for (const f of folders) if (f.id !== pin.folderId) place('Move to', f.emoji, destination(f), 'pin.move', { pin: pin.id, folder: f.id, before: null });
      if (shown?.folderId) item('Remove from Folder', 'pin.move', { pin: pin.id, folder: null, before: null });
      item('New Folder with Pin', 'folder.newWithPin', pin.id);
      toSpaces(pin.spaceId, 'pin.moveToSpace', (sp) => ({ pin: pin.id, space: sp }), pin.url);
      if (liveTab && shown?.tabId != null) {
        separator();
        if (isWeb) item(liveTab.muted ? 'Unmute Tab' : 'Mute Tab', 'tab.mute', shown.tabId);
        item(isWeb ? 'Sleep Tab' : 'Unload App', 'tab.unload', shown.tabId);
        item('Close Tab', 'tab.close', shown.tabId);
      }
      break;
    }
    case 'tab': {
      // An open tab (the browser's id), or a Margin tab that isn't open (its
      // own id: the same menu; closing it archives it).
      const tabId = target.id;
      const kept = typeof tabId === 'string' ? state.keptTabs?.[tabId] : null;
      const live = Number.isInteger(tabId) ? state.tabs?.[tabId as number] : null;
      if (!kept && !live) return [];
      const url = (live?.url ?? kept?.url ?? '');
      const isWeb = /^https?:\/\//i.test(url);
      if (isPrivateWindow(state)) {
        // (A page Margin keeps nothing of: nothing to pin, name, file or put to sleep.)
        if (isWeb) item('Copy URL', 'tab.copyUrl', tabId);
        if (live?.audible || live?.muted) item(live.muted ? 'Unmute Tab' : 'Mute Tab', 'tab.mute', tabId);
        separator();
        item('New Private Window', 'private.new', undefined, { icon: 'private', keys: privateKeys() });
        separator();
        item('Close Tab', 'tab.close', tabId);
        break;
      }
      if (live) ask(space?.today.find((t) => t.id === tabId), tabId as number, url);
      item('Pin Tab', 'tab.pin', tabId);
      addFavorite(url, 'favorite.add', tabId);
      // Split View (docs/PEEK-SPLIT.md §4): a pane's own items; any other row (not one of Margin's own pages) is added to
      // the split of the item in front, or split with it (the row's menu is the chooser of what's added).
      const inSplit = splitOf(tabId);
      if (inSplit) splitItems(inSplit, tabId);
      else if (!/^margin:/i.test(url)) {
        if (features?.nestedTabs && tabId != null) {
          const rows = new Map(space?.today.map((t) => [t.id, t]));
          const row = rows.get(tabId);
          const active = space?.today.find((t) => t.active && !t.away);
          const ancestors = new Set<string | number>();
          for (let t = active; t && !ancestors.has(t.id); t = t.parentTab == null ? undefined : rows.get(t.parentTab)) ancestors.add(t.id);
          if (row?.rootTab != null) item('Move to Top Level', 'tab.move', { tab: tabId, nextTo: row.rootTab, side: 'before' });
          if (row && active && row.parentTab !== active.id && !ancestors.has(tabId) && !/^margin:/i.test(active.url)) {
            item('Nest Under Active Tab', 'tab.nest', { tab: tabId, nextTo: active.id });
          }
        }
        item('Add to Split View', 'split.add', tabId);
      }
      for (const f of folders) place('Pin to', f.emoji, destination(f), 'tab.pinAt', { tab: tabId, folder: f.id, before: null });
      item('New Folder with Tab', 'folder.newWithTab', tabId);
      if (target.named !== false) item('Rename Tab', 'tab.rename', tabId);
      if (isWeb) {
        separator();
        item('Copy URL', 'tab.copyUrl', tabId);
        inPrivate(url, 'private.tab', tabId ?? undefined);
        item('Copy as Markdown', 'tab.markdown', tabId);
        item('Preview Tab', 'tab.preview', tabId);
        item('New Easel from Tab', 'tab.easel', tabId);
        item('Duplicate Tab', 'tab.duplicate', tabId);
        if (live) item(live.muted ? 'Unmute Tab' : 'Mute Tab', 'tab.mute', tabId);
      }
      const spaceId = kept ? kept.spaceId : state.tabSpace?.[tabId as number]; // (not kept: an open tab's id)
      const others = (state.spaces ?? []).filter((sp) => sp.id !== spaceId);
      if (isWeb && spaceId) {
        let host = '';
        try { host = new URL(url).hostname.toLowerCase(); } catch {}
        if (keepThisSite(state, tabId)) item('Keep This Site Open', 'tab.keepOpen', tabId);
        if (host && !(state.airTraffic ?? []).some((r) => r.pattern === host && r.spaceId === spaceId && r.enabled !== false)) {
          // (A long site's name is cut in its middle, never the words after it; its tooltip has it whole.)
          const said = (name: string) => `Always Open ${name} in This Space`, name = shortHost(host);
          item(said(name), 'linkRules.addHost', tabId, name === host ? {} : { hint: said(host) });
        }
        // The rule that routes this address now (the first that matches, as links are routed), to take it away. (Every
        // rule, on or off: Settings › Browsing.)
        const routing = matchAirTrafficRule(url, state.airTraffic ?? [], new Set((state.spaces ?? []).map((sp) => sp.id)));
        if (routing) item(`Remove Rule for ${routing.pattern}`, 'linkRules.remove', routing.id);
      }
      if (others.length) {
        separator();
        for (const sp of others) place('Move to', sp.emoji, sp.name, 'tab.moveToSpace', { tab: tabId, space: sp.id });
      }
      separator();
      if (live) item(isWeb ? 'Sleep Tab' : 'Unload App', 'tab.unload', tabId);
      item('Close Tab', 'tab.close', tabId);
      break;
    }
    case 'space': {
      const sp = (state.spaces ?? []).find((x) => x.id === target.id);
      if (!sp) return [];
      item('Edit Space…', 'space.edit', sp.id);
      item('Rename Space', 'space.rename', sp.id);
      // (No Icon there too: Arc's space with none, a dot in the switcher; ui/behaviors/icon-picker.ts.)
      item('Change Icon…', 'space.icon', sp.id);
      // Its background (M2.9: ui/behaviors/background-picker.ts), as Arc names it.
      item(features?.themeChanges ? 'Space Color…' : 'Edit Theme Color…', 'space.editBackground', sp.id);
      if (features?.themeChanges && sp.id === space?.id) {
        item('Edit Theme…', 'theme.edit');
        item('Changes…', 'theme.changes');
      }
      // Its theme, chosen in the theme store (ui/theme-store/): where each space's is drawn.
      if (spaceThemesOn(features)) item('Change Theme…', 'themes.open', sp.id);
      separator();
      // Its place among the spaces, as the bottom bar and the Library show them (the Library's cards drag too).
      {
        const all = state.spaces!, at = all.indexOf(sp);
        if (at > 0) item('Move Left', 'space.move', { space: sp.id, before: all[at - 1].id }, { icon: 'left' });
        if (at < all.length - 1) item('Move Right', 'space.move', { space: sp.id, before: all[at + 2]?.id ?? null }, { icon: 'right' });
      }
      separator();
      item('New Space', target.creates ? 'newSpace.open' : 'space.new');
      // The last space can't be deleted (the editor's rule). Nothing asked: the toast has Undo.
      if (state.spaces!.length > 1) { // (sp is one of them)
        separator();
        item('Delete Space', 'space.delete', sp.id, { danger: true });
      }
      break;
    }
    case 'add':
      // Arc's "+" (M2.10, docs/ARC-SIDEBAR.md: its popover, read from Arc), for a theme that asks for it: its order, its
      // glyphs and keys; New Split where the host can make one (Margin.app's ⌃⇧=), New Tab.
      if (target.look === 'arc') {
        // (New Space: Arc's Create a Space, nothing made until its Create Space: ui/behaviors/ends.ts.)
        item('New Space', 'newSpace.open', undefined, { icon: 'space' });
        item('New Folder', 'folder.new', undefined, { icon: 'folder' });
        separator();
        item('New Easel', 'easel.new', undefined, { icon: 'easel' });
        item('New Boost', 'boost.open', undefined, { icon: 'boost' });
        separator();
        if (features?.newSplit) item('New Split', 'split.new', undefined, { icon: 'split', keys: splitKeys(state.settings) });
        item('New Tab', 'tab.new', undefined, { icon: 'tab', keys: '⌘T' });
        if (features?.privateWindows) item('New Private Window', 'private.new', undefined, { icon: 'private', keys: privateKeys() });
        separator();
        // (No ⌘, beside it: over a hosted page that's the browser's own, Margin's with Margin in front.)
        item('Settings…', 'settings.open', undefined, { icon: 'settings' });
        break;
      }
      item('New Folder', 'folder.new');
      item('New Space', target.creates ? 'newSpace.open' : 'space.new');
      item('New Easel', 'easel.new');
      item('View Easels', 'easel.open');
      item('Site Boosts…', 'boost.open');
      item('New Quick Tab', 'quickTab.open');
      if (features?.privateWindows) item('New Private Window', 'private.new', undefined, { icon: 'private' });
      separator();
      item('Settings…', 'settings.open');
      break;
    case 'pane': {
      // A pane's Split View Options (its toolbar's button, behaviors/toolbar.ts), as Arc's: what its tab's own menu has for
      // a split, and Close.
      const tabId = target.id;
      const split = splitOf(tabId);
      if (!split || tabId == null) return [];
      if (target.controls) {
        item('Site Controls', 'site.controls', tabId, { icon: 'settings' });
        separator();
      }
      splitItems(split, tabId);
      separator();
      item('Close Split Pane', 'split.closePane', tabId);
      break;
    }
    // An archived tab's row in the Library.
    case 'archived': {
      const gone = (state.archive ?? []).find((a) => a.id === target.id);
      if (!gone) return [];
      item('Restore Tab', 'archive.restore', target.id);
      inPrivate(gone.url ?? '', 'private.archived', gone.id);
      item('Delete', 'archive.remove', target.id);
      separator();
      item('Clear Archive', 'archive.clear', undefined, { danger: true, confirm: true });
      break;
    }
    // A private window's row (margin-core session/private.rs): nothing of its to pin, rename, split or copy.
    case 'private': {
      if (!(state.private ?? []).some((p: { id: string }) => p.id === target.id)) return [];
      item('New Private Window', 'private.new', undefined, { icon: 'private', keys: privateKeys() });
      item('Close Private Window', 'private.close', target.id, { icon: 'close' });
      break;
    }
    case 'preview':
      item('Open in Split View', 'preview.split');
      item('Copy URL', 'preview.copyUrl');
      if (features?.privateWindows) item('Open in Private Window', 'private.preview', undefined, { icon: 'private' });
      separator();
      for (const sp of state.spaces ?? []) place('Open in', sp.emoji, sp.name, 'preview.openIn', sp.id);
      break;
    case 'profile': {
      const place = features?.browserChoice && spacePlaces((state.settings as any)?.browserSetup, state.spaces?.find(s => s.id === target.id), target.profile);
      if (place) {
        for (const [i, p] of place.list.entries()) {
          if (i === 1) separator();
          item(p.name + (p.id === place.id ? '  ✓' : ''), target.id == null ? 'newSpace.profile' : 'editor.profile', { profile: p.id },
            { mark: p.icon, inert: !!p.disconnected, icon: 'profile' });
        }
        separator();
        item('Another Browser…', 'settings.show', { id: 'webBrowser' }, { icon: 'settings' });
        break;
      }
      // Create a Space's profiles: Margin.app's for the browser the new space opens in (the space in front's), by name.
      // The space editor's (`id`: its space): that space's browser's. The one it has is marked.
      const { list: names, id: now } = profilesOf(state.spaces?.find((s) => s.id === (target.id ?? space?.id)), features, target.profile);
      for (const { id, name } of names) item(`${name}${id === now ? '  ✓' : ''}`, target.id == null ? 'newSpace.profile' : 'editor.profile', { profile: id });
      break;
    }
    default:
      return [];
  }
  while (list.at(-1)?.separator) list.pop();
  // (A private window's are few: said straight.)
  return target.look === 'compact' && !isPrivateWindow(state) ? grouped(list, target) : list;
}

// Keep the original command ids and arguments. The same projection is used
// when drawing, validating and running a menu, even after a state push.
function grouped(list: MenuItem[], target: MenuTarget): MenuItem[] {
  if (!list.length) return [];
  const groups = new Map<string, MenuItem[]>();
  const result: MenuItem[] = [];
  const section = (label: string, key: string) => {
    const entry: MenuItem = { id: 'group-' + key, label, group: key, icon: 'group', action: null,
      separator: false, danger: false, confirm: false };
    result.push(entry);
  };
  for (const row of list) {
    const action = row.action ?? '';
    let group = '', title = '';
    if (action === 'tab.pinAt' || action === 'folder.newWithTab') {
      group = 'folders'; title = 'Pin to Folder';
    } else if (action === 'pin.move' || action === 'folder.newWithPin') {
      group = 'folders'; title = 'Move to Folder';
    } else if (/^(tab|pin|folder)\.moveToSpace$/.test(action)) {
      group = 'spaces'; title = 'Move to Space';
    } else if (action.startsWith('split.') && !action.startsWith('split.add')) {
      group = 'split'; title = 'Split View';
    } else if (['tab.markdown', 'tab.easel', 'tab.duplicate', 'tab.unload', 'tab.mute'].includes(action)
        || action.startsWith('linkRules.')) {
      group = 'more'; title = 'More Actions';
    }
    if (!group) {
      if (!row.separator || (result.length && !result.at(-1)?.separator)) result.push(row);
      continue;
    }
    if (!groups.has(group)) {
      groups.set(group, []);
      section(title, group);
    }
    const short = (label: string) => (group === 'spaces' || group === 'folders' ? label.replace(/^(Pin|Move) to /, '') : label);
    const label = short(row.label);
    groups.get(group)!.push({ ...row, label, hint: row.hint ?? label, ...(row.plain === undefined ? {} : { plain: short(row.plain) }) });
  }
  // Keep Preview alongside Copy URL. Secondary actions sit beside destinations.
  const more = result.findIndex(r => r.group === 'more');
  const spaces = result.findIndex(r => r.group === 'spaces');
  if (more >= 0 && spaces > more) {
    const [row] = result.splice(more, 1);
    result.splice(spaces, 0, row);
  }
  const parent = result.find(r => r.group && r.group === target.group);
  if (!parent) return result;
  // Keep the parent commands enabled while the child menu is open. Both
  // columns go through the same ID validation as a single menu.
  return [
    ...result,
    { ...parent, id: 'return', icon: 'return', group: '', hint: 'Back' },
    { ...parent, id: 'divider', label: '', icon: '', group: undefined, separator: true },
    ...groups.get(parent.group!)!,
  ];
}

/** A confirming item's label (its first press): "Really delete?", as the editor's. */
export const CONFIRM_LABEL = 'Really delete?';
