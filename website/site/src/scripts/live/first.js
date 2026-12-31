// What's open in the live window when it starts: made-up spaces, tabs, pins and apps, in the shape Margin keeps its own. A real page or app
// (others/list.js) takes the place of a drawn one under the same name here.
import { picture } from './icons.js';
import { NAMES, W } from './library.js';
import { icon, real, shown } from '../../others/index.js';
import { backgroundOf } from '../../../../../extension/shared/space-background.ts';

const site = name => real(name)?.url ?? `https://${name}.example/`, bundle = name => real(name)?.app ?? `com.example.${name}`, app = name => `app://${bundle(name)}`;
// name: title, icon, its color. The page each shows is a template of that name in pages/window.astro.
export const PAGES = {
  weekend: ['Weekend plans', 'pin', '#e5432d'], soup: ['Tomato soup', 'bowl', '#f08a24'], lemons: ['Lemon trees', 'leaf', '#2f9e5b'], crane: ['Paper crane', 'crane', '#1f9d94'], radio: ['Sunday radio', 'wave', '#6a4af0'], tonight: ['Night sky tonight', 'moon', '#1d2a5c'],
  ferry: ['Ferry times', 'boat', '#1a6fb4'], packing: ['Packing list', 'pack', '#4a5568'], market: ['Old book market', 'book', '#8a5a2b'], board: ['Opening week', 'flag', '#0f8fa8'], budget: ['Budget', 'cash', '#3f8a4c'], setlist: ['Friday, the Boathouse', 'mic', '#b8436d'], poster: ['The Low Tides', 'song', '#1a5f79'],
  mail: ['Mail', 'mail', '#2f6fed'], news: ['The Pond Post', 'news', '#1f2430'], winter: ['A lemon tree’s winter', 'lemon', '#c79a00'],
};
export const APPS = { notes: ['Notes', 'note', '#d99a00'], music: ['Music', 'song', '#e0356b'], calendar: ['Calendar', 'cal', '#e8503a'], terminal: ['Terminal', 'prompt', '#23272f'] };
for (const o of shown) if (!PAGES[o.slot] && !APPS[o.slot]) (o.app ? APPS : PAGES)[o.slot] = [o.title, ...(o.draw ?? [])]; // (a real one with no drawn one behind it)
/** What a tab says for it. */
export const title = name => real(name)?.name ?? real(name)?.title ?? (PAGES[name] ?? APPS[name])[0];
const places = new Map(); for (const name in PAGES) places.set(site(name), name); for (const name in APPS) places.set(app(name), name); for (const [url, name] of places) NAMES[url] = title(name);
/** The template an address shows. */
export const shows = url => places.get(url) ?? (url.startsWith('https://search.example/') ? 'search' : 'plain');
export const isApp = url => url.startsWith('app:');
const address = name => name in APPS ? app(name) : site(name);

const or = (name, drawn) => real(name) ? name : drawn, also = name => real(name) ? [name] : [], ours = name => real(name) || !shown.length ? [name] : [], // (ours: a drawn one only where all are drawn)
  game = !!real('setlist'), trip = !!real('packing');
// Each space: its theme, and what is open there, the one in front first. [a, b]: those two side by side. dark: the space is a dark one.
export const SPACES = [
  { id: 'weekend', name: 'Weekend', emoji: '🌿', color: '#7fb3fe', theme: 'arcadia', open: ['weekend', 'soup', 'lemons', 'crane', 'tonight'], pins: ['notes', 'music'], folder: ['Summer trip', ['ferry', 'packing']] },
  { id: 'trip', name: 'Trip', emoji: '🚲', color: '#f28c38', theme: 'crowd', open: ['ferry', 'weekend', 'market', 'tonight'], pins: ['packing', 'notes'] },
  { id: 'studio', name: 'Studio', emoji: '🎨', color: '#e5392e', theme: 'blocks', open: [real('preview') ? ['preview', 'budget'] : ['weekend', 'notes'], ...ours('board'), 'soup', 'poster'], pins: real('preview') ? ['notes'] : ['budget'] },
  { id: 'work', name: 'Work', emoji: '💼', color: '#5fae7b', theme: 'material', open: [or('grid', 'weekend'), ...(real('grid') ? [] : ours('board')), 'budget', 'crane'], pins: ['notes', 'terminal'], folder: [trip ? 'Team trip' : 'Opening', ['packing', 'market']] },
  { id: 'band', name: game ? 'Games' : 'Band', emoji: game ? '🎮' : '🎸', color: '#e0567f', theme: 'pixel', dark: true, open: ['music', 'setlist', 'poster', 'market'], pins: ['music', 'notes'] },
  { id: 'code', name: 'Code', emoji: '🔭', color: '#7aa2f7', theme: 'omarchy', dark: true, open: [[or('python', 'tonight'), 'terminal'], 'lemons', 'crane'], pins: ['notes', ...also('editor')] },
];
const FAVORITES = ['mail', 'calendar', 'news', 'radio'];

