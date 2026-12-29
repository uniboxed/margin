// A download as a person sees it (behaviors/downloads.ts): a card at the foot of the sidebar from its start to its end,
// the Library button's mark meanwhile, the Library's Downloads with it on top; words in a toast with the sidebar away. The
// app's side (Downloads.swift) is app/platforms/macos/shell/tests/downloads-tests.swift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('a download, from its start to its end, in ' + name, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, colorScheme: 'light', reducedMotion: 'reduce' });
      page.setDefaultTimeout(4000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate((pkg) => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      await page.evaluate(() => {
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (opts) { return attach.call(this, this.matches('[data-downloads],[data-library-content],[data-activity]') ? { mode: 'open' } : opts); };
        T.mountRuntime({ width: 1000, height: 640, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true } });
        const rt = (window as any).__rt, send = rt.host.send.bind(rt.host);
        (window as any).__asked = [];
        rt.host.send = async (type: string, p: any) => {
          if (type !== 'downloads') return send(type, p);
          (window as any).__asked.push(p);
          return p.open || p.reveal ? { ok: true } : { allowed: true, folder: 'Downloads', rows: [], running: [] };
        };
      });
      const say = (item: object) => page.evaluate((item) => (window as any).__rt.runtime.download(item), item);
      const cards = page.locator('[data-downloads] li');
      const mark = page.locator('.bar-button.archive .receiving');

      await t.test('it comes: its name, how far; the Library button says so; no theme hears its name', async () => {
        await say({ id: 'x', title: 'Report.pdf', state: 'running', size: 0 });
        assert.deepEqual(await cards.locator('b, small').allTextContents(), ['Report.pdf', 'Starting…']);
        assert.ok(await cards.locator('.bar.unsure').isVisible(), 'how far isn\'t known');
        await say({ id: 'x', title: 'Report.pdf', state: 'running', size: 12_000_000, part: 0.25 });
        assert.equal(await cards.count(), 1, 'the same card');
        assert.equal(await cards.locator('small').textContent(), '25% of 48 MB');
        assert.equal(await cards.locator('.bar i').evaluate((el) => (el as HTMLElement).style.transform), 'scaleX(0.25)');
        assert.equal(await mark.count(), 1);
        const box = await page.evaluate(() => { const c = document.querySelector('[data-downloads]')!.getBoundingClientRect(), b = document.querySelector('.margin-sidebar .bar')!.getBoundingClientRect(), s = document.querySelector('.margin-sidebar')!.getBoundingClientRect(); return { over: c.bottom <= b.top + 1, inside: c.left >= s.left && c.right <= s.right }; });
        assert.deepEqual(box, { over: true, inside: true });
        assert.equal(await page.evaluate(() => JSON.stringify((window as any).__rt.runtime.vm).includes('Report.pdf')), false);
      });

      await t.test('the Library\'s Downloads has it on top, moving on in place', async () => {
        await page.evaluate(() => { T.rtDispatch('library.open'); T.rtDispatch('library.section', 'downloads'); });
        const row = page.locator('[data-library-content] [data-coming]');
        await row.waitFor();
        assert.equal(await row.locator('small').textContent(), '25% of 48 MB');
        await say({ id: 'x', title: 'Report.pdf', state: 'running', size: 24_000_000, part: 0.5 });
        assert.equal(await row.locator('small').textContent(), '50% of 48 MB');
        await page.evaluate(() => T.rtDispatch('library.close'));
      });

      await t.test('coming still: a press opens the Library on its Downloads, and nothing else', async () => {
        await page.evaluate(() => { T.rtDispatch('library.section', 'archive'); T.rtDispatch('library.close'); });
        await cards.locator('.open').click();
        await page.locator('[data-library-content] [data-coming]').waitFor();
        assert.deepEqual(await page.evaluate(() => [T.rtVmFull().library, [...document.querySelectorAll('[data-activity]')].every((e) => !!e.closest('.library')), (window as any).__rt.runtime.vm.library.section]), [true, true, 'downloads']);
        await page.evaluate(() => T.rtDispatch('library.close'));
      });

      await t.test('done: a press opens it, and the card goes; Show in Finder; one cancelled goes without a word', async () => {
        await say({ id: 'x', title: 'Report.pdf', state: 'done', size: 48_000_000 });
        assert.equal(await cards.locator('small').textContent(), 'Downloaded · 48 MB');
        assert.equal(await mark.count(), 0);
        await cards.locator('.open').click();
        await cards.waitFor({ state: 'detached' });
        await say({ id: 'y', title: 'Map.png', state: 'done', size: 84_200 });
        await cards.hover();
        await cards.getByRole('button', { name: 'Show in Finder' }).click();
        await cards.waitFor({ state: 'detached' });
        assert.deepEqual((await page.evaluate(() => (window as any).__asked)).filter((p: any) => p.open || p.reveal), [{ open: 'x' }, { reveal: 'y' }]);
        await say({ id: 'z', title: 'Big.dmg', state: 'running', size: 1 });
        await say({ id: 'z', title: 'Big.dmg', state: 'gone' });
        assert.equal(await cards.count(), 0);
      });

      await t.test('its card closed while it comes: said again once it\'s done; at most three at once', async () => {
        await say({ id: 'a', title: 'A.zip', state: 'running', size: 10 });
        await cards.hover();
        await cards.getByRole('button', { name: 'Hide' }).click();
        assert.equal(await cards.count(), 0);
        await say({ id: 'a', title: 'A.zip', state: 'running', size: 20 });
        assert.equal(await cards.count(), 0);
        await say({ id: 'a', title: 'A.zip', state: 'done', size: 30 });
        assert.equal(await cards.count(), 1);
        for (const id of ['b', 'c', 'd']) await say({ id, title: id + '.zip', state: 'running', size: 10 });
        assert.deepEqual(await cards.locator('b').allTextContents(), ['b.zip', 'c.zip', 'd.zip']);
      });

      await t.test('the sidebar away: a toast, with no name', async () => {
        await page.mouse.move(800, 300); // (off the sidebar: it stays out while it's pointed at)
        await page.evaluate(() => { Object.assign((window as any).__rt.host, { pageOutside: false, sidebarDocked: false }); T.rtSettings({ sidebarPinnedOpen: false }); });
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'hidden');
        await say({ id: 'e', title: 'Secret.pdf', state: 'running', size: 1 });
        assert.equal(await page.evaluate(() => (window as any).__rt.runtime.vm.toast?.text), 'Downloading…');
        await say({ id: 'e', title: 'Secret.pdf', state: 'done', size: 1 });
        assert.deepEqual(await page.evaluate(() => { const { toast } = (window as any).__rt.runtime.vm; return [toast.text, toast.action, JSON.stringify(toast).includes('Secret')]; }), ['Download finished', 'Open', false]);
        await page.evaluate(() => { (window as any).__asked.length = 0; T.rtDispatch('toast.run'); });
        await page.waitForFunction(() => (window as any).__asked.length > 0);
        assert.deepEqual(await page.evaluate(() => (window as any).__asked), [{ open: 'e' }]);
      });

      await t.test('one done with the sidebar away: its card is there once the sidebar is, however late; its time starts then', async () => {
        const later = await page.evaluate(() => {
          // (The card's 8 s, as the page's clock is asked for them: counted, never waited for.)
          const w = window as any, set = w.setTimeout.bind(w);
          w.__eight = 0;
          w.setTimeout = (fn: () => void, ms?: number, ...rest: unknown[]) => { if (ms === 8000) w.__eight++; return set(fn, ms, ...rest); };
          w.__rt.runtime.download({ id: 'f', title: 'Late.pdf', state: 'done', size: 1000 });
          return w.__eight;
        });
        assert.equal(later, 0, 'nobody has seen it yet');
        await page.evaluate(() => { Object.assign((window as any).__rt.host, { sidebarDocked: true }); T.rtSettings({ sidebarPinnedOpen: true }); });
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'open');
        await cards.filter({ hasText: 'Late.pdf' }).waitFor();
        assert.equal(await page.evaluate(() => (window as any).__eight), 1);
        assert.deepEqual(errors, []);
      });
    } finally { await browser.close(); }
  });
}
