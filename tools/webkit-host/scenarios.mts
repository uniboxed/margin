// Scenarios for the WebKit host: steps it plays, and checks that must pass.
// `node scenarios.mts <name>` prints one as JSON (run.sh does this).
//
// Steps (host.swift):
//   { op: 'open', name, url: '/p/A' | 'ext:<path>', active?, asleep?, selectedFirst? }  a tab (selectedFirst:
//                              in front before the extension hears it was made, as Safari's New Tab)
//   { op: 'install', sameId? } / { op: 'uninstall', keepWorld? }  Margin (sameId: as an update would;
//                              keepWorld: open pages keep Margin's content-script world, and the old
//                              copy's globals and `browser` in it, as Safari keeps them when it reloads Margin)
//   { op: 'sleep', name }      the tab's web view goes away (Safari unloading it)
//   { op: 'wait', ms }
//   { op: 'eval', in, js }     run JS in Margin's content-script world of a tab, log the result
//   { op: 'page', in, js }     the same in the page's own world
//   { op: 'check' | 'checkPage', in, js, label, timeout? }  wait until js returns true
//   { op: 'state' }            log which tab is shown, hidden or asleep
//   { op: 'snapshot', file }   PNG of the shown tab
//   { op: 'deny', pattern }    take a site permission away (as in Safari's settings)
//   { op: 'zoom', factor }     the shown tab's page zoom (as ⌘+ / ⌘−)
//   { op: 'pinch', deltas, x?, y? }  real magnify events for the shown tab's web view (x, y: in the
//                              window); the first delta is the Began's; logs its native magnification
//   { op: 'show', name }       Safari itself bringing a tab to the front (its tab bar)
//   { op: 'close', name, windowClosing? }  Safari closing a tab itself (its tab bar, ⌘W), or with
//                              its window (tabs.onRemoved's isWindowClosing; the window stays here)
//   { op: 'restart', late?, lateMs?, drop? }  a Safari relaunch (host.swift); `drop`: names of tabs
//                              Safari doesn't bring back
//   { op: 'flip', to, back }   one tab to the front and another back, in the same run loop turn
//   { op: 'probeShow', name, nth? }  count the web view's layers in each turn committed after
//                              the nth show of the tab from now on (empty: WebKit's empty view)
//   { op: 'checkProbe', name, maxMs, label }  that show had its content within maxMs
//   { op: 'showProbe', name }  show a tab and log the same, with how long the show took
//   { op: 'mouse', in, type: 'down' | 'drag' | 'up', at?, mods?, steps? }  a real press, drag or
//                              release of the mouse's main button; `at`: JavaScript (Margin's content
//                              world) returning [x, y] (the last point if left out); a drag moves there
//                              from the last point in `steps` moves (12) a frame apart; a drag and a
//                              release go where the press did
//   { op: 'stall', name, ms }  the tab's next activation by Margin (tabs.update) is carried out and
//                              answered only ms later (Safari's update of a tab whose process hangs)
//   { op: 'pid', name }        keep the tab's web content process id now (logged)
//   { op: 'pidGone', name, label, timeout? }  that process has exited (its memory given back)
//   { op: 'appStart' } / { op: 'appQuit' } / { op: 'appKill' } / { op: 'appPings' }  Margin.app's
//                              real end of the link (link-server/), started (native messaging
//                              goes to it), saying goodbye, killed; the copy's pings logged
//   { op: 'appMark' }          what the app's end says from now on is what appHeard looks at
//   { op: 'appHeard', label, has: [text], timeout?, none? }  a line the app's end said (link-server/:
//                              its `ev` lines, a push with its msg) has every text; none: no such line
//   { op: 'appReq', type, payload? | in, js, fromHeard? }  a request from the app's UI for the copy's first
//                              window; `js` (Margin's world of tab `in`) returns its payload as JSON text;
//                              `fromHeard: { has, field }`: that field of the last line the app's end heard
//                              with every text in `has`, added to the payload (a window or tab id)
//   { op: 'noTab', name, label, ms? }  no tab named `name` (new1: the first the extension makes) within ms
//   { op: 'deferLoads' }       from now on, a tab asleep loads only if it's still the one shown
//                              once the run loop turn is over (Safari putting its load off); its
//                              view is made as it's selected all the same (no page: a script there
//                              gets an error in place of a result, as in Safari)

// A step (the list above); scenarios are lists of them, printed as JSON.
type Step = { op: string, [field: string]: unknown };

