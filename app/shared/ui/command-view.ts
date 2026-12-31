// How the command bar draws Margin's commands (margin-core library/commands.rs says which there are, their words,
// whether they can run and what they run): each one's icon, its key cap, its title's capsules. Drawing only: nothing
// here decides what a command is or does.
//
// - Icons: one line drawing per icon name the core gives (Arc's SF Symbols, as Margin draws them), black strokes on
//   nothing, as a `data:` image a theme's `<img m-icon>` takes; a theme tints it (its own colour, CSS `filter`) and
//   puts it in its rounded box, or draws its own by the name (`glyph`).
// - Key caps: the combination Margin's shortcut settings hold for the command now (ui/settings-form.ts
//   `currentShortcuts`, over the core's defaults: the page's hello `shortcuts`), as Settings shows it ("⌘D", "⌃2").
import { format } from '../../../extension/shared/shortcuts.ts';
import { currentShortcuts } from './settings-form.ts';
import { commandGlyphs } from './compact-glyphs.ts';
import { markImage, type LookMarks } from './look-marks.ts';

// Each icon's drawing on a 24-point grid (paths and shapes, stroked; `F` a filled shape).
const ICONS: Record<string, string> = {
  space: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3" fill="#000"/>',
  move: '<path d="M4 12h11M11 7.5l4.5 4.5-4.5 4.5M19.5 5v14"/>',
  pin: '<path d="M9 3.5h6M10 3.5l-.7 6.2L6.5 13h11l-2.8-3.3L14 3.5M12 13v7.5"/>',
  unpin: '<path d="M9 3.5h6M10 3.5l-.7 6.2L6.5 13h11l-2.8-3.3L14 3.5M12 13v7.5M4 4l16 16"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>',
  'star-off': '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8zM4 4l16 16"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  'folder-open': '<path d="M3.5 17V7.5a2 2 0 0 1 2-2h3.8l2 2h6.2a2 2 0 0 1 2 2V11M3.5 17l2.3-6h15l-2.4 6.6a1.5 1.5 0 0 1-1.4.9H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  'folder-new': '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.5v6M9 13.5h6"/>',
  collapse: '<path d="M7.5 4.5 12 9l4.5-4.5M7.5 19.5 12 15l4.5 4.5"/>',
  expand: '<path d="M7.5 9 12 4.5 16.5 9M7.5 15l4.5 4.5 4.5-4.5"/>',
  rename: '<path d="M9 4.5h6M9 19.5h6M12 4.5v15"/>',
  duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4.5 15.5v-9a2 2 0 0 1 2-2h9M14 11v6M11 14h6"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11.5" rx="2"/><path d="M5 15.5v-9a2 2 0 0 1 2-2h8"/>',
  reload: '<path d="M18.8 13.6A7 7 0 1 1 13.6 6.9M11.3 3.4l3.6 3.7-3.6 3.6"/>',
  back: '<path d="M19 12H5M10.5 6.5 5 12l5.5 5.5"/>',
  forward: '<path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5"/>',
  reset: '<path d="M4.8 10.2a7.6 7.6 0 1 1 1 6.1M4.8 5v5.2H10"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  restore: '<path d="M8.5 13.5 4 9l4.5-4.5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  clear: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10.5 11v5M13.5 11v5"/>',
  split: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M12 5v14"/>',
  flip: '<path d="M4.5 11a7.5 7.5 0 0 1 13.2-4.6L19.5 8M19.5 3.5V8H15M19.5 13a7.5 7.5 0 0 1-13.2 4.6L4.5 16M4.5 20.5V16H9"/>',
  'close-pane': '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/>',
  separate: '<rect x="3" y="5" width="7.5" height="14" rx="1.8"/><rect x="13.5" y="5" width="7.5" height="14" rx="1.8"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9.5l5 5M20.5 9.5l-5 5"/>',
  unmute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  sidebar: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9.5 5v14"/>',
  toolbar: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 10.5h17M7 7.8h10"/>',
  window: '<rect x="3.5" y="7.5" width="13" height="12" rx="2"/><path d="M3.5 11h13M7.5 7.5V6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2"/>',
  pip: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><rect x="11.5" y="11.5" width="6.5" height="5" rx="1"/>',
  // (Margin's own: an eye that's shut out, a line through it.)
  'private-window': '<path d="M10.6 6.4A9.6 9.6 0 0 1 12 6.3c5 0 8.2 3.9 9 5.7-.4.9-1.3 2.3-2.7 3.5M6.7 7.8C4.6 9.1 3.4 11 3 12c.8 1.8 4 5.7 9 5.7 1.6 0 3-.4 4.2-1M10 10.1a2.8 2.8 0 0 0 3.9 3.9M4.5 4.5l15 15"/>',
  'quick-tab': '<rect x="8" y="8" width="12.5" height="11" rx="2"/><path d="M4 15.5V6a2 2 0 0 1 2-2h9.5"/>',
  'space-new': '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M12 9v6M9 12h6"/>',
  boost: '<path d="M9 14 19 3a2 2 0 0 1 3 3L11 16M9 14c-6-2-3 6-7 7 8 1 11-3 7-7Z"/>',
  easel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M6 14c5-12 10-7 5-1s5 1 7-3"/>',
  library: '<path d="M4.5 4.5h4v15h-4zM10.5 4.5h4v15h-4zM16 5.5l3.5.9-3 13.2-3.5-.9"/>',
  archive: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1"/><path d="M5 9v9a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18V9M10 13h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2 18 18M6 18l1.8-1.8M16.2 7.8 18 6"/>',
  appearance: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="#000"/>',
  themes: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.6-1 .9-1.9-.8-1-.2-2.6 1.2-2.6h2.2a4.2 4.2 0 0 0 4.2-4.2c0-4.6-3.8-8.3-8.5-8.3z"/><circle cx="7.8" cy="11" r="1" fill="#000"/><circle cx="10.5" cy="7.3" r="1" fill="#000"/><circle cx="15" cy="7.8" r="1" fill="#000"/>',
  tabs: '<path d="M3.5 8.5h17V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1zM3.5 8.5 5.5 5h6l2 3.5"/>',
  browsing: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c-3 3.3-3 13.7 0 17M12 3.5c3 3.3 3 13.7 0 17"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  history: '<circle cx="12" cy="12" r="8.3"/><path d="M12 7.4V12l3.2 2"/>',
  browser: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9.5h17M6.3 7.3h.01M8.6 7.3h.01"/>',
  brief: '<path d="M12 4c.7 4.6 2.7 6.7 7.3 7.4-4.6.7-6.6 2.7-7.3 7.3-.7-4.6-2.7-6.6-7.3-7.3C9.3 10.7 11.3 8.6 12 4zM18.7 16.5v4M16.7 18.5h4"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>',
};
/** The icon names Margin draws (any other: `command`'s, a plain square). */
export const COMMAND_ICONS: readonly string[] = Object.freeze(Object.keys(ICONS));
const FALLBACK = '<rect x="5" y="5" width="14" height="14" rx="3"/>';

