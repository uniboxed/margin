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
import { SWIPE_FEEDBACK, swipeFeedbackSetting } from './swipe-feedback.ts';
import { SIDES, ownChoice, sidebarSide, themeSides } from './sidebar-side.ts';
import * as S from '../../../extension/shared/search.ts';
import * as shortcuts from '../../../extension/shared/shortcuts.ts';
import { appKeyCommand, appKeysFor, appKeyValue, combosOf, formatAppKey, isAppKey, isArrowKey, isDigitKey } from '../../../extension/shared/app-keys.ts';
import { siteList } from '../../../extension/shared/sleep.ts';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES, USER_THEME_ID } from './themes/packages.ts';
import { settingValueOk, themeOwnSettings, SIDEBAR_WIDTH } from './theme-schema.ts';
import { SETTINGS_CATEGORY_IDS } from './actions.ts';
import { DEFAULT_BROWSER } from './platform.ts';
import { FEEDBACK_NAMES, FEEDBACK_SETTINGS, feedbackSetting } from './picker/feedback.ts';
import { TRANSITION_NAMES, TRANSITION_SETTINGS, transitionSetting } from './space-transitions.ts';
import { type BriefPreview, type BriefPage, briefFields, isBriefField, smartState } from './brief-settings.ts';

/**
 * A field of the form. `kind` and one `is…` flag (a theme's m-if tests
 * paths, not values): number, toggle, choice, list (lines of text),
 * shortcut (a key combination recorded), button, info (a paragraph), group
 * (a heading). `value`: what the input shows (text); `checked` for a
 * toggle; `options` for a choice.
 */
export type SettingsField = {
  id: string, kind: 'number' | 'toggle' | 'choice' | 'list' | 'shortcut' | 'color' | 'button' | 'info' | 'group',
  label: string, help: string, value: string, checked: boolean, disabled: boolean,
  min: number | null, max: number | null, step: string,
  options: { id: string, label: string, selected: boolean }[],
  status: string, error: boolean, recording: boolean, placeholder: string,
  isNumber: boolean, isToggle: boolean, isChoice: boolean, isList: boolean, isShortcut: boolean,
  isColor: boolean, isButton: boolean, isInfo: boolean, isGroup: boolean, hasHelp: boolean, hasStatus: boolean,
  fromTheme: boolean,
};

// The keyboard shortcuts' fields: the setting each records.
export const SHORTCUT_FIELDS = Object.freeze({
  sidebarShortcut: 'Show or hide the sidebar',
  nextTab: 'Next tab',
  prevTab: 'Previous tab',
  nextSpace: 'Next space',
  prevSpace: 'Previous space',
});
// Margin.app's own keys (shared/app-keys.ts: Settings' `appKeys`), under their own heading; each can be turned off.
// The numbered ones: a combination with a digit, its modifiers for 1 to 9.
export const APP_SHORTCUT_FIELDS = Object.freeze({
  focusAddress: 'Edit the address',
  copyUrl: 'Copy the address',
  togglePin: 'Pin or unpin the tab',
  reopenArchived: 'Reopen the last archived tab',
  littleArc: 'Open a Quick Tab', // (the stored key keeps its first name: settings.appKeys.littleArc)
  addSplit: 'Add a split view',
  askIntelligence: 'Ask Smart Intelligence',
  spaceDigits: 'Go to space 1–9',
  itemDigits: 'Go to favorite, pin or tab 1–9',
  paneFocus: 'Go to the pane beside, in a split view',
  paneMove: 'Move the pane, in a split view',
});
const SHORTCUT_NAMES = Object.freeze({ newTab: 'New tab (the command palette)', ...SHORTCUT_FIELDS, ...APP_SHORTCUT_FIELDS });
export const SHORTCUT_HELP = 'Click a field, then press a key with ⌘, ⌥, ⌃ or ⇧. Esc cancels; Delete turns off one of Margin.app’s keys. If a combination shows nothing when you press it, Safari or macOS keeps it for itself (⌘⌥← / ⌘⌥→ switch Safari\'s tabs), so pick another.';

/**
 * The shortcuts' defaults as Margin.app's core says them (the page's hello `shortcuts`, `features.shortcuts` here:
 * app/shared/core/src/shortcuts.rs settings_defaults, their only copy; tests/fixtures/shortcut-defaults.json): for the OS
 * Margin runs on, `defaults`, each command it has, by its name, and its combination; `readAsDefault`, by command, the
 * combinations a saved setting may hold that its keys read as that default (on Windows, the Mac-written ones). The page
 * has none of its own: until the core says them, Settings draws no shortcuts rather than a wrong default.
 */
export type KeyDefaults = { defaults: Record<string, string>, readAsDefault: Record<string, string[]> };

/** The core's word on the defaults, only combinations kept; null: none said. */
export function keyDefaultsOf(v: unknown): KeyDefaults | null {
  const said = v as { defaults?: unknown, readAsDefault?: unknown } | null | undefined;
  if (!said || typeof said !== 'object' || !said.defaults || typeof said.defaults !== 'object') return null;
  const combo = (c: unknown): c is string => typeof c === 'string' && !!shortcuts.parse(c);
  const defaults: Record<string, string> = {};
  for (const [command, c] of Object.entries(said.defaults)) if (combo(c)) defaults[command] = c;
  const readAsDefault: Record<string, string[]> = {};
  const read = said.readAsDefault && typeof said.readAsDefault === 'object' ? said.readAsDefault : {};
  for (const [command, list] of Object.entries(read)) if (Array.isArray(list)) readAsDefault[command] = list.filter(combo);
  return { defaults, readAsDefault };
}

// Each field's command, as the core names it (the palette's is the new tab's; Margin.app's own keys: shared/app-keys.ts).
const FIELD_COMMANDS: Record<string, string> = { newTab: 'palette', sidebarShortcut: 'toggle-sidebar', nextTab: 'next-tab', prevTab: 'prev-tab', nextSpace: 'next-space', prevSpace: 'prev-space' };
const commandOf = (id: string) => FIELD_COMMANDS[id] ?? appKeyCommand(id);

/** A field's setting as saved ('' off, for Margin.app's own keys), or undefined: none saved (or not a combination). */
function savedShortcut(settings: any, id: string): string | undefined {
  const combo = (c: unknown) => (typeof c === 'string' && shortcuts.parse(c) ? c : undefined);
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
  return out;
}

