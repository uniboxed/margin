// A private window asked of this copy by Margin.app (`hostPrivateWindow`; margin-core session/private.rs): the browser makes
// it, and this copy forgets it. It's never one of Margin's hosted windows here: nothing tagged, listed, kept or pushed, and
// what's in it is never asked for.
//
// The browser's empty answer means it was made: Chromium gives an extension that isn't allowed in private windows no window
// back, whether it's Chrome's, Edge's or Brave's. An error means there's none. **Never asked again without `incognito`**: a
// normal window in a private one's place would keep what the person meant to be forgotten.
type Create = (props: Record<string, unknown>) => Promise<unknown>;

export type PrivateAnswer = { made: true } | { why: 'notAllowed' | 'off' | 'address' | 'failed' };

const URL_MAX = 8 * 1024;
const WEB = /^https?:\/\//i;
/** An address a private window is opened at: a web page's, and nothing longer than a browser takes. */
export const webAddress = (url: unknown): url is string => typeof url === 'string' && url.length <= URL_MAX && WEB.test(url);

export const placeOf = (m: Record<string, unknown>) => {
  const n = [m.left, m.top, m.width, m.height].map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN));
  return n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? { left: n[0], top: n[1], width: n[2], height: n[3] } : null;
};
/** The browser's error as a word of ours (its own may hold the address: never said on). */
export function privateRefusal(e: unknown): 'notAllowed' | 'off' | 'address' | 'place' | 'failed' {
  const said = String((e as { message?: unknown } | null)?.message ?? e ?? '');
  // (Firefox's, which makes no window then: "Extension does not have permission for incognito mode".)
  if (/not have permission for (incognito|private)/i.test(said)) return 'notAllowed';
  if (/invalid value for bounds/i.test(said)) return 'place';
  if (/cannot open url|url .*incognito|invalid url/i.test(said)) return 'address';
  if (/disabled|not (allowed|available)|forced/i.test(said)) return 'off';
  return 'failed';
}

/** `hostPrivateWindow { url?, left, top, width, height }`: made there, focused; `why`: none was. */
export async function openPrivateWindow(message: Record<string, unknown>, create: Create): Promise<PrivateAnswer> {
  const url = message?.url;
  if (url != null && !webAddress(url)) return { why: 'address' };
  const props = { incognito: true, type: 'normal', focused: true, ...(url ? { url } : {}) };
  const place = placeOf(message ?? {});
  const answer = (window: unknown): PrivateAnswer =>
    (window as { incognito?: boolean } | null)?.incognito === false ? { why: 'off' } : { made: true };
  try {
    return answer(await create({ ...props, ...(place ?? {}) }));
  } catch (e) {
    const why = privateRefusal(e);
    if (why !== 'place') return { why };
  }
  // (The place alone was refused, off its screen by the browser's own count: where it likes, private all the same.)
  try {
    return answer(await create(props));
  } catch (e) {
    const why = privateRefusal(e);
    return { why: why === 'place' ? 'failed' : why };
  }
}
