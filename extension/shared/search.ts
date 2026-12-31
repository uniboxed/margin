// Pure input/search helpers shared by the new-tab launcher and the palette.
import type { KeptTab, State, TabRecord } from '../../types/margin';
import * as P from './capabilities.ts';
import * as V from './view.ts';
import { appAddress, appAddresses, type InstalledApp } from './apps.ts';
import { websiteFor } from './websites.ts';
import { siteById, siteUrl } from './site-search.ts';
import { GO_KEY, learnedOf, matchOf, rankCandidates, typedText, type Candidate } from './ranking.ts';
import { perText } from './per-text.ts';
import { favoriteScopeOf } from './pinned-rules.ts';


// ---- the browser's search engine ------------------------------------------
// Margin searches with the browser's engine, never its own choice, and never
// guesses it:
//  - Chrome: the `search` API (chrome.search.query) uses Chrome's default.
//  - Safari: no such API. Margin.app reads the engine chosen in Safari's
//    Settings from macOS's record of it and searches there
//    (core/session/suggest.rs); the extension alone uses Safari's default.
// Safari's engines: their search addresses as Safari makes them on macOS (the
// core's the same: tests/fixtures/search-engines.json) and their results
// pages' hosts and paths (`searchEngineOf`: a page of search results).
const SAFARI_ENGINES = {
  google: {
    name: 'Google',
    host: /^www\.google(\.[a-z]{2,3}){1,2}$/,
    path: /^\/search$/,
    template: (host: string) => `https://${host}/search?client=safari&rls=en&q=%s&ie=UTF-8&oe=UTF-8`,
  },
  bing: {
    name: 'Bing',
    host: /^www\.bing\.com$/,
    path: /^\/search$/,
    template: (host: string) => `https://${host}/search?q=%s&form=APMCS1&PC=APMC`,
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    host: /^duckduckgo\.com$/,
    path: /^\/$/,
    template: (host: string) => `https://${host}/?q=%s&t=osx&ia=web`,
  },
  ecosia: {
    name: 'Ecosia',
    host: /^www\.ecosia\.org$/,
    path: /^\/search$/,
    template: (host: string) => `https://${host}/search?q=%s&tts=st_asaf_macos`,
  },
  yahoo: {
    name: 'Yahoo',
    host: /^([a-z]{2,10}\.)?search\.yahoo(\.[a-z]{2,3}){1,2}$/,
    path: /^\/search(;[^/]*)?$/, // Yahoo adds ;_ylt=…;_ylc=… to the path
    template: (host: string) => `https://${host}/search?ei=utf-8&fr=aaplw&p=%s`,
  },
};
// Engines Margin can search with that aren't Safari's (Settings' "Search with"; the core's the same: `MORE`).
const MORE_ENGINES = {
  brave: {
    name: 'Brave Search',
    host: /^search\.brave\.com$/,
    path: /^\/search$/,
    template: (host: string) => `https://${host}/search?q=%s`,
  },
};
const ENGINES = { ...SAFARI_ENGINES, ...MORE_ENGINES };
/** What Settings' "Search with" offers after "Same as Safari". */
const SEARCH_WITH: readonly { id: string, name: string }[] = Object.freeze(Object.entries(ENGINES).map(([id, e]) => ({ id, name: e.name })));
const SAFARI_DEFAULT = Object.freeze({ id: 'google', name: 'Google', template: SAFARI_ENGINES.google.template('www.google.com') });

// Which engine's site a URL is on (any search there), for diagnostics.
function searchEngineOf(url: string) {
  try {
    const u = new URL(url);
    return Object.values(ENGINES).find((e) => e.host.test(u.hostname) && e.path.test(u.pathname))?.name ?? null;
  } catch {
    return null;
  }
}

// What a page of an engine's search results was searched for (as Arc's sidebar names such a tab: "margin", not
// "margin - Google Search"): its query's words, trimmed (Yahoo's `p`, the others' `q`); null on any other page, and
// on a results page with no words.
// (Each address's query worked out once: shared/per-text.ts.)
const searchQueryOf = perText((url: string | null | undefined): string | null => {
  if (!url) return null;
  try {
    const u = new URL(url);
    const engine = Object.entries(ENGINES).find(([, e]) => e.host.test(u.hostname) && e.path.test(u.pathname));
    if (!engine) return null;
    const words = (u.searchParams.get(engine[0] === 'yahoo' ? 'p' : 'q') ?? '').replace(/\s+/g, ' ').trim();
    return words || null;
  } catch {
    return null;
  }
});

// A search the extension makes itself in Safari (its own pages, Margin.app not linked: no engine is known there):
// Safari's default's address. Margin.app's searches go to the engine macOS names (core/session/suggest.rs).
const searchUrl = (query: string) => SAFARI_DEFAULT.template.replace('%s', encodeURIComponent(query));
// For display: which engine a search goes to.
const engineLabel = (browserCan: Pick<P.Capabilities, 'search'> = P.capabilities) =>
  (browserCan?.search === 'browser' ? 'Chrome’s search engine' : SAFARI_DEFAULT.name);

