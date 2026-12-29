// Margin's own window with a library that has everything the tab keys go through, and margin-core's part played here: a
// pin or favorite opened gets its page, a page switched to comes in front, each said by a new state. For
// tab-keys.test.ts.
import type { Page } from 'playwright';
import { mountOverlay } from './overlay-fixture.ts';
import { smallState, W } from '../ui/fixtures.ts';
import { toStorage } from '../../extension/shared/stored.ts';
import { themePackage } from '../../scripts/build.ts';

export type KeysOptions = {
  theme?: string, settings?: object, dark?: boolean,
  /** How long the core takes to have a page in front, in ms. */
  lag?: number,
  /** So many favorites (4), pins outside the folders (2) and tabs (3). */
  favorites?: number, loose?: number, tabs?: number,
  /** The rows whose page is open from the start: `f0`, `a`, … ; the row in front (a tab's: its item, `t-10`). */
  open?: string[], front?: string,
  /** A split of these items (an open pin's or favorite's: `t-<its id>`). */
  split?: string[],
};

const TITLES = ['Inbox', 'Calendar for the whole week', 'The quiet return of the film camera', 'Issue 4127', 'Lisbon in three days'];

/** The rows as the sidebar has them: the favorites f0…, the pins a, folder Reading open (b, its folder Later open (c), d),
 *  folder Projects closed (e, its folder Old (f)), then the loose ones p1…; the tabs t-10… (the newest first). */
export function keysLibrary({ settings = {}, favorites = 4, loose = 2, tabs = 3, open = [], front = 't-10', split = [] }: KeysOptions = {}) {
  const s: any = smallState();
  const pin = (id: string, pos: number, folderId?: string) => ({ id, spaceId: 'home', url: `https://${id}.example/`, title: `Pin ${id}: ${TITLES[pos % TITLES.length]}`, pos, ...(folderId ? { folderId } : {}) });
  const folder = (id: string, name: string, pos: number, open: boolean, parentId?: string) => ({ id, spaceId: 'home', name, open, pos, ...(parentId ? { parentId } : {}) });
  s.settings = { ...s.settings, sidebarPinnedOpen: true, ...settings };
  s.favorites = Array.from({ length: favorites }, (_, n) => ({ id: `f${n}`, url: `https://f${n}.example/`, title: `Favorite ${n}`, pos: n }));
  s.folders = [folder('reading', 'Reading', 1, true), folder('later', 'Later', 1, true, 'reading'), folder('projects', 'Projects', 2, false), folder('old', 'Old', 1, true, 'projects')];
  s.pins = [pin('a', 0), pin('b', 0, 'reading'), pin('c', 0, 'later'), pin('d', 2, 'reading'), pin('e', 0, 'projects'), pin('f', 0, 'old'), ...Array.from({ length: loose }, (_, n) => pin(`p${n + 1}`, 3 + n))];
  s.pins.push({ ...pin('w', 0), spaceId: 'work' });
  s.archive = [];
  s.tabs = {}; s.tabSpace = {};
  const page = (id: number, url: string, title: string, own: object = {}) => { s.tabs[id] = { id, windowId: W, index: id, order: id, url, title, favIconUrl: '', active: false, lastActive: id, mid: `t-${id}`, ...own }; s.tabSpace[id] = 'home'; };
  for (let n = 0; n < tabs; n++) page(10 + n, `https://tab${n}.example/`, `Tab ${n}: ${TITLES[n % TITLES.length]}`);
  open.forEach((row, n) => { const fav = s.favorites.find((f: any) => f.id === row); page(500 + n, `https://${row}.example/`, fav?.title ?? s.pins.find((p: any) => p.id === row).title, fav ? { favoriteId: row } : { pinnedBy: row }); });
  const shown = Object.values(s.tabs as Record<string, any>).find((t) => t.mid === front || t.pinnedBy === front || t.favoriteId === front);
  if (shown) shown.active = true;
  s.splits = split.length ? [{ id: 'both', spaceId: 'home', axis: 'horizontal', panes: split.map((row) => Object.values(s.tabs as Record<string, any>).find((t) => t.mid === row || t.pinnedBy === row || t.favoriteId === row).mid), ratios: split.map(() => 1 / split.length) }] : [];
  s.activeSpaceByWindow = { [W]: 'home' };
  return s;
}

