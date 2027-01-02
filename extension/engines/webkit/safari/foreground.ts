// Safari's extension process kept at the priority WebKit means it to have, so the link to Margin.app answers on time
// on a busy Mac (decisions/2026-12-20-offscreen-keeps-the-link-awake.md).
//
// WebKit takes a foreground activity for an extension's background page ("to keep background content responsive to
// events"), but takes it before the page loads, on a process the load then leaves: in Safari 27.2 and 27.3 the activity
// sits on a throttler with no process (`PID=0`), and the page's own process runs at background priority. Its timers and
// its socket to Margin.app then run late whenever the Mac is busy: 0.2-0.4 s on each 250 ms timer under load, one
// pause of 36 s right after a start (27.3, 2026-12-20). docs/LINK-RESILIENCE.md §4 has the WebKit side.
//
// An offscreen document (Safari 27.3's `offscreen` API) takes the same activity when it's made, on the process it
// loads in, which is the extension's own, where the background page runs: that process goes to foreground priority
// and stays there while the document is open, and nothing closes it but `closeDocument`, a crash of that process or
// the extension unloading (WebKit's WebExtensionContextAPIOffscreenCocoa.mm). So one is kept open: a blank page that
// runs nothing. A Safari without the API (before 27.3) has nothing done here.
import { api } from '../../../background/store.ts';

// Blank, with no script: built from extension/ as it is (scripts/build.ts).
export const PAGE = 'foreground.html';

let asking: Promise<boolean> | null = null;

// Makes the document unless it's open (a background loaded again finds the one an earlier load made). True when one is
// open after, false without the API or when Safari refused (`note` says why). Two calls at once make one.
export function keepForeground(note: (line: string) => void = () => {}): Promise<boolean> {
  const offscreen = api.offscreen;
  if (typeof offscreen?.createDocument !== 'function') return Promise.resolve(false);
  asking ??= (async () => {
    try {
      if (await offscreen.hasDocument?.()) return true;
      await offscreen.createDocument({
        url: PAGE,
        // Any reason does in Safari (WebKit checks only that it's a list of strings); this one is also Chrome's.
        reasons: ['WORKERS'],
        justification: "Keeps the extension's process responsive for its link to Margin.app",
      });
      note('extension process kept in front (an offscreen document)');
      return true;
    } catch (err) {
      // Made meanwhile by another load of this background: open, as wanted.
      if (/only a single offscreen document/i.test(String((err as Error)?.message ?? err))) return true;
      note(`extension process not kept in front: ${String((err as Error)?.message ?? err).slice(0, 120)}`);
      return false;
    } finally {
      asking = null;
    }
  })();
  return asking;
}
