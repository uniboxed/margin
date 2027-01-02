// Margin's Settings form (the launcher's Settings), as fields a theme draws
// with Margin's own inputs (ui/sanitize.ts: `m-input="setting-number"`,
// `setting-toggle`, `setting-choice`, `setting-list`, `setting-shortcut`)
// and buttons (`settings.run`), inside its guarded `settings` part: every
// word is Margin's (labels, help, options, statuses), the theme only lays it
// out. What each field saves stays here (`saveField`, `runField`), checked
// against the field's own kind and bounds; a theme only says which field.
// The same settings as the form before Margin 2 (themes/arcadia/newtab.js),
// less keep-ready and the warm-up (gone in Margin 2 Phase 2 step 8) and the switch
// log (development diagnostics). Pure: runs in Node.
import { PAGES, ROWS, rowById, type Page, type Row } from './settings/table.ts';
import { browserRows, privateLook } from './browsers/list.ts';
import { PRIVATE_LOOK } from './private-window.ts';
import { conditions, valueOf } from './settings/facts.ts';
import { appIconOf } from './app-icons.ts';
import { builtNews, channelHelp, updateWords, updatesOf } from './updates.ts';
import { SWIPE_FEEDBACK, swipeFeedbackSetting } from './swipe-feedback.ts';
import { SIDES, ownChoice, sidebarSide, themeSides } from './sidebar-side.ts';
import { madeThemes, wornId } from './theme-names.ts';
import * as S from '../../../extension/shared/search.ts';
import * as shortcuts from '../../../extension/shared/shortcuts.ts';
import { appKeyCommand, appKeysFor, appKeyValue, combosOf, formatAppKey, isAppKey, isArrowKey, isDigitKey } from '../../../extension/shared/app-keys.ts';
import { siteList, typedSites } from '../../../extension/shared/sleep.ts';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES, USER_THEME_ID } from './themes/packages.ts';
import { settingValueOk, themeOwnSettings, SIDEBAR_WIDTH } from './theme-schema.ts';
import { SETTINGS_CATEGORY_IDS } from './actions.ts';
import { DEFAULT_BROWSER, type PageBrowser } from './platform.ts';
import { FEEDBACK_NAMES, FEEDBACK_SETTINGS, feedbackSetting } from './picker/feedback.ts';
import { TRANSITION_NAMES, TRANSITION_SETTINGS, transitionSetting } from './space-transitions.ts';
import { type BriefPreview, type BriefPage, briefFields, isBriefField, smartState } from './brief-settings.ts';

/**
 * A field of the form. `kind` and one `is…` flag (a theme's m-if tests
 * paths, not values): number, toggle, choice, list (lines of text),
 * shortcut (a key combination recorded), button, info (a paragraph), group
 * (a heading). `value`: what the input shows (text); `checked` for a
 * toggle, and `state` the word for it, On or Off (a theme can't write one
 * in Margin's form); `options` for a choice. `note`: the line under a field's name, what
 * happened with it (`status`) or else what it does (`help`), so a theme draws
 * one line and never both. `title`: a button's row by name ("Theme", its
 * button "Change Theme…"). `joined`: a row that belongs to the one above it.
 * `isReady`: a line that says all is well (a check mark's place).
 */
export type SettingsField = {
  id: string, kind: 'number' | 'toggle' | 'choice' | 'list' | 'shortcut' | 'color' | 'button' | 'info' | 'group',
  page?: Page, group?: string, inactive?: boolean, find?: string,
  label: string, help: string, value: string, checked: boolean, state: string, disabled: boolean,
  min: number | null, max: number | null, step: string,
  options: { id: string, label: string, selected: boolean, disabled?: boolean }[],
  status: string, error: boolean, recording: boolean, placeholder: string,
  isNumber: boolean, isToggle: boolean, isChoice: boolean, isList: boolean, isShortcut: boolean,
  isColor: boolean, isButton: boolean, isInfo: boolean, isGroup: boolean, hasHelp: boolean, hasStatus: boolean,
  fromTheme: boolean,
  title: string, hasTitle: boolean, note: string, hasNote: boolean, joined: boolean, isReady: boolean,
};
/** What was said of a field, by its id; the browser just chosen is said by its id, its words as its steps are now. */
export type SettingsStatus = Record<string, { text: string, error?: boolean, browser?: string } | undefined>;
/** The fields under one heading (`label`; none: the first ones of a category), as a card draws them. */
export type SettingsGroup = { id: string, label: string, hasLabel: boolean, fields: SettingsField[], hasFields: boolean };

import { SHORTCUT_FIELDS, APP_SHORTCUT_FIELDS, SHORTCUT_NAMES } from './settings/table.ts';
export { SHORTCUT_FIELDS, APP_SHORTCUT_FIELDS, SHORTCUT_NAMES };
export const macKeysFor = (os?: string) => os !== 'win';
export const SHORTCUT_HELP = 'Click a shortcut, then press the new keys, with ⌘, ⌥ or ⌃. Esc cancels, and Delete turns it off.';
const SHORTCUT_HELP_WINDOWS = 'Click a shortcut, then press the new keys, with Ctrl or Alt. Esc cancels, and Delete turns it off.';

/**
 * The shortcuts' defaults as Margin.app's core says them (the page's hello `shortcuts`, `features.shortcuts` here:
 * app/shared/core/src/shortcuts.rs settings_defaults, their only copy; tests/fixtures/shortcut-defaults.json): for the OS
 * Margin runs on, `defaults`, each command it has, by its name, and its combination; `readAsDefault`, by command, the
 * combinations a saved setting may hold that its keys read as that default (on Windows, the Mac-written ones);
 * `reserved`, the menu's own combinations (Copy, Quit, New Window …), which no field takes. The page
 * has none of its own: until the core says them, Settings draws no shortcuts rather than a wrong default.
 */
export type KeyDefaults = { defaults: Record<string, string>, readAsDefault: Record<string, string[]>, reserved: { combo: string, name: string }[] };

/** The core's word on the defaults, only combinations kept; null: none said. */
export function keyDefaultsOf(v: unknown): KeyDefaults | null {
  const said = v as { defaults?: unknown, readAsDefault?: unknown, reserved?: unknown } | null | undefined;
  if (!said || typeof said !== 'object' || !said.defaults || typeof said.defaults !== 'object') return null;
  const combo = (c: unknown): c is string => typeof c === 'string' && !!shortcuts.parse(c);
  const defaults: Record<string, string> = {};
  for (const [command, c] of Object.entries(said.defaults)) if (combo(c)) defaults[command] = c;
  const readAsDefault: Record<string, string[]> = {};
  const read = said.readAsDefault && typeof said.readAsDefault === 'object' ? said.readAsDefault : {};
  for (const [command, list] of Object.entries(read)) if (Array.isArray(list)) readAsDefault[command] = list.filter(combo);
  const reserved = (Array.isArray(said.reserved) ? said.reserved : []).filter((r) => r && combo(r.combo) && typeof r.name === 'string')
    .map((r) => ({ combo: r.combo as string, name: r.name as string }));
  return { defaults, readAsDefault, reserved };
}

// Each field's command, as the core names it (the palette's is the new tab's; Margin.app's own keys: shared/app-keys.ts).
const FIELD_COMMANDS: Record<string, string> = { newTab: 'palette', sidebarShortcut: 'toggle-sidebar', nextTab: 'next-tab', prevTab: 'prev-tab', nextSpace: 'next-space', prevSpace: 'prev-space' };
export const commandOf = (id: string) => FIELD_COMMANDS[id] ?? appKeyCommand(id);

/** A field's setting as saved ('' off), or undefined: none saved (or not a combination: ⇧ alone with a key is typing). */
function savedShortcut(settings: any, id: string): string | undefined {
  const combo = (c: unknown) => (c === '' || (typeof c === 'string' && shortcuts.isShortcut(c)) ? c as string : undefined);
  if (id === 'sidebarShortcut') return combo(settings?.sidebarShortcut);
  if (isAppKey(id)) {
    const saved = settings?.appKeys;
    return saved && typeof saved === 'object' && Object.hasOwn(saved, id) ? appKeyValue(id, saved[id]) ?? undefined : undefined;
  }
  return Object.hasOwn(SHORTCUT_FIELDS, id) ? combo(settings?.shortcuts?.[id]) : undefined;
}

/**
 * Every shortcut the OS has (`keyDefaults`, the core's), as its keys hold it now, by field: the palette's (its default,
 * fixed), and each one from Settings: the one saved, unless none is or it's one its keys read as the default (the
 * core's `readAsDefault`), then the core's default. None until the core said them.
 */
export function currentShortcuts(settings: any, keyDefaults: unknown): Record<string, string> {
  const kd = keyDefaultsOf(keyDefaults);
  const out: Record<string, string> = {};
  if (!kd) return out;
  for (const id of ['newTab', ...Object.keys(SHORTCUT_FIELDS), ...Object.keys(APP_SHORTCUT_FIELDS)]) {
    const command = commandOf(id);
    const fallback = command == null ? undefined : kd.defaults[command];
    if (fallback == null) continue;
    const saved = id === 'newTab' ? undefined : savedShortcut(settings, id);
    const shown = saved == null || kd.readAsDefault[command!]?.includes(saved) ? fallback : saved;
    out[id] = isAppKey(id) ? appKeyValue(id, shown) ?? '' : shown;
  }
  // Older settings can already give ⇧⌘N or ⇧⌘D to another command. It keeps the key, as in the core's bindings_from.
  for (const late of ['toggleToolbar', 'privateWindow']) {
    if (out[late] && Object.entries(out).some(([id, key]) => id !== late && combosOf(id, key).includes(out[late]))) out[late] = '';
  }
  return out;
}

/**
 * Which engine searches use outside Margin.app's window (there it's chosen: `searchWith`, below): in Chrome, Chrome's;
 * else Safari's default (the extension alone knows no other).
 */
function engineText(settings: any, features: any) {
  if (features?.search === 'browser') return 'Searches use the search engine chosen in Chrome’s settings.';
  return `Searches use ${S.SAFARI_DEFAULT.name}.`;
}

export function field(f: Partial<SettingsField> & { id: string, kind: SettingsField['kind'], label: string }): SettingsField {
  const out = {
    help: '', value: '', checked: false, disabled: false, min: null, max: null, step: '', options: [], status: '', error: false, recording: false, placeholder: '',
    title: '', joined: false, isReady: false,
    ...f,
  };
  const note = out.status || out.help;
  return {
    ...out,
    state: out.kind === 'toggle' ? (out.checked ? 'On' : 'Off') : '',
    isNumber: out.kind === 'number', isToggle: out.kind === 'toggle', isChoice: out.kind === 'choice', isList: out.kind === 'list',
    isShortcut: out.kind === 'shortcut', isColor: out.kind === 'color', isButton: out.kind === 'button', isInfo: out.kind === 'info', isGroup: out.kind === 'group',
    hasHelp: !!out.help, hasStatus: !!out.status, fromTheme: !!out.fromTheme, hasTitle: !!out.title, note, hasNote: !!note,
  };
}

// How long an unused tab stays (`archiveAfterHours`; 0: always).
const ARCHIVE_HOURS = [12, 24, 7 * 24, 30 * 24, 0];
const hoursText = (h: number) => {
  if (!h) return 'Never';
  const [n, unit] = h > 24 && h % 24 === 0 ? [h / 24, 'day'] : [h, 'hour'];
  return `After ${n} ${unit}${n === 1 ? '' : 's'}`;
};

/** Whether a browser that has a window for each page is here to use (installed, as Margin.app says; none said, on Windows:
 *  each one Margin has there): only its pages are closed to save memory. */
function unloadsPages(s: any, browsers: readonly PageBrowser[] = []) {
  const said = browserList(s.browserSetup);
  return browsers.some((b) => b.tabbed === false && (!said.length || said.some((x) => x.id === b.id && x.installed)));
}

/**
 * The form's fields for the stored settings, the browser's features
 * (`features`: shared/capabilities.ts's sleepTabs ('close', 'discard' or false), blockGestures,
 * newTabHint, search; importThemes and userThemes, Margin.app's imported themes)
 * and the form's own state (`ui`: the
 * shortcut being recorded, the statuses, the active theme: its id, name and theme.json settings).
 * */
