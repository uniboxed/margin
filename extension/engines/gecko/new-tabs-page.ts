// Firefox's end of content/new-tabs.ts: a content script of its own (manifest.json), in every frame.
import { startNewTabs } from '../../content/new-tabs.ts';
import { looksBare, ways } from './new-tabs.ts';

const win = globalThis as any;
const api = win.browser ?? win.chrome;
const say = (message: Record<string, unknown>) => Promise.resolve(api.runtime.sendMessage(message)).catch(() => null);
// (A private window's page is left as the browser has it.)
if (!win.marginNewTabs && !api.extension?.inIncognitoContext) {
  let page = false;
  const its = win.marginNewTabs = startNewTabs(win, {
    hosted: async () => {
      const reply = await say({ type: 'hostedPage' });
      const yes = reply?.ok === true && reply.result === true;
      if (yes) overPage();
      return yes;
    },
    says: (active) => { void say({ type: 'opensTab', active }); },
  }, ways);
  // The page's own `window.open`: before any script of a page that starts in a window that looks like Margin's, else once its window is Margin's.
  function overPage() {
    if (page || typeof win.exportFunction !== 'function') return;
    page = true;
    const theirs = win.wrappedJSObject, own = theirs.open;
    win.exportFunction(function open(url: unknown, name: unknown, features: unknown) {
      return its.open(url, name, features, () => own.call(theirs, url, name, features));
    }, win, { defineAs: 'open' });
  }
  if (looksBare(win)) overPage();
}