/**
 * Which engine searches use outside Margin.app's window (there it's chosen: `searchWith`, below): in Chrome, Chrome's;
 * else Safari's default (the extension alone knows no other).
 */
function engineText(settings: any, features: any) {
  if (features?.search === 'browser') return 'Searches use Chrome’s search engine (Chrome Settings → Search engine).';
  return `Searches use ${S.SAFARI_DEFAULT.name}.`;
}

function field(f: Partial<SettingsField> & { id: string, kind: SettingsField['kind'], label: string }): SettingsField {
  const out = {
    help: '', value: '', checked: false, disabled: false, min: null, max: null, step: '', options: [], status: '', error: false, recording: false, placeholder: '',
    ...f,
  };
  return {
    ...out,
    isNumber: out.kind === 'number', isToggle: out.kind === 'toggle', isChoice: out.kind === 'choice', isList: out.kind === 'list',
    isShortcut: out.kind === 'shortcut', isColor: out.kind === 'color', isButton: out.kind === 'button', isInfo: out.kind === 'info', isGroup: out.kind === 'group',
    hasHelp: !!out.help, hasStatus: !!out.status, fromTheme: !!out.fromTheme,
  };
}

/**
 * The form's fields for the stored settings, the browser's features
 * (`features`: shared/capabilities.ts's sleepTabs ('close', 'discard' or false), blockGestures,
 * newTabHint, search; importThemes and userThemes, Margin.app's imported themes)
 * and the form's own state (`ui`: the
 * shortcut being recorded, the statuses, the active theme: its id, name and theme.json settings).
 * */