export type KeyConflict = { id: string, other: string, combo: string };
export type SettingsContext = { toolbar?: boolean, moveFrom?: string, profileHelp?: boolean, conflict?: KeyConflict | null, includeInactive?: boolean, includeRetired?: boolean, reducedMotion?: boolean, os?: string, browsers?: readonly PageBrowser[], undo?: SettingsUndo | null, briefPreview?: BriefPreview | null, briefSession?: BriefPage | null, recording?: string | null, status?: SettingsStatus, browser?: string | null, theme?: { id: string, name: string, settings: Record<string, any>, layout?: Record<string, any> } | null, spaceTheme?: string | null, airTraffic?: { rules?: unknown, spaces?: unknown } | null };

export function settingsFields(settings: any, features: any = {}, ui: SettingsContext = {}): SettingsField[] {
  const s = settings ?? {};
  const f = features ?? {};
  const status = ui.status ?? {};
  const mac = macKeysFor(ui.os);
  if (ui.briefSession && f.briefAi) return briefFields(f.briefAi, smartState(s), status, field, ui.briefPreview, ui.briefSession);
  if (f.appSearch) return windowFields(s, f, ui, shortcutFields(s, f, ui));
  const list: SettingsField[] = [];
  // What Margin looks like: the built-in themes, then the ones imported (Margin.app's: `features.userThemes`). With a
  // space shown (`spaceTheme`: the theme it's drawn with, ui/space-theme.ts), its theme: each space has its own
  // (2026-11-20); else the profile's.
  const imported = userThemeList(f.userThemes), added = [...madeThemes(f), ...imported];
  const known = (id: unknown) => PACKAGE_THEMES.includes(id as string) || added.some((t) => t.id === id);
  const spaced = ui.spaceTheme != null;
  const chosen = spaced ? ui.spaceTheme : s.theme;
  const theme = known(chosen) ? chosen : PACKAGE_THEMES[0];
  const options = [...PACKAGE_THEMES.map((id) => ({ id, label: (PACKAGE_THEME_NAMES as Record<string, string>)[id] ?? id })), ...added.map((t) => ({ id: t.id, label: t.name || t.id }))];
  // (In Margin.app's own window a space's theme is chosen in the theme store: ui/theme-store/, where themes from outside
  // are added and removed too.)
  if (spaced) {
    list.push(field({ id: 'themeStore', kind: 'button', title: 'Theme', label: 'Change Theme…', status: status.theme?.text ?? `This space uses ${options.find((o) => o.id === theme)?.label}. Its text size, corners and other options are there too. For its colors and picture, right-click the space and choose Edit Theme Color.`, error: !!status.theme?.error }));
    if (f.themeChanges) list.push(field({ id: 'themeEdit', kind: 'button', title: 'Colors, letters and tabs', label: 'Edit Theme…' }));
  } else {
    list.push(field({ id: 'theme', kind: 'choice', label: 'Theme', options: options.map((o) => ({ ...o, selected: o.id === theme })), value: theme, status: status.theme?.text ?? '', error: !!status.theme?.error }));
    list.push(...importFields(f, status, imported));
  }
  // Which side the sidebar is on (ui/sidebar-side.ts), for every theme; a theme can have its own over it (in its
  // settings, below: themeSideField). The theme drawn now draws it on those it names in its theme.json; one that draws
  // one side only keeps it there, the choice kept for the themes that draw both.
  const sides = themeSides(ui.theme?.layout);
  const sideChosen = s.sidebarSide === 'right' ? 'right' : 'left';
  const sideShown = sides.length > 1 || !ui.theme ? sideChosen : sidebarSide(ui.theme?.layout, sideChosen);
  const name = ui.theme ? themeText(ui.theme.name, 40) || ui.theme.id : '';
  const own = ui.theme && sides.length > 1 ? ownChoice(s, wornId(ui.theme)) : null;
  list.push(field({
    id: 'sidebarSide', kind: 'choice', label: 'Sidebar position',
    help: ui.theme && sides.length < 2 ? `“${name}” draws its sidebar on the ${sideShown} only.`
      : own ? `For every theme. “${name}” has its own, set below: on the ${own}.`
      : 'For every theme. A hidden sidebar comes out from the same edge.',
    disabled: !!ui.theme && sides.length < 2,
    value: sideShown,
    options: SIDES.map((id) => ({ id, label: id === 'left' ? 'Left' : 'Right', selected: id === sideShown })),
  }));
  list.push(field({
    id: 'instantHighlights', kind: 'toggle', label: 'Instant highlights',
    help: 'Tabs, menus and buttons light up at once, without the theme’s fade.',
    checked: s.instantHighlights === true,
  }));
  if (f.haptics) {
    const swipeFeedback = swipeFeedbackSetting(s.swipeFeedback);
    list.push(field({
      id: 'swipeFeedback', kind: 'choice', label: 'Tick when switching spaces',
      help: 'A tick under your fingers halfway to the next space, on a Force Touch trackpad.',
      value: swipeFeedback,
      options: Object.entries(SWIPE_FEEDBACK).map(([id, label]) => ({ id, label, selected: id === swipeFeedback })),
    }));
  }
  // The Brief's AI (Margin.app on the Mac: ui/brief-settings.ts), in its own category, with its on/off switches.
  if (f.ask) list.push(field({ id: 'smartAsk', kind: 'toggle', label: 'Ask in Margin', checked: smartState(s).on && smartState(s).ask }));
  else list.push(...briefFields(f.briefAi, smartState(s), status, field, ui.briefPreview));
  // Edit Theme Color's ticks (M2.9 step 6, ui/picker/feedback.ts): haptics only where Margin.app plays them (`haptics`:
  // its own window, on the Mac), a click anywhere, where Automatic is that click.
  const feedbackChoices = FEEDBACK_SETTINGS.filter((v) => f.haptics || v === 'auto' || v === 'off');
  const feedback = feedbackChoices.includes(feedbackSetting(s.pickerFeedback)) ? feedbackSetting(s.pickerFeedback) : 'auto';
  list.push(field({
    id: 'pickerFeedback', kind: 'choice', label: 'Ticks in the color editor',
    help: `As you turn the dial or drag a slider in Edit Theme Color.${f.haptics ? ' Automatic: haptics on a trackpad, a click with a mouse.' : ''}`,
    value: feedback,
    options: feedbackChoices.map((id) => ({ id, label: f.haptics || id !== 'auto' ? FEEDBACK_NAMES[id] : FEEDBACK_NAMES.sound, selected: id === feedback })),
  }));
  // How the old theme goes on a switch to a space with another theme (ui/space-transitions.ts): Margin.app's own window
  // on the Mac (`spaceTransitions`: its cover's effects), with a preview of the one chosen over this window.
  if (f.spaceTransitions) {
    const transition = transitionSetting(s.spaceTransition);
    list.push(field({
      id: 'spaceTransition', kind: 'choice', label: 'Space transition',
      help: 'How a space’s own theme comes in, once the space has slid into place. A short fade with Reduce motion in System Settings.',
      value: transition,
      options: TRANSITION_SETTINGS.map((id) => ({ id, label: TRANSITION_NAMES[id], selected: id === transition })),
    }));
    list.push(field({ id: 'previewTransition', kind: 'button', label: 'Preview Transition', joined: true, status: status.previewTransition?.text ?? '', error: !!status.previewTransition?.error }));
  }
  list.push(field({ id: 'engine', kind: 'info', label: engineText(s, f) }));
  // Margin's own history (margin-core library/history.rs): the pages visited in Margin's tabs, kept by Margin.app and
  // found from the command bar; never the browser's own history. Turned off, nothing more is kept (and it offers to
  // clear what was: behaviors/settings.ts).
  if (f.history) {
    list.push(field({
      id: 'keepHistory', kind: 'toggle', label: 'Keep history',
      help: 'The pages you visit in Margin, for 90 days, on this computer only. Your browser’s own history is never read.',
      checked: s.keepHistory !== false,
    }));
    list.push(field({
      id: 'clearHistory', kind: 'button', title: 'Pages you visited', label: 'Clear History…',
      status: status.clearHistory?.text ?? 'The last hour, today or all of them.',
      error: !!status.clearHistory?.error,
    }));
  }
  // How long an unused tab stays in the sidebar: a few lengths to choose from, and one saved before that isn't among them.
  const hours = Number.isFinite(s.archiveAfterHours) && s.archiveAfterHours >= 0 ? Number(s.archiveAfterHours) : 12;
  const lengths = ARCHIVE_HOURS.includes(hours) ? ARCHIVE_HOURS : [...ARCHIVE_HOURS, hours].sort((a, b) => (a || Infinity) - (b || Infinity));
  list.push(field({
    id: 'archiveAfterHours', kind: 'choice', label: 'Archive unused tabs',
    help: 'Archived tabs close and stay in the Library. Favorites and pinned tabs are never archived.',
    value: String(hours),
    options: lengths.map((h) => ({ id: String(h), label: hoursText(h), selected: h === hours })),
  }));
  const favScope = s.favoritesScope === 'profile' ? 'profile' : 'global';
  list.push(field({
    id: 'favoritesScope',
    kind: 'choice',
    label: 'Share favorites between',
    help: 'Favorites are the icons at the top of the sidebar.',
    value: favScope,
    options: [
      { id: 'global', label: 'All spaces', selected: favScope === 'global' },
      { id: 'profile', label: 'Spaces with the same browser profile', selected: favScope === 'profile' },
    ],
  }));
  if (f.nestedTabs) {
    list.push(field({ id: 'nestWebTabs', kind: 'toggle', label: 'Nest tabs opened by websites',
      help: 'New links and expanded previews go under the page that opened them.', checked: s.nestWebTabs !== false }));
    list.push(field({ id: 'nestAppTabs', kind: 'toggle', label: 'Nest tabs opened from apps',
      help: 'Expanded link previews go under the app that opened them.', checked: s.nestAppTabs !== false }));
  }
  // The pages Margin may close to save memory (margin-core session/requests.rs `keep_item_windows`): only those of a
  // browser that has a window for each page (`tabbed` false), so the list shows where one of those is here to use.
  if (unloadsPages(s, ui.browsers)) {
    list.push(field({
      id: 'neverSleepSites', kind: 'list', label: 'Never unload these sites',
      help: 'To save memory, Margin closes pages you haven’t used for a while and loads them again when you go back. One site per line; its subdomains count too.',
      value: siteList(s.neverSleepSites ?? []).join('\n'), placeholder: 'mail.example.com',
    }));
  }
  // Only where a sleeping tab stays open, discarded: Safari closes it (each opens again as it's clicked), so there's none
  // to wake.
  if (f.sleepTabs === 'discard') list.push(field({ id: 'wakeAll', kind: 'button', title: 'Sleeping tabs', label: 'Wake All Tabs', status: status.wakeAll?.text ?? '', error: !!status.wakeAll?.error }));
  // Margin's own pages without WebKit's JavaScript JIT (`features.saveMemory`, Margin.app's window on the Mac: its
  // OverlayJIT), on unless turned off. Set as Margin starts, so a change applies at its next start; `pageJIT` is this
  // start's, as the app says it (never kept): off, on, unavailable (this macOS has no switch for it) or failed (its
  // pages stopped with it on this macOS: Margin tries again once macOS is updated).
  if (f.saveMemory) list.push(saveMemoryField(s));
  if (f.blockGestures) {
    const gestures = s.blockGestures !== false;
    list.push(field({ id: 'blockGestures', kind: 'toggle', label: 'Use Margin’s trackpad gestures', help: 'In place of Safari’s: no pinch to show all tabs, no bounce at a page’s end.', checked: gestures }));
    const needs = gestures ? '' : 'Turn on Margin’s trackpad gestures to use this.';
    list.push(field({ id: 'swipeNavigation', kind: 'toggle', label: 'Swipe with two fingers to go back or forward', help: needs, checked: s.swipeNavigation !== false, disabled: !gestures }));
    // Margin's pull-to-refresh replaces Safari's, which only goes away with the bounce.
    list.push(field({ id: 'pullToRefresh', kind: 'toggle', label: 'Pull down at the top of a page to reload', help: needs, checked: s.pullToRefresh !== false, disabled: !gestures }));
  }
  list.push(field({ id: 'frameWhenHidden', kind: 'toggle', label: 'Keep the frame around pages with the sidebar hidden', help: 'Turned off, a page fills the whole window.', checked: s.frameWhenHidden !== false }));
  // Margin as the default browser (`features.defaultBrowser`; margin-core session/links.rs): the OS's own setting, as
  // Margin reads it. The Mac's changed by Margin.app (macOS asks to confirm); Windows lets only the person change it,
  // so Margin opens its page in Windows Settings (the switch shows Windows' setting again when Margin comes back).
  if (f.defaultBrowser) {
    const asked = typeof s.defaultBrowserPending === 'boolean' ? s.defaultBrowserPending : null; // (macOS's own question is up)
    list.push(field({
      id: 'defaultBrowser', kind: 'toggle', label: 'Open links from other apps in Margin',
      help: !mac ? 'Windows changes this in Settings › Default apps, which Margin opens for you.'
        : asked != null ? 'Waiting for your answer to macOS…'
        : s.defaultBrowser === true ? 'Margin is your default browser. Turned off, the one you had before opens them again.'
        : 'Makes Margin your default browser. macOS asks you to confirm.',
      checked: asked ?? s.defaultBrowser === true,
    }));
  }
  // Links from other apps in a quick window while the person is elsewhere (`features.quickWindows`, the Mac's own
  // window: margin-core session/quick.rs `QUICK_SETTING`; docs/LINK-ROUTING.md): on unless turned off.
  // (Safari's spaces only, decisions/2026-12-27-links-in-a-spaces-own-browser.md: with none, it's there and says why it does nothing.)
  if (f.quickWindows) {
    const spaces = Array.isArray(ui.airTraffic?.spaces) ? ui.airTraffic.spaces as { browser?: unknown }[] : [];
    const inSafari = !spaces.length || spaces.some((sp) => (sp?.browser || DEFAULT_BROWSER) === DEFAULT_BROWSER);
    const waits = !!f.defaultBrowser && s.defaultBrowser !== true;
    list.push(field({
      id: 'quickWindows', kind: 'toggle', label: 'Open links from other apps in a quick window',
      help: !inSafari ? 'Only for spaces that use Safari, and none of yours does.'
        : waits ? 'For links Margin opens: turn on the setting above first.'
        : 'A small window over the app you’re in, for spaces that use Safari. ⌘O moves its page into a space.',
      checked: s.quickWindows !== false,
      disabled: !inSafari || waits,
    }));
  }
  // Margin opening at sign-in (`features.openAtSignIn`; margin-core session/sign_in.rs): the OS's own registration, as
  // Margin reads it at each draw; one turned off in Windows' own Startup settings is said there, never overridden.
  if (f.openAtSignIn) {
    const turnedOff = s.openAtSignInTurnedOff === true;
    list.push(field({
      id: 'openAtSignIn', kind: 'toggle', label: 'Open Margin at sign-in',
      help: turnedOff
        ? 'Turned off in Windows Settings › Apps › Startup. Turn Margin on there to open it at sign-in again.'
        : 'It starts out of sight, so your browsers connect to it at once.',
      checked: s.openAtSignIn === true && !turnedOff,
      disabled: turnedOff,
    }));
  }
  list.push(field({ id: 'autoPeekPins', kind: 'toggle', label: 'Preview links from pinned tabs and favorites', help: 'A link to another site opens in a preview over the page.', checked: s.autoPeekPins !== false }));
  // Picture in picture (docs/PICTURE-IN-PICTURE.md): Margin.app's own window only (margin-core session/pip.rs reads it).
  if (f.pip) list.push(field({ id: 'autoPip', kind: 'toggle', label: 'Picture in picture when you leave a playing video', help: 'The video keeps playing in a small window.', checked: s.autoPip !== false }));
  if (f.newTabHint) list.push(field({ id: 'newTabHint', kind: 'toggle', label: 'Remind me when Safari’s new tabs don’t open Margin', help: 'In Safari › Settings › General, “New tabs open with” should be Margin.', checked: s.newTabHint !== false }));
  list.push(...airTrafficFields(ui.airTraffic ?? null, ui.undo?.rule ?? null));
  // Apps Margin.app opens in its window (`features.appDock`, the Mac's hosting engine: margin-core host/docked.rs): with
  // no Dock icon unless turned off; an app that goes full screen only with its icon keeps it.
  if (f.appDock) {
    list.push(field({
      id: 'hideAppsFromDock', kind: 'toggle', label: 'Hide the Dock icons of apps Margin opens',
      help: 'For apps Margin opens from now on. Some keep theirs, such as Music and Reminders.',
      checked: s.hideAppsFromDock !== false,
    }));
    // When Margin quits (Margin.app's ShellQuit.swift; the rules: margin-core session/quit.rs): what becomes of the apps it
    // opened, and whether ⌘Q asks first (its prompt lists the open apps, each to quit or keep open).
    const appsAtQuit = s.appsAtQuit === 'keep' ? 'keep' : 'quit';
    list.push(field({
      id: 'appsAtQuit', kind: 'choice', label: 'Apps Margin opened',
      help: 'Kept open, they move to your desktop. Apps you opened yourself always stay open.',
      value: appsAtQuit,
      options: [{ id: 'quit', label: 'Quit with Margin' }, { id: 'keep', label: 'Keep open' }].map((o) => ({ ...o, selected: o.id === appsAtQuit })),
    }));
    list.push(field({
      id: 'askBeforeQuit', kind: 'toggle', label: 'Ask before quitting with ⌘Q',
      help: 'It lists the open apps, so you can keep some. Quitting from the menu or the Dock doesn’t ask.',
      checked: s.askBeforeQuit !== false,
    }));
  }
  // The browser web pages open in, and what each browser needs (Margin.app on the Mac: `features.browserChoice`).
  if (f.browserChoice) list.push(...browserFields(s, status, ui.browser ?? null, !!f.privateWindows));
  if (f.importing) list.push(field({ id: 'importBrowser', kind: 'button', title: 'Bring things from another browser', label: 'Import…', help: 'Spaces, pinned tabs and bookmarks. Passwords stay where they are.' }));
  // The active theme's own settings: after Margin's, under their own heading, so they don't read as Margin's.
  list.push(...themeOwnFields(s, ui.theme ?? null));
  // Keyboard shortcuts: recorded by pressing them. Their defaults are the core's for this OS (`features.shortcuts`):
  // none drawn before it said them, and only the ones the OS has.
  return arranged([...list, ...shortcutFields(s, f, ui)], status);
}

