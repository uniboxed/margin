// The newest release that's out, asked of GitHub as the site is built (nobody's browser asks it anything). MARGIN_RELEASE=0.2.0 says it by hand.
// This page shows what 0.2.0 brought. Until that's out nothing here offers a download that wouldn't have it.
export const repo = 'https://github.com/uniboxed/margin';
let tag = process.env.MARGIN_RELEASE, day = null;
if (!tag) try { const r = await fetch('https://api.github.com/repos/uniboxed/margin/releases/latest', { headers: { accept: 'application/vnd.github+json', 'user-agent': 'site-build' }, signal: AbortSignal.timeout(8000) }); if (r.ok) { const at = await r.json(); tag = at.tag_name; day = at.published_at?.slice(0, 10) ?? null; } } catch {}
export const version = tag?.replace(/^v/, '') ?? null;
const [a, b] = (version ?? '0.0').split('.').map(Number);
export const out = a > 0 || b >= 2;
/** The day it came out. */
export const since = day;
/** Always the newest one's disk image: GitHub sends this address on to it (.github/workflows/release.yml). */
export const download = repo + '/releases/latest/download/Margin.dmg';

// ---- The switches.
/** Whether the Chrome Web Store has a Margin that works with this one. It has 0.1.0, which doesn't: so Chrome, Edge and Brave take the folder that comes
 *  with the app (docs/INSTALL.md). Once Google has approved 0.2.0: true, and the button and the words are the store's. */
export const inStore = false;
/** Whether the Margin that's out updates itself: from 0.2.0 on (docs/UPDATES.md). Until it's out the site doesn't speak of it. */
export const updates = out;
/** Whether the Margin that's out can send error reports: from 0.2.2 on (docs/ERROR-REPORTS.md). */
export const reports = out && !['0.2.0', '0.2.1'].includes(version);

export const store = 'https://chromewebstore.google.com/detail/margin/njeebbcmlenfopaecfbphgcfihbdmkec', steps = repo + '/blob/main/docs/INSTALL.md';
/** For somebody with Chrome, Edge or Brave. */
export const forChrome = inStore ? ['Add it to Chrome, Edge or Brave', store] : ['The steps for Chrome, Edge and Brave', steps + '#chrome-edge-and-brave'];
console.log(out ? `Margin ${version} is out: the site offers it.` : `Newest release: ${version ?? 'not known'}. The site says 0.2.0 is coming, with no download.`);