export function settingsFields(settings: any, features: any = {}, ui: { os?: string, briefPreview?: BriefPreview | null, briefSession?: BriefPage | null, recording?: string | null, status?: Record<string, { text: string, error?: boolean } | undefined>, theme?: { id: string, name: string, settings: Record<string, any>, layout?: Record<string, any> } | null, spaceTheme?: string | null, airTraffic?: { rules?: unknown, spaces?: unknown } | null } = {}): SettingsField[] {
  const s = settings ?? {};
  const f = features ?? {};
  const status = ui.status ?? {};
  if (ui.briefSession && f.briefAi) return briefFields(f.briefAi, smartState(s), status, field, ui.briefPreview, ui.briefSession);
  const list: SettingsField[] = [];
  // What Margin looks like: the built-in themes, then the ones imported (Margin.app's: `features.userThemes`). With a
  // space shown (`spaceTheme`: the theme it's drawn with, ui/space-theme.ts), its theme: each space has its own
  // (2026-11-20); else the profile's.
  const imported = userThemeList(f.userThemes);
  const known = (id: unknown) => PACKAGE_THEMES.includes(id as string) || imported.some((t) => t.id === id);
  const spaced = ui.spaceTheme != null;
  const chosen = spaced ? ui.spaceTheme : s.theme;
  const theme = known(chosen) ? chosen : PACKAGE_THEMES[0];
  const options = [...PACKAGE_THEMES.map((id) => ({ id, label: (PACKAGE_THEME_NAMES as Record<string, string>)[id] ?? id })), ...imported.map((t) => ({ id: t.id, label: t.name || t.id }))];
  // (In Margin.app's own window a space's theme is chosen in the theme store: ui/theme-store/, where themes from outside
  // are added and removed too.)
  if (spaced) list.push(field({ id: 'themeStore', kind: 'button', label: 'Change Theme…', status: status.theme?.text ?? `This space uses ${options.find((o) => o.id === theme)?.label}.`, error: !!status.theme?.error }));
  else {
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
  const own = ui.theme && sides.length > 1 ? ownChoice(s, ui.theme.id) : null;
  list.push(field({
    id: 'sidebarSide', kind: 'choice', label: 'Sidebar position',
    help: ui.theme && sides.length < 2 ? `“${name}” draws its sidebar on the ${sideShown} only.`
      : own ? `For every theme. “${name}” has its own: on the ${own} (in its settings below).`
      : 'For every theme (a theme can have its own, in its settings). When the sidebar’s hidden, it comes out from that edge.',
    disabled: !!ui.theme && sides.length < 2,
    value: sideShown,
    options: SIDES.map((id) => ({ id, label: id === 'left' ? 'Left' : 'Right', selected: id === sideShown })),
  }));
  list.push(field({
    id: 'instantHighlights', kind: 'toggle', label: 'Instant highlights',
    help: 'Skip transitions on tabs, menu rows and buttons in every theme. Leave off to use the theme’s timing.',
    checked: s.instantHighlights === true,
  }));
  if (f.haptics) {
    const swipeFeedback = swipeFeedbackSetting(s.swipeFeedback);
    list.push(field({
      id: 'swipeFeedback', kind: 'choice', label: 'Swipe Feedback',
      help: 'Feel a tick halfway between spaces, or earlier on a quick flick. Choose Subtle for a lighter tick on a Force Touch trackpad.',
      value: swipeFeedback,
      options: Object.entries(SWIPE_FEEDBACK).map(([id, label]) => ({ id, label, selected: id === swipeFeedback })),
    }));
  }
  // The Brief's AI (Margin.app on the Mac: ui/brief-settings.ts), in its own category, with its on/off switches.
  list.push(...briefFields(f.briefAi, smartState(s), status, field, ui.briefPreview));
  if (f.pageToolbar) {
    list.push(field({
      id: 'pageToolbar', kind: 'toggle', label: 'Show toolbar above the page',
      help: 'Keep the toolbar above websites, apps, Settings and new tabs in every theme. Developer Mode always shows it for that site.',
      checked: s.pageToolbar === true,
    }));
  }
  // Edit Theme Color's ticks (M2.9 step 6, ui/picker/feedback.ts): haptics only where Margin.app plays them (`haptics`:
  // its own window, on the Mac), a click anywhere.
  const feedbackChoices = FEEDBACK_SETTINGS.filter((v) => v !== 'haptics' || f.haptics);
  const feedback = feedbackChoices.includes(feedbackSetting(s.pickerFeedback)) ? feedbackSetting(s.pickerFeedback) : 'auto';
  list.push(field({
    id: 'pickerFeedback', kind: 'choice', label: 'Edit Theme Color’s ticks',
    help: f.haptics ? 'As you turn its dial or drag its sliders: haptics on a Force Touch trackpad, a soft click with a mouse.' : 'As you turn its dial or drag its sliders: a soft click.',
    value: feedback,
    options: feedbackChoices.map((id) => ({ id, label: f.haptics || id !== 'auto' ? FEEDBACK_NAMES[id] : 'Automatic: a click', selected: id === feedback })),
  }));
  // How the old theme goes on a switch to a space with another theme (ui/space-transitions.ts): Margin.app's own window
  // on the Mac (`spaceTransitions`: its cover's effects), with a preview of the one chosen over this window.
  if (f.spaceTransitions) {
    const transition = transitionSetting(s.spaceTransition);
    list.push(field({
      id: 'spaceTransition', kind: 'choice', label: 'Space transition',
      help: 'How a space with another theme comes in: its whole window slides over, or one of these plays once it’s there. Off with Reduce motion in System Settings.',
      value: transition,
      options: TRANSITION_SETTINGS.map((id) => ({ id, label: TRANSITION_NAMES[id], selected: id === transition })),
    }));
    list.push(field({ id: 'previewTransition', kind: 'button', label: 'Preview', status: status.previewTransition?.text ?? '', error: !!status.previewTransition?.error }));
  }
  if (!f.appSearch) list.push(field({ id: 'engine', kind: 'info', label: engineText(s, f) }));
  // Margin.app's window (core/session/suggest.rs): the engine searches use, as macOS keeps Safari's unless one is named
  // here (`searchWith`), whatever browser the space opens in; and its suggestions as the command bar is typed in.
  else {
    const engine = S.SEARCH_WITH.find((e) => e.id === s.searchWith)?.id ?? 'safari';
    const windows = ui.os === 'win';
    list.push(field({
      id: 'searchWith', kind: 'choice', label: 'Search with',
      help: windows ? 'Used in every space, whatever browser it opens in.'
        : 'Used in every space, whatever browser it opens in. Same as Safari: the one chosen in Safari › Settings › Search.',
      value: engine,
      options: [{ id: 'safari', name: windows ? 'Automatic' : 'Same as Safari' }, ...S.SEARCH_WITH].map((e) => ({ id: e.id, label: e.name, selected: e.id === engine })),
    }));
    list.push(field({
      id: 'searchSuggestions', kind: 'toggle', label: 'Show search suggestions in the command bar',
      help: 'As you type, Margin asks your search engine (only that one) for suggestions. What you type as an address is never sent.',
      checked: s.searchSuggestions !== false,
    }));
    // What the command bar learned of the rows picked (margin-core library/learned.rs): forgotten at once.
    list.push(field({
      id: 'forgetPalette', kind: 'button', label: 'Clear what the command bar learned',
      // (Under the button, as every theme draws a button's status: what it clears, until it's pressed.)
      status: status.forgetPalette?.text ?? 'The command bar remembers which row you pick for what you type, on this computer only, and puts it first the next time.',
      error: !!status.forgetPalette?.error,
    }));
  }
  // Margin's own history (margin-core library/history.rs): the pages visited in Margin's tabs, kept by Margin.app and
  // found from the command bar; never the browser's own history. Turned off, nothing more is kept (and it offers to
  // clear what was: behaviors/settings.ts).
  if (f.history) {
    list.push(field({
      id: 'keepHistory', kind: 'toggle', label: 'Keep history',
      help: 'Margin remembers pages you visit in tabs, previews and quick windows for 90 days on this computer only. It never reads your browser’s own history. Turned off, nothing more is kept and none is shown; what was kept stays until you clear it.',
      checked: s.keepHistory !== false,
    }));
    list.push(field({
      id: 'clearHistory', kind: 'button', label: 'Clear history…',
      status: status.clearHistory?.text ?? 'The last hour, today, or all of it.',
      error: !!status.clearHistory?.error,
    }));
  }
  const favScope = s.favoritesScope === 'profile' ? 'profile' : 'global';
  list.push(field({
    id: 'favoritesScope',
    kind: 'choice',
    label: 'Favorites scope',
    help: 'Show the same Favorites across all Spaces, or keep separate Favorites per browser profile.',
    value: favScope,
    options: [
      { id: 'global', label: 'Global across Spaces', selected: favScope === 'global' },
      { id: 'profile', label: 'Per browser profile', selected: favScope === 'profile' },
    ],
  }));
  if (f.nestedTabs) {
    list.push(field({ id: 'nestWebTabs', kind: 'toggle', label: 'Nest tabs opened by websites',
      help: 'Show new links and expanded previews under the page that opened them.', checked: s.nestWebTabs !== false }));
    list.push(field({ id: 'nestAppTabs', kind: 'toggle', label: 'Nest tabs opened from apps',
      help: 'Show expanded link previews under the app that opened them.', checked: s.nestAppTabs !== false }));
  }
  list.push(field({ id: 'archiveAfterHours', kind: 'number', label: 'Archive tabs not used for (hours, 0 = never)', value: String(s.archiveAfterHours ?? 12), min: 0, max: 720, step: '1' }));
  if (f.sleepTabs) {
    list.push(field({ id: 'sleepAfterHours', kind: 'number', label: 'Put tabs to sleep after not using them for (hours, 0 = never). A sleeping tab frees its memory and loads again when you go back to it', value: String(s.sleepAfterHours ?? 4), min: 0, max: 720, step: 'any' }));
    list.push(field({ id: 'neverSleepSites', kind: 'list', label: 'Never put these sites to sleep (one per line; each includes its subdomains)', value: siteList(s.neverSleepSites ?? []).join('\n'), placeholder: 'mail.example.com' }));
    // Only where a sleeping tab stays open, discarded (Chrome, Edge): Safari
    // closes it (each opens again as it's clicked), so there's none to wake.
    if (f.sleepTabs === 'discard') list.push(field({ id: 'wakeAll', kind: 'button', label: 'Wake all sleeping tabs', status: status.wakeAll?.text ?? '', error: !!status.wakeAll?.error }));
  }
  // Margin's own pages without WebKit's JavaScript JIT (`features.saveMemory`, Margin.app's window on the Mac: its
  // OverlayJIT), on unless turned off. Set as Margin starts, so a change applies at its next start; `pageJIT` is this
  // start's, as the app says it (never kept): off, on, unavailable (this macOS has no switch for it) or failed (its
  // pages stopped with it on this macOS: Margin tries again once macOS is updated).
  if (f.saveMemory) list.push(saveMemoryField(s));
  if (f.blockGestures) {
    const gestures = s.blockGestures !== false;
    list.push(field({ id: 'blockGestures', kind: 'toggle', label: 'Use Margin’s trackpad gestures instead of Safari’s (no all-tabs pinch, no bounce)', checked: gestures }));
    list.push(field({ id: 'swipeNavigation', kind: 'toggle', label: 'Swipe sideways with two fingers to go back or forward', checked: s.swipeNavigation !== false, disabled: !gestures }));
    // Margin's pull-to-refresh replaces Safari's, which only goes away with the bounce.
    list.push(field({ id: 'pullToRefresh', kind: 'toggle', label: 'Pull down at the top of a page to reload', checked: s.pullToRefresh !== false, disabled: !gestures }));
  }
  list.push(field({ id: 'frameWhenHidden', kind: 'toggle', label: 'With the sidebar hidden, keep the frame around pages', checked: s.frameWhenHidden !== false }));
  // Margin as the default browser (`features.defaultBrowser`; margin-core session/links.rs): the OS's own setting, as
  // Margin reads it. The Mac's changed by Margin.app (macOS asks to confirm); Windows lets only the person change it,
  // so Margin opens its page in Windows Settings (the switch shows Windows' setting again when Margin comes back).
  if (f.defaultBrowser) {
    list.push(field({
      id: 'defaultBrowser', kind: 'toggle', label: 'Open links from other apps in Margin',
      help: ui.os === 'win'
        ? 'Links from other apps open in Margin, in the space a link rule picks, else the space you’re in. Margin opens Windows Settings › Default apps, where you choose Set default. To turn it off, choose another browser in Windows Settings › Default apps.'
        : 'Margin becomes your default browser: links from Mail, Messages and other apps open in Margin, in the space a link rule picks, else the space you’re in. macOS asks you to confirm. Turned off, Safari opens them again.',
      checked: s.defaultBrowser === true,
    }));
  }
  // Links from other apps in a quick window while the person is elsewhere (`features.quickWindows`, the Mac's own
  // window: margin-core session/quick.rs `QUICK_SETTING`; docs/LINK-ROUTING.md): on unless turned off, as Arc's
  // "Links from other apps open in Little Arc".
  // (Safari's spaces only, decisions/2026-12-27-links-in-a-spaces-own-browser.md: with none, it's there and says why it does nothing.)
  if (f.quickWindows) {
    const spaces = Array.isArray(ui.airTraffic?.spaces) ? ui.airTraffic.spaces as { browser?: unknown }[] : [];
    const inSafari = !spaces.length || spaces.some((sp) => (sp?.browser || DEFAULT_BROWSER) === DEFAULT_BROWSER);
    list.push(field({
      id: 'quickWindows', kind: 'toggle', label: 'Open links from other apps in a quick window',
      help: inSafari
        ? 'In a space that uses Safari, a link from Mail, Messages or another app opens in a small window with Margin’s bar, over the app you’re in; Open in (⌘O) moves it into its space. In other spaces, or turned off, it opens in Margin’s window. While you’re in Margin, a link opens in a preview instead.'
        : 'Quick windows are for spaces that use Safari, and none of yours does. Links from other apps open in Margin’s window.',
      checked: s.quickWindows !== false,
      disabled: !inSafari,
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
        : 'Margin starts when you sign in to Windows, out of sight, so your browsers link to it at once. Open Margin to see its window.',
      checked: s.openAtSignIn === true && !turnedOff,
      disabled: turnedOff,
    }));
  }
  list.push(field({ id: 'autoPeekPins', kind: 'toggle', label: 'Open external links from Pinned tabs and Favorites in a preview', checked: s.autoPeekPins !== false }));
  // Picture in picture (docs/PICTURE-IN-PICTURE.md): Margin.app's own window only (margin-core session/pip.rs reads it).
  if (f.pip) list.push(field({ id: 'autoPip', kind: 'toggle', label: 'Picture in picture when you leave a playing video', checked: s.autoPip !== false }));
  if (f.newTabHint) list.push(field({ id: 'newTabHint', kind: 'toggle', label: 'Tell me when a new tab seems to open Safari’s homepage instead of Margin (Safari Settings › General › “New tabs open with” should be Margin)', checked: s.newTabHint !== false }));
  list.push(...airTrafficFields(ui.airTraffic ?? null));
  // Apps Margin.app opens in its window (`features.appDock`, the Mac's hosting engine: margin-core host/docked.rs): with
  // no Dock icon unless turned off; an app that goes full screen only with its icon keeps it.
  if (f.appDock) {
    list.push(field({
      id: 'hideAppsFromDock', kind: 'toggle', label: 'Hide apps from the Dock when Margin opens them (might not work with some apps)',
      help: 'Apps that can go full screen only with a Dock icon, such as Music or Reminders, keep theirs. Turned off, every app Margin opens shows in the Dock. Applies to apps Margin opens from now on.',
      checked: s.hideAppsFromDock !== false,
    }));
    // When Margin quits (Margin.app's ShellQuit.swift; the rules: margin-core session/quit.rs): what becomes of the apps it
    // opened, and whether ⌘Q asks first (its prompt lists the open apps, each to quit or keep open).
    const appsAtQuit = s.appsAtQuit === 'keep' ? 'keep' : 'quit';
    list.push(field({ id: 'quitGroup', kind: 'group', label: 'When Margin quits' }));
    list.push(field({
      id: 'appsAtQuit', kind: 'choice', label: 'Apps Margin opened',
      help: 'Apps kept open move out of Margin onto your desktop, with their Dock icons. Apps you opened yourself always stay open.',
      value: appsAtQuit,
      options: [{ id: 'quit', label: 'Quit with Margin' }, { id: 'keep', label: 'Keep open' }].map((o) => ({ ...o, selected: o.id === appsAtQuit })),
    }));
    list.push(field({
      id: 'askBeforeQuit', kind: 'toggle', label: 'Ask before quitting with ⌘Q',
      help: 'Lists the open apps so you can choose which ones quit with Margin. Quitting from the menu or the Dock does what’s set above.',
      checked: s.askBeforeQuit !== false,
    }));
  }
  // The browser web pages open in, and what each browser needs (Margin.app on the Mac: `features.browserChoice`).
  if (f.browserChoice) list.push(...browserFields(s, status));
  // The active theme's own settings: after Margin's, under their own heading, so they don't read as Margin's.
  list.push(...themeOwnFields(s, ui.theme ?? null));
  // Keyboard shortcuts: recorded by pressing them. Their defaults are the core's for this OS (`features.shortcuts`):
  // none drawn before it said them, and only the ones the OS has.
  if (!keyDefaultsOf(f.shortcuts)) return list;
  list.push(field({ id: 'shortcuts', kind: 'group', label: 'Keyboard shortcuts' }));
  const keys = currentShortcuts(s, f.shortcuts);
  for (const [id, label] of Object.entries(SHORTCUT_FIELDS)) {
    if (!Object.hasOwn(keys, id)) continue;
    const recording = ui.recording === id;
    list.push(field({ id, kind: 'shortcut', label, value: recording ? '' : shortcuts.format(keys[id]), recording, placeholder: 'Press keys…' }));
  }
  // (Ask's only where its switch is on: ui/brief-settings.ts.)
  const smart = smartState(s), asks = !!f.briefAi && smart.on && smart.ask;
  const appIds = Object.keys(APP_SHORTCUT_FIELDS).filter((id) => Object.hasOwn(keys, id) && (id !== 'askIntelligence' || asks));
  if (appIds.length) list.push(field({ id: 'appShortcuts', kind: 'group', label: 'Margin.app' }));
  for (const id of appIds) {
    const recording = ui.recording === id;
    const label = (APP_SHORTCUT_FIELDS as Record<string, string>)[id];
    list.push(field({ id, kind: 'shortcut', label, value: recording ? '' : formatAppKey(id, keys[id]), recording, placeholder: recording ? (isDigitKey(id) ? 'Press keys with a digit…' : isArrowKey(id) ? 'Press keys with an arrow…' : 'Press keys…') : 'Off' }));
  }
  list.push(field({ id: 'resetShortcuts', kind: 'button', label: 'Reset shortcuts', status: status.shortcuts?.text ?? SHORTCUT_HELP, error: !!status.shortcuts?.error }));
  return list;
}

// ---- Settings › Browser (Margin.app on the Mac: decisions/2026-12-18-browser-settings.md) ----------------------------
// All Margin needs to work, on one page: a new person's first start opens it beside their space's card, and so does the
// menu bar's Set Up Margin… (decisions/2026-12-28-set-up-in-settings.md). First Margin's own permission, then:
// The browser Margin opens web pages in (Safari, Chrome, Edge, Brave or Firefox), and for each one what it needs to work in Margin, as
// Margin.app read it (`settings.browserSetup`, never kept: app/engines/<engine>/mac/): each need a
// row saying whether it's met and, when it isn't and Margin can help, a button that does (`browser.fix`). The needs are
// one table for every browser (BROWSER_NEEDS); a browser that doesn't have one (Safari: no host file, no toolbar setting
// Margin reads) leaves it out of what it says.

/** One browser as Margin.app says it (`browserSetup.browsers[]`); a fact it doesn't say is left out. */
export type BrowserFacts = {
  id: string, name: string, short?: string, installed: boolean,
  running?: boolean, outside?: boolean, linked?: boolean,
  extension?: 'on' | 'off' | 'missing' | 'unknown', profiles?: number,
  hostFile?: 'ok' | 'missing' | 'other',
  /** Margin is added to it from a file (Firefox's .xpi), not from a folder. */
  fromFile?: boolean,
  /** Margin in it may run on every website (Safari's, as its copy said it last). */
  sites?: boolean,
};
/** Margin's own permission to place other apps' windows (`browserSetup.access`): given, or where macOS keeps it. */
export const ACCESS_KINDS = ['on', 'accessibility', 'protection'] as const;
export type Access = typeof ACCESS_KINDS[number];
export const accessOf = (settings: any): Access | null => { const a = settings?.browserSetup?.access; return (ACCESS_KINDS as readonly unknown[]).includes(a) ? a : null; };
const ACCESS_WORDS: Record<Access, string> = {
  on: 'Margin may show your apps and pages in its window.',
  accessibility: 'Margin can’t show your apps and pages yet: macOS asks for your permission first. In System Settings, open Privacy & Security, then Accessibility, and turn on Margin.',
  protection: 'Margin can’t show your apps and pages yet: macOS asks for your permission first. In System Settings, open Privacy & Security, then System & App Protection Override, and allow Margin for every app.',
};
export const BROWSER_CHOICE = 'webBrowser';
export const BROWSER_GROUP = 'browserGroup:';
export const BROWSER_NEED = 'browserNeed:';
export const BROWSER_FIX = 'browserFix:';
const BROWSER_IDS = /^[a-z]{2,12}$/;
const FIX_ACTIONS = ['register', 'extensions', 'quit', 'access'] as const;
export type BrowserFix = typeof FIX_ACTIONS[number];

type Need = {
  id: string,
  /** Whether this browser says this fact at all (none: the need isn't one of its). */
  applies: (b: BrowserFacts) => boolean,
  ok: (b: BrowserFacts) => boolean,
  okText: string,
  notText: (b: BrowserFacts) => string,
  fix?: { action: BrowserFix, label: string, when?: (b: BrowserFacts) => boolean },
};
/** What a browser needs to work in Margin, in the order it's set up: `{name}` its name, `{short}` its short one. */
export const BROWSER_NEEDS: readonly Need[] = Object.freeze([
  {
    id: 'installed', applies: () => true, ok: (b) => b.installed,
    okText: '{name} is installed.', notText: () => '{name} isn’t installed on this Mac.',
  },
  {
    id: 'hostFile', applies: (b) => b.hostFile != null, ok: (b) => b.hostFile === 'ok',
    okText: 'Margin.app is registered with {short}, so Margin in {short} can reach it.',
    notText: (b) => b.hostFile === 'other' ? '{short} is set to reach another copy of Margin.app.' : 'Margin.app isn’t registered with {short} yet, so Margin in {short} can’t reach it.',
    fix: { action: 'register', label: 'Register Margin.app with {short}' },
  },
  {
    // (Linked: added and on, whatever its profiles' files say, as with a profile kept in a folder of its own.)
    id: 'extension', applies: (b) => b.extension != null, ok: (b) => b.extension === 'on' || b.linked === true,
    okText: 'Margin is added to {short} and turned on.',
    notText: (b) => b.extension === 'off' ? 'Margin is added to {short} but turned off. Turn it on in {short}’s Extensions page.'
      : b.extension === 'unknown' ? 'Margin couldn’t read {short}’s extensions. Check that Margin is added and turned on there.'
      : b.fromFile ? 'Margin isn’t added to {short} yet. In {short}’s Extensions page, open the gear menu, choose Install Add-on From File, and pick the release’s firefox-extension file.'
      : 'Margin isn’t added to {short} yet. In {short}’s Extensions page, turn on Developer mode, choose Load unpacked, and pick the release’s chromium-extension folder.',
    fix: { action: 'extensions', label: 'Open {short}’s Extensions page' },
  },
  {
    id: 'sites', applies: (b) => b.sites != null, ok: (b) => b.sites === true,
    okText: 'Margin works on every website in {short}.',
    notText: () => 'Margin isn’t allowed on every website in {short} yet. In {short}’s Settings, open Extensions, select Margin, choose Edit Websites, and allow it on all of them.',
    fix: { action: 'extensions', label: 'Open {short}’s Extension Settings' },
  },
  {
    id: 'outside', applies: (b) => b.outside != null, ok: (b) => b.outside !== true,
    okText: '{short} isn’t open outside Margin.',
    notText: () => '{short} is open outside Margin. Quit it so Margin can open it: Margin opens it when it shows a page.',
    fix: { action: 'quit', label: 'Quit {short}' },
  },
  {
    id: 'linked', applies: (b) => b.linked != null, ok: (b) => b.linked === true,
    okText: 'Margin in {short} is linked to Margin.app.',
    notText: (b) => b.running ? 'Margin in {short} isn’t linked to Margin.app. Check the rows above.' : 'Margin in {short} links when Margin opens {short} for a page.',
  },
] satisfies Need[]);

function browserText(text: string, b: BrowserFacts) {
  const name = themeText(b.name, 40) || b.id;
  return text.replaceAll('{name}', name).replaceAll('{short}', themeText(b.short ?? '', 20) || name);
}

/** The browsers Margin.app says, each only with the facts it gave and their kinds as they should be. */
export function browserList(setup: unknown): BrowserFacts[] {
  const list = (setup as { browsers?: unknown } | null)?.browsers;
  if (!Array.isArray(list)) return [];
  const out: BrowserFacts[] = [];
  const one = <T extends string>(v: unknown, ok: readonly T[]) => (ok.includes(v as T) ? v as T : undefined);
  for (const b of list.slice(0, 8)) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !BROWSER_IDS.test(b.id) || out.some((o) => o.id === b.id)) continue;
    const facts: BrowserFacts = { id: b.id, name: typeof b.name === 'string' ? b.name : b.id, installed: b.installed === true };
    if (typeof b.short === 'string') facts.short = b.short;
    for (const k of ['running', 'outside', 'linked', 'fromFile', 'sites'] as const) if (typeof b[k] === 'boolean') facts[k] = b[k];
    const ext = one(b.extension, ['on', 'off', 'missing', 'unknown'] as const);
    if (ext) facts.extension = ext;
    if (Number.isInteger(b.profiles) && b.profiles >= 0) facts.profiles = b.profiles;
    const host = one(b.hostFile, ['ok', 'missing', 'other'] as const);
    if (host) facts.hostFile = host;
    out.push(facts);
  }
  return out;
}

