// The real themed runtime and the app's message boundary. The persistence and revision contract runs in margin-core.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness, HarnessRt } from './harness.ts';

declare const T: Harness;
const themes = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const script = harnessScript();
const pageScript = buildSync({ entryPoints: ['extension/shared/boosts.ts'], bundle: true, write: false, format: 'iife', globalName: 'Styles' }).outputFiles[0].text;

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Easels, folder icons and preview destinations in ${name}`, { skip: absent(engine) }, async t => {
    const browser = await engine.launch({ headless: true });
    try {
      await t.test('a Boost changes its site only and releases it with the author styles intact', async () => {
        const page = await browser.newPage();
        await page.setContent('<!doctype html><img alt="sample"><p>Text</p>');
        await page.addScriptTag({ content: pageScript });
        const result = await page.evaluate(() => {
          const api = (window as any).Styles;
          const sheet = new CSSStyleSheet();
          sheet.replaceSync('p { color: rgb(30, 20, 10) }');
          document.adoptedStyleSheets = [sheet];
          const apply = api.pageBoost(document, 'https://news.example.org/article');
          const rule = { ...api.initialBoost('news.example.org'), font: 'Serif', tone: 'Mono', hideImages: true };
          apply([JSON.stringify({ ...rule, site: 'example.org' })]);
          const subdomain = document.adoptedStyleSheets.length;
          apply([JSON.stringify(rule)]);
          const visibility = getComputedStyle(document.images[0]).visibility;
          const filter = getComputedStyle(document.documentElement).filter;
          apply([JSON.stringify({ ...rule, enabled: false })]);
          const reset = getComputedStyle(document.images[0]).visibility;
          apply([JSON.stringify(rule)]);
          apply(undefined);
          return { subdomain, visibility, filter, reset, restored: document.adoptedStyleSheets.length === 1 && document.adoptedStyleSheets[0] === sheet };
        });
        assert.deepEqual(result, { subdomain: 1, visibility: 'hidden', filter: 'grayscale(1)', reset: 'visible', restored: true });
        await page.close();
      });
      for (const [id, dir] of themesInScope(themes)) await t.test(id, async () => {
        const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
        page.setDefaultTimeout(5000);
        const errors: string[] = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', route => route.abort());
        await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const result = await page.evaluate(({ pkg, id }) => T.loadBuiltin(pkg, id), { pkg: themeForPage(dir), id });
        assert.ok(result.ok);
        await page.evaluate(() => {
          // Expose the normally closed panel only inside this test page for Playwright locators.
          const attach = Element.prototype.attachShadow;
          Element.prototype.attachShadow = function (opts) {
            return attach.call(this, this.matches('[data-easels],[data-boosts],[data-activity]') ? { mode: 'open' } : opts);
          };
          T.mountRuntime({ width: 1100, height: 760, mode: 'fullscreen', container: 'document', appWindow: true, hosted: true, platform: { browser: 'safari', os: 'mac', features: { newSplit: true } } });
          const rt = (window as any).__rt as HarnessRt;
          const send = rt.host.send.bind(rt.host);
          let value: any = null;
          let file = false;
          const server = (window as any).server = { document: null as any, revision: 0, style: null as any };
          rt.host.send = async (type: string, payload: any) => {
            if (type === 'workspace') {
              if (payload.op === 'info') return { origin: 'https://sharing.example' };
              if (payload.op === 'gallery') return { rows: [server.style] };
              if (payload.op === 'publish') { server.style = payload.style; return { published: true }; }
              if (payload.op === 'read') return { revision: server.revision, document: structuredClone(server.document) };
              if (payload.revision && payload.revision !== server.revision) return { error: 'conflict' };
              server.document = structuredClone(payload.document);
              return { revision: ++server.revision, invite: 'https://sharing.example/#easel=test' };
            }
            // (On the Mac, Media is the folders' pictures and videos, Margin.app's: one video, its thumbnail none.)
            if (type === 'media') return payload.thumbs ? { thumbs: {} } : { allowed: true, rows: [{ id: 'm1', kind: 'video', title: 'Clip.mov', at: Date.now(), size: 10, folder: 'Downloads', local: true }] };
            if (type === 'history.activity') return { rows: [{ title: 'Sample', at: Date.now(), kind: payload.kind === 'media' ? 'video' : 'request', url: 'https://a.example/' }] };
            if (type === 'downloads') {
              if (payload.choose) file = true;
              if (payload.forget) file = false;
              if (payload.reveal) { (window as any).revealed = payload.reveal; return { ok: true }; }
              if (payload.open) { (window as any).opened = payload.open; return { ok: true }; }
              return file ? { allowed: true, folder: 'Files', rows: [{ id: 'opaque', title: 'Photo.jpg', kind: 'image', at: Date.now() }] } : { allowed: false, rows: [] };
            }
            if (type === 'easel.picture') {
              const canvas = document.createElement('canvas');
              canvas.getContext('2d')!.fillRect(20, 20, 95, 64);
              return canvas.toDataURL();
            }
            if (type === 'easel.export') {
              (window as any)[payload.format] = payload.content;
              return true;
            }
            if (type === 'updateSettings') {
              rt.mock.state = { ...rt.mock.state, settings: { ...rt.mock.state.settings, ...payload.patch } };
              rt.host.setState(rt.mock.state);
            }
            if (type === 'easel.save') {
              if (payload.title === 'Busy') return { error: 'conflict' };
              value = { ...payload, revision: payload.revision + 1, updated: Date.now() };
              return { revision: value.revision };
            }
            if (type === 'easel.read') return value;
            if (type === 'easel.list') return value ? [{...value, count: value.cards.length}] : [];
            if (type === 'easel.delete') { value = null; return { revision: payload.revision + 1 }; }
            return send(type, payload);
          };
        });
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const openBoost = async () => {
          await page.evaluate(() => T.rtDispatch('menu.open', 'add'));
          await page.locator('m-menu button').filter({ hasText: 'Boost' }).first().click();
        };
        const boost = page.locator('[data-boosts]');
        await openBoost();
        if (arcadiaBuilt(id)) {
          const wide = await boost.locator('main').evaluate(el => (el as HTMLElement).offsetWidth);
          assert.ok(id === 'arcadia' ? wide === 184 : wide >= 170 && wide <= 280, `the editor's width: ${wide}`); // (a look's own, with its system's letters)
          for (const name of ['Zap', 'Code']) assert.equal(await boost.getByRole('button', { name, exact: true }).count(), 0, name + ': nothing that does nothing');
          assert.equal(await boost.locator('button:disabled').count(), 0);
          assert.equal(await boost.locator('.samples:not(.tones) button').count(), 20);
          const on = boost.getByRole('button', { name: 'Disable Boost' });
          await on.click();
          assert.equal(await on.getAttribute('aria-pressed'), 'true');
          assert.equal(await on.getAttribute('data-help'), 'Enable Boost');
          await on.click();
          assert.equal(await on.getAttribute('aria-pressed'), 'false');
          assert.equal(await on.getAttribute('data-help'), 'Disable Boost');
          await boost.getByRole('button', { name: 'Baskerville font' }).click();
          assert.equal(await boost.getByLabel('Typeface').inputValue(), 'Baskerville');
          await boost.getByRole('button', { name: 'Cool tone' }).click();
          await boost.getByRole('button', { name: 'Rounded font' }).click();
          assert.equal(await boost.getByLabel('Color').inputValue(), 'Cool');
          assert.equal(await boost.getByLabel('Typeface').inputValue(), 'Rounded');
          await boost.getByRole('button', { name: 'Reset style' }).click();
          assert.equal(await boost.getByLabel('Color').inputValue(), 'Original');
          assert.equal(await boost.getByLabel('Typeface').inputValue(), 'Default');
        }
        await boost.getByLabel('Color').selectOption('Warm');
        await boost.getByLabel('Typeface').selectOption('Serif');
        await boost.getByLabel('Reduce motion').check();
        await boost.getByLabel('Case').selectOption('UPPERCASE');
        // Saved as it's made: a click on the page only closes it.
        const kept = () => page.evaluate(() => ((window as any).__rt.mock.state.settings.siteBoosts ?? []).map((s: string) => JSON.parse(s)));
        await page.waitForFunction(() => String((window as any).__rt.mock.state.settings.siteBoosts).includes('UPPERCASE'));
        const [rule] = await kept();
        assert.deepEqual([rule.tone, rule.font, rule.still, rule.case], ['Warm', 'Serif', true, 'UPPERCASE']);
        await page.mouse.click(3, 3);
        await boost.waitFor({ state: 'detached' });
        await openBoost();
        // Revert: as it was when the editor opened, there only once something changed.
        assert.equal(await boost.getByRole('button', { name: 'Revert' }).isVisible(), false);
        await boost.getByLabel('Color').selectOption('Cool');
        await page.waitForFunction(() => String((window as any).__rt.mock.state.settings.siteBoosts).includes('Cool'));
        for (const b of ['Remove', 'Revert', 'Done']) {
          const button = boost.getByRole('button', { name: b, exact: true });
          // (The word itself: a ring round the button that Return presses, Macintosh's, lies outside it and would count as its width.)
          assert.ok(await button.evaluate(el => { const word = document.createRange(); word.selectNodeContents(el); return word.getBoundingClientRect().width <= el.clientWidth; }), b + ': its whole word');
        }
        await boost.getByRole('button', { name: 'Revert' }).click();
        await page.waitForFunction(() => !String((window as any).__rt.mock.state.settings.siteBoosts).includes('Cool'));
        assert.deepEqual(await kept(), [rule]);
        assert.equal(await boost.getByLabel('Color').inputValue(), 'Warm');
        assert.equal(await boost.getByLabel('Typeface').inputValue(), 'Serif');
        assert.ok(await boost.getByLabel('Reduce motion').isChecked());
        await boost.getByText('Remove').click();
        await boost.getByText('Remove Boost?').click();
        await boost.waitFor({ state: 'detached' });
        assert.deepEqual(await page.evaluate(() => (window as any).__rt.mock.state.settings.siteBoosts), []);
        await page.evaluate(() => T.rtDispatch('boost.gallery'));
        await boost.getByLabel('Search Boost Gallery').fill('Paper');
        await boost.getByText('Paperback').click();
        assert.equal(await boost.getByLabel('Typeface').inputValue(), 'Serif');
        await boost.getByText('Publish…').click();
        await boost.getByText('Publish style').click();
        await boost.getByText('Published to Community.').waitFor();
        assert.equal(await page.evaluate(() => 'site' in (window as any).server.style), false);
        await boost.getByRole('button', { name: 'Boost Gallery' }).click();
        await boost.getByText('Community', { exact: true }).click();
        await boost.locator('.gallery button').first().waitFor();
        await page.keyboard.press('Escape');
        await boost.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('activity.media'));
        const activity = page.locator('[data-activity]');
        await activity.getByRole('button', { name: 'Clip.mov, video' }).waitFor();
        await activity.getByText('Downloads', { exact: true }).click();
        await activity.getByText('Choose Another Folder…').click();
        await activity.getByText('Photo.jpg').click();
        await activity.getByText('Photo.jpg').click({ modifiers: ['Meta'] });
        assert.deepEqual(await page.evaluate(() => [(window as any).opened, (window as any).revealed]), ['opaque', 'opaque']);
        await activity.getByRole('button', { name: 'Pages', exact: true }).click();
        await activity.getByText('Download requested ·', { exact: false }).waitFor();
        await activity.getByRole('button', { name: 'Files', exact: true }).click();
        await activity.getByText('Stop Showing').click();
        await activity.getByText('Photo.jpg').waitFor({state:'detached'});
        await activity.getByText('Done').click();
        // (Its icon chosen in the picker: tests/theme/space-editor.test.ts.)
        await page.evaluate(() => {
          const rt = (window as any).__rt as HarnessRt;
          rt.mock.state = { ...rt.mock.state, folders: rt.mock.state.folders.map(f => ({ ...f, emoji: '💡' })) };
          rt.host.setState(rt.mock.state);
        });
        assert.equal(await page.locator('[m-swipe="spaces"] :is(.folder-mark, .folder-emoji)').first().textContent(), '💡');
        await page.evaluate(() => T.rtDispatch('menu.open', 'add'));
        await page.locator('m-menu button').filter({ hasText: 'New Easel' }).first().click();
        const panel = page.locator('[data-easels]');
        const click = (label: string) => panel.getByRole('button', { name: label, exact: true }).click();
        await panel.getByLabel('Easel name').fill('Field notes');
        await click('Note');
        await panel.getByLabel('Note text').fill('First thought — <script>alert(1)</script>');
        await click('Draw');
        await page.mouse.move(240, 230);
        await page.mouse.down();
        await page.mouse.move(440, 300, { steps: 8 });
        await page.mouse.up();
        await click('Undo');
        assert.equal(await panel.locator('.stroke').count(), 0);
        await click('Redo');
        assert.equal(await panel.locator('.stroke').count(), 1);
        for (const tool of ['Arrow', 'Rectangle', 'Oval']) {
          await click(tool);
          await page.mouse.move(220, 350);
          await page.mouse.down();
          await page.mouse.move(310, 430, { steps: 4 });
          await page.mouse.up();
        }
        assert.equal(await panel.locator('.stroke').count(), 4);
        // A drawing goes with its own X or, clicked, with ⌫; a right-click takes nothing away.
        await click('Oval'); // (its pen put down)
        const last = panel.locator('.ink').last();
        const line = (await last.locator('path.stroke').boundingBox())!;
        await page.mouse.click(line.x + line.width / 2, line.y + 2, { button: 'right' });
        assert.equal(await panel.locator('.stroke').count(), 4);
        await page.mouse.click(line.x + line.width / 2, line.y + 2);
        await page.keyboard.press('Backspace');
        assert.equal(await panel.locator('.stroke').count(), 3);
        await click('Undo');
        const back = panel.locator('.ink').last();
        await page.mouse.click(line.x + line.width / 2, line.y + 2);
        await back.getByRole('button', { name: 'Remove drawing' }).click();
        assert.equal(await panel.locator('.stroke').count(), 3);
        await click('Undo');
        assert.equal(await panel.locator('.stroke').count(), 4);
        await click('Image');
        await panel.getByAltText('Easel image').waitFor();
        assert.match(await panel.getByAltText('Easel image').getAttribute('src') ?? '', /^data:image\/jpeg;base64,/);
        await click('Link');
        const field = panel.getByLabel('Link address');
        await field.fill('javascript:alert(1)');
        assert.equal(await panel.getByLabel('Preview link').isDisabled(), true);
        await field.fill('https://example.org/notes');
        for (const format of ['html', 'png']) {
          if (arcadiaBuilt(id)) await panel.getByLabel('Easel actions').click();
          await panel.getByLabel('Export Easel').selectOption(format);
          await page.waitForFunction(key => !!(window as any)[key], format);
        }
        const html = await page.evaluate(() => (window as any).html);
        assert.match(html, /href="https:\/\/example.org\/notes"/);
        assert.match(html, /First thought — &lt;script&gt;/);
        assert.doesNotMatch(html, /<script>/);
        assert.ok(await page.evaluate(() => (window as any).png.startsWith('iVBORw0KGgo')));
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        assert.equal(await panel.getByLabel('Note text').inputValue(), 'First thought — <script>alert(1)</script>');
        assert.equal(await panel.locator('.stroke').count(), 4);
        await panel.getByAltText('Easel image').waitFor();
        await click('Preview link');
        await page.locator('.preview-more').click();
        await page.locator('m-menu button').filter({ hasText: 'Work' }).first().click();
        assert.ok(await page.evaluate(() => T.rtPerformedFull().some(([name, arg]) => name === 'peek.expand' && arg.spaceId === 'work')));
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        await click('Preview link');
        await page.locator('.preview-more').click();
        await page.locator('m-menu button').filter({ hasText: 'Open in Split View' }).first().click();
        assert.ok(await page.evaluate(() => T.rtSent().some(([name]) => name === 'peek.split')));
        await page.evaluate(() => T.rtDispatch('preview.close'));
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Field notes');
        if (arcadiaBuilt(id)) await panel.getByLabel('Easel actions').click();
        await click('Delete');
        await click('Delete Easel?');
        await panel.getByText('Create an Easel', { exact: false }).waitFor();
        await click('New Easel');
        await panel.getByLabel('Easel name').fill('Busy');
        await click('Done');
        await panel.getByText('Changed in another window').waitFor();
        assert.equal(await panel.getByLabel('Save a Copy').isVisible(), true);
        await click('Discard');
        await click('Discard unsaved edits?');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('folder.easel', 'personal-f0'));
        await panel.getByLabel('Link address').first().waitFor();
        assert.ok((await panel.getByLabel('Link address').count()) > 1);
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        const url = await page.evaluate(() => {
          const tab = (window as any).__rt.runtime.vm.tab;
          T.rtDispatch('tab.markdown', tab.id);
          T.rtDispatch('tab.easel', tab.id);
          return new URL(tab.url).href;
        });
        assert.equal(await panel.getByLabel('Link address').inputValue(), url);
        assert.ok(await page.evaluate(() => T.rtPerformedFull().some(([name, arg]) => name === 'copyUrl' && arg.url.startsWith('['))));
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('easel.new'));
        await click('Note');
        await panel.getByLabel('Note text').fill('One');
        await click('Share');
        await click('Share a copy');
        const invite = await panel.getByLabel('Invitation link').inputValue();
        assert.equal(invite, 'https://sharing.example/#easel=test');
        await click('Close');
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        await page.evaluate(() => T.rtDispatch('easel.open'));
        await click('Join');
        await panel.getByLabel('Invitation link').fill(invite);
        await click('Join Easel');
        assert.equal(await panel.getByLabel('Note text').inputValue(), 'One');
        await page.evaluate(() => {
          const server = (window as any).server;
          server.document.title = 'From another window';
          server.revision++;
        });
        await panel.getByLabel('Note text').fill('Two');
        await click('Done');
        await panel.waitFor({ state: 'detached' });
        assert.deepEqual(await page.evaluate(() => {
          const doc = (window as any).server.document;
          return [doc.title, doc.cards[0].text];
        }), ['From another window', 'Two']);
        if (arcadiaBuilt(id)) {
          const join = async () => {
            await page.evaluate(() => T.rtDispatch('easel.open'));
            await click('Join');
            await panel.getByLabel('Invitation link').fill(invite);
            await click('Join Easel');
            await panel.getByLabel('Note text').waitFor();
          };
          await join();
          await page.evaluate(() => {
            const server = (window as any).server;
            server.document.cards[0].text = 'Theirs';
            server.revision++;
          });
          await panel.getByLabel('Note text').fill('Mine');
          await click('Done');
          await panel.getByText('Conflicting changes. Save a local copy.').waitFor();
          await click('Save a Copy');
          await click('Done');
          await panel.waitFor({ state: 'detached' });
          await join();
          assert.equal(await panel.getByLabel('Note text').inputValue(), 'Theirs');
          await click('Sharing');
          await click('Stop sharing');
          await click('End for everyone?');
          await panel.getByRole('button', { name: 'Share', exact: true }).waitFor();
          assert.equal(await page.evaluate(() => (window as any).server.document), undefined);
          await click('Done');
        }
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });
}
