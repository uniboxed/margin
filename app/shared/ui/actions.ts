// The whole list of actions a theme can trigger (PLAN.md §3, "Actions"), and
// the checks every one goes through before Margin runs it. A theme names an
// action with `m-action` on a button or link; its argument comes from
// `m-arg` (a `{{path}}` into the view model or a literal). Margin's own
// behaviors (ui/behaviors/: a drop, a rename, a menu's item) run actions
// too, some of which only they may run (BEHAVIOR_ONLY). Nothing here runs an
// action: the runtime does, once it's checked against the state. An unknown
// action or a bad argument is ignored and logged.
import { keepThisSite, placePatch } from './browsers/places.ts';
import { rowById, SHORTCUT_NAMES } from './settings/table.ts';
import { toolbarPatch } from './toolbar-shown.ts';
import { MAX_SPLIT_PANES, pathOf } from '../../../extension/shared/split-tree.ts';
import type { State } from '../../../types/margin';
import { backgroundOf } from '../../../extension/shared/space-background.ts';
import { activeSpaceId } from '../../../extension/shared/view.ts';
import { rowPage, type PaletteWay } from '../../../extension/shared/palette-ways.ts';
import { ICON_MAX } from './icon-text.ts';

// What each action's argument must be:
//   none   — no argument (anything given is refused);
//   tab    — the id of an open tab, or of a Margin tab that isn't open (a
//            string: state/model.ts keptTabs; activating it opens it);
//   space — the id of an existing space;
//   folder — an existing folder's id;   pin — an existing pin's id;
//   rule — an existing link rule's id (Link Rules, state.airTraffic);
//   archive — an archived entry's id;   row — a row of the open palette;
//   item   — an item of the open menu;  color — a swatch of the space editor;
//   notice-item, prompt-item — a button of the notice or prompt shown;
//   optional-space — nothing, or an existing space;
//   menu   — a menu a button opens (MENUS);
//   library-section — a section of the Library's rail (LIBRARY_SECTION_IDS);
//   { field: kind, … } — an object with exactly those fields. Only behaviors
//     and menus make one, never `m-arg`, which carries one value. A field's
//     kind is one of the above, `kind?` (that or null), `pin-or-folder?` (the
//     pin or folder something goes before, or null: the end), `name` (a name
//     as typed: at most 40 characters, no control characters), `title` (a tab's or pin's own name: 80), `emoji` (one
//     whole character: ui/icon-text.ts), `hex` (#rgb or #rrggbb), or the list of values it may be.
// `tab.unpin` takes the pin's id: a pinned tab is drawn as its pin's row
// (shared/view.ts sidebar), whose id is the pin's, and a pin not open has
// no tab at all (the background's `unpin` takes a pin id too).
export const ACTIONS = Object.freeze({
  'tab.activate': 'tab',
  'tab.close': 'tab',
  'tab.new': 'optional-space',
  'tab.pin': 'tab',
  'tab.unpin': 'pin',
  'tab.ask': 'tab',
  'tab.copyUrl': 'optional-tab',
  'tab.markdown': 'tab',
  'tab.preview': 'tab',
  'tab.easel': 'tab',
  'library.filter': 'archive-range',
  'tab.duplicate': 'tab',
  'tab.mute': 'tab',
  'tab.unload': 'tab',
  'tab.rename': 'tab',
  'tab.setTitle': Object.freeze({ tab: 'tab', name: 'title' }),
  'tab.moveToSpace': Object.freeze({ tab: 'tab', space: 'space' }),
  'tab.nest': Object.freeze({ tab: 'tab', nextTo: 'tab' }),
  'tab.move': Object.freeze({ tab: 'tab', nextTo: 'tab', side: Object.freeze(['before', 'after']) }),
  'tab.pinAt': Object.freeze({ tab: 'tab', folder: 'folder?', before: 'pin-or-folder?' }),
  'pin.open': 'pin',
  'pin.reset': 'pin',
  'pin.separate': 'pin',
  'pin.rename': 'pin',
  'pin.setTitle': Object.freeze({ pin: 'pin', name: 'title' }),
  'pin.copyUrl': 'pin',
  'pin.move': Object.freeze({ pin: 'pin', folder: 'folder?', before: 'pin-or-folder?' }),
  // To the end of another space's pinned area, its open page with it (a folder: with everything in it).
  'pin.moveToSpace': Object.freeze({ pin: 'pin', space: 'space' }),
  // Dropped on the tabs: a tab from now on, one that isn't open too (`tab.unpin`: that one goes).
  'pin.toTabs': 'pin',
  // Between two of them.
  'pin.toTabsAt': Object.freeze({ pin: 'pin', nextTo: 'tab', side: Object.freeze(['before', 'after']) }),
  'favorite.open': 'favorite',
  'favorite.add': 'tab',
  'favorite.addPin': 'pin',
  // Dropped among them: before one (null: at the end).
  'favorite.addAt': Object.freeze({ tab: 'tab', before: 'favorite?' }),
  'favorite.addPinAt': Object.freeze({ pin: 'pin', before: 'favorite?' }),
  // Dropped on the pins, or on the tabs (as `pin.toTabs`).
  'favorite.pinAt': Object.freeze({ favorite: 'favorite', folder: 'folder?', before: 'pin-or-folder?' }),
  'favorite.toTabs': 'favorite',
  'favorite.toTabsAt': Object.freeze({ favorite: 'favorite', nextTo: 'tab', side: Object.freeze(['before', 'after']) }),
  'favorite.remove': 'favorite',
  'favorite.reset': 'favorite',
  'favorite.rename': 'favorite',
  'favorite.setTitle': Object.freeze({ favorite: 'favorite', name: 'name' }),
  'favorite.move': Object.freeze({ favorite: 'favorite', before: 'favorite?' }),
  'favorite.copyUrl': 'favorite',
  'folder.toggle': 'folder',
  'folder.new': 'none',
  'folder.newIn': 'folder',
  'folder.newWithTab': 'tab',
  'folder.newWithPin': 'pin',
  'folder.rename': 'folder',
  'folder.icon': 'folder',
  'folder.setIcon': Object.freeze({ folder: 'folder', emoji: 'emoji' }),
  'folder.setName': Object.freeze({ folder: 'folder', name: 'name' }),
  'folder.move': Object.freeze({ folder: 'folder', before: 'pin-or-folder?' }),
  'folder.nest': Object.freeze({ folder: 'folder', parent: 'folder?', before: 'pin-or-folder?' }),
  'folder.moveToSpace': Object.freeze({ folder: 'folder', space: 'space' }),
  'folder.delete': 'folder',
  'space.switch': 'space',
  'space.new': 'none',
  'space.edit': 'space',
  'space.rename': 'space',
  // Its icon, picked in Margin's own panel (ui/behaviors/icon-picker.ts; a folder's: `folder.icon`).
  'space.icon': 'space',
  'space.setName': Object.freeze({ space: 'space', name: 'name' }),
  // (`emoji: null` removes the space's icon: a dot in the switcher; M2.10.)
  'space.update': Object.freeze({ space: 'space', name: 'name', emoji: 'emoji?', color: 'hex?', theme: 'theme?', painted: [true, false, null] }),
  // A space's theme (ui/space-theme.ts; null: none, the profile's): chosen in the theme store.
  'space.setTheme': Object.freeze({ space: 'space', theme: 'theme?' }),
  // A space's background (M2.9: Edit Theme Color, ui/behaviors/background-picker.ts): the picker opened for it, and
  // what it saves (null: none, the theme's own; `color` its key colour, null: as it is).
  'space.editBackground': 'space',
  // Edit Theme Color drawn by the theme (its `background-picker` part, M2.9 step 5b): one of the open picker's items
  // (ui/picker/view.ts: an appearance, a colour more or fewer, the rule, a preset, a page, a texture, an amount, an
  // intensity, Use for All Spaces, Done), what it does Margin's.
  'picker.run': 'picker-item',
  'space.setBackground': Object.freeze({ space: 'space', background: 'background?', color: 'hex?', painted: [true, false] }),
  // A space's menu under its own ••• (the Library's Spaces cards); its place in the order (before another, null: last).
  'space.menu': 'space',
  'space.move': Object.freeze({ space: 'space', before: 'space?' }),
  // The browser profile its new tabs open in (Edit Space's Profile: the `profile` menu while the editor is open).
  'space.setProfile': Object.freeze({ space: 'space', profile: 'place' }),
  // Deleted, its tabs and pins to another space, with the toast's Undo (`space.askDelete`: its name from when Margin
  // asked first, a theme's own menu that says it kept working).
  'space.askDelete': 'space',
  'space.delete': 'space',
  // (Which space's: none, the one shown.)
  'today.clear': 'optional-space',
  'nav.back': 'none',
  'nav.forward': 'none',
  'nav.reload': 'none',
  // The load under way stopped; and the one button for both: Stop while the tab in front loads, else Reload.
  'nav.stop': 'none',
  'nav.reloadOrStop': 'none',
  'palette.open': 'none',
  'palette.close': 'none',
  'palette.run': 'row',
  // The hint at the field's end pressed (`palette.siteHint`): what Tab does, the site searched or Margin's commands.
  'palette.scope': 'none',
  // A history row's ✕ ("Delete Suggestion"; ⇧⌫ on it): its page gone from Margin's history (Margin.app's).
  'palette.forget': 'row',
  'menu.open': 'menu',
  'menu.run': 'item',
  'menu.close': 'none',
  'editor.save': 'none',
  'editor.cancel': 'none',
  'editor.delete': 'none',
  'editor.color': 'color',
  // The space editor's theme (one of `editor.themes`' ids).
  'editor.theme': 'theme',
  'editor.profile': Object.freeze({ profile: 'place' }),
  'sidebar.toggle': 'none',
  'toolbar.toggle': 'none',
  'archive.open': 'none',
  'archive.restore': 'archive',
  'archive.restoreLast': 'none',
  // One archived tab gone from the archive, or all of them (its menu's, which asks first).
  'archive.remove': 'archive',
  'archive.clear': 'none',
  // The Library (ui/behaviors/ends.ts): opened (the box button, a swipe past the first space), closed (its back
  // arrow), a section of its rail shown (LIBRARY_SECTIONS).
  // Ask's panel over the page, opened or closed (behaviors/ask.ts); the controls of the theme shown, and the list of its
  // changes, in the same panel. Each only where the app has it (`features.ask`, `features.themeChanges`).
  'ask.toggle': 'none',
  'theme.edit': 'none',
  'theme.changes': 'none',
  'activity.history': 'none',
  'activity.media': 'none',
  'activity.downloads': 'none',
  'boost.gallery': 'none',
  'boost.open': 'none',
  // A split's pane's site controls (its menu's, where its toolbar has no room for their button).
  'site.controls': 'tab',
  'easel.new': 'none',
  'easel.open': 'none',
  'pins.toggle': 'none',
  'preview.openIn': 'space',
  'quickTab.pick': 'quick-suggestion',
  'preview.split': 'none',
  'folder.copyLinks': 'folder',
  'folder.easel': 'folder',
  'library.open': 'none',
  'library.close': 'none',
  'library.section': 'library-section',
  // What's typed in the archive's search, looked for in the command bar (the history's pages too).
  'library.searchHistory': 'none',
  // Create a Space (a pull past the last space, "+"): opened, cancelled, its colour (one of
  // `newSpace.colors`), its space made (Create Space), made and its Edit Theme Color opened, the profile it opens in (its
  // `profile` menu's items).
  'newSpace.open': 'none',
  'newSpace.cancel': 'none',
  'newSpace.create': 'none',
  'newSpace.theme': 'none',
  'newSpace.color': 'color',
  'newSpace.profile': Object.freeze({ profile: 'place' }),
  'media.toggle': 'none',
  'media.prev': 'none',
  'media.next': 'none',
  'media.mute': 'none',
  'media.focus': 'none',
  'media.dismiss': 'none',
  'preview.close': 'none',
  'preview.expand': 'none',
  'preview.copyUrl': 'none',
  'preview.setSpace': 'space',
  'preview.back': 'none',
  'preview.forward': 'none',
  'preview.reload': 'none',
  // Quick Tab (⌥⌘N): the preview card with Margin's own address field first (docs/PEEK-SPLIT.md §3).
  'quickTab.open': 'none',
  // Picture in picture for the item in front (docs/PICTURE-IN-PICTURE.md; the command bar's).
  'pip.open': 'none',
  // Margin's own bar over a quick window (ui/quick-bar.ts: its panel's page, never Margin's window's): its window's
  // buttons, its field (the link copied), Open in ⟨space⟩ and its menu of the other spaces (a space's id).
  'quickBar.close': 'none',
  'quickBar.minimize': 'none',
  'quickBar.zoom': 'none',
  'quickBar.copy': 'none',
  'quickBar.open': 'none',
  'quickBar.menu': 'none',
  'quickBar.openIn': 'space',
  'tab.keepOpen': 'tab',
  'linkRules.addHost': 'tab',
  // A link rule (Link Rules, state.airTraffic): removed, or turned off and on again (a tab's menu, Settings).
  'linkRules.remove': 'rule',
  'linkRules.toggle': 'rule',
  'split.add': 'tab',
  // A pin's or favorite's page beside the one in front, open or not: the pin leaves the pinned area with it (a split's
  // pages are tabs), the favorite stays one.
  'split.addPin': 'pin',
  'split.addFavorite': 'favorite',
  // (Its name in themes/README.md: the same action.)
  'split.addPane': 'tab',
  // A sidebar row dropped on the page (ui/behaviors/split.ts dropPlace, docs/FLEX-SPLIT.md steps 2, 3): into the split
  // shown (`split`) beside its pane `pane` (its index among the split's panes) on `side`, or in that pane's place
  // (`side` 'middle'); else a new split with the item shown (`nextTo`) on that side.
  'split.drop': Object.freeze({ tab: 'tab', split: 'split?', nextTo: 'tab?', pane: 'pane-index?', side: Object.freeze(['left', 'right', 'top', 'bottom', 'middle']) }),
  // A pin's or favorite's row dropped there: its page, open or not (as `split.addPin` and `split.addFavorite` take it).
  'split.dropPin': Object.freeze({ pin: 'pin', split: 'split?', nextTo: 'tab?', pane: 'pane-index?', side: Object.freeze(['left', 'right', 'top', 'bottom', 'middle']) }),
  'split.dropFavorite': Object.freeze({ favorite: 'favorite', split: 'split?', nextTo: 'tab?', pane: 'pane-index?', side: Object.freeze(['left', 'right', 'top', 'bottom', 'middle']) }),
  // (A new Split View as the host's ⌃⇧= makes one: "+" New Split; only a host that gives the runtime `addSplit`.)
  'split.new': 'none',
  'split.open': 'split',
  'split.focus': 'tab',
  'split.breakOut': 'tab',
  // (All of its panes out, each a tab of its own again, this one shown: Separate All Tabs.)
  'split.separate': 'tab',
  // Out of its split, the rest of it shown (split.breakOut: shown alone).
  'split.remove': 'tab',
  'split.closePane': 'tab',
  'split.swap': 'split',
  'split.toggleAxis': 'split',
  // A divider let go (ui/split-panes.ts): the split's panes' ratios, one each, saved.
  'split.resize': Object.freeze({ split: 'split', ratios: 'ratios', path: 'path' }),
  // Two of a split's panes trading places (by their index among its panes: a pane moved by its key, docs/FLEX-SPLIT.md
  // step 4), and a split arranged as a layout (`main`: the main pane's tab, for 'main').
  'split.swapPanes': Object.freeze({ split: 'split', a: 'pane-index', b: 'pane-index' }),
  'split.arrange': Object.freeze({ split: 'split', preset: Object.freeze(['columns', 'rows', 'grid', 'main']), main: 'tab?' }),
  // The window's three buttons (`window` in the view model says what each does now). `minimise`: its name until
  // 2026-12-28, a theme's own that says it kept working.
  'window.close': 'none',
  'window.minimize': 'none',
  'window.minimise': 'none',
  'window.fullscreen': 'none',
  // A Margin window of its own (the command bar's New Window: margin-core library/commands.rs), as ⌘N makes it.
  'window.new': 'none',
  // A browser's private window as an item (⇧⌘N; margin-core session/private.rs): a new one, its row shown, its window closed;
  // and one opened at a tab's, pin's, favorite's or archived page's address, or the preview card's.
  'private.new': 'none',
  'private.show': 'private',
  'private.close': 'private',
  'private.tab': 'tab',
  'private.pin': 'pin',
  'private.favorite': 'favorite',
  'private.archived': 'archive',
  'private.preview': 'none',
  'settings.open': 'none',
  'settings.show': { id: 'setting' },
  'import.open': 'none',
  'setup.open': 'none',
  // The theme store (margin://themes, ui/theme-store/), for a space (none: the one in front).
  'themes.open': 'optional-space',
  // Margin's notices and prompts (the `notice` and `prompt` parts): one of
  // the shown one's buttons, or closing it. The new-tab launcher's "Show all".
  'notice.run': 'notice-item',
  'notice.close': 'none',
  'prompt.run': 'prompt-item',
  'prompt.close': 'none',
  // The toast's one button (Undo), when it has one; and the last change of the library undone, whatever it says (⌘Z).
  'toast.run': 'none',
  'undo': 'none',
  // A new version of Margin that's ready (`updateAvailable`, ui/updates.ts): Margin restarted for it, what's new in it, its
  // card put away for now.
  'update.restart': 'none',
  'update.notes': 'none',
  'update.hide': 'none',
  'launcher.more': 'none',
  'settings.run': 'setting-item',
  // The Settings page's sidebar: one of its categories shown (ui/settings-form.ts SETTINGS_CATEGORIES).
  'settings.category': 'settings-category',
});

