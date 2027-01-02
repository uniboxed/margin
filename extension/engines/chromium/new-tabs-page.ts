// Chromium's end of content/new-tabs.ts: a content script of its own (manifest.json), in every frame. The Mac's alone: not
// tried on Windows (docs/windows/UNVERIFIED.md).
import { startNewTabs } from '../../content/new-tabs.ts';
import { ways } from './new-tabs.ts';

const win = globalThis as any;
const runtime = win.chrome?.runtime;
// (Its extension updated or gone since: this end is dead, the page as the browser has it.)
const say = async (message: Record<string, unknown>) => (runtime?.id ? runtime.sendMessage(message).catch(() => null) : null);
// (A private window's page is left as the browser has it.)
if (!win.marginNewTabs && !win.chrome?.extension?.inIncognitoContext && /\bMacintosh\b/.test(win.navigator.userAgent)) {
  const says = [...win.crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');
  let page = false;
  const its = win.marginNewTabs = startNewTabs(win, {
    hosted: async () => {
      const reply = await say({ type: 'hostedPage', says });
      const yes = reply?.ok === true && reply.result === true;
      if (yes) overPage();
      return yes;
    },
    says: (active) => { void say({ type: 'opensTab', active }); },
    behind: async (url) => {
      const reply = await say({ type: 'opensBehind', url });
      return reply?.ok === true && reply.result === true;
    },
  }, ways);
  // The page's own `window.open` (new-tabs.ts `overPageOpen`) asks here.
  function overPage() {
    if (page) return;
    page = true;
    win.addEventListener(says, (e: any) => {
      if (!runtime?.id) return;
      const [name, features] = JSON.parse(e.detail);
      const as = its.asTab(name, features);
      if (as != null) win.dispatchEvent(new CustomEvent(`${says}-as`, { detail: as }));
    }, true);
  }
}
