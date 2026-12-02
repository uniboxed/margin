// A hosted page's site icon said to Margin.app (background/site-icons.ts `sayIcon`): once per site and link, its data
// the copy's own kept one when fresh, else fetched; never when there's none to say.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { sayIcon } = await import('../extension/background/site-icons.ts');

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
let fetched: string[] = [];
let answer: (url: string) => Response = () => new Response(PNG, { headers: { 'content-type': 'image/png' } });
globalThis.fetch = (async (url: string) => { fetched.push(String(url)); return answer(String(url)); }) as typeof fetch;

test('a hosted page\'s icon: fetched, said once (`hostIcon`), not said again for that link; another link said', async () => {
  const said: [number, Record<string, unknown>][] = [];
  const push = (w: number, m: Record<string, unknown>) => { said.push([w, m]); return true; };
  assert.equal(await sayIcon('https://a.test', 'https://a.test/icon.png', 9, push), true);
  assert.equal(said.length, 1);
  assert.equal(said[0][0], 9);
  assert.equal(said[0][1].type, 'hostIcon');
  assert.equal(said[0][1].origin, 'https://a.test');
  assert.equal(said[0][1].href, 'https://a.test/icon.png');
  assert.match(String(said[0][1].data), /^data:image\/png;base64,/);
  assert.deepEqual(fetched, ['https://a.test/icon.png']);
  assert.equal(await sayIcon('https://a.test', 'https://a.test/icon.png', 9, push), false, 'the same link: not again');
  assert.equal(await sayIcon('https://a.test', 'https://a.test/other.png', 9, push), true, 'another link: said');
  assert.equal(said.length, 2);
});

test('the copy\'s own kept icon used when it\'s fresh for that link (nothing fetched); none found: nothing said', async () => {
  const said: Record<string, unknown>[] = [];
  const push = (_w: number, m: Record<string, unknown>) => { said.push(m); return true; };
  fetched = [];
  await sayIcon('https://b.test', 'https://b.test/i.png', 3, push, { data: 'data:image/png;base64,QUJD', href: 'https://b.test/i.png', at: Date.now() });
  assert.deepEqual(fetched, []);
  assert.equal(said[0].data, 'data:image/png;base64,QUJD');
  // An HTML page where the icon should be, and no /favicon.ico either: nothing said.
  answer = () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
  assert.equal(await sayIcon('https://c.test', 'https://c.test/x.png', 3, push), false);
  assert.equal(said.length, 1);
  assert.deepEqual(fetched, ['https://c.test/x.png', 'https://c.test/favicon.ico']);
});
