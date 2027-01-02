// A hosted page's site icon said to Margin.app (background/site-icons.ts `sayIcon`): once per site and link, its data
// fetched (the copy keeps none); never when there's none to say.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { sayIcon, iconUrlAllowed, iconData } = await import('../extension/background/site-icons.ts');
const I = await import('../extension/shared/icons.ts');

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

test('none found (the link and the site\'s /favicon.ico): nothing said; the copy keeps no icon of its own', async () => {
  const said: Record<string, unknown>[] = [];
  const push = (_w: number, m: Record<string, unknown>) => { said.push(m); return true; };
  fetched = [];
  // An HTML page where the icon should be, and no /favicon.ico either: nothing said.
  answer = () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
  assert.equal(await sayIcon('https://c.test', 'https://c.test/x.png', 3, push), false);
  assert.equal(said.length, 0);
  assert.deepEqual(fetched, ['https://c.test/x.png', 'https://c.test/favicon.ico']);
  assert.equal(sayIcon.length, 4, 'its site, link, window and push: no kept icon to take');
});

// The page chooses its icon's link and the background fetches what pages can't: the same host as the page, else https
// off the local network (ported from tests/e2e/icons-titles.test.ts, "another host's icon over plain http is refused").
test('an icon link: the page\'s own host over http or https; another host https only and not on a local network', () => {
  const page = 'http://shop.test/p/tote';
  assert.equal(iconUrlAllowed('http://shop.test/icon.png', page), true, 'the same host, over http');
  assert.equal(iconUrlAllowed('https://shop.test/icon.png', page), true, 'the same host, over https');
  assert.equal(iconUrlAllowed('https://cdn.example.com/icon.png', page), true, 'another host, over https');
  assert.equal(iconUrlAllowed('http://cdn.example.com/icon.png', page), false, 'another host, over plain http');
  for (const host of ['localhost', 'router.local', '127.0.0.1', '10.0.0.8', '192.168.1.1', '172.16.0.1', '172.31.255.1', '169.254.1.1', 'intranet', '0.0.0.0', '[::1]']) {
    assert.equal(iconUrlAllowed(`https://${host}/icon.png`, page), false, `${host}: a local network's`);
  }
  for (const host of ['172.15.0.1', '172.32.0.1', '11.0.0.1']) {
    assert.equal(iconUrlAllowed(`https://${host}/icon.png`, page), true, `${host}: not a private range`);
  }
  assert.equal(iconUrlAllowed('data:image/png;base64,iVBORw0KGgo=', page), true, 'a data: image, whatever the page');
  assert.equal(iconUrlAllowed('data:image/png;base64,iVBORw0KGgo=', undefined), true);
  assert.equal(iconUrlAllowed('data:text/html,<b>x</b>', page), false, 'a data: URL that isn\'t an image');
  for (const href of ['ftp://shop.test/icon.png', 'file:///C:/icon.png', 'javascript:alert(1)', 'chrome://favicon/x']) {
    assert.equal(iconUrlAllowed(href, page), false, `${href}: not http(s)`);
  }
  assert.equal(iconUrlAllowed('https://shop.test/icon.png', undefined), false, 'no page to compare with');
  assert.equal(iconUrlAllowed('not a url', page), false);
});

// What iconData keeps (ported from icons-titles' "each kind of site icon is kept"). Node has no OffscreenCanvas, so the
// shrink to 32 × 32 falls back to the original bytes when they're small enough; the shrink itself is the browsers'.
test('an icon\'s data: a data: image kept within its cap, a larger one shrunk as a fetched one is, or refused', async () => {
  fetched = [];
  answer = () => new Response('', { status: 404 });
  const small = `data:image/png;base64,${'A'.repeat(1000)}`;
  assert.equal(await iconData('https://d1.test', small), small, 'kept as it is');
  const big = `data:image/png;base64,${'A'.repeat(Math.ceil(I.MAX_STORED * 1.4) + 10)}`;
  assert.equal(await iconData('https://d2.test', big), null, 'over the cap, and no image: refused (and no /favicon.ico either)');
  assert.deepEqual(fetched, [big, 'https://d2.test/favicon.ico'], 'its bytes read, to be shrunk');
  fetched = [];
  const huge = `data:image/png;base64,${'A'.repeat(Math.ceil(I.MAX_DOWNLOAD * 1.4) + 10)}`;
  assert.equal(await iconData('https://d3.test', huge), null, 'over what is ever downloaded: not read at all');
  assert.deepEqual(fetched, ['https://d3.test/favicon.ico']);
});

test('an SVG icon is kept as it is (never shrunk to a bitmap)', async () => {
  const svg = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/></svg>';
  answer = () => new Response(svg, { headers: { 'content-type': 'text/plain' } });
  const data = await iconData('https://s.test', 'https://s.test/icon.svg');
  assert.match(String(data), /^data:image\/svg\+xml;base64,/, 'its type from its bytes, not the server\'s header');
  assert.equal(Buffer.from(String(data).split(',')[1], 'base64').toString(), svg, 'the same bytes');
});

test('an icon download over the cap is refused, by its header or by its bytes', async () => {
  fetched = [];
  const huge = new Uint8Array(I.MAX_DOWNLOAD + 1);
  huge.set([0x89, 0x50, 0x4e, 0x47]);
  // Said too big by its header: refused before its body is read.
  answer = (url) => url.endsWith('/favicon.ico')
    ? new Response('', { status: 404 })
    : new Response(PNG, { headers: { 'content-type': 'image/png', 'content-length': String(I.MAX_DOWNLOAD + 1) } });
  assert.equal(await iconData('https://h1.test', 'https://h1.test/big.png'), null);
  // No length said, too many bytes: refused once read.
  answer = (url) => url.endsWith('/favicon.ico') ? new Response('', { status: 404 }) : new Response(huge);
  assert.equal(await iconData('https://h2.test', 'https://h2.test/big.png'), null);
  // Under the download cap but over what's kept unshrunk (no canvas here): refused too.
  const mid = new Uint8Array(I.MAX_STORED + 1);
  mid.set([0x89, 0x50, 0x4e, 0x47]);
  answer = (url) => url.endsWith('/favicon.ico') ? new Response('', { status: 404 }) : new Response(mid);
  assert.equal(await iconData('https://h3.test', 'https://h3.test/mid.png'), null);
  // A small one is kept.
  answer = () => new Response(PNG);
  assert.match(String(await iconData('https://h4.test', 'https://h4.test/ok.png')), /^data:image\/png;base64,/);
});
