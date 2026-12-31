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
/** Always the newest: GitHub sends this address on to it. */
export const download = repo + '/releases/latest';
console.log(out ? `Margin ${version} is out: the site offers it.` : `Newest release: ${version ?? 'not known'}. The site says 0.2.0 is coming, with no download.`);
