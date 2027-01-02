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
// `expires`: an overlay's own notice whose question is asked once: the action it gives when the person let it go (its time
// out, closed), never for one another took the place of. `yields`: it gives way to any other, and comes back after it.
export type NoticeWords = { text: string, actions: NoticeButton[], ms: number, tab: boolean, local?: boolean, expires?: string, yields?: boolean };

export const NOTICES: Readonly<Record<string, NoticeWords>> = Object.freeze({
  // A page in front whose content-script world is still bound to a copy of
  // Margin that's gone (background/cut-off.ts): its keys and gestures
  // can't work until it's loaded again. (Before step 5 the page said it
  // itself when its own requests went unanswered: content/core.ts noAnswer.)
  'not-responding': {
    text: 'Margin isn’t responding on this page. Reload it to fix that.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'reload', label: 'Reload', primary: true }],
    ms: 20000,
    tab: true,
  },
  // A page in front bound to an older copy of Margin Safari keeps running
  // beside this one until it quits (shared/owner.ts): reloading it binds it to
  // that copy again, so only quitting that Safari helps, and Margin's quits with it.
  'updated-while-open': {
    text: 'Margin was updated. Quit Margin and open it again to finish.',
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
    actions: [{ id: 'ok', label: 'OK' }, { id: 'settings', label: 'Settings', primary: true }],
    ms: 20000,
    tab: false,
    local: true,
  },
  // Margin.app (HostedSession.swift `profileFallback`): a space's Safari profile couldn't be opened (Margin doesn't know
  // its name: Safari's profiles not readable), so its page opened in the default profile. `{space}`: the space's name
  // as the person typed it. Allow opens the picker on Safari's folder (SafariFolderGrant.swift).
  'safari-profile': {
    text: 'Margin couldn’t open the Safari profile of “{space}”, so this page opened in your default one. Allow Margin to see your Safari profiles to fix that.',
    actions: [{ id: 'ok', label: 'Not Now' }, { id: 'allow', label: 'Allow…', primary: true }],
    ms: 20000,
    tab: false,
    local: true,
  },
  // Margin.app (margin-core session/links.rs, docs/LINK-ROUTING.md): a link from another app a link rule opened in
  // another space than the one it was opened from. `{space}`: the rule's space's name; `{rule}`: the rule's pattern.
  'link-routed': {
    text: 'Opened in {space}: a link rule sends {rule} there.',
    actions: [{ id: 'here', label: 'Open Here Instead' }, { id: 'change', label: 'Change…', primary: true }],
    ms: 8000,
    tab: false,
    local: true,
  },
  'unused-tabs': {
    text: '{count} moved to the Archive.',
    actions: [{ id: 'open', label: 'Open Archive' }, { id: 'keep', label: 'Keep Tabs Longer', primary: true }],
    ms: 15000,
    tab: false,
    local: true,
  },
  // Margin.app (Downloads.swift): the first download link pressed in a page, with no downloads folder shown in the Library
  // yet. Said once.
  downloads: {
    text: 'See your downloads in Margin? It shows each one as it comes in, and your Downloads folder in the Library.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'show', label: 'Show My Downloads', primary: true }],
    ms: 15000,
    tab: false,
    local: true,
  },
  // Margin's question, asked once (margin-core session/links.rs): whether it should be the default browser, so links
  // from other apps reach it. Every answer goes back (Not Now too, its time out: `expires`): it's never asked again. It gives
  // way to whatever else has to be said (`yields`).
  // `{how}`: how the OS has the person confirm it (app/shared/host/overlay.ts fills it by the OS).
  'default-browser': {
    text: 'Open links from other apps in Margin? {how} You can change this in Settings › Browsing.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'use', label: 'Use Margin', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
    expires: 'later',
    yields: true,
  },
  // Margin opened over the person's Desktop instead of on one of its own (app/platforms/macos/shell/OwnDesktop.swift `Reason`):
  // why, for the three they can do something about, each said once until it has had one again.
  'desktop-permission': {
    text: 'Margin may not use Mission Control, so it has no Desktop of its own. In Privacy & Security, open System & App Protection Override and allow Margin for every app.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'access', label: 'Open System Settings', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
  },
  'desktop-shared': {
    text: 'Margin has no Desktop of its own because your displays share theirs. In Desktop & Dock, turn on “Displays have separate Spaces”, then log out and back in.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'desktop', label: 'Open System Settings', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
  },
  // Margin's own updates (app/platforms/macos/updates/ShellUpdates.swift; `{version}`: the new one's). One that's ready is said
  // once: it's put in place at the next quit whatever the answer, and stays in the menu and in Settings until then. It gives
  // way to whatever else has to be said.
  'update-ready': {
    text: 'Margin {version} is ready. It’s put in place when you restart or quit Margin.',
    actions: [{ id: 'later', label: 'Later' }, { id: 'restart', label: 'Restart to Update', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
    yields: true,
  },
  // Not downloaded by itself: turned off, or macOS asks for a password to put it in place.
  'update-there': {
    text: 'Margin {version} is here. Download it now?',
    actions: [{ id: 'later', label: 'Later' }, { id: 'fetch', label: 'Download', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
    yields: true,
  },
  // Restart to Update with a private window open: asked first, as nothing of it is kept anywhere.
  'update-private': {
    text: 'Restarting closes your private window, and its pages are gone for good. Everything else comes back.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'go', label: 'Restart to Update', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
  },
  // The first start of a new version.
  updated: {
    text: 'Margin is now {version}.',
    actions: [{ id: 'ok', label: 'OK' }, { id: 'news', label: 'What’s New', primary: true }],
    ms: 15000,
    tab: false,
    local: true,
    yields: true,
  },
  // Opened from a disk image or from where it was downloaded to: nothing can take its place there.
  'update-place': {
    text: 'Margin can’t be updated from where it was opened. Move it to Applications to get new versions.',
    actions: [{ id: 'later', label: 'Not Now' }, { id: 'move', label: 'Move to Applications', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
    yields: true,
  },
  // Something went wrong in Margin itself (app/platforms/macos/shell/ErrorReports.swift): asked until it's answered, once in each
  // version, and nothing is sent before.
  'error-reports': {
    text: 'Something went wrong in Margin. Send error reports? They say only where in its code it was, and which Margin and macOS you have. Nothing about you or what you do.',
    actions: [{ id: 'never', label: 'Don’t Send' }, { id: 'send', label: 'Send', primary: true }],
    ms: 30000,
    tab: false,
    local: true,
    yields: true,
  },
  'desktop-full': {
    text: 'Margin has no Desktop of its own because macOS has no room for another. Close one you don’t need in Mission Control, then quit Margin and open it again.',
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
  // (`{how}`: how the OS has the person confirm Margin as the default browser, by `os`: Margin's own words.)
  const count = typeof values.count === 'number' && Number.isSafeInteger(values.count) && values.count > 0 ? values.count : 1;
  return text.replace('{count}', count === 1 ? '1 unused tab' : count + ' unused tabs').replace(/\{app\}/g, clean(values.app) || 'An app').replace(/\{space\}/g, clean(values.space) || 'this space')
    .replace(/\{rule\}/g, clean(values.rule) || 'this site')
    .replace(/\{version\}/g, clean(values.version) || 'A new version')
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
