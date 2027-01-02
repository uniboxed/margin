// Margin's real page with a few spaces, each in a theme of its own, and Margin.app's part played here: a switch answered
// with that space's state and theme, its windows placed at the page area last told. For the switch between two themes
// (next-space.test.ts, bench-motion.ts, film-spaces.ts).
import type { Page } from 'playwright';
import { mountOverlay, stored } from './overlay-fixture.ts';
import { scaled } from '../support/wait.ts';
import { wearing, type MadeTheme } from '../../app/shared/ui/theme-names.ts';
import { cleanBuiltin, themePackage } from '../../scripts/build.ts';
import { W, icon } from '../ui/fixtures.ts';

/** `page`: one of Margin's own pages in front there (margin://…), no app's window. `kept`: its tabs not open since a
 *  restart, till it's switched to. `tabs`, `pins`: so many of its own, whatever the others have. */
export type Space = { id: string, theme: string, color?: string, background?: object | null, name?: string, emoji?: string, page?: 'settings' | 'brief' | 'themes', kept?: boolean, tabs?: number, pins?: boolean };
export const SPACES: Space[] = [
  { id: 'home', theme: 'arcadia', color: '#6c5ce7' },
  { id: 'work', theme: 'liquid-glass', color: '#0984e3' },
  { id: 'side', theme: 'arcadia', color: '#00b894' },
];
export type SpacesOptions = {
  spaces?: Space[], settings?: object,
  /** The space whose first two tabs are a split; the one with nothing in it. */
  split?: string, bare?: string,
  /** Each space with as many tabs, and pins, folders and favorites: a library somebody uses. */
  crowded?: boolean,
  /** So many tabs in each space (2; 60, crowded). */
  tabs?: number,
  /** Tab ids that are loading from the first drawing, even in a neighbouring space. */
  loading?: number[],
  /** The Mac's light or dark (none: the page's own as it's opened). */
  dark?: boolean,
  /** Themes a space here may be given besides (`app.wear`). */
  others?: string[], madeThemes?: MadeTheme[],
  /** The space shown first (the first one). */
  at?: string,
};

const WORDS = ['Quarterly plan', 'The quiet return of the film camera', 'Hydration chart: stiff dough to open crumb', 'Inbox', 'Lisbon in three days', 'Typeface shortlist', 'Ten-day forecast', 'Release notes', 'Issue 4127', 'Where to stay'];