export const isAction = (name: string) => typeof name === 'string' && Object.hasOwn(ACTIONS, name);

// Only Margin's behaviors and menus run these: their argument is an object
// no `m-arg` makes, or they shouldn't come from one click on a theme's
// button (a theme's own deletes a space with `space.askDelete`: Margin does what goes with it).
export const BEHAVIOR_ONLY = Object.freeze(new Set([
  ...Object.entries(ACTIONS).filter(([, kind]) => typeof kind === 'object').map(([name]) => name),
  'space.delete', 'tab.ask', 'archive.clear',
]));

// The menus a button can open (`menu.open`): "add" is New Folder and New Space; "space" is the space in front's own
// menu (the one its name's right-click opens: the `•••` beside the space's name); "tab" is that of the
// tab, pin or favorite in front.
// "profile": Create a Space's profiles, or Edit Space's while it's open (Margin.app's, for the space's browser).
export const MENUS = Object.freeze(['add', 'space', 'tab', 'profile', 'preview']);
// The Library's rail (`library.section`), as ui/view-model.ts LIBRARY_SECTIONS lists them.
export const LIBRARY_SECTION_IDS: readonly string[] = Object.freeze(['routing', 'media', 'downloads', 'easels', 'spaces', 'boosts', 'archive']);
// The Settings page's categories (`settings.category`), as ui/settings-form.ts SETTINGS_CATEGORIES lists them.
export const SETTINGS_CATEGORY_IDS: readonly string[] = Object.freeze(['appearance', 'tabs', 'browsing', 'keyboard', 'apps', 'brief']);