// (A whole address: "https://" alone, or with a space in its host or a word after it, is searched. A space further in is
// an address's own, a file's name in it: browsers open it.)
const WITH_SCHEME = /^(?:https?|ftp):\/\/[^\s/?#]+(?:[/?#].*)?$|^file:\/\/\/?\S/i;
const OPAQUE_SCHEME = /^(about|data|mailto|view-source):/i;
const LOCAL = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?([/?#]\S*)?$/i;
// (Any script's letters: "müller.de". An ending of two at least, as every one is: "U.S." and "Ph.D." are words.)
const DOMAIN = /^([\p{L}\p{M}\p{N}-]+\.)+\p{L}[\p{L}\p{M}\p{N}-]+\.?(:\d+)?([/?#]\S*)?$/iu;
// A machine of one's own, by a name kept for them or by one word with a port ("mybox:8080"): no https there.
const OWN_MACHINE = /^(?:(?:[\p{L}\p{M}\p{N}-]+\.)+(?:localhost|local|test)\.?(:\d+)?|(?=[^:]*\p{L})[\p{L}\p{M}\p{N}-]+:\d{2,5})([/?#]\S*)?$/iu;
// A file's name, not a site's ("node.js", "package.json"): one word whose ending is a file's and no real domain's
// (md, sh, zip and rs are). Searched, with "Open node.js" as the second row. The core's the same (session/suggest.rs
// FILE_ENDINGS; both held to tests/fixtures/typed-addresses.json).
const FILE_NAME = /^[^\s/?#:]+\.(?:jsx?|mjs|cjs|tsx?|vue|json|txt|html?|s?css|csv|xml|ya?ml|toml|ini|log|sql|php|cpp|pdf|png|jpe?g|gif|svg|webp|docx?|xlsx?|pptx?|exe|dll|dmg|pkg|iso|apk|rar|gz|mp3|mp4|wav)$/i;
// One word that is a site's address and as well a file's name or a person's ("readme.md", "setup.py", "Mr.Bean"): opened,
// with a search for it as the second row.
const MAYBE_WORDS = /^[^\s/?#:]+\.(?:(?:md|py|rs|sh|zip|cc|pl|mov|swift|java|go|kt|rb|lua)|\p{Lu}\p{Ll}+)$/u;
// A browser's own pages: the extension can't open them, and they're nothing to search for.
export const NOT_OURS = 'Margin can’t open a browser’s own pages';
const BROWSER_PAGE = /^(?:(?:chrome|edge|brave|vivaldi|opera|firefox|moz|safari|safari-web)(?:-[a-z]+)?:\/\/|about:(?!blank$))/i;

/** Whether what's typed is a browser's own page ("chrome://settings"), which Margin can't open (`NOT_OURS` says so). */
export const isBrowserPage = (input: string) => BROWSER_PAGE.test(String(input ?? '').trim());

// Reserved for Margin's own fields. Never offer these to the browser or
// search provider, including while typing an incomplete address.
export const isLocalAddress = (input: string) => /^(?:app|margin):/i.test(input.trimStart());

// Text typed into the launcher or palette → { kind: 'url', url } or
// { kind: 'search', query } (run by the background with the browser's engine); null: nothing to open or search (a
// browser's own page among them).
function resolveInput(text: string): { kind: 'url', url: string } | { kind: 'search', query: string } | null {
  const input = (text ?? '').trim();
  if (!input || isLocalAddress(input) || BROWSER_PAGE.test(input)) return null;
  if (OPAQUE_SCHEME.test(input)) return { kind: 'url', url: input };
  if (WITH_SCHEME.test(input)) {
    try {
      const { href } = new URL(input);
      return { kind: 'url', url: /\s/.test(input) ? href : input };
    } catch { /* (no address after all: searched) */ }
  }
  if (!/\s/.test(input)) {
    if (LOCAL.test(input) || OWN_MACHINE.test(input)) return { kind: 'url', url: `http://${input}` };
    if (DOMAIN.test(input) && !FILE_NAME.test(input)) return { kind: 'url', url: `https://${input}` };
  }
  return { kind: 'search', query: input };
}

// ---- matching (the core's rule: shared/ranking.ts, margin-core library/ranking.rs) ----------------------------------

/** A query's match of a text (higher better; −∞ none; 0 for nothing typed): the ranking's match of a title. */
function fuzzyScore(query: string, text: string) {
  return matchOf({ key: '', kind: 'tab', title: text ?? '' }, query);
}

// ---- palette items --------------------------------------------------------

// One thing the palette can offer: a tab, a pin, an archived tab, a command, an installed app; `action`, what choosing
// it asks for. How it ranks is the core's rule (shared/ranking.ts): each item carries the row the ranking reads (`rank`).
export type PaletteItem = {
  id: string, kind: string, title: string, subtitle: string, url?: string, favIconUrl?: string, badge?: string,
  spaceColor?: string, section?: string, sectionStart?: boolean, action: any,
  /** a row's emoji (a space's, an action's); `search`: the typed text as a search (the go row) */
  emoji?: string, search?: boolean,
  /**
   * As Arc's command bar shows a row (docs/ARC-COMMAND-BAR.md): `detail`, what follows its title (" — weather.com": a
   * past page's address; none on a tab, a pin, a search); `completion`, the text the field completes what's typed to
   * while it's the selected row (a site's domain, a suggestion's words, an app's name; none: no completion).
   * `subtitle` stays what the typed words are matched against (a page's whole address).
   */
  detail?: string, completion?: string,
  requiresChoice?: boolean,
  /**
   * What a pick of it is learned by (the core's library/learned.rs): a tab's item (`tab:<item>`, the same open or not),
   * a pin's, an archived page's, an app's or a command's id; `go` for the typed text's own row and a suggestion.
   */
  key?: string,
  [extra: string]: unknown,
};
/** An item with the row the ranking reads (its `key` the item's). */
type Ranked = PaletteItem & { key: string, rank: Candidate };

// What a ranked row knows of its page: its whole address, its site, whether it's a page of search results. Kept by
// address: every row's is asked for at each letter typed, and reading it was over a third of a letter's work.
const PAGES_KEPT = 4000;
const pages = new Map<string, { address: string, host: string, searchPage: boolean }>();
function pageOf(url: string | undefined) {
  const address = url ?? '';
  let page = pages.get(address);
  if (!page) {
    if (pages.size >= PAGES_KEPT) pages.clear();
    page = { address, host: siteOf(url), searchPage: isSearchPage(url) };
    pages.set(address, page);
  }
  return page;
}

// The person's things the palette can offer for this window (Margin's own actions are the core's commands:
// `commandItems`). `ctx`: { windowId, tabId }.
// Margin's Settings: its own tab in Margin.app's window (margin://settings), the new tab page's #settings over a browser.
// Its Brief (margin://brief) too: each space has its own. So has its theme store (margin://themes).
function isSettingsPage(url: string | undefined) {
  return !!url && (/^margin:\/\/(settings|brief|themes)\/?$/i.test(url) || (V.isLauncherPage(url) && /#settings$/i.test(url)));
}

// The name a person gave it (a tab, a pin, a favorite), as the sidebar shows it before its page's own; '' none.
const givenName = (r: { customTitle?: unknown } | null | undefined) => (typeof r?.customTitle === 'string' ? r.customTitle.trim() : '');
// What a row is found by: the name it shows, then its other names (a renamed tab by its page's title too).
const foundBy = (...names: (string | undefined)[]) => [...new Set(names.filter(Boolean))].join(' ');

type Item = { r: TabRecord | KeptTab, open: boolean, spaceId: string | undefined };
/**
 * The item each pin and each favorite is open in (`pin:<id>`, `fav:<id>`): one row for the two, as the sidebar has one.
 * Bound to it, else at its address and no other's (the sidebar's rule: shared/view.ts); of several, the one in front,
 * then one of this window's, then any open one.
 */
function itemsOfOwners(state: State, items: Item[], ctx: { windowId: number | null, tabId: number | null }) {
  const best = new Map<string, { item: Item, rank: number }>();
  const pins = new Map((state.pins ?? []).map((p) => [p.id, p]));
  const favorites = new Map((state.favorites ?? []).map((f) => [f.id, f]));
  const pinAt = new Map((state.pins ?? []).map((p) => [`${p.spaceId} ${V.normalizeUrl(p.url)}`, p.id]));
  const favoriteAt = new Map((state.favorites ?? []).map((f) => [V.normalizeUrl(f.url), f.id]));
  for (const item of items) {
    const { r, open, spaceId } = item;
    const pin = r.pinnedBy && pins.get(r.pinnedBy)?.spaceId === spaceId ? r.pinnedBy : null;
    const favorite = r.favoriteId && favorites.has(r.favoriteId) ? r.favoriteId : null;
    const sticky = pin ? `pin:${pin}` : favorite ? `fav:${favorite}` : null;
    const at = V.normalizeUrl(r.url);
    const pinned = pinAt.get(`${spaceId} ${at}`);
    const favored = favoriteAt.get(at);
    const owner = sticky ?? (pinned ? `pin:${pinned}` : favored ? `fav:${favored}` : null);
    if (!owner) continue;
    const rank = (sticky ? 10 : 0) + (open ? (r.id === ctx.tabId ? 3 : (r as TabRecord).windowId === ctx.windowId ? 2 : 1) : 0);
    if (rank > (best.get(owner)?.rank ?? -1)) best.set(owner, { item, rank });
  }
  return new Map([...best].map(([owner, { item }]) => [owner, item]));
}

function paletteItems(state: State, ctx: { windowId: number | null; tabId: number | null; }): Ranked[] {
  const spaceId = V.activeSpaceId(state, ctx.windowId);
  const spaceOf = (id: string | undefined) => state.spaces.find((s) => s.id === id);
  const items: Ranked[] = [];
  // (Settings open in another space: not offered, which would take you there; the Settings command opens this space's
  // (Tirth, 2026-12-18).)
  const settingsElsewhere = (url: string | undefined, space: string | undefined) => isSettingsPage(url) && space !== spaceId;

  // Margin's tabs: the open ones, then those that aren't (state/model.ts keptTabs: chosen, one opens in this window).
  const tabs: Item[] = [
    ...Object.values(state.tabs ?? {}).filter((t) => !V.isPlaceholderPage(t.url)).map((r) => ({ r, open: true, spaceId: state.tabSpace?.[r.id] })),
    ...Object.values(state.keptTabs ?? {}).map((r) => ({ r, open: false, spaceId: r.spaceId })),
  ].filter((t) => !settingsElsewhere(t.r.url, t.spaceId));
  // The favorites this space shows.
  const scope = favoriteScopeOf(state, spaceId);
  const favorites = (state.favorites ?? []).filter((f) => (f.scope || 'global') === scope);
  // A pin or favorite and the tab it's open in: one row, the tab's, with the pin's name and the pin's key (its tab's
  // changes each time it's closed and opened).
  const owned = itemsOfOwners(state, tabs, ctx);
  type Owner = { key: string, name: string, title: string, also?: string, favoriteId?: string };
  const ownerOf = new Map<Item, Owner>();
  for (const p of state.pins ?? []) {
    const item = owned.get(`pin:${p.id}`);
    if (!item) continue;
    // (Gone on to another page of its site: that page's title, as the sidebar's row.)
    const moved = V.normalizeUrl(item.r.url) !== V.normalizeUrl(p.url) && item.r.title;
    ownerOf.set(item, { key: `pin:${p.id}`, name: givenName(p), title: moved || p.title || '', also: p.title });
  }
  for (const f of favorites) {
    const item = owned.get(`fav:${f.id}`);
    if (item) ownerOf.set(item, { key: `fav:${f.id}`, name: givenName(f), title: f.title ?? '', favoriteId: f.id });
  }

  for (const item of tabs) {
    const { r, open } = item;
    const owner = ownerOf.get(item);
    const space = spaceOf(item.spaceId);
    // (A favorite is everyone's: opened from here it's shown here, whatever space its tab was opened in.)
    const here = !!owner?.favoriteId || space?.id === spaceId;
    // (Learned by its item, Margin.app's: the same open or not; a browser's tab by its id; a pin's by the pin.)
    const key = owner?.key ?? `tab:${open ? (r as TabRecord).mid ?? r.id : r.id}`;
    const settings = V.isLauncherPage(r.url) && /#settings$/i.test(r.url);
    const title = settings ? 'Settings' : owner?.name || givenName(r) || owner?.title || r.title || r.url || 'Untitled';
    items.push({
      id: `tab:${r.id}`,
      kind: 'tab',
      title,
      subtitle: r.url,
      url: r.url,
      favIconUrl: V.iconFor(state, r),
      // (Arc's: "Switch to Tab" in this space, the space's name in another.)
      badge: here ? SWITCH_TO_TAB : space?.name ?? '',
      spaceColor: space?.color ?? '',
      key,
      rank: {
        key, kind: 'tab', title: settings ? title : foundBy(title, givenName(r), owner?.title, owner?.also, r.title), ...pageOf(r.url), here, open,
        ...(open ? { current: r.id === ctx.tabId } : {}), used: r.lastActive ?? 0,
      },
      action: owner?.favoriteId ? { type: 'openFavorite', favoriteId: owner.favoriteId, windowId: ctx.windowId }
        : { type: 'activateTab', tabId: r.id, ...(!open && ctx.windowId != null ? { windowId: ctx.windowId } : {}) },
    });
  }
  // The pins and favorites that aren't open.
  for (const p of state.pins ?? []) {
    const key = `pin:${p.id}`;
    if (owned.has(key)) continue;
    const space = spaceOf(p.spaceId);
    const folder = p.folderId ? (state.folders ?? []).find((f) => f.id === p.folderId && f.spaceId === p.spaceId) : null;
    const title = givenName(p) || p.title;
    items.push({
      id: key,
      kind: 'pin',
      title,
      subtitle: p.url,
      url: p.url,
      favIconUrl: V.iconFor(state, p),
      badge: folder ? `${folder.name} · ${space?.name ?? 'Pinned'}` : space?.name ?? 'Pinned',
      spaceColor: space?.color ?? '',
      key,
      rank: { key, kind: 'pin', title: foundBy(title, p.title), ...pageOf(p.url), here: p.spaceId === spaceId },
      action: { type: 'openPin', pinId: p.id, windowId: ctx.windowId },
    });
  }
  for (const f of favorites) {
    const key = `fav:${f.id}`;
    if (owned.has(key)) continue;
    const title = givenName(f) || f.title || f.url;
    items.push({
      id: key,
      kind: 'pin',
      title,
      subtitle: f.url,
      url: f.url,
      favIconUrl: V.iconFor(state, f),
      badge: 'Favorite',
      key,
      rank: { key, kind: 'pin', title: foundBy(title, f.title), ...pageOf(f.url), here: true },
      action: { type: 'openFavorite', favoriteId: f.id, windowId: ctx.windowId },
    });
  }
  for (const a of state.archive ?? []) {
    const key = `archive:${a.id}`;
    const title = a.title || a.url;
    items.push({
      id: `archive:${a.id}`,
      kind: 'archive',
      title,
      subtitle: a.url,
      url: a.url,
      favIconUrl: V.iconFor(state, a),
      badge: '',
      key,
      rank: { key, kind: 'archive', title, ...pageOf(a.url), used: a.closedAt ?? 0 },
      action: { type: 'restoreArchive', archiveId: a.id, windowId: ctx.windowId },
    });
  }

  return items;
}

// ---- Margin's commands (the core's: margin-core library/commands.rs) ----------------------------------------------
// The core says which commands there are for this window now (the state's `commands`): each one's title (words and
// capsules), the phrases it's matched by (its title and aliases, lower case, a space's or folder's name in them),
// its icon, its key's command (Margin's shortcut settings name the combination: `ctx.keyFor`), whether it can run
// now and what it runs (the UI's own actions, each checked and run as a click's: ui/runtime.ts). The page decides
// none of it: it draws them, and ranks them here among its other rows by the core's rule (shared/ranking.ts).
export type CommandPart = { text: string } | { space: { name: string, emoji: string, color: string } } | { folder: { name: string } };
export type CoreCommand = {
  id: string, command: string, title: CommandPart[], words: string[], icon: string, key: string | null, on: boolean,
  /** Its `on` with favorites per profile (the favorites setting), when that differs (Favorite Tab's). */
  onPerProfile?: boolean,
  run: [string, unknown][],
  /** A Settings command's category (the page leaves out one its Settings doesn't draw). */
  category?: string,
  /** It acts on the item in front (`CommandsSaid.row`). */
  front?: boolean,
  /** It closes tabs or a window: never first but with its words typed in full (shared/ranking.ts). */
  closes?: boolean,
};
export type CommandsSaid = { item: string | null, row: number | null, list: CoreCommand[] };
/** The Actions scope (Arc's `typeTravel` scoped search): the palette's `site` when only commands are searched. */
export const ACTIONS_SCOPE = 'actions';
// A row's id: an action's argument (ui/actions.ts ID_TEXT).
const COMMAND_ID = /^[A-Za-z0-9_:-]{1,60}$/;

/** The core's commands as the state says them, each one's shape checked; null: none said (a state from before). */
export function commandsOf(state: unknown): CommandsSaid | null {
  const said = (state as { commands?: any } | null)?.commands;
  if (!said || typeof said !== 'object' || !Array.isArray(said.list)) return null;
  const list = said.list.filter((c: any) => c && typeof c === 'object' && typeof c.id === 'string' && COMMAND_ID.test(c.id)
    && Array.isArray(c.title) && Array.isArray(c.words) && Array.isArray(c.run) && typeof c.on === 'boolean');
  return { item: typeof said.item === 'string' ? said.item : null, row: Number.isInteger(said.row) ? said.row : null, list };
}

/** A command's title as plain words (its capsules' names in their places). */
export function commandTitle(c: CoreCommand) {
  return c.title.map((p: any) => (typeof p?.text === 'string' ? p.text : p?.space?.name ?? p?.folder?.name ?? '')).filter(Boolean).join(' ');
}

/**
 * A query's match of a command's phrases (higher better; −∞ none), the ranking's (shared/ranking.ts): every typed word
 * in one phrase, at a word's start (any length) or, three letters or more, inside a word or by its letters in order.
 * A phrase typed in full is `exact`.
 */
function commandMatch(q: string, words: string[]): { score: number, exact: boolean } {
  const phrases = words.filter((w) => typeof w === 'string');
  const typed = typedText(q);
  return { score: matchOf({ key: '', kind: 'command', title: '', words: phrases }, q), exact: !!typed && phrases.includes(typed) };
}

type CommandCtx = {
  personal?: CoreCommand[],
  importing?: boolean, firstStart?: boolean,
  /** The combination Margin's shortcut settings hold for a key's command (`toggle-pin`), as its key cap ("⌘D"); ''. */
  keyFor?: ((command: string) => string) | null,
  /** The Settings categories this platform's Settings draws (null: every one). */
  categories?: readonly string[] | null,
  /** Whether the toolbar is shown in the theme drawn: its command says the other. Null: there's none to show or hide. */
  toolbar?: boolean | null,
  /** A switch the page is drawing ahead of the core (ui `switchingTo`): commands on the item in front wait for it. */
  switching?: number | string | null,
};

/** The core's commands as the palette's items (`kind: 'command'`), in the core's order. */
function commandItems(state: State, ctx: CommandCtx): Ranked[] {
  const said = commandsOf(state);
  if (!said) return [];
  const perProfile = (state as { settings?: { favoritesScope?: unknown } }).settings?.favoritesScope === 'profile';
  // (A switch drawn ahead of the core's word: the item in front isn't the one the commands name yet.)
  const ahead = ctx.switching != null && ctx.switching !== said.row;
  const out: Ranked[] = [];
  for (const c of ctx.personal ? [...ctx.personal, ...said.list] : said.list) {
    if ((c.id === 'import-browser' && !ctx.importing) || (c.id === 'set-up' && !ctx.firstStart)) continue;
    const bar = c.id === 'toggle-toolbar';
    if (bar && ctx.toolbar == null) continue;
    if (c.category && ctx.categories && !ctx.categories.includes(c.category)) continue;
    const on = (perProfile && typeof c.onPerProfile === 'boolean' ? c.onPerProfile : c.on) && !(c.front && ahead) && c.run.length > 0;
    const keys = typeof c.key === 'string' && ctx.keyFor ? ctx.keyFor(c.key) : '';
    const words = c.words.filter((w) => typeof w === 'string');
    const parts = bar && ctx.toolbar ? [{ text: 'Hide Toolbar' }] : c.title;
    const title = commandTitle({ ...c, title: parts });
    const of = typedText(c.title.map((p: any) => p?.space?.name ?? p?.folder?.name ?? '').join(' '));
    const key = `cmd:${c.id}`;
    out.push({
      id: key, kind: 'command', title, subtitle: '', badge: '',
      parts, words, icon: typeof c.icon === 'string' ? c.icon : '', keys,
      disabled: !on, command: c.command,
      key,
      rank: { key, kind: 'command', title, words, ...(of ? { of } : {}), disabled: !on, ...(c.closes === true ? { closes: true } : {}) },
      action: on ? { run: c.run.filter((step) => Array.isArray(step) && typeof step[0] === 'string').map(([name, arg]) => ({ name, arg: arg ?? undefined })) } : { run: [], disabled: true },
    });
  }
  return out;
}

// Installed apps (Margin.app with hosting on: shared/apps.ts, the state's `apps`), ranked among Margin's own rows by
// the core's rule (shared/ranking.ts): never before typing, nor for one letter, and only by their names' words (each
// typed word must start a word of the name: "code" finds Visual Studio Code, not Xcode), so an ordinary query isn't
// swamped by apps; the name typed in full or from its start lifted; at most five. Chosen, the app is asked to open it
// in the page area (`app.open`).
// Bundle IDs and hostnames contain dots but no colons. Keep row IDs within
// ui/actions.ts ID_TEXT, including long names, without changing learned app keys.
function dottedRowId(kind: 'app' | 'website', value: string) {
  const id = `${kind}:${value.replace(/\./g, ':')}`;
  if (id.length <= 64) return id;
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
  return `${kind}-${(h >>> 0).toString(36)}-${value.length}`;
}
function appItem(a: InstalledApp): Ranked {
  const id = dottedRowId('app', a.bundleId);
  return {
    id, kind: 'app', title: a.name, subtitle: '', favIconUrl: a.icon ?? undefined, badge: 'App',
    key: id, rank: { key: id, kind: 'app', title: a.name },
    action: { perform: 'app.open', arg: { bundleId: a.bundleId, name: a.name } },
  };
}

// The search engine's suggestions for what's typed (Margin.app's, from the engine macOS names: core/session/suggest.rs),
// as its window's page keeps them (ui/host-app.ts `search`): the query they're for, the engine and the suggestions.
export type SearchSuggestions = { query: string, items: string[], website?: string, engine?: { id: string, name: string } | null };
// At most this many of the engine's suggestions.
const SUGGEST_MAX = 4;
// A page of an engine's search results.
const isSearchPage = (url: string | undefined) => !!url && searchEngineOf(url) != null;

// The engine's suggestions to show for `q`: the ones kept for it, or for what it was a moment ago (typed on: the
// ones that still start with it), never the typed text itself.
function suggestionsFor(state: State, q: string): string[] {
  const kept = (state as { search?: SearchSuggestions | null }).search;
  if (!kept || !Array.isArray(kept.items) || typeof kept.query !== 'string') return [];
  const typed = q.toLowerCase();
  const asked = kept.query.toLowerCase();
  if (!typed.startsWith(asked)) return [];
  const exact = typed === asked;
  return kept.items
    .filter((s) => typeof s === 'string' && s.toLowerCase() !== typed && (exact || s.toLowerCase().startsWith(typed)))
    .slice(0, SUGGEST_MAX);
}

// ---- Margin's own history (margin-core library/history.rs: the pages visited in tabs Margin hosts) ----------------
// The page never holds the history: it asks the core for what matches what's typed (ui/host-app.ts `searchHistory`,
// `history.search`), which answers with its best pages (at most eight), ranked by the same rule and with the pages
// the bar already offers left out. They're kept as the state's `history` (the last answer, and what it had before
// that still matches) and ranked here with the other rows; `fresh` are the ones that came with the last answer and
// weren't offered before it: drawn below the rows already shown (`PALETTE_FOLD`), never above them, so nothing jumps.
export type HistoryRow = { url: string, title: string, key: string, visits: number, last: number, searchPage: boolean };
export type HistoryAnswer = { query: string, rows: HistoryRow[], fresh: string[] };
/** A history row's words on its right, as Arc's (its row says where it's from). */
export const HISTORY_BADGE = 'History';
/** The rows above the fold: the most a theme shows without scrolling (Liquid Glass: eight). A history row that comes
 * late never goes above one of them. */
export const PALETTE_FOLD = 8;

/**
 * A page's key (margin-core history.rs `page_key`; tests/fixtures/history-pages.json): an http(s) page with a host and
 * no user name or password, as the WHATWG parser writes it, no fragment, no last slash; null: not a page history keeps.
 */
export function pageKey(url: unknown) {
  if (typeof url !== 'string' || !url || url.length > 8192) return null;
  try {
    const u = new URL(url);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname || u.username || u.password) return null;
    u.hash = '';
    const href = u.href;
    return href.length > 2048 ? null : href.replace(/\/$/, '');
  } catch {
    return null;
  }
}

const HIST_KEY = /^hist:[0-9a-f]{16}$/;
/** The core's answer (`history.search`'s `rows`), each row checked; [] for anything else. */
export function historyRowsOf(v: unknown): HistoryRow[] {
  if (!Array.isArray(v)) return [];
  const out: HistoryRow[] = [];
  for (const r of v.slice(0, 16)) {
    if (!r || typeof r !== 'object') continue;
    const { url, title, key, visits, last, searchPage } = r as Record<string, unknown>;
    if (typeof url !== 'string' || !pageKey(url) || typeof key !== 'string' || !HIST_KEY.test(key)) continue;
    out.push({
      url, key,
      title: typeof title === 'string' ? title.slice(0, 300) : '',
      visits: Number.isSafeInteger(visits) && (visits as number) > 0 ? visits as number : 0,
      last: typeof last === 'number' && Number.isFinite(last) ? last : 0,
      searchPage: searchPage === true,
    });
  }
  return out;
}

// The pages the bar offers as its own rows (a tab's, open or not; a pin's; a favourite's; an archived page's): a history
// row of one is left out, its own row is there (an open tab beats its history: "Switch to Tab"). The core leaves them
// out of its answer already; this keeps it so while the state and the answer catch up with each other.
function offeredPages(state: State, items: Ranked[]) {
  const keys = new Set<string>();
  for (const i of items) {
    const k = i.url ? pageKey(i.url) : null;
    if (k) keys.add(k);
  }
  // (A pin or favorite open somewhere else in its site: its own page is its row's too.)
  for (const f of [...(state.pins ?? []), ...(state.favorites ?? [])]) {
    const k = pageKey(f?.url);
    if (k) keys.add(k);
  }
  return keys;
}

// Where a page or a search the bar opens goes: the page's own tab while its address is edited (⌘L: `inPlace`, that
// tab), this tab over Margin's new-tab page, else a new tab.
type OpensCtx = { windowId: number | null, inNewTab: boolean, inPlace?: number | string | null };
function opens(ctx: OpensCtx, what: { url: string } | { query: string }) {
  if (ctx.inPlace != null) return { type: 'navigateTab', tabId: ctx.inPlace, windowId: ctx.windowId, ...what };
  if (ctx.inNewTab) return { local: 'url' in what ? 'navigate' : 'search', ...what };
  return { type: 'url' in what ? 'newTab' : 'search', windowId: ctx.windowId, ...what };
}

// The history's pages kept (the state's `history`) as the palette's rows: "History" on the right, the page's icon
// when Margin knows its site's, its address after its title; chosen, the page opens (`opens`); deletable (its ✕, "Delete
// Suggestion": `forget`).
function historyItems(state: State, ctx: OpensCtx, offered: Set<string>): Ranked[] {
  const said = (state as { history?: HistoryAnswer | null }).history;
  // ("Keep history" off: no History rows, whatever is kept; the core answers none then too.)
  if (!said || !Array.isArray(said.rows) || (state.settings as { keepHistory?: unknown } | undefined)?.keepHistory === false) return [];
  const out: Ranked[] = [];
  for (const h of said.rows) {
    const page = pageKey(h.url);
    if (!page || offered.has(page)) continue;
    offered.add(page);
    out.push({
      id: `history:${h.key.slice(5)}`,
      kind: 'history',
      title: h.title || humanUrl(h.url) || h.url,
      subtitle: h.url,
      url: h.url,
      favIconUrl: V.iconFor(state, { url: h.url }),
      badge: HISTORY_BADGE,
      key: h.key,
      forget: h.url,
      // (Ranked by the title and address the core matched: an untitled page by its address alone.)
      rank: { key: h.key, kind: 'history', title: h.title, address: h.url, host: siteOf(h.url), searchPage: h.searchPage, used: h.last, visits: h.visits },
      action: opens(ctx, { url: h.url }),
    });
  }
  return out;
}

// What a tab's row says on its right in its own space (Arc's), its space's name in another.
export const SWITCH_TO_TAB = 'Switch to Tab';
// A page's address as Arc's rows show it: no scheme, no www., no trailing slash ("youtube.com/watch?v=…").
function humanUrl(url: string | undefined) {
  if (!url || !/^https?:/i.test(url)) return '';
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}
// A page's site, its domain with no www.
function siteOf(url: string | undefined) {
  try { return url && /^https?:/i.test(url) ? new URL(url).hostname.replace(/^www\./i, '') : ''; } catch { return ''; }
}
// A row as Arc's command bar shows it (docs/ARC-COMMAND-BAR.md Part 1): a tab's, a pin's or a search's title alone; a
// past page's with its address after it; each its completion for the field. (The ranking's row left behind.)
function asArc(item: PaletteItem): PaletteItem {
  const { rank: _rank, ...row } = item as Ranked;
  switch (row.kind) {
    case 'tab': case 'pin': return { ...row, detail: '', completion: siteOf(row.url) };
    case 'archive': return { ...row, detail: humanUrl(row.url), completion: siteOf(row.url) };
    // (A page with no title shows its address as its title: no detail after it.)
    case 'history': return { ...row, detail: row.title === humanUrl(row.url) ? '' : humanUrl(row.url), completion: siteOf(row.url) };
    case 'suggestion': return { ...row, detail: '', completion: row.title };
    case 'app': return { ...row, detail: '', completion: row.title };
    case 'go': return { ...row, detail: '' };
    default: return { ...row, detail: row.subtitle ?? '' };
  }
}

// The ranked keys back to their items (a key twice: the first).
function byKey(items: Ranked[]) {
  const map = new Map<string, Ranked>();
  for (const i of items) if (!map.has(i.key)) map.set(i.key, i);
  return map;
}

// Ranked palette results for `query`, in the order the core's rule gives (shared/ranking.ts, margin-core
// library/ranking.rs: one flat list as Arc's: a command typed in full, the top hit, the typed text's own row (Open… or
// Search for…), the engine's suggestions, the person's tabs, pins, apps and commands by score, then archived pages),
// with what the core learned of past picks (the state's `learned`). With nothing typed, the person's tabs and pins (no
// commands: the Actions scope lists them). In the Actions scope (`ctx.site` ACTIONS_SCOPE): commands only, all of
// them with nothing typed, in the core's order. With a page's address edited (`ctx.inPlace`): not that page's own tab,
// and a page of the archive goes there too. `ctx.now`: the time recency is measured from (the clock's).
// `ctx.kept`: the rows down to the one chosen by key or pointer (`keptRow`), which stay where they were seen as answers
// come late: below them, or a click would land on another row. A suggestion the new answer doesn't have stays too.
type PaletteCtx = OpensCtx & { tabId: number | null; site?: string | null; now?: number; kept?: readonly string[] } & CommandCtx;
/** A row as `ctx.kept` knows it: a suggestion by its words (its id is its place in the engine's answer), others by id. */
export const keptRow = (r: { id: string, kind: string, title: string }) => (r.kind === 'suggestion' ? `says:${r.title}` : r.id);
function rankPalette(state: State, query: string, ctx: PaletteCtx, limit = 40): PaletteItem[] {
  const q = (query ?? '').trim();
  const apps = (state as { apps?: InstalledApp[] | null }).apps;
  if (isLocalAddress(q)) {
    if (/^app:/i.test(q)) {
      const matches = appAddresses(apps, q);
      if (!matches) return [];
      return matches.rows.slice(0, limit).map(({ app, address }) => ({
        ...asArc(appItem(app)), detail: address, completion: address, requiresChoice: matches.requiresChoice,
      }));
    }
    if (/^margin:\/\/newtab\/?$/i.test(q)) return [{
      id: 'launcher', kind: 'go', title: 'New Tab', subtitle: 'margin://newtab', search: false,
      action: { type: 'openLauncher', windowId: ctx.windowId },
    }];
    const page = /^margin:\/\/(settings|newspace|themes|start)\/?$/i.exec(q)?.[1].toLowerCase();
    if (!page || (page === 'start' && !ctx.importing)) return [];
    const local = { start: ['import-browser', 'Set Up', 'import.open'], settings: ['settings', 'Settings', 'settings.open'], themes: ['settings-themes', 'Themes', 'themes.open'], newspace: ['new-space', 'New Space', 'newSpace.open'] }[page]!;
    const command = local[0];
    const rows = commandItems(state, ctx).filter(c => c.command === command).map(asArc);
    if (rows.length || commandsOf(state)) return rows;
    // The host may still be preparing its command list.
    return [{
      id: 'local-' + page, kind: 'go', title: local[1],
      subtitle: 'margin://' + page, search: false,
      action: { run: [{ name: local[2] }] },
    }];
  }
  if (BROWSER_PAGE.test(q)) return [{
    id: 'browser-page', kind: 'go', title: NOT_OURS, subtitle: '', search: false, disabled: true,
    action: { run: [], disabled: true },
  }];
  const now = ctx.now ?? Date.now();
  const learned = learnedOf(state);
  if (ctx.site === ACTIONS_SCOPE) {
    const all = commandItems(state, ctx);
    const found = byKey(all);
    // (All of them with nothing typed, however many the core has: the scope is their list.)
    return rankCandidates({ query: q, now, scope: 'actions', learned, candidates: all.map((i) => i.rank) })
      .slice(0, q ? limit : all.length).map((r) => asArc(found.get(r.key)!));
  }
  // Searching a site (Arc's site search, shared/site-search.ts): one row, what's typed searched there; none before.
  const site = siteById(ctx.site);
  if (site) {
    const url = siteUrl(site, q);
    if (!url) return [];
    const action = opens(ctx, { url });
    return [asArc({ id: 'site-go', kind: 'go', title: q, subtitle: '', emoji: '⌕', search: true, action })];
  }
  const commands = q ? commandItems(state, ctx) : [];
  const all = paletteItems(state, ctx);
  const history = q ? historyItems(state, ctx, offeredPages(state, all)) : [];
  const own = ctx.inPlace == null ? all : all.filter((i) => !i.rank.current)
    .map((i) => (i.kind === 'archive' && /^https?:/i.test(i.url ?? '') ? { ...i, action: opens(ctx, { url: i.url! }) } : i));
  const items = [...own, ...(q && Array.isArray(apps) ? apps.map(appItem) : []), ...commands, ...history];
  const found = byKey(items);
  const target = resolveInput(q);
  const isUrl = target?.kind === 'url';
  const go: PaletteItem | null = target ? {
    id: 'go',
    kind: 'go',
    // (Arc's: what's typed, as it's typed: a search's words, an address.)
    title: q,
    badge: '',
    subtitle: '',
    emoji: isUrl ? '↗' : '⌕',
    search: !isUrl,
    key: GO_KEY,
    action: opens(ctx, target.kind === 'url' ? { url: target.url } : { query: target.query }),
  } : null;
  const suggested: PaletteItem[] = isUrl || !q ? [] : suggestionsFor(state, q).map((text, i) => ({
    id: `suggest:${i}`, kind: 'suggestion', title: text, subtitle: '', emoji: '⌕', search: true, key: GO_KEY, action: opens(ctx, { query: text }),
  }));
  const input = {
    query: q, now, go: (q ? (isUrl ? 'url' : target ? 'search' : null) : null) as 'url' | 'search' | null, suggestions: suggested.length, learned,
    candidates: [...found.values()].map((i) => i.rank),
  };
  const late = lateHistory(state, q);
  const rows = held(input, late);
  const out: PaletteItem[] = [];
  for (const r of rows) {
    const item = r.key === GO_KEY ? go : r.key.startsWith('suggest:') ? suggested[Number(r.key.slice(8))] : found.get(r.key);
    if (item) out.push(item);
  }
  // (A file's name can be a site's after all: it can be opened, right below its search.)
  if (go && !isUrl && FILE_NAME.test(q)) out.splice(out.indexOf(go) + 1, 0, {
    id: 'go-open', kind: 'go', title: `Open ${q}`, subtitle: '', badge: '', emoji: '↗', search: false,
    action: opens(ctx, { url: `https://${q}` }),
  });
  // (And the other way round, a site's address that is as well a file's name: it can be searched.)
  if (go && isUrl && MAYBE_WORDS.test(q)) out.splice(out.indexOf(go) + 1, 0, {
    id: 'go-search', kind: 'go', title: `Search for ${q}`, subtitle: '', badge: '', emoji: '⌕', search: true, key: GO_KEY,
    action: opens(ctx, { query: q }),
  });
  // Four engine suggestions after the typed row can fill the whole palette.
  // Keep a matching homepage in view, including one we already offer as a
  // tab, pin or past visit. Preserve the top hit and the typed action.
  const indexed = (state as { search?: SearchSuggestions | null }).search?.website;
  const website = target?.kind === 'search' ? websiteFor(q, out, indexed) : null;
  if (website && go) {
    const { host, existing, known } = website;
    // Keep a directory choice stable if history returns that same homepage
    // after the user has already highlighted it. Other rows retain their actions.
    const freshHome = known && existing?.kind === 'history' && existing.key && late.has(existing.key);
    const url = `https://${host}/`;
    const home = existing && !freshHome ? existing : {
      id: dottedRowId('website', host), kind: 'go', title: host, completion: host.replace(/^www\./, ''), subtitle: '', badge: 'Website',
      url, emoji: '↗', search: false,
      action: opens(ctx, { url }),
    };
    // Reinsert the engine's rows after the strongest personal matches and
    // the homepage so a push cannot move it.
    const afterQuery = out.indexOf(go) + 1;
    if (suggested.length) out.splice(0, out.length, ...out.filter((r) => !suggested.includes(r)));
    const previous = existing ? out.indexOf(existing) : -1;
    // Leave the fourth row for navigation at the latest, with one engine
    // suggestion still visible in a five-row palette.
    const cap = Math.max(afterQuery, Math.min(3, limit - 1));
    let at = afterQuery;
    while (at < cap && at < out.length && out[at] !== existing && out[at].kind !== 'archive') at++;
    if (previous < 0 || previous >= afterQuery) {
      if (previous >= 0) out.splice(previous, 1);
      out.splice(at++, 0, home);
    }
    if (suggested.length) {
      // A search for the same homepage can look like a second link. Keep
      // distinct search terms, paths, ports, subdomains and query strings.
      const domain = host.replace(/^www\./, '');
      const terms = suggested.filter(s => s.title.trim().toLowerCase().replace(/^(?:https?:\/\/)?(?:www\.)?/, '').replace(/\/$/, '') !== domain);
      out.splice(at, 0, ...terms);
    }
  }
  const kept = (ctx.kept ?? []).map((of, i): PaletteItem | undefined => out.find((r) => keptRow(r) === of) ?? (of.startsWith('says:') ? {
    id: `suggest:k${i}`, kind: 'suggestion', title: of.slice(5), subtitle: '', emoji: '⌕', search: true, key: GO_KEY, action: opens(ctx, { query: of.slice(5) }),
  } : undefined)).filter((r) => !!r);
  return [...kept, ...out.filter((r) => !kept.includes(r))].slice(0, limit).map(item => {
    const row = asArc(item);
    if (website?.existing === item && (row.kind === 'tab' || row.kind === 'pin') && row.title !== row.completion) row.detail = row.completion;
    if (row.kind === 'app' && apps) {
      const address = appAddress(apps, row.action.arg.bundleId);
      if (address.includes('/', 'app://'.length)) row.detail = address;
    }
    return row;
  });
}

// The history's pages that came late for this text (`fresh`: with the answer to it, not offered before it): none once
// another text is typed (every row ranks freely on a keystroke).
function lateHistory(state: State, q: string) {
  const said = (state as { history?: HistoryAnswer | null }).history;
  if (!said || !Array.isArray(said.fresh) || !said.fresh.length || typedText(said.query) !== typedText(q)) return new Set<string>();
  return new Set(said.rows.filter((r) => said.fresh.includes(r.url)).map((r) => r.key));
}

// The rows in the rule's order, with the history's late pages held below the rows already shown: the first
// PALETTE_FOLD rows as they were without them (what was drawn before the answer came), then the rest as the rule
// orders everything. With none late: the rule's order as it is.
function held(input: Parameters<typeof rankCandidates>[0], late: Set<string>) {
  const all = rankCandidates(input);
  if (!late.size) return all;
  const before = rankCandidates({ ...input, candidates: input.candidates.filter((c) => !late.has(c.key)) });
  const top = before.slice(0, PALETTE_FOLD);
  const shown = new Set(top.map((r) => r.key));
  return [...top, ...all.filter((r) => !shown.has(r.key))];
}

export type { PaletteCtx };
export {
  SAFARI_ENGINES, SAFARI_DEFAULT, MORE_ENGINES, SEARCH_WITH, searchEngineOf, searchQueryOf, searchUrl, engineLabel,
  resolveInput, fuzzyScore, paletteItems, rankPalette, isSearchPage, commandMatch,
};