const png = async (name, drawn, colour) => { const i = new Image(), c = document.createElement('canvas'); i.src = real(name) && icon(name) || picture(drawn, colour); await i.decode(); c.width = c.height = 64; c.getContext('2d').drawImage(i, 0, 0, 64, 64); return c.toDataURL(); };
/** slim: for a window as narrow as a phone's, with less for the sidebar and two panes one above the other. */
export async function first({ slim = innerWidth < 900 } = {}) {
  const tabs = {}, tabSpace = {}, favicons = {}, pins = [], folders = [], splits = [], apps = []; let n = 100;
  await Promise.all([...Object.entries(PAGES).map(async ([name, [, i, colour]]) => { const { origin } = new URL(site(name)); if (real(name)?.icon !== false) favicons[origin] = { data: await png(name, i, colour), href: origin + '/icon.png', at: 1 }; }), ...Object.entries(APPS).map(async ([name, [, i, colour]], at) => { apps[at] = { bundleId: bundle(name), name: title(name), icon: await png(name, i, colour) }; })]);
  for (const s of SPACES) {
    const open = (name, i) => { const id = n++; tabs[id] = { id, mid: 't-' + id, windowId: W, index: 900 - n, title: NAMES[address(name)], url: address(name), favIconUrl: '', active: false, lastActive: 100 - i, ...(s.pins.includes(name) && { pinId: `${s.id}-${name}` }) }; tabSpace[id] = s.id; return 't-' + id; };
    s.open.forEach((o, i) => { if (Array.isArray(o)) splits.push({ id: 'split-' + s.id, spaceId: s.id, axis: slim ? 'vertical' : 'horizontal', panes: o.map(x => open(x, i)), ratios: [.56, .44] }); else open(o, i); });
    s.pins.forEach((name, i) => pins.push({ id: `${s.id}-${name}`, spaceId: s.id, url: address(name), title: NAMES[address(name)], pos: i }));
    if (s.folder) { const [name, list] = s.folder, id = s.id + '-folder'; folders.push({ id, spaceId: s.id, name, open: false, pos: 9 }); list.forEach((x, i) => pins.push({ id: `${s.id}-${x}`, spaceId: s.id, folderId: id, url: address(x), title: NAMES[address(x)], pos: i })); }
  }
  tabs[100].active = true;
  return {
    spaces: SPACES.map(({ id, name, emoji, color, theme, dark }) => ({ id, name, emoji, color, theme, ...(dark && { background: backgroundOf({ appearance: 'dark' }) }) })), activeSpaceByWindow: { [W]: 'weekend' }, tabs, tabSpace, pins, folders, splits, archive: [], favicons, apps,
    favorites: FAVORITES.map((name, i) => ({ id: 'fav-' + name, url: address(name), title: NAMES[address(name)], pos: i })),
    settings: { sidebarPinnedOpen: true, theme: 'arcadia', themes: {}, pageToolbar: false, spaceTransition: 'fade', ...(slim && { sharedSidebarWidth: 214 }) }, openTabsBy: { origin: 'safari-web-extension://margin', since: 1, synced: true }, splitLimits: { paneLeast: { width: 220, height: 220 }, maxPanes: 16 },
  };
}
/** The same with Notes beside the first space's page: what the homepage opens with, a page and an app in one window. */
export function paired(first, { slim = innerWidth < 900 } = {}) {
  const page = Object.values(first.tabs).find(t => t.url === address('weekend') && first.tabSpace[t.id] === 'weekend'), app = { ...page, id: 99, mid: 't-99', title: NAMES[address('notes')], url: address('notes'), active: false, lastActive: 99, pinId: 'weekend-notes' };
  const panes = slim ? [app.mid, page.mid] : [page.mid, app.mid]; // (on a phone the app stands over the page: taken apart, it's the highest)
  return { ...first, tabs: { ...first.tabs, 99: app }, tabSpace: { ...first.tabSpace, 99: 'weekend' }, splits: [...first.splits, { id: 'split-weekend', spaceId: 'weekend', axis: slim ? 'vertical' : 'horizontal', panes, ratios: slim ? [.42, .58] : [.5, .5] }] };
}
/** The tab, pin or favorite showing an address in the space shown. */
export const at = (s, name) => Object.values(s.tabs).find(t => t.url === address(name) && s.tabSpace[t.id] === s.activeSpaceByWindow[W]);
export { address };