// An id as the state holds it: a tab id is a safe integer (the browser's),
// other ids are short strings of letters, digits, '-', '_' and ':'.
const ID_TEXT = /^[A-Za-z0-9_:-]{1,64}$/;
const isId = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  || (typeof value === 'string' && ID_TEXT.test(value));

/**
 * What `checkAction` asks of the state. Every function answers for an id the
 * state holds right now; `hasMenuItem` and `hasColor`, for the open menu's
 * items and the space editor's swatches.
 */
export type ActionContext = {
  hasTab(id: any): boolean, hasSpace(id: any): boolean, hasFolder(id: any): boolean,
  hasPin(id: any): boolean, hasFavorite?(id: any): boolean, hasSplit?(id: any): boolean, hasRule?(id: any): boolean, hasArchived(id: any): boolean, hasPaletteRow(id: any): boolean,
  hasMenuItem?(id: any): boolean, hasColor?(id: any): boolean,
  hasNoticeItem?(id: any): boolean, hasPromptItem?(id: any): boolean,
  hasSettingItem?(id: any): boolean, hasSettingTarget?(id: string): boolean,
  /** One of the open picker's items (a theme's own picker: ui/picker/view.ts). */
  hasPickerItem?(id: any): boolean,
  /** A private window that's there (margin-core session/private.rs). */
  hasPrivate?(id: any): boolean,
  /** A theme Margin has (built in or imported: ui/space-theme.ts themeChoices). */
  hasTheme?(id: any): boolean,
};

export const NAME_MAX = 40;
/** A tab's or pin's own name: the core keeps this much (margin-core model/order.rs CUSTOM_TITLE_MAX). */
export const TITLE_MAX = 80;
// eslint-disable-next-line no-control-regex
const plainText = (value: unknown, max: number) => typeof value === 'string' && [...value].length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const isPlainObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** One field's value against its kind. */
function valueOk(kind: string | readonly unknown[], v: any, ctx: ActionContext) {
  if (Array.isArray(kind)) return kind.includes(v);
  const text = (kind as string);
  const optional = text.endsWith('?');
  if (optional && v === null) return true;
  switch (optional ? text.slice(0, -1) : text) {
    case 'tab': return isId(v) && ctx.hasTab(v);
    case 'space': return isId(v) && ctx.hasSpace(v);
    case 'folder': return isId(v) && ctx.hasFolder(v);
    case 'pin': return isId(v) && ctx.hasPin(v);
    case 'favorite': return isId(v) && !!ctx.hasFavorite?.(v);
    case 'split': return isId(v) && !!ctx.hasSplit?.(v);
    case 'rule': return isId(v) && !!ctx.hasRule?.(v);
    case 'pin-or-folder': return isId(v) && (ctx.hasPin(v) || ctx.hasFolder(v));
    case 'place': return plainText(v, 270);
    case 'name': return plainText(v, NAME_MAX);
    case 'title': return plainText(v, TITLE_MAX);
    case 'emoji': return plainText(v, ICON_MAX) && v.length <= ICON_MAX;
    case 'hex': return typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v);
    // A split node's ratios: 2 to MAX_SPLIT_PANES positive numbers (normalized where they're saved).
    case 'ratios': return Array.isArray(v) && v.length >= 2 && v.length <= MAX_SPLIT_PANES && v.every((r) => typeof r === 'number' && Number.isFinite(r) && r > 0 && r <= 1);
    // A node of a split's tree: its kids' indexes from the root (none: the root).
    case 'path': return pathOf(v) !== null;
    // A pane's index among a split's panes.
    case 'pane-index': return Number.isInteger(v) && v >= 0 && v < MAX_SPLIT_PANES;
    case 'setting': return typeof v === 'string' && (rowById.has(v) || v !== 'newTab' && Object.hasOwn(SHORTCUT_NAMES, v) || !!ctx.hasSettingTarget?.(v));
    case 'theme': return isId(v) && !!ctx.hasTheme?.(v);
    // A space's background: one the model reads as one (extension/state/model.ts backgroundOf), as plain data.
    case 'background': return isPlainObject(v) && backgroundOf(v) !== null;
    default: return false;
  }
}

/**
 * Checks one action and its argument against the state.
 * */