// `js`: an expression, or statements ending in `return …`.
const body = (js: string) => (/\breturn\b/.test(js) ? js : `return ${js}`);
const check = (tab: string, label: string, js: string, timeout?: number) => ({ op: 'check', in: tab, label, js: body(js), ...(timeout ? { timeout } : {}) });
const checkPage = (tab: string, label: string, js: string, timeout?: number) => ({ op: 'checkPage', in: tab, label, js: body(js), ...(timeout ? { timeout } : {}) });
const wait = (ms: number) => ({ op: 'wait', ms });
// A fresh new tab Margin.app doesn't take, handed to Safari's own start page by Margin's new-tab page (2026-11-27):
// this host can't open `favorites://` ("unsupported URL", it logs `load <tab> favorites://`), so the tab ends at
// about:blank here, off Margin's page; on Safari itself, its start page.
const HANDED = `location.href === 'about:blank'`;
// Margin's core runs in this page and has the state. It draws nothing there,
// linked to Margin.app or not (Margin 2 Phase 2 step 5: the app draws Margin's UI).
const ready = (tab: string) => check(tab, `${tab}: Margin runs here, with the state`, `!!Margin.content?.getState?.().state?.spaces?.length`, 5000);
// Probe the current background with a read-only request. The old windowState
// message was retired with browser-managed full screen. No retries in a burst.
const backgroundReplies = `const said = await Promise.all(Array.from({ length: 20 }, () => Margin.content.send('owner', {}, false))); return said.every(a => a === true)`;
// No element of Margin's in the page, and no frame painted on it (the first paint handed over, or never there).
const NOTHING_DRAWN = `[...document.querySelectorAll('*')].every((el) => !el.localName.startsWith('margin-')) && getComputedStyle(document.documentElement, '::after').content === 'none'`;
const nothingDrawn = (tab: string, label = `${tab}: no element of Margin's in the page, no frame`) => checkPage(tab, label, NOTHING_DRAWN, 3000);
// Linked to Margin.app's real end of the link (the link server, started by appStart).
const linked = (tab: string) => check(tab, `${tab}: linked to Margin.app`, `Margin.content?.appDraws?.() === true`, 9000);
// Margin.app running (its real end of the link: the link server).
const appWith = () => ({ op: 'appStart' });
const shown = (tab: string) => checkPage(tab, `${tab} is the tab shown`, `!document.hidden`);
// Nothing Margin did reached the page's own error listeners (a ResizeObserver
// loop error from a paint barrier, say: host.swift's page log).
const noPageErrors = (tab: string) => checkPage(tab, `${tab}: no error reached the page`, `!(window.__pageLog ?? []).some((l) => l.startsWith('uncaught'))`);
const reload = (tab: string) => ({ op: 'page', in: tab, js: 'location.reload(); return "reloading"' });
// The page as it is (Margin puts no box around it: the page box was removed 2026-11-16, DECISIONS.md "Hosted only").
const bare = (tab: string) => checkPage(tab, `${tab}: the page as it is`, `getComputedStyle(document.documentElement).transform === 'none' && document.scrollingElement === document.documentElement && innerWidth === 1200`, 3000);

// A real key, no modifiers unless given (arrows: 125 down, 126 up, chars as AppKit's).
const key = (tab: string, keyCode: number, chars: number, mods: string[] = []) => ({ op: 'key', in: tab, keyCode, chars: String.fromCharCode(chars), mods });
const ARROW_DOWN: [number, number] = [125, 0xF701];

import { firstReadKeys } from '../../extension/shared/stored.ts';
// AFTER_UPDATE: an update in these scenarios is `uninstall` with `keepWorld` and `install` with `sameId`. Safari keeps
// Margin's content-script world in the pages open across it, bound to the copy that's gone (background/cut-off.ts), and
// so does the WebKit of macOS 26 by itself (CI's Macs), while macOS 27's drops it: kept on every Mac here, the run is
// the same everywhere. In that world `browser`'s calls neither arrive nor fail and the old copy's `Margin` is still
// there (`ready` passes at once), so what follows an update is read from pages loaded again since.
// Margin.app hosting the copy's window (background/hosted.ts): `hostShow` for an item, in the window the copy's
// snapshot names (its first: the host has one), payload from `extra`.
const host = (type: string, extra: Record<string, unknown>) => ({ op: 'appReq', type, payload: extra, fromHeard: { has: ['"ev":"snapshot"'], field: 'windowId' } });
const hostShow = (itemId: string, name: string) => host('hostShow', { itemId, url: `http://127.0.0.1:${process.env.MARGIN_HOST_PORT ?? 47811}/p/${name}` });