/** Settings › Browser's fields: the choice, then each browser's needs (installed ones, and the one chosen). */
function browserFields(s: any, status: Record<string, { text: string, error?: boolean } | undefined>): SettingsField[] {
  const browsers = browserList(s.browserSetup);
  if (!browsers.length) return [];
  const said = (s.browserSetup as { chosen?: unknown }).chosen;
  const chosen = browsers.find((b) => b.id === said) ?? browsers[0];
  const out: SettingsField[] = [];
  const access = accessOf(s);
  if (access) {
    const id = `${BROWSER_FIX}margin:access`;
    out.push(field({ id: `${BROWSER_NEED}margin:access`, kind: 'info', label: `${access === 'on' ? '✓' : '✗'} ${ACCESS_WORDS[access]}`, error: access !== 'on' }));
    if (access !== 'on') out.push(field({ id, kind: 'button', label: 'Open System Settings', status: status[id]?.text ?? '', error: !!status[id]?.error }));
  }
  out.push(field({
    id: BROWSER_CHOICE, kind: 'choice', label: 'Open web pages in',
    help: 'New tabs in every space open in this browser. Tabs you already have stay in the browser they opened in. Only installed browsers can be chosen.',
    value: chosen.id,
    options: browsers.map((b) => ({ id: b.id, label: b.installed ? themeText(b.name, 40) || b.id : `${themeText(b.name, 40) || b.id} (not installed)`, selected: b.id === chosen.id })),
    status: status[BROWSER_CHOICE]?.text ?? '', error: !!status[BROWSER_CHOICE]?.error,
  }));
  for (const b of browsers) {
    // (Safari says no needs beyond being installed; a browser not installed and not chosen: nothing to set up.)
    const needs = BROWSER_NEEDS.filter((n) => n.applies(b) && (n.id === 'installed' || b.installed));
    if (needs.length < 2 && b.id !== chosen.id) continue;
    if (!b.installed && b.id !== chosen.id) continue;
    out.push(field({ id: `${BROWSER_GROUP}${b.id}`, kind: 'group', label: themeText(b.name, 40) || b.id }));
    for (const n of needs) {
      const ok = n.ok(b);
      out.push(field({ id: `${BROWSER_NEED}${b.id}:${n.id}`, kind: 'info', label: `${ok ? '✓' : '✗'} ${browserText(ok ? n.okText : n.notText(b), b)}`, error: !ok }));
      if (!ok && n.fix && (n.fix.when?.(b) ?? true)) {
        const id = `${BROWSER_FIX}${b.id}:${n.fix.action}`;
        out.push(field({ id, kind: 'button', label: browserText(n.fix.label, b), status: status[id]?.text ?? '', error: !!status[id]?.error }));
      }
    }
  }
  return out;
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
  const label = 'Use less memory for Margin’s sidebar and pages';
  if (now === 'unavailable' || now === 'failed') {
    return field({
      id: 'saveMemory', kind: 'toggle', label, checked: false, disabled: true,
      help: now === 'failed'
        ? 'Off for now: Margin’s pages stopped with it on this version of macOS. Margin tries it again after macOS is updated.'
        : 'Not available on this version of macOS: Margin’s sidebar and pages use the usual amount of memory.',
    });
  }
  const on = s.saveMemory !== false;
  const next = on && now === 'on' ? ' Margin uses less memory from its next start.' : !on && now === 'off' ? ' Margin goes back to the usual amount from its next start.' : '';
  return field({
    id: 'saveMemory', kind: 'toggle', label, checked: on,
    help: `Margin’s sidebar and pages run their scripts without WebKit’s JavaScript compiler: about half the memory, a little slower when they change. Applies the next time Margin opens.${next}`,
  });
}