function shortcutFields(s: any, f: any, ui: SettingsContext): SettingsField[] {
  const mac = macKeysFor(ui.os), list: SettingsField[] = [];
  if (!keyDefaultsOf(f.shortcuts)) return list;
  const keys = currentShortcuts(s, f.shortcuts);
  list.push(field({ id: 'shortcutsHelp', kind: 'info', label: mac ? SHORTCUT_HELP : SHORTCUT_HELP_WINDOWS }));
  for (const [id, label] of Object.entries(SHORTCUT_FIELDS)) {
    if (!Object.hasOwn(keys, id)) continue;
    const recording = ui.recording === id;
    list.push(field({ id, kind: 'shortcut', label, value: recording ? '' : shortcuts.format(keys[id]), recording, placeholder: recording ? 'Press keys…' : 'Off' }));
  }
  // (Ask's only where its switch is on: ui/brief-settings.ts.)
  const smart = smartState(s), asks = (!!f.ask || !!f.briefAi) && smart.on && smart.ask;
  const there = (id: string) => (id === 'askIntelligence' ? asks : id === 'editTheme' || id === 'themeChanges' ? !!f.themeChanges : id === 'toggleToolbar' ? !!f.pageToolbar : true);
  const appIds = Object.keys(APP_SHORTCUT_FIELDS).filter((id) => Object.hasOwn(keys, id) && there(id));
  for (const id of appIds) {
    const recording = ui.recording === id;
    const label = id === 'askIntelligence' && f.ask ? 'Ask' : (APP_SHORTCUT_FIELDS as Record<string, string>)[id];
    list.push(field({ id, kind: 'shortcut', label, value: recording ? '' : formatAppKey(id, keys[id]), recording, placeholder: recording ? (isDigitKey(id) ? 'Press keys with a digit…' : isArrowKey(id) ? 'Press keys with an arrow…' : 'Press keys…') : 'Off' }));
  }
  // (Put back at once, with a way back while this page is open: `ui.undo.shortcuts`, behaviors/settings.ts.)
  const shipped = currentShortcuts({}, f.shortcuts), undo = ui.undo?.shortcuts;
  list.push(field({
    id: 'resetShortcuts', kind: 'button', title: 'All shortcuts', label: undo ? 'Undo Reset' : 'Reset Shortcuts',
    status: undo ? 'They’re back to the ones Margin came with.' : 'Back to the ones Margin came with.',
    disabled: !undo && Object.keys(keys).every((id) => keys[id] === shipped[id]),
  }));
  return list;
}

/** Margin's own updates (ui/updates.ts): its version and how it stands, with the one thing to press, then the two choices. A
 *  copy that can't be updated where it is has nothing to choose. */
function updateRows(r: Row, s: any, mac: boolean): SettingsField[] {
  const v = updatesOf(s);
  if (!v) return [];
  const name = `Margin ${v.version}${v.nightly ? ', a nightly' : ''}`;
  if (r.id === 'updates') {
    const words = updateWords(v, { mac });
    if (!words.button) return [field({ id: r.id, kind: 'info', label: `${name}. ${words.text}`, find: r.find })];
    const row = field({ id: r.id, kind: 'button', title: name, label: words.button, help: words.text, status: words.text, error: !!words.error, disabled: !!words.waits, find: r.find });
    return words.by ? [row, field({ id: 'updateByHand', kind: 'button', label: 'Download It Yourself…', joined: true })] : [row];
  }
  if (r.id === 'news') return [field({ id: r.id, kind: 'button', title: r.name, label: builtNews() ? r.button! : 'Read Online…', help: `In Margin ${v.version}.`, find: r.find })];
  if (v.state === 'own' || v.state === 'place') return [];
  if (r.id === 'updateDownloads') return [field({ id: r.id, kind: 'toggle', label: r.name, help: v.byItself ? r.note : 'Margin still looks, and tells you when there’s a new one.', checked: v.byItself, find: r.find })];
  return [field({ id: r.id, kind: 'choice', label: r.name, help: channelHelp(v), value: v.channel, find: r.find,
    options: r.values!.map(([id, label]) => ({ id: String(id), label, selected: id === v.channel })) })];
}

/** What's new in this version, as a page of Settings: a line for each thing, then the whole notes online. */
export function newsPage(s: any): SettingsField[] {
  const news = builtNews(), v = updatesOf(s);
  return [...(news?.lines ?? []).map((label, i) => field({ id: `news:${i}`, kind: 'info', label })),
    field({ id: 'newsOnline', kind: 'button', title: 'All of it, with every fix', label: 'Read Online…', help: v?.nightly ? 'On GitHub, beside the nightly itself.' : 'On Margin’s website, margin.style.' })];
}

