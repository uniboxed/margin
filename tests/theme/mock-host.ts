// A mock host (app/shared/ui/host.ts Host), for the theme tests: a state set
// by hand, every request, layout and host action recorded.
import type { Geometry } from '../../app/shared/ui/host.ts';
import { createToolbarTints } from '../../app/shared/ui/toolbar-tint.ts';
import { createPageHistory } from '../../app/shared/ui/page-history.ts';

/**
 * @param options `replies`: what a request of each type answers
 */
export function createMockHost({ state = null, windowId = 1, tabId = null, platform = { browser: 'chrome', os: 'linux' }, mode = 'inpage', inNewTab = false, focusLauncherAtMount = undefined, replies = {} }: {
  state?: any, windowId?: number | null, tabId?: number | null,
  platform?: { browser: string, os: string, marginFullscreen?: boolean },
  mode?: 'fullscreen' | 'windowed' | 'inpage', inNewTab?: boolean,
  focusLauncherAtMount?: boolean,
  replies?: Record<string, (payload: any) => any>,
} = {}) {
  let current = state;
  const listeners = new Set<any>();
  const host = {
    toolbarTints: createToolbarTints(),
    pageHistory: createPageHistory(),
    sent: [] as { type: string, payload: any }[],
    layouts: [] as Geometry[],
    performed: [] as { name: string, arg: any }[],
    /** The palette's picks told to the host (what was typed, the row's key: Margin.app's core learns them). */
    picks: [] as [string, string][],
    platform,
    windowId,
    tabId,
    mode,
    inNewTab,
    focusLauncherAtMount,
    getState: () => current,
    onState(cb: (state: any) => void) { listeners.add(cb); return () => listeners.delete(cb); },
    async send(type: string, payload: any = {}) {
      host.sent.push({ type, payload });
      return replies[type]?.(payload);
    },
    reportLayout(geometry: Geometry) { host.layouts.push(geometry); },
    perform(name: string, arg?: any) { host.performed.push({ name, arg }); return true; },
    picked(query: string, key: string) { host.picks.push([query, key]); },
    /** Margin's history (Margin.app's): what was typed asked for, the pages forgotten (a row's ✕), the ranges cleared. */
    historyAsked: [] as string[],
    forgotten: [] as string[],
    cleared: [] as string[],
    searchHistory(query: string) { host.historyAsked.push(query); },
    forgetHistory(url: string) {
      host.forgotten.push(url);
      if (current?.history) host.setState({ ...current, history: { ...current.history, rows: current.history.rows.filter((r: { url: string }) => r.url !== url) } });
    },
    async clearHistory(range: string) { host.cleared.push(range); return 0; },
    // Test controls.
    setState(next: any) { current = next; for (const cb of [...listeners]) cb(current); },
    update(fn: (state: any) => any) { host.setState(fn(current)); },
  };
  return host;
}
