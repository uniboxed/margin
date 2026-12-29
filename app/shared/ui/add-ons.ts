// Only the names and controls travel with a window. The request, actions or code stay in the library.
import { format } from '../../../extension/shared/shortcuts.ts';
import type { CoreCommand } from '../../../extension/shared/search.ts';
import { smartState } from './brief-settings.ts';
import { macKeysFor } from './settings-form.ts';

export type AddOn = {
  id: string, revision: number, kind: 'steps' | 'ask' | 'code', place: 'sidebar' | 'command',
  on: boolean, name: string, icon: string, key?: string | null,
};

export function addOns(state: any, features?: Record<string, any> | null): AddOn[] {
  if (!features?.addOns || !Array.isArray(state?.addOns)) return [];
  const smart = smartState(state.settings);
  return state.addOns.filter((a: AddOn) => a && typeof a.id === 'string' && typeof a.name === 'string'
    && (a.kind === 'steps' || a.kind === 'ask' && features?.ask && smart.on && smart.ask || a.kind === 'code'));
}

export const addOnKey = (letter: string, os?: string) => macKeysFor(os) ? format('Ctrl+Alt+Shift+Key' + letter) : 'Ctrl+Alt+Shift+' + letter;

export const marks: Record<string, string> = {
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  star: 'm12 2 3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1z',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-7 9 0 18 7-9 0-18',
  work: 'M9 7V4h6v3M3 7h18v13H3zM3 11q9 5 18 0M12 13v2',
  heart: 'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z',
  split: 'M3 4h18v16H3zM12 4v16',
};

/** Personal commands are ranked alongside the built-ins. They carry an id and revision only.
 * A command-only add-on still has its menu, including the way to turn it back on. */
export function addOnCommands(state: unknown, features?: Record<string, any> | null): CoreCommand[] {
  if (!features?.addOns) return [];
  const commands: CoreCommand[] = [];
  function add(verb: string, text: string, words: string[], row?: AddOn) {
    const press = verb === 'press';
    commands.push({
      id: 'personal-' + verb + (row ? '-' + row.id : ''), command: 'personal-' + verb,
      title: [{ text }], words: [text.toLowerCase(), ...words], icon: press ? 'star' : 'rename',
      on: true, key: press && row?.key ? 'personal-' + row.key : null,
      run: [['personal', { verb, id: row?.id, revision: row?.revision }]],
    });
  }
  add('new', 'New Add-on…', ['new add-on', 'make add-on', 'create addon', 'add button']);
  for (const row of addOns(state, features)) {
    const name = row.name.toLowerCase();
    if (row.on) add('press', row.name, ['run ' + name, 'add-on ' + name], row);
    add('menu', row.name + ' Menu…', ['change ' + name, 'manage add-on ' + name, 'rename ' + name, 'remove ' + name], row);
  }
  return commands;
}

export function privateFront(state: any) {
  return Array.isArray(state?.private) && state.private.some((row: any) => row?.active);
}
