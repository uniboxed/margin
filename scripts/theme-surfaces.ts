// Every surface of a theme and how each is drawn with nothing but a headless browser (scripts/theme-sheet.ts draws
// them, tests/theme/theme-sheet.test.ts holds that they still draw): the real theme in Margin's real runtime, over an
// invented library (ui/theme-store/sample.ts, and the crowded one below). A surface finds what it presses by what it
// does (its action, its row), so a theme with parts of its own draws too; only its crop names classes, each a list to
// try, the whole window when none is there.
import { buildSync } from 'esbuild';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright';
import { PAGE_CSS, PAGES, sampleState } from '../app/shared/ui/theme-store/sample.ts';
import { schemeOf } from '../app/shared/ui/theme-options.ts';
import { toStorage } from '../extension/shared/stored.ts';
import { backgroundOf } from '../extension/shared/space-background.ts';
import { themePackage } from './build.ts';
import { iconPng } from '../tests/theme/page-card.ts';
import { harnessScript, themeDir, themeForPage } from '../tests/theme/package.ts';
import { MAC_KEYS } from '../tests/theme/settings-page.ts';
import { privatePage, privateWhole, privateWindowState } from '../tests/ui/fixtures.ts';
import type { Harness } from '../tests/theme/harness.ts';

declare const T: Harness;

export type Mode = 'light' | 'dark';
type Box = { x: number, y: number, width: number, height: number };
/** What of the window is kept: all of it, the first of these that's drawn (with a margin), or several together. */
type Crop = 'window' | { around: string[], all?: boolean, margin?: number } | Box;
/** A surface: drawn on the stage, it answers its crop there, or its picture when it has a page of its own. */
export type Surface = { id: string, group: string, title: string, draw(s: Stage): Promise<Crop | Buffer> };

const WINDOW: [number, number] = [1280, 800];
// (Fixed, so a picture changes only when its theme does: the days in the Library and "2 hours ago".)
const NOW = Date.UTC(2026, 11, 9, 15, 30);
const HOUR = 3_600_000;

// ---- the invented library, crowded ----

const inBox = (x: number, y: number, r: number) => Math.hypot(Math.max(0, Math.abs(x - 63.5) - (60 - r)), Math.max(0, Math.abs(y - 63.5) - (60 - r))) <= r;
const app = (bg: [number, number, number], ink: [number, number, number], on: (x: number, y: number) => boolean) =>
  iconPng(128, (x, y) => (!inBox(x, y, 28) ? [0, 0, 0, 0] : on(x, y) ? [...ink, 255] : [...bg, 255]));
const APPS = [
  { bundleId: 'example.sketchbook', name: 'Sketchbook', icon: app([246, 96, 72], [255, 255, 255], (x, y) => Math.abs(x - y) < 9 && x > 34 && x < 94) },
  { bundleId: 'example.ledger', name: 'Ledger', icon: app([34, 139, 104], [255, 255, 255], (x, y) => x > 34 && x < 94 && [42, 64, 86].some((l) => Math.abs(y - l) < 5)) },
  { bundleId: 'example.mixer', name: 'Tape Mixer', icon: app([44, 47, 58], [250, 196, 72], (x, y) => [40, 64, 88].some((c, i) => Math.hypot(x - c, y - [80, 48, 68][i]) < 11 || (Math.abs(x - c) < 2.5 && y > 32 && y < 96))) },
];
const ART = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2b2350"/><circle cx="42" cy="22" r="11" fill="#f2b36b"/><path d="M0 46q16-12 32 0t32 0v18H0z" fill="#7d5bd0"/><path d="M0 54q16-10 32 0t32 0v10H0z" fill="#4a3796"/></svg>')}`;

type Library = { full?: boolean, spaces?: number, empty?: boolean, page?: string, split?: number, axis?: 'horizontal' | 'vertical', ratios?: number[], tree?: unknown, appInFront?: boolean, archive?: boolean | number, background?: unknown, color?: string, painted?: boolean, sound?: boolean, varied?: boolean, plain?: boolean, names?: string[], quiet?: boolean, privates?: boolean,
  /** A private window: so many of its pages (the first in front), the browser's whole window as its one row, or a page asked
   *  for just now, its window not there yet, in front of two. */
  privateWindow?: number | 'whole' | 'opening', front?: boolean };

const NAMES = ['Home', 'Studio', 'Lisbon', 'Reading', 'Kitchen', 'Garden', 'Taxes', 'Band', 'Thesis', 'Moving house', 'Films', 'Running', 'Family', 'Side project', 'Wishlist'];
const EMOJI = ['◆', '●', '▲', '📚', '🍋', '🌿', '🧾', '🎸', '🎓', '📦', '🎬', '', '🏡', '🛠️', '✨'];
// Spaces as people have them: each its own background, picture or colour, some another theme, a long list and an empty one.
const LOOKS: { background?: unknown, theme?: string, tabs: number }[] = [
  { background: { colors: ['#5b6cf0', '#c26bd6'], intensity: 0.6, texture: 'grain', amount: 0.4 }, tabs: 3 },
  { theme: 'omarchy', tabs: 5 },
  { background: { colors: ['#1d4a5c'], image: { id: 'a'.repeat(64), fit: 'cover', focus: [0.5, 0.5] }, appearance: 'dark' }, tabs: 2 },
  { background: { colors: ['#f7c7d3', '#cfe8f7'], intensity: 0.7, appearance: 'light' }, tabs: 4 },
  { tabs: 34 }, { theme: 'luna', tabs: 2 }, { tabs: 0 }, { theme: 'material', tabs: 3 }, { theme: 'ubuntu', tabs: 1 },
  { background: { colors: ['#20242c', '#5a2f3f', '#8a4b2a'], intensity: 0.8, appearance: 'dark' }, tabs: 6 },
];
const COLORS = ['', '#e0865a', '#3fa58a', '#c0577d', '#d8a531', '#5b9a4b', '#5c7fa8', '#9b5bd0', '#4a6fd4', '#b0713f', '#3a3f55', '#d5513f', '#e07aa8', '#2f93a8', '#7a8a3a'];

/** The library as Margin stores it: the store's sample, and (`full`) every state a row can be in. */
export function library(theme: string, settings: Record<string, unknown>, o: Library = {}): any {
  const s = sampleState(theme, settings, { page: o.page }) as any;
  if (o.privateWindow != null) return privately(theme, s, o);
  s.apps = APPS;
  if (o.spaces) {
    s.spaces = Array.from({ length: o.spaces }, (_, i) => s.spaces[i] ?? { id: `s${i}`, name: NAMES[i], emoji: EMOJI[i], color: COLORS[i], theme });
  }
  if (o.varied) s.spaces.forEach((sp: any, i: number) => {
    const { background, theme: own, tabs } = LOOKS[i % LOOKS.length];
    if (background) sp.background = backgroundOf(background);
    if (own && own !== theme) sp.theme = own;
    const pages = Object.values(s.tabs as Record<string, any>).slice(0, 7);
    if (i) for (let n = 0; n < tabs; n++) { const id = 1000 + i * 50 + n; s.tabs[id] = { ...pages[n % pages.length], id, index: id, active: false }; s.tabSpace[id] = sp.id; }
  });
  // (As a person has them who never picked an icon: the first space with none, the others with the default one, a pale
  // gradient behind them, three favorites.)
  if (o.plain) {
    s.spaces = ['Personal', 'hello', 'Work', 'Trip', 'New space'].map((name, i) => ({ id: s.spaces[i]?.id ?? `s${i}`, name, emoji: i ? '✨' : '', color: ['#a9d8bf', '#2f7de1', '#f2c063', '#cf3f3a', '#6b57d6'][i], theme }));
    s.favorites = s.favorites.slice(0, 3);
  }
  o.names?.forEach((name, i) => { if (s.spaces[i]) s.spaces[i].name = name; });
  if (o.background) s.spaces[0].background = backgroundOf(o.background);
  if (o.color) Object.assign(s.spaces[0], { color: o.color, ...(o.painted && { painted: true }) });
  if (o.empty) {
    s.tabs = {}; s.tabSpace = {}; s.pins = []; s.folders = []; s.favorites = [];
  }
  for (const [id, t] of Object.entries(s.tabs as Record<string, any>)) t.mid = `t-${id}`;
  if (o.full) {
    const tab = (id: number, title: string, url: string, extra = {}) => {
      s.tabs[id] = { id, windowId: 1, index: 200 - id, title, url, favIconUrl: '', active: false, lastActive: 200 - id, mid: `t-${id}`, ...extra };
      s.tabSpace[id] = 'home';
    };
    s.tabs[102].sleeping = { at: NOW - 6 * HOUR, how: 'page' };
    tab(110, 'Slow roads through the Alentejo, a week with a borrowed car and no plan at all', 'https://wayfarer.example/alentejo');
    tab(111, 'Alentejo on a map', 'https://wayfarer.example/map', { openerId: 't-110' });
    tab(112, 'Podcast: the bench by the window', 'https://tidal-radio.example/bench', { audible: true, muted: true });
    // (A page still loading shows on its letter, before it has an icon.)
    tab(113, 'forum.unlisted.example', 'https://forum.unlisted.example/', { loading: true });
    tab(117, 'unlisted.example', 'https://unlisted.example/');
    s.tabs[114] = { ...s.tabs[113], id: 114, index: 86, title: 'Tape Mixer', url: 'app://example.mixer', target: { kind: 'app', bundleId: 'example.mixer', name: 'Tape Mixer' }, mid: 't-114' };
    s.tabSpace[114] = 'home';
    tab(115, 'Spacing in folders', 'https://forge.example/spacing');
    tab(116, 'Overview', 'https://gauge.example/overview');
    s.splits = [{ id: 'pair', spaceId: 'home', axis: 'horizontal', panes: ['115', '116'], ratios: [0.5, 0.5] }];
    s.folders.push({ id: 'type', spaceId: 'home', name: 'Type', open: false, pos: 2, emoji: '' }, { id: 'week', spaceId: 'home', name: 'Dinner', open: false, pos: 3, emoji: '🍲' });
    const pin = (id: string, title: string, url: string, folderId?: string, pos = 9, extra = {}) => s.pins.push({ id, spaceId: 'home', url, title, pos, ...(folderId ? { folderId } : {}), ...extra });
    s.pins.find((p: any) => p.id === 'p4').folderId = 'type';
    pin('p5', 'Specimen: a warm grotesque', 'https://northtype.example/warm', 'type', 1);
    pin('p6', 'Letters cut in slate', 'https://lantern.example/slate', 'type', 2);
    pin('p7', 'Weeknight dal', 'https://breadnotes.example/dal', 'week', 0);
    pin('p8', 'Tomatoes, twice', 'https://breadnotes.example/tomatoes', 'week', 1);
    pin('p9', 'Ledger', 'app://example.ledger', undefined, 4, { target: { kind: 'app', bundleId: 'example.ledger', name: 'Ledger' } });
  }
  if (o.sound) {
    // (Playing and muted, wherever a row has a speaker: a tab, a pin, a split's part.)
    for (const [id, pin, muted] of [[118, 'p1', false], [119, 'p2', true]] as const) {
      const p = s.pins.find((x: any) => x.id === pin);
      s.tabs[id] = { id, windowId: 1, index: 200 - id, title: p.title, url: p.url, favIconUrl: '', active: false, lastActive: 200 - id, mid: `t-${id}`, pinnedBy: pin, audible: true, muted };
      s.tabSpace[id] = 'home';
    }
    Object.assign(s.tabs[115], { audible: true });
    Object.assign(s.tabs[116], { muted: true });
  }
  if (o.appInFront) {
    for (const t of Object.values(s.tabs as Record<string, any>)) t.active = false;
    s.tabs[114].active = true;
  }
  if (o.split) {
    // (The pages of the split are the first of the list.)
    const panes = [100, 101, 102, 104].slice(0, o.split);
    for (const id of panes) { delete s.tabs[id].sleeping; delete s.tabs[id].loading; }
    s.splits = [{ id: 'front', spaceId: 'home', axis: o.axis ?? 'horizontal', panes: panes.map(String), ratios: o.ratios ?? panes.map(() => 1 / panes.length), ...(o.tree ? { tree: o.tree } : {}) }, ...(s.splits ?? [])];
  }
  if (o.privates) {
    // (margin-core session/private.rs private_text: two private windows, the first in front, and one a browser opened by itself.)
    for (const t of Object.values(s.tabs as Record<string, any>)) t.active = false;
    s.private = [['private-1', 'Private Window', true, true], ['private-2', 'Private Window', false, true], ['private-3', 'Safari Window', false, false]]
      .map(([id, name, active, asked]) => ({ id, name, browser: 'Safari', app: 'com.apple.Safari', spaceId: 'home', active, private: asked }));
  }
  if (o.quiet) for (const t of Object.values(s.tabs as Record<string, any>)) { delete t.audible; delete t.muted; }
  if (o.archive) {
    const gone: [string, string, number][] = [
      ['How a shutter curtain is cut', 'https://lantern.example/shutter', 1], ['Rye at 80%', 'https://breadnotes.example/rye', 3], ['Ferry times', 'https://wayfarer.example/ferry', 5],
      ['Invoice 118', 'https://mail.example/118', 22], ['The long tail of small caps', 'https://northtype.example/small-caps', 26], ['Pull request: folder spacing', 'https://forge.example/pull/12', 30],
      ['Wind warnings', 'https://nimbus.example/wind', 52], ['Sunday set', 'https://tidal-radio.example/sunday', 60], ['Return flights', 'https://skylark.example/return', 80],
      ['Contact sheet, roll nine', 'https://photos.example/nine', 200], ['Week 48', 'https://taskly.example/w48', 220], ['A shed with a north window', 'https://lantern.example/shed', 400],
    ];
    // (A number: that many, the same ones over and over, further back.)
    s.archive = Array.from({ length: o.archive === true ? gone.length : o.archive }, (_, i) => { const [title, url, h] = gone[i % gone.length]; return { id: `a${i}`, url, title, spaceId: 'home', favIconUrl: '', closedAt: NOW - (h + 420 * Math.floor(i / gone.length)) * HOUR }; });
  }
  return s;
}

