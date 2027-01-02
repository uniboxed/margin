import { field, type SettingsField } from '../settings-form.ts';
import { ROWS, rowById } from './table.ts';

type Part = { what: string, was: unknown, to: unknown, on: boolean };
export type Change = { id: string, at: number, name: string, on: boolean, wish?: string, parts: Part[] };
const saved = (key: string) => rowById.get(key) ?? ROWS.find(r => Object.values(r.sets ?? {}).some(p => Object.hasOwn(p, key)));

export function changesOf(result: any): Change[] {
  if (!Array.isArray(result?.changes)) return [];
  return result.changes.filter((r: any) => r && typeof r.id === 'string' && /^[a-zA-Z0-9_.:-]{1,80}$/.test(r.id) &&
    typeof r.name === 'string' && typeof r.on === 'boolean' && Number.isFinite(r.at) && Math.abs(r.at) < 8.64e15 &&
    Array.isArray(r.parts) && r.parts.length && r.parts.every((p: any) => typeof p?.what === 'string')).slice(0, 100);
}

function say(part: Part, value: unknown) {
  const row = saved(part.what);
  const v = value ?? row?.comes;
  const label = row?.values?.find(([k]) => k === v)?.[1];
  if (label) return label;
  if (typeof v === 'boolean') return v ? 'On' : 'Off';
  return typeof v === 'string' ? v.slice(0, 50) : Array.isArray(v) ? v.length + ' sites' : 'Default';
}

export function changesPage(entries: Change[], recent = false, now = new Date()): SettingsField[] {
  const fields: SettingsField[] = [];
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  let group = '';
  for (const [i,r] of entries.slice(0, recent ? 3 : 100).entries()) {
    const time = new Date(r.at);
    const day = time.toDateString() === now.toDateString() ? 'Today' : time.toDateString() === yesterday.toDateString() ? 'Yesterday' : time.toLocaleDateString();
    const h = recent ? 'Changed lately' : day;
    if (h !== group) fields.push(field({ id: 'date:' + i, kind: 'group', label: group = h }));
    const one = r.parts[0], row = saved(one.what);
    const single = row && !row.sets && r.parts.length === 1;
    const title = r.wish ? 'You asked “' + r.wish.slice(0, 100) + '”' : single ? row.name + ' · ' + say(one, one.to) : r.name;
    const was = single ? 'It was ' + say(one, one.was).replace(/^After /, '') + '. ' : r.parts.length > 1 ? r.parts.length + ' settings. ' : '';
    const help = was + (recent ? day + ', ' : '') + time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    fields.push(field({ id: 'change:' + i, kind: 'button', label: r.on ? 'Undo' : 'Redo', title, help }));
  }
  if (recent && entries.length) fields.push(field({ id: 'changes', kind: 'button', title: 'All changes', label: 'Show' }));
  if (!recent) fields.push(field({ id: 'putBack', kind: 'button', title: 'Put everything back to how Margin came', label: 'Put Back…' }));
  return fields;
}

// Keep system choices, spaces, themes, links, providers and keys. Clear just the preferences this window manages.
export function resetPatch(settings: Record<string, unknown>) {
  const keys = new Set<string>();
  for (const r of ROWS) {
    if (r.comes === undefined || r.at === 'brief' || ['defaultBrowser', 'openAtSignIn', 'webBrowser', 'updateDownloads', 'updateChannel', 'errorReports'].includes(r.id)) continue;
    if (r.sets) for (const patch of Object.values(r.sets)) Object.keys(patch).forEach(k => keys.add(k));
    else keys.add(r.id);
  }
  return Object.fromEntries([...keys].filter(k => settings[k] != null).map(k => [k, null]));
}