// ---- the Settings tab's categories (Margin.app's margin://settings, the new-tab page's #settings) ----------

/**
 * Settings as its own page, as macOS's System Settings: a sidebar of categories, the chosen one's fields beside it
 * (decided by Tirth, 2026-11-20). Every field is in one; a theme that draws the categories (it reads `settingsTab`)
 * gets the chosen one's fields only, any other theme the whole form.
 */
export const SETTINGS_CATEGORIES = Object.freeze([
  { id: 'appearance', label: 'Appearance', help: 'The theme Margin is drawn with, and its own settings.' },
  { id: 'tabs', label: 'Tabs', help: 'When tabs are archived or put to sleep, and how much memory Margin uses.' },
  { id: 'browsing', label: 'Browsing', help: 'Searches, gestures and pages.' },
  // Margin.app on the Mac only (`features.appDock`): view-model.ts leaves it out elsewhere.
  { id: 'apps', label: 'Apps', help: 'Apps Margin opens in its window, and its split views.' },
  // Margin.app on the Mac only (`features.browserChoice`): view-model.ts leaves it out elsewhere.
  { id: 'browser', label: 'Browser', help: 'The browser web pages open in, and what it needs to work in Margin.' },
  // Margin.app on the Mac only (`features.briefAi`, ui/brief-settings.ts): view-model.ts leaves it out elsewhere.
  { id: 'brief', label: 'Smart Intelligence', help: 'Ask about a tab or app, review your Brief and choose AI providers.' },
  { id: 'keyboard', label: 'Keyboard', help: 'Shortcuts for Margin’s sidebar, tabs and spaces.' },
] as const);
export type SettingsCategory = typeof SETTINGS_CATEGORIES[number]['id'];
export { SETTINGS_CATEGORY_IDS } from './actions.ts'; // (the same ids, in this order: tests/settings-form.test.ts)
export const DEFAULT_CATEGORY: SettingsCategory = 'appearance';
const TABS_FIELDS = new Set(['nestWebTabs', 'nestAppTabs', 'favoritesScope', 'archiveAfterHours', 'sleepAfterHours', 'neverSleepSites', 'wakeAll', 'saveMemory']);
const BROWSING_FIELDS = new Set(['engine', 'searchWith', 'searchSuggestions', 'forgetPalette', 'keepHistory', 'clearHistory', 'blockGestures', 'swipeNavigation', 'pullToRefresh', 'frameWhenHidden', 'defaultBrowser', 'quickWindows', 'openAtSignIn', 'autoPeekPins', 'autoPip', 'newTabHint']);
const APPS_FIELDS = new Set(['hideAppsFromDock', 'quitGroup', 'appsAtQuit', 'askBeforeQuit']);
const KEYBOARD_FIELDS = new Set(['shortcuts', ...Object.keys(SHORTCUT_FIELDS), 'appShortcuts', ...Object.keys(APP_SHORTCUT_FIELDS), 'resetShortcuts']);

