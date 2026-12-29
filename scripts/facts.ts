// Ask reads exactly what the app can show. No library, saved settings, or other files of the person doing the build.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  SETTINGS_CATEGORIES, SHORTCUT_NAMES, SAME_WORDS, settingWords, settingsFields, groupsOf, fieldsIn, saveField,
  commandOf, currentShortcuts, type KeyDefaults,
} from '../app/shared/ui/settings-form.ts';
import { field, type SettingsField } from '../app/shared/ui/settings-form.ts';
import { SWIPE_FEEDBACK } from '../app/shared/ui/swipe-feedback.ts';
import { FEEDBACK_NAMES } from '../app/shared/ui/picker/feedback.ts';
import { DEFAULT_BROWSER, type PageBrowser } from '../app/shared/ui/platform.ts';
import { ACTIONS } from '../app/shared/ui/actions.ts';
import { BUILTIN_FACTS } from '../app/shared/ui/theme-store/catalogue.ts';
import { themeOptions } from '../app/shared/ui/theme-options.ts';
import { format, KEYS } from '../extension/shared/shortcuts.ts';
import { combosOf } from '../extension/shared/app-keys.ts';
import { CAPABILITIES } from '../extension/shared/any-engine-capabilities.ts';
import { MAC_FEATURES, WINDOWS_FEATURES, PAGE_BROWSERS } from '../tests/support/app-platform.ts';
import { chapters } from './facts-help.ts';

export const FACTS_FILE = 'facts.json';
export type System = 'mac' | 'windows';
type Choice = { id: string, name: string, value: unknown };
export interface Fact {
  id: string, kind: 'thing' | 'missing' | 'command' | 'key' | 'setting' | 'theme' | 'field',
  name: string, words: string[], text: string,
  place?: string, keys?: string, commands?: string[], form?: string, values?: Choice[], default?: unknown,
  min?: number, max?: number, themes?: string[],
}

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const core = (path: string) => read(`app/shared/core/src/${path}.rs`);
const shortcuts: Record<System, KeyDefaults> = JSON.parse(read('tests/fixtures/shortcut-defaults.json'));

// The same hello as the page gets, with every supported browser available. Both of these tables are checked
// against the core (one-table.test.ts and shortcut-defaults.test.ts). Never inspect the build machine.
// Joined controls have one place in Settings. The library still records and validates each stored key.
function storedFields(f: SettingsField) {
  const toggle = (id: string) => field({ ...f, id, kind: 'toggle', checked: true, options: [] });
  const choice = (id: string, value: string, choices: Record<string, string>) => field({ ...f, id, kind: 'choice', value,
    options: Object.entries(choices).map(([id, label]) => ({ id, label, selected: id === value })) });
  switch (f.id) {
    case 'nestTabs': return [toggle('nestWebTabs'), toggle('nestAppTabs')];
    case 'trackpadTicks': return [choice('swipeFeedback', 'subtle', SWIPE_FEEDBACK), choice('pickerFeedback', 'auto', FEEDBACK_NAMES)];
    case 'whenQuit': return [toggle('askBeforeQuit'), choice('appsAtQuit', 'quit', { quit: 'Quit its apps too', keep: 'Leave its apps open' })];
    case 'favoritesScope': return [choice(f.id, 'global', { global: 'Same in every space', profile: 'Separate by profile' })];
    default: return [f];
  }
}

export function form(os: System) {
  const mac = os === 'mac';
  const features = Object.fromEntries((mac ? MAC_FEATURES : WINDOWS_FEATURES).map((name) => [name, true]));
  const caps = Object.values(CAPABILITIES);
  const browsers: PageBrowser[] = PAGE_BROWSERS.filter((b) => mac || b.engine === 'chromium');
  const settings = { browserSetup: { chosen: DEFAULT_BROWSER, browsers: browsers.map((b) => ({ ...b, installed: true, linked: true })) } };
  const fields = settingsFields(settings, {
    ...features, appSearch: true, history: true, nestedTabs: true, shortcuts: shortcuts[os],
    briefAi: features.briefAi && { backends: [], onDevice: true }, blockGestures: mac && caps.some((c) => c.blockGestures),
    newTabHint: mac && caps.some((c) => c.newTabHint), sleepTabs: caps.find((c) => c.sleepTabs === 'discard')?.sleepTabs,
  }, { os: mac ? 'mac' : 'win', spaceTheme: BUILTIN_FACTS[0].id, browsers, includeInactive: true, includeRetired: true }).flatMap(storedFields);
  return { fields, settings, browsers };
}

