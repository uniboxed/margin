// What Margin says where a page or an app should be, and the one button that helps: its app has only minimized windows
// (margin-core session/minimized.rs), its app or browser is open outside Margin (outside.rs), or it couldn't be shown
// (failed.rs). The core says which and why (`why`, a code of failed.rs's); the words and the button are here, the same for
// the page's card (runtime.ts) and for a split's pane's box (behaviors/split.ts), in every theme. Pure: no DOM.
import { ACCESS_PROMISE } from './browsers/needs.ts';
import type { PageBrowser } from './platform.ts';

/** What the button does (runtime.ts `runCard`): the item asked for again, its window brought back or taken in, its browser asked to quit or shown, Settings › Browser, what macOS has in the way opened, or a private window's row taken away or one opened outside Margin. */
export type CardAction = 'retry' | 'restore' | 'take' | 'quit' | 'show' | 'setup' | 'fix' | 'dismiss' | 'outside';
export type PageCard = {
  /** What happened, a line in the theme's own card. */
  label: string,
  /** What to do about it, or what it means, under that. */
  detail: string,
  button: string,
  action: CardAction | null,
  /** A second button beside it, for the few cards with two things to do. */
  other: { label: string, action: CardAction } | null,
  /** The browser it's about, and the core's why, for the button. */
  browser: string | null, why: string,
};
export type CardFacts = {
  state: 'minimized' | 'outside' | 'failed', name: string,
  /** The browser of a page (null: an app). */
  browser?: PageBrowser | null, why?: string | null,
  /** The minimized window can be brought back. */
  restorable?: boolean,
  /** An app open outside is shown where it is, not taken in (host.ts `outsideActivates`). */
  activates?: boolean,
  /** Margin's extension in that browser is too new for this Margin (updates.ts `tooNewIn`). */
  tooNew?: boolean,
};

/** The browser whose icon a loader or a card has (its bundle id); null: an app. */
export const browserOfBundle = (browsers: readonly PageBrowser[] | undefined, bundleId: string | null | undefined): PageBrowser | null =>
  (bundleId ? browsers?.find((b) => b.bundle === bundleId) ?? null : null);

/** Under the loader once a browser is slow to answer. */
export const slowWords = (browser: PageBrowser | null) => `${browser ? browser.name : 'This page'} is taking a while…`;

/** A reason as the app names it (margin-core session/failed.rs, session/private.rs `why`). */
export const WHY_CODE = /^[a-zA-Z]{1,24}$/;

export function pageCard({ state, name, browser = null, why, restorable = false, activates = false, tooNew = false }: CardFacts): PageCard {
  const code = why ?? '';
  const card = (label: string, detail = '', button = '', action: CardAction | null = null, other: PageCard['other'] = null): PageCard => ({ label, detail, button, action, other, browser: browser?.id ?? null, why: code });
  const app = name || 'This app';
  if (state === 'minimized') {
    return restorable ? card(`${app} is minimized.`, '', 'Show It Here', 'restore') : card(`${app} is minimized and can’t be shown here.`);
  }
  if (state === 'outside') {
    if (!browser) return card(`${app} is open outside Margin.`, '', activates ? 'Show on Desktop' : 'Open in Margin', 'take');
    const b = browser.name;
    if (code === 'quitting') return card(`Waiting for ${b} to quit…`, 'This page opens by itself then.');
    if (code === 'asking') return card(`${b} is still open.`, 'It may be asking you something first.', `Show ${b}`, 'show');
    // (What quitting it loses is always said: DECISIONS.md, 2026-11-26.)
    return card(`${b} is open outside Margin.`, `To show this page here, ${b} has to quit and open again in Margin. Text you typed there and unfinished downloads are lost. Your tabs in Margin stay.`, `Quit ${b}`, 'quit');
  }
  const failed = (detail: string) => card(name ? `Couldn’t open “${name}”` : 'Couldn’t open it', detail, 'Try Again', 'retry');
  const b = browser?.name ?? '';
  switch (code) {
    case 'accessibility':
    case 'protection': return card('Margin needs your permission to show your apps and pages.', `In System Settings, allow Margin to place windows for every app. ${ACCESS_PROMISE}`, 'Open System Settings', 'fix');
    case 'off':
      if (browser?.tabbed) return card(`Margin is turned off in ${b}.`, `Turn it on in ${b}’s Extensions settings, and this page opens.`, `Turn On in ${b}…`, 'fix');
      return card(`Margin is turned off in ${b || 'your browser'}.`, 'Turn it on there to see its pages here.', `Set Up ${b || 'Browser'}…`, 'setup');
    case 'missing': return card(`Margin isn’t added to ${b || 'your browser'} yet.`, 'Add it once to see its pages here.', `Set Up ${b || 'Browser'}…`, 'setup');
    case 'question': return card(`${b || app} is asking you something.`, 'Answer it, and this page opens.', `Show ${b || app}`, 'retry');
    case 'quit': return card(`${b || app} quit.`, '', 'Open Again', 'retry');
    case 'closed': return card(name ? `“${name}” was closed` : 'It was closed', '', 'Open Again', 'retry');
    case 'start': return failed(browser ? `${b} didn’t start.` : 'It didn’t start.');
    case 'ended': return failed(browser ? `${b} quit while it was starting.` : 'It quit while it was starting.');
    case 'window': return failed(browser ? `${b} didn’t open a window for it.` : 'It didn’t show a window.');
    case 'silent':
      if (tooNew && browser) return failed(`Margin’s extension in ${b} is newer than this Margin. Update Margin in Settings › Apps & Startup, then try again.`);
      if (browser?.tabbed) return { ...failed(`${b} is open, but Margin in it didn’t answer. Check that it’s turned on in ${b}’s Extensions settings.`), other: { label: `Open ${b}’s Settings…`, action: 'fix' } };
      return failed(browser ? `${b} is open, but Margin in it didn’t answer.` : '');
    // A private window's (margin-core session/private.rs `why`): never a normal one in its place, never another browser's.
    case 'privateOff': return card(`Private windows are turned off in ${b}.`, 'This is usually set by whoever manages this Mac.', 'OK', 'dismiss');
    case 'privateLimited': return card(`${b} doesn’t allow private windows now.`, 'Screen Time can turn them off.', 'Open Screen Time', 'fix', { label: 'OK', action: 'dismiss' });
    case 'privateAddress': return card('This page can’t open in a private window.', '', 'OK', 'dismiss');
    case 'privateNone': return card(`${b} didn’t open a private window.`, '', 'Try Again', 'retry');
    case 'privateSetUp': return card(`${b} needs one step first.`, '', 'Show in Settings', 'setup');
    case 'privateOutside': return card(`${b} is open outside Margin`, `A private window can open there, or quit ${b} to have it here.`, `Open in ${b}`, 'outside', { label: `Quit ${b} and Try Again`, action: 'quit' });
    case 'privateLost': return card('Margin can’t show this private page any more.', `Margin in ${b || 'your browser'} stopped, or isn’t allowed in private windows now.`, 'Close Page', 'dismiss');
    case 'profile': return failed(`Open this space’s profile in ${b || 'your browser'} once first.`);
    default: return failed('');
  }
}

/** A split's pane kept without a window: its box's card (`why`: an outside browser's too). */
export const paneCard = (name: string, browser: PageBrowser | null, why: string, tooNew = false) =>
  pageCard({ state: why === 'outside' || why === 'quitting' || why === 'asking' ? 'outside' : 'failed', name, browser, why: why === 'outside' ? null : why, tooNew });
