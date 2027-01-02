// The library behind the live window, and what the app does with it: spaces, tabs, pins, folders, favorites and splits, in the shape Margin
// keeps its own, all made up. Margin.app's core has the real rules (app/shared/core/src/library); this does what a visitor can reach with them.
import { besideLeaf, canonical, leavesOf, mapLeaves, normalizeRatios, treeOf, turned } from '../../../../../extension/shared/split-tree.ts';
import { backgroundOf } from '../../../../../extension/shared/space-background.ts';

export const W = 1; // the one window
const mid = id => 't-' + id, num = m => +String(m).replace(/^t-/, ''), values = Object.values;
let next = 9000; const fresh = () => next++;

/** The tab in front of a space: the one used last. */
export const frontOf = (s, space, but) => values(s.tabs).filter(t => s.tabSpace[t.id] === space && t.id !== but).sort((a, b) => b.lastActive - a.lastActive)[0];
export const shownSpace = s => s.activeSpaceByWindow[W];
export const inFront = s => values(s.tabs).find(t => t.active);
export const splitOf = (s, id) => s.splits.find(g => g.panes.includes(mid(id)));
let clock = Date.now();
const front = (s, id) => {
  const space = id == null ? shownSpace(s) : s.tabSpace[id];
  return { ...s, activeSpaceByWindow: { [W]: space }, tabs: Object.fromEntries(values(s.tabs).map(t => [t.id, t.active === (t.id === id) && t.id !== id ? t : { ...t, active: t.id === id, ...(t.id === id && { lastActive: ++clock }) }])) };
};
const opened = (s, title, url, more = {}, space = shownSpace(s)) => {
  const id = fresh(), index = Math.max(0, ...values(s.tabs).map(t => t.index)) + 1;
  return [id, { ...s, tabs: { ...s.tabs, [id]: { id, windowId: W, index, title, url, favIconUrl: '', active: false, lastActive: ++clock, mid: mid(id), ...more } }, tabSpace: { ...s.tabSpace, [id]: space } }];
};
const put = (s, g, tree) => {
  const t = canonical(tree); if (!t || typeof t === 'string') return { ...s, splits: s.splits.filter(x => x.id !== g.id) };
  const panes = leavesOf(t), flat = t.kids.every(k => typeof k === 'string');
  return { ...s, splits: [...s.splits.filter(x => x.id !== g.id), { id: g.id, spaceId: g.spaceId, axis: t.axis, panes, ratios: t.ratios, ...(flat ? {} : { tree: t }) }] };
};
const without = (s, m) => { const g = s.splits.find(x => x.panes.includes(m)); return g ? put(s, g, mapLeaves(treeOf(g), l => l === m ? null : l)) : s; };
const site = u => { try { return new URL(u).hostname; } catch { return u; } };
const byPos = l => [...l].sort((a, b) => a.pos - b.pos);
// A row put before another of its list, or last.
const placed = (list, row, before) => { const rest = byPos(list.filter(x => x.id !== row.id)), at = before == null ? -1 : rest.findIndex(x => x.id === before); rest.splice(at < 0 ? rest.length : at, 0, row); return new Map(rest.map((x, i) => [x.id, i])); };