export function checkAction(name: string, arg: any, ctx: ActionContext): { ok: true } | { ok: false, reason: string } {
  if (!isAction(name)) return { ok: false, reason: `unknown action ${JSON.stringify(String(name)).slice(0, 80)}` };
  // (Its argument's kind: a name, or the fields of an object and each one's.)
  const kind = (ACTIONS as Readonly<Record<string, string | Readonly<Record<string, string | readonly unknown[]>>>>)[name];
  const none = arg === undefined || arg === null || arg === '';
  if (typeof kind === 'object') {
    const fields = Object.keys(kind);
    if (!isPlainObject(arg) || Object.keys(arg).sort().join() !== [...fields].sort().join()) return { ok: false, reason: `${name}: needs { ${fields.join(', ')} }` };
    for (const field of fields) if (!valueOk(kind[field], arg[field], ctx)) return { ok: false, reason: `${name}: bad ${field}` };
    return { ok: true };
  }
  const has: Record<string, (id: any) => boolean> = {
    tab: ctx.hasTab, space: ctx.hasSpace, folder: ctx.hasFolder, pin: ctx.hasPin, favorite: ctx.hasFavorite ?? (() => false), split: ctx.hasSplit ?? (() => false), rule: ctx.hasRule ?? (() => false), archive: ctx.hasArchived, row: ctx.hasPaletteRow,
    item: ctx.hasMenuItem ?? (() => false), color: ctx.hasColor ?? (() => false),
    'notice-item': ctx.hasNoticeItem ?? (() => false), 'prompt-item': ctx.hasPromptItem ?? (() => false),
    'setting-item': ctx.hasSettingItem ?? (() => false), theme: ctx.hasTheme ?? (() => false),
    'picker-item': ctx.hasPickerItem ?? (() => false), private: ctx.hasPrivate ?? (() => false),
  };
  switch (kind) {
    case 'none':
      return none ? { ok: true } : { ok: false, reason: `${name} takes no argument` };
    case 'optional-space':
      if (none) return { ok: true };
      return isId(arg) && ctx.hasSpace(arg) ? { ok: true } : { ok: false, reason: `${name}: not a space` };
    case 'optional-tab':
      if (none) return { ok: true };
      return isId(arg) && ctx.hasTab(arg) ? { ok: true } : { ok: false, reason: `${name}: not a tab` };
    case 'menu':
      return MENUS.includes(arg) ? { ok: true } : { ok: false, reason: `${name}: no such menu` };
    case 'settings-category':
      return arg === 'browser' || arg === 'news' || SETTINGS_CATEGORY_IDS.includes(arg) ? { ok: true } : { ok: false, reason: `${name}: no such category` };
    case 'archive-range':
      return ['toggle', 'all', 'today', 'week', 'month'].includes(arg) ? { ok: true } : { ok: false, reason: 'No such archive range' };
    case 'quick-suggestion':
      return typeof arg === 'string' && /^[0-4]$/.test(arg) ? { ok: true } : { ok: false, reason: 'No such suggestion' };
    case 'library-section':
      return LIBRARY_SECTION_IDS.includes(arg) ? { ok: true } : { ok: false, reason: `${name}: no such section` };
    default:
      if (!isId(arg)) return { ok: false, reason: `${name}: bad ${kind} id` };
      return has[kind](arg) ? { ok: true } : { ok: false, reason: `${name}: no ${kind} ${JSON.stringify(arg)}` };
  }
}

/**
 * The checks' view of Margin's state (the host's, as pages read it): every
 * open tab in any window, every space, folder, pin and archived entry, the
 * rows of the palette while it's open (`paletteIds`, from ui/view-model.ts
 * paletteItems), and the open menu's items and the editor's swatches.
 * */
export function contextFromState(state: any, paletteIds: Iterable<string> = [], { menuIds = [], colorIds = [], noticeIds = [], promptIds = [], settingIds = [], themeIds = [], pickerIds = [] }: { menuIds?: Iterable<string>, colorIds?: Iterable<string>, noticeIds?: Iterable<string>, promptIds?: Iterable<string>, settingIds?: Iterable<string>, themeIds?: Iterable<string>, pickerIds?: Iterable<string> } = {}): ActionContext {
  const tabs = state?.tabs && typeof state.tabs === 'object' ? state.tabs : {};
  const kept = state?.keptTabs && typeof state.keptTabs === 'object' ? state.keptTabs : {};
  const ids = (list: unknown) => new Set((Array.isArray(list) ? list : []).map((x) => x?.id));
  const spaces = ids(state?.spaces);
  const folders = ids(state?.folders);
  const pins = ids(state?.pins);
  const favorites = ids(state?.favorites);
  const splits = ids(state?.splits);
  const rules = ids(state?.airTraffic);
  const archived = ids(state?.archive);
  const privates = ids(state?.private);
  const rows = new Set(paletteIds);
  const items = new Set(menuIds);
  const colors = new Set(colorIds);
  const notices = new Set(noticeIds);
  const prompts = new Set(promptIds);
  const settingButtons = new Set(settingIds);
  const themes = new Set(themeIds);
  const pickerItems = new Set(pickerIds);
  return {
    // An open tab by its browser tab's id, or a Margin tab that isn't open
    // by its own (state/model.ts keptTabs).
    hasTab: (id) => (Number.isInteger(id) && Object.prototype.hasOwnProperty.call(tabs, id) && tabs[id]?.id === id)
      || (typeof id === 'string' && Object.prototype.hasOwnProperty.call(kept, id) && kept[id]?.id === id),
    hasSpace: (id) => spaces.has(id),
    hasFolder: (id) => folders.has(id),
    hasPin: (id) => pins.has(id),
    hasFavorite: (id) => favorites.has(id),
    hasSplit: (id) => splits.has(id),
    hasRule: (id) => rules.has(id),
    hasArchived: (id) => archived.has(id),
    hasPrivate: (id) => privates.has(id),
    hasPaletteRow: (id) => rows.has(id),
    hasMenuItem: (id) => items.has(id),
    hasColor: (id) => colors.has(id),
    hasNoticeItem: (id) => notices.has(id),
    hasPromptItem: (id) => prompts.has(id),
    hasSettingItem: (id) => settingButtons.has(id),
    hasSettingTarget: (id) => id.startsWith('browser:') && !!(state?.settings as any)?.browserSetup?.browsers?.some?.((b: any) => b?.id === id.slice(8)),
    hasTheme: (id) => themes.has(id),
    hasPickerItem: (id) => pickerItems.has(id),
  };
}