// A private window's pages, the oldest first as the core has them: one in front, one with sound, one with no icon still loading.
function privately(theme: string, s: any, o: Library) {
  const icon = (host: string) => s.favicons[`https://${host}`]?.data;
  const pages: [string, string, Record<string, unknown>][] = [
    ['https://unlisted.example/', 'unlisted.example', { loading: true }],
    ['https://tidal-radio.example/late', 'Late-night focus set, two hours', { audible: true, icon: icon('tidal-radio.example') }],
    ['https://wayfarer.example/alentejo', 'Slow roads through the Alentejo, a week with a borrowed car', { icon: icon('wayfarer.example') }],
    ['https://lantern.example/film', 'The quiet return of the film camera', { icon: icon('lantern.example'), back: true }],
    ['https://breadnotes.example/dal', 'Weeknight dal', { icon: icon('breadnotes.example') }],
  ];
  const n = o.privateWindow, some = n === 'opening' ? pages.slice(1, 3) : typeof n === 'number' ? (n > 3 ? pages : pages.slice(1, 1 + n)) : [];
  const at = some.findIndex(([url]) => url.includes('lantern'));
  const rows = n === 'whole' ? [privateWhole(9, { active: true })]
    : some.map(([url, title, more], i) => privatePage(i + 1, url, title, { ...more, active: n !== 'opening' && o.front !== false && i === (at < 0 ? 0 : at) }));
  if (n === 'opening') rows.push(privateWhole(3, { active: true, name: 'lantern.example', url: 'https://lantern.example/film', opening: true, loading: true }));
  return {
    ...privateWindowState({ windowId: 1, rows, access: n === 'whole' ? false : true, commands: PRIVATE_COMMANDS, theme, settings: s.settings }),
    splitLimits: s.splitLimits, openTabsBy: s.openTabsBy,
  };
}

// The core's commands for the window (margin-core library/commands.rs), a few with their keys, as the page gets them.
const COMMANDS = {
  item: 't-100', row: 100,
  list: JSON.parse(readFileSync(new URL('../tests/fixtures/commands.json', import.meta.url), 'utf8')).list
    .filter((c: { title: { space?: unknown }[] }) => !c.title.some((t) => t.space)),
};
const PRIVATE_COMMANDS = [
  { id: 'new-tab', command: 'new-tab', title: [{ text: 'New Tab' }], words: ['new tab', 'tab'], icon: 'tab', key: 'new-tab', on: true, run: [['tab.new', null]], order: 0 },
  ...COMMANDS.list.filter((c: { id: string }) => ['private-window', 'new-window', 'close-tab', 'reload', 'go-back', 'go-forward', 'copy-url', 'toggle-sidebar', 'full-page'].includes(c.id)),
];
const HISTORY = [
  { url: 'https://wayfarer.example/lisbon/viewpoints', title: 'Lisbon’s viewpoints, on foot', key: 'hist:00000000000000a1', visits: 6, last: NOW - HOUR, searchPage: false },
  { url: 'https://skylark.example/lisbon', title: 'Flights to Lisbon in May', key: 'hist:00000000000000a2', visits: 3, last: NOW - 26 * HOUR, searchPage: false },
];
const BRIEF_AI = {
  loaded: true, onDevice: true, keys: { cloud: false },
  backends: [{ id: 'on-device', label: 'On this Mac', key: false, needsModel: false, small: '', large: '' }, { id: 'cloud', label: 'Cloud provider', key: true, needsModel: false, small: 'small-model', large: 'large-model' }],
  settings: { small: { backend: 'on-device', model: '', port: null }, large: { backend: 'cloud', model: '', port: null } },
};
/** What Margin.app on the Mac says it can do (margin-core page/hello.rs), so every setting and menu is there. */
const FEATURES = {
  spaceThemes: true, nestedTabs: true, sleepTabs: 'close', newSplit: true, blockGestures: true, newTabHint: true, search: 'app', history: true, shortcuts: MAC_KEYS,
  haptics: true, spaceTransitions: true, fillsPanes: true, pip: true, appDock: { apps: [], hideFromDock: true }, browserChoice: true, saveMemory: true, defaultBrowser: { default: false }, quickWindows: true, privateWindows: true,
  briefAi: BRIEF_AI, importThemes: true, userThemes: [], themeStore: { state: 'ready', rows: [] },
  profileNames: { names: { safari: { 's-default': 'Personal', 's-work': 'Work' } }, fallback: { safari: 's-default' } },
};

// ---- a page to draw in ----

const bundled = (contents: string) => buildSync({
  stdin: { contents, resolveDir: fileURLToPath(new URL('../app/shared/ui/', import.meta.url)), sourcefile: 'entry.ts', loader: 'ts' },
  bundle: true, format: 'iife', write: false, target: 'es2022', logLevel: 'silent',
}).outputFiles[0].text;
const once = <V>(make: () => V) => { let made: V | undefined; return () => (made ??= make()); };
const harness = once(harnessScript);
const packed = new Map<string, ReturnType<typeof themeForPage>>();
const pkg = (id: string) => { let p = packed.get(id); if (!p) packed.set(id, p = themeForPage(themeDir(id))); return p; };
/** A package under another name: a made theme's window. */
const called = (p: ReturnType<typeof pkg>, name: string | null) => (name ? { ...p, manifest: JSON.stringify({ ...JSON.parse(p.manifest), name }) } : p);
const STORE = new URL('../app/shared/ui/theme-store/', import.meta.url);

type Mount = {
  size?: [number, number],
  /** Margin as a window (its own buttons), or filling the screen. */
  look?: 'windowed' | 'fullscreen',
  library?: Library, settings?: Record<string, unknown>, features?: Record<string, unknown>,
  /** Show Toolbar or Hide Toolbar chosen in this theme (ui/toolbar-shown.ts); as it starts, left out. */
  toolbar?: 'shown' | 'hidden',
  /** What's in the page area: a page (default), or one of Margin's own, in Margin.app's window or in the browser's own tab. */
  over?: 'page' | 'own' | 'browser',
  /** What Margin asks its core for, answered. */
  answers?: Record<string, unknown>,
  ui?: Record<string, unknown>,
};

export class Stage {
  readonly page: Page;
  readonly id: string;
  readonly mode: Mode;
  /** What's saved for the theme (its options; on the blank window, a made theme). */
  readonly saved: Record<string, unknown>;
  /** A made theme's name, for where the window says it. */
  readonly called: string | null;
  constructor(page: Page, id: string, mode: Mode, saved: Record<string, unknown> = {}, called: string | null = null) { this.page = page; this.id = id; this.mode = mode; this.saved = saved; this.called = called; }