// near: the spaces Margin is shown, in a row: as many as somebody has, though there's one for every theme. The row goes on once its first or its last is reached, and after the
// last of all comes the first again, as on the dial beside the window (scripts/dial.js). Only at the start does the row begin with the first, so the Library is before it, as in the app.
// The space just left stays in it until the next one is there (rest), on the side it was left on.
const ROW = 6, rowAt = (s, id, stays) => {
  const all = s.spaces.map(x => x.id), n = all.length, i = all.indexOf(id), on = (a, b) => (b - a + n) % n, ends = l => [l[0], l.at(-1)].map(x => all.indexOf(x)); // on: how far on from one to the other
  const row = [s.near, s.near.slice(1), s.near.slice(0, -1)].find(l => l.length === ROW && on(...ends(l)) === ROW - 1), a = ends(row ?? s.near)[0], far = on(a, i); // (without the one that stayed)
  const from = row && far < ROW - 1 && (far || !a) ? a : !far || far > n / 2 ? i - 3 : i - 2, near = Array.from({ length: Math.min(ROW, n) }, (_, k) => all[(from + k + n) % n]);
  if (stays && all.includes(stays) && !near.includes(stays)) on(all.indexOf(stays), i) <= n / 2 ? near.unshift(stays) : near.push(stays); return { ...s, near };
};
/** What Margin is told: the spaces in the row, and what's in them. */
export function told(s) {
  if (!s.near) return s; const { near, ...rest } = s, has = new Set(near), of = list => list.filter(x => has.has(x.spaceId)), tabs = Object.fromEntries(Object.entries(s.tabs).filter(([id]) => has.has(s.tabSpace[id])));
  return { ...rest, spaces: near.map(id => s.spaces.find(x => x.id === id)).filter(Boolean), tabs, tabSpace: Object.fromEntries(Object.keys(tabs).map(id => [id, s.tabSpace[id]])), pins: of(s.pins), folders: of(s.folders), splits: of(s.splits) };
}

/** What the core says ahead for a click: the row each space shows, the one after a close, the one a split is made with. */
export function picks(s) {
  const spaces = {}, afterClose = {}, splitWith = {}, afterClear = {};
  for (const p of s.spaces) { const t = frontOf(s, p.id), stay = values(s.tabs).filter(x => s.tabSpace[x.id] === p.id && (x.pinId || x.favoriteId)).sort((a, b) => b.lastActive - a.lastActive)[0]; if (t) spaces[p.id] = mid(t.id); if (stay) afterClear[p.id] = mid(stay.id); }
  for (const t of values(s.tabs)) { const o = frontOf(s, s.tabSpace[t.id], t.id), g = splitOf(s, t.id), left = g?.panes.filter(m => m !== mid(t.id)); if (left?.length) afterClose[mid(t.id)] = left[Math.min(g.panes.indexOf(mid(t.id)), left.length - 1)]; else if (o) afterClose[mid(t.id)] = mid(o.id); if (o) splitWith[mid(t.id)] = mid(o.id); }
  return { spaces, afterClose, splitWith, afterClear };
}