export const SCENARIOS: Record<string, Step[]> = {
  // Margin updated while a page with a typed draft is open: the new copy
  // takes over (the pages keep the old copy's world, as in Safari: AFTER_UPDATE),
  // the page behind with nothing typed is loaded again for it, the draft stays,
  // nothing of either copy's in the page.
  update: [
    { op: 'open', name: 'F1', url: '/p/F1', active: true }, { op: 'open', name: 'A', url: '/p/A' },
    wait(800), { op: 'install', sameId: true }, ready('F1'),
    { op: 'page', in: 'F1', js: 'document.getElementById("t").value = "unsaved draft"; return "typed"' },
    { op: 'page', in: 'A', js: 'window.__beforeUpdate = true; return "marked"' },
    { op: 'uninstall', keepWorld: true }, wait(800), { op: 'install', sameId: true },
    checkPage('A', 'A (behind, nothing typed): loaded again for the new copy', `window.__beforeUpdate === undefined && document.readyState === 'complete'`, 6000),
    // (A mark in the page's world, gone if it's loaded again. Not performance.timeOrigin: WebKit gives it as the wall
    // clock's time now minus the time since, so it moves when the clock is set, as a freshly booted CI Mac's is.)
    { op: 'page', in: 'A', js: 'window.__marginBeforeSwitch = true; return "marked"' },
    { op: 'show', name: 'A' }, shown('A'), wait(3200),
    checkPage('F1', 'F1: the draft is still there', `document.getElementById('t').value === 'unsaved draft'`),
    nothingDrawn('F1', 'F1: nothing of either copy\'s in the page'),
    shown('A'),
    checkPage('A', 'A: the selected tab stays selected beyond the stale copy timeout', `!document.hidden`),
    checkPage('A', 'A: not loaded again once selected', `window.__marginBeforeSwitch === true`),
  ],
  // A page back from the back/forward cache has its listeners on browser.*
  // events again (they come off as a page is left): a change in storage (the
  // app's layout, as the link client writes it) reaches it.
  bfcache: [
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, ready('A'),
    { op: 'page', in: 'A', js: `window.__before = 1; setTimeout(() => { location.href = '/p/A2'; }); return 'navigating'` },
    checkPage('A', 'A: at its next page', `location.pathname === '/p/A2'`, 2000), ready('A'),
    { op: 'page', in: 'A', js: `setTimeout(() => history.back()); return 'back'` },
    checkPage('A', 'A: back to its first page, from the back/forward cache', `location.pathname === '/p/A' && window.__before === 1`, 2000),
    wait(600),
    { op: 'eval', in: 'A', js: `const w = Margin.content.getState().windowId; await browser.storage.local.set({ appLink: { state: 'linked', epoch: 'e1', at: Date.now(), drawn: { [w]: true } } }); return 'linked in storage'` },
    check('A', 'A: the change reached it (linked)', `Margin.content.appDraws() === true`, 3000),
  ],
  // A pinch: Safari's own, smooth, Margin out of it, except what would open the overview.
  // (Linked: Margin's gestures are only in a window Margin.app draws, 2026-12-01.)
  pinch: [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'), ready('A'),
    bare('A'), wait(300),
    { op: 'page', in: 'A', js: `window.__pinch = []; for (const t of ['gesturestart', 'gesturechange']) addEventListener(t, (e) => __pinch.push(t + ':' + e.defaultPrevented), false); return 'listening'` },
    { op: 'pinch', deltas: Array(14).fill(0.03) }, wait(300),
    checkPage('A', 'A: outward: Safari\'s own magnification', `visualViewport.scale > 1.2`, 1500),
    { op: 'pinch', deltas: Array(40).fill(-0.03) }, wait(400),
    checkPage('A', 'A: inward, while magnified: Safari\'s, back to normal', `visualViewport.scale === 1`, 2000),
    { op: 'page', in: 'A', js: `__pinch.length = 0; return 'reset'` },
    { op: 'pinch', deltas: Array(10).fill(-0.03) }, wait(200),
    checkPage('A', 'A: inward at normal scale: cancelled, nothing moves', `visualViewport.scale === 1 && __pinch[0] === 'gesturestart:true'`),
    { op: 'pinch', deltas: Array(10).fill(0.03) }, wait(300),
    checkPage('A', 'A: and the next one works', `visualViewport.scale > 1.1`, 1500),
    { op: 'pinch', deltas: Array(30).fill(-0.03) }, wait(400),
  ],
  // Two copies of Margin loaded at once in one controller (as Safari would
  // load a new one while the old one still runs): they share one script world
  // in pages, so a page runs one copy, here the first's. Once the newer copy
  // owns the state, that page's copy stands back, saying to restart Safari,
  // rather than drawing tabs by ids its copy doesn't own.
  twins: [
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install', sameId: true }, ready('A'), wait(1500),
    { op: 'page', in: 'A', js: 'window.__before = true; return "marked"' },
    { op: 'installTwin' }, wait(2500),
    { op: 'open', name: 'B', url: '/p/B', active: true },
    check('B', 'B: one copy runs in the shared world', `!!globalThis.Margin?.content && ${NOTHING_DRAWN}`, 4000),
    // Which copy the page runs is WebKit's pick: the newer one acts there;
    // the older one stands back, saying why.
    check('B', 'B: either it runs the copy in charge, or it stands back and says why', `const log = globalThis.__marginLog ?? []; const s = await browser.storage.local.get('openTabs'); return (log.some((l) => l.includes('stays out of the way')) && !Margin.content.active()) || (s.openTabs?.origin === browser.runtime.getURL('') && s.openTabs.synced && Margin.content.active())`, 5000),
    // A page whose world is the other copy's, which still answers, isn't taken for one cut off
    // from a copy that's gone (background/cut-off.ts): not loaded again, as it's shown or after.
    { op: 'show', name: 'A' }, wait(2000),
    checkPage('A', 'A (the other copy\'s world, still running): not loaded again', 'window.__before === true', 1000),
  ],
  // The next-tab key (⌥⌘↓) on a page that takes ArrowDown at every level, with no app linked: Margin does nothing
  // there (2026-12-01, DECISIONS.md "Nothing outside Margin's windows"): its listener stands aside, the key is the page's
  // and Safari's (⌥⌘ arrows are Safari's own tab keys; the host has no Safari menu, so nothing else happens). Before,
  // S4 (2026-11-04): Margin's listener took it ahead of the page and showed the next tab.
  commandkeys: [
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(500), { op: 'install' }, ready('A'), wait(300),
    { op: 'open', name: 'E', url: '/x/eats-arrows', active: true }, { op: 'open', name: 'B', url: '/p/B' }, ready('E'), ready('B'), wait(300),
    key('E', ...ARROW_DOWN, ['option', 'command']), wait(600),
    checkPage('E', 'not linked: ⌥⌘↓ isn\'t taken (E stays, and saw the key)', `!document.hidden && __eaten.window === 1`),
    { op: 'page', in: 'E', js: `document.getElementById('t').focus(); return document.activeElement.id` },
    key('E', ...ARROW_DOWN, ['option', 'command']), wait(600),
    checkPage('E', 'from a text field too', `!document.hidden && __eaten.window === 2`),
    key('E', ...ARROW_DOWN, []),
    checkPage('E', 'a bare arrow is the page\'s (E stays, and took it)', `!document.hidden && __eaten.window === 3`, 300),
  ],
  // Where Margin.app draws the window (linked to its real end of the link, which says it holds Margin's keys itself:
  // `ownKeys`): the page's listener stands aside there too (in Safari the app's hot key takes ⌥⌘↓ before any page), and
  // the app's next-tab is the core's (hostShow: the 'host-show' scenario).
  'commandkeys-drawn': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'),
    { op: 'open', name: 'E', url: '/x/eats-arrows', active: true }, { op: 'open', name: 'B', url: '/p/B' }, ready('E'), ready('B'), linked('E'), wait(300),
    key('E', ...ARROW_DOWN, ['option', 'command']), wait(600),
    checkPage('E', 'linked, the app holding its keys: the page\'s listener leaves ⌥⌘↓ (E stays, saw it)', `!document.hidden && __eaten.window === 1`),
  ],
  // Safari's background is a page now (Margin 2: the link to Margin.app
  // needs one). As a service worker it stopped about 5 s after install here
  // (README): a page should still answer well after.
  'bg-page': [
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, ready('A'),
    wait(12000),
    check('A', 'A: the background still answers 12 s after install (20 requests)', backgroundReplies, 4000),
    wait(10000),
    check('A', 'A: and 22 s after', backgroundReplies, 4000),
  ],
  // The real extension linked to Margin.app's real end of the link (link-server: app/platforms/macos/shell's
  // ExtensionLink, LinkSocket, LinkMessage, Chunks), through the host's native messaging:
  // wantLink, the link dispatched into the copy's port, the WebSocket with its token and the
  // app's key, hello, the snapshot, the theme in pieces, a request from the app run by the
  // background. Then the app quitting (off at once), coming back (linked again), and crashing
  // (reconnecting, then off).
  'app-link': [
    { op: 'appStart' },
    { op: 'open', name: 'A', url: '/p/T', active: true }, wait(800), { op: 'install' },
    check('A', 'A: linked to the app: the page draws no Margin UI', `Margin.content?.appDraws?.() === true`, 8000),
    nothingDrawn('A', 'A: linked: nothing of Margin\'s in the page'),
    bare('A'),
    check('A', 'A: the app\'s request (updateSettings) ran in the background', `const { settings } = await browser.storage.local.get('settings'); return settings?.sidebarShortcut === 'Alt+KeyJ'`, 5000),
    check('A', 'A: pages are told it\'s linked', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'linked'`, 3000),
    // ⌘T reaching the page while the app draws (its hot key would have taken it in Safari):
    // nothing visible, no tab made.
    { op: 'key', in: 'A', keyCode: 17, chars: 't', mods: ['command'] },
    wait(400),
    { op: 'noTab', name: 'new1', label: 'A: ⌘T in the page while linked: no new tab' },
    { op: 'appQuit' },
    check('A', 'A: the app quit (bye): off at once', `Margin.content.appDraws() === false`, 3000),
    bare('A'),
    { op: 'appStart' }, reload('A'),
    check('A', 'A: the app back, a page starting: linked again', `Margin.content?.appDraws?.() === true`, 9000),
    { op: 'appKill' },
    wait(800),
    check('A', 'A: the app gone without a word: reconnecting, still nothing drawn', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'reconnecting' && Margin.content.appDraws() === true`, 3000),
    check('A', 'A: and once it\'s clear it\'s gone, off', `Margin.content.appDraws() === false`, 9000),
    bare('A'), nothingDrawn('A'),
  ],
  // The app back after quitting while Safari loses the handler's answers (as 27.2 does when several
  // profiles' copies ask at once): the copy takes the link dispatched into its port without the
  // answer, as a page starts (before the fix it waited for the answer forever).
  'app-link-lost': [
    { op: 'appStart' },
    { op: 'open', name: 'A', url: '/p/T', active: true }, wait(800), { op: 'install' },
    check('A', 'A: linked to the app', `Margin.content?.appDraws?.() === true`, 8000),
    { op: 'appQuit' },
    check('A', 'A: the app quit (bye): off', `Margin.content.appDraws() === false`, 3000),
    { op: 'appLoseAnswers', count: 3 }, { op: 'appStart' }, reload('A'),
    check('A', 'A: the app back, its answers lost: linked again from the link alone', `Margin.content?.appDraws?.() === true`, 9000),
    check('A', 'A: and the app said hello to it', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'linked'`, 3000),
  ],
};

// Safari reloading Margin while pages are open (an update, or Margin.app opened): it keeps
// Margin's content-script world in those pages, still bound to the copy that's gone, where
// nothing answers (background/cut-off.ts). The page in front and the ones behind are loaded
// again; one with a draft typed keeps it; each page Safari shows then answers.
const answers = (tab: string) => check(tab, `${tab}: its Margin answers (storage and the background)`, "const later = (ms) => new Promise((r) => setTimeout(() => r(false), ms)); return (await Promise.race([browser.storage.local.get('owner').then(() => true), later(1000)])) && (await Promise.race([Margin.content.send('sidebarScroll').then(() => true), later(1500)]))", 3000);
Object.assign(SCENARIOS, {
  reloaded: [
    appWith(),
    { op: 'open', name: 'A', url: '/p/A', active: true }, { op: 'open', name: 'B', url: '/p/B' }, { op: 'open', name: 'C', url: '/p/FC' }, { op: 'open', name: 'D', url: '/p/D', asleep: true },
    wait(800), { op: 'install', sameId: true }, linked('A'), wait(800),
    reload('A'), reload('B'), reload('C'), wait(1500), bare('A'), bare('B'), bare('C'),
    ...['A', 'B', 'C'].map((t) => ({ op: 'page', in: t, js: 'window.__before = true; return "marked"' })),
    { op: 'page', in: 'C', js: `document.getElementById('t').value = 'draft'; return 'typed'` },
    { op: 'uninstall', keepWorld: true }, wait(100), { op: 'install', sameId: true },
    checkPage('B', 'B (behind): loaded again', '!window.__before', 8000),
    // (2026-11-04: never loaded again in front; once it's left, below.)
    checkPage('A', 'A (in front, nothing typed), left with the old copy: not loaded again in front, nothing of Margin\'s in it', `window.__before === true && ${NOTHING_DRAWN}`, 3000),
    checkPage('C', 'C (a draft typed): not loaded again, the draft kept', `window.__before === true && document.getElementById('t').value === 'draft'`, 3000),
    { op: 'show', name: 'B' }, shown('B'), answers('B'), linked('B'), bare('B'),
    checkPage('A', 'A, left: loaded again, behind', '!window.__before && document.hidden', 4000),
    { op: 'show', name: 'D' }, shown('D'), answers('D'), bare('D'),
    { op: 'show', name: 'C' }, shown('C'),
    checkPage('C', 'C shown: still the draft, nothing of Margin\'s over it', `document.getElementById('t').value === 'draft' && document.body.style.opacity !== '0' && ${NOTHING_DRAWN}`, 2000),
    { op: 'show', name: 'A' }, shown('A'), answers('A'),
  ],
  // The same reload with Margin's start page open (#launcher: not a fresh new tab, so it stays): that page is the old
  // copy's, at its address, and nothing in it answers. It's loaded again at this copy's address (marked as not a new
  // tab: ⌘T's hand-off would close it), then shown, drawing nothing.
  'reloaded-newtab': [
    { op: 'open', name: 'A', url: '/p/A', active: true }, { op: 'open', name: 'B', url: '/p/B' },
    wait(800), { op: 'install', sameId: true }, ready('A'), wait(800),
    { op: 'open', name: 'N', url: 'ext:newtab/newtab.html#launcher' }, wait(1500),
    checkPage('N', "N: Margin's start page, drawing nothing (not linked)", "location.hash === '#launcher' && document.title === 'Margin' && document.body.innerText.trim() === ''", 4000),
    { op: 'page', in: 'N', js: 'window.__before = true; return location.href' },
    { op: 'page', in: 'A', js: 'window.__before = true; return "marked"' },
    { op: 'uninstall', keepWorld: true }, wait(100), { op: 'install', sameId: true },
    // (In front: not loaded again there, 2026-11-04; once it's left, below.)
    checkPage('N', "N: loaded again at this copy's address, and it answers", "const later = (ms) => new Promise((r) => setTimeout(() => r(false), ms)); return !window.__before && location.search === '?again' && document.readyState === 'complete' && await Promise.race([browser.storage.local.get('owner').then(() => true), later(1000)])", 8000),
    wait(1500),
    checkPage('A', 'A (in front): not loaded again in front', 'window.__before === true'),
    { op: 'show', name: 'N' },
    checkPage('N', 'N shown: still open, drawing nothing', "!document.hidden && document.body.innerText.trim() === ''", 4000),
    checkPage('A', 'A, left: loaded again, behind', '!window.__before && document.hidden', 4000),
    checkPage('N', 'no hand-off closed N', `location.search === '?again'`, 3000),
  ],
  // What Margin adds to a page: nothing (Margin 2 Phase 2 step 5). Not
  // linked to Margin.app: no element of Margin's, no frame, none of
  // Margin's page scripts, on a page open at install and on one loaded
  // since; ⌘T in a page is left to Safari (2026-12-01).
  'no-ui': [
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, ready('A'),
    nothingDrawn('A'), bare('A'),
    checkPage('A', 'A: none of Margin\'s page scripts', `!window[Symbol.for('margin.page')]`),
    check('A', 'A: not linked, nothing drawn here', `Margin.content.appDraws() === false && Margin.content.runtime === undefined`),
    { op: 'open', name: 'B', url: '/p/B', active: true }, ready('B'), nothingDrawn('B'), bare('B'),
    checkPage('B', 'B (loaded since): none of Margin\'s page scripts either', `!window[Symbol.for('margin.page')]`),
    // ⌘T in the page, not linked: left to Safari (its own New Tab; the host has no menu, so nothing), no tab of Margin's
    // (2026-12-01: nothing outside Margin's windows).
    { op: 'key', in: 'B', keyCode: 17, chars: 't', mods: ['command'] },
    { op: 'noTab', name: 'new1', label: 'B: ⌘T in the page: no tab made by Margin' },
  ],
  // Linked: still nothing of Margin's in a page, on one open and one loaded
  // since. The link dropping (the app killed): reconnecting; once the grace
  // is over (GONE_MS), off, on the page in front and the one behind, and a
  // page loaded then has nothing of Margin's either. The app back: linked
  // again as a page starts.
  'link-drop': [
    appWith(), { op: 'open', name: 'A', url: '/p/T', active: true }, wait(800), { op: 'install' },
    linked('A'), bare('A'), nothingDrawn('A', 'A: linked: still nothing of Margin\'s in the page'),
    { op: 'open', name: 'B', url: '/p/B', active: true }, bare('B'), nothingDrawn('B'),
    checkPage('B', 'B (loaded while linked): none of Margin\'s page scripts (nothing registered)', `!window[Symbol.for('margin.page')]`),
    { op: 'appKill' }, wait(800),
    check('B', 'B: the link dropped: reconnecting', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'reconnecting'`, 3000),
    check('B', 'B: the grace over: off', `Margin.content.appDraws() === false`, 10000), bare('B'),
    nothingDrawn('B', 'B: off: nothing of Margin\'s, no frame'),
    check('A', 'A (behind): off too', `Margin.content.appDraws() === false`, 2000),
    wait(1000), { op: 'open', name: 'C', url: '/p/C', active: true }, ready('C'), bare('C'), nothingDrawn('C', 'C (loaded once off): nothing of Margin\'s, no frame'),
    checkPage('C', 'C: none of Margin\'s page scripts', `!window[Symbol.for('margin.page')] && !document.documentElement.hasAttribute('data-margin-at')`),
    appWith(), reload('C'),
    linked('C'), bare('C'),
  ],
  // Margin's new-tab page, not linked (2026-11-27: it never draws anything of Margin's): a fresh new tab is handed to
  // the browser's own new tab (Safari's start page, `favorites://`, which this host can't open: "unsupported URL",
  // checked on Safari itself), and the page draws nothing, titled as any new tab.
  'newtab-off': [
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, ready('A'),
    { op: 'open', name: 'N', url: 'ext:newtab/newtab.html', active: true },
    checkPage('N', 'N: handed to the browser\'s own new tab, off Margin\'s page', HANDED, 5000),
  ],

  // The socket guard (Margin 2: Safari reliability): a background that finds the note of a socket
  // being opened left behind (one before it never got past `new WebSocket`, or Safari quit just then)
  // makes no socket for the rest of the Safari session (the guard's own end: its time, or Safari's next start). The
  // new-tab page draws nothing of it (2026-11-27: no Try again).
  'link-guard': [
    appWith(),
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install', sameId: true }, linked('A'),
    { op: 'eval', in: 'A', js: `await browser.storage.local.set({ appLinkOpening: { at: Date.now() } }); return 'left'` },
    { op: 'uninstall', keepWorld: true }, wait(100), { op: 'install', sameId: true },
    // (A's content world is the old copy's now: read in Margin's own page.)
    { op: 'open', name: 'N', url: 'ext:newtab/newtab.html', active: true },
    checkPage('N', 'pages: off, why sockets-off, since when', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'off' && appLink?.why === 'sockets-off' && appLink.offAt > 0 && appLink.offUntil === undefined`, 9000),
    // (Reinstalled over the old copy's world, the page may not find its own tab to hand on: then it stays, blank.)
    checkPage('N', 'N: nothing of Margin\'s: handed on, or blank (no Try again: the guard ends at its time or Safari\'s next start)', `${HANDED} || (document.body.innerText.trim() === '' && !document.getElementById('notice'))`, 5000),
  ],

  // Margin.app running but every link it dispatches refused (one an update
  // left running, before scripts/safari.sh quit it: SFErrorDomain 1): the
  // new-tab page draws nothing of it (2026-11-27); asked again 5 s later, and
  // linked once the app's dispatches go through.
  'newtab-no-link': [
    appWith(), { op: 'appRefuse' },
    { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, ready('A'),
    { op: 'open', name: 'N', url: 'ext:newtab/newtab.html', active: true },
    checkPage('N', 'N: handed to the browser\'s own new tab, off Margin\'s page', HANDED, 8000),
    check('A', 'pages: off, why no-link', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'off' && appLink?.why === 'no-link'`, 9000),
    { op: 'appHeard', label: 'the app\'s link refused, never delivered', has: ['"ev":"dispatch refused"', '"name":"link"'] },
    { op: 'appRefuse', refuse: false },
    check('A', 'asked again 5 s later and linked', `(await browser.storage.local.get('appLink')).appLink?.state === 'linked'`, 9000),
    check('A', 'pages: linked, no why left', `const { appLink } = await browser.storage.local.get('appLink'); return appLink?.state === 'linked' && appLink.why === undefined`, 2000),
    linked('A'), bare('A'),
  ],

  // ---- Margin 2 Phase 2 step 7: what pages said in their own UI, said by Margin.app's overlay ----
  // Through the app's real end of the link (link-server/): what it heard
  // (appHeard), and a request from its UI (appReq). The overlay drawing it is
  // tools/app-tests' (no overlays here).
  //
  // A page in front cut off from Margin by a reload of Margin (a draft typed
  // in it, so Margin leaves its reload to the person): the copy tells the
  // window's overlay "not-responding" (the kind only, once it has linked
  // again); the overlay's Reload, as noticeAction, loads the page again.
  'notice-cutoff': [
    appWith(),
    { op: 'open', name: 'A', url: '/p/FA', active: true }, { op: 'open', name: 'B', url: '/p/B' },
    wait(800), { op: 'install', sameId: true }, linked('A'), wait(800),
    reload('A'), reload('B'), wait(1500), bare('A'),
    { op: 'page', in: 'A', js: `window.__before = true; document.getElementById('t').value = 'draft'; return 'typed'` },
    { op: 'page', in: 'B', js: 'window.__before = true; return "marked"' },
    { op: 'appMark' },
    { op: 'uninstall', keepWorld: true }, wait(100), { op: 'install', sameId: true },
    checkPage('B', 'B (behind): loaded again by Margin', '!window.__before', 8000),
    linked('B'),
    { op: 'appHeard', label: 'A (in front, cut off, a draft typed): its window told "not-responding", the kind and the tab only', has: ['"ev":"push"', '"type":"notice"', '"kind":"not-responding"', '"tabId":'], timeout: 8000 },
    { op: 'appHeard', label: 'and no words on the link', has: ['"type":"notice"', 'isn’t responding'], none: true, timeout: 300 },
    checkPage('A', 'A: not loaded again by Margin (its draft)', `window.__before === true && document.getElementById('t').value === 'draft'`),
    { op: 'appMark' },
    { op: 'appReq', type: 'noticeAction', payload: { notice: 'not-responding', action: 'reload' }, fromHeard: { has: ['"kind":"not-responding"'], field: 'tabId' } },
    { op: 'appHeard', label: 'its Reload, from the app\'s UI: answered', has: ['"ev":"reply"', '"type":"noticeAction"', '"ok":true', '"result":true'] },
    checkPage('A', 'A: loaded again, as the person chose', '!window.__before', 6000),
    linked('A'), bare('A'),
  ],
  // A new tab from nothing opening the same web page twice (Safari's "New
  // tabs open with" isn't Margin): the window told "new-tab-setting" once its
  // page says it was opened from nothing; "Don't show again" from the app
  // turns the note off.
  'notice-newtab': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'),
    { op: 'appMark' },
    { op: 'open', name: 'H1', url: '/p/home', active: true, selectedFirst: true }, ready('H1'), wait(500),
    { op: 'open', name: 'H2', url: '/p/home', active: true, selectedFirst: true }, ready('H2'),
    { op: 'appHeard', label: 'the same page twice in a new tab from nothing: its window told "new-tab-setting"', has: ['"type":"notice"', '"kind":"new-tab-setting"'], timeout: 6000 },
    { op: 'appMark' },
    { op: 'appReq', type: 'noticeAction', in: 'H2', js: `return JSON.stringify({ notice: 'new-tab-setting', action: 'never', tabId: Margin.content.getState().tabId })` },
    { op: 'appHeard', label: 'its "Don\'t show again", from the app\'s UI: answered', has: ['"ev":"reply"', '"type":"noticeAction"', '"result":true'] },
    check('H2', 'the note turned off in the settings', `(await browser.storage.local.get('settings')).settings?.newTabHint === false`, 3000),
  ],
  // Loading, for the app's sidebar: the page in front about to be left (told
  // at once, from its beforeunload; taken back when it stays), left by a link
  // to a page that takes a while to load (an image 3 s late), then done once
  // it has loaded; a site's own same-page navigation (the Navigation API)
  // that takes a while.
  'loading': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'), wait(600),
    { op: 'appMark' },
    { op: 'page', in: 'A', js: `dispatchEvent(new Event('beforeunload')); return 'about to leave'` },
    { op: 'appHeard', label: 'A about to be left (its beforeunload): loading, told by the page itself', has: ['"type":"loading"'], re: '"tabIds":.[0-9]', timeout: 2000 },
    { op: 'page', in: 'A', js: `document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return 'stayed'` },
    { op: 'appHeard', label: 'it stayed (the person did something there): not loading', has: ['"type":"loading"', '"tabIds":[]'], timeout: 2000 },
    wait(200), { op: 'appMark' },
    { op: 'page', in: 'A', js: `location.href = '/p/Z2'; return 'leaving'` },
    { op: 'appHeard', label: 'A left by a link: its window told a tab is loading', has: ['"type":"loading"'], re: '"tabIds":.[0-9]', timeout: 3000 },
    ready('A'),
    { op: 'appHeard', label: 'and done once the next page loaded', has: ['"type":"loading"', '"tabIds":[]'], timeout: 8000 },
    wait(300), { op: 'appMark' },
    { op: 'page', in: 'A', js: `if (!window.navigation) return 'no Navigation API'; navigation.addEventListener('navigate', (e) => { if (e.canIntercept && e.destination.url.endsWith('#later')) e.intercept({ handler: () => new Promise((r) => setTimeout(r, 700)) }); }); navigation.navigate(location.pathname + '#later'); return 'navigating'` },
    { op: 'appHeard', label: 'a same-page navigation taking a while: loading', has: ['"type":"loading"'], re: '"tabIds":.[0-9]', timeout: 2000 },
    { op: 'appHeard', label: 'and done when it finished', has: ['"type":"loading"', '"tabIds":[]'], timeout: 3000 },
  ],
  // Margin's pull to refresh in a page (synthetic wheel events at the top):
  // its feedback told to the window's overlay as it goes, then the reload.
  'gesture-pull': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'), wait(300),
    { op: 'appMark' },
    { op: 'page', in: 'A', js: `window.__before = true; for (let i = 0; i < 24; i++) { document.dispatchEvent(new WheelEvent('wheel', { deltaY: -12, deltaMode: 0, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 16)); } return 'pulled'` },
    { op: 'appHeard', label: 'a pull at the top of A: its window told how far it went', has: ['"type":"gesture"', '"kind":"pull"', '"state":"pulling"'] },
    { op: 'appHeard', label: 'armed', has: ['"type":"gesture"', '"kind":"pull"', '"state":"armed"'] },
    { op: 'appHeard', label: 'let go: done', has: ['"type":"gesture"', '"kind":"pull"', '"state":"trigger"'] },
    checkPage('A', 'A: reloaded by the pull', '!window.__before', 4000),
  ],
  // A page's first read of storage with a big theme package stored (a user
  // theme can be 3 MB): pages no longer read it (Margin.app's link does).
  // Logs the read's time and size as a page did it before (all of storage)
  // and now (its keys), the median of 7 each.
  'first-read': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'), wait(500),
    { op: 'eval', in: 'A', js: `const keys = ${JSON.stringify(firstReadKeys())}; const time = async (k) => { const t = performance.now(); const r = await browser.storage.local.get(k); return [performance.now() - t, JSON.stringify(r).length]; }; const measure = async () => { const runs = { all: [], first: [] }; for (let i = 0; i < 7; i++) { runs.all.push(await time(null)); runs.first.push(await time(keys)); } const med = (l) => l.map((x) => x[0]).sort((a, b) => a - b)[3].toFixed(1); return 'get(null) ' + med(runs.all) + ' ms, ' + runs.all[0][1] + ' bytes; the first read now ' + med(runs.first) + ' ms, ' + runs.first[0][1] + ' bytes'; }; const stored = JSON.stringify((await browser.storage.local.get('uiTheme')).uiTheme ?? null).length; const builtIn = await measure(); await browser.storage.local.set({ uiTheme: { id: 'big', version: '1', pkg: { id: 'big', manifest: '{}', html: '', css: '', files: { 'fonts/a.woff2': 'A'.repeat(3000000) } } } }); const big = await measure(); return 'the built-in theme stored (' + stored + ' bytes): ' + builtIn + ' | a 3 MB theme stored: ' + big` },
    reload('A'), ready('A'),
    check('A', 'A: its first read took no theme package (a 3 MB one stored)', `!('uiTheme' in Margin.content.getState().state)`),
    bare('A'),
  ],
  // A window Margin.app draws nothing over (the person's own): the shell tells the copy `drawn` false
  // (here `appDrawn`). ⌘T in that window is left to Safari (2026-12-01: nothing outside Margin's
  // windows; the host has no menu, so nothing happens), and no tab of Margin's is made.
  'undrawn': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, wait(800), { op: 'install' }, linked('A'), bare('A'),
    { op: 'appDrawn', on: false },
    check('A', 'A: the copy keeps the app\'s word that it draws nothing over the window', `const { appLink } = await browser.storage.local.get('appLink'); return !!appLink?.drawn && Object.values(appLink.drawn).includes(false)`, 2000),
    bare('A'),
    { op: 'show', name: 'A' }, shown('A'),
    { op: 'key', in: 'A', keyCode: 17, chars: 't', mods: ['command'] },
    { op: 'noTab', name: 'new1', label: 'A: ⌘T there: no tab made by Margin', ms: 1000 },
  ],
  // Margin.app hosting the copy's window (background/hosted.ts, through its real end of the link): `hostShow` shows an
  // item's page, the tab at its address used (and tagged), one Safari unloaded loaded and shown, drawing nothing; a new
  // address gets a new tab, in front; the tagged tab is used again; `hostClose` closes the item's tab.
  'host-show': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, { op: 'open', name: 'B', url: '/p/B' }, { op: 'open', name: 'D', url: '/p/D', asleep: true },
    wait(800), { op: 'install' }, linked('A'), wait(300),
    { op: 'appMark' }, hostShow('i-b', 'B'),
    { op: 'appHeard', label: 'hostShow B: answered, its open tab used', has: ['"type":"hostShow"', '"created":false'] },
    shown('B'), checkPage('A', 'A: hidden', 'document.hidden'),
    { op: 'appMark' }, hostShow('i-d', 'D'),
    { op: 'appHeard', label: 'hostShow D (Safari unloaded it): answered', has: ['"type":"hostShow"', '"ok":true'] },
    shown('D'), checkPage('D', 'D: loaded', `location.pathname === '/p/D' && document.readyState === 'complete'`, 4000), nothingDrawn('D'), bare('D'),
    { op: 'appMark' }, hostShow('i-s', 'S1'),
    { op: 'appHeard', label: 'hostShow at a new address: a tab made', has: ['"type":"hostShow"', '"created":true'] },
    checkPage('new1', 'new1: loaded, in front', `!document.hidden && document.readyState === 'complete' && location.pathname === '/p/S1'`, 8000),
    { op: 'appMark' }, hostShow('i-b', 'B'),
    { op: 'appHeard', label: 'hostShow B again: its tagged tab', has: ['"type":"hostShow"', '"created":false'] },
    shown('B'),
    { op: 'appMark' }, host('hostClose', { itemId: 'i-s' }),
    { op: 'appHeard', label: 'hostClose: closed', has: ['"type":"hostClose"', '"closed":true'] },
    { op: 'noTab', name: 'new1', label: "the item's tab is gone" },
    noPageErrors('B'),
  ],
  // `hostMayClose` (Margin.app closing an item's own window past its cap: background/sleep.ts `mayLose`, asked of the
  // tab in every frame): a tab with a draft typed (a real key press) may not, nor one on a site that never sleeps, nor
  // one with text in another site's frame, nor one with a data: frame (no site: nothing may look into it); one whose
  // other site's frame has nothing typed may, its empty, srcdoc and sandboxed frames too.
  'host-may-close': [
    appWith(), { op: 'open', name: 'A', url: '/p/A', active: true }, { op: 'open', name: 'F', url: '/p/F1' }, { op: 'open', name: 'N', url: '/p/N' },
    { op: 'open', name: 'I', url: '/p/I1' }, { op: 'open', name: 'J', url: '/p/J1' }, { op: 'open', name: 'K', url: '/p/K1' },
    wait(800), { op: 'install' }, linked('A'), wait(300),
    // (Each shown in turn, its answer waited for: a show asked while another runs overtakes it, answered 'overtaken'.)
    ...['N', 'I1', 'J1', 'K1'].flatMap((n) => [{ op: 'appMark' }, hostShow(`i-${n}`, n), { op: 'appHeard', label: `${n}: shown, its tab tagged`, has: ['"type":"hostShow"', '"tabId":'] }]),
    hostShow('i-f', 'F1'), shown('F'),
    { op: 'page', in: 'F', js: `document.querySelector('textarea').focus(); return 'focused'` },
    key('F', 0, 0x61), key('F', 11, 0x62),
    checkPage('F', 'F: the draft is typed', `document.querySelector('textarea').value === 'ab'`),
    hostShow('i-a', 'A'), shown('A'),
    checkPage('I', 'I: its frame loaded', `!!document.querySelector('iframe') && document.readyState === 'complete'`, 3000),
    { op: 'appMark' }, host('hostMayClose', { itemId: 'i-N', neverSleepSites: ['127.0.0.1'] }),
    { op: 'appHeard', label: 'N, its site never sleeping: may not', has: ['"type":"hostMayClose"', '"why":"never sleeps"'] },
    { op: 'appMark' }, host('hostMayClose', { itemId: 'i-N' }),
    { op: 'appHeard', label: 'N: may', has: ['"type":"hostMayClose"', '"result":{"ok":true}'] },
    { op: 'appMark' }, host('hostMayClose', { itemId: 'i-f' }),
    { op: 'appHeard', label: 'F (a draft typed): may not, edited', has: ['"type":"hostMayClose"', '"why":"edited"'] },
    { op: 'appMark' }, host('hostMayClose', { itemId: 'i-I1' }),
    { op: 'appHeard', label: 'I (text in its frame): may not, edited', has: ['"type":"hostMayClose"', '"why":"edited"'] },
    { op: 'appMark' }, host('hostMayClose', { itemId: 'i-K1' }),
    { op: 'appHeard', label: 'K (a data: frame): may not, frame unknown', has: ['"type":"hostMayClose"', '"why":"frame unknown"'] },
    { op: 'appMark' }, host('hostMayClose', { itemId: 'i-J1' }),
    { op: 'appHeard', label: 'J (nothing typed in its frames): may', has: ['"type":"hostMayClose"', '"result":{"ok":true}'] },
    checkPage('F', 'F: still its page, the draft there (nothing closed)', `location.pathname === '/p/F1' && document.querySelector('textarea').value === 'ab'`),
  ],
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const name = process.argv[2];
  const steps = SCENARIOS[name];
  if (!steps) {
    console.error(`unknown scenario "${name}"; one of: ${Object.keys(SCENARIOS).join(', ')}`);
    process.exit(2);
  }
  process.stdout.write(JSON.stringify(steps));
}
