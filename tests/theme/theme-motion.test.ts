// An actual folder import with a custom action, a separate highlight, and artwork.
// Exercise the same setting and macOS pointer messages as an open window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { mountOverlay, stored } from './overlay-fixture.ts';
import { scaled } from '../support/wait.ts';

const html = `<div class="probe"><m-page></m-page>
  <button class="one" m-action="tab.new" title="New :hover"><span class="artist"></span></button>
  <div class="row" role="menuitem" title="Add"><span data-highlight="true">Add</span></div>
  <div class="panel"></div>
  <m-launcher></m-launcher><m-prompt></m-prompt><m-notice></m-notice>
  <template m-part="launcher"><main><m-settings></m-settings></main></template>
  <template m-part="settings"><div></div></template><template m-part="prompt"><div></div></template>
  <template m-part="notice"><div></div></template></div>`;
const css = `.probe { position:fixed; inset:0 }
  .probe m-page { position:absolute; inset:12px 12px 12px 220px }
  .one,.row { position:absolute; top:170px; left:30px; width:96px; height:40px; z-index:20 }
  .row { top:230px }
  .one,.one::before,.row,[data-highlight] { background-color:rgb(9,8,7); transition:background-color 2s ease 300ms!important }
  .one::before { content:"" }
  .one[title="New :hover"]:hover { outline-offset: 3px }
  .one:hover,.row:hover { background-color:rgb(1,2,3) }
  .artist { display:inline-block; transition:transform 200ms ease; animation:pulse 3s infinite }
  .one:hover .artist { transform:scale(1.1) }
  @keyframes pulse { from { opacity:.9 } to { opacity:1 } }
  .panel { transition:opacity 1s }`;
