// Ask's panel over a hosted window (behaviors/ask.ts), in the app's own page: only where the app has it, its script read
// at the first opening and once, at the side away from the sidebar with the page as wide as it was, the pointer and the
// keys its own there, and closed by its key and by Escape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { W } from '../ui/fixtures.ts';
import { home, mountOverlay, stored, work } from './overlay-fixture.ts';
import { MAC_FEATURES } from '../support/app-platform.ts';
import type { Feature } from '../../app/shared/ui/platform.ts';

const its = buildSync({ entryPoints: ['app/shared/ui/ask/index.ts'], bundle: true, target: 'esnext', format: 'iife', write: false }).outputFiles[0].text;

/** The app's page with these features, and how often it asked for the panel's script. */
async function mounted(page: Page, features: readonly Feature[]) {
  const read = { times: 0 };
  // (A page with an address, for the script beside it.)
  await page.route('https://margin.test/', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('https://margin.test/');
  await page.evaluate(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (opts) { return attach.call(this, this.matches('margin-ask,[data-add-ons]') ? { mode: 'open' } : opts); };
  });
  const rest = MAC_FEATURES.filter((f) => f !== 'ask' && f !== 'themeChanges');
  await mountOverlay(page, 0, 'mac', { features: [...rest, ...features] });
  await page.route('https://margin.test/ask.js', (route) => { read.times++; return route.fulfill({ contentType: 'text/javascript', body: its }); });
  return read;
}
const key = (page: Page, name: string) => page.evaluate((name) => (window as any).send('command', { name }), name);
const box = (page: Page) => page.evaluate(() => { const r = document.querySelector('margin-ask')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; });
const insets = (page: Page) => page.evaluate(() => (window as any).laidOut.insets as { left: number, top: number, right: number, bottom: number });
/** The pointer is the panel's where it is: the app was told its place. */
const told = (page: Page, rect: number[] | null) => page.waitForFunction((rect) => {
  const hits = (window as any).hits as number[][] | undefined, at = document.querySelector('margin-ask');
  return rect ? hits?.some((h) => h.every((v, i) => Math.abs(v - rect[i]) <= 1)) : !at && !hits?.some((h) => Math.abs(h[2] - 360) <= 1 && h[3] > 300);
}, rect);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Ask's panel over a hosted window, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const open = async (features: readonly Feature[]) => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 680 }, reducedMotion: 'reduce' });
        page.setDefaultTimeout(5000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        return { page, errors, read: await mounted(page, features) };
      };

      await t.test('redrawing Settings for another theme leaves the keys and the draft in Ask', async () => {
        const { page, errors } = await open(['ask', 'themeChanges']);
        await page.evaluate(() => {
          const w = window as any;
          w.send('marginPage', { page: 'settings' });
          w.send('pageHosted', { on: false });
          w.send('hostedFrame', { rect: null });
          w.send('pageState', { state: 'empty' });
        });
        const search = page.locator('[m-input="settings-search"]');
        await search.waitFor();
        assert.ok(await search.evaluate(el => el.matches(':focus')));
        await search.blur();
        await page.waitForFunction(() => (window as any).keys === false);
        await page.evaluate(theme => (window as any).send('theme', { theme }), work);
        await page.waitForFunction(id => (window as any).marginApp.stats().themeDrawn === id, work.id);
        await search.waitFor();
        assert.equal(await page.evaluate(() => (window as any).keys), false);
        await key(page, 'ask-intelligence');
        const field = page.locator('margin-ask textarea');
        await field.waitFor();
        assert.ok(await field.evaluate(el => el.matches(':focus')));
        await field.fill('Make it blue');
        await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(8, 12));
        await page.evaluate(theme => (window as any).send('theme', { theme }), home);
        await page.waitForFunction(id => (window as any).marginApp.stats().themeDrawn === id, home.id);
        await search.waitFor();
        await page.keyboard.insertText('green');
        assert.equal(await field.inputValue(), 'Make it green');
        assert.equal(await search.inputValue(), '');
        assert.equal(await page.evaluate(() => (window as any).keys), true);

        // Both stay open. The person has since moved the keys back to Settings.
        await search.focus();
        await page.evaluate(theme => (window as any).send('theme', { theme }), work);
        await page.waitForFunction(id => (window as any).marginApp.stats().themeDrawn === id, work.id);
        await field.waitFor();
        await page.keyboard.insertText('tabs');
        assert.equal(await search.inputValue(), 'tabs');
        assert.equal(await field.inputValue(), 'Make it green');
        assert.deepEqual(errors, []);
        await page.close();
      });

      await t.test('nothing of it where the app doesn’t have it', async () => {
        const { page, errors, read } = await open([]);
        for (const k of ['ask-intelligence', 'edit-theme', 'theme-changes']) await key(page, k);
        assert.equal(await page.locator('margin-ask').count(), 0);
        assert.equal(read.times, 0);
        assert.deepEqual(errors, []);
        await page.close();
      });

      const { page, errors, read } = await open(['ask', 'themeChanges']);
      const panel = page.locator('margin-ask .panel'), field = page.locator('margin-ask textarea');

      await t.test('its key opens it over the page, beside the sidebar’s other side, the page as wide as it was', async () => {
        assert.equal(read.times, 0, 'its script isn’t read before');
        const before = await insets(page);
        await key(page, 'ask-intelligence');
        await field.waitFor();
        const [x, y, w, h] = (await box(page))!;
        assert.deepEqual([w, x + w], [360, 1280 - before.right - 8]);
        assert.ok(y >= before.top + 8 && h > 300, 'grows from the foot up to the top inset');
        assert.equal(y + h, 680 - before.bottom - 8);
        await told(page, [x, y, w, h]);
        assert.deepEqual(await insets(page), before);
        assert.equal(await panel.getAttribute('aria-label'), 'Ask');
      });

      await t.test('its field has the keys, and Escape closes it and gives them back', async () => {
        await page.waitForFunction(() => (window as any).keys === true);
        await page.keyboard.type('bigger rows');
        assert.equal(await field.inputValue(), 'bigger rows');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('margin-ask').count(), 0);
        await told(page, null);
        await page.waitForFunction(() => (window as any).keys === false);
      });

      await t.test('the same key closes it, another shows its own face in the same box; its script was read once', async () => {
        await key(page, 'ask-intelligence');
        await field.waitFor();
        await key(page, 'theme-changes');
        assert.equal(await page.locator('margin-ask').count(), 1);
        assert.equal(await panel.getAttribute('aria-label'), 'Theme Changes');
        assert.equal(await field.getAttribute('aria-label'), 'Changes');
        await key(page, 'edit-theme');
        assert.equal(await field.getAttribute('aria-label'), 'Edit Theme');
        await key(page, 'edit-theme');
        assert.equal(await page.locator('margin-ask').count(), 0);
        assert.equal(read.times, 1);
      });

      await t.test('with the sidebar on the right it’s on the left; it stays over another space and its theme', async () => {
        await key(page, 'ask-intelligence');
        await field.waitFor();
        const right = stored(false) as any;
        right.settings.sidebarSide = 'right';
        await page.evaluate((state) => (window as any).send('state', { state }), right);
        await page.waitForFunction(() => { const at = document.querySelector('margin-ask')!.getBoundingClientRect(); return at.left === (window as any).laidOut.insets.left + 8 && (window as any).laidOut.insets.right > 200; });
        await told(page, await box(page));
        await page.evaluate(({ state, theme }) => { (window as any).send('state', { state }); (window as any).send('theme', { theme }); }, { state: stored(true), theme: work });
        await page.waitForFunction(() => !!document.querySelector('.pixel, [class*=pixel]') && !!document.querySelector('margin-ask'));
        await field.waitFor();
        assert.equal(await page.locator('margin-ask').count(), 1);
        assert.deepEqual(errors, []);
      });

      await t.test('in a narrow window it takes the width of the page', async () => {
        await page.setViewportSize({ width: 650, height: 680 });
        await page.waitForFunction(() => {
          const { left, right } = (window as any).laidOut.insets;
          const rect = document.querySelector('margin-ask')!.getBoundingClientRect();
          return rect.left === left && rect.right === 650 - right;
        });
        await told(page, await box(page));
        await page.setViewportSize({ width: 1280, height: 680 });
        await page.waitForFunction(() => document.querySelector('margin-ask')!.getBoundingClientRect().width === 360);
      });

      const say = async (rev: number, ...add: object[]) => page.evaluate(({ rev, add }) =>
        (window as any).send('ask', { chat: 'first', rev, add }), { rev, add });
      const last = (type: string) => page.evaluate((type) =>
        (window as any).requests.filter((r: any) => r.type === type).at(-1)?.payload, type);

      await t.test('a recorded talk streams as text, keeps earlier paragraphs still and asks before opening a link', async () => {
        await field.fill('where did they go?');
        await field.press('Enter');
        assert.equal((await last('ask.send')).text, 'where did they go?');
        await say(1, { turn: { n: 1, who: 'person', text: 'where did they go?' } }, { turn: { n: 2, who: 'mac', name: 'On This Mac' } });
        await say(2, { n: 2, words: 'First.\n**Next** ' });
        const first = await panel.locator('.answer p').first().elementHandle();
        await say(3, { n: 2, words: '<img src=x> [bad](javascript:stop) [page](https://example.org/)' });
        await panel.locator('.answer').getByText('javascript:', { exact: false }).waitFor();
        assert.ok(await first.evaluate((p) => p.isConnected));
        await say(4, { n: 2, end: 'done' });
        assert.equal(await panel.locator('img,a').count(), 0);
        assert.equal(await panel.locator('strong').textContent(), 'Next');
        await panel.getByRole('button', { name: 'page (example.org)' }).click();
        await panel.getByRole('button', { name: 'Minimize Ask' }).click();
        assert.equal(await page.locator('button.ask .answer-dot').count(), 0, 'making a read answer small keeps it read');
        await panel.getByRole('button', { name: 'Open Ask' }).click();
        assert.ok(await panel.getByText('https://example.org/').isVisible());
        await panel.getByText('Cancel').click();
      });

      await t.test('Escape during work leaves a bar with Stop, then Answer, then the result with its Undo', async () => {
        await say(5, { turn: { n: 3, who: 'person', text: 'tidy up' } }, { turn: { n: 4, who: 'mac' } }, { doing: 'Reading your tabs…' });
        await field.press('Escape');
        const bar = panel.locator('.small');
        await bar.getByText('Stop').waitFor();
        assert.match(await bar.innerText(), /Reading your tabs/);
        const r = (await box(page))!;
        assert.equal(r[2], 280);
        assert.ok(r[3] < 70);
        await told(page, r);
        const question = { id: 'confirm', kind: 'question', title: 'Close 14 tabs?', state: 'open', main: { words: 'Close 14 Tabs' }, other: { words: 'Cancel' } };
        await say(6, { n: 4, card: question });
        await bar.getByText('Answer').click();
        await panel.getByText('Close 14 Tabs', { exact: true }).click();
        assert.equal((await last('ask.press')).button, 'main');
        await say(7, { n: 4, card: { ...question, state: 'done', said: 'Yes' } });
        await key(page, 'ask-intelligence');
        await say(8, { n: 4, card: { id: 'done-4', kind: 'done', state: 'open', title: 'Closed 14 tabs', main: { words: 'Undo' } } }, { n: 4, end: 'done' });
        await page.locator('button.ask .answer-dot').first().waitFor({ state: 'attached' });
        await bar.getByText('Undo').click();
        assert.equal((await last('ask.press')).card, 'done-4');
        await bar.getByRole('button', { name: 'Open Ask' }).click();
        assert.equal(await page.locator('button.ask .answer-dot').count(), 0);
        assert.ok(await field.isVisible());
      });

      await t.test('a question, an earlier talk, the text that went and an error all have a way back', async () => {
        await page.evaluate(() => (window as any).send('ask', { chat: 'first', rev: 9, add: [], all: {
          talks: [{ id: 'old', name: 'Yesterday’s tabs' }],
          turns: [{ who: 'person', n: 5, text: 'help me choose' }],
          cards: [{ n: 5, card: { id: 'which', state: 'open', kind: 'choice', title: 'Which?', items: [{ text: 'Day' }, { text: 'Night' }], link: { words: 'See What’s Sent', does: { type: 'ask.sent' } } } }],
        } }));
        await panel.getByText('Night').click();
        assert.equal((await last('ask.press')).button, 1);
        await panel.getByText('See What’s Sent').click();
        await page.evaluate(() => (window as any).send('ask.sent', { text: '<what was sent>' }));
        assert.equal(await panel.locator('pre').textContent(), '<what was sent>');
        await panel.getByText('Done').click();
        await panel.getByRole('button', { name: 'Earlier talks' }).click();
        await panel.getByText('Yesterday’s tabs').click();
        assert.equal((await last('ask.pick')).chat, 'old');
        await say(10, { turn: { n: 6, who: 'mac' } });
        await panel.getByRole('button', { name: 'Minimize Ask' }).click();
        await say(11, { n: 6, end: 'error' }, { n: 6, card: { kind: 'trouble', id: 'err', state: 'open', title: 'The connection stopped.' } });
        await panel.locator('.small').getByText('Open', { exact: true }).click();
        assert.ok(await panel.getByRole('heading', { name: 'The connection stopped.' }).isVisible());
        assert.deepEqual(errors, []);
      });

      await t.test('Automatic and the AI’s own models are in one menu, thinking only when offered', async () => {
        const models = [{ id: 'quick', name: 'Small' }, { id: 'large', name: 'Big', thinking: [{ id: 'high', name: 'Highest' }] }];
        const selected = (model: string) => page.evaluate((row) => (window as any).send('ai', { rows: [row] }), {
          name: 'One', id: 'one', state: 'ready', chosen: true, model, models,
        });
        await selected('');
        await panel.locator('.pick').click();
        assert.equal(await panel.getByRole('button', { name: 'Automatic' }).getAttribute('aria-pressed'), 'true');
        assert.equal(await panel.getByText('Thinking').count(), 0);
        await panel.getByText('Big', { exact: true }).click();
        assert.equal((await last('ai.model')).model, 'large');
        await selected('large');
        await panel.getByText('Highest').click();
        assert.equal((await last('ai.model')).thinking, 'high');
        await selected('gone');
        assert.ok(await panel.getByText('isn’t listed', { exact: false }).isVisible());
        await panel.getByText('Done', { exact: true }).click();
        assert.match(await panel.locator('.pick').innerText(), /One · gone/);
        assert.deepEqual(errors, []);
      });

      await t.test('turning Ask back on leaves the keyboard with the hosted app', async () => {
        const { page } = await open(['ask']);
        await key(page, 'ask-intelligence');
        await page.locator('margin-ask textarea').waitFor();
        for (const smartAsk of [false, true]) {
          const state = stored(false) as any;
          state.settings.smartAsk = smartAsk;
          await page.evaluate((state) => (window as any).send('state', { state }), state);
          assert.equal(await page.locator('margin-ask').count(), 0);
        }
        await page.waitForFunction(() => (window as any).keys === false);
        await page.close();
      });

      await t.test('the private row hides an open talk until the ordinary page returns', async () => {
        const { page } = await open(['ask', 'themeChanges']);
        await key(page, 'ask-intelligence');
        await page.locator('margin-ask').waitFor();
        const state = { ...stored(false), private: [{ id: 'private-1', spaceId: 'home', private: true, active: true }] };
        await page.evaluate((state) => (window as any).send('state', { state }), state);
        await page.locator('margin-ask,button.ask').waitFor({ state: 'detached' });
        await key(page, 'ask-intelligence');
        assert.equal(await page.locator('margin-ask').count(), 0);
        await page.evaluate((state) => (window as any).send('state', { state }), stored(false));
        await page.locator('margin-ask').waitFor();
        await page.close();
      });

      await t.test('stored add-ons stay out of a window without that feature, including their keys', async () => {
        const { page, errors } = await open(['ask']);
        const row = { id: 'add-read', revision: 2, name: 'Translate', kind: 'ask', icon: 'book', place: 'sidebar', key: 'M', on: true };
        await page.evaluate(state => (window as any).send('state', { state }), { ...stored(false), addOns: [row] });
        await page.keyboard.press('Control+Alt+Shift+KeyM');
        assert.equal(await page.locator('[data-add-ons], margin-ask').count(), 0);
        assert.ok(!await page.evaluate(() => (window as any).requests.some((r: any) => r.type === 'ask.send')));
        assert.deepEqual(errors, []);
        await page.close();
      });

      await t.test('a saved question opens Ask, then works in the small bar with Stop', async () => {
        const { page, errors } = await open(['ask', 'addOns']);
        const row = { id: 'add-read', revision: 2, name: 'Translate', kind: 'ask', icon: 'book', place: 'sidebar', on: true };
        await page.evaluate(state => (window as any).send('state', { state }), { ...stored(false), addOns: [row] });
        await page.locator('[data-add-ons] .run').click();
        await page.waitForFunction(() => (window as any).requests.some((r: any) => r.type === 'ask.send'));
        const sent = await page.evaluate(() => (window as any).requests.filter((r: any) => r.type === 'ask.send').map((r: any) => r.payload));
        assert.deepEqual(sent, [{ addOn: row.id, revision: row.revision, windowId: W }]);
        assert.equal((await box(page))![2], 360, 'room to show a connection card before work starts');
        await page.evaluate(() => (window as any).send('ask', {
          chat: 'personal', rev: 1, all: { turns: [], cards: [], talks: [], busy: false },
          add: [{ turn: { n: 1, who: 'person', text: 'Translate this page.' } },
            { turn: { n: 2, who: 'mac', name: 'On This Mac', addOn: true } }, { doing: 'Translating…' }],
        }));
        const stop = page.locator('margin-ask .small').getByText('Stop');
        await stop.waitFor();
        assert.equal((await box(page))![2], 280);
        await stop.click();
        await page.waitForFunction(() => (window as any).requests.some((r: any) => r.type === 'ask.stop'));
        assert.deepEqual(errors, []);
        await page.close();
      });

      await t.test('the editor still works with Ask off and holds only a preview, even with the answer late', async () => {
        const { page, errors } = await open(['themeChanges']);
        const panel = page.locator('margin-ask .panel');
        const last = (type: string) => page.evaluate((type) => (window as any).requests.filter((r: any) => r.type === type).at(-1)?.payload, type);
        await page.evaluate(() => {
          const w = window as any;
          w.answer = ({ type, payload }: any) => {
            if (type === 'theme.look') return new Promise((done) => { w.endLook = () => done({ values: {} }); });
            if (type === 'theme.changes') return {
              id: payload.theme, base: 'arcadia', name: null, fields: { warmth: 0, strength: 0, light: 'auto', rows: 'normal' },
              original: false, turns: [], spaces: [{ id: 'home', name: 'Home' }, { id: 'office', name: 'Office' }],
              changes: [{ id: 'r1', name: 'Warmer buttons', at: 10, on: true, by: 'asked', wish: 'Make it warmer', parts: [
                { what: 'warmth', name: 'Warmer colors', on: true }, { what: 'accent', name: 'Gold buttons', on: true, covered: { name: 'Red buttons', row: 'r2' } },
              ] }],
            };
          };
        });
        await key(page, 'ask-intelligence');
        assert.equal(await page.locator('margin-ask,button.ask').count(), 0);
        await key(page, 'edit-theme');
        const hold = panel.getByText('Hold to See the Original');
        await hold.waitFor();
        assert.equal(await panel.locator('textarea:visible').count(), 0);
        await hold.press('Space');
        await page.evaluate(() => (window as any).endLook());
        assert.equal((await last('theme.look')).to, 'original');
        assert.equal(await hold.getAttribute('aria-pressed'), 'false');
        assert.equal(await last('theme.change'), undefined);
        await panel.getByText('Warmer', { exact: true }).click();
        assert.deepEqual((await last('theme.change')).parts, [{ what: 'warmth', by: 1 }]);
        await panel.getByText('Changes', { exact: true }).click();
        assert.equal(await panel.locator('.tabs .count').textContent(), '1');
        assert.equal(await panel.locator('.entry .wish').textContent(), '“Make it warmer”');
        assert.equal(await panel.locator('.day').count(), 1);
        await panel.locator('.disclose').click();
        await panel.getByText('Covered by Red buttons').waitFor();
        await panel.getByRole('switch', { name: 'Gold buttons' }).click();
        const sent = await last('theme.turn');
        assert.deepEqual([sent.rows, sent.parts, sent.on], [['r1'], ['accent'], false]);
        await panel.locator('summary').getByText('More', { exact: true }).click();
        await panel.getByText('Delete Changes…').click();
        assert.equal(await last('theme.delete'), undefined);
        await panel.getByText('Cancel').click();
        assert.equal(await last('ask.open'), undefined);
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally {
      await browser.close();
    }
  });
}