const idOf = (s, v) => typeof v === 'string' ? (s.tabs[num(v)] ? num(v) : null) : v;
/** Each request a visitor can make from what's on screen: the library after it. One that isn't here changes nothing. */
const ON = {
  activateTab: (s, p) => { const id = idOf(s, p.tabId); return s.tabs[id] && front(s, id); },
  closeTab: (s, p) => {
    const id = idOf(s, p.tabId) ?? inFront(s)?.id, t = s.tabs[id]; if (!t) return; const to = num(picks(s).afterClose[mid(id)] ?? 0), { [id]: _, ...tabs } = without(s, mid(id)).tabs, base = { ...without(s, mid(id)), tabs };
    const kept = t.pinId || t.favoriteId || /^margin:/.test(t.url) ? s.archive : [{ id: 'a' + id, url: t.url, title: t.title, spaceId: s.tabSpace[id], favIconUrl: '', closedAt: Date.now() }, ...s.archive];
    return t.active ? front({ ...base, archive: kept }, to || null) : { ...base, archive: kept };
  },
  setSpace: (s, p) => { if (!s.spaces.some(x => x.id === p.spaceId)) return; const t = frontOf(s, p.spaceId), was = shownSpace(s), to = { ...(s.near ? rowAt(s, p.spaceId, was) : s), activeSpaceByWindow: { [W]: p.spaceId } }; return t ? front(to, t.id) : front(to, null); },
  openPin: (s, p) => { const x = s.pins.find(y => y.id === p.pinId); if (!x) return; const has = values(s.tabs).find(t => t.pinId === x.id); if (has) return front(s, has.id); const [id, to] = opened(s, x.title, x.url, { pinId: x.id }, x.spaceId); return front(to, id); },
  resetPin: (s, p) => ON.openPin(s, p),
  openFavorite: (s, p) => { const x = s.favorites.find(y => y.id === p.favoriteId); if (!x) return; const has = values(s.tabs).find(t => t.favoriteId === x.id && s.tabSpace[t.id] === shownSpace(s)); if (has) return front(s, has.id); const [id, to] = opened(s, x.title, x.url, { favoriteId: x.id }); return front(to, id); },
  newTab: (s, p) => {
    if (!p.url) return; const has = !p.split && values(s.tabs).find(t => t.url === p.url && s.tabSpace[t.id] === (p.spaceId ?? shownSpace(s))); if (has) return front(s, has.id);
    const [id, to] = opened(s, p.title || NAMES[p.url] || site(p.url), p.url, { ...(p.pinId && { pinId: p.pinId }), ...(p.favoriteId && { favoriteId: p.favoriteId }) }, p.spaceId ?? shownSpace(s)); if (p.background) return to; return p.split ? ON.addToSplit(to, { ...p, tabId: id }) : front(to, id);
  },
  search: (s, p) => { const q = String(p.query ?? p.text ?? '').trim(); if (!q) return; const [id, to] = opened(s, q, 'https://search.example/?q=' + encodeURIComponent(q)); return front(to, id); },
  duplicateTab: (s, p) => { const o = s.tabs[p.tabId]; if (!o) return; const [id, to] = opened(s, o.title, o.url); return front(to, id); },
  moveTab: (s, p) => {
    const t = s.tabs[p.tabId], list = values(s.tabs).filter(x => s.tabSpace[x.id] === s.tabSpace[p.tabId]).sort((a, b) => b.index - a.index); if (!t) return; const slots = list.map(x => x.index), rest = list.filter(x => x.id !== t.id);
    const near = rest.findIndex(x => x.id === (p.beforeId ?? idOf(s, p.nextTo))), at = near < 0 ? rest.length : near + (p.beforeId != null || p.side === 'before' ? 0 : 1); rest.splice(at, 0, t); return { ...s, tabs: { ...s.tabs, ...Object.fromEntries(rest.map((x, i) => [x.id, { ...x, index: slots[i] }])) } };
  },
  moveTabToSpace: (s, p) => { const id = idOf(s, p.tabId), was = s.tabs[id]; if (!was) return; const base = without(s, mid(id)), to = frontOf(base, s.tabSpace[id], id), moved = { ...base, tabSpace: { ...s.tabSpace, [id]: p.spaceId } }; return was.active ? { ...front(moved, to?.id ?? null), activeSpaceByWindow: s.activeSpaceByWindow } : moved; },
  renameTab: (s, p) => ({ ...s, tabs: { ...s.tabs, [p.tabId]: { ...s.tabs[p.tabId], title: p.title } } }),
  muteTab: (s, p) => { const t = s.tabs[p.tabId]; return t && { ...s, tabs: { ...s.tabs, [t.id]: { ...t, muted: !t.muted } } }; },
  clearToday: s => { const at = shownSpace(s), going = values(s.tabs).filter(t => s.tabSpace[t.id] === at && !t.pinId && !t.favoriteId && !splitOf(s, t.id) && !t.active); return going.reduce((l, t) => ON.closeTab(l, { tabId: t.id }) ?? l, s); },
  // Pins, folders, favorites
  pinTab: (s, p) => { const t = s.tabs[idOf(s, p.tabId)]; if (!t) return; const id = 'pin-' + fresh(), of = s.tabSpace[t.id], pin = { id, spaceId: of, url: t.url, title: t.title, ...(p.folderId && { folderId: p.folderId }), pos: 0 }, at = placed([...s.pins, ...s.folders].filter(x => x.spaceId === of && (x.folderId ?? x.parentId) == p.folderId), pin, p.beforeId); return order({ ...s, pins: [...s.pins, pin], tabs: { ...s.tabs, [t.id]: { ...t, pinId: id } } }, at); },
  unpin: (s, p) => { const x = s.pins.find(y => y.id === p.pinId), t = values(s.tabs).find(y => y.pinId === p.pinId); if (!x) return; const less = { ...s, pins: s.pins.filter(y => y !== x), tabs: t ? { ...s.tabs, [t.id]: { ...t, pinId: undefined } } : s.tabs }; if (!p.keep) return t ? less : less; let id = t?.id, to = less; if (!t) [id, to] = opened(less, x.title, x.url, {}, x.spaceId); return p.nextTo != null ? ON.moveTab(to, { tabId: id, nextTo: p.nextTo, side: p.side }) : to; },
  renamePin: (s, p) => ({ ...s, pins: s.pins.map(x => x.id === p.pinId ? { ...x, title: p.title } : x) }),
  movePin: (s, p) => { const x = s.pins.find(y => y.id === p.pinId); if (!x) return; const to = { ...x, folderId: p.folderId ?? undefined }; return order({ ...s, pins: s.pins.map(y => y === x ? to : y) }, placed([...s.pins, ...s.folders].filter(y => y.spaceId === x.spaceId && (y.folderId ?? y.parentId) == to.folderId), to, p.beforeId)); },
  moveToSpace: (s, p) => ({ ...s, pins: s.pins.map(x => x.id === p.pinId || (p.folderId && x.folderId === p.folderId) ? { ...x, spaceId: p.spaceId, ...(p.pinId && { folderId: undefined }) } : x), folders: s.folders.map(f => f.id === p.folderId ? { ...f, spaceId: p.spaceId } : f) }),
  createFolder: (s, p) => { const id = 'f-' + fresh(), of = shownSpace(s), f = { id, spaceId: of, name: 'New Folder', open: true, pos: -1, ...(p.parentId && { parentId: p.parentId }) }; let to = { ...s, folders: [...s.folders, f] }; if (p.tabId) to = ON.pinTab(to, { tabId: p.tabId, folderId: id }); for (const pin of p.pinIds ?? []) to = ON.movePin(to, { pinId: pin, folderId: id }); return [to, { folderId: id }]; },
  renameFolder: (s, p) => ({ ...s, folders: s.folders.map(f => f.id === p.folderId ? { ...f, name: p.name } : f) }),
  setFolderIcon: (s, p) => ({ ...s, folders: s.folders.map(f => f.id === p.folderId ? { ...f, emoji: p.emoji } : f) }),
  setFolderOpen: (s, p) => ({ ...s, folders: s.folders.map(f => f.id === p.folderId ? { ...f, open: p.open } : f) }),
  moveFolder: (s, p) => { const f = s.folders.find(x => x.id === p.folderId); return f && order(s, placed([...s.pins, ...s.folders].filter(y => y.spaceId === f.spaceId && (y.folderId ?? y.parentId) == f.parentId), f, p.beforeId)); },
  nestFolder: (s, p) => ({ ...s, folders: s.folders.map(f => f.id === p.folderId ? { ...f, parentId: p.parentId } : f) }),
  deleteFolder: (s, p) => ({ ...s, folders: s.folders.filter(f => f.id !== p.folderId && f.parentId !== p.folderId), pins: s.pins.filter(x => x.folderId !== p.folderId) }),
  addFavorite: (s, p) => { const x = p.pinId ? s.pins.find(y => y.id === p.pinId) : s.tabs[idOf(s, p.tabId)]; if (!x) return; const id = 'fav-' + fresh(), f = { id, url: x.url, title: x.title, pos: 99 }, at = placed(s.favorites, f, p.beforeId), t = p.pinId ? values(s.tabs).find(y => y.pinId === x.id) : x; return { ...s, favorites: byPos([...s.favorites, f].map(y => ({ ...y, pos: at.get(y.id) }))), pins: p.pinId ? s.pins.filter(y => y !== x) : s.pins, tabs: t ? { ...s.tabs, [t.id]: { ...t, pinId: undefined, favoriteId: id } } : s.tabs }; },
  removeFavorite: (s, p) => { const x = s.favorites.find(y => y.id === p.favoriteId), t = values(s.tabs).find(y => y.favoriteId === p.favoriteId); if (!x) return; const less = { ...s, favorites: s.favorites.filter(y => y !== x), tabs: t ? { ...s.tabs, [t.id]: { ...t, favoriteId: undefined } } : s.tabs }; return p.keep && !t ? opened(less, x.title, x.url)[1] : less; },
  pinFavorite: (s, p) => { const x = s.favorites.find(y => y.id === p.favoriteId); if (!x) return; const [id, to] = opened(s, x.title, x.url), less = ON.removeFavorite(to, p); return ON.closeTab(ON.pinTab(less, { tabId: id, folderId: p.folderId, beforeId: p.beforeId }), { tabId: id }); },
  moveFavorite: (s, p) => { const x = s.favorites.find(y => y.id === p.favoriteId), at = x && placed(s.favorites, x, p.beforeId); return x && { ...s, favorites: byPos(s.favorites.map(y => ({ ...y, pos: at.get(y.id) }))) }; },
  // Spaces
  createSpace: (s, p) => { const id = 'space-' + fresh(), space = { id, name: p.name || 'New Space', emoji: p.emoji || '', color: p.color || '#8fb8a0', theme: p.theme ?? s.settings.theme }; const at = s.near ? s.spaces.findIndex(x => x.id === s.near.at(-1)) + 1 : s.spaces.length, spaces = s.spaces.toSpliced(at, 0, space); return [{ ...front({ ...s, spaces, ...(s.near && { near: [...s.near, id] }) }, null), activeSpaceByWindow: { [W]: id } }, { spaceId: id }]; },
  renameSpace: (s, p) => ({ ...s, spaces: s.spaces.map(x => x.id !== p.spaceId ? x : { ...x, ...Object.fromEntries(['name', 'emoji', 'color', 'painted'].filter(k => p[k] !== undefined).map(k => [k, p[k]])), ...(p.theme !== undefined && { theme: p.theme ?? s.settings.theme }), ...('background' in p && { background: backgroundOf(p.background) }) }) }),
  setSpaceTheme: (s, p) => ({ ...s, spaces: s.spaces.map(x => x.id === p.spaceId ? { ...x, theme: p.theme ?? s.settings.theme } : x) }),
  orderSpaces: (s, p) => { const has = new Set(p.spaceIds), row = p.spaceIds.map(id => s.spaces.find(x => x.id === id)).filter(Boolean), spaces = [...s.spaces]; for (const id of (s.near ?? s.spaces.map(x => x.id)).filter(id => has.has(id))) spaces[s.spaces.findIndex(x => x.id === id)] = row.shift(); return { ...s, spaces, ...(s.near && { near: p.spaceIds }) }; },
  deleteSpace: (s, p) => { if (s.spaces.length < 2) return; const gone = t => s.tabSpace[t.id] === p.spaceId, to = { ...s, spaces: s.spaces.filter(x => x.id !== p.spaceId), ...(s.near && { near: s.near.filter(x => x !== p.spaceId) }), pins: s.pins.filter(x => x.spaceId !== p.spaceId), folders: s.folders.filter(x => x.spaceId !== p.spaceId), splits: s.splits.filter(x => x.spaceId !== p.spaceId), tabs: Object.fromEntries(values(s.tabs).filter(t => !gone(t)).map(t => [t.id, t])) }; return shownSpace(s) === p.spaceId ? ON.setSpace(to, { spaceId: (to.near ?? to.spaces.map(x => x.id))[0] ?? to.spaces[0].id }) : to; },
  // Splits. A pane is its row's item.
  addToSplit: (s, p) => {
    const id = idOf(s, p.tabId), m = mid(id); if (!s.tabs[id]) return; let g = p.splitId && s.splits.find(x => x.id === p.splitId); const base = s.splits.some(x => x.panes.includes(m)) ? without(s, m) : s;
    if (g) g = base.splits.find(x => x.id === g.id) ?? g; else { const near = idOf(s, p.nextTo) ?? values(s.tabs).filter(t => s.tabSpace[t.id] === s.tabSpace[id] && t.id !== id).sort((a, b) => b.lastActive - a.lastActive)[0]?.id; if (near == null) return; const has = splitOf(base, near); if (has) g = has; else { const pair = [mid(near), m]; if (p.at === 0) pair.reverse(); return front({ ...base, splits: [...base.splits, { id: 'split-' + fresh(), spaceId: s.tabSpace[near], axis: p.axis ?? 'horizontal', panes: pair, ratios: [.5, .5] }] }, id); } }
    const tree = treeOf(g); if (p.replace) return front(put(base, g, mapLeaves(tree, l => l === p.replace ? m : l)), id);
    const target = p.beside ?? g.panes.at(-1), to = besideLeaf(tree, target, p.side ?? (tree.axis === 'vertical' ? 'bottom' : 'right'), m); return to && front(put(base, g, to), id);
  },
  openSplit: (s, p) => { const g = s.splits.find(x => x.id === p.splitId); return g && front(s, num(g.panes[0])); },
  removeFromSplit: (s, p) => { const id = idOf(s, p.tabId), m = mid(id), to = without(s, m); return s.tabs[id]?.active ? front(to, num(picks(s).afterClose[m] ?? 0) || id) : to; },
  breakOutSplit: (s, p) => { const m = mid(idOf(s, p.tabId)); return p.all ? { ...s, splits: s.splits.filter(g => !g.panes.includes(m)) } : without(s, m); },
  resizeSplit: (s, p) => { const g = s.splits.find(x => x.id === p.splitId); if (!g) return; const set = (k, [i, ...more] = []) => i == null ? { ...k, ratios: normalizeRatios(p.ratios, k.kids.length) } : { ...k, kids: k.kids.map((x, j) => j === i ? set(x, more) : x) }; return put(s, g, set(treeOf(g), p.path)); },
  toggleSplitAxis: (s, p) => { const g = s.splits.find(x => x.id === p.splitId); return g && put(s, g, turned(treeOf(g))); },
  swapSplit: (s, p) => { const g = s.splits.find(x => x.id === p.splitId); if (!g) return; const a = typeof p.a === 'number' ? g.panes[p.a] : p.a ?? g.panes[0], b = typeof p.b === 'number' ? g.panes[p.b] : p.b ?? g.panes[1]; return put(s, g, mapLeaves(treeOf(g), l => l === a ? b : l === b ? a : l)); },
  arrangeSplit: (s, p) => { const g = s.splits.find(x => x.id === p.splitId); if (!g) return; const n = g.panes, row = (axis, kids) => ({ axis, kids, ratios: kids.map(() => 1) }); return put(s, g, p.preset === 'stack' || p.preset === 'rows' ? row('vertical', n) : p.preset === 'grid' && n.length > 3 ? row('vertical', [row('horizontal', n.slice(0, n.length >> 1)), row('horizontal', n.slice(n.length >> 1))]) : p.preset?.startsWith('main') && n.length > 2 ? { axis: 'horizontal', kids: [p.main ?? n[0], row('vertical', n.filter(m => m !== (p.main ?? n[0])))], ratios: [2, 1] } : row('horizontal', n)); },
  // A page's own way there and back
  navigateTab: (s, p) => { const t = p.tabId == null ? inFront(s) : s.tabs[idOf(s, p.tabId)]; return t && p.url && went(s, t, { url: p.url, title: p.title || NAMES[p.url] || site(p.url) }, [...(t.was ?? []), { url: t.url, title: t.title }], []); },
  openHere: (s, p) => ON.navigateTab(s, p),
  goBack: s => { const t = inFront(s), was = [...(t?.was ?? [])], to = was.pop(); return to && went(s, t, to, was, [...(t.next ?? []), { url: t.url, title: t.title }]); },
  goForward: s => { const t = inFront(s), next = [...(t?.next ?? [])], to = next.pop(); return to && went(s, t, to, [...(t.was ?? []), { url: t.url, title: t.title }], next); },
  reload: s => { const t = inFront(s); return t && went(s, t, { url: t.url, title: t.title }, t.was ?? [], t.next ?? []); }, stop: s => s,
  // The rest
  updateSettings: (s, p) => ({ ...s, settings: { ...s.settings, ...p.patch } }),
  updateThemeSettings: (s, p) => ({ ...s, settings: { ...s.settings, themes: { ...s.settings.themes, [p.themeId]: { ...s.settings.themes?.[p.themeId], ...p.patch } } } }),
  restoreArchive: (s, p) => { const a = s.archive.find(x => x.id === p.archiveId); if (!a) return; const [id, to] = opened({ ...s, archive: s.archive.filter(x => x !== a) }, a.title, a.url, {}, s.spaces.some(x => x.id === a.spaceId) ? a.spaceId : shownSpace(s)); return front(to, id); },
  restoreLastArchive: s => s.archive[0] && ON.restoreArchive(s, { archiveId: s.archive[0].id }),
  removeArchive: (s, p) => ({ ...s, archive: p.all ? [] : s.archive.filter(x => x.id !== p.archiveId) }),
  openLauncher: (s, p) => own(s, p.settings ? 'settings' : 'settings'), openMarginPage: (s, p) => own(s, p.page),
};
const went = (s, t, to, was, next) => ({ ...s, tabs: { ...s.tabs, [t.id]: { ...t, ...to, was, next, seen: (t.seen ?? 0) + 1 } } });
const TITLES = { settings: 'Settings', themes: 'Themes' }, own = (s, page) => { if (!TITLES[page]) return; const url = 'margin://' + page, has = values(s.tabs).find(t => t.url === url && s.tabSpace[t.id] === shownSpace(s)); if (has) return front(s, has.id); const [id, to] = opened(s, TITLES[page], url); return front(to, id); };
const order = (s, at) => ({ ...s, pins: s.pins.map(x => at.has(x.id) ? { ...x, pos: at.get(x.id) } : x), folders: s.folders.map(x => at.has(x.id) ? { ...x, pos: at.get(x.id) } : x) });
export const NAMES = {};
export const known = type => type in ON;

