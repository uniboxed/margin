// The address Margin and Firefox look for updates at (cloud/updates/): the file on the `updates` branch handed on, nothing of the
// person with it, and the last good copy when it can't be had.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, FROM } from '../cloud/updates/src/entry.ts';

const FEED = '<rss>\n</rss>\n<!-- sparkle-signatures:\nx\n-->\n';
function world(answers: (Response | Error)[]) {
  const asked: { url: string, headers: Record<string, string> }[] = [], kept = new Map<string, Response>(), waits: Promise<unknown>[] = [];
  const get = (async (url: string, init: RequestInit) => {
    asked.push({ url, headers: { ...(init.headers as Record<string, string>) } });
    const next = answers.shift()!;
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  const cache = {
    match: async (r: Request) => kept.get(r.url)?.clone(),
    put: async (r: Request, v: Response) => { kept.set(r.url, v); },
  } as unknown as Cache;
  const ask = async (path = '/mac.xml', init: RequestInit = {}) => {
    const r = await answer(new Request(`https://updates.margin.style${path}`, init), get, cache, (p) => waits.push(p));
    await Promise.all(waits);
    return r;
  };
  const age = () => { for (const [k, v] of kept) kept.set(k, new Response(v.body, { headers: { 'x-at': '1' } })); };
  return { ask, asked, age };
}

test('the feed, asked for with nothing of who asks', async () => {
  const w = world([new Response(FEED)]);
  const r = await w.ask('/mac.xml?who=me', { headers: { cookie: 'a=b', 'accept-language': 'pl', 'user-agent': 'Margin/0.2.0', 'x-forwarded-for': '1.2.3.4' } });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), FEED);
  assert.match(r.headers.get('content-type')!, /xml/);
  assert.deepEqual(w.asked, [{ url: `${FROM}/mac.xml`, headers: { 'user-agent': 'Margin' } }]);
  assert.equal(await (await w.ask()).text(), FEED);
  assert.equal(w.asked.length, 1, 'not asked for again within minutes');
});

test('the last good one when the file can’t be had, or isn’t a feed', async () => {
  const w = world([new Response(FEED), new Error('gone'), new Response('no', { status: 500 }), new Response('<html>Please sign in</html>'), new Response(FEED.slice(0, 20))]);
  await w.ask();
  for (let i = 0; i < 4; i++) {
    w.age();
    const r = await w.ask();
    assert.equal(r.status, 200, String(i));
    assert.equal(await r.text(), FEED);
  }
  assert.equal(w.asked.length, 5);
});

test('Firefox’s file, the same way: a whole one only', async () => {
  const LIST = '{"addons":{"margin@com.unibox.margin":{"updates":[]}}}\n';
  const w = world([new Response(LIST), new Response('<html>Please sign in</html>'), new Response('"addons"'), new Response(LIST.slice(0, 20))]);
  const r = await w.ask('/firefox.json', { headers: { 'user-agent': 'Mozilla/5.0 Firefox/162.0', 'accept-language': 'pl' } });
  assert.match(r.headers.get('content-type')!, /json/);
  assert.equal(await r.text(), LIST);
  assert.deepEqual(w.asked, [{ url: `${FROM}/firefox.json`, headers: { 'user-agent': 'Margin' } }]);
  for (let i = 0; i < 3; i++) { w.age(); assert.equal(await (await w.ask('/firefox.json')).text(), LIST, String(i)); }
  assert.equal(w.asked.length, 4);
});

test('nothing to hand on: said so, and nothing else is here', async () => {
  const w = world([new Response('', { status: 404 })]);
  const none = await w.ask();
  assert.equal(none.status, 502);
  assert.equal(none.headers.get('cache-control'), 'no-store');
  assert.equal((await w.ask('/')).status, 404);
  assert.equal((await w.ask('/constructor')).status, 404);
  assert.equal((await w.ask('/mac.xml', { method: 'POST' })).status, 405);
  assert.equal(w.asked.length, 1);
});
