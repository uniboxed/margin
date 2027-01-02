// What Firefox has its own way for in content/new-tabs.ts (a page's new tab opened as a popup).
import { SHORT, whole, type Ways } from '../../content/new-tabs.ts';

/** Whether a page's window has a title bar and nothing else over the page, as Margin's have (33 pt): a guess, for asking
 * before the page's first scripts run. (`toolbar.visible` is true there: false only in a page's own popups.) */
export function looksBare(win: any): boolean {
  if (win.top !== win) return false;
  const over = Number(win.mozInnerScreenY) - Number(win.screenY);
  return over > 0 && over <= 38;
}

export const ways: Ways = {
  bare: looksBare,
  over: (win, rest = '') => `popup=yes,left=${whole(win.screenX)},top=${whole(win.screenY)},outerWidth=${whole(win.outerWidth)},outerHeight=${whole(win.outerHeight) - SHORT}${rest ? `,${rest}` : ''}`,
};