function settingsAndKeys(os: System, { fields, settings }: ReturnType<typeof form>): Fact[] {
  const lines: Fact[] = [];
  const kd = shortcuts[os];
  const keys = currentShortcuts({}, kd);
  const placeOf = new Map<string, string>();
  // The same walk as Settings search, so moving a row or changing a heading moves the answer too.
  for (const c of SETTINGS_CATEGORIES) for (const g of groupsOf(fieldsIn(fields, c.id))) for (const f of g.fields) {
    const { id, kind, label, title, help } = f;
    const place = ['Settings', c.label, g.label].filter(Boolean).join(' › ');
    placeOf.set(id, place);
    if (f.isShortcut || f.isInfo) continue;
    const words = [...settingWords(id), title].filter(Boolean);
    if (f.isButton) {
      lines.push({ id, kind: 'thing', name: label, place, words, text: [place, title, help].filter(Boolean).join(' › ') });
      continue;
    }
    // Save even the selected option through the form. The id "12" means the number 12, "off" can be a string.
    const save = (value: string) => {
      const saved = saveField({ ...f, disabled: false, value: '\0' }, value, settings);
      if (saved?.type !== 'updateSettings' || !Object.hasOwn(saved.payload.patch, id)) throw Error(`No setting for ${id} = ${value}`);
      return saved.payload.patch[id];
    };
    const values = f.options.map(({ id, label }) => ({ id, name: label, value: save(id) }));
    const initial = f.isToggle ? f.checked : save(f.value);
    lines.push({ id, kind: 'setting', name: label, place, words, text: help || title || label, form: kind,
      default: initial, ...(values.length && { values }), ...(f.min != null && { min: f.min }), ...(f.max != null && { max: f.max }) });
  }
  for (const [id, combo] of Object.entries(keys)) {
    const f = fields.find((f) => f.id === id);
    const name = f?.label ?? SHORTCUT_NAMES[id as keyof typeof SHORTCUT_NAMES];
    const combinations = combosOf(id, combo);
    const commands = combinations.map((c) => Object.keys(kd.defaults).find((k) => kd.defaults[k] === c)!);
    if (commands[0] !== commandOf(id) || commands.some((c) => !c)) throw Error(`Unknown command for ${id}`);
    lines.push({ kind: 'key', id: `key:${id}`, name, commands, keys: combinations.map(format).join(' '), place: placeOf.get(id),
      words: ['keyboard shortcut hotkey', ...settingWords(id)].filter(Boolean), text: f ? 'You can change this shortcut.' : 'Fixed shortcut.' });
  }
  for (const { name, combo } of kd.reserved) lines.push({ kind: 'key', id: `menu:${combo}`, name, keys: format(combo),
    words: ['keyboard shortcut hotkey menu', 'open ' + name], text: 'Fixed menu shortcut.' });
  return lines;
}