  /** A page of `browser` with the theme loaded, and no network but the store's own pictures. */
  static async open(browser: Browser, id: string, asked: Mode, saved: Record<string, unknown> = {}, called: string | null = null) {
    const mode = schemeOf({ themes: { [id]: saved } }, { id }) ?? asked; // (its own light or dark, chosen for it)
    const context = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: WINDOW[0], height: WINDOW[1] }, colorScheme: mode, reducedMotion: 'reduce' });
    context.setDefaultTimeout(5000 * Math.max(1, Number(process.env.MARGIN_E2E_SLOW) || 1)); // (as the tests' own waits: a busy Mac says how much longer)
    const page = await context.newPage();
    const stage = new Stage(page, id, mode, saved, called);
    page.on('pageerror', (e) => stage.errors.push(e.message));
    await page.route('**/*', (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>' });
      const file = new URL(`.${pathname}`, STORE);
      if (!/^\/pictures\/[a-z0-9.-]+$/.test(pathname) || !existsSync(file)) return route.abort();
      return route.fulfill({ contentType: 'image/webp', body: readFileSync(file) });
    });
    await page.goto('http://margin.test/');
    await stage.load();
    return stage;
  }
  errors: string[] = [];
  /** The part of the window the last picture kept (scripts/theme-audit.ts looks at it again), and what it found on a page of its own. */
  kept: Box | null = null;
  found: { what: string, path: string, words: string, note: string }[] = [];
  close() { return this.page.context().close(); }

  /** A page of its own, for what Margin.app draws in a panel or a window of its own: `width` by `height`, its picture. */
  async aside(width: number, height: number, draw: (page: Page) => Promise<unknown>, clear = true): Promise<Buffer> {
    const page = await this.page.context().newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewportSize({ width, height });
      await page.route('**/*', (route) => route.abort());
      if (clear) await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await draw(page);
      const png = await page.screenshot({ animations: 'disabled' });
      if (errors.length) throw new Error(errors.join('; '));
      return png;
    } finally { await page.close(); }
  }
  private async load() {
    await this.page.evaluate((now) => {
      // (Margin's own panels close their roots; opened here, to press what's in them and to wait for their pictures.)
      const attach = Element.prototype.attachShadow, roots = (window as any).__roots = new Set<ShadowRoot>();
      Element.prototype.attachShadow = function (init) { const root = attach.call(this, { ...init, mode: 'open' }); roots.add(root); return root; };
      Date.now = () => now;
      Math.random = () => 0.3;
    }, NOW);
    await this.page.addScriptTag({ content: harness() });
    const loaded = await this.page.evaluate(([p, id, saved]) => T.loadBuiltin(p, id, undefined, saved), [called(pkg(this.id), this.called), this.id, this.saved] as const);
    if (!loaded.ok) throw new Error(`${this.id} didn't load`);
  }

  /** The runtime made anew over a library, a page in its page area, everything still. */
  async mount(o: Mount = {}) {
    const { page, id } = this;
    const [width, height] = o.size ?? WINDOW;
    await page.mouse.up();
    await page.mouse.move(-10, -10);
    await page.setViewportSize({ width, height });
    const own = o.over === 'own';
    const theme = { [id]: { ...this.saved, sidebarWidth: 260, ...(o.settings?.sidebarWidth ? { sidebarWidth: o.settings.sidebarWidth } : {}), ...(o.toolbar && { marginToolbar: o.toolbar }) } };
    const { sidebarWidth: _, ...settings } = o.settings ?? {};
    const state = library(id, { ...settings, ...(o.settings?.sidebarWidth || o.toolbar || Object.keys(this.saved).length ? { themes: theme } : {}) }, o.library);
    await page.evaluate(([state, width, height, look, own, tab, features, answers, ui]) => {
      const w = window as any;
      w.__roots.clear();
      document.querySelectorAll('.sample-page,.sample-lights,[data-extra]').forEach((e) => e.remove());
      T.mountRuntime({
        container: 'document', width, height, mode: tab ? 'inpage' : look, ...(tab ? { inNewTab: true } : own ? { appWindow: true } : { hosted: true }),
        platform: { browser: 'safari', os: 'mac', app: !tab, features }, prepare: (mock: { state: unknown }) => { mock.state = state; },
      } as never);
      const { host } = w.__rt, send = host.send.bind(host);
      host.send = async (type: string, payload: any) => (type in answers ? (answers as any)[type] : send(type, payload));
      if (ui) T.rtSetUi(ui as never);
    }, [state, width, height, o.look ?? 'windowed', own, o.over === 'browser', { ...FEATURES, ...(this.called && { userThemes: [{ id, name: this.called }] }), ...o.features }, o.answers ?? {}, o.ui ?? null] as const);
    await this.dress(o.over !== 'browser');
  }

  /** The pages in the page area (a split's: one in each pane) and the window's own buttons, where the app puts them. */
  async dress(pages = true) {
    await this.page.evaluate(([css, html, dark, pages]) => {
      if (!document.head.querySelector('[data-sample]')) document.head.append(Object.assign(document.createElement('style'), { textContent: css })), document.head.lastElementChild!.setAttribute('data-sample', '');
      document.querySelectorAll('.sample-page,.sample-lights').forEach((e) => e.remove());
      const own = [...document.querySelectorAll('m-window-controls')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      if (own[0] && !own[0].querySelector('button')) {
        const r = own[0].getBoundingClientRect();
        const lights = document.createElement('div');
        lights.className = 'sample-lights';
        lights.innerHTML = '<i></i><i></i><i></i>';
        Object.assign(lights.style, { left: `${r.left + Math.max(0, (r.width - 52) / 2)}px`, top: `${r.top + (r.height - 12) / 2}px` });
        document.body.append(lights);
      }
      const area = document.querySelector('m-page'), { host, runtime } = (window as any).__rt;
      if (!pages || !area || host.launcher) return;
      const put = (what: string, on: Element) => {
        const el = document.createElement('div');
        el.className = `sample-page${dark ? ' dark' : ''}`;
        el.innerHTML = what;
        // (Below the page's toolbar, as the app puts its window.)
        const top = on.getBoundingClientRect().top;
        const bar = [...document.querySelectorAll('m-page-toolbar')].map((b) => b.getBoundingClientRect()).find((r) => r.height > 0 && Math.abs(r.top - top) < 4);
        if (bar && on === area) el.style.top = `${bar.bottom - top}px`;
        if (bar || on.hasAttribute('m-tools')) el.style.borderTopLeftRadius = el.style.borderTopRightRadius = '0';
        on.append(el);
      };
      if (runtime.vm.tab?.isApp || /^app:/.test(runtime.vm.tab?.url ?? '')) return put('', area);
      const panes = [...area.querySelectorAll('m-pane')];
      if (panes.length) panes.forEach((pane, i) => put(html[i % 2 ? 'chart' : 'article'], pane)); else put(html.article, area);
      const card = document.querySelector('m-preview-page');
      if (card) put(html.chart, card);
    }, [PAGE_CSS, PAGES, this.mode === 'dark', pages] as const);
  }

  /** Drawn and still: its frames, fonts and pictures there, Margin's own panels' too. */
  async still(frames = 3) {
    await this.page.evaluate(async (n) => {
      await T.rtFrames(n);
      const images = [document, ...(window as any).__roots].flatMap((r: ParentNode) => [...r.querySelectorAll('img')]);
      await Promise.race([Promise.all(images.filter((i) => i.src && i.getClientRects().length).map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
      await document.fonts.ready;
      await T.rtFrames(1);
    }, frames);
  }

  /** What the app has told the page of its window, changed. */
  host(patch: Record<string, unknown>) { return this.page.evaluate(async (p) => { const { host, runtime } = (window as any).__rt; Object.assign(host, p); runtime.render(); await T.rtFrames(2); }, patch); }
  run(name: string, arg?: unknown) { return this.page.evaluate(([n, a]) => { T.rtBehavior(n as string, a); }, [name, arg] as const); }
  ui(patch: Record<string, unknown>) { return this.page.evaluate((p) => { T.rtSetUi(p as never); }, patch); }
  settings(patch: Record<string, unknown>) { return this.page.evaluate((p) => { T.rtSettings(p); }, patch); }

  /** The middle of a row (`tab`, `pin`, `favorite`, `folder`, `split`, by its id) or of what runs an action. */
  async at(kind: string, id?: string | number): Promise<[number, number]> {
    const found = await this.page.evaluate(([kind, id]) => {
      const { view } = (window as any).__rt.runtime;
      const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const rows = (kind as string).includes('.') ? view.actionElements(kind).filter((e: Element) => id == null || view.actionOf(e)?.arg === id)
        : view.marked('m-drag', kind).filter((e: Element) => id == null || view.subjectOf(e)?.id === id);
      const el = rows.find(seen);
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2] as [number, number];
    }, [kind, id ?? null] as const);
    if (!found) throw new Error(`no ${kind}${id == null ? '' : ` ${id}`} drawn`);
    return found;
  }
  async hover(kind: string, id?: string | number, dx = 0) { const [x, y] = await this.at(kind, id); await this.page.mouse.move(x + dx, y); }
  async click(kind: string, id?: string | number) { const [x, y] = await this.at(kind, id); await this.page.mouse.click(x, y); }
  async menu(kind: string, id?: string | number, dx = 0) { const [x, y] = await this.at(kind, id); await this.page.mouse.click(x + dx, y, { button: 'right' }); }

  /** A surface's picture, a PNG at 2x. */
  async picture(surface: Surface) {
    const drawn = await surface.draw(this);
    return Buffer.isBuffer(drawn) ? drawn : this.shoot(drawn);
  }
  async shoot(crop: Crop): Promise<Buffer> {
    await this.still();
    const view = this.page.viewportSize()!;
    let clip: Box | undefined;
    if (crop !== 'window' && !('around' in crop)) clip = crop;
    else if (crop !== 'window') {
      const box = await this.page.evaluate(([list, all]) => {
        const roots = [document, ...(window as any).__roots] as ParentNode[];
        // (A slot is often a layer as big as the window, or has no box of its own: what's in it then.)
        const boxes = (el: Element, depth = 0): DOMRect[] => {
          const r = el.getBoundingClientRect(), st = getComputedStyle(el);
          if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) return [];
          const layer = r.width >= innerWidth - 1 && r.height >= innerHeight - 1;
          if (r.width > 1 && r.height > 1 && !layer) return [r];
          return depth > 4 ? [] : [...el.children, ...(el.shadowRoot?.children ?? [])].flatMap((c) => boxes(c, depth + 1));
        };
        let out: number[] | null = null;
        for (const sel of list) {
          for (const root of roots) for (const el of root.querySelectorAll(sel)) for (const r of boxes(el)) {
            out = out ? [Math.min(out[0], r.left), Math.min(out[1], r.top), Math.max(out[2], r.right), Math.max(out[3], r.bottom)] : [r.left, r.top, r.right, r.bottom];
          }
          if (out && !all) return out;
        }
        return out;
      }, [crop.around, crop.all ?? false] as const);
      if (!box) throw new Error(`nothing drawn for ${crop.around.join(', ')}`);
      const m = crop.margin ?? 24;
      const x = Math.max(0, Math.floor(box[0] - m)), y = Math.max(0, Math.floor(box[1] - m));
      clip = { x, y, width: Math.min(view.width, Math.ceil(box[2] + m)) - x, height: Math.min(view.height, Math.ceil(box[3] + m)) - y };
      if (clip.width < 8 || clip.height < 8) throw new Error(`${crop.around.join(', ')} is outside the window`);
    }
    this.kept = clip ?? { x: 0, y: 0, width: view.width, height: view.height };
    const png = await this.page.screenshot({ animations: 'disabled', caret: 'initial', ...(clip ? { clip } : {}) });
    if (this.errors.length) throw new Error(this.errors.splice(0).join('; '));
    return png;
  }
}

// ---- the surfaces ----

const SIDE: Crop = { around: ['.margin-sidebar'], margin: 14 };
const full: Library = { full: true };
const surfaces: Surface[] = [];
const add = (group: string, id: string, title: string, draw: Surface['draw']) => surfaces.push({ id, group, title, draw });
/** A surface that's a mount, something done in it, and a crop. */
const on = (group: string, id: string, title: string, mount: Mount, crop: Crop = 'window', act?: (s: Stage) => Promise<unknown>) =>
  add(group, id, title, async (s) => { await s.mount(mount); await act?.(s); return crop; });

const MEDIA = [{ id: 'tab:103', source: 'tab', tabId: 103, title: 'Late-night focus set, two hours', subtitle: 'Tidal Radio', artwork: ART, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: NOW }];

on('window', 'window', 'The window, crowded', { library: full }, 'window');
on('window', 'window-fullscreen', 'The full-screen look', { library: full, look: 'fullscreen' }, 'window');
on('window', 'window-app', 'An app in front, media playing', { library: { full: true, appInFront: true }, ui: { media: MEDIA } }, 'window');
on('window', 'window-right', 'The sidebar on the right', { library: full, settings: { sidebarSide: 'right' } }, 'window');
on('window', 'window-hidden', 'The sidebar hidden', { library: full, settings: { sidebarPinnedOpen: false } }, 'window', async (s) => { await s.host({ sidebarDocked: false }); await s.dress(); });
on('window', 'window-over', 'The sidebar out over the page', { library: full, settings: { sidebarPinnedOpen: false } }, 'window', async (s) => { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.dress(); });
on('window', 'window-small', 'A small window', { library: full, size: [760, 520] }, 'window');
on('window', 'window-empty', 'An empty space', { library: { empty: true }, over: 'own' }, 'window');
// (The library of someone who never picked an icon, a pale gradient behind it, at a MacBook's size: docked, and out over the page.)
const PLAIN: Library = { full: true, plain: true, background: { colors: ['#a9d8bf', '#f0d5c4'], appearance: 'light', texture: 'grain', amount: 0.3, intensity: 0.5 } };
on('window', 'window-plain', 'Icons left as they come, on a pale gradient', { library: PLAIN, size: [1710, 1073] }, 'window');
on('window', 'window-plain-over', 'The same, the sidebar out over the page', { library: PLAIN, size: [1710, 1073], settings: { sidebarPinnedOpen: false, frameWhenHidden: true } }, 'window', async (s) => { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.dress(); });

on('sidebar', 'sidebar', 'The sidebar', { library: full, ui: { media: MEDIA } }, SIDE);
on('sidebar', 'sidebar-narrow', 'At its narrowest', { library: full, settings: { sidebarWidth: 160 }, ui: { media: MEDIA } }, SIDE);
on('sidebar', 'sidebar-wide', 'At its widest', { library: full, settings: { sidebarWidth: 500 }, ui: { media: MEDIA } }, SIDE);
on('sidebar', 'sidebar-tall', 'All of its rows', { library: full, size: [900, 1160] }, SIDE);
on('sidebar', 'sidebar-sound', 'Playing and muted, and the player open', { library: { full: true, sound: true }, size: [900, 1160], ui: { media: [{ ...MEDIA[0], muted: true }, { ...MEDIA[0], id: 'tab:115', tabId: 115, title: 'Spacing in folders', subtitle: 'Forge', artwork: null }] } }, SIDE, async (s) => { await s.page.locator('.mini-player').hover(); });

on('rows', 'private', 'Private windows, one in front', { library: { full: true, privates: true }, size: [900, 1160] }, SIDE);
on('rows', 'private-hover', 'A private window under the pointer', { library: { full: true, privates: true }, size: [900, 1160], settings: { sidebarWidth: 160 } }, SIDE, async (s) => { await s.page.locator('.private-row[data-private-id="private-2"]').hover(); });
on('rows', 'row-hover', 'A tab under the pointer', { library: full, size: [900, 1160] }, SIDE, (s) => s.hover('tab', 101));
on('rows', 'row-pressed', 'A tab pressed', { library: full, size: [900, 1160] }, SIDE, async (s) => { await s.hover('tab', 101); await s.page.mouse.down(); });
on('rows', 'pin-hover', 'A pin under the pointer', { library: full, size: [900, 1160] }, SIDE, (s) => s.hover('pin', 'p1'));
on('rows', 'folder-hover', 'A folder under the pointer', { library: full, size: [900, 1160] }, SIDE, (s) => s.hover('folder', 'trip'));
on('rows', 'favorite-hover', 'A favorite under the pointer', { library: full, size: [900, 1160] }, SIDE, (s) => s.hover('favorite', 'fb'));
on('rows', 'row-rename', 'A tab being renamed', { library: full, size: [900, 1160] }, SIDE, (s) => s.run('tab.rename', 101));
on('rows', 'folder-rename', 'A folder being renamed', { library: full, size: [900, 1160] }, SIDE, (s) => s.run('folder.rename', 'trip'));
on('rows', 'row-drag', 'A tab dragged, its place shown', { library: full, size: [900, 1160] }, SIDE, async (s) => {
  const from = await s.at('tab', 101), to = await s.at('tab', 110);
  await s.page.mouse.move(...from);
  await s.page.mouse.down();
  await s.page.mouse.move(from[0] + 6, from[1] + 8, { steps: 3 });
  // (To the right, so that the line shows past the row on its way.)
  await s.page.mouse.move(to[0] + 90, to[1] + 13, { steps: 6 });
});

const bottom = (n: number) => on('spaces', `spaces-${n}`, `${n} spaces at the bottom`, { library: { full: true, spaces: n } }, { around: ['.margin-sidebar > .bar', 'footer.bar', '.bar'], margin: 60 });
bottom(3); bottom(8); bottom(15);
on('spaces', 'space-title', 'The space’s name under the pointer', { library: full }, { around: ['.space-title'], margin: 60 }, async (s) => {
  const r = await s.page.locator('.space-title').first().boundingBox();
  if (r) await s.page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
});
on('spaces', 'space-editor', 'A space edited', { library: full }, SIDE, (s) => s.run('space.edit', 'home'));
on('spaces', 'space-new', 'Create a Space', { library: full }, 'window', async (s) => { await s.run('newSpace.open'); await s.dress(); });

const LIB: Crop = { around: ['.library', 'm-menu [role=menu]'], all: true, margin: 14 };
const thumb = (a: string, b: string, k: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="${a}"/><circle cx="${30 + k * 12}" cy="${36 + k * 4}" r="${16 + k * 2}" fill="${b}"/><path d="M0 ${92 - k * 4}q30-${18 + k * 3} 60 0t60 0v40H0z" fill="${b}" opacity=".55"/></svg>`;
const SHOTS = [['Harbour.png', '#28536b', '#c2948a'], ['Bench by the window.png', '#7ea8be', '#f6f0ed'], ['Roll nine.png', '#bbb193', '#28536b'], ['Rehearsal.mov', '#3b2f4a', '#e2a63d'], ['Tram stop.png', '#e4572e', '#fff3e0'], ['Slate letters.png', '#4a5859', '#f4d6cc'], ['Loaf.png', '#c97b2d', '#fff2d8'], ['North window.png', '#a8c5a0', '#3d5a45']];
const ANSWERS = {
  media: { allowed: true, rows: SHOTS.map(([title], i) => ({ id: `m${i}`, kind: title.endsWith('.mov') ? 'video' : 'image', title, at: NOW - i * 9 * HOUR, size: 10, folder: 'Desktop', local: true })) },
  downloads: { allowed: true, folder: 'Downloads', rows: [['Boarding pass.pdf', 'file', 84], ['Contact sheet.zip', 'file', 20480], ['Field recording.wav', 'audio', 9100], ['Tram map.png', 'image', 640]].map(([title, kind, kb], i) => ({ id: `d${i}`, title, kind, size: (kb as number) * 1024, at: NOW - i * 11 * HOUR })) },
  'history.activity': { rows: [{ kind: 'request', title: 'Slate specimen, 24 pages', at: NOW - 2 * HOUR, url: 'https://northtype.example/slate' }] },
  'easel.list': [['Lisbon, day by day', 14], ['Shed ideas', 6], ['Untitled', 1]].map(([title, count], i) => ({ id: `e${i}`, title, count, updated: NOW - i * 30 * HOUR })),
};
const RULES = [['wayfarer.example', 'trip', true], ['*.forge.example', 'studio', true], ['skylark.example/lis', 'trip', false]].map(([pattern, spaceId, enabled], order) => ({ id: `r${order}`, pattern, spaceId, enabled, order }));
const BOOSTS = [['lantern.example', 'Serif', 'Original', 110, true], ['forge.example', 'Mono', 'Original', 100, false]].map(([site, font, tone, size, enabled]) => JSON.stringify({ site, enabled, font, tone, size, still: false, hideImages: false }));
const SECTIONS: [string, string][] = [['easels', 'Easels'], ['routing', 'Link Routing'], ['media', 'Media'], ['downloads', 'Downloads'], ['spaces', 'Spaces'], ['boosts', 'Boosts'], ['archive', 'Archived Tabs']];
const NONE = { media: { allowed: true, rows: [] }, downloads: { allowed: true, folder: 'Downloads', rows: [] }, 'history.activity': { rows: [] }, 'easel.list': [] };
type Section = { answers?: Record<string, unknown>, archive?: boolean | number, rules?: typeof RULES, size?: [number, number], settings?: Record<string, unknown> };
/** The Library open on a section, over what it asks for. */
const inLibrary = (section: string, o: Section = {}): Mount => ({ library: { full: true, archive: o.archive ?? true }, answers: o.answers ?? ANSWERS, settings: { ...(section === 'boosts' ? { siteBoosts: BOOSTS } : {}), ...o.settings }, size: o.size ?? (section === 'spaces' ? [1280, 800] : [900, 800]) });
const toSection = (section: string, o: Section = {}, then?: (s: Stage) => Promise<unknown>) => async (s: Stage) => {
  if (section === 'routing' && !(o.rules && !o.rules.length)) await s.page.evaluate((r) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, airTraffic: r }; rt.host.setState(rt.mock.state); }, o.rules ?? RULES);
  if (section === 'media') await s.page.evaluate((thumbs) => { const { host } = (window as any).__rt, send = host.send; host.send = async (type: string, p: any) => (type === 'media' && p?.thumbs ? { thumbs: Object.fromEntries(p.thumbs.map((id: string) => [id, thumbs[`m${Number(id.slice(1)) % 5}`]])) } : send(type, p)); }, await thumbs(s.page));
  await s.run('library.open');
  await s.run('library.section', section);
  if (section === 'media' && !o.answers) await s.page.waitForFunction(() => [...(window as any).__roots].some((r: ParentNode) => r.querySelectorAll('.grid img').length >= 6), null, { timeout: 2000 }).catch(() => {});
  await then?.(s);
};
const libSurface = (id: string, title: string, section: string, o: Section = {}, then?: (s: Stage) => Promise<unknown>) => on('library', `library-${id}`, title, inLibrary(section, o), LIB, toSection(section, o, then));
/** Something in the open section's panel, Margin's own or the theme's, by a selector. */
const inPanel = async (s: Stage, selector: string) => {
  const at = await s.page.waitForFunction((sel) => {
    for (const root of [document, ...(window as any).__roots] as ParentNode[]) for (const el of root.querySelectorAll(sel)) { const r = el.getBoundingClientRect(); if (r.width && r.height && el.closest('m-menu') === null) return [r.left + r.width / 2, r.top + r.height / 2]; }
    return null;
  }, selector, { timeout: 2000 });
  return await at.jsonValue() as [number, number];
};
const press = async (s: Stage, selector: string) => s.page.mouse.click(...await inPanel(s, selector));
for (const [section, title] of SECTIONS) {
  libSurface(section, title, section);
  if (section !== 'spaces') libSurface(`${section}-empty`, `${title}, empty`, section, { answers: NONE, archive: 0, rules: [], settings: { siteBoosts: [] } }); // (there's always a space)
}
libSurface('media-ask', 'Media, before its folders are shown', 'media', { answers: { ...NONE, media: { allowed: false, rows: [] } } });
libSurface('downloads-ask', 'Downloads, before the folder is shown', 'downloads', { answers: { ...NONE, downloads: {} } });
libSurface('downloads-refused', 'Downloads, the folder not readable', 'downloads', { answers: { ...NONE, downloads: { allowed: true, error: 'refused' } } });
const MANY = Array.from({ length: 200 }, (_, i) => i);
libSurface('media-many', 'Two hundred pictures', 'media', { answers: { ...ANSWERS, media: { allowed: true, rows: MANY.map((i) => ({ ...ANSWERS.media.rows[i % 8], id: `m${i}`, at: NOW - i * 5 * HOUR })) } } }, (s) => s.page.mouse.move(...[320, 300] as const));
libSurface('downloads-many', 'Two hundred files, one still coming', 'downloads', { answers: { ...ANSWERS, downloads: { ...ANSWERS.downloads, running: [{ id: 'now', title: 'Field recordings, all of them, in one long archive.zip', state: 'running', size: 420_000_000, part: 0.375 }], rows: MANY.map((i) => ({ ...ANSWERS.downloads.rows[i % 4], id: `d${i}`, at: NOW - i * 7 * HOUR })) } } });
libSurface('archive-many', 'Two hundred archived tabs', 'archive', { archive: 200 });
libSurface('routing-many', 'Thirty rules', 'routing', { rules: MANY.slice(0, 30).map((i) => ({ id: `r${i}`, pattern: `${i % 3 ? '' : '*.'}${['wayfarer', 'forge', 'skylark', 'lantern'][i % 4]}${i}.example${i % 5 ? '' : '/a/longer/part/of/the/address'}`, spaceId: i % 2 ? 'trip' : 'studio', enabled: i % 4 !== 1, order: i })) });
libSurface('archive-one', 'One archived tab', 'archive', { archive: 1 });
libSurface('archive-none', 'A search with nothing found', 'archive', {}, async (s) => { await s.page.keyboard.insertText('zeppelin'); });
libSurface('downloads-none', 'A search with nothing found', 'downloads', {}, async (s) => { await inPanel(s, '.docked .row'); await s.page.keyboard.insertText('zeppelin'); });
libSurface('archive-filter', 'The archive’s days to choose from', 'archive', {}, async (s) => { await s.run('library.filter', 'toggle'); });
libSurface('archive-hover', 'An archived tab under the pointer', 'archive', {}, async (s) => { await s.page.mouse.move(...await inPanel(s, '.lib-row:nth-of-type(3) .lib-link, .lib-link')); });
libSurface('archive-menu', 'An archived tab’s menu', 'archive', {}, async (s) => {
  await s.page.mouse.click(...await inPanel(s, '.lib-link'), { button: 'right' });
  await s.page.locator('m-menu .menu-item').first().waitFor();
});
libSurface('archive-keys', 'An archived tab the keys are at', 'archive', {}, async (s) => { await s.page.keyboard.press('ArrowDown'); await s.page.keyboard.press('ArrowDown'); });
libSurface('downloads-hover', 'A file under the pointer', 'downloads', {}, async (s) => { await s.page.mouse.move(...await inPanel(s, '.docked .row')); });
libSurface('downloads-options', 'The folder’s options', 'downloads', {}, async (s) => { await inPanel(s, '.docked .row'); await press(s, '.docked .more'); });
libSurface('downloads-keys', 'A file with the keys', 'downloads', {}, async (s) => { await inPanel(s, '.docked .row'); await s.page.keyboard.press('ArrowDown'); });
libSurface('downloads-compact', 'Downloads in a 900 by 700 window', 'downloads', { size: [900, 700] });
libSurface('downloads-low', 'Downloads in a small window', 'downloads', { size: [900, 520] });
libSurface('media-right', 'Media, the sidebar at the right', 'media', { settings: { sidebarSide: 'right' } });
// (Spaces is as wide as its cards need: with one, with three each its own way, and with more than fit.)
for (const n of [1, 3, 8]) {
  on('library', `library-spaces-${n}`, `Spaces, ${n === 1 ? 'one' : `${n}, each its own`}`, { library: { spaces: n, varied: true }, size: [1440, 860] }, 'window', async (s) => {
    await s.page.evaluate(() => { const w = window as any; w.__rt.host.pictureUrl = () => w.__testPicture; });
    await s.page.evaluate((svg) => (window as any).__testPicture ? null : new Promise<void>((done) => {
      const img = new Image(), c = Object.assign(document.createElement('canvas'), { width: 960, height: 960 });
      img.onload = () => { c.getContext('2d')!.drawImage(img, 0, 0, 960, 960); (window as any).__testPicture = c.toDataURL('image/png'); done(); };
      img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }), thumb('#1d4a5c', '#e2a63d', 2).replace('viewBox', 'width="960" height="960" viewBox'));
    await s.run('library.open');
    await s.run('library.section', 'spaces');
    if (n > 2) await s.page.waitForFunction(() => [...(window as any).__roots].some((r: ParentNode) => [...r.querySelectorAll<HTMLElement>('.picture')].some((p) => p.style.backgroundImage.includes('data:'))), null, { timeout: 2000 }).catch(() => {});
    await s.dress();
  });
}
// (The app sends its files' pictures as PNGs or JPEGs: drawn once in each page.)
const thumbs = (page: Page) => page.evaluate(async (list) => {
  const w = window as any;
  return w.__thumbs ??= Object.fromEntries(await Promise.all(list.map(async (svg, i) => {
    const img = new Image(120, 120);
    img.src = `data:image/svg+xml;base64,${btoa(svg)}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 120, height: 120 });
    c.getContext('2d')!.drawImage(img, 0, 0, 120, 120);
    return [`m${i}`, c.toDataURL('image/png')];
  })));
}, SHOTS.map(([, a, b], i) => thumb(a, b, i % 5)));

