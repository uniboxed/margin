// Margin's notices drawn by Margin.app's overlay (Margin 2 Phase 2 step 7):
// what pages used to say in their own UI, now said by the window's overlay
// through the theme's guarded `notice` part (themes/README.md: only Margin's
// own words). The copy decides a notice and pushes its kind for a window
// (background/notices.ts, docs/PROTOCOL.md `push` `notice`); the overlay turns
// the kind into these words and buttons (ui/app-notices.js), and a button
// goes back to the copy as `req noticeAction` (background/handlers.ts). The
// words live here, in Margin's code, never in a message: a link carries only
// a kind and the tab it's about. Pure: the background, the overlay and the
// tests use it.

export type NoticeButton = { id: string, label: string, primary?: boolean };
// `expires`: an overlay's own notice whose question must be answered: the action it gives when it goes unanswered (its
// time out, closed, another notice in its place, the overlay gone), so whoever asked never waits on it.
export type NoticeWords = { text: string, actions: NoticeButton[], ms: number, tab: boolean, local?: boolean, expires?: string };

export const NOTICES: Readonly<Record<string, NoticeWords>> = Object.freeze({
  // A page in front whose content-script world is still bound to a copy of
  // Margin that's gone (background/cut-off.ts): its keys and gestures
  // can't work until it's loaded again. (Before step 5 the page said it
  // itself when its own requests went unanswered: content/core.ts noAnswer.)
  'not-responding': {
    text: 'Margin isn’t responding on this page (it was probably updated). Reload the page to fix it.',
    actions: [{ id: 'reload', label: 'Reload', primary: true }, { id: 'later', label: 'Not now' }],
    ms: 20000,
    tab: true,
  },
  // A page in front bound to an older copy of Margin Safari keeps running
  // beside this one until it quits (shared/owner.ts): reloading it binds it to
  // that copy again, so only quitting Safari helps.
  'updated-while-open': {
    text: 'Margin was updated while Safari was open. Quit and reopen Safari to finish updating it.',
    actions: [{ id: 'ok', label: 'OK' }],
    ms: 15000,
    tab: true,
  },
  // A new tab from nothing opened the same web page twice (background/
  // newtab-hint.ts): Safari's "New tabs open with" isn't Margin (Safari sets
  // it back when it turns Margin off).
  'new-tab-setting': {
    text: 'If a new tab opened this page instead of Margin’s: in Safari Settings › General, set “New tabs open with” to Margin. Safari sets it back when it turns Margin off.',
    actions: [{ id: 'ok', label: 'OK' }, { id: 'never', label: 'Don’t show again' }],
    ms: 20000,
    tab: true,
  },
  // A switch that didn't happen (shared/switching.ts; the copy's own switches
  // say why: background/tabs.ts tellPage 'switch-failed').
  'tab-gone': { text: 'That tab is no longer open.', actions: [], ms: 4000, tab: false },
  'no-answer': { text: 'Margin didn’t answer, so the tab didn’t switch. Try again.', actions: [], ms: 4000, tab: false },
  'not-shown': { text: 'Margin couldn’t show that tab. Try again.', actions: [], ms: 4000, tab: false },
  // The overlay's own (app/shared/host/overlay.ts fallBack): the theme it was
  // handed was refused, missing, or left no usable page, so it draws Arcadia,
  // bundled with the app. The theme's name isn't said: it may be what's broken.
  'theme-failed': {
    text: 'Margin couldn’t draw the theme you chose, so it’s using Arcadia for now. Settings › Appearance says why.',
    actions: [{ id: 'settings', label: 'Settings', primary: true }, { id: 'ok', label: 'OK' }],
    ms: 20000,
    tab: false,
    local: true,
  },
  // Margin.app (HostedSession.swift `profileFallback`): a space's Safari profile couldn't be opened (Margin doesn't know
  // its name: Safari's profiles not readable), so its page opened in the default profile. `{space}`: the space's name
  // as the person typed it. Allow opens the picker on Safari's folder (SafariFolderGrant.swift).
  'safari-profile': {
    text: 'Margin couldn’t open the Safari profile of “{space}”, so this page opened in your default profile. Allow Margin to see your Safari profiles to fix this.',
    actions: [{ id: 'allow', label: 'Allow…' }, { id: 'ok', label: 'Not now' }],
    ms: 20000,
    tab: false,
    local: true,
  },
  // Margin.app (margin-core session/hosting.rs `browser_copy`, host/browser_start.rs): a space's profile of a browser
  // with a window per item (Chrome, Edge, Brave, Firefox) isn't linked and Margin couldn't start it. `browser-profile`: the browser runs and Margin doesn't know that profile's
  // folder yet (it learns it once the profile is opened in the browser). `browser-start`: the browser didn't start or
  // Margin's copy in it didn't link. `{browser}`: its name; `{space}`: the space's name as the person typed it.
  'browser-profile': {
    text: 'Margin couldn’t open the {browser} profile of “{space}”. Open that profile in {browser} once, then pick the item again.',
    actions: [{ id: 'ok', label: 'OK' }],
    ms: 20000,
    tab: false,
    local: true,
  },
  'browser-start': {
    text: 'Margin couldn’t start {browser} for “{space}”. Check that {browser} opens and that Margin is turned on in it, then pick the item again.',
    actions: [{ id: 'ok', label: 'OK' }],
    ms: 20000,
    tab: false,
    local: true,
  },
  // Margin.app (margin-core session/links.rs, docs/LINK-ROUTING.md): a link from another app a link rule opened in
  // another space than the one it was opened from. `{space}`: the rule's space's name; `{rule}`: the rule's pattern.
  'link-routed': {
    text: 'Opened in {space}: a link rule sends {rule} there.',
    actions: [{ id: 'here', label: 'Open Here Instead' }, { id: 'ok', label: 'OK', primary: true }],
    ms: 8000,
    tab: false,
    local: true,
  },
  // Margin.app (Downloads.swift): the first download link pressed in a page, with no downloads folder shown in the Library
  // yet. Said once.
  downloads: {
    text: 'See your downloads in Margin? It shows each one as it comes in, and your Downloads folder in the Library.',
    actions: [{ id: 'show', label: 'Show My Downloads', primary: true }, { id: 'later', label: 'Not Now' }],
    ms: 15000,
    tab: false,
    local: true,
  },
  // Margin's question, asked once (margin-core session/links.rs): whether it should be the default browser, so links
  // from other apps reach it. Every answer goes back (Not now too, its time out: `expires`): it's never asked again.
  // `{how}`: how the OS has the person confirm it (app/shared/host/overlay.ts fills it by the OS).
  'default-browser': {
    text: 'Open links from other apps in Margin? Links from email, chat and other apps then open here, in the space your link rules pick. {how} You can change this in Settings › Browsing.',
    actions: [{ id: 'use', label: 'Use Margin', primary: true }, { id: 'later', label: 'Not Now' }],
    ms: 30000,
    tab: false,
    local: true,
    expires: 'later',
  },
  // Margin.app's question (margin-core session/restart.rs, Tirth 2026-11-26): web pages are shown in a Safari Margin
  // starts itself (no Dock icon, the windows it restores closed, quit with Margin), and there's only ever one Safari: the
  // one the person opened has to go first, so its own windows close, said plainly. Unanswered (its time out, closed,
  // another notice in its place): Not now (`expires`): that Safari's left alone, and the page card says it's open outside
  // Margin. The show waits behind its loader meanwhile.
  'safari-restart': {
    text: 'Safari is already open outside Margin. To show web pages here, Margin has to restart it. Safari’s own windows close: what’s open only there, typed text and downloads are lost. Your tabs in Margin stay.',
    actions: [{ id: 'restart', label: 'Restart Safari', primary: true }, { id: 'later', label: 'Not now' }],
    ms: 30000,
    tab: false,
    local: true,
    expires: 'later',
  },
  // The same for a browser with a window per item, `{browser}` (margin-core session/outside.rs): the person's own is open,
  // and Margin shows pages in one it starts. Nothing waits on it: the page's card says it's open outside Margin meanwhile.
  // Quit is Settings › Browser's own button for it (`browser.fix`); once it's gone the card's page is shown.
  'browser-outside': {
    text: '{browser} is already open outside Margin. To show its pages here, Margin has to quit it and start its own. {browser}’s own windows close, and typed text and downloads there are lost. Your tabs in Margin stay.',
    actions: [{ id: 'quit', label: 'Quit {browser}', primary: true }, { id: 'later', label: 'Not now' }],
    ms: 30000,
    tab: false,
    local: true,
  },
  // Margin opened over the person's Desktop instead of on one of its own (app/platforms/macos/shell/OwnDesktop.swift `Reason`):
  // why, for the three they can do something about, each said once until it has had one again.
  'desktop-permission': {
    text: 'Margin opened over your Desktop because it may not use Mission Control, which gives it a Desktop of its own. In System Settings, open Privacy & Security, then System & App Protection Override, and allow Margin for every app.',
    actions: [{ id: 'access', label: 'Open System Settings', primary: true }, { id: 'later', label: 'Not Now' }],
    ms: 30000,
    tab: false,
    local: true,
  },
  'desktop-shared': {
    text: 'Margin opened over your Desktop because your displays share their Desktops. To give Margin one of its own, turn on “Displays have separate Spaces” in Desktop & Dock settings, then log out and back in.',
    actions: [{ id: 'desktop', label: 'Open System Settings', primary: true }, { id: 'later', label: 'Not Now' }],
    ms: 30000,
    tab: false,
    local: true,
  },
  'desktop-full': {
    text: 'Margin opened over your Desktop because macOS has no room for another one. Close a Desktop you don’t need in Mission Control, then quit Margin and open it again.',
    actions: [{ id: 'ok', label: 'OK', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
  },
});

// A notice's words, or a button's, with its values filled in (`{app}`: an installed app's name, at most 60 characters, plain text;
// anything else left out). Words without a value are as they are.
export function fillNotice(text: string, values: Record<string, unknown> = {}): string {
  const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) : '');
  // (`{space}`: a space's name as the person typed it.)
  // (`{rule}`: a link rule's site pattern, as the person made it.)
  // (`{browser}`: a browser's name, as the core says it.)
  // (`{how}`: how the OS has the person confirm Margin as the default browser, by `os`: Margin's own words.)
  return text.replace(/\{app\}/g, clean(values.app) || 'An app').replace(/\{space\}/g, clean(values.space) || 'this space')
    .replace(/\{rule\}/g, clean(values.rule) || 'this site').replace(/\{browser\}/g, clean(values.browser) || 'your browser')
    .replace(/\{how\}/g, values.os === 'win' ? DEFAULT_BROWSER_HOW.win : DEFAULT_BROWSER_HOW.mac);
}