/** The category a field is in (one of SETTINGS_CATEGORIES'): Appearance for the themes' fields and any field not listed. */
export function categoryOf(id: string): SettingsCategory {
  if (TABS_FIELDS.has(id)) return 'tabs';
  if (BROWSING_FIELDS.has(id)) return 'browsing';
  if (APPS_FIELDS.has(id)) return 'apps';
  if (id === BROWSER_CHOICE || [BROWSER_GROUP, BROWSER_NEED, BROWSER_FIX].some((p) => id.startsWith(p))) return 'browser';
  if (isBriefField(id)) return 'brief';
  if (KEYBOARD_FIELDS.has(id)) return 'keyboard';
  if (id === AIR_TRAFFIC_GROUP || id === AIR_TRAFFIC_NONE || id.startsWith(AIR_TRAFFIC_TOGGLE) || id.startsWith(AIR_TRAFFIC_REMOVE)) return 'browsing';
  return 'appearance';
}

// ---- Link Rules (state.airTraffic, its stored name: shared/air-traffic.ts) ---------------------------------
// Each rule: a toggle (on routes the links it matches to its space; off, kept but not used) and Remove. Made in a
// tab's menu ("Always Open <site> in This Space"), which also removes the one routing that tab's address.
const AIR_TRAFFIC_GROUP = 'linkRules';
const AIR_TRAFFIC_NONE = 'linkRulesNone';
const AIR_TRAFFIC_TOGGLE = 'linkRule:';
const AIR_TRAFFIC_REMOVE = 'removeLinkRule:';
const RULE_ID = /^[A-Za-z0-9_:-]{1,64}$/;