const BAR: Crop = { around: ['.palette', 'm-palette'], margin: 40 };
const extra = (patch: Record<string, unknown>) => (s: Stage) => s.page.evaluate((p) => { const rt = (window as any).__rt; rt.mock.state = { ...rt.mock.state, ...p }; rt.host.setState(rt.mock.state); }, patch);
const palette = (typed = '', newTab = true) => async (s: Stage) => {
  await s.page.evaluate((newTab) => { (window as any).__rt.runtime.openPalette({ newTab }); }, newTab);
  if (typed) await s.page.keyboard.insertText(typed);
};
const found: Library = { full: true, archive: true };
on('palette', 'palette-new', 'The command bar for a new tab', { library: found }, 'window', palette());
on('palette', 'palette-results', 'With results', { library: found }, BAR, async (s) => { await extra({ history: { query: 'lis', rows: HISTORY, fresh: [] }, search: { query: 'lis', items: ['lisbon weather', 'lisbon tram 28', 'list of typefaces'] } })(s); await palette('lis')(s); });
on('palette', 'palette-hover', 'A result under the pointer', { library: found }, BAR, async (s) => { await palette('lis')(s); await s.hover('palette.run', await resultAt(s, 2)); });
on('palette', 'palette-commands', 'Margin’s commands', { library: found }, BAR, async (s) => { await extra({ commands: COMMANDS })(s); await palette()(s); await s.page.keyboard.press('Tab'); });
on('palette', 'palette-site', 'A site chosen to search', { library: found }, BAR, async (s) => { await palette('youtube')(s); await s.page.keyboard.press('Tab'); await s.page.keyboard.insertText('slow bread'); });
on('palette', 'palette-address', 'For the address in front', { library: found }, BAR, (s) => s.page.evaluate(() => { const rt = (window as any).__rt.runtime; rt.openPalette({ newTab: false, query: rt.vm.tab.url, selectAll: true }); }));
on('palette', 'palette-none', 'Nothing found', { library: { empty: true } }, BAR, palette('margin://nothing here'));
const resultAt = (s: Stage, n: number) => s.page.evaluate((n) => (window as any).__rt.runtime.vm.palette.rows[n]?.id, n);

