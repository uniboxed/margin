// What Margin.app's overlay says about the window's pages, besides the state
// (app/shared/host/overlay.ts; Margin 2 Phase 2 step 7): its notices and the
// trackpad gestures' feedback, both told by the copy (docs/PROTOCOL.md `push`)
// or found by the overlay itself (a switch it asked for that didn't happen).
// Pure: no DOM, no browser API; the overlay gives it the runtime's setUi.

import { NOTICES, fillNotice, isNotice, switchFailure } from '../../../extension/shared/notices.ts';
import type { Geometry } from './host.ts';

/**
 * One notice at a time, in the theme's guarded `notice` part with Margin's
 * words (shared/notices.ts). A question stays until it's answered, closed or
 * its time is over, the next one waiting its turn; a plain message gives way to
 * whatever comes, and waits behind a question no longer than it would have
 * stood itself. One that `yields` stands aside for any other and comes back.
 * It goes when one of its buttons is pressed (`run`: the copy is told, as
 * `noticeAction`), after its time, or, for a notice about one tab's page,
 * once that tab has been the window's tab in front and no longer is
 * (`front`).
 *
 * `show(view)`: the runtime's notice (null: none). `send(type, payload)`: a
 * request to the copy (the host's send). `frontTab()`: the window's tab in
 * front now, if known. `local(kind, action)`: a button of one of the
 * overlay's own notices (shared/notices.ts `local`), which never goes to the copy.
 * */
export function createAppNotices({ show, send, frontTab = () => null, local = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now }: {
  show: (notice: { id: string, text: string, actions: { id: string, label: string, primary?: boolean }[] } | null) => void,
  send: (type: string, payload: Record<string, any>) => unknown,
  frontTab?: () => number | null,
  local?: (kind: string, action: string, values?: Record<string, unknown>) => void,
  setTimer?: (fn: () => void, ms: number) => any,
  clearTimer?: (timer: any) => void,
  now?: () => number,
}) {
  type Up = { id: string, kind: string, tabId: number | null, front: boolean, values?: Record<string, unknown> };
  let current: Up | null = null;
  // What waits its turn, in the order it came: `until`, a plain message's end (it's stale after that).
  let waiting: { kind: string, tabId: number | null, values?: Record<string, unknown>, until: number }[] = [];
  let timer: unknown = null; // (setTimer's)
  let count = 0;
  const question = (kind: string) => NOTICES[kind].actions.some((a) => a.id !== 'ok');
  const viewOf = (c: { id: string, kind: string, values?: Record<string, unknown> }) => ({ id: c.id, text: fillNotice(NOTICES[c.kind].text, c.values), actions: NOTICES[c.kind].actions.map((a) => ({ ...a, label: fillNotice(a.label, c.values) })) });
  // Gone: the next one's turn, else none.
  function clear() {
    clearTimer(timer);
    timer = null;
    const had = current;
    current = null;
    waiting = waiting.filter((w) => w.until > now() && (w.tabId == null || frontTab() == null || frontTab() === w.tabId));
    const at = Math.max(0, waiting.findIndex((w) => !NOTICES[w.kind].yields));
    const [next] = waiting.splice(at, 1);
    if (next) up(next.kind, next.tabId, next.values);
    else if (had) show(null);
  }
  // An overlay's own question let go by the person (its time out, closed): its `expires` action told.
  function unanswered(c: Up | null) {
    const words = c ? NOTICES[c.kind] : null;
    if (c && words?.local && words.expires) local(c.kind, words.expires, c.values);
  }
  function up(kind: string, tabId: number | null, values?: Record<string, unknown>) {
    clearTimer(timer);
    const id = `${kind}#${++count}`;
    current = { id, kind, tabId, front: tabId != null && frontTab() === tabId, ...(values ? { values } : {}) };
    show(viewOf(current));
    timer = setTimer(() => {
      if (current?.id !== id) return;
      const had = current;
      clear();
      unanswered(had);
    }, NOTICES[kind].ms);
  }
  function put(kind: unknown, tabId: unknown = null, values?: Record<string, unknown>) {
    if (!isNotice(kind)) return false;
    const its = kind as string, words = NOTICES[its];
    const tab = words.tab && Number.isInteger(tabId) ? (tabId as number) : null;
    waiting = waiting.filter((w) => w.kind !== its);
    const wait = (w: { kind: string, tabId: number | null, values?: Record<string, unknown> }) => { waiting.push({ ...w, until: question(w.kind) ? Infinity : now() + NOTICES[w.kind].ms }); };
    if (current && current.kind !== its) {
      if (words.yields || question(current.kind) && !NOTICES[current.kind].yields) { wait({ kind: its, tabId: tab, values }); return true; }
      if (NOTICES[current.kind].yields) wait(current);
    }
    up(its, tab, values);
    return true;
  }
  return {
    /**
     * What the copy pushed for this window: `notice { kind, tabId }`. (Its own switches' `switch-failed` went with
     * its next/previous keys, step f.) Whether a notice went up.
     * */
    push(msg: any) {
      // The overlay's own notices are never the copy's to say.
      if (msg?.type === 'notice') return NOTICES[msg.kind]?.local ? false : put(msg.kind, msg.tabId);
      return false;
    },
    /** A switch this overlay asked for didn't happen; `reason`: its request's error. */
    switchFailed(reason: unknown) {
      const kind = switchFailure(reason);
      return kind ? put(kind) : false;
    },
    /** The window's tab in front, as the copy's windows or state say it now. */
    front(tabId: number | null | undefined) {
      if (!current || current.tabId == null || tabId == null) return;
      if (tabId === current.tabId) current.front = true;
      else if (current.front) clear();
    },
    /**
     * One of its buttons, pressed (the runtime's notice.run, through the
     * host's perform): closed, and the copy told what was chosen. Closed
     * with no button (`closed`: the theme's close, the runtime's
     * notice.close): nothing chosen; an overlay's own question says so.
     * */
    run(arg: { id?: string, action?: string, closed?: boolean }) {
      if (!current || arg?.id !== current.id) return false;
      const { kind, tabId, values } = current;
      if (arg.closed === true) {
        const had = current;
        clear();
        unanswered(had);
        return true;
      }
      clear();
      // The overlay's own: its buttons are the overlay's (`local`); the copy hears nothing.
      if (NOTICES[kind].local) local(kind, String(arg.action ?? ''), values);
      else void send('noticeAction', { notice: kind, action: String(arg.action ?? ''), ...(tabId != null ? { tabId } : {}) });
      // (Don't show again is Margin's own setting too: its switch in Settings, which every copy of the extension follows.)
      if (kind === 'new-tab-setting' && arg.action === 'never') void send('updateSettings', { patch: { newTabHint: false } });
      return true;
    },
    /** One of the overlay's own notices (`local` in shared/notices.ts), put up, its values filled in (fillNotice). */
    say(kind: string, values?: Record<string, unknown>) { return NOTICES[kind]?.local ? put(kind, null, values) : false; },
    /** The notice up now, as the runtime draws it (for a runtime made again: a new theme). */
    view: () => (current ? viewOf(current) : null),
    /** Which notice is up, and about which tab. */
    get current() { return current ? { kind: current.kind, tabId: current.tabId } : null; },
    destroy: () => {
      clearTimer(timer);
      current = null;
      waiting = [];
    },
  };
}