// ---------------------------------------------------------------------------
// From an action to what Margin does (PLAN.md §3 "Actions"): a request to
// the background's handler of that name (background/handlers.ts, as
// Arcadia's sidebar and palette send them today), something the UI does
// itself (`local`: the palette, menus, the space editor, renaming), or
// something the host does (`host`: the page's own history in pages, the
// window's buttons in the app), with the background's handler as the way
// when the host has none (`fallback`).
//
// | Action             | Argument          | Goes to                       | Payload                                 |
// |--------------------|-------------------|-------------------------------|-----------------------------------------|
// | tab.activate       | tab id            | activateTab (one not open:    | { tabId, show? }                        |
// |                    |                   | opened in this window)        |                                         |
// | tab.close          | tab id            | closeTab (archives it)        | { tabId, show? }                        |
// | tab.new            | none              | local: the palette, new tab   | (Arcadia's "+ New Tab")                 |
// | tab.new            | space id          | newTab                        | { windowId, spaceId }                   |
// | tab.pin            | tab id            | pinTab                        | { tabId }                               |
// | tab.unpin          | pin id            | unpin                         | { pinId }                               |
// | tab.moveToSpace    | {tab, space}      | moveTabToSpace                | { tabId, spaceId, windowId }            |
// | tab.move           | {tab, nextTo, side} | moveTab                     | { tabId, nextTo, side, nextToHint? }    |
// | tab.pinAt          | {tab, folder, before} | pinTab                    | { tabId, folderId, beforeId }           |
// | pin.open           | pin id            | openPin                       | { pinId, windowId, show? }              |
// | pin.move           | {pin, folder, before} | movePin                   | { pinId, folderId, beforeId }           |
// | folder.toggle      | folder id         | setFolderOpen                 | { folderId, open: !folder.open }        |
// | folder.new         | none              | createFolder, then rename     | { windowId }                            |
// | folder.newWithTab  | tab id            | createFolder, then rename     | { windowId, tabId }                     |
// | folder.newWithPin  | pin id            | createFolder, then rename     | { windowId, pinIds: [pin] }             |
// | folder.rename      | folder id         | local: its name edited in place |                                       |
// | folder.setName     | {folder, name}    | renameFolder                  | { folderId, name }                      |
// | folder.move        | {folder, before}  | moveFolder                    | { folderId, beforeId }                  |
// | folder.delete      | folder id         | deleteFolder (its pins stay)  | { folderId }                            |
// | space.switch       | space id          | setSpace                      | { windowId, spaceId, show? }            |
// | space.new          | none              | createSpace, then the editor  | { windowId }                            |
// | space.edit         | space id          | local: the space editor       | (it sends space.update, space.delete)   |
// | space.rename       | space id          | local: its name edited in place |                                       |
// | space.icon         | space id          | local: the icon picker        | (it sends space.update)                 |
// | space.setName      | {space, name}     | renameSpace                   | { spaceId, name }                       |
// | space.update       | {space, name, emoji, color, theme?, painted} | renameSpace | { spaceId, name, emoji, color, theme?, painted? } |
// | space.setTheme     | {space, theme}    | setSpaceTheme                 | { spaceId, theme } (null: the profile's) |
// | space.editBackground | space id        | local: Edit Theme Color       | (it sends space.setBackground)          |
// | space.setBackground | {space, background, color, painted} | renameSpace | { spaceId, background (as the model reads it; null: none), color?, painted } |
// | space.setProfile   | {space, profile}  | setSpaceProfile               | { spaceId, profile, browser }           |
// | space.askDelete    | space id          | local: its editor closed      | (it sends space.delete)                 |
// | space.delete       | space id          | deleteSpace                   | { spaceId }                             |
// | space.menu         | space id          | local: that space's menu, under the button |                            |
// | space.move         | {space, before}   | orderSpaces                   | { spaceIds } (before null: last)        |
// | today.clear        | none or space id  | clearToday                    | { windowId, spaceId? }                  |
// | nav.back, .forward, .reload | none     | host, else goBack, goForward, reload | { windowId }                     |
// | nav.stop           | none              | host, else stop               | { windowId }                            |
// | nav.reloadOrStop   | none              | nav.stop while the tab in front loads (runtime.ts), else nav.reload     |
// | palette.open, .close, .scope | none     | local                         |                                         |
// | palette.run        | row id            | the row's own request         | shared/search.ts rankPalette's action:  |
// |                    |                   |                               | activateTab, openPin, restoreArchive,   |
// |                    |                   |                               | newTab, search; or local: navigate,     |
// |                    |                   |                               | search; or host: app.open { bundleId,   |
// |                    |                   |                               | name }; or a command's steps (local     |
// |                    |                   |                               | palette.command: each one of these      |
// |                    |                   |                               | actions, checked and run as Margin's    |
// |                    |                   |                               | own; margin-core library/commands.rs);  |
// |                    |                   |                               | a greyed command: none                  |
// |                    |                   |                               | With a modifier (`way`, extension/shared/ |
// |                    |                   |                               | palette-ways.ts): `split`, an item's row |
// |                    |                   |                               | addToSplit { tabId }, a page's newTab or |
// |                    |                   |                               | search { split: true }; `background`,   |
// |                    |                   |                               | newTab or search { background: true };  |
// |                    |                   |                               | `card`, local palette.card { url|query };|
// |                    |                   |                               | `none`: none. A row of no page (an app, |
// |                    |                   |                               | a command): as with no modifier         |
// | palette.forget     | row id            | local: the host forgets it    | a history row's page (its ✕, ⇧⌫); any   |
// |                    |                   |                               | other row: none                         |
// | menu.open          | 'add', 'space',   | local: that menu, at the button (the space's and the tab's: the |        |
// |                    | 'tab', 'profile'  | one in front; the profile: Create a Space's profiles)           |        |
// | menu.run           | item id           | the item's own action         | (ui/behaviors/menu-items.ts)            |
// | menu.close         | none              | local                         |                                         |
// | picker.run         | picker item id    | local: Edit Theme Color's     | (ui/picker/view.ts runItem)             |
// | editor.save, .cancel, .delete, .color, .theme, .profile | | local: the space editor | (save: space.update; delete: space.delete) |
// | sidebar.toggle     | none              | updateSettings                | { patch: { sidebarPinnedOpen: !now } }  |
// | toolbar.toggle     | none              | updateThemeSettings           | { themeId, patch: { marginToolbar } }: shown or hidden in the theme drawn (toolbar-shown.ts) |
// | archive.open       | none              | openLauncher                  | { windowId }                            |
// | archive.restore    | archive id        | restoreArchive                | { archiveId, windowId }                 |
// | archive.remove     | archive id        | removeArchive                 | { archiveId }                           |
// | archive.clear      | none              | removeArchive                 | { all: true }                           |
// | library.open, .close | none            | local: the Library open or not (behaviors/ends.ts)                      |
// | library.section    | section id        | local: the rail's section shown                                         |
// | library.searchHistory | none           | local: the archive's search in the command bar                          |
// | newSpace.open, .cancel | none          | local: Create a Space shown or not                                      |
// | newSpace.create    | none              | createSpace                   | { windowId, name, emoji?, color, profile? } |
// | newSpace.theme     | none              | createSpace, then Edit Theme Color for it                               |
// | newSpace.color     | a colour's id     | local: the colour it'll have                                            |
// | newSpace.profile   | { profile } (menu)| local: the profile it'll open in                                        |
// | private.new        | none              | private.open                  | { windowId }                            |
// | private.show, .close | private id      | the same                      | { windowId, id }                        |
// | private.tab, .pin, | tab, pin, favorite| private.open                  | { windowId, url } (its page's address)  |
// | .favorite, .archived, .preview | or archived id |                      |                                         |
// | window.new         | none              | newWindow (Margin.app: a Margin | { windowId, fromWindowId }            |
// |                    |                   | window, as ⌘N; an extension:  |                                         |
// |                    |                   | the browser's)                |                                         |
// | window.close       | none              | host (the app's window)       |                                         |
// | window.minimize    | none              | host (the app's window; `window.minimise` too) |                        |
// | window.fullscreen  | none              | host (the app's window), or   | where the app always covers the display: |
// |                    |                   | local: the page alone         | ui/runtime.ts `pageAlone`                |
// | settings.open      | none              | openLauncher                  | { windowId }                            |
// | themes.open        | none, or space id | openMarginPage                | { windowId, page: 'themes' }            |
// | ask.toggle         | none              | local: Ask's panel            |                                         |
// | theme.edit, theme.changes | none       | local: the same panel, on the theme shown |                             |
// | notice.run         | notice item id    | local: the host's (the notice's button), then it closes |              |
// | notice.close       | none              | local                         |                                         |
// | prompt.run         | prompt item id    | local: the host's (the prompt's button), then it closes |              |
// | prompt.close       | none              | local                         |                                         |
// | toast.run          | none              | local: the toast's button (Undo), then it closes |                  |
// | update.restart     | none              | local: the host's (Margin restarted for the version that's ready) |       |
// | update.notes       | none              | local: the host's (that version's notes, on Margin's website) |           |
// | update.hide        | none              | local: the host's (the card goes for a day)   |                        |
// | undo               | none              | undo (the library's last change, margin-core  | { windowId }       |
// |                    |                   | library/actions/undo.rs)      |                                         |
// | launcher.more      | none              | local: all archived tabs, or the first 12 |                             |
//
// `show`: while the sidebar is open over the page (peek), a switch keeps it
// open on the page that comes to the front (Arcadia's openOverPage, the
// background's carryOpen).

export type ActionRequest = { kind: 'send', type: string, payload: Record<string, any> } | { kind: 'local', name: string, arg?: any } | { kind: 'host', name: string, arg?: any, fallback?: { type: string, payload: Record<string, any> } } | { kind: 'none', reason: string };