// (Base64: Margin's view takes only base64 `data:` images, ui/sanitize.ts checkIconUrl. The drawings are ASCII.)
const made = new Map<string, string>();
/** A command's icon as a `data:` image, 24 points: black lines on nothing, or white ones (`light`: for a theme that
 *  draws it on a dark ground without a CSS filter). `marks`: the look's own drawings, where it has them. */
export function commandIcon(name: string, light = false, compact = false, marks: LookMarks | null = null): string {
  const key = Object.hasOwn(ICONS, name) ? name : '';
  const ink = light ? '#fff' : '#000';
  const glyph = compact && Object.hasOwn(commandGlyphs, key) ? commandGlyphs[key] : null;
  const cacheKey = `${glyph ? marks?.id ?? 'compact' : ''}:${key}|${ink}`;
  let url = made.get(cacheKey);
  if (!url) {
    const drawing = glyph
      ? `<path d="${glyph.d}" ${glyph.weight ? `stroke-width="${glyph.weight}"` : `stroke="none" fill="${ink}" fill-rule="evenodd"`}/>`
      : (key ? ICONS[key] : FALLBACK).replaceAll('fill="#000"', `fill="${ink}"`);
    const svg = (glyph && markImage(marks, 'command', key, ink)) || `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`;
    url = `data:image/svg+xml;base64,${btoa(svg)}`;
    made.set(cacheKey, url);
  }
  return url;
}

// Each key's command (the core's AppCommand names) and the Settings field holding its combination (ui/settings-form.ts
// SHORTCUT_FIELDS, APP_SHORTCUT_FIELDS; the palette's is `newTab`).
const FIELD_OF: Record<string, string> = {
  palette: 'newTab', 'toggle-sidebar': 'sidebarShortcut', 'next-tab': 'nextTab', 'prev-tab': 'prevTab',
  'next-space': 'nextSpace', 'prev-space': 'prevSpace', 'focus-address': 'focusAddress', 'copy-url': 'copyUrl',
  'toggle-pin': 'togglePin', 'reopen-archived': 'reopenArchived', 'little-arc': 'littleArc', 'new-private-window': 'privateWindow', 'toggle-toolbar': 'toggleToolbar', 'add-split': 'addSplit',
};
const SPACE_KEY = /^space-([1-9])$/;

/**
 * The key caps of a command's key now ("⌘D"; a space's "⌃2"), as Margin's Settings show it: the combination saved, else
 * the core's default (`keyDefaults`: the hello's `shortcuts`); '' for none (a key turned off, one the OS hasn't, the
 * core's defaults not said).
 */
export function commandKeys(command: string, settings: unknown, keyDefaults: unknown): string {
  return commandKeysOf(settings, keyDefaults)(command);
}
/** The same for many commands (the command bar's, on each key): the settings read once. */
export function commandKeysOf(settings: unknown, keyDefaults: unknown): (command: string) => string {
  let held: ReturnType<typeof currentShortcuts> | null = null;
  return (command) => capsFor(command, held ??= currentShortcuts(settings, keyDefaults), keyDefaults);
}
function capsFor(command: string, held: ReturnType<typeof currentShortcuts>, keyDefaults: unknown): string {
  const space = SPACE_KEY.exec(command);
  let combo: string | undefined;
  if (space) combo = held.spaceDigits ? held.spaceDigits.replace(/Digit[0-9]$/, `Digit${space[1]}`) : undefined;
  else if (Object.hasOwn(FIELD_OF, command)) combo = held[FIELD_OF[command]];
  else combo = (keyDefaults as { defaults?: Record<string, unknown> } | null)?.defaults?.[command] as string | undefined;
  return typeof combo === 'string' && combo ? format(combo) : '';
}
