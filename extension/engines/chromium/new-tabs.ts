// What Chromium has its own way for in content/new-tabs.ts (a page's new tab opened as a popup), and the page's own
// `window.open`, which only code in the page's world can reach: put there by the background, in Margin's windows alone.
import { whole, type Ways } from '../../content/new-tabs.ts';

// What a popup a page opens has over its page, more than the window it's opened from: its address, under the title bar.
const TITLE = 33, ADDRESS = 35;

/** Whether a page's window has a title bar and nothing else over the page, as Margin's have (a guess: a zoomed page's sizes
 * are its own). */
export function looksBare(win: any): boolean {
  if (win.top !== win) return false;
  const over = Number(win.outerHeight) - Number(win.innerHeight);
  return over > 0 && over <= 38;
}

export const ways: Ways = {
  bare: looksBare,
  // (`width` and `height` are the page's own here.)
  over: (win, rest = '') => `popup=yes,left=${whole(win.screenX)},top=${whole(win.screenY)},width=${whole(win.outerWidth)},height=${Math.max(100, whole(win.outerHeight) - TITLE - ADDRESS)}${rest ? `,${rest}` : ''}`,
  // (Blink, `NavigationPolicyForCreateWindow`: a ⌘ or middle click's window is a tab behind, features or not.)
  after: (open) => { setTimeout(open, 0); },
};

/** The name the page's end and the page's own `window.open` speak by: made for one page, nothing else knows it. */
export const spokenBy = (says: unknown): says is string => typeof says === 'string' && /^[0-9a-f]{32}$/.test(says);

/** Run in the page's own world (`scripting.executeScript`: nothing from outside it is there): its `window.open` asks the
 * page's end, in the same call, whether this one is a tab; its answer is the popup's features. */
export function overPageOpen(says: string) {
  const win = window as any, own = win.open, Said = win.CustomEvent, text = win.String;
  if (typeof own !== 'function') return;
  let as: string | null = null;
  win.addEventListener(`${says}-as`, (e: any) => { as = text(e.detail); }, true);
  win.open = function open(url: unknown, name: unknown, features: unknown) {
    as = null;
    try { win.dispatchEvent(new Said(says, { detail: JSON.stringify([text(name ?? ''), text(features ?? '')]) })); } catch { /* as it was asked */ }
    if (as == null) return own.apply(this, arguments);
    return own.call(this, url === undefined ? '' : url, text(name ?? '').trim() === '' ? '_blank' : name, as);
  };
}

/** ...put there by the background, for a page in one of Margin's windows. */
export async function reachPageOpen(api: any, tabId: number, frameId: number, says: unknown) {
  if (!spokenBy(says)) return false;
  return Promise.resolve(api.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, world: 'MAIN', injectImmediately: true, func: overPageOpen, args: [says] })).then(() => true, () => false);
}