// (In Margin.app's window a new tab is the bar over an empty page; in the browser's own tab it's a page of its own.)
on('launcher', 'launcher', 'A new tab in Margin', { over: 'own', library: found }, 'window', palette());
on('launcher', 'launcher-browser', 'A new tab in the browser', { over: 'browser', library: found }, 'window');
on('launcher', 'launcher-small', 'In a small window', { over: 'browser', library: found, size: [760, 620] }, 'window');

// (A list open beside another: both.)
const MENU: Crop = { around: ['m-menu [role=menu]', 'm-menu'], margin: 40 };
const menu = (id: string, title: string, kind: string, row?: string | number, act?: (s: Stage) => Promise<unknown>, its: Library = full) =>
  on('menus', `menu-${id}`, title, { library: its }, MENU, async (s) => { await s.menu(kind, row); await act?.(s); });
menu('tab', 'A tab’s menu', 'tab', 101);
menu('tab-group', 'A tab’s folders', 'tab', 101, (s) => s.click('menu.run', 'group-folders'));
menu('tab-spaces', 'A tab’s spaces', 'tab', 101, (s) => s.click('menu.run', 'group-spaces'), { full: true, spaces: 13 });
const itemOf = async (s: Stage, words: string) => {
  const id = await s.page.evaluate((w) => (window as any).__rt.runtime.vm.menu?.items.find((i: any) => String(i.label).includes(w))?.id, words);
  if (!id) throw new Error(`no ${words} in the menu`);
  return id as string;
};
menu('pin', 'A pin’s menu', 'pin', 'p1');
menu('favorite', 'A favorite’s menu', 'favorite', 'fa');
menu('folder', 'A folder’s menu', 'folder', 'trip');
menu('space', 'A space’s menu', 'space.switch', 'studio');
on('menus', 'menu-private', 'A private window’s menu', { library: { full: true, privates: true } }, MENU, async (s) => { await s.page.locator('.private-row[data-private-id="private-2"]').click({ button: 'right' }); await s.page.locator('m-menu [role=menuitem]').first().waitFor(); });
on('menus', 'menu-add', 'The + menu', { library: full }, MENU, (s) => s.click('menu.open', 'add'));
on('menus', 'icon-picker', 'The icons to choose from', { library: full }, { around: ['margin-icon-picker'], margin: 24 }, async (s) => { await s.menu('folder', 'trip'); await s.click('menu.run', await itemOf(s, 'Icon')); await s.page.locator('margin-icon-picker').waitFor(); });
on('menus', 'folder-card', 'A closed folder’s card', { library: full }, { around: ['m-folder-card'], margin: 60 }, async (s) => {
  await s.hover('folder', 'type');
  await s.page.mouse.move(...(await s.at('folder', 'type')).map((v) => v + 2) as [number, number]);
  await s.page.waitForFunction(() => !!document.querySelector('m-folder-card:not([m-closing]) *'));
});