const files = Object.fromEntries(Object.entries({
  'theme.json': JSON.stringify({ format: 2, id: 'mine', name: 'Mine', version: '1.0.0', author: 'Me' }),
  'theme.html': html, 'theme.css': css, 'LICENSE.txt': 'mine',
}).map(([file, text]) => [file, Buffer.from(text).toString('base64')]));

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`theme motion in ${name}: opt in and out during a delayed hover, keep artwork and popup timing`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(scaled(5000));
      await mountOverlay(page);
      await page.evaluate(files => (window as any).send('themeFile', { kind: 'folder', files }), files);
      await page.waitForFunction(() => (window as any).marginApp.preview().shown || (window as any).marginApp.importStatus()?.error);
      assert.ok(await page.evaluate(() => (window as any).marginApp.preview().shown), await page.evaluate(() => (window as any).marginApp.importStatus()?.text));
      assert.match(await page.evaluate(() => (window as any).marginApp.preview().text), /delayed feedback.*looping animations/);
      const timings = () => page.evaluate(() => {
        const style = (s: string, part?: string) => getComputedStyle(document.querySelector(s)!, part);
        return [style('.one').transitionDelay, style('.one').transitionDuration, style('.one', '::before').transitionDelay,
          style('.row').transitionDuration, style('[data-highlight]').transitionDelay, style('.artist').transitionDuration,
          style('.artist').animationIterationCount, style('.panel').transitionDuration];
      });
      const set = async (on: boolean) => {
        const state = stored(false);
        Object.assign(state.settings, { instantHighlights: on });
        await page.evaluate(state => (window as any).send('state', { state }), state);
        await page.waitForFunction(on => document.querySelector('.probe')?.hasAttribute('m-instant-highlights') === on, on);
      };
      const hover = (y: number) => page.evaluate(y => {
        (window as any).send('hoverAt', { x: 60, y });
        return getComputedStyle(document.querySelector('.one')!).backgroundColor;
      }, y);
      const authored = ['0.3s', '2s', '0.3s', '2s', '0.3s', '0.2s', 'infinite', '1s'];
      assert.deepEqual(await timings(), authored);
      const queued = await page.evaluate(async () => {
        const button = document.querySelector('.one')!;
        const frame = window.requestAnimationFrame;
        await new Promise(frame);
        let count = 0;
        window.requestAnimationFrame = fn => { count++; return frame(fn); };
        try {
          return ['background-color', 'box-shadow', 'transform'].map(propertyName => {
            const before = count;
            button.dispatchEvent(new TransitionEvent(propertyName === 'box-shadow' ? 'transitioncancel' : 'transitionend', { propertyName }));
            return count - before;
          });
        } finally { window.requestAnimationFrame = frame; }
      });
      assert.deepEqual(queued, [0, 0, 1], 'only the moving control needs a hit area update');
      assert.equal(await hover(190), 'rgb(9, 8, 7)', 'delayed by choice');
      assert.equal(await page.locator('.one[m-hover]').count(), 1);
      assert.equal(await page.locator('.one').evaluate(el => getComputedStyle(el).outlineOffset), '3px');
      assert.equal(await page.locator('.one').getAttribute('aria-label'), 'New :hover');
      assert.equal(await page.locator('.probe [title]').count(), 0);
      await set(true);
      assert.deepEqual(await timings(), ['0s', '0s', '0s', '0s', '0s', '0.2s', 'infinite', '1s']);
      assert.equal(await hover(190), 'rgb(1, 2, 3)', 'pending delay cancelled');
      assert.equal(await hover(250), 'rgb(9, 8, 7)', 'previous highlight clears immediately');
      assert.equal(await hover(190), 'rgb(1, 2, 3)', 'new highlight starts immediately');
      await set(false);
      assert.deepEqual(await timings(), authored);
      const hint = page.locator('m-tool-hint');
      await hover(250);
      assert.equal(await hint.textContent(), 'Add');
      await hover(190);
      assert.equal(await hint.count(), 0);
      assert.equal(await hint.textContent(), 'New :hover');
      await page.evaluate(() => (window as any).send('hoverAt', {}));
      assert.equal(await hint.count(), 0);
      await page.evaluate(() => (window as any).marginApp.previewPress('cancel'));
      await page.waitForFunction(() => !document.querySelector('.probe'));
      await page.evaluate(files => (window as any).send('themeFile', { kind: 'folder', files, link: 'mine' }), files);
      await page.waitForFunction(() => (window as any).marginApp.linkStatus()?.text);
      assert.match(await page.evaluate(() => (window as any).marginApp.linkStatus().text), /delayed feedback.*looping animations/);
    } finally { await browser.close(); }
  });

  test(`a preview saved for this space keeps its appearance until the app answers, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await mountOverlay(page);
      await page.evaluate(files => {
        const w = window as any, post = w.webkit.messageHandlers.margin.postMessage;
        w.order = [];
        w.webkit.messageHandlers.margin.postMessage = (m: any) => {
          if (m.op === 'appearance' && 'hold' in m) w.order.push(m.hold);
          if (m.op === 'perform' && m.name === 'theme.save') w.order.push(m.name);
          return post(m);
        };
        w.send('themeFile', { kind: 'folder', files });
      }, files);
      await page.waitForFunction(() => (window as any).marginApp.preview().shown);
      await page.evaluate(() => (window as any).marginApp.previewPress('use'));
      assert.deepEqual(await page.evaluate(() => (window as any).order), [true, 'theme.save']);
      await page.evaluate(() => (window as any).send('themeSaved', { ok: false }));
      await page.waitForFunction(() => !document.querySelector('.probe'));
      assert.deepEqual(await page.evaluate(() => (window as any).order), [true, 'theme.save', false]);
    } finally { await browser.close(); }
  });

  test(`theme motion in ${name}: Share checks a saved theme before confirmation and ignores stale answers`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(scaled(5000));
      await mountOverlay(page);
      const state = stored(true);
      Object.assign(state.spaces![1], { theme: state.spaces![0].theme });
      await page.evaluate(state => {
        const w = window as any;
        // (The store's part is closed to the page: opened here for the test alone.)
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (init) { return attach.call(this, this.matches('[data-theme-store]') ? { mode: 'open' } : init); };
        w.send('state', { state });
        const bridge = w.webkit.messageHandlers.margin;
        const send = bridge.postMessage;
        w.reads = [];
        bridge.postMessage = (message: any) => {
          if (message.op === 'perform' && message.name === 'theme.share') w.shared = true;
          if (message.op !== 'send' || message.type !== 'theme.shareCSS') return send(message);
          w.reads.push(message.payload.id);
          return new Promise(resolve => { w.answer = () => resolve(JSON.stringify({ ok: true,
            result: 'button:hover { transition: background 300ms 100ms; }' })); });
        };
        w.send('themes', { list: [{ id: 'mine', name: 'Mine', version: '1.0.0', author: 'Me' }] });
        w.send('marginPage', { page: 'themes' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
        w.send('themeStore', { state: 'ready', rows: [] });
      }, state);
      // The theme's own page in the theme store: Share…, asked about once its rules are read.
      const store = page.locator('[data-theme-store]');
      const share = store.getByRole('button', { name: 'Share…' });
      await store.locator('.card[data-id=mine] .cap').click();
      await share.click();
      await store.getByRole('button', { name: 'Themes', exact: true }).click();
      await page.evaluate(() => (window as any).answer());
      assert.doesNotMatch(await page.locator('m-prompt').textContent() ?? '', /Share “Mine”/, 'its page left since: nothing asked');
      await store.locator('.card[data-id=mine] .cap').click();
      await share.click();
      await page.evaluate(() => (window as any).answer());
      await page.waitForFunction(() => document.querySelector('m-prompt')?.textContent?.includes('delayed feedback'));
      assert.deepEqual(await page.evaluate(() => (window as any).reads), ['mine', 'mine']);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await page.evaluate(() => !!(window as any).shared), false);
    } finally { await browser.close(); }
  });
}