/** The library as Margin.app says it with `at` the space shown: open tabs in each (its front row, `picks`) but `bare`. */
export function library(spaces: Space[], at: string, { settings = {}, split = '', bare = '', crowded = false, tabs, loading }: Omit<SpacesOptions, 'spaces'> = {}) {
  const s: any = stored(false);
  const open = s.openTabs;
  s.spaces = spaces.map(({ page: _, kept: __, tabs: ___, pins: ____, ...sp }, i) => ({ name: `Space ${i}`, emoji: '', ...sp }));
  s.settings = { ...s.settings, theme: 'arcadia', pageToolbar: false, spaceTransition: 'fade', ...settings };
  const base = Object.values(open.tabs as Record<string, any>)[0];
  open.tabs = {};
  open.tabSpace = {};
  s.pins = []; s.folders = []; s.archive = [];
  const fronts: Record<string, string> = {};
  const per = tabs ?? (crowded ? 60 : 2), apart = tabs ? 1000 : crowded ? 100 : 10;
  spaces.forEach((sp, i) => {
    if (sp.id === bare) return;
    for (let n = 0; n < (sp.tabs ?? per); n++) {
      const id = 100 + i * apart + n;
      open.tabs[id] = { ...base, id, index: i * per + n, url: `https://${sp.id}${n}.example/`, title: `${sp.id} page ${n}${crowded && n % 3 ? ` · ${WORDS[(n + i) % WORDS.length]}` : ''}`, ...(sp.page && !n ? { url: `margin://${sp.page}`, title: sp.page } : {}), active: sp.id === at && n === 0, mid: `t-${id}`, lastActive: 100 - n };
      open.tabSpace[id] = sp.id;
      if (loading?.includes(id)) open.tabs[id].loading = true;
      if (sp.kept && sp.id !== at) {
        const { url, title, mid } = open.tabs[id];
        open.keptTabs = { ...open.keptTabs, [mid]: { id: mid, url, title, favIconUrl: '', spaceId: sp.id, order: n, lastActive: 100 - n, keptAt: 1, why: 'app' } };
        delete open.tabs[id];
        delete open.tabSpace[id];
      }
      if (crowded) s.favicons[`https://${sp.id}${n}.example`] = icon([(40 + n * 37) % 256, (90 + i * 60 + n * 11) % 256, (200 + n * 71) % 256]);
    }
    fronts[sp.id] = `t-${100 + i * apart}`;
    if (!crowded || sp.pins === false) return;
    for (const f of [0, 1]) s.folders.push({ id: `f-${sp.id}-${f}`, spaceId: sp.id, name: ['Reading', 'Projects'][f], open: !f, pos: f * 5 });
    for (let n = 0; n < 9; n++) s.pins.push({ id: `p-${sp.id}-${n}`, spaceId: sp.id, url: `https://${sp.id}${n + 10}.example/pin`, title: WORDS[(n + i) % WORDS.length], pos: n < 6 ? n : n + 6, ...(n < 6 ? { folderId: `f-${sp.id}-${n < 3 ? 0 : 1}` } : {}) });
  });
  if (crowded) s.favorites = [0, 1, 2, 3, 4, 5].map((n) => ({ id: `fav-${n}`, url: `https://${spaces[0].id}${n + 20}.example/`, title: WORDS[n], pos: n }));
  const halves = spaces.findIndex((sp) => sp.id === split);
  s.splits = halves < 0 ? [] : [{ id: 'both', spaceId: split, panes: [`t-${100 + halves * 10}`, `t-${101 + halves * 10}`], ratio: 0.5 }];
  open.activeSpaceByWindow = { [W]: at };
  if ('activeSpaceByWindow' in s) s.activeSpaceByWindow = open.activeSpaceByWindow;
  return { ...s, picks: { spaces: fronts, afterClose: {}, splitWith: {} } };
}

/**
 * Margin's page with the app played: a switch answered with that space's state, then its theme (`app.theme` false: held).
 * The errors its script threw come back, as they come.
 */
