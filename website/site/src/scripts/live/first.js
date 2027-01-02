// What's open in the live window when it starts: made-up spaces, tabs, pins and apps, in the shape Margin keeps its own. A real page or app
// (others/list.js) takes the place of a drawn one under the same name here.
import { picture } from './icons.js';
import { NAMES, W } from './library.js';
import { icon, real, shown } from '../../others/index.js';
import { backgroundOf } from '../../../../../extension/shared/space-background.ts';
import { ORDER } from '../../data/order.js';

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
// Each theme has a space of its own: what is open there, the one in front first, and never what the space beside it starts with. [a, b]: those two side by side. dark: the space is a dark one.
const OPEN = {
  arcadia: { id: 'weekend', name: 'Weekend', emoji: '🌿', color: '#7fb3fe', open: ['weekend', 'soup', 'lemons', 'crane', 'tonight'], pins: ['notes', 'music'], folder: ['Summer trip', ['ferry', 'packing']] },
  dots: { id: 'studio', name: 'Studio', emoji: '🎨', color: '#e5392e', open: [real('preview') ? ['preview', 'budget'] : ['weekend', 'notes'], ...ours('board'), 'soup', 'poster'], pins: real('preview') ? ['notes'] : ['budget'] },
  crowd: { id: 'trip', name: 'Trip', emoji: '🚲', color: '#f28c38', open: ['ferry', 'weekend', 'market', 'tonight'], pins: ['packing', 'notes'] },
  material: { id: 'work', name: 'Work', emoji: '💼', color: '#5fae7b', open: [or('grid', 'weekend'), ...(real('grid') ? [] : ours('board')), 'budget', 'crane'], pins: ['notes', 'terminal'], folder: [trip ? 'Team trip' : 'Opening', ['packing', 'market']] },
  pixel: { id: 'band', name: game ? 'Games' : 'Band', emoji: game ? '🎮' : '🎸', color: '#e0567f', dark: true, open: ['music', 'setlist', 'poster', 'market'], pins: ['music', 'notes'] },
  omarchy: { id: 'code', name: 'Code', emoji: '🔭', color: '#7aa2f7', dark: true, open: [[or('python', 'tonight'), 'terminal'], 'lemons', 'crane'], pins: ['notes', ...also('editor')] },
  'liquid-glass': { name: 'Reading', emoji: '📖', color: '#6aa6d8', open: ['soup', 'news', 'budget'], pins: ['notes'] },
  fluent: { name: 'Office', emoji: '📎', color: '#2f7fd6', open: [['budget', 'notes'], 'mail', 'packing'], pins: ['calendar'] },
  adwaita: { name: 'Lab', emoji: '🧪', color: '#6f9fe0', open: ['calendar', 'tonight', 'radio'], pins: ['notes'] },
  carbon: { name: 'Build', emoji: '🛠️', color: '#4589ff', dark: true, open: [or('editor', 'terminal'), or('python', 'board'), 'setlist'], pins: ['terminal', 'notes'] },
  shadcn: { name: 'Class', emoji: '🎒', color: '#8a8f98', open: ['radio', or('grid', 'budget'), 'soup'], pins: ['notes', 'calendar'] },
  'one-ui': { name: 'Pictures', emoji: '🏞️', color: '#3f8efc', open: ['poster', 'tonight', 'crane'], pins: [real('preview') ? 'preview' : 'notes'] },
  metro: { name: 'Garden', emoji: '🪴', color: '#2f9e5b', open: ['lemons', 'crane', 'mail'], pins: ['notes'] },
  aqua: { name: 'Paper', emoji: '✂️', color: '#3b82c4', open: ['market', 'poster', 'soup'], pins: ['notes'] },
  aero: { name: 'Sky', emoji: '☀️', color: '#5aa0d8', open: ['tonight', 'calendar', 'poster'], pins: ['notes'] },
  luna: { name: 'Homework', emoji: '✏️', color: '#3a7be0', open: [['news', 'notes'], 'radio', 'lemons'], pins: ['calendar'] },
  gray: { name: 'Maps', emoji: '🗺️', color: '#3c8c8c', open: ['mail', 'ferry', 'weekend'], pins: ['notes'] },
  ubuntu: { name: 'Kitchen', emoji: '🍋', color: '#e0652f', open: ['winter', 'lemons', 'notes'], pins: ['notes'] },
  plasma: { name: 'Books', emoji: '📚', color: '#3daee9', open: ['news', 'soup', 'budget'], pins: ['notes'] },
  platinum: { name: 'Layout', emoji: '📐', color: '#8a78c8', open: [real('preview') ? ['budget', 'preview'] : 'budget', 'poster'], pins: ['notes'] },
  macintosh: { name: 'Desk', emoji: '🖥️', color: '#8b8b8b', open: [['weekend', 'calendar'], 'market'], pins: ['notes'] },
  nextstep: { name: 'Research', emoji: '🔬', color: '#6b6f9c', open: ['tonight', 'calendar', 'radio'], pins: ['notes', 'terminal'] },
  beos: { name: 'Luggage', emoji: '🧳', color: '#e8b020', open: ['packing', 'ferry', 'mail'], pins: ['notes'] },
  dos: { name: 'Machine', emoji: '💾', color: '#3a5fd0', dark: true, open: ['terminal', or('python', 'tonight'), 'setlist'], pins: ['notes'] },
  linear: { name: 'Sprint', emoji: '⚡', color: '#5e6ad2', dark: true, open: [or('python', 'board'), or('editor', 'terminal'), 'poster'], pins: ['notes'] },
  vercel: { name: 'Website', emoji: '🌐', color: '#7a7a7a', open: [[or('grid', 'weekend'), 'notes'], 'radio'], pins: ['terminal'] },
  airbnb: { name: 'Holiday', emoji: '🏖️', color: '#ff5a5f', open: ['weekend', 'packing', 'mail'], pins: ['notes'] },
  duolingo: { name: 'Practice', emoji: '🦊', color: '#58cc02', open: ['crane', 'market', 'lemons'], pins: ['notes', 'music'] },
  'teenage-engineering': { name: 'Knobs', emoji: '🎛️', color: '#f08030', open: ['calendar', 'radio', 'tonight'], pins: ['notes'] },
  raycast: { name: 'Quick', emoji: '🚀', color: '#ff6363', dark: true, open: ['setlist', 'music', 'poster'], pins: ['notes', 'terminal'] },
};
/** In the order of the site's themes. (One the app has got since: a space like the first.) */
export const SPACES = ORDER.map(theme => ({ id: theme, theme, ...(OPEN[theme] ?? { ...OPEN.arcadia, id: theme, name: 'New' }) }));
// Where the page begins: at the same place in every theme, so that nothing jumps from one to the next. A theme by itself has a sidebar of its own width (232 to 350); this is the app's own
// setting for it, as if somebody had dragged each to the same. GAP: a theme that leaves a gap between the two. LEAST: one that doesn't go narrower. A sidebar dragged in the window sets them all, as in the app.
export const SIDE = { wide: 260, slim: 240 }; const GAP = { omarchy: 12, dos: 8, macintosh: 6 }, LEAST = { ubuntu: 260 };
const sides = slim => Object.fromEntries(ORDER.map(theme => [theme, { sidebarWidth: Math.max(LEAST[theme] ?? 0, (slim ? SIDE.slim : SIDE.wide) - (GAP[theme] ?? 0)) }]));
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
    near: SPACES.slice(0, 6).map(s => s.id), settings: { sidebarPinnedOpen: true, theme: 'arcadia', themes: sides(slim), pageToolbar: false, spaceTransition: 'fade' }, openTabsBy: { origin: 'safari-web-extension://margin', since: 1, synced: true }, splitLimits: { paneLeast: { width: 220, height: 220 }, maxPanes: 16 },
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
