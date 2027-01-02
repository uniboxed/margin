// Private tabs and windows, kept out of Margin in ONE place (⌘⇧N, the person's own private windows too). Once the person allows
// this extension in private windows, the browser tells it of every one of them by the same events, calls and page messages as
// of any other. Here, in front of all of that, they're left out: the rest of the background uses the browser through `api`
// (store.ts), where a private tab or window isn't there. It's in no list and no event, a call for it is refused before the
// browser hears it, its page's messages are answered here and never reach a handler, and nothing about it is pushed to
// Margin.app (`mayPush`). The browser itself (`raw`) is for private-pages.ts, which owns the private pages Margin opened, and
// for the few asks of handlers.ts that have to do with private windows.
//
// What's known of a tab or window here: whether it's private, by its number. Never its address or title, nothing written.
// In a browser that doesn't let this extension into private windows (`access` false: as it's installed) nothing waits.

const REFUSED = 'Margin leaves private pages alone';
/** No window of this extension's has the keys (`windows.WINDOW_ID_NONE`): what a private window getting them is said as. */
const NO_WINDOW = -1;
// The first look at what's open, or one at a tab nobody told of yet: never waited for longer (Safari can lose an answer).
const LOOK_MS = 1500;
const within = <T>(ms: number, p: Promise<T>): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.catch(() => null), new Promise<null>((done) => { timer = setTimeout(() => done(null), ms); })]).finally(() => clearTimeout(timer));
};

type Fn = (...args: any[]) => any;
type Named = { tabs: number[], windows: number[], isPrivate: boolean };
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

