// Margin's error reports (docs/ERROR-REPORTS.md): what the server takes and keeps (cloud/errors/), that the app and it go by
// the same rules, the page's own errors as places in its scripts, and how they're read (scripts/errors.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { answer, COUNT, DAYS, forget, MOST, PLACES, readReport, ROWS, SYSTEM, VERSION, type Env } from '../cloud/errors/src/entry.ts';
import { createScriptErrors, placeOf, watchScriptErrors } from '../app/shared/host/script-errors.ts';
import { QUERY, sourceLine } from '../scripts/errors.mts';

const MIGRATIONS = new URL('../cloud/errors/migrations/', import.meta.url);
const NOW = Date.parse('2027-01-05T12:34:56Z');
const WARN = { margin: '0.2.2', kind: 'warn', at: ['HostEngine.swift:2121'], times: 3 };
const CRASH = { margin: '0.2.1', kind: 'crash', at: ['Margin+2344464', 'Margin+1988320'], times: 1 };
const report = (...errors: unknown[]) => JSON.stringify({ macos: '27.3.1', errors });

function world(limit?: (key: string) => boolean) {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(MIGRATIONS).sort()) db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
  let queries = 0;
  const env: Env = {
    DB: { prepare(sql) {
      let bound: SQLInputValue[] = [];
      const its = { bind(...v: SQLInputValue[]) { bound = v; return its; }, async run() { queries++; return db.prepare(sql).run(...bound); } };
      return its as ReturnType<Env['DB']['prepare']>;
    } },
    ...(limit ? { SENDERS: { limit: async ({ key }) => ({ success: limit(key) }) } } : {}),
  };
  const send = (body: string, { at = NOW, path = '/', ...init }: RequestInit & { at?: number, path?: string } = {}) =>
    answer(new Request(`https://errors.margin.style${path}`, { method: 'POST', body, ...init }), env, at);
  return { env, send, db, rows: () => db.prepare('SELECT * FROM errors ORDER BY day, place').all().map((r) => ({ ...r })) as Record<string, unknown>[], queries: () => queries };
}

test('a report is counted by its place, the day, and the two versions', async () => {
  const w = world();
  assert.equal((await w.send(report(WARN, CRASH))).status, 204);
  assert.equal(w.queries(), 1, 'one query, however many errors');
  assert.equal((await w.send(report({ ...WARN, times: 2 }))).status, 204);
  assert.equal((await w.send(report(WARN), { at: NOW + 86_400_000 })).status, 204);
  assert.deepEqual(w.rows(), [
    { day: '2027-01-05', margin: '0.2.2', macos: '27.3.1', kind: 'warn', place: 'HostEngine.swift:2121', times: 5, reports: 2 },
    { day: '2027-01-05', margin: '0.2.1', macos: '27.3.1', kind: 'crash', place: 'Margin+2344464 Margin+1988320', times: 1, reports: 1 },
    { day: '2027-01-06', margin: '0.2.2', macos: '27.3.1', kind: 'warn', place: 'HostEngine.swift:2121', times: 3, reports: 1 },
  ]);
});