const LOCAL = new Set(['private.preview', 'media.dismiss', 'tab.markdown', 'tab.preview', 'tab.easel', 'library.filter', 'quickTab.pick', 'preview.split', 'folder.copyLinks', 'folder.easel', 'split.new', 'space.edit', 'space.editBackground', 'space.rename', 'folder.rename', 'folder.icon', 'tab.rename', 'pin.rename', 'favorite.rename', 'palette.open', 'palette.close', 'palette.scope', 'menu.open', 'menu.run', 'menu.close', 'picker.run', 'editor.save', 'editor.cancel', 'editor.delete', 'editor.color', 'editor.theme', 'editor.profile', 'space.icon', 'space.askDelete',
  'update.restart', 'update.notes', 'update.hide', 'notice.run', 'notice.close', 'prompt.run', 'prompt.close', 'toast.run', 'launcher.more', 'settings.run', 'settings.category', 'settings.show', 'tab.copyUrl', 'pin.copyUrl', 'favorite.copyUrl', 'preview.close', 'preview.expand', 'preview.copyUrl', 'preview.setSpace', 'preview.back', 'preview.forward', 'preview.reload', 'quickTab.open', 'pip.open',
  // (The quick window's bar: its own panel's page runs them, ui/quick-bar.ts; never Margin's window's.)
  'quickBar.close', 'quickBar.minimize', 'quickBar.zoom', 'quickBar.copy', 'quickBar.open', 'quickBar.menu', 'quickBar.openIn',
  'ask.toggle', 'theme.edit', 'theme.changes', 'pins.toggle', 'activity.history', 'activity.media', 'activity.downloads', 'boost.gallery', 'boost.open', 'site.controls', 'easel.new', 'easel.open', 'preview.openIn', 'library.open', 'library.close', 'library.section', 'library.searchHistory', 'space.menu', 'newSpace.open', 'newSpace.cancel', 'newSpace.create', 'newSpace.theme', 'newSpace.color', 'newSpace.profile']);
const NAV = { 'nav.back': 'goBack', 'nav.forward': 'goForward', 'nav.reload': 'reload', 'nav.stop': 'stop' };

/**
 * A palette row's request for a way other than `plain` (extension/shared/palette-ways.ts), null: the row has none of
 * its own for it (it runs as with ⏎ alone: an app, a command, a page of Margin's own, the tab in front for a split).
 * - `split`: a tab's row (open or not), or a pin's with its tab, that item into the split of the item in front (an open
 *   tab is moved in); any other page or search, a new item there (`newTab`/`search` with `split`: the core makes the
 *   item and puts it in the split as one change, never shown alone first).
 * - `tab`: a page or search the edited address would go to, in a new tab in front instead (the page kept).
 * - `background`: the page, or the search, in a new tab behind (`background`: the core keeps it, not shown).
 * - `card`: the page or search in the preview card (Quick Tab's way to it: local `palette.card`).
 * - `private`: the page or search in a private window; anything else (an app, a command): nothing.
 */
export function paletteWayRequest(way: PaletteWay, row: any, { state, windowId, front }: { state: Record<string, any> | null, windowId: number | null, front: number | string | null }): ActionRequest | null {
  const action = row?.action;
  if (!action || typeof action !== 'object' || way === 'plain' || way === 'none') return null;
  const at = windowId ?? undefined;
  const page = rowPage(row);
  if (way === 'split') {
    const item = splitItemOf(action, state, windowId);
    if (item != null) return item === front ? null : { kind: 'send', type: 'addToSplit', payload: { tabId: item, windowId: at } };
  }
  if (!page || (way === 'tab' && action.type !== 'navigateTab')) return null;
  if (way === 'card') return { kind: 'local', name: 'palette.card', arg: page };
  if (way === 'private') return { kind: 'send', type: 'private.open', payload: { windowId: at, ...page } };
  const flag = way === 'split' ? { split: true } : way === 'background' ? { background: true } : {};
  return 'url' in page
    ? { kind: 'send', type: 'newTab', payload: { windowId: at, url: page.url, ...flag } }
    : { kind: 'send', type: 'search', payload: { windowId: at, query: page.query, ...flag } };
}

// The rows whose request says the sidebar was peeking (`show`), as a click on them in it does.
const SHOWS_ITS_ROW = new Set(['activateTab', 'openPin', 'openFavorite', 'setSpace']);

// The library item a row names for a split (an open tab's row number, a kept tab's id; a pin's or favorite's tab, open
// in this window or kept), null: none (a new page then).
function splitItemOf(action: any, state: Record<string, any> | null, windowId: number | null): number | string | null {
  if (action.type === 'activateTab') return Number.isInteger(action.tabId) || (typeof action.tabId === 'string' && action.tabId) ? action.tabId : null;
  const [by, owner] = action.type === 'openPin' ? ['pinnedBy', action.pinId] : action.type === 'openFavorite' ? ['favoriteId', action.favoriteId] : [];
  if (!by || typeof owner !== 'string' || !owner) return null;
  const live = Object.values(state?.tabs ?? {}).find((t: any) => t?.[by] === owner && t.windowId === windowId) as any;
  if (live && Number.isInteger(live.id)) return live.id;
  const kept = Object.values(state?.keptTabs ?? {}).find((k: any) => k?.[by] === owner) as any;
  return typeof kept?.id === 'string' && kept.id ? kept.id : null;
}

// A pin or favorite in a split: the library takes its page, open or not (margin-core library/actions.rs kept_into_split).
function keptInSplit(kind: 'pin' | 'favorite', id: string, state: Record<string, any> | null): Record<string, any> {
  const of = (kind === 'pin' ? state?.pins : state?.favorites)?.find((x: { id: string }) => x.id === id) as { url: string, title?: string, target?: unknown } | undefined;
  return { url: of?.url ?? '', title: of?.title ?? '', ...(of?.target ? { target: of.target } : {}), split: true, [kind === 'pin' ? 'pinId' : 'favoriteId']: id };
}

// The web address of a tab, pin, favorite or archived page, for a private window; '' for what has none (an app's).
function addressOf(name: string, id: number | string, state: Record<string, any> | null): string {
  const of = (list: any) => (Array.isArray(list) ? list : []).find((x: any) => x?.id === id);
  const its = name === 'private.pin' ? of(state?.pins) : name === 'private.favorite' ? of(state?.favorites) : name === 'private.archived' ? of(state?.archive)
    : state?.tabs?.[id] ?? state?.keptTabs?.[id];
  const url = typeof its?.url === 'string' ? its.url : '';
  return /^https?:\/\//i.test(url) ? url : '';
}

// Where a row dropped on the page goes, for the library.
function droppedAt(arg: any, state: Record<string, any> | null): Record<string, any> {
  // (Into the split shown: its pane by its item, as the split in the state has it; beside it, or in its place.)
  if (arg.split != null) {
    const group = (state?.splits ?? []).find((g: { id: string }) => g.id === arg.split);
    const target = group && arg.pane != null ? group.panes[arg.pane] ?? null : null;
    return { splitId: arg.split, ...(arg.side === 'middle' ? { replace: target } : { beside: target, side: arg.side }) };
  }
  // (A new split with the item shown, on that side.)
  const axis = arg.side === 'top' || arg.side === 'bottom' ? 'vertical' : 'horizontal';
  return { nextTo: arg.nextTo, axis, at: arg.side === 'left' || arg.side === 'top' ? 0 : 1 };
}

// Whether a pane's split is another than the one the window shows (`front` the tab in front, null for none).
function splitBehind(pane: number | string, front: number | string | null | undefined, state: { splits?: State['splits'], tabs?: Record<string, any> } | null): boolean {
  if (front === undefined) return false;
  const idOf = (id: number | string) => (typeof id === 'number' ? state?.tabs?.[id]?.mid ?? String(id) : id);
  const split = state?.splits?.find((g) => g.panes.includes(idOf(pane)));
  return !!split && (front == null || !split.panes.includes(idOf(front)));
}

