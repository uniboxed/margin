import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('Arcadia Library and menu navigation in ' + name, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 940, height: 580 }, colorScheme: 'dark', reducedMotion: 'reduce' });
      page.setDefaultTimeout(3500);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate(pkg => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      await page.evaluate(() => {
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(opts) {
          return attach.call(this, this.matches('[data-library-content],[data-activity],[data-boosts],[data-easels]') ? { mode: 'open' } : opts);
        };
        T.mountRuntime({ width: 940, height: 580, container: 'document', hosted: true, appWindow: true,
          mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true },
          prepare(mock) { Object.assign(mock.state, { airTraffic: [{ id: 'rule-1', pattern: 'news.example', spaceId: 'work', enabled: true, order: 0 }] }); },
        });
        const rt = (window as any).__rt as HarnessRt;
        const send = rt.host.send.bind(rt.host);
        rt.host.send = async (type, p) => {
          if (type === 'easel.list') return [{ id: 'a', title: 'Ideas', count: 1, updated: Date.now() }];
          if (type === 'easel.read') return { id: 'a', title: 'Ideas', revision: 1, cards: [] };
          if (type === 'downloads') return {};
          if (type === 'history.activity') return rt.mock.state.settings.keepHistory === false ? { rows: [], off: true }
            : { rows: [{ kind: p!.kind, title: 'Page from ' + p!.kind, at: Date.now(), url: 'https://example.org/' }] };
          return send(type, p);
        };
      });
      await t.test('creation and context menus follow system appearance and share their surface', async () => {
        const menu = page.locator('m-menu .tab-menu');
        const shade = () => menu.evaluate(el => getComputedStyle(el).backgroundColor);
        const shades = [];
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
          await page.locator('.bar-button.add').click();
          const ground = await shade();
          shades.push(ground);
          assert.equal(await menu.locator('.menu-item').first().evaluate(el => el.clientHeight), 40);
          await page.keyboard.press('Escape');
          await page.locator('.tab').first().click({ button: 'right' });
          assert.equal(await shade(), ground);
          await page.keyboard.press('Escape');
        }
        assert.notEqual(shades[0], shades[1]);
        await page.locator('.tabs-section').evaluate(el => el.scrollTo(0, 0));
      });
      await t.test('overflow controls follow the scroll position and respect reduced motion', async () => {
        const up = page.locator('.scroll-jump.up'), down = page.locator('.scroll-jump.down');
        await down.click();
        await down.waitFor({ state: 'hidden' });
        await up.click();
        await up.waitFor({ state: 'hidden' });
        assert.equal(await page.locator('.tabs-section').evaluate(el => el.scrollTop), 0);
      });
      await t.test('simple hover and checked nested commands', async () => {
        await page.locator('.tab').first().click({ button: 'right' });
        const items = page.locator('m-menu .menu-item');
        const first = items.first();
        await first.waitFor();
        const labels = await items.allTextContents();
        assert.equal(await items.locator('.menu-icon svg path').count(), labels.length);
        assert.equal(await first.evaluate(el => el.clientHeight), 28);
        assert.ok(labels.length <= 11 && labels.includes('More Actions') && labels.includes('Move to Space'), JSON.stringify(labels));
        assert.ok(!labels.some(t => t.includes('Always Open') || t.includes('Reading')));
        const active = () => page.evaluate(() => document.activeElement?.localName);
        await first.hover();
        const fill = await first.evaluate(el => getComputedStyle(el).backgroundColor);
        await items.nth(1).hover();
        assert.equal(await active(), 'm-menu', 'pointer crossings do not move focus');
        assert.equal(await items.nth(1).evaluate(el => getComputedStyle(el).backgroundColor), fill);
        assert.notEqual(await first.evaluate(el => getComputedStyle(el).backgroundColor), fill);
        await items.filter({ hasText: 'More Actions' }).click();
        await items.filter({ hasText: 'Copy as Markdown' }).waitFor();
        await page.keyboard.press('ArrowLeft');
        await items.filter({ hasText: 'Move to Space' }).waitFor();
        await page.mouse.move(900, 10);
        await page.keyboard.press('ArrowDown');
        const folderIndex = labels.indexOf('Pin to Folder');
        for (let i = 0; i < folderIndex; i++) await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowRight');
        await items.filter({ hasText: 'Reading' }).waitFor();
        await page.keyboard.press('Escape');
        await items.filter({ hasText: 'Move to Space' }).click();
        await items.filter({ hasText: 'Work' }).click();
        assert.equal(await page.evaluate(() => T.rtSent().find(([k]) => k === 'moveTabToSpace')?.[1].spaceId), 'work');
      });
      await t.test('one site button, Library stays beside the page, no idle fetch or shadow data in the model', async () => {
        await page.keyboard.press('Escape');
        await page.evaluate(() => T.rtSettings({ sidebarSide: 'right' }));
        await page.locator('.address').hover();
        assert.equal(await page.locator('.address-tool.site:visible,m-site-tools [data-tool=controls]:visible').count(), 1);
        await page.locator('.bar-button.archive').click();
        const rail = page.locator('.lib-rail');
        const select = async (id: string) => rail.locator('[data-icon=' + id + ']').click();
        const panel = page.locator('[data-library-content]');
        await rail.waitFor();
        assert.equal(await rail.locator('.lib-section').count(), 7);
        assert.equal(await rail.evaluate(el => el.scrollHeight <= el.clientHeight + 1), true);
        assert.equal(await panel.count(), 0);
        assert.equal(await rail.locator('.lib-section').first().getAttribute('data-icon'), 'routing');
        for (const id of ['downloads', 'media']) {
          await select(id);
          await panel.getByText('Page from ' + id, { exact: true }).waitFor();
          assert.equal(await rail.isVisible(), true);
          assert.equal(await page.locator('dialog:modal').count(), 0);
          assert.equal(await page.evaluate(() => JSON.stringify((window as any).__rt.runtime.vm.library).includes('Page from')), false);
        }
        await page.evaluate(() => T.rtSettings({ keepHistory: false }));
        await panel.getByText('Keep history is off.', { exact: true }).waitFor();
        assert.equal(await panel.getByText('Page from media').count(), 0);
        await select('routing');
        await panel.getByRole('switch').click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'toggleAirTrafficRule' && p.ruleId === 'rule-1')));
        await panel.getByLabel('Link pattern').fill('invalid host');
        await panel.getByText('Add rule').click();
        await panel.getByText('Enter a domain', { exact: false }).waitFor();
        await panel.getByLabel('Link pattern').fill('*.Example.com');
        await panel.getByLabel('Destination space').selectOption('work');
        await panel.getByText('Add rule').click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([k,p]) => k === 'addAirTrafficRule' && p.spaceId === 'work' && p.pattern === '*.example.com')));
        const remove = panel.getByLabel('Remove news.example');
        const removed = () => page.evaluate(() => T.rtSent().some(([k,p]) => k === 'removeAirTrafficRule' && p.ruleId === 'rule-1'));
        await remove.click();
        assert.equal(await removed(), false);
        await remove.click();
        assert.equal(await removed(), true);
        await select('easels');
        await panel.getByRole('button', { name: /Ideas/ }).click();
        await page.locator('[data-easels]').getByLabel('Easel name').waitFor();
        await page.locator('[data-easels]').getByRole('button', { name: 'Easels', exact: true }).click();
        await panel.getByRole('button', { name: /Ideas/ }).waitFor();
        await select('boosts');
        await panel.getByText('New Boost', { exact: false }).click();
        await page.locator('[data-boosts]').waitFor({state:'attached'});
        await page.keyboard.press('Escape');
        await select('archive');
        assert.equal(await panel.count(), 0);
        assert.deepEqual(errors, []);
      });
    } finally { await browser.close(); }
  });
}
