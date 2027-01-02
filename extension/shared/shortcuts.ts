// Keyboard shortcut strings like "Alt+KeyK" (modifiers + KeyboardEvent.code).
// Matching on `code` keeps Option+K working even though macOS turns it into "˚".
import { capabilities } from './capabilities.ts';
const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const MOD_CODES = /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/;
const KEY_CODES = /^(Key[A-Z]|Digit\d|F\d{1,2}|Arrow(Up|Down|Left|Right)|Space|Enter|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;

function parse(text: unknown) {
  const parts = String(text ?? '').split('+').map((p) => p.trim()).filter(Boolean);
  const code = parts.pop();
  if (!code || !KEY_CODES.test(code)) return null;
  const mods = new Set(parts);
  if (!mods.size) return null; // a bare key would hijack typing
  if ([...mods].some((m) => !MODIFIERS.includes(m))) return null;
  return { ctrl: mods.has('Ctrl'), alt: mods.has('Alt'), shift: mods.has('Shift'), meta: mods.has('Meta'), code };
}

// A combination Settings takes: with ⌘, ⌥ or ⌃. (⇧ alone with a key is typing.)
function isShortcut(text: unknown) {
  const s = parse(text);
  return !!s && (s.ctrl || s.alt || s.meta);
}

function matches(event: KeyboardEvent, text: unknown) {
  const s = parse(text);
  return !!s && event.code === s.code && event.ctrlKey === s.ctrl && event.altKey === s.alt
    && event.shiftKey === s.shift && event.metaKey === s.meta;
}

// KeyboardEvent → shortcut string, or null if it's a bare key or only modifiers.
function fromEvent(event: KeyboardEvent) {
  if (MOD_CODES.test(event.code) || !KEY_CODES.test(event.code)) return null;
  const mods = [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Meta'].filter(Boolean);
  if (!mods.length) return null;
  return [...mods, event.code].join('+');
}

const SYMBOLS: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' };
export const KEYS: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: '↩', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
};
function format(text: unknown) {
  const s = parse(text);
  if (!s) return '';
  const key = KEYS[s.code] ?? s.code.replace(/^Key|^Digit/, '');
  return MODIFIERS.filter((m) => (s as Record<string, unknown>)[m.toLowerCase()]).map((m) => SYMBOLS[m]).join('') + key;
}

// Default navigation shortcuts come from the build's capabilities
// (shared/capabilities.ts): Safari ⌥⌘↓/↑ for tabs, Chrome ⌃⌘↓/↑; spaces ⌃⌘→/←
// in both. Separately, the manifest `commands` are ⌃⌘ + arrows in both
// builds. Chrome matches those in the browser, before the page. Safari doesn't
// (2026-11-04): its commands are menu key equivalents, and WebKit gives the
// focused page every ⌘ key first (WebViewImpl performKeyEquivalent); the menu
// sees it only if the page didn't handle it (commandKeys: a page cut off from
// Margin keeps them from its own listeners, background/cut-off.ts). Margin's
// own keys are Margin.app's (its hot keys, from Margin's Settings); a copy's
// pages take none (DECISIONS.md 2026-12-02, the TS copy's retirement, step f).
const NAVIGATION = { ...capabilities.navigation };
const navigationFor = (settings: any) => ({ ...NAVIGATION, ...settings?.shortcuts });

// Navigation actions, shared with the background and manifest commands.
const ACTIONS: Record<string, string> = { nextTab: 'next-tab', prevTab: 'prev-tab', nextSpace: 'next-space', prevSpace: 'prev-space' };

// A manifest command's key (`suggested_key.mac`: "MacCtrl+Command+Down") as a
// shortcut string here ("Ctrl+Meta+ArrowDown"); null for one this can't
// match. On the Mac, the manifest's `Ctrl` and `Command` are ⌘, `MacCtrl` ⌃.
const MANIFEST_MODIFIERS: Record<string, string> = { MacCtrl: 'Ctrl', Command: 'Meta', Ctrl: 'Meta', Alt: 'Alt', Option: 'Alt', Shift: 'Shift' };
const MANIFEST_KEYS: Record<string, string> = { Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight', Comma: 'Comma', Period: 'Period', Space: 'Space' };
function fromManifest(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const parts = text.split('+').map((p) => p.trim()).filter(Boolean);
  const key = parts.pop() ?? '';
  const code = MANIFEST_KEYS[key] ?? (/^[A-Z]$/.test(key) ? `Key${key}` : /^[0-9]$/.test(key) ? `Digit${key}` : null);
  const mods = parts.map((p) => MANIFEST_MODIFIERS[p]);
  if (!code || mods.some((m) => !m)) return null;
  const shortcut = [...MODIFIERS.filter((m) => mods.includes(m)), code].join('+');
  return parse(shortcut) ? shortcut : null;
}
// The navigation commands' keys from a manifest: { nextTab: 'Ctrl+Meta+ArrowDown', … }.
function commandKeysFrom(manifest: any): Record<string, string> {
  const keys: Record<string, string> = {};
  for (const [name, action] of Object.entries(ACTIONS)) {
    const key = fromManifest(manifest?.commands?.[action]?.suggested_key?.mac);
    if (key) keys[name] = key;
  }
  return keys;
}
// This build's, where the page sees them first (`pageCommandKeys`: Safari; Chrome matches them before the page). From the
// manifest, so they can't drift from the commands Safari knows.
function commandKeys(): Record<string, string> {
  if (!capabilities?.pageCommandKeys) return {};
  try {
    const api = (globalThis as any).browser ?? (globalThis as any).chrome;
    return commandKeysFrom(api?.runtime?.getManifest?.());
  } catch {
    return {};
  }
}

const isModifier = (event: KeyboardEvent) => MOD_CODES.test(event.code);
const isKey = (code: string) => KEY_CODES.test(code);
// The modifiers held down, as their symbols (a shortcut field shows them while it records).
const held = (event: KeyboardEvent) => [event.ctrlKey && '⌃', event.altKey && '⌥', event.shiftKey && '⇧', event.metaKey && '⌘'].filter(Boolean).join('');

export { parse, isShortcut, isModifier, isKey, held, matches, fromEvent, format, NAVIGATION, ACTIONS, navigationFor, commandKeysFrom, commandKeys };
