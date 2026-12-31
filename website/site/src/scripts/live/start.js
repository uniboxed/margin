// Margin's first start in the live window (/window/#first), for the film of it: the page is Margin's own (app/shared/ui/start/), what the app would
// find on a Mac is made up here. Browsers by name only: their icons are the apps' own, and none is on this site.
const rows = [['safari', 'Safari'], ['chrome', 'Chrome'], ['firefox', 'Firefox']].map(([id, name]) => ({ id, name, brings: 'bookmarks', way: 'folder', installed: true }));
const mark = { is: 'open' }, ready = { chosen: 'safari', access: 'on', browsers: [{ id: 'safari', name: 'Safari', extension: 'on', installed: true, sites: true }] };

// The hand has to find its buttons (tour.js, begin).
const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: 'open' }); };

/** What the app has besides: the page, and what it knows about this Mac. */
export const FEATURES = ['importing', 'firstStart'];
export const begun = lib => { const old = Object.fromEntries(Object.values(lib.tabs).map(t => [t.id, { ...t, active: false }])), id = 90, space = lib.spaces[0].id; return { ...lib, tabs: { ...old, [id]: { ...Object.values(lib.tabs)[0], id, mid: 't-' + id, url: 'margin://start', title: 'Set Up', active: true, lastActive: Date.now() } }, tabSpace: { ...lib.tabSpace, [id]: space }, settings: { ...lib.settings, sidebarPinnedOpen: false, firstStart: mark, browserSetup: ready } }; };
export const answers = say => ({
  'import.sources': () => say({ step: 'sources', rows, others: [], busy: false, mark, opensIn: 'safari' }),
  'start.empty': () => say({ step: 'sources', rows, others: [], busy: false, mark: { ...mark, picked: 'empty' }, just: { goneOn: true }, opensIn: 'safari' }),
});