export type PrivateGate = ReturnType<typeof createPrivateGate>;
export function createPrivateGate(raw: MarginBrowserApi) {
  // Number → whether it's private. (A few bytes each; a browser gives no number twice while this background runs.)
  const tabs = new Map<number, boolean>();
  const windows = new Map<number, boolean>();
  function learnTab(tab: any) {
    if (typeof tab?.incognito !== 'boolean') return;
    if (isId(tab.id)) tabs.set(tab.id, tab.incognito);
    if (isId(tab.windowId)) windows.set(tab.windowId, tab.incognito);
  }
  function learnWindow(win: any) {
    if (typeof win?.incognito === 'boolean' && isId(win.id)) windows.set(win.id, win.incognito);
    for (const tab of Array.isArray(win?.tabs) ? win.tabs : []) learnTab(tab);
  }
  const isPrivateTab = (id: unknown) => tabs.get(id as number) === true;
  const isPrivateWindow = (id: unknown) => windows.get(id as number) === true;
  const tabHidden = (tab: any) => { learnTab(tab); return tab?.incognito === true || isPrivateTab(tab?.id) || isPrivateWindow(tab?.windowId); };
  const windowHidden = (win: any) => { learnWindow(win); return win?.incognito === true || isPrivateWindow(win?.id); };

  // ---- whether this extension is let into private windows ---------------------------------------
  // The person's switch, which starts the extension again when it's flipped. Null: not known, its answer lost or still to come
  // (then every tab is looked at). Never said as no: Margin.app would give up the private pages it has.
  let access: boolean | null = null;
  const shut = () => access === false;
  async function askAccess(): Promise<boolean | null> {
    if (typeof raw?.extension?.isAllowedIncognitoAccess !== 'function') return access = false;
    const asked = (async () => raw.extension!.isAllowedIncognitoAccess!())();
    const known = asked.then((yes) => { access = typeof yes === 'boolean' ? yes : null; return access; }, () => access = null);
    return within(LOOK_MS, known);
  }
  if (typeof raw?.extension?.isAllowedIncognitoAccess !== 'function') access = false;
  // What's open as this background starts, looked at once: from then on each new tab and window says itself what it is.
  const ready: Promise<unknown> = shut() ? Promise.resolve() : within(LOOK_MS, askAccess().then(async () => {
    if (shut()) return;
    const [open, wins] = await Promise.all([
      Promise.resolve(raw.tabs?.query?.({})).catch(() => null), Promise.resolve(raw.windows?.getAll?.()).catch(() => null),
    ]);
    for (const tab of open ?? []) learnTab(tab);
    for (const win of wins ?? []) learnWindow(win);
  }));

  // ---- is it private? ----------------------------------------------------------------------------
  const unknown = ({ tabs: t, windows: w }: Named) => t.some((id) => !tabs.has(id)) || w.some((id) => !windows.has(id));
  const known = (n: Named) => n.isPrivate || n.tabs.some(isPrivateTab) || n.windows.some(isPrivateWindow);
  /** At once where it can be told; else once the browser has said. One the browser no longer knows: not private (a number only). */
  function isPrivate(n: Named): boolean | Promise<boolean> {
    if (known(n)) return true;
    if (shut() || !unknown(n)) return false;
    return (async () => {
      await ready;
      if (shut()) return known(n);
      await Promise.all([
        ...n.tabs.filter((id) => !tabs.has(id)).map((id) => within(LOOK_MS, Promise.resolve(raw.tabs.get(id)).then(learnTab))),
        ...n.windows.filter((id) => !windows.has(id)).map((id) => within(LOOK_MS, Promise.resolve(raw.windows.get(id)).then(learnWindow))),
      ]);
      return known(n);
    })();
  }

  // ---- events -------------------------------------------------------------------------------------
  // What an event is about: the tab or window it brings, or their numbers (tabs.onRemoved, webNavigation's details …).
  function named(space: string, args: unknown[]): Named {
    const n: Named = { tabs: [], windows: [], isPrivate: false };
    const its = (o: Record<string, unknown>, keys: string[], into: number[]) => { for (const k of keys) if (isId(o[k])) into.push(o[k]); };
    for (const arg of args) {
      if (isId(arg)) { if (space === 'windows') n.windows.push(arg); else if (space === 'tabs') n.tabs.push(arg); continue; }
      if (!arg || typeof arg !== 'object') continue;
      const o = arg as Record<string, unknown>;
      if (typeof o.incognito === 'boolean') { if (space === 'windows') learnWindow(o); else learnTab(o); n.isPrivate ||= o.incognito; }
      its(o, ['tabId', 'sourceTabId'], n.tabs);
      its(o, ['windowId', 'newWindowId', 'oldWindowId'], n.windows);
      if (isId(o.id)) (space === 'windows' ? n.windows : n.tabs).push(o.id);
    }
    // (A tab that's known says it for its window.)
    if (n.tabs.length && n.tabs.every((id) => tabs.has(id))) n.windows = n.windows.filter((id) => windows.has(id));
    return n;
  }
  // The events that had to wait, and the ones after them, in the order they came.
  let turn: Promise<unknown> | null = null;
  const wrapped = new WeakMap<object, object>(); // the browser's event → ours, the same one each time it's asked for
  function eventOf(space: string, name: string, its: any) {
    const made = wrapped.get(its);
    if (made) return made;
    const heard = new Map<Fn, Fn>();
    const listens = (fn: Fn): Fn => (...args) => {
      const go = (hidden: boolean) => (!hidden ? fn(...args) : name === 'onFocusChanged' ? fn(NO_WINDOW) : undefined);
      const n = named(space, args);
      const is = space === 'commands' && args[1] == null ? inFront() : isPrivate(n);
      if (typeof is === 'boolean' && !turn) return go(is);
      const mine = (turn ?? Promise.resolve()).then(() => is).then(go);
      const last = turn = mine.catch(() => {}).then(() => { if (turn === last) turn = null; });
      return mine;
    };
    const ours = {
      addListener(fn: Fn, ...rest: unknown[]) {
        if (heard.has(fn)) return;
        heard.set(fn, space === 'runtime' ? pageSays(fn) : listens(fn));
        return its.addListener(heard.get(fn), ...rest);
      },
      removeListener(fn: Fn) {
        const mine = heard.get(fn);
        heard.delete(fn);
        return its.removeListener?.(mine ?? fn);
      },
      hasListener: (fn: Fn) => heard.has(fn),
    };
    wrapped.set(its, ours);
    return ours;
  }
  /** A key's command with no word of its tab (Safari's): whether the window in front is a private one. */
  function inFront(): boolean | Promise<boolean> {
    if (shut() || typeof raw.windows?.getLastFocused !== 'function') return false;
    return within(LOOK_MS, Promise.resolve(raw.windows.getLastFocused())).then((win) => !!win && windowHidden(win));
  }

  // ---- a page's messages ------------------------------------------------------------------------
  // A private page's: answered here, that Margin isn't there (`private`: content/core.ts stands aside for good), no handler run
  // but private-pages.ts's own (`asks`), which takes the word of Margin's own pages alone.
  const asks = new Map<string, (message: any, tabId: number) => boolean | Promise<boolean>>();
  const answers: Record<string, unknown> = {
    hello: { private: true, tabId: null, windowId: null, instanceId: null, app: null, since: null },
    newTabPage: { app: false },
  };
  const pageSays = (fn: Fn): Fn => (message, sender, answer) => {
    if (!sender?.tab || !tabHidden(sender.tab)) return fn(message, sender, answer);
    const type = String(message?.type), own = isId(sender.tab.id) ? asks.get(type)?.(message, sender.tab.id) : undefined;
    if (typeof own === 'object') {
      void own.then((result) => answer?.({ ok: true, result }));
      return true;
    }
    answer?.({ ok: true, result: own ?? answers[type] ?? null });
    return false;
  };

  // ---- calls ----------------------------------------------------------------------------------------
  const refuse = () => Promise.reject(new Error(REFUSED));
  const numbers = (v: unknown) => (Array.isArray(v) ? v : [v]).filter(isId);
  // What a call is for, told from what it's given, before the browser hears it. Null: told from its answer (below).
  const asksFor: Record<string, (name: string, args: any[]) => Named | null> = {
    tabs(name, [first, second]) {
      if (name === 'query' || name === 'get' || name === 'getCurrent') return null;
      if (name === 'create') return { tabs: numbers(first?.openerTabId), windows: numbers(first?.windowId), isPrivate: false };
      // (No window named: the one in front, whatever it is.)
      if (name === 'captureVisibleTab') return { tabs: [], windows: numbers(first), isPrivate: !isId(first) && !shut() };
      return { tabs: numbers(first), windows: numbers(second?.windowId), isPrivate: false };
    },
    windows(name, [first]) {
      if (/^get/.test(name)) return null;
      // (A private window is made by private.ts and private-pages.ts alone.)
      if (name === 'create') return { tabs: numbers(first?.tabId), windows: [], isPrivate: first?.incognito === true };
      return { tabs: [], windows: numbers(first), isPrivate: false };
    },
    scripting: (_name, [first]) => ({ tabs: numbers(first?.target?.tabId), windows: [], isPrivate: false }),
    webNavigation: (_name, [first]) => ({ tabs: numbers(first?.tabId), windows: [], isPrivate: false }),
  };
  // An answer without the private ones: a list shorter, one that is private refused.
  const shown = (space: string, name: string, answer: any) => {
    const hidden = space === 'windows' ? windowHidden : tabHidden;
    if (Array.isArray(answer)) return answer.filter((one) => !hidden(one));
    if (!/^get/.test(name) || answer == null || typeof answer !== 'object') return answer;
    if (hidden(answer)) throw new Error(REFUSED);
    return answer;
  };
  const calls = new WeakMap<Fn, Fn>();
  function callOf(space: string, name: string, its: Fn) {
    const made = calls.get(its);
    if (made) return made;
    const ours: Fn = (...args) => {
      const call = () => its.apply((raw as any)[space], args);
      const n = asksFor[space]?.(name, args) ?? null;
      if (!n) {
        if (space === 'windows' ? isPrivateWindow(args[0]) : isPrivateTab(args[0])) return refuse();
        return Promise.resolve(call()).then((answer) => shown(space, name, answer));
      }
      const is = isPrivate(n);
      if (typeof is === 'boolean') return is ? refuse() : call();
      return is.then((hidden) => (hidden ? refuse() : call()));
    };
    calls.set(its, ours);
    return ours;
  }

  // ---- the browser, as the rest of the background has it -------------------------------------------------
  // (Looked up in the browser's own object each time: what it doesn't have isn't here either.)
  const EVENTS = new Map([['tabs', /^on[A-Z]/], ['windows', /^on[A-Z]/], ['webNavigation', /^on[A-Z]/], ['commands', /^on[A-Z]/], ['runtime', /^onMessage$/], ['scripting', /^on[A-Z]/]]);
  const spaces = new Map<string, object>();
  const spaceOf = (space: string) => {
    const made = spaces.get(space);
    if (made) return made;
    const ours = new Proxy({}, {
      get(_, key) {
        const real = (raw as any)[space], its = real?.[key];
        if (typeof key === 'string' && EVENTS.get(space)?.test(key) && its?.addListener) return eventOf(space, key, its);
        if (typeof its !== 'function') return its;
        return space in asksFor ? callOf(space, String(key), its) : calls.get(its) ?? (calls.set(its, its.bind(real)), calls.get(its));
      },
      has: (_, key) => key in ((raw as any)[space] ?? {}),
      set: (_, key, value) => Reflect.set((raw as any)[space], key, value),
    });
    spaces.set(space, ours);
    return ours;
  };
  const api = raw && new Proxy({}, {
    get: (_, key) => (EVENTS.has(key as string) && (raw as any)[key] ? spaceOf(key as string) : (raw as any)[key]),
    has: (_, key) => key in raw,
    set: (_, key, value) => Reflect.set(raw, key, value),
  }) as MarginBrowserApi;

  return {
    api,
    /** The browser itself, private tabs and windows included: private-pages.ts and handlers.ts only (tests/private-gate.test.ts). */
    raw,
    /** What a private page's message of a kind is answered (private-pages.ts, of its own pages). */
    asks,
    /** Whether the person lets this extension into private windows, asked of the browser again. Null: it didn't say. */
    askAccess,
    /** …as last heard (null: not known), and once it has been asked at this start. */
    access: () => access,
    ready: () => ready,
    isPrivateTab,
    isPrivateWindow,
    /** Whether a push may go to Margin.app (link.ts): none that names a private tab or window. */
    mayPush: (windowId: number | null | undefined, msg: Record<string, unknown>) => !isPrivateWindow(windowId) && !isPrivateWindow(msg?.windowId) && !isPrivateTab(msg?.tabId),
    /** How many private windows are open, whoever opened them: their number, nothing else (`hostWindows`). */
    async count(): Promise<number> {
      if (shut()) return 0;
      const wins = await within(LOOK_MS, Promise.resolve(raw.windows?.getAll?.()));
      return (wins ?? []).filter((win) => windowHidden(win)).length;
    },
  };
}