test('nothing of who sent it is kept, and nothing is asked to come back with it', async () => {
  const keys: string[] = [], w = world((key) => { keys.push(key); return true; });
  const r = await w.send(report(WARN), { headers: { 'cf-connecting-ip': '203.0.113.7', cookie: 'a=b', 'accept-language': 'pl', 'user-agent': 'Margin' } });
  assert.deepEqual([r.status, await r.text(), r.headers.get('set-cookie')], [204, '', null]);
  assert.deepEqual(keys, ['203.0.113.7'], 'only to stop a flood');
  assert.ok(!/203|a=b|pl"|12:34/.test(JSON.stringify(w.rows())), JSON.stringify(w.rows()));
});

test('a report with anything else in it is thrown away whole', async () => {
  const w = world();
  const all: [string, string][] = [
    ['not JSON', '{'], ['nothing', ''], ['a list', '[]'], ['no errors', report()], ['too many', report(...Array(MOST.errors + 1).fill(WARN))],
    ['a field of its own', JSON.stringify({ macos: '27.3.1', errors: [WARN], id: 'x' })], ['no macOS', JSON.stringify({ errors: [WARN] })],
    ['another macOS', JSON.stringify({ macos: '27.3.1 (26E1)', errors: [WARN] })],
    ...([
      ['words beside it', { ...WARN, text: 'couldn’t open https://example.com' }], ['words as a place', { ...WARN, at: ['couldn’t open https://example.com'] }],
      ['a path', { ...WARN, at: ['/Users/me/HostEngine.swift:1'] }], ['a place and a line after it', { ...WARN, at: ['HostEngine.swift:1\nx'] }], ['a line end', { ...WARN, at: ['HostEngine.swift:1\n'] }],
      ['two places', { ...WARN, at: ['A.swift:1', 'B.swift:2'] }], ['no place', { ...WARN, at: [] }], ['a place that’s no list', { ...WARN, at: 'A.swift:1' }],
      ['a kind of its own', { ...WARN, kind: 'page' }], ['a kind every object has', { ...WARN, kind: 'constructor' }], ['another kind’s place', { ...WARN, kind: 'crash' }],
      ['no version', { ...WARN, margin: 'dev' }], ['never', { ...WARN, times: 0 }], ['part of a time', { ...WARN, times: 1.5 }], ['a time in words', { ...WARN, times: '3' }], ['far too often', { ...WARN, times: MOST.times + 1 }],
      ['another app’s crash', { ...CRASH, at: ['Safari+12'] }], ['a crash too deep', { ...CRASH, at: Array(MOST.places + 1).fill('Margin+1') }],
      ['why a page was closed', { ...WARN, kind: 'card', at: ['quit'] }],
    ] as [string, unknown][]).map(([what, e]): [string, string] => [what, report(WARN, e)]),
  ];
  for (const [what, body] of all) assert.equal((await w.send(body)).status, 400, what);
  assert.deepEqual(w.rows(), []);
  assert.ok(readReport(report(WARN, CRASH, { ...WARN, kind: 'card', at: ['silent'] }, { ...WARN, kind: 'script', at: ['overlay.js:12:345'] })));
});

test('too long, too often, not here', async () => {
  const w = world((key) => key !== '203.0.113.9');
  assert.equal((await w.send(' '.repeat(MOST.bytes + 1))).status, 413);
  assert.equal((await w.send(report(WARN), { headers: { 'cf-connecting-ip': '203.0.113.9' } })).status, 429);
  assert.equal((await w.send(report(WARN), { path: '/errors' })).status, 404);
  assert.equal((await w.send(report(WARN), { method: 'PUT' })).status, 405);
  const page = await w.send('', { method: 'GET', body: null });
  assert.match(await page.text(), /margin\.style\/privacy/);
  assert.deepEqual([w.rows(), w.queries()], [[], 0]);
  assert.equal((await answer(new Request('https://errors.margin.style/', { method: 'POST', body: report(WARN) }), { DB: { prepare() { throw new Error('away'); } } }, NOW)).status, 503, 'tried again later');
});

test('a day has room for so many places, and the ones it has still count', async () => {
  const w = world();
  for (let i = 0; i < ROWS; i += 20) await w.send(report(...Array.from({ length: 20 }, (_, n) => ({ ...WARN, at: [`A.swift:${i + n + 1}`] }))));
  assert.equal(w.rows().length, ROWS);
  assert.equal((await w.send(report({ ...WARN, at: ['B.swift:1'] }, { ...WARN, at: ['A.swift:1'], times: 7 }))).status, 204);
  const rows = w.rows();
  assert.deepEqual([rows.length, rows.some((r) => r.place === 'B.swift:1'), rows.find((r) => r.place === 'A.swift:1')!.times], [ROWS, false, 10]);
});

test('half a year, then it’s gone', async () => {
  const w = world();
  await w.send(report(WARN), { at: NOW - (DAYS + 1) * 86_400_000 });
  await w.send(report(WARN), { at: NOW - DAYS * 86_400_000 });
  await forget(w.env, NOW);
  assert.deepEqual(w.rows().map((r) => r.day), ['2026-07-09']);
  assert.ok(!/\bdate\(|unixepoch/.test(COUNT));
});

test('the app and the server go by the same rules', () => {
  const swift = readFileSync(new URL('../app/platforms/macos/shell/ErrorReports.swift', import.meta.url), 'utf8');
  const raw = (name: string) => swift.match(new RegExp(`\\b${name}(?: =|:) #"(.*?)"#`))?.[1];
  assert.deepEqual([raw('version'), raw('system')], [VERSION, SYSTEM]);
  assert.deepEqual(Object.fromEntries(Object.keys(PLACES).map((k) => [k, swift.match(new RegExp(`\\.${k}: #"(.*?)"#,`))?.[1]])), PLACES);
  assert.equal(Number(swift.match(/enum Kind[^{]*\{\s*case warn, card, script, crash\n/) ? 4 : 0), Object.keys(PLACES).length);
  const most = (name: string) => Number(swift.match(new RegExp(`\\b${name} = (\\d+)`))?.[1]);
  assert.deepEqual([most('most'), most('times')], [MOST.places, MOST.times]);
  assert.equal(Number(swift.match(/private static let most = (\d+)/)?.[1]), MOST.errors);
});

test('an error of the page’s own scripts is the place it came from, and none of its words', () => {
  const at = 'margin-app://app/';
  assert.equal(placeOf({ filename: `${at}overlay.js`, lineno: 12, colno: 345, error: null }, at), 'overlay.js:12:345');
  assert.equal(placeOf({ error: new Error('x') }, at), null, 'not from there');
  const deep = Object.assign(new Error('couldn’t read https://example.com/a.js:1:2'), { stack: `render@${at}themes/mine/theme.js:4:5\ndraw@${at}overlay.js:7:8\nglobal code@${at}overlay.js:9:1` });
  assert.equal(placeOf({ error: deep }, at), 'overlay.js:7:8', 'the first place in Margin’s own script');
  assert.equal(placeOf({ filename: 'https://example.com/overlay.js', lineno: 1, colno: 1, error: null }, at), null);
  assert.equal(placeOf({ filename: `${at}themes/mine/theme.js`, lineno: 1, colno: 1, error: null }, at), null, 'a theme’s own');
  const isPlace = new RegExp(`^(?:${PLACES.script})$`);
  for (const p of ['overlay.js:12:345', 'overlay.js:7:8']) assert.match(p, isPlace);
});

test('the same place once, and no more than a few for each page', () => {
  const told: string[] = [], on = createScriptErrors((at) => told.push(at), 'margin-app://app/');
  const at = (line: number) => on({ filename: 'margin-app://app/overlay.js', lineno: line, colno: 1, error: null });
  for (let i = 0; i < 3; i++) at(5);
  assert.deepEqual(told, ['overlay.js:5:1']);
  for (let i = 1; i < 60; i++) at(i);
  assert.equal(told.length, 10);
});

test('watched on Margin’s page, and no page is kept from starting by it', () => {
  const page = (href: string) => {
    const on: Record<string, (e: any) => void> = {}, told: string[] = [];
    watchScriptErrors((at) => told.push(at), { location: { href }, addEventListener: (name: string, f: any) => { on[name] = f; } } as any);
    return { on, told };
  };
  const { on, told } = page('margin-app://app/overlay.html?host=app-window&at=/a/b#/c');
  on.error({ filename: 'margin-app://app/overlay.js', lineno: 3, colno: 4, error: null });
  on.unhandledrejection({ reason: Object.assign(new Error('x'), { stack: 'f@margin-app://app/ask.js:5:6' }) });
  on.unhandledrejection({ reason: undefined });
  assert.deepEqual(told, ['overlay.js:3:4', 'ask.js:5:6']);
  for (const href of ['about:blank', 'about:srcdoc', 'data:text/html,x', '']) assert.deepEqual(page(href).on, {}, href);
});

test('read again: the most often reported first, each with its line of code', async () => {
  const w = world(), today = Date.now();
  await w.send(report(CRASH, { ...WARN, times: 5 }), { at: today });
  await w.send(JSON.stringify({ macos: '27.4', errors: [WARN] }), { at: today - 86_400_000 });
  await w.send(report({ ...WARN, at: ['Old.swift:1'] }), { at: today - 40 * 86_400_000 });
  const rows = w.db.prepare(QUERY(30)).all().map((r) => ({ ...r })) as Record<string, unknown>[];
  assert.deepEqual(rows.map((r) => [r.place, r.reports, r.times]), [['HostEngine.swift:2121', 2, 8], ['Margin+2344464 Margin+1988320', 1, 1]]);
  assert.deepEqual(String(rows[0].macos).split(',').sort(), ['27.3.1', '27.4']);
  const git = (...a: string[]) => (a[0] === 'ls-tree' ? 'app/a/XHostEngine.swift\napp/b/HostEngine.swift\n' : a[1] === 'v0.2.2:app/b/HostEngine.swift' ? 'one\n  Diagnostics.warn("x")\n' : '');
  assert.equal(sourceLine('0.2.2', 'HostEngine.swift:2', git), 'app/b/HostEngine.swift:2  Diagnostics.warn("x")');
  assert.equal(sourceLine('0.2.2', 'Gone.swift:2', git), '');
  assert.equal(sourceLine('0.2.2.7', 'HostEngine.swift:2', () => { throw new Error('no such tag'); }), '');
});