export async function mountKeys(page: Page, { theme = 'arcadia', lag = 0, ...options }: KeysOptions = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const library = keysLibrary({ theme, ...options });
  library.settings.theme = theme;
  const state = toStorage(library, ['spaces', 'pins', 'folders', 'favorites', 'splits', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], library.openTabsBy);
  // (The theme's root open to the test.)
  await page.evaluate(() => { const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: 'open' }); }; });
  await mountOverlay(page, 0, 'mac', { state, theme: themePackage(theme) });
  await page.evaluate(({ state, windowId, lag }) => {
    const w = window as any, open = state.openTabs as any;
    const say = () => w.send('state', { state: structuredClone(state) });
    const front = (id: number) => { for (const t of Object.values(open.tabs) as any[]) t.active = t.id === id; open.tabs[id].lastActive = Date.now(); };
    let next = 900;
    w.core = {
      state, say, lag,
      /** What was asked for, in order: `openPin:a`, `activateTab:11`, … */
      asked: [] as string[],
      front: () => (Object.values(open.tabs) as any[]).find((t) => t.active)?.mid ?? null,
      page(own: object, url: string, title: string) { const id = next++; open.tabs[id] = { id, windowId, index: id, order: id, url, title, favIconUrl: '', active: false, lastActive: 0, mid: `t-${id}`, ...own }; open.tabSpace[id] = open.activeSpaceByWindow[windowId]; return id; },
      close(id: number) { const { active } = open.tabs[id]; delete open.tabs[id]; delete open.tabSpace[id]; const last = (Object.values(open.tabs) as any[]).sort((a, b) => b.lastActive - a.lastActive)[0]; if (active && last) front(last.id); say(); },
    };
    w.answer = async ({ type, payload: p }: any) => {
      const row = { openPin: p?.pinId, openFavorite: p?.favoriteId, activateTab: p?.tabId, setSpace: p?.spaceId, closeTab: p?.tabId } as Record<string, unknown>;
      if (!(type in row)) return {};
      w.core.asked.push(`${type}:${row[type]}`);
      const answered = () => {
        const tabs = Object.values(open.tabs) as any[];
        if (type === 'setSpace') { open.activeSpaceByWindow[windowId] = p.spaceId; const its = tabs.find((t) => open.tabSpace[t.id] === p.spaceId); for (const t of tabs) t.active = t === its; }
        else if (type === 'closeTab') w.core.close(p.tabId);
        else {
          const pin = type === 'openPin' && (state as any).pins.find((x: any) => x.id === p.pinId), fav = type === 'openFavorite' && (state as any).favorites.find((x: any) => x.id === p.favoriteId);
          const its = pin ? tabs.find((t) => t.pinnedBy === pin.id)?.id ?? w.core.page({ pinnedBy: pin.id }, pin.url, pin.title)
            : fav ? tabs.find((t) => t.favoriteId === fav.id)?.id ?? w.core.page({ favoriteId: fav.id }, fav.url, fav.title) : p.tabId;
          front(its);
        }
        say();
        return {};
      };
      return w.core.lag ? new Promise((done) => setTimeout(() => done(answered()), w.core.lag)) : answered();
    };
  }, { state, windowId: W, lag });
  return errors;
}

/** The app's key as it hands it on; `repeat`: a held one's. */
export const key = (page: Page, name: 'next-tab' | 'prev-tab', repeat = false) => page.evaluate(({ name, repeat }) => (window as any).send('command', { name, ...(repeat ? { repeat } : {}) }), { name, repeat });
/** A key held: its first press, then `times` repeats, each `every` ms (macOS's own pace), from the page's own clock. */
export const hold = (page: Page, name: 'next-tab' | 'prev-tab', times: number, every = 35) => page.evaluate(({ name, times, every }) => new Promise<void>((done) => {
  const w = window as any;
  w.send('command', { name });
  let left = times;
  const again = () => { if (!left--) return done(); w.send('command', { name, repeat: true }); setTimeout(again, every); };
  setTimeout(again, 120);
}), { name, times, every });
/** What the core was asked to show, in order. */
export const asked = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).core.asked.slice());
/** The rows drawn in front, by their ids (a split's pane is its row; not a copy on its way out). */
export const lit = (page: Page): Promise<string[]> => page.locator('.margin-sidebar :is(.favorite-tile, .pin, .tab, .split-row).active').evaluateAll((rows) => (rows as HTMLElement[])
  .filter((el) => el.getClientRects().length && (el.dataset.favoriteId ?? el.dataset.pinId ?? el.dataset.splitId ?? el.dataset.tabId)).map((el) => el.dataset.favoriteId ?? el.dataset.pinId ?? el.dataset.splitId ?? `t-${el.dataset.tabId}`));
