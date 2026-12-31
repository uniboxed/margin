// Margin's first start in the live window (/window/#first), for the film of it: its pages are Margin's own (app/shared/ui/start/), what the app would
// find on a Mac is made up here. The page that asks where your tabs are is gone past before it's drawn: it shows every browser's own icon, and none of
// those is on this site.
const mark = { is: 'open' }, picked = { ...mark, picked: 'empty' };
const setup = (extension, sites, access) => ({ chosen: 'safari', access, accessName: 'System & App Protection Override', browsers: [{ id: 'safari', name: 'Safari', installed: true, extension, sites }] });
const STEPS = [setup('off', false, 'off'), setup('on', false, 'off'), setup('on', true, 'off'), setup('on', true, 'on')]; // what's allowed, after each step

// The hand has to find its buttons (tour.js, begin).
const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: 'open' }); };

/** What the app has besides: the page, and what it knows about this Mac. */
export const FEATURES = ['importing', 'firstStart'];
export const begun = lib => {
  const old = Object.fromEntries(Object.values(lib.tabs).map(t => [t.id, { ...t, active: false }])), id = 90, space = lib.spaces[0].id;
  return { ...lib, spaces: lib.spaces.map(s => s.id === space ? { ...s, theme: undefined } : s), tabs: { ...old, [id]: { ...Object.values(lib.tabs)[0], id, mid: 't-' + id, url: 'margin://start', title: 'Set Up', active: true, lastActive: Date.now() } }, tabSpace: { ...lib.tabSpace, [id]: space }, settings: { ...lib.settings, sidebarPinnedOpen: false, firstStart: mark, browserSetup: STEPS[0] } };
};
export function answers({ lib, send }) {
  let done = 0, now = { mark }; const say = to => send('import', { step: 'sources', rows: [], others: [], busy: false, opensIn: 'safari', ...(now = to ?? now) }), keep = patch => lib.ask('updateSettings', { patch });
  return {
    'import.sources': () => say(), 'start.on': () => say({ mark: picked, just: { goneOn: true } }),
    'browser.fix': () => setTimeout(() => keep({ browserSetup: STEPS[++done] }), 900),
    /** From the welcome to the looks. The sidebar opens first: the page is drawn again for it, which would end its coming in. */
    past() {
      done = 0; now = { mark: picked, just: {} }; const box = document.querySelector('[data-start]').shadowRoot.querySelector('.start'), stage = box.querySelector('.stage'); stage.style.visibility = 'hidden'; keep({ sidebarPinnedOpen: true, firstStart: picked });
      setTimeout(() => { say(); box.querySelector('.under').replaceChildren(); box.classList.remove('turned'); stage.style.visibility = ''; }, 80);
    },
  };
}
