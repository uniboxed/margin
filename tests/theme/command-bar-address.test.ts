// The command bar at the page's address, the keys it keeps, and View History, in Playwright's WebKit and Chromium
// (headless). ⌘L and a click on the address (the sidebar's or the page toolbar's) edit it: Return goes there in the same
// tab, ⇧⏎ in a new one, ⌘⏎ in one behind. Whatever of the bar is pressed, the field keeps the keys (they went to the
// page), and Escape closes it. The hint beside the field does what Tab does. View History lists the pages by day, opens
// one in a new tab and deletes one, the keys staying in the list.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, harnessScript, themeForPage } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;
const script = harnessScript();
const TITLE = 'Field notes';
const HOME = 'https://notes.example/field?day=1';
const OTHER = 'https://harbor.example/boats';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`the command bar at the address, its keys, and View History in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(scaled(4000));
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      assert.ok((await page.evaluate((pkg) => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA))).ok);
      await page.evaluate(([title, url]) => {
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (opts) { return attach.call(this, this.matches('[data-activity]') ? { mode: 'open' } : opts); };
        T.mountRuntime({ width: 1200, height: 760, container: 'document', hosted: true, platform: { browser: 'safari', os: 'mac', app: true, features: { history: true } },
          prepare(mock) {
            const tabs = Object.fromEntries(Object.entries(mock.state.tabs as Record<string, any>).map(([id, tab]) => [id, tab.active ? { ...tab, title, url } : tab]));
            Object.assign(mock.state, { tabs });
          } });
        const rt = (window as any).__rt as HarnessRt;
        const send = rt.host.send.bind(rt.host);
        const now = Date.now();
        (window as any).__visits = [
          { kind: 'page', title: 'Quiet city', at: now, url: 'https://city.example/quiet' },
          { kind: 'page', title: 'Bridges', at: now - 1, url: 'https://www.bridges.example/' },
          { kind: 'page', title: 'Old maps', at: now - 3 * 86_400_000, url: 'https://maps.example/old' },
        ];
        rt.host.send = async (type: string, p: any) => {
          if (type === 'newTab') { await send(type, p); return { tabId: 'new' }; }
          if (type !== 'history.activity') return send(type, p);
          rt.host.sent.push({ type, payload: p });
          const words = String(p.query ?? '').toLowerCase().split(' ').filter(Boolean);
          return { rows: (window as any).__visits.filter((r: { title: string }) => words.every((w) => r.title.toLowerCase().includes(w))) };
        };
      }, [TITLE, HOME] as const);
      const front = await page.evaluate(() => (window as any).__rt.runtime.vm.tab.id as number);
      const field = page.locator('[m-input="palette"]');
      const ui = () => page.evaluate(() => (window as any).__rt.runtime.ui.palette);
      const closed = () => page.waitForFunction(() => !(window as any).__rt.runtime.ui.palette.open);
      const sent = () => page.evaluate(() => T.rtSent().filter(([type]) => ['navigateTab', 'newTab', 'search', 'activateTab'].includes(type)));
      const toast = () => page.evaluate(() => (window as any).__rt.runtime.vm.toast?.text ?? null);
      const clear = () => page.evaluate(() => T.rtSentClear());
      const commandL = () => page.evaluate(() => (window as any).__rt.runtime.openPalette({ address: true }));
      const selection = () => field.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!));

      await t.test('⌘L: the whole address selected; Return goes there in the same tab', async () => {
        await commandL();
        await field.waitFor();
        assert.equal(await field.inputValue(), HOME);
        assert.equal(await selection(), HOME, 'typed over at once');
        await field.fill('https://notes.example/field?day=2');
        await clear();
        await page.keyboard.press('Enter');
        await closed();
        const [first, ...rest] = await sent();
        assert.deepEqual([first[0], first[1].tabId, first[1].url, rest.length], ['navigateTab', front, 'https://notes.example/field?day=2', 0]);
      });
      await t.test('words typed there search in the same tab too', async () => {
        await commandL();
        await field.fill('quiet city bridges walk');
        await clear();
        await page.keyboard.press('Enter');
        await closed();
        const [first] = await sent();
        assert.deepEqual([first[0], first[1].tabId, first[1].query], ['navigateTab', front, 'quiet city bridges walk']);
      });
      await t.test('⇧⏎ opens it in a new tab instead, ⌘⏎ in one behind with the bar staying', async () => {
        await commandL();
        await field.fill('other.example/a');
        await clear();
        await page.keyboard.press('Shift+Enter');
        await closed();
        let [first] = await sent();
        assert.deepEqual([first[0], first[1].url, !!first[1].background], ['newTab', 'https://other.example/a', false]);
        await commandL();
        await field.fill('other.example/b');
        await clear();
        await page.keyboard.press('Meta+Enter');
        await page.waitForFunction(() => T.rtSent().some(([type]) => type === 'newTab'));
        [first] = await sent();
        assert.deepEqual([first[1].url, first[1].background, (await ui()).open], ['https://other.example/b', true, true]);
        assert.equal(await toast(), null, 'its row in the sidebar shows it');
        await page.keyboard.press('Escape');
        await closed();
      });
      await t.test('⌘⏎ with the sidebar hidden: a word that it opened behind', async () => {
        await page.evaluate(() => { const rt = (window as any).__rt as HarnessRt; Object.assign(rt.host, { sidebarDocked: false }); T.rtSettings({ sidebarPinnedOpen: false }); });
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'hidden');
        await page.evaluate(() => (window as any).__rt.runtime.openPalette({ newTab: true }));
        await field.fill('other.example/d');
        await page.keyboard.press('Meta+Enter');
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.toast);
        assert.equal(await toast(), 'Opened in a new tab behind');
        assert.equal((await ui()).open, true, 'the bar stays');
        await page.keyboard.press('Escape');
        await closed();
        await page.evaluate(() => { const rt = (window as any).__rt as HarnessRt; Object.assign(rt.host, { sidebarDocked: true }); T.rtSettings({ sidebarPinnedOpen: true }); });
        await page.waitForFunction(() => (window as any).__rt.runtime.vm.window.sidebar === 'open');
      });
      await t.test('a click on the address does as ⌘L; ⌘T still opens a new tab', async () => {
        for (const at of ['.margin-sidebar .address', '.m-toolbar-address']) {
          const address = page.locator(at).first();
          if (!(await address.count())) continue;
          await address.click();
          await field.waitFor();
          assert.equal(await field.inputValue(), HOME, at);
          assert.equal((await ui()).inPlace, front, at);
          await page.keyboard.press('Escape');
          await closed();
        }
        await page.evaluate(() => (window as any).__rt.runtime.openPalette({ newTab: true }));
        await field.waitFor();
        assert.equal((await ui()).inPlace ?? null, null);
        await field.fill('other.example/c');
        await clear();
        await page.keyboard.press('Enter');
        await closed();
        assert.equal((await sent())[0][0], 'newTab');
      });
      await t.test('an address with a name and password in it: shown without them', async () => {
        await page.evaluate((url) => {
          const rt = (window as any).__rt as HarnessRt;
          const tabs = Object.fromEntries(Object.entries(rt.mock.state.tabs as Record<string, any>).map(([id, tab]) => [id, tab.active ? { ...tab, url } : tab]));
          rt.mock.state = { ...rt.mock.state, tabs };
          rt.host.setState(rt.mock.state);
        }, 'https://sam:secret@notes.example/field');
        await commandL();
        assert.equal(await field.inputValue(), 'https://notes.example/field');
        await page.keyboard.press('Escape');
        await closed();
      });
      await t.test('a preview card over an app: ⌘L and the copy key take the page of the card, never the app behind', async () => {
        await page.evaluate((url) => {
          const rt = (window as any).__rt as HarnessRt;
          const tabs = Object.fromEntries(Object.entries(rt.mock.state.tabs as Record<string, any>).map(([id, tab]) => [id, tab.active ? { ...tab, title: 'Calculator', url: 'app://com.apple.calculator' } : tab]));
          rt.mock.state = { ...rt.mock.state, tabs, apps: [{ bundleId: 'com.apple.calculator', name: 'Calculator' }] } as typeof rt.mock.state;
          rt.host.setState(rt.mock.state);
          rt.runtime.setUi({ peek: { url, title: 'Harbor', loading: false } });
          (window as any).__copied = [];
          const perform = rt.host.perform;
          rt.host.perform = (name: string, arg: any) => { if (name === 'copyUrl') { (window as any).__copied.push(arg.url); return true; } return perform?.(name, arg); };
        }, OTHER);
        const shown = await page.evaluate(() => { const { localAddress, address } = (window as any).__rt.runtime.vm; return { localAddress, card: address.preview }; });
        assert.match(shown.localAddress, /^app:/); // (the case itself: an app in front, a card over it)
        assert.equal(shown.card, true);
        await commandL();
        assert.equal(await field.inputValue(), OTHER);
        assert.equal(await selection(), OTHER);
        assert.equal((await ui()).inPlace ?? null, null);
        await page.keyboard.press('Escape');
        await closed();
        await page.evaluate(() => (window as any).__rt.runtime.dispatch('tab.copyUrl', undefined, 'behavior'));
        assert.deepEqual(await page.evaluate(() => (window as any).__copied), [OTHER]);
        await page.evaluate((url) => {
          const rt = (window as any).__rt as HarnessRt;
          rt.runtime.setUi({ peek: null });
          const tabs = Object.fromEntries(Object.entries(rt.mock.state.tabs as Record<string, any>).map(([id, tab]) => [id, tab.active ? { ...tab, title: 'Field notes', url } : tab]));
          rt.mock.state = { ...rt.mock.state, tabs };
          rt.host.setState(rt.mock.state);
        }, HOME);
      });
      await t.test('a press on the bar beside the field leaves the keys in it; Escape closes the bar', async () => {
        await page.evaluate(() => T.rtDispatch('palette.open'));
        await field.waitFor();
        const row = (await page.locator('.palette .search').boundingBox())!;
        await page.mouse.click(row.x + 14, row.y + row.height / 2); // the magnifier
        assert.equal((await ui()).open, true, 'the bar stays');
        await page.keyboard.type('quiet');
        assert.equal((await ui()).query, 'quiet', 'typed into the field');
        await page.keyboard.press('Shift+Tab');
        assert.equal(await field.evaluate((el) => el === document.activeElement), true, '⇧Tab keeps it');
        await page.keyboard.press('Escape');
        await closed();
        // The keys out of the field all the same (a control of the bar's focused by VoiceOver, say).
        await page.evaluate(() => T.rtDispatch('palette.open'));
        await field.waitFor();
        await page.locator('.site-hint').focus();
        await page.keyboard.press('Escape');
        await closed();
      });
      await t.test('a pointer lying on the list takes no row from the keys, back in the window too; one that moves does', async () => {
        await page.evaluate(() => { const w = window as any; w.__rt.runtime.openPalette(); });
        const rows = page.locator('.palette .result');
        await rows.nth(2).waitFor();
        const box = (await rows.nth(2).boundingBox())!, x = Math.round(box.x) + 40, y = Math.round(box.y + box.height / 2);
        await page.mouse.move(x - 5, y);
        await page.mouse.move(x, y);
        await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.selected === 2);
        await page.keyboard.press('ArrowUp');
        // (The window's keys gone and back: the pointer lies where it was, and WebKit says so.)
        const still = () => page.evaluate(([x, y]) => {
          window.dispatchEvent(new Event('blur'));
          const at = document.elementFromPoint(x, y)!;
          for (const type of ['pointerover', 'pointermove']) at.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerType: 'mouse' }));
        }, [x, y] as const);
        await still();
        assert.equal((await ui()).selected, 1, 'the keys\' row stays');
        await page.mouse.move(x + 6, y);
        await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.selected === 2);
        await page.keyboard.press('Escape');
        await closed();
        await page.mouse.move(600, 740);
      });
      await t.test('the hint with nothing typed: Actions; a click on it does as Tab, the keys staying in the field', async () => {
        await page.evaluate(() => T.rtDispatch('palette.open'));
        const hint = page.locator('.site-hint');
        await hint.waitFor();
        assert.match((await hint.textContent())!.replace(/\s+/g, ' '), /Actions/);
        await hint.click();
        await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.site === 'actions');
        assert.equal(await field.evaluate((el) => el === document.activeElement), true);
        assert.equal(await hint.count(), 0, 'gone once there');
        await page.keyboard.press('Tab');
        await page.waitForFunction(() => (window as any).__rt.runtime.ui.palette.site == null);
        await page.keyboard.press('Escape');
        await closed();
      });
      await t.test('View History: every page by day, found by any words, opened in a new tab, deleted with ✕', async () => {
        assert.equal(await page.evaluate(() => T.rtDispatch('activity.history')), true);
        const panel = page.locator('[data-activity]');
        const visits = panel.locator('.visit');
        await visits.first().waitFor();
        assert.deepEqual(await visits.locator('strong').allTextContents(), ['Quiet city', 'Bridges', 'Old maps']);
        const days = await panel.locator('h3').allTextContents();
        assert.equal(days.length, 2);
        assert.equal(days[0], 'Today');
        assert.equal(await panel.locator('header [aria-pressed=true]').textContent(), 'History');
        const search = panel.locator('input[type=search]');
        assert.equal(await search.evaluate((el) => el === (el.getRootNode() as ShadowRoot).activeElement), true, 'the field has the keys');
        await page.keyboard.type('city quiet');
        await page.waitForFunction(() => document.querySelector('[data-activity]')!.shadowRoot!.querySelectorAll('.visit').length === 1);
        await search.fill('');
        await page.waitForFunction(() => document.querySelector('[data-activity]')!.shadowRoot!.querySelectorAll('.visit').length === 3);
        // ✕ on the first: gone from the list and from Margin's history, the keys on the next one's.
        await visits.first().hover();
        await visits.first().locator('.remove').click();
        assert.deepEqual(await visits.locator('strong').allTextContents(), ['Bridges', 'Old maps']);
        assert.deepEqual(await page.evaluate(() => (window as any).__rt.host.forgotten), ['https://city.example/quiet']);
        assert.equal(await visits.first().locator('.remove').evaluate((el) => el === (el.getRootNode() as ShadowRoot).activeElement), true);
        await clear();
        await visits.last().locator('button').first().click();
        assert.equal(await panel.count(), 0, 'closed');
        const [first] = await sent();
        assert.deepEqual([first[0], first[1].url], ['newTab', 'https://maps.example/old']);
      });
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