/**
 * What a checked action becomes (`checkAction` first: this trusts its
 * argument). `state`: the host's state (as read from storage, as the view model takes it: its settings may be only
 * some of them); `ui`: the UI's own (its window, the
 * sidebar); `platform`: the host's (none of it read now: Chrome's Margin full screen went with the hosted design);
 * `row`: for palette.run, the palette item its row id names
 * (ui/view-model.ts paletteItems), with its `action`.
 * */
export function requestFor(name: string, arg: any, { state, ui, row, way = 'plain' }: { state: (Omit<Partial<State>, 'settings'> & { settings?: Partial<State['settings']> } & Record<string, any>) | null, ui: { windowId?: number | null, sidebar?: string | null, tabId?: number | string | null, toolbar?: { theme: string, shown: boolean } | null }, platform?: unknown, row?: any, way?: PaletteWay }): ActionRequest {
  const windowId = ui.windowId ?? undefined;
  const show = ui.sidebar === 'peek' ? { show: true } : {};
  const send = (type: string, payload: Record<string, any>): ActionRequest => ({ kind: 'send', type, payload });
  if (LOCAL.has(name)) return { kind: 'local', name, ...(arg === undefined ? {} : { arg }) };
  switch (name) {
    // A tab that isn't open opens in this window (the app has no page to say which).
    case 'tab.activate': return send('activateTab', { tabId: arg, ...(typeof arg === 'string' && windowId != null ? { windowId } : {}), ...show });
    case 'tab.ask': return { kind: 'local', name: 'ask.toggle' };
    case 'tab.close': return send('closeTab', { tabId: arg, ...show });
    case 'tab.new':
      return arg == null || arg === '' ? { kind: 'local', name: 'palette.open', arg: { newTab: true } } : send('newTab', { windowId, spaceId: arg });
    case 'tab.pin': return send('pinTab', { tabId: arg });
    case 'tab.unpin': return send('unpin', { pinId: arg });
    case 'tab.duplicate': return send('duplicateTab', { tabId: arg, windowId });
    case 'tab.mute': return send('muteTab', { tabId: arg, windowId });
    case 'tab.unload': return send('unloadTab', { tabId: arg, windowId });
    case 'tab.setTitle': return send('renameTab', { tabId: arg.tab, title: arg.name });
    case 'tab.moveToSpace': return send('moveTabToSpace', { tabId: arg.tab, spaceId: arg.space, windowId });
    case 'tab.nest': return send('moveTab', { tabId: arg.tab, nextTo: arg.nextTo, side: 'after', nest: true });
    case 'tab.move': {
      // The tab it goes next to, by its address and place too (as the
      // sidebar sends it: the background trusts an id only if it's its own copy's).
      const near = state?.tabs?.[arg.nextTo];
      return send('moveTab', { tabId: arg.tab, nextTo: arg.nextTo, side: arg.side, ...(near ? { nextToHint: { url: near.url, index: near.index, title: near.title, from: state?.openTabsBy ?? null } } : {}) });
    }
    case 'tab.pinAt': return send('pinTab', { tabId: arg.tab, folderId: arg.folder, beforeId: arg.before });
    case 'pin.open': return send('openPin', { pinId: arg, windowId, ...show });
    case 'pin.reset': return send('resetPin', { pinId: arg, windowId, ...show });
    case 'pin.separate': return send('separatePin', { pinId: arg, windowId });
    case 'pin.setTitle': return send('renamePin', { pinId: arg.pin, title: arg.name });
    case 'pin.move': return send('movePin', { pinId: arg.pin, folderId: arg.folder, beforeId: arg.before });
    case 'pin.moveToSpace': return send('moveToSpace', { pinId: arg.pin, spaceId: arg.space, windowId });
    case 'folder.moveToSpace': return send('moveToSpace', { folderId: arg.folder, spaceId: arg.space, windowId });
    case 'pin.toTabs': return send('unpin', { pinId: arg, keep: true });
    case 'pin.toTabsAt': return send('unpin', { pinId: arg.pin, keep: true, nextTo: arg.nextTo, side: arg.side });
    case 'favorite.toTabs': return send('removeFavorite', { favoriteId: arg, keep: true, windowId });
    case 'favorite.toTabsAt': return send('removeFavorite', { favoriteId: arg.favorite, keep: true, windowId, nextTo: arg.nextTo, side: arg.side });
    case 'favorite.pinAt': return send('pinFavorite', { favoriteId: arg.favorite, folderId: arg.folder, beforeId: arg.before, windowId });
    case 'favorite.addAt': return send('addFavorite', { tabId: arg.tab, beforeId: arg.before, windowId });
    case 'favorite.addPinAt': return send('addFavorite', { pinId: arg.pin, beforeId: arg.before, windowId });
    case 'favorite.open': return send('openFavorite', { favoriteId: arg, windowId, ...show });
    case 'favorite.add': return send('addFavorite', { tabId: arg, windowId });
    case 'favorite.addPin': return send('addFavorite', { pinId: arg, windowId });
    case 'favorite.remove': return send('removeFavorite', { favoriteId: arg });
    case 'favorite.reset': return send('resetFavorite', { favoriteId: arg, windowId, ...show });
    case 'favorite.setTitle': return send('renameFavorite', { favoriteId: arg.favorite, title: arg.name });
    case 'favorite.move': return send('moveFavorite', { favoriteId: arg.favorite, beforeId: arg.before });
    case 'folder.toggle': {
      const folder = (state?.folders ?? []).find((f) => f.id === arg);
      return send('setFolderOpen', { folderId: arg, open: folder?.open === false });
    }
    case 'folder.new': return send('createFolder', { windowId });
    case 'folder.newIn': return send('createFolder', { windowId, parentId: arg, reveal: true });
    case 'folder.newWithTab': return send('createFolder', { windowId, tabId: arg });
    case 'folder.newWithPin': return send('createFolder', { windowId, pinIds: [arg] });
    case 'folder.setIcon': return send('setFolderIcon', { folderId: arg.folder, emoji: arg.emoji });
    case 'folder.setName': return send('renameFolder', { folderId: arg.folder, name: arg.name });
    case 'folder.move': return send('moveFolder', { folderId: arg.folder, beforeId: arg.before });
    case 'folder.nest': return send('nestFolder', { folderId: arg.folder, parentId: arg.parent, beforeId: arg.before });
    case 'folder.delete': return send('deleteFolder', { folderId: arg });
    case 'space.switch': return send('setSpace', { windowId, spaceId: arg, ...show });
    case 'space.new': return send('createSpace', { windowId });
    case 'space.setName': return send('renameSpace', { spaceId: arg.space, name: arg.name });
    case 'space.update': return send('renameSpace', { spaceId: arg.space, name: arg.name, emoji: arg.emoji, color: arg.color, ...(arg.theme !== undefined ? { theme: arg.theme } : {}), ...(typeof arg.painted === 'boolean' ? { painted: arg.painted } : {}) });
    case 'space.setProfile': {
      // (The browser it's for with it: the space's own, as a profile's id is one browser's.)
      const sp = (state?.spaces ?? []).find(s => s.id === arg.space);
      const setup = (state?.settings as any)?.browserSetup;
      if (setup) {
        const place = placePatch(setup, sp ?? null, arg.profile);
        return place ? send('setSpaceProfile', { spaceId: arg.space, ...place }) : { kind: 'none', reason: 'That profile is no longer connected.' };
      }
      const browser = sp?.browser;
      return send('setSpaceProfile', { spaceId: arg.space, profile: arg.profile, ...(typeof browser === 'string' && browser ? { browser } : {}) });
    }
    case 'space.setTheme': return send('setSpaceTheme', { spaceId: arg.space, theme: arg.theme ?? null });
    case 'space.setBackground': return send('renameSpace', { spaceId: arg.space, background: arg.background === null ? null : backgroundOf(arg.background), ...(typeof arg.color === 'string' ? { color: arg.color } : {}), painted: arg.painted });
    case 'space.delete': return send('deleteSpace', { spaceId: arg });
    case 'space.move': {
      const ids = ((state?.spaces ?? []) as { id: string }[]).map((s) => s.id).filter((id) => id !== arg.space);
      const at = arg.before === null ? ids.length : ids.indexOf(arg.before);
      if (at < 0) return { kind: 'none', reason: 'space.move: before itself' };
      ids.splice(at, 0, arg.space);
      return send('orderSpaces', { spaceIds: ids });
    }
    case 'today.clear': return send('clearToday', { windowId, ...(typeof arg === 'string' && arg ? { spaceId: arg } : {}) });
    case 'undo': return send('undo', { windowId });
    case 'nav.reloadOrStop': return { kind: 'host', name: 'nav.reload', fallback: { type: 'reload', payload: { windowId } } };
    case 'nav.back': case 'nav.forward': case 'nav.reload': case 'nav.stop':
      return { kind: 'host', name, fallback: { type: NAV[name], payload: { windowId } } };
    case 'private.new': return send('private.open', { windowId });
    case 'private.show': case 'private.close': return send(name, { windowId, id: arg });
    case 'private.tab': case 'private.pin': case 'private.favorite': case 'private.archived': {
      const url = addressOf(name, arg, state);
      return url ? send('private.open', { windowId, url }) : { kind: 'none', reason: `${name}: no web page` };
    }
    case 'window.new': return send('newWindow', { windowId, fromWindowId: windowId });
    case 'window.close': case 'window.minimize': case 'window.fullscreen': return { kind: 'host', name };
    case 'window.minimise': return { kind: 'host', name: 'window.minimize' };
    case 'palette.run': {
      const action = row?.action;
      if (!action) return { kind: 'none', reason: 'palette.run: no such row' };
      // A private open never falls through to a command (even one that opens a normal window).
      if (way === 'private' && !rowPage(row)) return { kind: 'none', reason: 'palette.run: nothing for these keys' };
      // A command (the core's: shared/search.ts commandItems): its steps, each one of these actions (the runtime runs
      // each through its checks, as Margin's own); greyed, nothing.
      if (Array.isArray(action.run)) return action.disabled || !action.run.length ? { kind: 'none', reason: 'palette.run: not available now' } : { kind: 'local', name: 'palette.command', arg: action.run };
      // Taken with a modifier (extension/shared/palette-ways.ts): in a split, behind, or in the preview card.
      if (way === 'none') return { kind: 'none', reason: 'palette.run: nothing for these keys' };
      const other = way === 'plain' ? null : paletteWayRequest(way, row, { state, windowId: windowId ?? null, front: ui.tabId ?? null });
      if (other) return other;
      if (action.local) return { kind: 'local', name: `palette.${action.local}`, arg: action };
      // What only the app does (an installed app opened in the page area: `app.open`).
      if (typeof action.perform === 'string') return { kind: 'host', name: action.perform, arg: action.arg };
      const { type, ...payload } = action;
      return send(type, SHOWS_ITS_ROW.has(type) ? { ...payload, ...show } : payload);
    }
    case 'palette.forget':
      // (Only a row that can be deleted: a page of Margin's history.)
      return typeof row?.forget === 'string' && row.forget ? { kind: 'local', name: 'palette.forget', arg: row.forget } : { kind: 'none', reason: 'palette.forget: not a history row' };
    case 'sidebar.toggle': return send('updateSettings', { patch: { sidebarPinnedOpen: !state?.settings?.sidebarPinnedOpen } });
    case 'toolbar.toggle': return ui.toolbar ? send('updateThemeSettings', { themeId: ui.toolbar.theme, patch: toolbarPatch(!ui.toolbar.shown) }) : { kind: 'none', reason: 'toolbar.toggle: no toolbar here' };
    case 'archive.open': return send('openLauncher', { windowId });
    // On a web page: Margin's start page, its Settings open (Margin's own
    // pages toggle the form: ui/runtime.ts).
    case 'settings.open': return send('openLauncher', { windowId, settings: true });
    case 'import.open': case 'setup.open': return send('openMarginPage', { windowId, page: 'start' });
    case 'themes.open': return send('openMarginPage', { windowId, page: 'themes' });
    case 'archive.restore': return send('restoreArchive', { archiveId: arg, windowId });
    case 'archive.restoreLast': return send('restoreLastArchive', { windowId });
    case 'archive.remove': return send('removeArchive', { archiveId: arg });
    case 'archive.clear': return send('removeArchive', { all: true });
    case 'media.toggle': return send('mediaControl', { command: 'toggle' });
    case 'media.prev': return send('mediaControl', { command: 'prev' });
    case 'media.next': return send('mediaControl', { command: 'next' });
    case 'media.mute': return send('mediaControl', { command: 'mute' });
    case 'media.focus': return send('mediaControl', { command: 'focus' });
    case 'tab.keepOpen': {
      const sites = keepThisSite(state, arg);
      return sites ? send('updateSettings', { patch: { neverSleepSites: sites } }) : { kind: 'none', reason: 'no site to keep open' };
    }
    case 'linkRules.addHost': {
      const item = typeof arg === 'string' ? state?.keptTabs?.[arg] : state?.tabs?.[arg];
      let host = '';
      try { host = new URL(item?.url ?? '').hostname.toLowerCase(); } catch {}
      const spaceId = typeof arg === 'string' ? state?.keptTabs?.[arg]?.spaceId : state?.tabSpace?.[arg];
      return send('addAirTrafficRule', { pattern: host, spaceId: spaceId ?? undefined });
    }
    case 'linkRules.remove': {
      const rule = state?.airTraffic?.find((r) => r.id === arg);
      return send('removeAirTrafficRule', { ruleId: arg, undo: { words: rule ? `Removed Rule for ${rule.pattern}` : 'Removed Rule' } });
    }
    case 'linkRules.toggle': return send('toggleAirTrafficRule', { ruleId: arg });
    case 'split.add':
    case 'split.addPane': return send('addToSplit', { tabId: arg, windowId });
    case 'split.addPin': case 'split.addFavorite': {
      return send('newTab', { ...keptInSplit(name === 'split.addPin' ? 'pin' : 'favorite', arg, state), windowId });
    }
    case 'split.drop': return send('addToSplit', { tabId: arg.tab, windowId, ...droppedAt(arg, state) });
    case 'split.dropPin': case 'split.dropFavorite': {
      const kind = name === 'split.dropPin' ? 'pin' as const : 'favorite' as const;
      return send('newTab', { ...keptInSplit(kind, arg[kind], state), windowId, ...droppedAt(arg, state) });
    }
    case 'split.open': return send('openSplit', { splitId: arg, windowId, ...show });
    case 'split.focus': return send('activateTab', { tabId: arg, ...(typeof arg === 'string' && windowId != null ? { windowId } : {}), ...show });
    case 'split.breakOut': return send('breakOutSplit', { tabId: arg, windowId });
    case 'split.separate': return send('breakOutSplit', { tabId: arg, all: true, windowId });
    // (A part's ×, the pane's own, the menu's Close Split Pane: the page leaves the split, its tab stays. In a split that
    // isn't the one in front nothing is shown for it: `behind`.)
    case 'split.remove':
    case 'split.closePane': return send('removeFromSplit', { tabId: arg, windowId, ...(splitBehind(arg, ui.tabId, state) ? { behind: true } : {}) });
    case 'split.swap': return send('swapSplit', { splitId: arg, windowId });
    case 'split.toggleAxis': return send('toggleSplitAxis', { splitId: arg, windowId });
    case 'split.swapPanes': return send('swapSplit', { splitId: arg.split, a: arg.a, b: arg.b, windowId });
    case 'split.arrange': {
      // (The main pane by its item: an open row's `mid`, else the item named.)
      const main = arg.main == null ? undefined : typeof arg.main === 'number' ? state?.tabs?.[arg.main]?.mid ?? undefined : arg.main;
      return send('arrangeSplit', { splitId: arg.split, preset: arg.preset, ...(main ? { main } : {}), windowId });
    }
    case 'split.resize': return send('resizeSplit', { splitId: arg.split, ratios: arg.ratios, ...(arg.path?.length ? { path: arg.path } : {}), windowId });
    default: return { kind: 'none', reason: `${name}: no mapping` };
  }
}
