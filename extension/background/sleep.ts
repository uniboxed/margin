// What a page says of whether it may lose its page now, as sleep would let it: Margin.app closing a web item's window
// past its cap of windows (`hostMayClose`, background/hosted.ts mayLose). The copy puts no tab to sleep of its own
// (its sleep and archive passes went with its own spaces: DECISIONS.md 2026-12-02, the TS copy's retirement).
import { api, cached } from './store.ts';
import { neverSleeps } from '../shared/sleep.ts';
import { mayAccess } from './tabs.ts';

// Times (tests shorten them: setSleepTiming).
const TIMING = {
  // A page's answer, at most. A tab unused for hours has a process Safari suspended: the script resumes it, at
  // background priority (a median 279 ms in Safari's log, seconds at worst).
  askMs: 3000,
};

// Executed in each of the tab's frames (allFrames), in Margin's content-script
// world (sent as source: self-contained). Whether the page may sleep as it is
// now. The top frame (`top: true`, the answer that counts for the page):
// still `expected` (no other address since it was looked at), hidden (unless
// `anyVisibility`), nothing playing, nothing typed and not sent (Margin's own watch,
// content/edits.ts; a page without it, an earlier copy's or none, judged
// generously: any text in a field or an editor).
// Any other frame (another site's: a comment box, a form, a payment's, where
// the top frame can't look): nothing playing and nothing typed, judged that
// generous way (Margin's content script runs in top frames only), and
// whether its parent can't look into it (`apart`). Each frame counts the
// frames in it it can't look into (`foreign`): each of those must answer
// for itself (pageAnswer). Not past `until` (the background no longer waits
// for the answer then).
// What a page (or frame) answers: may it sleep, and if not, why.
export type SleepAnswer = { ok: boolean, why?: string, judged?: string, top: boolean, foreign?: number, apart?: boolean };
export function sleepInPage(expected: string, until: number, anyVisibility = false): SleepAnswer {
  let top = true;
  let apart = false;
  try {
    top = window.top === window;
    apart = !top && window.frameElement == null;
  } catch {
    apart = true;
  }
  try {
    if (Date.now() > until) return { ok: false, why: 'late', top };
    if (!anyVisibility && document.visibilityState !== 'hidden') return { ok: false, why: 'shown', top };
    if (top && location.href !== expected) return { ok: false, why: 'moved', top };
    const playing = (doc: Document) => [...doc.querySelectorAll('audio, video')].some((el: any) => (!el.paused && !el.ended) || (typeof MediaStream !== 'undefined' && el.srcObject instanceof MediaStream));
    if (playing(document) || (navigator as any).mediaSession?.playbackState === 'playing' || (document as any).pictureInPictureElement || document.fullscreenElement) return { ok: false, why: 'playing', top };
    const inUse = (doc: Document | null, depth = 0) => {
      if (!doc || depth > 4) return false;
      for (const el of ([...doc.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=search], input[type=email], input[type=url], input[type=tel], input[type=number], input[type=password]')] as any[])) if (String(el.value ?? '').trim()) return true;
      for (const el of ([...doc.querySelectorAll('[contenteditable]:not([contenteditable=false])')] as any[])) if (el.isContentEditable && String(el.textContent ?? '').trim()) return true;
      for (const el of ([...doc.querySelectorAll('select')] as any[])) if ([...el.options].some((o) => o.selected !== o.defaultSelected)) return true;
      for (const el of ([...doc.querySelectorAll('input[type=checkbox], input[type=radio]')] as any[])) if (el.checked !== el.defaultChecked) return true;
      for (const frame of ([...doc.querySelectorAll('iframe, frame')] as any[])) {
        let inner = null;
        try {
          inner = frame.contentDocument;
        } catch {}
        if (inUse(inner, depth + 1)) return true;
      }
      return false;
    };
    // Frames this one can't look into (another site's).
    const foreignIn = (doc: Document, depth = 0) => {
      let n = 0;
      for (const frame of ([...doc.querySelectorAll('iframe, frame')] as any[])) {
        let inner = null;
        try {
          inner = frame.contentDocument;
        } catch {}
        n += !inner ? 1 : depth < 4 ? foreignIn(inner, depth + 1) : 0;
      }
      return n;
    };
    const own = top ? (globalThis as any).Margin?.content?.edits : null;
    let edited: boolean | null = null;
    try {
      edited = typeof own === 'function' ? own() : null;
    } catch {}
    const judged = typeof edited === 'boolean' ? (own.late ? 'margin-late' : 'margin') : top ? 'page' : 'frame';
    if (typeof edited !== 'boolean') edited = inUse(document);
    if (edited) return { ok: false, why: 'edited', judged, top };
    return { ok: true, judged, top, foreign: foreignIn(document), ...(top ? {} : { apart }) };
  } catch {
    return { ok: false, why: 'error', top };
  }
}

// Whether a tab may lose its page now as sleep would let it, shown or not: Margin.app closing a web item's window past
// its cap of windows (`hostMayClose`, background/hosted.ts), its window parked out of sight, which its page may not see as
// hidden. Sleep's own checks: never a site on the never-sleep list (`sites`: the app's, sent with the ask; else this
// copy's), nothing playing, nothing typed and not sent (its page asked, in every frame); a page that can't be asked, or
// doesn't answer in time, kept. No tab: nothing to lose.
export async function mayLose(tabId: number, sites?: unknown): Promise<{ ok: boolean, why?: string }> {
  const tab = await api.tabs.get(tabId).catch(() => null);
  if (!tab) return { ok: true, why: 'gone' };
  const list = Array.isArray(sites) ? sites : cached()?.settings?.neverSleepSites;
  if (neverSleeps(tab.url, list)) return { ok: false, why: 'never sleeps' };
  if (tab.audible) return { ok: false, why: 'playing' };
  if (!/^https?:/i.test(tab.url ?? '')) return { ok: true, why: 'not a web page' };
  if (!(await mayAccess(tab.url))) return { ok: false, why: 'no access' };
  const answer = await ask(tab.id as number, tab.url as string, true); // (got by its id; a web page's: its url)
  if (answer === 'no page') return { ok: false, why: 'no page' };
  if (answer == null) return { ok: false, why: 'no answer' };
  return answer.ok ? { ok: true } : { ok: false, why: answer.why ?? 'refused' };
}

// sleepInPage's answer for the page, 'no page' (no script runs there), or
// null (none in time). Asked in every frame: text in another site's frame
// (a comment box, a form, a payment's) is a draft too. A browser that won't
// run it in every frame is asked in the top frame alone (and a page with
// frames it can't look into then stays awake: pageAnswer).
async function ask(tabId: number, expected: string, anyVisibility = false) {
  const until = Date.now() + TIMING.askMs;
  const call = (allFrames: boolean) => Promise.resolve(api.scripting?.executeScript?.({ target: allFrames ? { tabId, allFrames: true } : { tabId }, func: sleepInPage, args: [expected, until, anyVisibility] }));
  let timer;
  const answer = await Promise.race([
    call(true).then(pageAnswer, () => call(false).then(pageAnswer, () => 'no page')),
    new Promise<any>((resolve) => { timer = setTimeout(() => resolve(null), TIMING.askMs + 200); }),
  ]);
  clearTimeout(timer);
  return (answer as { ok: boolean, why?: string, judged?: string } | 'no page' | null);
}

// The page's answer from its frames' (executeScript's results): the top
// frame's (its address, whether it's shown, its own fields, and the frames
// of its own site it looks into), and a no from any other frame. Every frame
// no other could look into (another site's, or one with no site: `foreign`)
// must have answered for itself, or the tab stays awake. WebKit gives an
// error, not an answer, for a frame it has no access to (empty, srcdoc and
// data: frames, in the WebKit host, 2026-11-04): one of the top frame's own
// site was looked into from there; one with no site of its own wasn't.
export function pageAnswer(rows: unknown) {
  if (!Array.isArray(rows) || !rows.length) return 'no page';
  const answers = rows.filter((row: any) => !!row && !row.error && !!row.result && typeof row.result === 'object' && typeof row.result.ok === 'boolean');
  const top = answers.find((row) => row.result.top !== false);
  if (!top) return 'no page';
  if (!top.result.ok) return top.result;
  let unseen = 0;
  let answered = 0;
  for (const row of answers) {
    unseen += Math.max(0, Number(row.result.foreign) || 0);
    if (row === top) continue;
    if (row.result.top !== false) return { ok: false, why: 'frame unknown', judged: 'frame' }; // two top frames?
    if (!row.result.ok) return { ok: false, why: row.result.why ?? 'refused', judged: row.result.judged ?? 'frame' };
    if (row.result.apart === true) answered++;
  }
  if (unseen > answered) return { ok: false, why: 'frame unknown', judged: 'frame' };
  return top.result;
}


// A sleep pass's word, as the copy's own pass (gone) said it: tests/e2e/sleep.test.ts still names it (the e2e's
// retirement of the copy's own spaces is step f2's).
export type Pass = { due: number, slept: number, skipped: Record<string, number>, stopped: string | null };

// For tests.
export function setSleepTiming(given: Partial<typeof TIMING>) {
  Object.assign(TIMING, given);
}
