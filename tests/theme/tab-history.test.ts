// A real browser's history as its pages say it (extension/content/tab-history.ts), kept as the background keeps it
// (extension/background/tab-history.ts): two sites, links, same-page navigations, a redirect, a frame, back and forward.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, webkit } from 'playwright';
import { buildSync } from 'esbuild';
import { absent, enginesInScope } from './engines.ts';
import { untilOr } from '../support/wait.ts';
import { createTabHistories } from '../../extension/background/tab-history.ts';

const watcher = buildSync({ entryPoints: ['extension/content/tab-history.ts'], bundle: true, write: false, format: 'iife', globalName: 'th' }).outputFiles[0].text;
const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);

for (const [name, engine] of ENGINES) {
  test('Back and Forward are known across sites, in ' + name, { skip: absent(engine) }, async () => {
    const server = createServer((req, res) => {
      res.setHeader('content-type', 'text/html');
      res.end(req.url === '/moved' ? '<script>location.replace("/after")</script>' : `<title>${req.url}</title><p>${req.url}`);
    });
    await new Promise<void>((done) => { server.listen(0, () => done()); });
    const port = (server.address() as AddressInfo).port, a = `http://localhost:${port}`, b = `http://127.0.0.1:${port}`;
    const browser = await engine.launch({ headless: true });
    try {
      const context = await browser.newContext();
      let now = '';
      const tabs = createTabHistories<{ id: number }>((_tab, url, { back, forward }) => { now = `${new URL(url).pathname} ${back} ${forward}`; return true; });
      await context.exposeFunction('told', ({ url, ...seen }: { url: string }) => tabs.said({ id: 1 }, url, seen));
      await context.addInitScript(watcher + ';if (window === top && /^http/.test(location.href)) th.watchTabHistory((seen) => window.told(seen));');
      // (A tab a page opens, as Margin's are: Playwright's own has a blank page before its first.)
      const opener = await context.newPage();
      await opener.goto(a + '/opener');
      const [page] = await Promise.all([context.waitForEvent('page'), opener.evaluate((u) => { window.open(u, '_blank', 'noopener'); }, a + '/one')]);
      await opener.close();
      const is = async (want: string) => {
        await untilOr(() => now === want, { timeout: 2000 });
        assert.equal(now, want);
      };
      const go = (url: string) => page.evaluate((u) => { setTimeout(() => { location.href = u; }); }, url);
      await is('/one false false');
      await go(b + '/two');
      await is('/two true false');
      await go(b + '/three');
      await is('/three true false');
      await page.evaluate(() => history.pushState(null, '', '/four'));
      await is('/four true false');
      await page.evaluate(() => history.back());
      await is('/three true true');
      // (As many entries as before: the later one gone. Then two at once, one of them put right at once, as many sites do.)
      await page.evaluate(() => history.pushState(null, '', '/other'));
      await is('/other true false');
      await page.evaluate(() => { history.pushState(null, '', '/x'); history.replaceState(null, '', '/y'); });
      await is('/y true false');
      await page.evaluate(() => history.go(-2));
      await is('/three true true');
      await page.goBack();
      await is('/two true true');
      await page.goBack();
      await is('/one false true');
      await page.goForward();
      await is('/two true true');
      await go(a + '/five');
      await is('/five true false');
      await go(a + '/moved');
      await is('/after true false');
      await page.goBack();
      await is('/five true true');
      await page.reload();
      await is('/five true true');
      // A frame's own page is the tab's too.
      await page.goForward();
      await is('/after true false');
      now = '';
      await page.evaluate(async (u) => {
        const f = document.createElement('iframe');
        const loaded = () => new Promise((r) => { f.addEventListener('load', r, { once: true }); });
        f.src = u + '/f1';
        document.body.append(f);
        await loaded();
        setTimeout(() => { f.contentWindow!.location.href = u + '/f2'; }, 50);
        await loaded();
      }, a);
      await is('/after true false');
    } finally { await browser.close(); server.close(); }
  });
}