// The trackpad gestures Margin runs in pages (content/trackpad.ts): their
// feedback, told by the page through the copy (`push` `gesture`) and drawn by
// the theme (the view model's `gesture`). A gesture's last word goes after
// a moment (a lifted pull reloads, a swipe goes back or forward: the loading
// indicator takes over); one let go of before it would do anything goes back
// out (`leaving`, GESTURE_LEAVE_MS); one whose updates stop (a word lost on
// the way, the page gone) goes after STALE_MS.
// Only a change of what it is (its kind, state, way) is `set` (the UI drawn
// again); how far it's gone goes to `progress` with every word, eased there
// every frame without drawing anything again (ui/gesture-motion.ts; seen
// 2026-11-08: it looked jumpy).
export const GESTURE_DONE_MS = 450;
export const GESTURE_LEAVE_MS = 220;
export const GESTURE_STALE_MS = 1000;

/** Where the page a gesture is in lies in the theme's page card, as insets from its edges (under its toolbar; a split's
 * pane: `pane`, its item): the badge comes in at that page's edge. */
export function gestureInsets(g: Pick<Geometry, 'insets' | 'outer' | 'container' | 'panes'>, pane: string | null = null) {
  const at = pane == null ? undefined : g.panes?.find((p) => p.id === pane)?.rect;
  const page = at ? { left: at[0], top: at[1], right: g.container.width - at[0] - at[2], bottom: g.container.height - at[1] - at[3] } : g.insets;
  const from = (side: 'left' | 'top' | 'right' | 'bottom') => Math.max(0, Math.round(page[side] - g.outer[side]));
  return { left: from('left'), top: from('top'), right: from('right'), bottom: from('bottom') };
}

/**
 * `set(gesture)`: the runtime's `gesture` (null: none). `progress(value, fresh)`: how far it's gone (0 to 1), `fresh`
 * for a gesture just shown (it starts from there).
 * */
export function createGestureFeedback({ set, progress: moved = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }: { set: (gesture: { kind: 'pull' | 'swipe', state: 'pulling' | 'armed' | 'done' | 'leaving', progress: number, direction: number } | null) => void, progress?: (value: number, fresh: boolean) => void, setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (timer: any) => void }) {
  let shown: { kind: 'pull' | 'swipe', state: 'pulling' | 'armed' | 'done' | 'leaving', progress: number, direction: number } | null = null;
  let timer: any = null; // (setTimer's: the caller's own timers in tests)
  const off = () => {
    clearTimer(timer);
    timer = null;
    if (shown) set((shown = null));
    moved(0, true);
  };
  return {
    /** A page's gesture as it goes: { kind, state: 'idle' | 'pulling' | 'armed' | 'trigger', progress, direction }. */
    push(msg: any) {
      const kind = msg?.kind === 'pull' || msg?.kind === 'swipe' ? msg.kind : null;
      if (!kind || msg.state === 'idle' || !['pulling', 'armed', 'trigger'].includes(msg.state)) {
        // Let go of before it would do anything: back out, not gone at once.
        if (!shown || shown.state === 'done' || shown.state === 'leaving') return shown?.state === 'leaving' ? undefined : off();
        clearTimer(timer);
        set((shown = { ...shown, state: 'leaving' }));
        moved(0, false);
        timer = setTimer(off, GESTURE_LEAVE_MS);
        return;
      }
      clearTimer(timer);
      const done = msg.state === 'trigger';
      const progress = done ? 1 : Math.max(0, Math.min(1, Number(msg.progress) || 0));
      const next = { kind, state: done ? 'done' : msg.state, progress, direction: kind === 'swipe' ? (Number(msg.direction) > 0 ? 1 : -1) : 0 };
      const fresh = !shown || shown.kind !== next.kind || shown.state === 'leaving';
      const changed = fresh || shown!.state !== next.state || shown!.direction !== next.direction; // (not fresh: one shown)
      moved(progress, fresh);
      shown = next;
      if (changed) set(shown);
      timer = setTimer(off, done ? GESTURE_DONE_MS : GESTURE_STALE_MS);
    },
    clear: off,
    get shown() { return shown; },
  };
}