/** The library, what it answers and what ⌘Z takes back. */
export function library(first, changed) {
  let s = first; const past = [];
  const set = to => { if (to && to !== s) { s = to; changed(s); } };
  return {
    get state() { return s; }, set,
    ask(type, payload = {}) {
      if (type === 'undo') { const was = past.pop(); if (was) set({ ...was, activeSpaceByWindow: s.activeSpaceByWindow }); return { undone: !!was }; }
      const to = ON[type]?.(s, payload); if (!to) return {}; const [l, said] = Array.isArray(to) ? to : [to, {}];
      if (!['activateTab', 'setSpace', 'resizeSplit', 'updateSettings', 'updateThemeSettings', 'setFolderOpen', 'openLauncher', 'openMarginPage', 'navigateTab', 'openHere', 'goBack', 'goForward', 'reload', 'stop', 'search', 'newTab'].includes(type)) { past.push(s); if (past.length > 30) past.shift(); }
      set(l); return said;
    },
    back(to) { past.length = 0; set(to); },
    /** A space far off put in the row beside the one shown, for one slide to it. */
    near(id) { if (!s.near || s.near.includes(id)) return; const { near } = rowAt(s, id, shownSpace(s)); set({ ...s, near }); },
    /** The space that was left goes from the row. */
    rest() { if (!s.near) return; const to = rowAt(s, shownSpace(s)); if (to.near.join() !== s.near.join()) set(to); },
  };
}