/** The app's settings. The browser extension still has per-profile themes and its own tab controls. */
function windowFields(s: any, f: any, ui: SettingsContext, keys: SettingsField[]): SettingsField[] {
  const mac = macKeysFor(ui.os), status = ui.status ?? {};
  const spaces = Array.isArray(ui.airTraffic?.spaces) ? ui.airTraffic.spaces : [];
  const rules = Array.isArray(ui.airTraffic?.rules) ? ui.airTraffic.rules.filter(r => r?.enabled !== false && typeof r?.pattern === 'string') : [];
  const facts = conditions(s, f, spaces, ui.browsers ?? []);
  const browser = f.browserChoice ? browserRows(s, spaces, ui.browser ?? null, ui.profileHelp, ui.moveFrom) : [];
  const result: SettingsField[] = [];
  const add = (row: SettingsField, page: Page, group = '') => {
    const said = status[row.id];
    result.push({ ...(said?.text ? field({ ...row, status: said.text, error: !!said.error }) : row), page, group });
  };
  const theme = ui.spaceTheme || s.theme;
  const title = ui.theme?.name || PACKAGE_THEME_NAMES[theme as keyof typeof PACKAGE_THEME_NAMES] || 'Theme';
  const ready = browser.find(b => b.id === BROWSER_CHOICE);
  const access = browser.find(b => b.id === BROWSER_FIX + 'margin:access');
  if (access && !s.browserSetup?.older) add(access, 'browsing');
  for (const r of ROWS) {
    const { id, kind, at, name } = r;
    if (at === 'brief' && !f.ask) continue; // (No Ask there: that page is the Brief's own, below.)
    if (r.feature && !f[r.feature] || !mac && ['trackpadTicks', 'autoPip', 'pageToolbar', 'blockGestures', 'swipeNavigation', 'pullToRefresh', 'newTabHint', 'hideAppsFromDock', 'appIcon'].includes(id)) continue;
    if (id === 'importBrowser' && !f.importing) continue;
    if (id === 'errorReports' && typeof s.errorReports !== 'boolean') continue; // (A Margin built on this computer sends none.)
    // (A press opens the pictures: ui/behaviors/app-icon.ts.)
    if (id === 'appIcon') { add(field({ id, kind: 'button', title: name, label: 'Change Icon…', help: `${appIconOf(s.appIcon).name}, in the Dock while Margin is open.` }), at); continue; }
    if (id === 'updates' || id === 'updateDownloads' || id === 'updateChannel' || id === 'news') {
      for (const row of updateRows(r, s, mac)) add(row, at, r.group);
      continue;
    }
    if (id === 'webBrowser' || id === 'privateBrowser') {
      const row = browser.find(b => b.id === id);
      if (row) {
        const combo = currentShortcuts(s, f.shortcuts).privateWindow;
        const help = id === 'privateBrowser' ? (combo ? shortcuts.format(combo) + '. ' : '') + (row.help || r.note) : row.help;
        add(field({ ...row, label: name, help }), at);
        if (id === PRIVATE_CHOICE) for (const extra of browser.filter(x => x.id.startsWith(PRIVATE_LOOK))) add(extra, at);
        if (id === BROWSER_CHOICE) for (const extra of browser.filter(x => x.id === 'cancelBrowser' || x.id === 'movedPins' || x.id.startsWith('moveSaved:'))) add(extra, at);
      }
      continue;
    }
    let help = r.note ?? '', disabled = false;
    let value = valueOf(id, s, r.comes);
    if (r.retired) {
      if (!ui.includeRetired && value === r.comes) continue;
      help = `Turn it ${r.comes ? 'on' : 'off'} to use Margin’s default. This row will disappear.`;
    }
    if (id === 'pageToolbar') value = ui.toolbar === true;
    if (id === 'themeStore') help = `${themeText(title, 40)}, in this space. Each space has its own.`;
    // (Why Margin draws Arcadia in place of the theme chosen, as it says when it does: app/shared/host/overlay.ts fallBack.)
    const why = id === 'themeStore' ? status.theme : undefined;
    if (id === 'sidebarSide' && ui.theme) {
      const sides = themeSides(ui.theme.layout);
      const own = ownChoice(s, wornId(ui.theme));
      if (sides.length < 2) {
        value = sides[0]; disabled = true;
        help = `${themeText(title, 40)} keeps it on the ${value}.`;
      } else if (own) help = `${themeText(title, 40)} has its own position in Theme Options, on the ${own}.`;
    }
    if (id === 'spaceTransition' && ui.reducedMotion) help = 'Your Mac asks for less motion, so it only blends.';
    if (id === 'nestTabs' && (s.nestWebTabs === false) !== (s.nestAppTabs === false)) help = s.nestWebTabs === false ? 'Only from apps.' : 'Only from websites.';
    if (id === 'neverSleepSites') {
      value = siteList(s.neverSleepSites ?? []).join('\n');
      const n = s.browserSetup?.itemWindows;
      help = (Number.isInteger(n) ? `Margin keeps the last ${n} pages open. ` : '') + 'These sites stay open too. One per line.';
    }
    if (id === 'defaultBrowser') {
      if (!mac) help = 'Choose Margin in Windows Settings › Default apps.';
      else if (typeof s.defaultBrowserPending === 'boolean') { help = 'Waiting for your answer to macOS…'; disabled = true; }
    }
    if (id === 'openAtSignIn' && s.openAtSignInTurnedOff) {
      value = false;
      help = mac ? 'Turned off in System Settings, under Login Items.' : 'Turned off in Windows Settings › Apps › Startup.';
      disabled = true;
    }
    if (id === 'spaceBrowser' && facts.manyPlaces) {
      const own = spaces.filter(x => x.ownBrowser), b = browserList(s.browserSetup).find(b => b.id === own[0]?.browser);
      const help = own.length === 1 && b ? own[0].name + ' opens in ' + (b.short || b.name) + '.' : own.length === 2 ? own.map(sp => sp.name).join(' and ') + ' have their own.'
        : own.length > 0 ? own.length + ' spaces have their own.' : 'Choose a space to change where its pages open.';
      const options = [{ id: '', label: 'Choose a Space…', selected: true }, ...spaces.map(sp => ({ id: sp.id, label: sp.name, selected: false }))];
      add(field({ id, kind: 'choice', label: name, help, options }), at);
      continue;
    }
    if (id === 'linkRulesOpen' && rules.length) {
      const sp = spaces.find(x => x.id === rules[0].spaceId);
      if (sp) help = `${themeText(rules[0].pattern, 40)} opens in ${themeText(sp.name, 28)}${rules.length > 1 ? ', and ' + (rules.length - 1) + ' more' : ''}.`;
    }
    if (id === 'searchWith') help = mac ? '“Same as Safari” uses the engine in Safari › Settings › Search for every space.' : 'Used in every space, whichever browser it opens in.';
    if (id === 'searchSuggestions') help = `What you type goes to ${S.SEARCH_WITH.find(e => e.id === s.searchWith)?.name || 'your search engine'}.`;
    if (id === 'keepHistory' && !mac) help = 'For 90 days, on this PC only.';
    const missing = r.when && !facts[r.when];
    if (missing) {
      help = id === 'quickWindows' && !facts.usesTabs ? 'Only for spaces that use Safari.' : r.otherwise!;
      disabled = true;
    }
    if (id === 'pullToRefresh' && s.blockGestures === false) { help = 'Turn on Margin’s trackpad gestures first.'; disabled = true; }
    const values = [...(r.values ?? [])];
    if (id === 'archiveAfterHours' && typeof value === 'number' && value >= 0 && !values.some(([n]) => n === value)) {
      values.push([value, hoursText(value)]);
      values.sort(([a], [b]) => (+a || Infinity) - (+b || Infinity));
    }
    if (values.length && !values.some(([key]) => key === value)) value = r.comes;
    const options = values.map(([key, text]) => ({ id: String(key), label: !mac && id === 'searchWith' && key === DEFAULT_BROWSER ? 'Automatic' : text, selected: key === value }));
    add(field({ id, kind, label: r.button || name, title: r.button ? name : '', help, disabled, inactive: !!missing,
      status: why?.text || (id === 'forgetPalette' ? help : ''), error: !!why?.error,
      placeholder: kind === 'list' ? 'mail.example.com' : '', options, value: String(value ?? ''), checked: value === true,
    }), at, r.retired ? 'From before' : r.group);
    if (id === 'openAtSignIn' && s.openAtSignInTurnedOff && mac) {
      add(field({ id: 'loginItems', kind: 'button', label: 'Open Login Items', joined: true }), at);
    }
  }
  if (ready) {
    const after = result.findLastIndex(x => x.page === 'browsing' && !x.group);
    result.splice(after + 1, 0, ...browser.filter(x => x !== access && x.id !== 'cancelBrowser' && x.id !== 'movedPins' && !x.id.startsWith('moveSaved:') && x.id !== BROWSER_CHOICE && x.id !== PRIVATE_CHOICE && !x.id.startsWith(PRIVATE_LOOK))
      .map(x => field({ ...x, page: 'browsing', group: 'Your browsers', status: status[x.id]?.text ?? '', error: !!status[x.id]?.error })));
  }
  for (const row of keys) {
    if (row.isGroup || row.id === 'shortcutsHelp') continue;
    const group = /Space|spaceDigits/.test(row.id) ? 'Spaces' : /Split|^pane/.test(row.id) ? 'Split view'
      : /Tab|togglePin|reopenArchived|itemDigits|copyUrl/.test(row.id) ? 'Tabs' : row.id === 'resetShortcuts' ? 'Reset' : 'Window';
    add(row, 'keyboard', group);
    if (ui.conflict?.id === row.id) add(field({ id: 'useShortcut', kind: 'button', joined: true, label: 'Use It Here', title: shortcuts.format(ui.conflict.combo) }), 'keyboard', group);
  }
  if (f.briefAi && !f.ask) for (const item of briefFields(f.briefAi, smartState(s), status, field, ui.briefPreview)) add(item, 'brief');
  return groupSettings(result, !!ui.includeInactive);
}

export function groupSettings(rows: SettingsField[], includeInactive: boolean) {
  const out: SettingsField[] = [];
  for (const page of PAGES) {
    const here = rows.filter(r => r.page === page.id && (!r.inactive || includeInactive));
    for (const group of new Set(here.map(r => r.group))) {
      const id = `heading:${page.id}:${group}`;
      if (group) out.push(field({ id, page: page.id, kind: 'group', label: group === 'Import' || group === 'Reset' ? '' : group }));
      out.push(...here.filter(r => r.group === group));
    }
  }
  return out;
}



// ---- Settings › Browsers (Margin.app on the Mac: decisions/2026-12-18-browser-settings.md) ---------------------------
// All Margin needs to work, on one page: a new person's first start opens it beside their space's card, and so does the
// menu bar's Set Up Margin… (decisions/2026-12-28-set-up-in-settings.md). First Margin's own permission while it's missing, then:
// The browser Margin opens web pages in (Safari, Chrome, Edge, Brave or Firefox), and what the one chosen still needs to
// work in Margin, as Margin.app read it (`settings.browserSetup`, never kept: app/engines/<engine>/mac/): one line when
// it's ready, else a numbered step for each thing missing, with a button that does it (`browser.fix`). The other browsers
// here get one line each. The needs are one table for every browser (BROWSER_NEEDS); a browser that doesn't have one
// (Safari: no host file, no toolbar setting Margin reads) leaves it out of what it says.

import { BROWSER_IDS, BROWSER_NEEDS, FIX_ACTIONS, accessStep, browserList, type BrowserFacts, type BrowserFix } from './browsers/steps.ts';
export { BROWSER_NEEDS, browserList, type BrowserFacts, type BrowserFix } from './browsers/steps.ts';
/** Margin's own permission to place other apps' windows (`browserSetup.access`): given, or where macOS keeps it. */
export const ACCESS_KINDS = ['on', 'accessibility', 'protection', 'off', 'some', 'again'] as const;
export type Access = typeof ACCESS_KINDS[number];
export const accessOf = (settings: any): Access | null => { const a = settings?.browserSetup?.access; return (ACCESS_KINDS as readonly unknown[]).includes(a) ? a : null; };
export const BROWSER_CHOICE = 'webBrowser';
/** The browser private windows open in (margin-core session/private.rs `private_browser`); nothing kept: as web pages. */
export const PRIVATE_CHOICE = 'privateBrowser';
const SAME_BROWSER = 'same';
export const BROWSER_GROUP = 'browserGroup:';
export const BROWSER_NEED = 'browserNeed:';
export const BROWSER_FIX = 'browserFix:';
/** Another browser's steps shown, the one pages open in left as it is: `browserSteps:<browser>`. */
export const BROWSER_STEPS = 'browserSteps:';
function browserText(text: string, b: BrowserFacts) {
  const name = themeText(b.name, 40) || b.id;
  return text.replaceAll('{name}', name).replaceAll('{short}', themeText(b.short ?? '', 20) || name);
}

/** Settings › Browsers' fields: the choice, the steps the chosen one still needs, and a line for each other one here;
 *  `shown`, another one whose steps were asked for (its line here, a page's card), with its steps in place of its line. */