export async function mountSpaces(page: Page, { spaces = SPACES, dark, others = [], madeThemes, at = spaces[0].id, ...options }: SpacesOptions = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const packages = Object.fromEntries([...new Set([...spaces.map((s) => s.theme), ...others])].map((id) => [id, themePackage(wearing(id, { madeThemes }).id)]));
  const states = Object.fromEntries(spaces.map((s) => [s.id, { ...library(spaces, s.id, options), madeThemes }]));
  // (Before the page's first question for a theme, which isn't asked twice; and before a drawing is made: its root closed.)
  // (Each with what Margin's build made of it, `[package, clean]`, as Margin.app answers for one of its own.)
  const asked = Object.fromEntries(Object.entries(packages).map(([id, p]) => [id, [JSON.stringify(p), JSON.stringify(cleanBuiltin(p))]]));
  await page.evaluate((asked) => {
    const w = window as any, attach = Element.prototype.attachShadow;
    w.themePackage = (id: string) => asked[id] ?? null;
    w.roots = new WeakMap();
    Element.prototype.attachShadow = function (o) { const r = attach.call(this, o); w.roots.set(this, r); return r; };
  }, asked);
  await mountOverlay(page);
  // (The window's own light or dark is the space's shown, as Margin.app turns its web view: MarginWindowController.followAppearance.)
  const mac = dark ?? await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const looks = Object.fromEntries(spaces.map((s) => [s.id, (s.background as any)?.appearance === 'dark' || (s.background as any)?.appearance !== 'light' && mac]));
  await page.exposeFunction('turnTo', (dark: boolean) => page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }));
  await page.evaluate(({ packages, states, spaces, looks, mac, bare, at }) => {
    const w = window as any;
    w.app = {
      theme: true, answers: true,
      themeOf: (id: string) => packages[spaces.find((s: any) => s.id === id)!.theme],
      tellTheme(id: string) {
        const theme = this.themeOf(id), worn = spaces.find((s: any) => s.id === id)!.theme;
        w.send('theme', { theme, ...(worn !== theme.id && { worn }) });
      },
      pageIn: (id: string) => spaces.find((s: any) => s.id === id)!.page ?? null,
      /** The space whose light or dark the window is in, and whether the page asked for it to be kept meanwhile; each of its asks. */
      at, kept: false, keeps: [] as boolean[],
      // (`turnsAfter`: so long after, in ms, as on a busy Mac.)
      turnsAfter: 0,
      turn() {
        if (this.kept || matchMedia('(prefers-color-scheme: dark)').matches === looks[this.at]) return;
        return this.turnsAfter ? new Promise((done) => setTimeout(() => done(w.turnTo(looks[this.at])), this.turnsAfter)) : w.turnTo(looks[this.at]);
      },
      // (The page area first, as Margin.app says it: its own page named, the window there or gone, then the state. To a space with
      // nothing in front, a window there stays; from one of its own pages, nothing is left there.)
      show(id: string) {
        const page = this.pageIn(id), none = id === bare && (!!this.page || this.none);
        if (none) { w.send('marginPage', { page: null }); w.send('pageHosted', { on: false }); w.send('pageState', { state: 'empty' }); w.send('groundHoles', { holes: [] }); w.send('hostedFrame', { rect: null }); }
        else if (page) { w.send('marginPage', { page }); w.send('pageHosted', { on: false }); w.send('pageState', { state: 'empty' }); w.send('groundHoles', { holes: [] }); w.send('hostedFrame', { rect: null }); }
        else if (this.page || this.none) { w.send('pageHosted', { on: true }); w.send('pageState', { state: 'loading', label: 'Page' }); w.send('marginPage', { page: null }); }
        this.page = page;
        this.none = none;
        this.at = id;
        void this.turn();
        w.send('state', { state: states[id] });
        if (this.theme) this.tellTheme(id);
      },
      // A space given another theme, as Margin.app says it (MarginWindowController.sendState): the window's light or dark first,
      // then the library with what the space has in that theme (`has`: none, its own ground), then the theme itself, `after` ms later.
      has: {} as Record<string, { background?: any, color?: string, painted?: boolean }>,
      after: 0,
      wear(id: string, theme: string) {
        const { background = null, color, painted } = this.has[theme] ?? {}, its = { theme, background, painted, ...(color === undefined ? {} : { color }) };
        Object.assign(spaces.find((s: any) => s.id === id)!, its);
        for (const s of Object.values(states) as any[]) s.spaces = s.spaces.map((sp: any) => (sp.id === id ? { ...sp, ...its } : sp));
        looks[id] = background?.appearance === 'dark' || background?.appearance !== 'light' && mac;
        void this.turn();
        w.send('state', { state: states[this.at] });
        if (id === this.at) setTimeout(() => this.tellTheme(id), this.after);
      },
      page: null as string | null, none: false,
      // Its windows placed at a page area: Margin's ground cut there (MarginWindowController.sayGroundHoles).
      place(g: any) {
        if (this.page || this.none) return;
        w.send('pageState', { state: 'shown' });
        const { insets: i, container: c } = g;
        const rects = g.panes?.map((p: any) => p.rect) ?? [[i.left, i.top, c.width - i.left - i.right, c.height - i.top - i.bottom]];
        w.send('groundHoles', { holes: rects.map((rect: number[]) => ({ rect, radii: g.panes ? [0, 0, 0, 0] : g.radii })) });
        w.send('hostedFrames', { frames: g.panes ? rects.map((rect: number[], i: number) => ({ role: 'pane', focused: !i, rect })) : [] });
        w.send('hostedFrame', { rect: rects[0] });
      },
      asked: [] as { spaceId: string, layout: any, at: number, kept: boolean }[],
      layouts: [] as any[],
      /** The page area last told. */
      area: () => w.laidOut,
      /** What the page told of a follow of its page area (`sidebar.resizing`), with the layouts told in it. */
      follows: [] as { on: boolean, keep: any, at: number, layouts: number }[],
    };
    const own = w.webkit.messageHandlers.margin.postMessage;
    w.webkit.messageHandlers.margin.postMessage = async (m: any) => {
      if (m.op === 'send' && m.type === 'setSpace') {
        w.app.asked.push({ spaceId: m.payload.spaceId, layout: m.payload.layout ?? null, at: performance.now(), kept: w.app.kept });
        if (w.app.answers) setTimeout(() => { const from = w.app.page || w.app.none; w.app.show(m.payload.spaceId); if (from && !w.app.page && !w.app.none) setTimeout(() => w.app.place(w.app.area()), w.app.opening ?? 75); else w.app.place(w.app.area()); w.app.shownAt = performance.now(); w.app.answered = true; w.app.shown?.(m.payload.spaceId); }, w.app.latency ?? 0);
      }
      if (m.op === 'send' && m.type === 'setSpaceTheme') w.app.wear(m.payload.spaceId, m.payload.theme ?? 'arcadia');
      if (m.op === 'appearance' && 'hold' in m) { w.app.kept = m.hold; w.app.keeps.push(m.hold); void w.app.turn(); return true; }
      if (m.op === 'layout') { const g = m.geometry ?? JSON.parse(m.json); w.app.layouts.push(g); w.app.laid?.(g); if (w.app.answered && g.panes) setTimeout(() => w.app.place(w.app.area()), 0); } // (a split's windows go where its panes are laid out)
      if (m.op === 'perform' && m.name === 'sidebar.resizing') w.app.follows.push({ on: m.arg.on, keep: m.arg.keep ?? null, at: performance.now(), layouts: w.app.layouts.length });
      return own(m);
    };
    w.send('systemAppearance', { dark: mac });
    w.app.show(at);
    // A two-finger swipe as Margin.app hands it to the page (DevHooks.swift devSwipe): toward the next space (1) or back.
    // (Its lift with the fingers' moves on the trackpad's own clock, 16 ms apart, as Margin.app tells them
    // (MarginWindowController.wheelPhase): a page drawn slowly on a busy machine heard one move in the last 100 ms of a
    // quick swipe, took it for fingers at rest, and the space sprang back.)
    let moved: { tail: [number, number][], since: number } | null = null;
    w.phase = (phase: string, told = {}) => { moved = null; w.marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase, ...told })); };
    w.frame = () => new Promise((r) => requestAnimationFrame(r));
    w.wheel = (dx: number) => {
      moved = null;
      const r = document.querySelector('[m-swipe="spaces"]')!.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.6;
      const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: dx, deltaY: 0, clientX: x, clientY: y });
      if (w.tick) Object.defineProperty(e, 'timeStamp', { value: performance.now() }); // (film-spaces.ts holds the page's clock)
      (document.elementFromPoint(x, y) ?? document.body).dispatchEvent(e);
    };
    w.swipe = async (dir: number, moves = 10) => {
      w.phase('mayBegin'); w.phase('began');
      const tail: [number, number][] = [];
      for (let i = 0; i < moves; i++) {
        await w.frame();
        w.wheel(dir * (14 + i * 3));
        tail.push([i * 16, (tail.at(-1)?.[1] ?? 0) + dir * (14 + i * 3)]);
      }
      await w.frame();
      moved = { tail, since: performance.now() };
    };
    w.lift = () => {
      const up = moved && moved.tail.length * 16 + performance.now() - moved.since; // (resting since, if it was left there)
      w.phase('ended', moved ? { up, now: up, n: moved.tail.length, dx: moved.tail.at(-1)?.[1] ?? 0, dy: 0, tail: moved.tail } : {});
      w.phase('momentum');
      w.phase('momentumEnd');
    };
  }, { packages, states, spaces, looks, mac, bare: options.bare ?? '', at });
  return errors;
}

export const WAIT = { timeout: scaled(8000) };
/** The space `id` drawn ahead in its own theme, nothing going on. (Its state is the page's at the touch.) */
export const made = (page: Page, id = 'work') => page.waitForFunction((id) => {
  const w = window as any, { drawnAhead, swapsPending } = w.marginApp.stats();
  return !swapsPending && drawnAhead.some((d: any) => d.space === id && d.theme === w.app.themeOf(id).id);
}, id, WAIT);
/** The page draws the theme `id` itself, nothing of a switch left. */
export const drawnIn = (page: Page, id: string) => page.waitForFunction((id) => {
  const s = (window as any).marginApp.stats();
  return s.themeDrawn === id && !s.swapsPending && !document.querySelector('.m-swiping, .m-swipe-ghost')
    && [...document.querySelectorAll('margin-next-space')].every((el) => el.hasAttribute('m-ready') || getComputedStyle(el).visibility === 'hidden');
}, id, WAIT);