function airTrafficFields(given: { rules?: unknown, spaces?: unknown } | null) {
  if (!given) return [];
  const spaces = Array.isArray(given.spaces) ? given.spaces : [];
  const rules = (Array.isArray(given.rules) ? given.rules : [])
    .filter((r) => r && typeof r.id === 'string' && RULE_ID.test(r.id) && typeof r.pattern === 'string')
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)).slice(0, 100);
  const out: SettingsField[] = [field({ id: AIR_TRAFFIC_GROUP, kind: 'group', label: 'Link Rules' })];
  if (!rules.length) {
    out.push(field({ id: AIR_TRAFFIC_NONE, kind: 'info', label: 'No rules yet. To open a site’s links in one space, choose “Always Open <site> in This Space” in a tab’s menu.' }));
    return out;
  }
  for (const r of rules) {
    const sp = spaces.find((x: any) => x?.id === r.spaceId);
    const where = sp ? `${themeText(sp.emoji, 8)} ${themeText(sp.name, 40)}`.trim() : 'a space that’s gone';
    const pattern = themeText(r.pattern, 200);
    out.push(field({ id: `${AIR_TRAFFIC_TOGGLE}${r.id}`, kind: 'toggle', label: `Open ${pattern} in ${where}`, checked: r.enabled !== false }));
    out.push(field({ id: `${AIR_TRAFFIC_REMOVE}${r.id}`, kind: 'button', label: `Remove rule for ${pattern}` }));
  }
  return out;
}

/** A category asked for (the UI's `settingsCategory`), else the first. */
export const categoryNamed = (id: unknown): SettingsCategory => (typeof id === 'string' && SETTINGS_CATEGORY_IDS.includes(id) ? id as SettingsCategory : DEFAULT_CATEGORY);

