// The windows of Margin's that close, kept out of Firefox's list of Recently Closed Windows (History; ⇧⌘N opens the last one
// again): it keeps a few (`browser.sessionstore.max_windows_undo`), so each page of Margin's closed pushed one of the person's
// own out. Its `sessions` API has that list, with no word of what kind of window each was: ours is one page or none, closed at
// the moment the browser says that window went.
import { api } from '../../background/store.ts';

type Closed = { lastModified: number, window?: { sessionId?: string, tabs?: unknown[] } };
type Sessions = { getRecentlyClosed(): Promise<Closed[]>, forgetClosedWindow(sessionId: string): Promise<void> };
const NEAR_MS = 400;
// (The list has it as the window goes, or once its page's last state is in.)
const LOOKS_MS = [0, 300];

let turn: Promise<void> = Promise.resolve();
/** One of Margin's windows closed just now: out of that list. One at a time, for several closed at once. */
export function forgetClosedWindow(at = Date.now(), sessions = (api as unknown as { sessions?: Sessions }).sessions): Promise<void> {
  turn = turn.then(async () => {
    for (const ms of sessions?.forgetClosedWindow ? LOOKS_MS : []) {
      if (ms) await new Promise((done) => { setTimeout(done, ms); });
      const its = (await sessions!.getRecentlyClosed()).find((c) => c.window?.sessionId && Math.abs(c.lastModified - at) < NEAR_MS && (c.window.tabs?.length ?? 0) < 2);
      if (its) return sessions!.forgetClosedWindow(its.window!.sessionId!);
    }
  }).catch(() => {});
  return turn;
}