/** How each OS has the person make Margin the default browser (the `default-browser` notice's `{how}`). */
export const DEFAULT_BROWSER_HOW = Object.freeze({
  mac: 'macOS asks you to confirm.',
  win: 'Windows Settings opens, where you choose Set default.',
});

/** Whether `kind` is one of Margin's notices. */
export const isNotice = (kind: unknown) => typeof kind === 'string' && Object.prototype.hasOwnProperty.call(NOTICES, kind);

/** Whether `action` is one of the buttons of notice `kind` the copy runs (the overlay's own notices: never). */
export const isNoticeAction = (kind: unknown, action: unknown) => isNotice(kind) && !NOTICES[(kind as string)].local && NOTICES[(kind as string)].actions.some((a) => a.id === action);

/**
 * Which notice a switch that didn't happen gets, from why (a request's error,
 * or the reason the copy gave with 'switch-failed'): null for none (no reason
 * given, as pages had it; the link down: the overlay says it's reconnecting;
 * a copy that stood back for a newer one: that one links instead).
 * */
export function switchFailure(reason: unknown): 'tab-gone' | 'no-answer' | 'not-shown' | null {
  if (typeof reason !== 'string' || !reason) return null;
  if (/no longer open|No tab with id/i.test(reason)) return 'tab-gone';
  if (/:\s*down\b|newer copy of Margin/i.test(reason)) return null;
  if (/^no answer|timedOut|timed out/i.test(reason)) return 'no-answer';
  return 'not-shown';
}