function browserFields(s: any, status: SettingsStatus, shown: string | null, privateWindows: boolean): SettingsField[] {
  const browsers = browserList(s.browserSetup);
  if (!browsers.length) return [];
  const said = (s.browserSetup as { chosen?: unknown }).chosen;
  const chosen = browsers.find((b) => b.id === said) ?? browsers[0];
  const out: SettingsField[] = [];
  const access = accessOf(s);
  if (access && access !== 'on') {
    const id = `${BROWSER_FIX}margin:access`;
    const step = accessStep(access, s.browserSetup.accessName);
    out.push(field({ id, kind: 'button', title: step.title, label: step.button, status: status[id]?.text ?? step.how, error: !!status[id]?.error }));
  }
  const nameOf = (b: BrowserFacts) => themeText(b.name, 40) || b.id;
  // (Not connected is what comes of another one missing: said alone.)
  const missing = (b: BrowserFacts) => BROWSER_NEEDS.filter((n) => n.applies(b) && (n.id === 'installed' || b.installed) && !n.ok(b)).filter((n, _, all) => n.id !== 'linked' || all.length === 1);
  const needs = (b: BrowserFacts) => { const n = missing(b).length; return `${nameOf(b)} needs ${n === 1 ? 'one step' : `${n} steps`} first`; };
  // (Just chosen: done only once nothing is left to do for it.)
  const picked = browsers.find((b) => b.id === status[BROWSER_CHOICE]?.browser);
  const word = !picked ? status[BROWSER_CHOICE]?.text ?? ''
    : missing(picked).length ? `${needs(picked)}, below.`
    : access && access !== 'on' ? 'One thing is left: let Margin show your apps and pages, above.'
    : 'Done: new tabs in every space open in it. Tabs you already have stay in theirs.';
  out.push(field({
    id: BROWSER_CHOICE, kind: 'choice', label: 'Open web pages in',
    help: 'New tabs in every space open in this browser. Tabs you already have stay in theirs.',
    value: chosen.id,
    options: browsers.map((b) => ({ id: b.id, label: b.installed ? nameOf(b) : `${nameOf(b)} (not installed)`, selected: b.id === chosen.id, disabled: !b.installed })),
    status: word, error: !!status[BROWSER_CHOICE]?.error,
  }));
  if (privateWindows) {
    // (The ones that are set up; and the one chosen, whatever became of it since: never another in its place.)
    const kept = browsers.find((b) => b.id === s[PRIVATE_CHOICE]);
    const offered = browsers.filter((b) => b.id === kept?.id || !missing(b).length);
    out.push(field({
      id: PRIVATE_CHOICE, kind: 'choice', label: 'Open private windows in',
      help: 'Private windows open inside Margin. Margin keeps nothing of them.',
      value: kept?.id ?? SAME_BROWSER,
      options: [{ id: SAME_BROWSER, label: 'Same as web pages', selected: !kept }, ...offered.map((b) => ({ id: b.id, label: missing(b).length ? `${nameOf(b)} (needs one step)` : nameOf(b), selected: b.id === kept?.id }))],
      status: status[PRIVATE_CHOICE]?.text ?? '', error: !!status[PRIVATE_CHOICE]?.error,
    }));
    out.push(...privateLook(s, kept ?? chosen));
  }
  const ready = (b: BrowserFacts) => field({ id: `${BROWSER_NEED}${b.id}:ready`, kind: 'info', label: `${nameOf(b)} is ready.${b === chosen && b.running === false ? ' It opens with your first page.' : ''}`, isReady: true });
  const stepsOf = (b: BrowserFacts) => {
    const steps = missing(b);
    if (!steps.length) return void out.push(ready(b));
    for (const [i, n] of steps.entries()) {
      const title = `${steps.length > 1 ? `${i + 1}. ` : ''}${browserText(n.step(b), b)}`, how = browserText(n.how(b), b);
      if (n.fix) {
        const id = `${BROWSER_FIX}${b.id}:${n.fix.action}`;
        out.push(field({ id, kind: 'button', title, label: browserText(n.fix.label, b), status: status[id]?.text ?? how, error: !!status[id]?.error }));
      } else out.push(field({ id: `${BROWSER_NEED}${b.id}:${n.id}`, kind: 'info', label: `${title}. ${how}` }));
    }
  };
  const heading = (b: BrowserFacts) => out.push(field({ id: `${BROWSER_GROUP}${b.id}`, kind: 'group', label: `To use ${nameOf(b)}` }));
  // (The one asked for first: it's what the page was opened for.)
  const asked = browsers.find((b) => b.id === shown && b.id !== chosen.id) ?? null;
  if (asked) { heading(asked); stepsOf(asked); }
  if (asked || missing(chosen).length) heading(chosen);
  stepsOf(chosen);
  // (One not installed: the choice above says so.)
  const others = browsers.filter((b) => b.id !== chosen.id && b !== asked && b.installed && BROWSER_NEEDS.some((n) => n.id !== 'installed' && n.applies(b)));
  if (others.length) {
    out.push(field({ id: `${BROWSER_GROUP}others`, kind: 'group', label: 'Other browsers' }));
    for (const b of others) out.push(missing(b).length ? field({ id: `${BROWSER_STEPS}${b.id}`, kind: 'button', title: `${needs(b)}.`, label: missing(b).length === 1 ? 'Show the Step' : 'Show the Steps' }) : ready(b));
  }
  return out;
}

/** The browser whose steps a button shows (`browserSteps:<browser>`); null: not one. */
export function browserStepsOf(id: string): string | null {
  const browser = id.startsWith(BROWSER_STEPS) ? id.slice(BROWSER_STEPS.length) : '';
  return BROWSER_IDS.test(browser) ? browser : null;
}

/** A Browser button's browser and what it does (`browserFix:<browser>:<action>`); null: not one. */
export function browserFixOf(id: string): { browser: string, action: BrowserFix } | null {
  if (!id.startsWith(BROWSER_FIX)) return null;
  const [browser, action] = id.slice(BROWSER_FIX.length).split(':');
  return BROWSER_IDS.test(browser ?? '') && (FIX_ACTIONS as readonly string[]).includes(action ?? '') ? { browser, action: action as BrowserFix } : null;
}

// Settings › Tabs, "Use less memory" (Margin.app on the Mac): see settingsFields.
function saveMemoryField(s: any): SettingsField {
  const now = s.pageJIT;
  const label = 'Use less memory for Margin’s own pages';
  if (now === 'unavailable' || now === 'failed') {
    return field({
      id: 'saveMemory', kind: 'toggle', label, checked: false, disabled: true,
      help: now === 'failed'
        ? 'Off for now: Margin’s pages stopped with it on this version of macOS. Margin tries again after macOS is updated.'
        : 'Not available on this version of macOS.',
    });
  }
  const on = s.saveMemory !== false;
  const waits = on ? now === 'on' : now === 'off';
  return field({
    id: 'saveMemory', kind: 'toggle', label, checked: on,
    help: `About half as much for the sidebar, Settings and the Library, which change a little slower. ${waits ? 'This change applies the next time Margin opens.' : 'Applies the next time Margin opens.'}`,
  });
}

// ---- the Settings tab's categories (Margin.app's margin://settings, the new-tab page's #settings) ----------

/**
 * Settings as its own page, as macOS's System Settings: a sidebar of categories, the chosen one's fields beside it
 * (decided 2026-11-20). Every field is in one; a theme that draws the categories (it reads `settingsTab`)
 * gets the chosen one's fields only, any other theme the whole form.
 */
export const SETTINGS_CATEGORIES = Object.freeze(PAGES);
export type SettingsCategory = typeof SETTINGS_CATEGORIES[number]['id'];
export { SETTINGS_CATEGORY_IDS } from './actions.ts'; // (the same ids, in this order: tests/settings-form.test.ts)
export const DEFAULT_CATEGORY: SettingsCategory = 'appearance';

// Where each field is: its category, the heading it's under and its place there, what a person changes most first. A
// heading shows only over fields that are here (`arranged`). `fields`: ids; a pattern takes a run of rows that keep
// their own order, their own headings with them (a group with no `label` of its own). The first group of a category
// may have no heading: the page's title is it.
const AIR_TRAFFIC_GROUP = 'linkRules';
const AIR_TRAFFIC_NONE = 'linkRulesNone';
const AIR_TRAFFIC_TOGGLE = 'linkRule:';
const AIR_TRAFFIC_REMOVE = 'removeLinkRule:';
const AIR_TRAFFIC_UNDO = 'undoLinkRule';
type Placed = { id: string, label: string, fields: readonly (string | RegExp)[] };
const SETTINGS_GROUPS: Readonly<Record<SettingsCategory, readonly Placed[]>> = Object.freeze({
  appearance: [
    { id: 'look', label: '', fields: ['theme', 'themeStore', 'themeEdit', 'sidebarSide', 'frameWhenHidden'] },
    { id: 'motionGroup', label: 'Motion and feel', fields: ['spaceTransition', 'previewTransition', 'swipeFeedback', 'pickerFeedback', 'instantHighlights'] },
    { id: 'ownSettings', label: '', fields: [/^(themeSettings$|sidebarSideOf:|themeSetting:)/] },
    { id: 'themesGroup', label: 'Your themes', fields: ['themeImport', 'themeImportAbout', 'themeLink', 'themeLinkAbout', /^(userTheme|unlinkTheme|themeShare|removeTheme):/] },
  ],
  tabs: [
    { id: 'tabsLife', label: '', fields: ['archiveAfterHours', 'favoritesScope', 'nestWebTabs', 'nestAppTabs'] },
    { id: 'memoryGroup', label: 'Memory', fields: ['saveMemory', 'neverSleepSites', 'wakeAll'] },
  ],
  browsing: [
    { id: 'browsers', label: '', fields: [`${BROWSER_FIX}margin:access`, BROWSER_CHOICE, PRIVATE_CHOICE, new RegExp(`^${PRIVATE_LOOK}`), 'importBrowser', new RegExp(`^(${BROWSER_GROUP}|${BROWSER_NEED}|${BROWSER_FIX}|${BROWSER_STEPS})`)] },
    { id: 'linksGroup', label: 'Links', fields: ['defaultBrowser', 'quickWindows', 'autoPeekPins', 'newTabHint'] },
    { id: AIR_TRAFFIC_GROUP, label: 'Link Rules', fields: [AIR_TRAFFIC_NONE, new RegExp(`^(${AIR_TRAFFIC_TOGGLE}|${AIR_TRAFFIC_REMOVE}|${AIR_TRAFFIC_UNDO}$)`)] },
    { id: 'searchGroup', label: 'Search', fields: ['engine', 'searchWith', 'searchSuggestions', 'forgetPalette'] },
    { id: 'historyGroup', label: 'History', fields: ['keepHistory', 'clearHistory'] },
    { id: 'trackpadGroup', label: 'Trackpad', fields: ['blockGestures', 'swipeNavigation', 'pullToRefresh'] },
    { id: 'videoGroup', label: 'Video', fields: ['autoPip'] },
    { id: 'startGroup', label: 'Startup', fields: ['openAtSignIn'] },
  ],
  keyboard: [
    { id: 'shortcuts', label: '', fields: ['shortcutsHelp', ...Object.keys(SHORTCUT_FIELDS)] },
    { id: 'appShortcuts', label: 'Tabs, spaces, split views and more', fields: [...Object.keys(APP_SHORTCUT_FIELDS), 'resetShortcuts'] },
  ],
  apps: [
    { id: 'dockGroup', label: '', fields: ['hideAppsFromDock'] },
    { id: 'quitGroup', label: 'When Margin quits', fields: ['appsAtQuit', 'askBeforeQuit'] },
  ],
  brief: [{ id: 'smart', label: '', fields: [] }], // (every one of ui/brief-settings.ts's: `isBriefField`)
});
/** A category's own heading, over the whole form's fields that have none (a theme that draws no categories). */
const SECTION = 'section:';

/** Where a field is: its category, group and place in it; one not listed, last in Appearance. */
function placeOf(id: string): { category: SettingsCategory, group: number, at: number } {
  for (const { id: category } of SETTINGS_CATEGORIES) {
    for (const [group, g] of SETTINGS_GROUPS[category].entries()) {
      const at = category === 'brief' ? (isBriefField(id) ? 0 : -1) : g.fields.findIndex((x) => (typeof x === 'string' ? x === id : x.test(id)));
      if (at >= 0 || (g.id === id && g.label)) return { category, group, at };
    }
  }
  return { category: DEFAULT_CATEGORY, group: SETTINGS_GROUPS[DEFAULT_CATEGORY].length, at: 0 };
}

/** The category a field is in (one of SETTINGS_CATEGORIES'): Appearance for the themes' fields and any field not listed. */
export function categoryOf(id: string): SettingsCategory {
  const section = id.startsWith(SECTION) && SETTINGS_CATEGORIES.find((c) => c.id === id.slice(SECTION.length));
  return section ? section.id : placeOf(id).category;
}

/** The form's fields in their places, under their headings; a word said of a field (`status`, by its id) on it. */
function arranged(list: SettingsField[], status: Record<string, { text: string, error?: boolean } | undefined>): SettingsField[] {
  const out: SettingsField[] = [];
  const rows = list.map((f) => ({ f, ...placeOf(f.id) }));
  for (const c of SETTINGS_CATEGORIES) {
    const here = rows.filter((r) => r.category === c.id).sort((a, b) => a.group - b.group || a.at - b.at);
    let group = -1;
    for (const r of here) {
      const head = r.group === group ? null : SETTINGS_GROUPS[c.id][r.group];
      if (head?.label) out.push(field({ id: head.id, kind: 'group', label: head.label }));
      else if (group === -1 && !r.f.isGroup) out.push(field({ id: `${SECTION}${c.id}`, kind: 'group', label: c.label }));
      group = r.group;
      const said = r.f.hasStatus ? null : status[r.f.id];
      out.push(said?.text ? field({ ...r.f, status: said.text, error: !!said.error }) : r.f);
    }
  }
  return out;
}