// ---- a private window ----

// A private window of Margin's own (⇧⌘N): its pages as rows, dark in every theme (ui/private-window.ts).
const PRIVATE: Library = { privateWindow: 3 };
const outOver = async (s: Stage) => { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.dress(); };
on('private-window', 'private-window', 'A private window, three pages open', { library: PRIVATE, toolbar: 'shown' }, 'window');
on('private-window', 'private-window-over', 'Its sidebar out over the page', { library: PRIVATE, settings: { sidebarPinnedOpen: false } }, 'window', outOver);
on('private-window', 'private-window-newtab', 'Its New Tab page', { library: { privateWindow: 3, front: false }, over: 'own' }, 'window');
on('private-window', 'private-window-opens', 'A private window as it opens', { library: { privateWindow: 0 }, over: 'own', size: [860, 620] }, 'window', async (s) => { await palette()(s); });
on('private-window', 'private-window-typed', 'Its command bar, words typed', { library: PRIVATE }, BAR, async (s) => { await palette('film')(s); });
on('private-window', 'private-window-commands', 'Its few commands', { library: PRIVATE }, BAR, async (s) => { await palette()(s); await s.page.keyboard.press('Tab'); });
on('private-window', 'private-window-rows', 'Its rows, one under the pointer', { library: { privateWindow: 5 } }, SIDE, (s) => s.hover('tab', 3));
on('private-window', 'private-window-menu', 'A row’s menu there', { library: PRIVATE }, MENU, (s) => s.menu('tab', 1));
on('private-window', 'private-window-opening', 'A page on its way, a row at once', { library: { privateWindow: 'opening' } }, 'window');
on('private-window', 'private-window-whole', 'The browser’s own whole private window as its one row', { library: { privateWindow: 'whole' } }, 'window');

// ---- the toolbar, shown and hidden, its panels, a split ----

const PINNED = { toolbarPins: [['Notes', 'ext.notes'], ['Tide', 'ext.tide']].map(([name, id]) => JSON.stringify({ profile: 's-default', name, id })) };
const EXTENSIONS = [['Notes', 'ext.notes'], ['Tide', 'ext.tide'], ['Reading ruler', 'ext.ruler'], ['Colour picker', 'ext.color']].map(([name, id]) => ({ name, id }));
const mark = (c: [number, number, number], on: (x: number, y: number) => boolean) => iconPng(64, (x, y) => (on(x, y) ? [...c, 255] : [0, 0, 0, 0]));
const EXTENSION_ICONS = {
  'ext.notes': { src: mark([240, 160, 40], (x, y) => x > 12 && x < 52 && y > 8 && y < 56 && !(y > 20 && y < 26 && x > 20 && x < 44) && !(y > 34 && y < 40 && x > 20 && x < 44)), plain: false },
  'ext.tide': { src: mark([0, 0, 0], (x, y) => Math.abs(y - 32 - 9 * Math.sin(x / 7)) < 4), plain: true },
  'ext.ruler': { src: mark([80, 120, 220], (x, y) => y > 22 && y < 42 && !(x % 12 < 3 && y < 32)), plain: false },
};
const tools = { extensionIcons: EXTENSION_ICONS, pageTool: EXTENSIONS };
const pressed = (tool: string) => async (s: Stage) => {
  const b = s.page.locator(`:is(m-page-toolbar:not([m-face]), m-site-tools) [data-tool=${tool}]`).first();
  await b.click();
  await s.page.locator('m-site-panel').waitFor();
};
// (Margin's bar over the page, or the theme's own.)
const TOP: Crop = { around: ['m-page-toolbar', '.look-strip .strip', '.look-lid .lid', '.look-bar .top'], margin: 60 };
const BAR_SHOWN: Mount = { library: full, settings: PINNED, answers: tools, toolbar: 'shown' };
const PANEL: Crop = { around: ['m-site-panel'], margin: 40 };
on('toolbar', 'toolbar', 'The toolbar', BAR_SHOWN, TOP);
on('toolbar', 'toolbar-window', 'The toolbar over its page', BAR_SHOWN, 'window');
on('toolbar', 'toolbar-hidden', 'The toolbar hidden', { ...BAR_SHOWN, toolbar: 'hidden' }, 'window');
on('toolbar', 'toolbar-alone', 'The toolbar with the sidebar hidden', { ...BAR_SHOWN, settings: { ...PINNED, sidebarPinnedOpen: false } }, 'window', async (s) => { await s.host({ sidebarDocked: false }); await s.dress(); });
on('toolbar', 'toolbar-narrow', 'In a narrow window', { ...BAR_SHOWN, size: [640, 500] }, TOP);
on('toolbar', 'site-panel', 'The site’s panel', BAR_SHOWN, PANEL, pressed('controls'));
on('toolbar', 'site-extensions', 'The site’s extensions', BAR_SHOWN, PANEL, async (s) => {
  await pressed('controls')(s);
  await s.page.locator('m-site-panel').getByRole('button', { name: 'Manage Extensions' }).click();
  await s.page.locator('m-site-panel', { hasText: 'Reading ruler' }).waitFor();
});
on('split', 'split-two', 'A split of two', { library: { full: true, split: 2 } }, 'window');
on('split', 'split-three', 'A split of three, two stacked', { library: { full: true, split: 3, tree: { axis: 'horizontal', kids: ['100', { axis: 'vertical', kids: ['101', '102'], ratios: [0.5, 0.5] }], ratios: [0.55, 0.45] } } }, 'window');
on('split', 'split-four', 'A split of four', { library: { full: true, split: 4, tree: { axis: 'horizontal', kids: [{ axis: 'vertical', kids: ['100', '101'], ratios: [0.5, 0.5] }, { axis: 'vertical', kids: ['102', '104'], ratios: [0.5, 0.5] }], ratios: [0.5, 0.5] } } }, 'window');
on('split', 'split-toolbars', 'A split of two, the toolbar shown', { ...BAR_SHOWN, library: { full: true, split: 2 } }, 'window');
on('split', 'split-row', 'A split in the sidebar, under the pointer', { library: { full: true, split: 2 }, size: [900, 1160] }, SIDE, (s) => s.hover('split', 'front'));

// ---- a space's colour ----