// Rust's catalogue includes commands a particular window might not have at the time (no folder, no split …).
// Refuse a new spelling of the table rather than quietly dropping a command from help.
function commands(): Fact[] {
  const catalogue = core('library/commands').split('pub const CATALOGUE:')[1].split('\n];')[0];
  const specs = catalogue.split(/\bspec\(/).slice(1);
  if (!specs.length) throw Error('Missing command catalogue');
  return specs.map((spec) => {
    const row = /^\s*"([^"]+)",\s*"([^"]+)",\s*&\[([^\]]*)\]/.exec(spec);
    if (!row) throw Error(`Unreadable command: ${spec.slice(0, 90)}`);
    const [, id, title, aliases] = row;
    const fill = (s: string) => s.replaceAll('{}', id.includes('folder') ? 'a folder' : 'a space');
    return { id: `cmd:${id}`, kind: 'command', name: fill(title), text: 'In the command bar.',
      words: [...aliases.matchAll(/"([^"]+)"/g)].map((m) => fill(m[1])) };
  });
}

interface Field {
  id: string, name: string, kind: string, own: string | number, min?: number, max?: number,
  up?: string, down?: string, words?: string[], values?: { value: string, name: string, words?: string[] }[],
}
type Table = { fields: Field[], themes: Record<string, { mark: string }>, colors: string[] };

function themes(lines: Fact[], os: System, table?: Table) {
  const options = new Map<string, Fact>();
  const optionWords: Record<string, string[]> = {
    rows: ['rows', 'too close', 'height', 'tight', 'spacing'], corners: ['rounder', 'rounded', 'square edges'],
    scheme: ['mode', 'night colors'], gap: ['less space', 'more space', 'border'], text: ['bigger text', 'smaller letters'],
  };
  for (const { id, name, tagline, sides } of BUILTIN_FACTS) {
    const offered = themeOptions(id, { scheme: os === 'mac' });
    lines.push({ kind: 'theme', id, name, words: [tagline], text: `${tagline}. Sidebar: ${sides.join(' or ')}. Options: ${offered.map((o) => o.name).join(', ')}.` });
    for (const o of offered) {
      const values = o.choices?.map(({ value, name }) => ({ id: value ?? 'own', name, value }));
      const key = JSON.stringify([o.id, o.name, o.kind, o.help, values, o.min, o.max, o.own]);
      const seen = options.get(key);
      if (seen) { seen.themes!.push(id); continue; }
      options.set(key, { kind: 'thing', id: `option:${id}:${o.id}`, name: o.name, form: o.kind,
        default: o.own ?? null, values, min: o.min, max: o.max, text: o.help ?? '', words: ['theme', ...(optionWords[o.id] ?? [])], themes: [id] });
    }
  }
  for (const o of options.values()) {
    const names = BUILTIN_FACTS.filter((t) => o.themes!.includes(t.id)).map((t) => t.name);
    if (names.length <= 8) o.words.push(...names);
    const range = o.values?.map((v) => v.name).join(', ') ?? `${o.min}–${o.max}`;
    const where = names.length === BUILTIN_FACTS.length ? 'all built-in themes' : names.join(', ');
    o.text = `Theme option for ${where}: ${range}. ${o.text}`.trim();
    lines.push(o);
  }
  for (const f of table?.fields ?? []) {
    const values = f.values?.map(({ value, name }) => ({ id: value, name, value }));
    const words = [...(f.words ?? []), ...(f.values?.flatMap((v) => v.words ?? []) ?? [])];
    const text = [f.name, f.up, f.down].filter(Boolean).join(' · ');
    lines.push({ id: f.id, kind: 'field', name: f.name, text, words, values, default: f.own,
      form: f.up || f.kind === 'px' ? 'steps' : f.kind, min: f.min, max: f.max });
  }
}

function themeTable(): Table | undefined {
  return existsSync(new URL('../app/shared/ui/theme-fields.ts', import.meta.url))
    ? createRequire(import.meta.url)('../app/shared/ui/theme-fields.ts').fieldTable() : undefined;
}

export function facts(os: System = process.platform === 'win32' ? 'windows' : 'mac', table = themeTable()) {
  const page = form(os);
  const lines = [...settingsAndKeys(os, page), ...commands()];
  const actions = core('library/actions').split('pub const ACTION_NAMES:')[1].split('\n];')[0];
  const library = [...actions.matchAll(/"(\w+)"/g)].map((m) => m[1]);
  if (!library.length) throw Error('Missing library actions');
  themes(lines, os, table);
  const available = [...Object.keys(ACTIONS), ...library];
  lines.push(...chapters(lines, available, page.browsers, os));
  if (new Set(lines.map((l) => l.id)).size !== lines.length) throw Error('Repeated fact id');
  return { v: 1, os, lines, same: SAME_WORDS, actions: available, ...table, keyNames: KEYS };
}
export type Facts = ReturnType<typeof facts>;