/** The fields as cards: a group for each heading, the first ones of a category before any. */
export function groupsOf(fields: SettingsField[]): SettingsGroup[] {
  const out: SettingsGroup[] = [];
  for (const f of fields) {
    if (f.isGroup || !out.length) out.push({ id: f.isGroup ? f.id : 'first', label: f.isGroup ? f.label : '', hasLabel: f.isGroup && !!f.label, fields: [], hasFields: false });
    if (f.isGroup) continue;
    out[out.length - 1].fields.push(f);
    out[out.length - 1].hasFields = true;
  }
  return out;
}

// ---- looking for a setting (the Settings page's search field) ----------------------------------------------
// What else people call a setting, over its own words, its heading's and its category's.
// (The Theme row's: what's in the theme store's options and in a space's own menu too, since its line says where they are.)
const THEME_WORDS = 'look design skin style dark light mode color colour font text size bigger smaller zoom corners rounded round accent highlight width row height spacing density compact background gradient picture wallpaper photo image';
const OTHER_WORDS: Record<string, string> = {
  theme: THEME_WORDS, themeStore: THEME_WORDS,
  sidebarSide: 'left right side panel', frameWhenHidden: 'border margin edge',
  spaceTransition: 'animation effect motion', swipeFeedback: 'haptic vibration trackpad buzz', pickerFeedback: 'haptic sound click vibration noise', instantHighlights: 'animation hover motion speed',
  archiveAfterHours: 'close old auto automatically hours days disappear vanished missing gone', favoritesScope: 'favorite profile pins different work', nestWebTabs: 'tree children indent', nestAppTabs: 'tree children indent',
  neverSleepSites: 'memory sleep suspend discard ram', saveMemory: 'ram performance speed', wakeAll: 'sleep',
  defaultBrowser: 'default browser mail messages', quickWindows: 'little small mail messages', autoPeekPins: 'peek card', newTabHint: 'homepage home page',
  engine: 'search engine google duckduckgo bing', searchWith: 'search engine google duckduckgo bing ecosia yahoo brave default', searchSuggestions: 'autocomplete privacy palette typing send google', forgetPalette: 'privacy delete palette reset',
  keepHistory: 'privacy remember browsing sites visited', clearHistory: 'privacy delete erase wipe forget', blockGestures: 'pinch bounce swipe', pullToRefresh: 'refresh', autoPip: 'pip',
  openAtSignIn: 'login start boot launch startup', hideAppsFromDock: 'icon', askBeforeQuit: 'close exit warn confirmation', appsAtQuit: 'close exit',
  [BROWSER_CHOICE]: 'safari chrome edge brave firefox default', [PRIVATE_CHOICE]: 'private incognito inprivate secret', resetShortcuts: 'keys hotkeys restore defaults',
  smartIntelligence: 'ai', smartAsk: 'ai disable',
};
// Settings and Ask share the other words for each row and these common pairs.
export const SAME_WORDS = [
  ['sound', 'noise'], ['shortcut', 'hotkey'], ['website', 'site'], ['address', 'url'],
  ['color', 'colour'], ['bigger', 'larger'], ['night', 'dark'], ['folder', 'folders'],
];
export function settingWords(id: string): string[] {
  const words = [...(rowById.get(id)?.find?.split(' ') ?? []), ...(OTHER_WORDS[id]?.split(' ') ?? [])];
  return [...new Set([...words, ...SAME_WORDS.filter((g) => g.some((w) => words.includes(w))).flat()])];
}
const plainWords = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');

/** The fields with every word of `query` (each the start of one of theirs), in `categories`' order, under where they are:
 *  by what a setting is called; only if none is, by what it says it does and where it is. */
export function searchFields(fields: SettingsField[], query: string, categories: readonly { id: SettingsCategory, label: string }[]): SettingsField[] {
  const asked = plainWords(query).split(/\s+/).filter(Boolean);
  if (!asked.length) return [];
  const has = (words: string[]) => {
    const text = ` ${plainWords(words.join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ')}`;
    return asked.every((w) => text.includes(` ${w}`));
  };
  const named = (f: SettingsField) => [f.label, f.title, ...f.options.map((o) => o.label), ...settingWords(f.id), f.isShortcut ? 'keyboard shortcut keys hotkey' : ''];
  const look = (more: (c: string, g: string, f: SettingsField) => string[]) => categories.flatMap((c) => groupsOf(fieldsIn(fields, c.id)).flatMap((g) => {
    // (A row and those that belong to it are found together.)
    const rows: SettingsField[][] = [];
    for (const f of g.fields) if (f.joined && rows.length) rows[rows.length - 1].push(f); else rows.push([f]);
    const found = rows.filter((row) => has(row.flatMap((f) => [...named(f), ...more(c.label, g.label, f)]))).flat();
    return found.length ? [field({ id: `found:${c.id}:${g.id}`, kind: 'group', label: g.label ? `${c.label} › ${g.label}` : c.label }), ...found] : [];
  }));
  const byName = look(() => []);
  return byName.length ? byName : look((c, g, f) => [c, g, f.help, f.isButton ? f.status : '']);
}

// ---- Link Rules (state.airTraffic, its stored name: shared/air-traffic.ts) ---------------------------------
// Each rule: a toggle (on routes the links it matches to its space; off, kept but not used) and Remove. Made in a
// tab's menu ("Always Open <site> in This Space"), which also removes the one routing that tab's address.
const RULE_ID = /^[A-Za-z0-9_:-]{1,64}$/;

function airTrafficFields(given: { rules?: unknown, spaces?: unknown } | null, removed: RemovedRule | null) {
  if (!given) return [];
  const spaces = Array.isArray(given.spaces) ? given.spaces : [];
  const rules = (Array.isArray(given.rules) ? given.rules : [])
    .filter((r) => r && typeof r.id === 'string' && RULE_ID.test(r.id) && typeof r.pattern === 'string')
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)).slice(0, 100);
  const out: SettingsField[] = [];
  for (const r of rules) {
    const sp = spaces.find((x: any) => x?.id === r.spaceId);
    const where = sp ? `${themeText(sp.emoji, 8)} ${themeText(sp.name, 40)}`.trim() : 'a space that’s gone';
    const pattern = themeText(r.pattern, 200);
    out.push(field({ id: `${AIR_TRAFFIC_TOGGLE}${r.id}`, kind: 'toggle', label: `Open ${pattern} in ${where}`, checked: r.enabled !== false }));
    out.push(field({ id: `${AIR_TRAFFIC_REMOVE}${r.id}`, kind: 'button', label: `Remove rule for ${pattern}`, joined: true }));
  }
  // The one just removed, with a way back, where it was.
  if (removed) out.splice(Math.min(removed.at, rules.length) * 2, 0, field({ id: AIR_TRAFFIC_UNDO, kind: 'button', title: `Removed the rule for ${themeText(removed.pattern, 200)}`, label: 'Undo' }));
  if (!out.length) out.push(field({ id: AIR_TRAFFIC_NONE, kind: 'info', label: 'No rules yet. To open a site’s links in one space, right-click one of its tabs and choose “Always Open … in This Space”.' }));
  return out;
}

/** A category asked for (the UI's `settingsCategory`), else the first. */
export const categoryNamed = (id: unknown): SettingsCategory => id === 'browser' ? 'browsing' : (typeof id === 'string' && SETTINGS_CATEGORY_IDS.includes(id) ? id as SettingsCategory : DEFAULT_CATEGORY);

/** One category's fields, in the form's order, without the category's own heading: the page's title says it. */
export function fieldsIn(fields: SettingsField[], category: SettingsCategory | 'browser'): SettingsField[] {
  const at = categoryNamed(category);
  return fields.filter((f) => !f.id.startsWith(SECTION) && (f.page ?? categoryOf(f.id)) === at);
}

// ---- taking a change back ------------------------------------------------------
// A rule removed and the shortcuts reset are done at once, with a way back while this page is open (`ui.settingsUndo`,
// behaviors/settings.ts), as Margin does with anything it can put back.
export type RemovedRule = { pattern: string, spaceId: string, enabled: boolean, at: number };
export type SettingsUndo = {
  /** The shortcuts as they were saved: null, one that wasn't. */
  shortcuts?: { sidebarShortcut: unknown, shortcuts: unknown, appKeys: unknown },
  rule?: RemovedRule,
};

/** What a button about to be pressed takes away, to keep for Undo; null: nothing it can put back. */
export function undoOf(id: string, settings: any, rules: unknown): SettingsUndo | null {
  if (id === 'resetShortcuts') return { shortcuts: { sidebarShortcut: settings?.sidebarShortcut ?? null, shortcuts: settings?.shortcuts ?? null, appKeys: settings?.appKeys ?? null } };
  if (!id.startsWith(AIR_TRAFFIC_REMOVE)) return null;
  const list = (Array.isArray(rules) ? [...rules] : []).sort((a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0));
  const at = list.findIndex((r) => r?.id === id.slice(AIR_TRAFFIC_REMOVE.length)), r = list[at];
  return r && typeof r.pattern === 'string' && typeof r.spaceId === 'string' ? { rule: { pattern: r.pattern, spaceId: r.spaceId, enabled: r.enabled !== false, at } } : null;
}

// ---- themes: imported ones, and the active theme's own settings ---------------