const picker = async (s: Stage) => { await s.menu('space.switch', 'home'); await s.click('menu.run', await itemOf(s, 'Edit Theme Color')); await s.page.waitForFunction(() => T.rtPanel().open); };
on('color', 'color-picker', 'The space’s colour chosen', { library: full }, { around: ['m-picker', 'margin-background-picker'], margin: 40 }, picker);
on('color', 'color-picker-chosen', 'With colours chosen', { library: { full: true, background: { colors: ['#e0865a', '#7d5bd0'], intensity: 0.6 } } }, { around: ['m-picker', 'margin-background-picker'], margin: 40 }, picker);
on('color', 'color-own', 'The theme’s own ground, a strong color for the space', { library: { full: true, color: '#ff7a1a' } }, 'window');
on('color', 'color-own-over', 'The same, the sidebar out over the page', { library: { full: true, color: '#ff7a1a' }, settings: { sidebarPinnedOpen: false, frameWhenHidden: true } }, 'window', async (s) => { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.dress(); });
on('color', 'color-new', 'A theme new to a space whose background was a strong color', { library: { full: true, color: '#ff7a1a', painted: true } }, 'window');
on('color', 'color-new-over', 'The same, the sidebar out over the page', { library: { full: true, color: '#ff7a1a', painted: true }, settings: { sidebarPinnedOpen: false, frameWhenHidden: true } }, 'window', async (s) => { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.dress(); });
on('color', 'color-window', 'A space with its own colours', { library: { full: true, background: { colors: ['#e0865a', '#7d5bd0'], intensity: 0.6 } } }, 'window');

// ---- Margin's own pages ----

/** The window grown until nothing of its page is scrolled away. */
const tall = async (s: Stage) => {
  await s.still();
  const more = await s.page.evaluate(() => Math.max(0, ...[document, ...(window as any).__roots].flatMap((r: ParentNode) => [...r.querySelectorAll('*')])
    .filter((e) => !e.closest('.margin-sidebar') && e.clientHeight > 100 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight - e.clientHeight)));
  const { width, height } = s.page.viewportSize()!;
  if (more > 0) await s.page.setViewportSize({ width, height: Math.min(4000, height + more) });
};
const BROWSERS = { chosen: 'safari', browsers: [
  { id: 'safari', name: 'Safari', short: 'Safari', installed: true }, { id: 'chrome', name: 'Google Chrome', short: 'Chrome', installed: true, running: true, outside: true, linked: false, extension: 'off', profiles: 0, hostFile: 'missing' },
  { id: 'firefox', name: 'Firefox', short: 'Firefox', installed: true, running: true, outside: false, linked: true, extension: 'on', profiles: 1, hostFile: 'ok' }, { id: 'edge', name: 'Microsoft Edge', short: 'Edge', installed: false },
] };
const CATEGORIES: [string, string][] = [['appearance', 'Appearance'], ['tabs', 'Tabs'], ['browsing', 'Browsing'], ['apps', 'Apps'], ['browser', 'Browser'], ['brief', 'Smart Intelligence'], ['keyboard', 'Keyboard']];
on('settings', 'settings', 'Settings, as it opens', { library: full, over: 'own', ui: { settingsPage: true } }, 'window');
for (const [category, title] of CATEGORIES) {
  on('settings', `settings-${category}`, `Settings: ${title}`, { library: full, over: 'own', size: [1100, 640], settings: { browserSetup: BROWSERS }, ui: { settingsPage: true, settingsCategory: category } }, { around: ['m-page', 'm-launcher', '.settings-page'], margin: 0 }, tall);
}

const inStore = (what: string) => `[data-theme-store] ${what}`;
const STORE_PAGE: Mount = { library: full, over: 'own', ui: { themesPage: true } };
const storeReady = (s: Stage) => s.page.locator(inStore('.cap')).first().waitFor();
// (The theme next to this one, one it isn't in.)
const other = (s: Stage) => (s.id === 'luna' ? 'arcadia' : 'luna');
const onePage = (id: (s: Stage) => string) => async (s: Stage) => { await storeReady(s); await s.page.locator(inStore(`.card[data-id="${id(s)}"] .cap`)).click(); await s.page.locator(inStore('.one h1')).waitFor(); };
on('store', 'store', 'The theme store', STORE_PAGE, 'window', storeReady);
on('store', 'store-tall', 'All of its front page', STORE_PAGE, { around: ['m-page', 'm-launcher'], margin: 0 }, async (s) => { await storeReady(s); await tall(s); });
on('store', 'store-theme', 'This theme’s page, with its options', STORE_PAGE, { around: ['m-page', 'm-launcher'], margin: 0 }, async (s) => { await onePage((x) => x.id)(s); await tall(s); });
on('store', 'store-other', 'Another theme’s page', STORE_PAGE, 'window', onePage(other));
on('store', 'store-trying', 'A theme tried', STORE_PAGE, 'window', async (s) => {
  await onePage(other)(s);
  await s.page.locator(inStore('button'), { hasText: 'Try It' }).first().click();
  await s.page.locator('[data-theme-try]').waitFor();
});

// ---- what Margin says ----

const over = (id: string, title: string, ui: Record<string, unknown>, part: string) => on('notices', id, title, { library: full, ui }, { around: [part], margin: 40 });
over('notice', 'A notice', { notice: { id: 'n', text: 'Safari has a new window open outside Margin.', actions: [{ id: 'show', label: 'Show it here' }, { id: 'leave', label: 'Leave it' }] } }, 'm-notice');
over('prompt', 'A question', { prompt: { id: 'p', title: 'Delete “Weekend in Lisbon”?', text: 'Its three pins go to Archived Tabs.', actions: [{ id: 'delete', label: 'Delete', primary: true, danger: true }, { id: 'cancel', label: 'Cancel' }] } }, 'm-prompt');
over('toast', 'A toast', { toast: { id: 't', text: 'Link copied' } }, 'm-toast');
on('notices', 'update', 'A new version', { library: full, ui: { updateAvailable: true } }, SIDE);
on('notices', 'tooltip', 'What a button does', BAR_SHOWN, { around: ['m-tool-hint'], margin: 60 }, async (s) => {
  await s.page.locator(':is(m-page-toolbar, m-site-tools) [data-tool=controls]').first().hover();
  await s.page.locator('m-tool-hint').waitFor();
});
// A space's name may be cut by a scrolling row, or covered by the player or a window's size box.
for (const over of [false, true]) {
  on('notices', over ? 'space-tip-over' : 'space-tip', over ? 'A space’s name out over the page' : 'A space’s name over its button',
    { library: { full: true, spaces: 15 }, settings: { sidebarPinnedOpen: !over, frameWhenHidden: true } },
    { around: ['.chip[data-space-id="s5"] > .chip-tip', '.spaces'], all: true, margin: 24 }, async (s) => {
      if (over) { await s.host({ sidebarDocked: false }); await s.ui({ sidebar: 'peek' }); await s.dress(); }
      await s.still();
      await s.page.locator('.chip[data-space-id="s5"]').hover();
      await s.page.locator('.chip[data-space-id="s5"] > .chip-tip').waitFor();
    });
}

// ---- the page area with no page yet ----

const AREA: Crop = { around: ['m-page'], margin: 0 };
type State = Parameters<Harness['rtPageState']>;
const state = (id: string, title: string, ...args: State) => on('opening', id, title, { library: { full: true, appInFront: true }, size: [900, 520] }, AREA, async (s) => { await s.page.evaluate((a) => { T.rtPageState(...a); }, args); await s.dress(false); });
state('page-loading', 'An app opening', 'loading', 'Tape Mixer', 'example.mixer');
state('page-minimized', 'Its windows minimized', 'minimized', 'Tape Mixer', 'example.mixer', null, true);
state('page-outside', 'It’s open outside Margin', 'outside', 'Tape Mixer', 'example.mixer');
state('page-elsewhere', 'It’s in another window', 'elsewhere', 'Tape Mixer', 'example.mixer');
on('opening', 'page-slow', 'A page that takes long', { library: full, size: [900, 520] }, AREA, async (s) => { await s.page.evaluate(() => { T.rtPageSlow(true); }); await s.dress(false); });
on('opening', 'start', 'Margin starting', { library: full, size: [900, 520] }, 'window', async (s) => { await s.page.evaluate(() => { T.rtStartup(null); }); await s.dress(false); });
on('opening', 'start-stuck', 'It couldn’t start', { library: full, size: [900, 520] }, 'window', async (s) => { await s.page.evaluate(() => { T.rtStartup('Safari didn’t open.'); }); await s.dress(false); });

// ---- over the page ----

on('over', 'preview', 'A link’s preview', { library: full }, 'window', async (s) => {
  await s.page.evaluate(() => { T.rtCard({ url: 'https://wayfarer.example/lisbon', title: 'Lisbon in four slow days', loading: false }); });
  await s.dress();
});
on('over', 'quick-tab', 'Quick Tab', { library: found, ui: { peek: { url: '', littleArc: true } } }, { around: ['m-preview'], margin: 40 });
on('over', 'easel', 'An easel', { library: full, answers: { ...ANSWERS, 'easel.read': {
  id: 'e0', revision: 1, title: 'Lisbon, day by day', cards: [
    { kind: 'note', color: 0, x: 40, y: 40, text: 'Arrive Tuesday. Nothing planned but the ferry.' }, { kind: 'note', color: 2, x: 300, y: 60, text: 'Cork, sardines, a tile for the shed' },
    { kind: 'link', color: 3, x: 560, y: 40, text: 'https://wayfarer.example/lisbon' }, { kind: 'ink', color: 1, x: 90, y: 260, points: [0, 40, 30, 10, 60, 34, 90, 4, 120, 30, 150, 8] },
  ] } } }, 'window', async (s) => {
  await s.run('easel.open');
  await s.page.locator('[data-easels] button', { hasText: 'Lisbon' }).first().click();
  await s.page.locator('[data-easels] input[aria-label="Easel name"]').waitFor();
});
on('over', 'easel-list', 'Its easels', { library: full, answers: ANSWERS }, 'window', async (s) => { await s.run('easel.open'); await s.page.locator('[data-easels] button', { hasText: 'Lisbon' }).first().waitFor(); });
on('over', 'boost', 'A site’s look changed', { library: full, settings: { siteBoosts: BOOSTS } }, { around: ['[data-boosts]'], margin: 30 }, async (s) => { await s.run('boost.open'); await s.page.locator('[data-boosts] main').waitFor(); });
on('over', 'boost-gallery', 'Its ready-made looks', { library: full }, { around: ['[data-boosts]'], margin: 30 }, async (s) => { await s.run('boost.gallery'); await s.page.locator('[data-boosts] main').waitFor(); });