/** One category's fields, in the form's order. Keyboard's own heading ("Keyboard shortcuts") goes: the page's title says it. */
export function fieldsIn(fields: SettingsField[], category: SettingsCategory): SettingsField[] {
  return fields.filter((f) => categoryOf(f.id) === category && !(category === 'keyboard' && f.id === 'shortcuts'));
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
function themeOwnFields(s: Record<string, any>, theme: { id: string; name: string; settings: Record<string, any>; layout?: Record<string, any> } | null) {
  const out: SettingsField[] = [];
  // (Not the sidebar's width: its edge sets it, dragged (ui/behaviors/resize.ts), and Settings has no field for it:
  // Tirth, 2026-12-10. A theme with no other setting: no group.)
  const specs = theme?.settings && typeof theme.settings === 'object' ? Object.entries(theme.settings).filter(([key]) => key !== SIDEBAR_WIDTH) : [];
  const side = theme ? themeSideField(s, theme) : null;
  if (!theme || (!specs.length && !side)) return out;
  out.push(field({ id: 'themeSettings', kind: 'group', label: `Settings of “${themeText(theme.name, 40) || theme.id}”` }));
  if (side) out.push(side);
  // (Its own as saved, Margin's one sidebar width over them: theme-schema.ts themeOwnSettings.)
  const saved = themeOwnSettings(s, theme, theme.id) ?? {};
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
function themeSideField(s: Record<string, any>, theme: { id: string; layout?: Record<string, any> }) {
  if (themeSides(theme.layout as any).length < 2) return null;
  const all = s.sidebarSide === 'right' ? 'right' : 'left';
  const value = ownChoice(s, theme.id) ?? SIDE_ALL;
  const labels: Record<string, string> = { [SIDE_ALL]: `Same as every theme (${all === 'left' ? 'Left' : 'Right'})`, left: 'Left', right: 'Right' };
  return field({
    id: `${SIDE_OF_PREFIX}${theme.id}`, kind: 'choice', label: 'Sidebar position',
    help: 'Only for this theme, over Appearance’s Sidebar position.',
    value,
    options: [SIDE_ALL, ...SIDES].map((id) => ({ id, label: labels[id], selected: id === value })),
  });
}

/**
 * A change to one of the active theme's own settings: `updateThemeSettings`
 * for that theme, checked against its spec. A length keeps its default's unit.
 * */
export function saveThemeField(f: SettingsField, value: any, theme: { id: string, settings: Record<string, any> } | null) {
  if (!f?.id?.startsWith(SETTING_PREFIX) || !theme) return null;
  const key = f.id.slice(SETTING_PREFIX.length);
  const spec = theme.settings?.[key];
  if (!spec) return null;
  let v = value;
  if (spec.type === 'number') v = Number(value);
  if (spec.type === 'length') v = `${String(value).trim()}${/[a-z%]+$/.exec(String(spec.default))?.[0] ?? 'px'}`;
  if (spec.type === 'choice') v = spec.choices?.find((c: unknown) => String(c) === String(value));
  if (!settingValueOk(spec, v)) return null;
  return { type: ('updateThemeSettings' as const), payload: { themeId: theme.id, patch: { [key]: v } } };
}

/** The prompt Remove asks first (in Margin's prompt part). */
export function removePrompt(fieldId: string, list: any[]) {
  if (!fieldId.startsWith(REMOVE_PREFIX)) return null;
  const id = fieldId.slice(REMOVE_PREFIX.length);
  const t = userThemeList(list).find((e) => e.id === id);
  if (!t) return null;
  return {
    id: `remove-theme:${id}`,
    title: 'Remove theme',
    text: `Remove “${t.name || t.id}”? Windows using it go back to Arcadia.`,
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
    const b = browserList(settings?.browserSetup).find((x) => x.id === value);
    return b?.installed && value !== f.value ? patch({ [BROWSER_CHOICE]: value }) : null;
  }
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
    case 'list': return f.id === 'neverSleepSites' ? patch({ neverSleepSites: siteList(String(value ?? '')) }) : null;
    case 'shortcut': {
      const combo = String(value ?? '');
      // Margin.app's keys: '' turns one off; a numbered one's digit stands for 1–9.
      if (isAppKey(f.id)) {
        const v = appKeyValue(f.id, combo);
        return v == null ? null : patch({ appKeys: { ...appKeysFor(settings), [f.id]: v } });
      }
      if (!shortcuts.parse(combo) || !Object.hasOwn(SHORTCUT_FIELDS, f.id)) return null;
      if (f.id === 'sidebarShortcut') return patch({ sidebarShortcut: combo });
      return patch({ shortcuts: { ...shortcuts.navigationFor(settings), [f.id]: combo } });
    }
    default: return null;
  }
}

/**
 * A shortcut pressed while a field records it: taken by another (the
 * message says which), or fine.
 * what's wrong, or null
 */
export function shortcutTaken(id: string, combo: string, settings: any, keyDefaults: unknown): string | null {
  // (A numbered key stands for nine combinations: any of them taken is. The keys as they're held: currentShortcuts.)
  const mine = isAppKey(id) ? combosOf(id, appKeyValue(id, combo) ?? '') : [combo];
  const all = Object.entries(currentShortcuts(settings, keyDefaults)).map(([k, v]): [string, string[]] => [k, isAppKey(k) ? combosOf(k, v) : [v]]);
  const taken = all.find(([other, values]) => other !== id && values.some((v) => mine.includes(v)));
  return taken ? `${shortcuts.format(combo)} is already used for “${(SHORTCUT_NAMES as Record<string, string>)[taken[0]]}”.` : null;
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

/** What a button asks the background for (`keyDefaults`: the core's shortcut defaults, `features.shortcuts`). */
export function runField(f: SettingsField | null | undefined, keyDefaults: unknown = null) {
  if (f?.id === 'wakeAll') return { type: 'wakeSleeping', payload: {} };
  if (f?.id === 'forgetPalette') return { type: 'paletteForget', payload: {} };
  if (f?.id === 'resetShortcuts') return resetShortcuts(keyDefaults);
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
    text: off ? 'Margin won’t keep the pages you visit from now on. Clear what it kept?' : 'Clear the pages you visited in Margin’s tabs from:',
    actions: [
      { id: 'hour', label: 'The Last Hour' },
      { id: 'today', label: 'Today' },
      { id: 'all', label: 'All History', danger: true },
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
