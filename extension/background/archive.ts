import type { TabRecord } from '../../types/margin';
import * as M from '../state/model.ts';
import { mutate, newId, now } from './store.ts';
import { closeTabs } from './closing.ts';
import { copyKeeps } from './app-link.ts';

// Close stale tabs and add them to the archive. Runs on wake, on a
// browser.alarms schedule when available, else (throttled) on tab activation.
// Only where the copy keeps its own tabs (background/app-link.ts copyKeeps): tabs in a window the app said it draws, in
// a copy it doesn't host. A tab that isn't open (kept) is in no such window: never (the app's archive is margin-core's).
// Not linked, in the person's own windows, or in a copy the app hosts: nothing.
export async function archiveStale() {
  let stale: TabRecord[] = [];
  await mutate((s) => {
    stale = M.staleTabs(s, now()).filter((t) => copyKeeps(t.windowId));
    return stale.length ? stale.reduce((st, tab) => M.archiveTab(st, M.archiveEntryForTab(st, tab, { id: newId(), closedAt: now() })), s) : s;
  });
  if (stale.length) console.log('[margin] archived', stale.length, 'tab(s)');
  // Archived above: their closes, heard, do nothing more.
  if (stale.length) await closeTabs(stale.map((t) => t.id), 'done').catch((err) => console.warn('[margin] archive', err));
  return stale.length;
}

let lastCheck = 0;
export function archiveStaleThrottled() {
  if (now() - lastCheck < 5 * 60_000) return;
  lastCheck = now();
  archiveStale();
}

export const ARCHIVE_ALARM = 'margin-archive';