// ---- Smart Intelligence ----

const DAY = {
  space: 'home', request: 1, enabled: true, at: NOW - HOUR, calendar: { request: 1, status: 'ready', events: ['10:00  Slate and grotesques, with Ines', '13:30  Dentist', '18:00  Rehearsal'] },
  activity: { enabled: true, remembered: true, storageError: false, unreadable: false, apps: ['Tape Mixer', 'Ledger'], summaries: ['An hour in Tape Mixer, then the numbers for November.'], shown: [{ name: 'Tape Mixer', at: NOW - 2 * HOUR }], saved: [{ title: 'Yesterday', text: 'Lisbon, mostly: a map, two flights and a bench.' }] },
};
const topics = (page: Page) => page.evaluate(() => {
  const tab = (id: string, title: string, visits: number) => ({ id: `b-${id.repeat(64)}`, title, activity: { at: Date.now() - visits * 1_800_000, visits, kept: visits > 3 } });
  T.rtSetUi({ briefPreview: { space: 'home', request: 1, digest: true, mode: 'grouped', groups: [
    { topic: 'Lisbon', tabs: [tab('a', 'Lisbon in four slow days', 5), tab('b', 'Flights to Lisbon', 2)] }, { topic: 'Type', tabs: [tab('c', 'Letters cut in slate', 4)] },
  ] } } as never);
});
on('smart', 'brief', 'The Brief', { library: full, over: 'own', size: [1100, 760], ui: { briefPage: true } }, { around: ['m-page', 'm-launcher'], margin: 0 }, async (s) => { await s.still(); await s.ui({ briefSession: DAY }); await topics(s.page); await tall(s); });

// ---- what the app draws in a window of its own ----

const quickBar = once(() => bundled("import { createQuickBar } from './quick-bar.ts'; import { loadTheme } from './theme-loader.ts'; globalThis.QB = { createQuickBar, loadTheme };"));
const QUICK = {
  quickId: 'quick-1', browser: 'safari', profile: 's-work', host: 'lantern.example', url: 'https://lantern.example/bench', title: 'A bench by the window', space: 'home', spaceName: 'Home', emoji: '◆', color: '#7c86e8', key: '⌘O',
  actions: ['close', 'minimize', 'zoom', 'copy', 'open'], spaces: [{ id: 'studio', name: 'Studio', emoji: '●', color: '#e0865a' }, { id: 'trip', name: 'Lisbon', emoji: '▲', color: '#3fa58a' }],
};
const quick = (id: string, title: string, height: number, open: boolean) => add('apart', id, title, (s) => s.aside(980, height, async (page) => {
  await page.addScriptTag({ content: quickBar() });
  await page.evaluate(async ([p, bar, names, dark]) => {
    const w = window as any;
    const files = Object.fromEntries(Object.entries(p.files as Record<string, string>).map(([k, v]) => [k, Uint8Array.from(atob(v), (c) => c.charCodeAt(0))]));
    const theme = await w.QB.loadTheme({ ...p, files });
    if (!theme.ok) throw new Error('the theme didn’t load');
    // (The quick window under it.)
    document.body.style.background = dark ? '#1b1c20' : '#fff';
    const it = w.QB.createQuickBar({ doc: document, theme: { template: theme.template, sheets: [theme.sheet, theme.settingsSheet], marks: theme.marks }, perform() {}, resize() {}, keys() {} });
    it.show(bar, names);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await document.fonts.ready;
  }, [pkg(s.id), QUICK, FEATURES.profileNames, s.mode === 'dark'] as const);
  if (!open) return;
  await page.locator('m-quick-bar :is(.quick-more,.qb-more)').click();
  await page.locator('m-quick-bar :is(.quick-menu-item,.qb-menu-item)').first().waitFor();
}));
quick('quick-bar', 'The bar over a quick window', 52, false);
quick('quick-bar-spaces', 'Its spaces to open in', 260, true);

// (Margin.app's whole page, its part played: the fingers past half way and lifted, the space slid in, and its own theme half in over the one it came in in.)
add('apart', 'slide', 'This theme coming in over another, half way', (s) => slide(s, 1));
add('apart', 'slide-back', 'Another coming in over this one, half way', (s) => slide(s, -1));
const slide = (s: Stage, way: 1 | -1) => s.aside(...WINDOW, async (page) => {
  const { mountOverlay } = await import('../tests/theme/overlay-fixture.ts');
  const next = other(s), themes = way > 0 ? [next, s.id] : [s.id, next];
  const lib = library(s.id, { sidebarPinnedOpen: true, spaceTransition: 'slide' }, { full: true });
  lib.spaces = lib.spaces.slice(0, 2).map((sp: any, i: number) => ({ ...sp, theme: themes[i] }));
  for (const t of Object.values(lib.tabs as Record<string, any>)) t.windowId = 7;
  lib.activeSpaceByWindow = { 7: 'home' };
  const stored = { ...toStorage(lib, ['spaces', 'pins', 'favorites', 'folders', 'splits', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], { origin: 'safari-web-extension://margin', since: 1, synced: true }),
    apps: APPS, picks: { spaces: { home: 't-100', studio: `t-${Object.keys(lib.tabSpace).find((id) => lib.tabSpace[id] === 'studio')}` }, afterClose: {}, splitWith: {} } };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate((packages) => { (window as any).themePackage = (id: string) => (packages[id] ? JSON.stringify(packages[id]) : null); }, Object.fromEntries(themes.map((id) => [id, themePackage(id)])));
  await mountOverlay(page);
  await page.evaluate(([state, theme]) => { const w = window as any; w.send('state', { state }); w.send('theme', { theme }); }, [stored, themePackage(themes[0])] as const);
  await page.waitForFunction((id) => { const { drawnAhead, swapsPending } = (window as any).marginApp.stats(); return !swapsPending && drawnAhead.some((d: any) => d.space === 'studio' && d.theme === id); }, themes[1]);
  // (Held where it's half in: its opacity is an animation's, the card's way and the rims a clock's.)
  await page.evaluate(async () => {
    const w = window as any, frame = () => new Promise((r) => requestAnimationFrame(r)), phase = (p: string) => w.marginApp.receive(JSON.stringify({ type: 'wheelPhase', phase: p }));
    const layer = () => [...document.querySelectorAll('margin-next-space')].find((e) => getComputedStyle(e).visibility === 'visible');
    phase('mayBegin'); phase('began');
    for (let i = 0; i < 30; i++) {
      const at = document.querySelector('[m-swipe="spaces"]')!.getBoundingClientRect(), x = at.left + at.width / 2, y = at.top + at.height * 0.6;
      document.elementFromPoint(x, y)?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: 9, deltaY: 0, clientX: x, clientY: y }));
      await frame();
    }
    phase('ended');
    for (let i = 0; i < 300; i++) {
      await frame();
      const coming = layer()?.getAnimations()[0];
      if (!coming) continue;
      const half = Number(coming.effect!.getComputedTiming().duration) / 2, at = performance.now() + half;
      performance.now = () => at;
      for (let id = Number(setTimeout(() => {})); id > 0; id--) clearTimeout(id);
      coming.pause(); coming.currentTime = half;
      for (let n = 0; n < 3; n++) await frame();
      return;
    }
    throw new Error('its theme never came in');
  });
}, false);

const pipScript = once(() => bundled("import { createPip } from './pip.ts'; globalThis.createPip = createPip;"));
add('apart', 'pip', 'Picture in picture', (s) => s.aside(420, 236, async (page) => {
  await page.addScriptTag({ content: pipScript() });
  await page.evaluate(async (art) => {
    const pip = (window as any).createPip({ doc: document, perform() {}, screens: () => [{ left: 0, top: 0, width: 1512, height: 870 }], moveTo() {}, shown() {}, keep() {} });
    pip.show({ id: 3, title: 'Rehearsal, third take', host: 'tidal-radio.example', manual: false, playing: true, time: 72, duration: 300, aspect: 16 / 9 });
    const el = document.querySelector('m-pip')!, canvas = el.querySelector('canvas')!, img = new Image();
    img.src = art;
    await img.decode();
    el.removeAttribute('m-waiting');
    el.setAttribute('m-hover', '');
    Object.assign(canvas, { width: 840, height: 472 });
    canvas.getContext('2d')!.drawImage(img, 0, 14, 64, 36, 0, 0, 840, 472);
  }, ART.replace('viewBox="0 0 64 64"', 'width="840" height="840" viewBox="0 0 64 64"'));
}));

const quitPage = once(() => {
  const at = new URL('../app/shared/ui/quit-prompt.', import.meta.url);
  return readFileSync(new URL(`${at}html`), 'utf8').replace(/<script.*?<\/script>/, () => `<script>${bundled("import './quit-prompt.ts';")}</script>`);
});
add('apart', 'quit', 'Margin asked to quit', (s) => s.aside(480, 180, async (page) => {
  await page.addInitScript(() => { (window as any).webkit = { messageHandlers: { margin: { postMessage: async (m: { op: string }) => (m.op === 'hello' ? { note: '2 apps and 14 tabs stay open where they are.' } : null) } } }; });
  await page.goto('about:blank');
  await page.setContent(quitPage());
  await page.locator('.card').waitFor();
}, false));

export const SURFACES: readonly Surface[] = surfaces;

/** What no headless browser can draw, and why. */
export const NOT_DRAWN: readonly (readonly [what: string, why: string])[] = [
  ['A tab that’s unread', 'Margin has no such state: a tab is asleep, loading, playing sound or none of them.'],
  ['The Mac’s quit question', 'Margin.app draws its own (QuitPrompt.swift); `quit` is the page of it that other systems show.'],
  ['The window’s three buttons', 'macOS’s own where a theme leaves them to it: gray dots stand in their place.'],
  ['Liquid Glass', 'A material of the system’s, which only Margin.app’s web view has: its fallback is drawn.'],
  ['A switch’s knob', 'The browser’s own control: this WebKit draws it square, the Mac’s round.'],
  ['Lists of a form, open', 'The system’s own menus (a `select`’s): only their closed field is drawn.'],
  ['Pages and apps', 'Invented pages stand in the page area; an app in front is an empty page area.'],
];