// A theme's own words (its name, author, a setting's label) inside Margin's
// form: capped, and with no characters that reorder or hide text.
const INVISIBLE = /[\u0000-\u001f\u007f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const themeText = (text: unknown, max: number) => { const t = String(text ?? '').replace(INVISIBLE, '').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

const amount = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
/** Margin.app's index of imported themes, as Settings shows it. */
export function userThemeList(list: unknown) {
  return (Array.isArray(list) ? list : []).filter((e) => e && typeof e.id === 'string' && USER_THEME_ID.test(e.id) && !PACKAGE_THEMES.includes(e.id)).slice(0, 50)
    .map((e) => ({ id: e.id, name: themeText(e.name, 40), version: themeText(e.version, 16), author: themeText(e.author, 40), linked: e.linked === true, store: !!e.store && typeof e.store === 'object',
      // (What it says of itself, and Margin of it: the theme store's page. One Margin has no word on: null.)
      tagline: themeText(e.tagline, 60), description: typeof e.description === 'string' ? themeText(e.description, 280) : null, licence: typeof e.licence === 'string' ? themeText(e.licence, 200) : null,
      sides: SIDES.filter((s) => Array.isArray(e.sides) && e.sides.includes(s)), bytes: amount(e.bytes), savedAt: amount(e.savedAt) }));
}

const SETTING_PREFIX = 'themeSetting:';
// A theme's own sidebar side (themeSideField): `sidebarSideOf:<theme id>`, the value `all` following the one for every
// theme.
const SIDE_OF_PREFIX = 'sidebarSideOf:';
const SIDE_ALL = 'all';
export const REMOVE_PREFIX = 'removeTheme:';
/** Unlink “Name” (a theme loaded unpacked: its folder followed no more). */
export const UNLINK_PREFIX = 'unlinkTheme:';

/**
 * Import Theme… and Load Unpacked… (Margin.app only: `features.importThemes`) and each imported theme with Remove (a
 * linked one, loaded unpacked, with Unlink too), under the theme choice.
 */
function importFields(f: Record<string, any>, status: Record<string, { text: string; error?: boolean; } | undefined>, imported: { id: any; name: string; version: string; author: string; linked?: boolean; store?: boolean; }[]) {
  const out: SettingsField[] = [];
  if (!f.importThemes) return out;
  // What each one does, under its button as a line of its own (every theme draws an info line; a button's status is
  // replaced by what happened): a copy taken once, or a folder followed while a theme is made.
  out.push(field({ id: 'themeImport', kind: 'button', label: 'Import Theme…', status: status.themeImport?.text ?? '', error: !!status.themeImport?.error }));
  out.push(field({ id: 'themeImportAbout', kind: 'info', label: 'Adds a copy of a theme, from a .margintheme file or a folder, to use as it is. Later changes to the original don’t reach the copy: import it again to update it.' }));
  out.push(field({ id: 'themeLink', kind: 'button', label: 'Load Unpacked…', status: status.themeLink?.text ?? '', error: !!status.themeLink?.error }));
  out.push(field({ id: 'themeLinkAbout', kind: 'info', label: 'For making or editing a theme: links its folder instead of copying it. Each time you save a file in it, Margin checks the theme and draws it again. Unlink stops following the folder.' }));
  const rows = storeRows(f.themeStore);
  for (const t of imported) {
    // Where it came from: the theme store (an update said when its list has one), a folder followed, or a copy.
    const newer = t.store ? rows.find((r) => r.id === t.id && r.state === 'update') : null;
    const source = t.store ? ` · from the theme store${newer ? `, ${newer.version} is in Themes` : ''}` : t.linked ? ' · linked to its folder' : ' · a copy';
    out.push(field({ id: `userTheme:${t.id}`, kind: 'info', label: `“${t.name || t.id}” ${t.version}${t.author ? ` · by ${t.author}` : ''}${source}` }));
    if (t.linked) out.push(field({ id: `${UNLINK_PREFIX}${t.id}`, kind: 'button', label: `Unlink “${t.name || t.id}”` }));
    // One of the person's own (a copy or linked: never one from the store) can be shared to the store.
    if (f.themeStore && !t.store) out.push(field({ id: `${THEME_SHARE}${t.id}`, kind: 'button', label: `Share “${t.name || t.id}”…`, status: status[`${THEME_SHARE}${t.id}`]?.text ?? '', error: !!status[`${THEME_SHARE}${t.id}`]?.error }));
    out.push(field({ id: `${REMOVE_PREFIX}${t.id}`, kind: 'button', label: `Remove “${t.name || t.id}”` }));
  }
  return out;
}

// ---- the theme store (docs/THEME-STORE.md) ----------------------------------------------------------------
// Other people's themes, as Margin.app says them (it checked the list's signature and says what each is to this
// install: `features.themeStore`, `{ state, rows, message }`), and the words for what's done with one. Drawn by
// ui/theme-store/; every word is Margin's, a theme's name, author and description the store's, cleaned.
export const STORE_TRY = 'storeTry:';
export const STORE_REPORT = 'storeReport:';
export const THEME_SHARE = 'themeShare:';
/** A theme that's here saved as a file: `themeExport:<id>`. */
export const THEME_EXPORT = 'themeExport:';
const STORE_MAX = 200;
const STORE_STATES = ['install', 'installed', 'update', 'yours'];

/** The store's rows as Margin.app sent them, each checked and its texts cleaned. */
export function storeRows(store: unknown) {
  const rows = (store as { rows?: unknown } | null)?.rows;
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string' && USER_THEME_ID.test(r.id) && !PACKAGE_THEMES.includes(r.id) && STORE_STATES.includes(r.state)).slice(0, STORE_MAX)
    .map((r) => ({
      id: r.id as string, name: themeText(r.name, 60) || r.id, version: themeText(r.version, 16), author: themeText(r.author, 40), authorKey: /^[0-9a-f]{8}$/.test(r.authorKey) ? r.authorKey as string : '',
      description: themeText(r.description, 280), state: r.state as string, installedVersion: themeText(r.installedVersion, 16), size: amount(r.size), updated: amount(r.updated),
    }));
}

/** The reasons a report gives, as the store takes them (cloud/themes/src/store.ts REPORT_REASONS). */
export const REPORT_REASONS = Object.freeze([
  { id: 'broken', label: 'It’s broken' },
  { id: 'offensive', label: 'It’s offensive' },
  { id: 'impersonation', label: 'It pretends to be another' },
  { id: 'copied', label: 'It’s copied' },
]);

/** Report “Name”… and Share “Name”… ask first, in Margin's prompt: why, or whether. */
export function storePrompt(fieldId: string, features: Record<string, any>) {
  if (fieldId.startsWith(STORE_REPORT)) {
    const id = fieldId.slice(STORE_REPORT.length);
    const r = storeRows(features?.themeStore).find((x) => x.id === id);
    if (!r) return null;
    return {
      id: `report-theme:${id}`,
      title: `Report “${r.name}”`,
      text: 'What’s wrong with it? Reports from three different places hide a theme until it’s reviewed.',
      actions: [...REPORT_REASONS.map((x) => ({ id: x.id, label: x.label })), { id: 'cancel', label: 'Cancel' }],
    };
  }
  if (fieldId.startsWith(THEME_SHARE)) {
    const id = fieldId.slice(THEME_SHARE.length);
    const t = userThemeList(features?.userThemes).find((e) => e.id === id && !e.store);
    if (!t) return null;
    return {
      id: `share-theme:${id}`,
      title: `Share “${t.name || t.id}”`,
      text: `Margin uploads it to the theme store as it is now, with its author${t.author ? `, “${t.author}”,` : ''} from its theme.json and an anonymous key of this Mac’s. It’s reviewed before others can find it.`,
      actions: [{ id: 'share', label: 'Share', primary: true }, { id: 'cancel', label: 'Cancel' }],
    };
  }
  return null;
}

/** A line a theme store answer may go to: a store theme's Try or Report, one of the person's Share, one saved as a file;
 *  Import's and Load Unpacked's, their picker closed with nothing chosen (their other answers: `themeFile`). */
export const storeKey = (key: unknown): key is string => typeof key === 'string' && /^(themeImport|themeLink|(storeTry|storeReport|themeShare|themeExport):[a-z0-9][a-z0-9-]{0,40})$/.test(key);

/** What a theme store request came to, in Margin's words: the store's own on a refusal (capped by the app). */
export function storeWords(msg: { key?: string, ok?: boolean, message?: unknown, data?: any }): { text: string, error: boolean } {
  const theirs = typeof msg.message === 'string' && msg.message.trim() ? msg.message.slice(0, 300) : null;
  if (String(msg.key).startsWith(THEME_EXPORT)) return msg.ok ? { text: msg.data?.saved === true ? 'Saved. Import Theme… reads that file back.' : '', error: false } : { text: theirs ?? 'Margin couldn’t save a copy.', error: true };
  if (!msg.ok) return { text: theirs ?? 'The theme store didn’t answer: try again later.', error: true };
  const d = msg.data && typeof msg.data === 'object' ? msg.data : {};
  if (String(msg.key).startsWith('storeReport:')) return { text: d.again ? 'You reported it already.' : 'Reported. Thank you: the store’s review looks at it.', error: false };
  if (String(msg.key).startsWith('themeShare:')) {
    const version = typeof d.version === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(d.version) ? ` ${d.version}` : '';
    if (d.status === 'published') return { text: `Shared${version}: others can find it in Themes now.`, error: false };
    if (d.status === 'rejected') return { text: `This version${version} was shared before, and review didn’t take it: raise its version in its theme.json to share it again.`, error: true };
    return { text: `Shared${version}: it’s waiting for review before others can find it.`, error: false };
  }
  return { text: '', error: false };
}

/** The active theme's own settings (`theme`: the runtime's loaded theme: id, name, its theme.json settings), under "Settings of “Name”". */
function themeOwnFields(s: Record<string, any>, theme: { id: string; worn?: string; name: string; settings: Record<string, any>; layout?: Record<string, any> } | null) {
  const out: SettingsField[] = [];
  // (Not the sidebar's width: its edge sets it, dragged (ui/behaviors/resize.ts), and Settings has no field for it:
  // 2026-12-10. A theme with no other setting: no group.)
  const specs = theme?.settings && typeof theme.settings === 'object' ? Object.entries(theme.settings).filter(([key]) => key !== SIDEBAR_WIDTH) : [];
  const side = theme ? themeSideField(s, theme) : null;
  if (!theme || (!specs.length && !side)) return out;
  out.push(field({ id: 'themeSettings', kind: 'group', label: `Settings of “${themeText(theme.name, 40) || theme.id}”` }));
  if (side) out.push(side);
  // (Its own as saved, Margin's one sidebar width over them: theme-schema.ts themeOwnSettings.)
  const saved = themeOwnSettings(s, theme, wornId(theme)) ?? {};
  for (const [key, spec] of specs.slice(0, 32)) {
    const value = Object.hasOwn(saved, key) && settingValueOk(spec, saved[key]) ? saved[key] : spec.default;
    const base = { id: `${SETTING_PREFIX}${key}`, label: themeText(spec.label, 40) || key, fromTheme: true };
    switch (spec.type) {
      case 'toggle': out.push(field({ ...base, kind: 'toggle', checked: value === true })); break;
      case 'number': out.push(field({ ...base, kind: 'number', value: String(value), min: spec.min ?? null, max: spec.max ?? null, step: spec.step ? String(spec.step) : 'any' })); break;
      case 'length': {
        const m = /^(-?\d+(?:\.\d+)?)([a-z%]*)$/.exec(String(value));
        out.push(field({ ...base, kind: 'number', value: m ? m[1] : '', min: spec.min ?? null, max: spec.max ?? null, step: spec.step ? String(spec.step) : 'any' }));
        break;
      }
      case 'choice': out.push(field({ ...base, kind: 'choice', value: String(value), options: (spec.choices ?? []).map((c: unknown) => ({ id: String(c), label: themeText(c, 40), selected: String(c) === String(value) })) })); break;
      case 'color': out.push(field({ ...base, kind: 'color', value: String(value) })); break;
      default: break;
    }
  }
  return out;
}

/** The theme's own sidebar side, over the one for every theme (Margin's, not the theme's: `settings.sidebarSides`, by
 *  its id): only for a theme that draws both sides. */
function themeSideField(s: Record<string, any>, theme: { id: string; worn?: string; name: string; layout?: Record<string, any> }) {
  if (themeSides(theme.layout as any).length < 2) return null;
  const all = s.sidebarSide === 'right' ? 'right' : 'left';
  const labels: Record<string, string> = { [SIDE_ALL]: `${all === 'left' ? 'Left' : 'Right'} (default)`, left: 'Left', right: 'Right' };
  const value = ownChoice(s, wornId(theme)) ?? SIDE_ALL;
  return field({
    id: `${SIDE_OF_PREFIX}${wornId(theme)}`, kind: 'choice', label: `Sidebar position in ${themeText(theme.name, 40) || theme.id}`,
    help: 'Choose a side for this theme or follow the default for all themes.',
    value,
    options: [SIDE_ALL, ...SIDES].map((id) => ({ id, label: labels[id], selected: id === value })),
  });
}

/**
 * A change to one of the active theme's own settings: `updateThemeSettings`
 * for that theme, checked against its spec. A length keeps its default's unit.
 * */
export function saveThemeField(f: SettingsField, value: any, theme: { id: string, worn?: string, settings: Record<string, any> } | null) {
  if (!f?.id?.startsWith(SETTING_PREFIX) || !theme) return null;
  const key = f.id.slice(SETTING_PREFIX.length);
  const spec = theme.settings?.[key];
  if (!spec) return null;
  let v = value;
  if (spec.type === 'number') v = Number(value);
  if (spec.type === 'length') v = `${String(value).trim()}${/[a-z%]+$/.exec(String(spec.default))?.[0] ?? 'px'}`;
  if (spec.type === 'choice') v = spec.choices?.find((c: unknown) => String(c) === String(value));
  if (!settingValueOk(spec, v)) return null;
  return { type: ('updateThemeSettings' as const), payload: { themeId: wornId(theme), patch: { [key]: v } } };
}

const andList = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** The prompt Remove asks first (in Margin's prompt part). `spaces`: the names of those drawn in it and the theme they'll
 *  have (Margin.app's window: a theme per space); null where one theme is every window's. */
export function removePrompt(fieldId: string, list: any[], spaces: { names: string[], next: string } | null = null) {
  if (!fieldId.startsWith(REMOVE_PREFIX)) return null;
  const id = fieldId.slice(REMOVE_PREFIX.length);
  const t = userThemeList(list).find((e) => e.id === id);
  if (!t) return null;
  return {
    id: `remove-theme:${id}`,
    title: 'Remove theme',
    text: [`Remove “${t.name || t.id}”?`,
      !spaces ? 'Windows using it go back to Arcadia.' : spaces.names.length && `${spaces.names.length > 5 ? `${spaces.names.length} spaces use` : `${andList(spaces.names)} ${spaces.names.length === 1 ? 'uses' : 'use'}`} it and will change to ${spaces.next}.`,
      spaces && (t.linked ? 'Its folder stays where it is.' : t.store ? 'You can get it again from the theme store.' : 'Margin’s copy is deleted.')].filter(Boolean).join(' '),
    actions: [{ id: 'remove', label: 'Remove', danger: true }, { id: 'cancel', label: 'Cancel' }],
  };
}

// ---- what a field saves ------------------------------------------------------

/**
 * What a change of a field asks the background for: `updateSettings`'s
 * patch, or null (not a field, a bad value, nothing to save). `value`: what
 * the input holds (text; a toggle's checked state as a boolean).
 * */
export function saveField(f: SettingsField | null | undefined, value: any, settings: any): { type: 'updateSettings', payload: { patch: Record<string, any> } } | { type: 'toggleAirTrafficRule', payload: { ruleId: string, enabled: boolean } } | null {
  if (!f || f.disabled) return null;
  const patch = (p: Record<string, any>) => ({ type: ('updateSettings' as 'updateSettings'), payload: { patch: p } });
  if (f.id === 'pageToolbar') return null; // (The theme's in front: `toolbar.toggle`, behaviors/settings.ts.)
  const sets = rowById.get(f.id)?.sets;
  if (sets && (f.kind === 'toggle' || f.id === 'whenQuit')) {
    const key = f.isToggle ? typeof value === 'boolean' ? value ? 'on' : 'off' : '' : String(value);
    if (!Object.hasOwn(sets, key) || !f.isToggle && value === f.value) return null;
    return patch({ ...sets[key] });
  }
  // A link rule turned on or off (the rule, not a setting).
  if (f.kind === 'toggle' && f.id.startsWith(AIR_TRAFFIC_TOGGLE)) {
    const ruleId = f.id.slice(AIR_TRAFFIC_TOGGLE.length);
    return typeof value === 'boolean' && RULE_ID.test(ruleId) ? { type: 'toggleAirTrafficRule' as const, payload: { ruleId, enabled: value } } : null;
  }
  // A theme's own sidebar side: Margin's map of them by theme id, that theme's set or taken out (`all`).
  if (f.kind === 'choice' && f.id.startsWith(SIDE_OF_PREFIX)) {
    const themeId = f.id.slice(SIDE_OF_PREFIX.length);
    if (!themeId || themeId.length > 60 || value === f.value || !f.options.some((o) => o.id === value)) return null;
    const map = settings?.sidebarSides && typeof settings.sidebarSides === 'object' ? settings.sidebarSides as Record<string, unknown> : {};
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(map)) if (k !== themeId && (v === 'left' || v === 'right')) next[k] = v;
    if (value !== SIDE_ALL) next[themeId] = value;
    return patch({ sidebarSides: next });
  }
  // The browser web pages open in: only one installed (Margin.app checks again).
  if (f.id === BROWSER_CHOICE) {
    if (typeof value !== 'string' || !f.options.some(o => o.id === value && !o.disabled)) return null;
    const [id, ...tail] = value.split(':');
    const b = browserList(settings?.browserSetup).find(x => x.id === id);
    if (tail.length && !b?.names?.some(p => p.id === tail.join(':'))) return null;
    return b?.installed && value !== f.value ? patch({ [BROWSER_CHOICE]: value }) : null;
  }
  // The browser of private windows: nothing kept, the same as web pages.
  if (f.id === PRIVATE_CHOICE) return f.options.some((o) => o.id === value) && value !== f.value ? patch({ [PRIVATE_CHOICE]: value === SAME_BROWSER ? null : value }) : null;
  // (A length is chosen, a number of hours kept.)
  if (f.id === 'archiveAfterHours') return f.options.some((o) => o.id === value) && value !== f.value ? patch({ archiveAfterHours: Number(value) }) : null;
  switch (f.kind) {
    case 'number': {
      const n = Number(value);
      if (String(value).trim() === '' || !Number.isFinite(n) || n < (f.min ?? -Infinity)) return null;
      const clamped = Math.min(n, f.max ?? Infinity);
      return patch({ [f.id]: f.step === 'any' ? clamped : Math.round(clamped) });
    }
    case 'toggle':
      if (typeof value !== 'boolean') return null;
      return patch({ [f.id]: value });
    case 'choice': return f.options.some((o) => o.id === value) && value !== f.value ? patch({ [f.id]: value }) : null;
    case 'list': return f.id === 'neverSleepSites' ? patch({ neverSleepSites: typedSites(String(value ?? ''), siteList(settings?.neverSleepSites ?? [])).sites }) : null;
    case 'shortcut': {
      const combo = String(value ?? '');
      // ('' turns one off; a numbered one's digit stands for 1–9.)
      if (isAppKey(f.id)) {
        const v = appKeyValue(f.id, combo);
        return v == null ? null : patch({ appKeys: { ...appKeysFor(settings), [f.id]: v } });
      }
      if ((combo && !shortcuts.isShortcut(combo)) || !Object.hasOwn(SHORTCUT_FIELDS, f.id)) return null;
      if (f.id === 'sidebarShortcut') return patch({ sidebarShortcut: combo });
      return patch({ shortcuts: { ...shortcuts.navigationFor(settings), [f.id]: combo } });
    }
    default: return null;
  }
}

/** What to say of the sites typed (`neverSleepSites`): what wasn't one, or was kept as something else; null: nothing. */
export function sitesSaid(typed: string, settings: any): { text: string, error: boolean } | null {
  const { wrong, ports } = typedSites(typed, siteList(settings?.neverSleepSites ?? []));
  const quoted = (list: string[]) => `${andList(list.slice(0, 3).map((w) => `“${themeText(w, 40)}”`))}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;
  const text = [
    wrong.length ? `Left out ${quoted(wrong)}: ${wrong.length === 1 ? 'that isn’t a website’s address' : 'those aren’t websites’ addresses'}, such as mail.example.com.` : '',
    ports.length ? `Kept ${andList(ports.slice(0, 3))} without ${ports.length === 1 ? 'its port' : 'their ports'}: a site counts whatever its port.` : '',
  ].filter(Boolean).join(' ');
  return text ? { text, error: wrong.length > 0 } : null;
}

/**
 * A shortcut pressed while a field records it: taken by another of Margin's, or by its menu (Copy, Quit, New Window …;
 * the message says which), or fine: null.
 */
export function shortcutTaken(id: string, combo: string, settings: any, keyDefaults: unknown): string | null {
  // (A numbered key stands for nine combinations: any of them taken is. The keys as they're held: currentShortcuts.)
  const mine = isAppKey(id) ? combosOf(id, appKeyValue(id, combo) ?? '') : [combo];
  const all = Object.entries(currentShortcuts(settings, keyDefaults)).map(([k, v]): [string, string[]] => [k, isAppKey(k) ? combosOf(k, v) : [v]]);
  const taken = all.find(([other, values]) => other !== id && values.some((v) => mine.includes(v)));
  const kept = keyDefaultsOf(keyDefaults)?.reserved.find((r) => mine.includes(r.combo));
  const name = taken ? (SHORTCUT_NAMES as Record<string, string>)[taken[0]] : kept?.name;
  return name ? `${shortcuts.format(taken || !kept ? combo : kept.combo)} is already used for “${name}”.` : null;
}

// Only one editable conflict can move. Recheck both halves against the current keys before saving either.
export function moveShortcut(id: string, combo: string, settings: any, features: any) {
  const keys = currentShortcuts(settings, features?.shortcuts);
  if (!Object.hasOwn(keys, id) || !shortcuts.isShortcut(combo)) return null;
  const mine = isAppKey(id) ? combosOf(id, appKeyValue(id, combo) ?? '') : [combo];
  const other = Object.keys(keys).find(k => k !== id && (isAppKey(k) ? combosOf(k, keys[k]) : [keys[k]]).some(v => mine.includes(v)));
  if (!other) return null;
  const key = (id: string) => field({ id, kind: 'shortcut', label: '' });
  const remove = saveField(key(other), '', settings);
  if (remove?.type !== 'updateSettings') return null;
  const after = { ...settings, ...remove.payload.patch };
  if (shortcutWrong(id, combo, after, features)) return null;
  const give = saveField(key(id), combo, after);
  return give?.type === 'updateSettings' ? { other, patch: { ...remove.payload.patch, ...give.payload.patch } } : null;
}

/** What's wrong with a combination pressed for a field, before it's kept; null: nothing. */
export function shortcutWrong(id: string, combo: string, settings: any, features: any, mac = true): string | null {
  const keys = mac ? '⌘, ⌥ or ⌃' : 'Ctrl or Alt';
  if (!shortcuts.isShortcut(combo)) return `Add ${keys} to that key.`;
  if (isAppKey(id) && appKeyValue(id, combo) == null) return isArrowKey(id) ? `This one takes an arrow key with ${keys}. It works for all four.` : `This one takes a digit with ${keys}. It works for 1 to 9.`;
  return shortcutTaken(id, combo, settings, features?.shortcuts);
}

/** Reset shortcuts' change: every one the OS has back to the core's default (`keyDefaults`), or null: none said. */
function resetShortcuts(keyDefaults: unknown) {
  if (!keyDefaultsOf(keyDefaults)) return null;
  const keys = currentShortcuts({}, keyDefaults);
  const pick = (ids: string[]) => Object.fromEntries(ids.filter((id) => Object.hasOwn(keys, id)).map((id) => [id, keys[id]]));
  const patch: Record<string, unknown> = {};
  if (keys.sidebarShortcut) patch.sidebarShortcut = keys.sidebarShortcut;
  patch.shortcuts = pick(Object.keys(SHORTCUT_FIELDS).filter((id) => id !== 'sidebarShortcut'));
  patch.appKeys = pick(Object.keys(APP_SHORTCUT_FIELDS));
  return { type: 'updateSettings', payload: { patch } };
}

/** What a button asks the background for (`keyDefaults`: the core's shortcut defaults, `features.shortcuts`; `undo`: what
 *  can be put back). */
export function runField(f: SettingsField | null | undefined, keyDefaults: unknown = null, undo: SettingsUndo | null = null) {
  if (f?.disabled) return null;
  if (f?.id === 'wakeAll') return { type: 'wakeSleeping', payload: {} };
  if (f?.id === 'forgetPalette') return { type: 'paletteForget', payload: {} };
  if (f?.id === 'resetShortcuts') return undo?.shortcuts ? { type: 'updateSettings', payload: { patch: { ...undo.shortcuts } } } : resetShortcuts(keyDefaults);
  if (f?.id === AIR_TRAFFIC_UNDO) return undo?.rule ? { type: 'addAirTrafficRule', payload: { ...undo.rule } } : null;
  if (f?.isButton && f.id.startsWith(AIR_TRAFFIC_REMOVE)) {
    const ruleId = f.id.slice(AIR_TRAFFIC_REMOVE.length);
    return RULE_ID.test(ruleId) ? { type: 'removeAirTrafficRule', payload: { ruleId } } : null;
  }
  return null;
}

/**
 * Clear History's question, in Margin's own prompt (the theme's `prompt` part): which range, The Last Hour, Today (since
 * this computer's midnight) or All History; `off`: asked as Keep history is turned off (what was kept so far).
 */
export const CLEAR_HISTORY_PROMPT = 'clear-history';
export const HISTORY_RANGES = Object.freeze(['hour', 'today', 'all'] as const);
export function clearHistoryPrompt(off = false) {
  return {
    id: CLEAR_HISTORY_PROMPT,
    title: off ? 'History is off' : 'Clear history',
    text: (off ? 'Margin won’t keep new visits. Clear what it kept?' : 'Clear your visits in Margin?') + ' Everything also clears what the command bar learned. This can’t be undone.',
    actions: [
      { id: 'hour', label: 'The Last Hour' },
      { id: 'today', label: 'Today' },
      { id: 'all', label: 'Everything', danger: true },
      { id: 'cancel', label: off ? 'Keep It' : 'Cancel' },
    ],
  };
}
/** What Clear history… says once it's answered (how many visits went; undefined: Margin not reached). */
export const clearedText = (n: unknown) => (typeof n !== 'number' ? 'Couldn’t reach Margin.' : n === 0 ? 'Nothing to clear.' : `Cleared ${n} visit${n === 1 ? '' : 's'}.`);

/** What Clear what the command bar learned says once it's answered (true: cleared). */
export const forgotText = (done: unknown) => (done === true ? 'Cleared. The command bar ranks as if new.' : 'Couldn’t reach Margin.');

/** What Wake all says once it's answered. */
export const wokeText = (woke: any) => (typeof woke !== 'number' ? 'Couldn’t reach Margin.' : woke ? `Woke ${woke} tab${woke === 1 ? '' : 's'}.` : 'No tabs are asleep.');
