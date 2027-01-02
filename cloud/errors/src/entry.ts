// errors.margin.style: where an error in Margin is counted, if the person said so (docs/ERROR-REPORTS.md). A report is places
// in Margin's own code and two versions; one with anything else in it is thrown away whole, so nothing a later Margin sends
// by mistake, and nothing somebody makes up, is ever kept. What's kept is a count for each place and day. Who sent it isn't:
// the address a request comes from is used to stop a flood while it's answered, and never written down.

export type Kind = 'warn' | 'card' | 'script' | 'crash';
export type Problem = { margin: string, kind: Kind, at: string[], times: number };
export type Report = { macos: string, errors: Problem[] };

// (ErrorReports.swift `MarginError` has the same ones: tests/error-reports.test.ts.)
export const VERSION = '[0-9]{1,5}(\\.[0-9]{1,5}){2,3}';
export const SYSTEM = '[0-9]{2}(\\.[0-9]{1,2}){1,2}';
export const PLACES: Readonly<Record<Kind, string>> = {
  warn: '[A-Z][A-Za-z0-9+]{0,60}\\.swift:[1-9][0-9]{0,5}',
  card: 'start|ended|window|silent|none',
  script: '[a-z][a-z-]{0,40}\\.js:[1-9][0-9]{0,6}:[1-9][0-9]{0,6}',
  crash: 'Margin\\+[1-9][0-9]{0,9}',
};
export const MOST = { bytes: 8192, errors: 20, places: 12, times: 999 };
export const ROWS = 2000; // a day, at most: somebody who makes places up can't fill it
export const DAYS = 180; // kept for

const whole = (pattern: string) => { const r = new RegExp(`^(?:${pattern})$`); return (v: unknown): v is string => typeof v === 'string' && !v.includes('\n') && r.test(v); };
const isVersion = whole(VERSION), isSystem = whole(SYSTEM);
const isPlace = Object.fromEntries(Object.entries(PLACES).map(([k, p]) => [k, whole(p)])) as Record<Kind, (v: unknown) => v is string>;
const has = (v: unknown, keys: string[]): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join() === keys.join();

/** A report as it came, or null: one that has anything else in it, or anything that isn't a place. */
export function readReport(text: string): Report | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!has(v, ['errors', 'macos']) || !isSystem(v.macos) || !Array.isArray(v.errors) || !v.errors.length || v.errors.length > MOST.errors) return null;
  const errors: Problem[] = [];
  for (const e of v.errors as unknown[]) {
    if (!has(e, ['at', 'kind', 'margin', 'times']) || !isVersion(e.margin) || typeof e.kind !== 'string' || !Object.hasOwn(PLACES, e.kind)) return null;
    const kind = e.kind as Kind, at = e.at, times = e.times;
    if (!Array.isArray(at) || !at.length || at.length > (kind === 'crash' ? MOST.places : 1) || !at.every(isPlace[kind])) return null;
    if (!Number.isInteger(times) || (times as number) < 1 || (times as number) > MOST.times) return null;
    errors.push({ margin: e.margin, kind, at, times: times as number });
  }
  return { macos: v.macos, errors };
}

interface Statement { bind(...values: (string | number)[]): Statement, run(): Promise<unknown> }
export interface Env { DB: { prepare(sql: string): Statement }, SENDERS?: { limit(of: { key: string }): Promise<{ success: boolean }> } }

// (One query for all of a report: the free plan counts them. A day that's full still counts the places it has.)
export const COUNT = `INSERT INTO errors (day, margin, macos, kind, place, times, reports)
SELECT ?1, e.value ->> 'margin', ?2, e.value ->> 'kind', e.value ->> 'place', e.value ->> 'times', 1 FROM json_each(?3) AS e
WHERE (SELECT count(*) FROM errors WHERE day = ?1) < ${ROWS}
  OR EXISTS (SELECT 1 FROM errors WHERE day = ?1 AND margin = e.value ->> 'margin' AND macos = ?2 AND kind = e.value ->> 'kind' AND place = e.value ->> 'place')
ON CONFLICT (day, margin, macos, kind, place) DO UPDATE SET times = times + excluded.times, reports = reports + 1`;
export const FORGET = 'DELETE FROM errors WHERE day < ?1';
const day = (at: number) => new Date(at).toISOString().slice(0, 10);

const plain = (text: string, status: number, more: Record<string, string> = {}) =>
  new Response(`${text}\n`, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'strict-transport-security': 'max-age=31536000', ...more } });

// The body, read no further than one can be long (null: longer).
async function read(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MOST.bytes) return null;
  const parts: Uint8Array[] = [], from = request.body?.getReader();
  for (let size = 0; from;) {
    const { done, value } = await from.read();
    if (done) break;
    size += value.length;
    if (size > MOST.bytes) { await from.cancel(); return null; }
    parts.push(value);
  }
  return new Blob(parts as BlobPart[]).text();
}

export async function answer(request: Request, env: Env, now = Date.now()): Promise<Response> {
  if (new URL(request.url).pathname !== '/') return plain('Not here', 404);
  if (request.method === 'GET' || request.method === 'HEAD') return new Response(request.method === 'HEAD' ? null : 'Margin’s error reports come here, if you say so: https://margin.style/privacy/\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (request.method !== 'POST') return plain('Only to be sent to', 405, { allow: 'GET, HEAD, POST' });
  const from = request.headers.get('cf-connecting-ip') ?? '';
  if (env.SENDERS && !(await env.SENDERS.limit({ key: from })).success) return plain('Later', 429, { 'retry-after': '60' });
  const text = await read(request);
  if (text == null) return plain('Too long', 413);
  const report = readReport(text);
  if (!report) return plain('Not a report', 400);
  const rows = report.errors.map((e) => ({ margin: e.margin, kind: e.kind, place: e.at.join(' '), times: e.times }));
  try { await env.DB.prepare(COUNT).bind(day(now), report.macos, JSON.stringify(rows)).run(); } catch { return plain('Later', 503); }
  return new Response(null, { status: 204 });
}

export const forget = (env: Env, now = Date.now()) => env.DB.prepare(FORGET).bind(day(now - DAYS * 86_400_000)).run();

export default {
  fetch: (request: Request, env: Env) => answer(request, env),
  scheduled: async (_event: unknown, env: Env) => { await forget(env); },
};
