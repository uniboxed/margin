// updates.margin.style: where Margin looks for a new version of itself (docs/UPDATES.md), and Firefox for one of Margin's
// add-on. Each is a file on this repo's `updates` branch; this only hands it on, so that its address stays the same
// wherever it's kept one day. Nothing of who asks goes further, and nothing is written down. Whatever were served here
// instead, nobody would take it: the Mac's feed is signed, and Firefox takes an add-on only with Mozilla's signature.

/** What's here, and whether what came is a whole one: an error page with a good status isn't. */
export const FILES: Record<string, { type: string, whole: (text: string) => boolean }> = {
  '/mac.xml': { type: 'application/xml; charset=utf-8', whole: (text) => text.includes('</rss>') && text.trimEnd().endsWith('-->') },
  '/firefox.json': { type: 'application/json; charset=utf-8', whole: (text) => { try { return typeof JSON.parse(text).addons === 'object'; } catch { return false; } } },
};
export const FROM = 'https://raw.githubusercontent.com/uniboxed/margin/updates';
const FRESH = 300; // seconds a copy is used before the file is asked for again
const KEPT = 7 * 24 * 3600; // …and how long one is kept for when it can't be had

type Kept = Pick<Cache, 'match' | 'put'>;

export async function answer(request: Request, get: typeof fetch, kept: Kept, after: (p: Promise<unknown>) => void): Promise<Response> {
  const path = new URL(request.url).pathname, file = Object.hasOwn(FILES, path) ? FILES[path] : undefined;
  const plain = (text: string, status: number, more: Record<string, string> = {}) =>
    new Response(request.method === 'HEAD' ? null : `${text}\n`, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...more } });
  if (!file) return plain('Not here', 404);
  if (request.method !== 'GET' && request.method !== 'HEAD') return plain('Only to be read', 405, { allow: 'GET, HEAD' });
  const key = new Request(`https://updates.margin.style${path}`);
  const give = (body: string) => new Response(request.method === 'HEAD' ? null : body, { headers: {
    'content-type': file.type, 'cache-control': `public, max-age=${FRESH}`, 'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=31536000',
  } });
  const copy = await kept.match(key);
  const at = Number(copy?.headers.get('x-at') ?? 0);
  if (copy && Date.now() - at < FRESH * 1000) return give(await copy.text());
  try {
    // (Its own request: nothing of the one that came is in it.)
    const came = await get(`${FROM}${path}`, { headers: { 'user-agent': 'Margin' }, signal: AbortSignal.timeout(8000) });
    const text = came.ok ? await came.text() : '';
    if (file.whole(text)) {
      after(kept.put(key, new Response(text, { headers: { 'cache-control': `public, max-age=${KEPT}`, 'x-at': String(Date.now()) } })));
      return give(text);
    }
  } catch { /* the copy kept, then */ }
  return copy ? give(await copy.text()) : plain('Not there just now', 502, { 'cache-control': 'no-store' });
}

export default {
  fetch: (request: Request, _env: unknown, ctx: { waitUntil: (p: Promise<unknown>) => void }) =>
    answer(request, (url, init) => fetch(url, init), (caches as unknown as { default: Cache }).default, (p) => ctx.waitUntil(p)),
};
