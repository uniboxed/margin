// Margin.app's own page with Settings in front: the keyboard stays with it for all of the page (its categories, its
// buttons and its fields), and the app hears when a shortcut waits for its keys. The app's real message receiver.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { home, work, mountOverlay, stored } from './overlay-fixture.ts';
import { eventually } from '../support/wait.ts';

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Settings keeps the keyboard while something of it has the focus, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await mountOverlay(page);
      await page.evaluate(({ state, theme }) => {
        const w = window as any;
        const { postMessage } = w.webkit.messageHandlers.margin;
        w.said = [];
        w.webkit.messageHandlers.margin.postMessage = (m: any) => { if (m.op === 'focus' || m.op === 'perform') w.said.push(m.op === 'focus' ? m.on : [m.name, m.arg]); return postMessage(m); };
        w.send('state', { state });
        w.send('theme', { theme });
        w.send('marginPage', { page: 'settings' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
      }, { state: stored(true), theme: work });
      const form = page.locator('.settings-page');
      await form.waitFor({ timeout: 5000 });
      const said = () => page.evaluate(() => (window as any).said as unknown[]);
      const keys = async () => (await said()).filter((x) => typeof x === 'boolean').at(-1);
      const focus = (selector: string) => form.locator(selector).first().evaluate((el) => (el as HTMLElement).focus());

      await focus('.settings-search input');
      await eventually(async () => assert.equal(await keys(), true, 'the search field takes the keys'));
      const taken = (await said()).length;
      for (const selector of ['.settings-category[data-category="tabs"]', '.settings-form select', '.settings-form input.toggle']) await focus(selector);
      await focus('.settings-category[data-category="keyboard"]'); // (chosen with Return, as someone at the keyboard does)
      await page.keyboard.press('Enter');
      const shortcut = form.locator('.settings-form input.shortcut').first();
      await shortcut.focus();
      assert.deepEqual((await said()).slice(taken).filter((x) => typeof x === 'boolean'), [], 'from one to the next, the keys never leave');

      await page.keyboard.press('Enter');
      await eventually(async () => assert.deepEqual((await said()).at(-1), ['keys.recording', { on: true }], 'the app lets its own shortcuts go'));
      await page.keyboard.press('Escape');
      await eventually(async () => assert.deepEqual((await said()).at(-1), ['keys.recording', { on: false }], 'and has them again'));
      // One that's refused says why; the next one, taken, leaves nothing of it.
      await page.keyboard.press('Enter');
      const wrong = form.locator('.settings-form :is(.error, [class*="error"])');
      await page.keyboard.press('Meta+c');
      await eventually(async () => assert.ok(await wrong.count() > 0, 'refused, and said'));
      await page.keyboard.press('Meta+Alt+Shift+u');
      await eventually(async () => assert.deepEqual((await said()).at(-1), ['keys.recording', { on: false }]));
      assert.equal(await wrong.count(), 0, 'nothing left of the one before');
      // Delete turns it off, the sidebar's key as any other (it said it couldn't be, under a line that says it can).
      await page.keyboard.press('Enter');
      await eventually(async () => assert.deepEqual((await said()).at(-1), ['keys.recording', { on: true }]));
      await page.keyboard.press('Backspace');
      await eventually(async () => assert.deepEqual((await said()).at(-1), ['keys.recording', { on: false }], 'Delete: taken'));
      assert.equal(await wrong.count(), 0, 'nothing refused');
      await shortcut.evaluate((el) => (el as HTMLElement).blur());
      await eventually(async () => assert.equal(await keys(), false, 'nothing of it with the focus: the keys go back'));
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Settings opens with its switches as they are: none goes over from off to on, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await mountOverlay(page);
      // (A theme whose switches take long to turn. Read in the frame it's drawn in, and in the next.)
      const slow = { ...work, css: `${work.css}\n.settings-form input.toggle { opacity: .5; transition: opacity 30s linear; } .settings-form input.toggle:checked { opacity: 1; }` };
      // On the front page, the switch for links from other apps is off unless the OS says otherwise.
      const initial = stored(true);
      Object.assign(initial.settings, { defaultBrowser: true });
      const seen = await page.evaluate(({ state, theme }) => new Promise<[number, number][]>((done) => {
        const w = window as any, at: [number, number][] = [];
        w.send('state', { state });
        w.send('theme', { theme });
        w.send('marginPage', { page: 'settings' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
        const look = () => {
          const root = document.querySelector('.settings-page')?.getRootNode() as Document | undefined;
          const on = [...(root ?? document).querySelectorAll<HTMLInputElement>('.settings-page input.toggle')].filter((x) => x.checked);
          if (on.length) at.push([on.length, on.filter((x) => getComputedStyle(x).opacity !== '1').length]);
          if (at.length < 3) requestAnimationFrame(look); else done(at);
        };
        requestAnimationFrame(look);
      }), { state: initial, theme: slow });
      assert.ok(seen.every(([on]) => on > 0), 'some are on');
      assert.deepEqual(seen.map(([, turning]) => turning), [0, 0, 0], 'each on at once');
    } finally { await browser.close(); }
  });
}

// (The features Margin.app says it has, Ask among them: tests/support/app-platform.ts.)
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`a theme that can't be drawn: the notice leads to the Theme row, which says why; and each of the Brief's switches is on the AI page, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await mountOverlay(page);
      await page.evaluate(({ arcadia, broken }) => {
        const w = window as any;
        w.marginFallbackTheme = arcadia; // (dist/app/arcadia.js, beside the overlay)
        w.send('theme', { theme: broken });
      }, { arcadia: home, broken: { ...work, manifest: '{' } });
      await page.getByText('Settings › Appearance says why').waitFor({ timeout: 5000 });
      await page.evaluate(() => { (window as any).requests.length = 0; });
      await page.getByRole('button', { name: 'Settings', exact: true }).last().click();
      await eventually(async () => assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'openLauncher').map((m: any) => m.payload.settings)), [true]));
      // As Margin.app answers: Settings in front, in the same space.
      await page.evaluate(({ state }) => {
        const w = window as any;
        w.send('state', { state });
        w.send('marginPage', { page: 'settings' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
      }, { state: stored(true) });
      const form = page.locator('.settings-page');
      await form.waitFor({ timeout: 5000 });
      assert.equal(await form.locator('.settings-category[aria-current="true"]').getAttribute('data-category'), 'appearance', 'at Appearance');
      const row = form.locator('.settings-form').getByText('Margin couldn’t draw the theme chosen here');
      assert.equal(await row.count(), 1);
      assert.match(await row.textContent() ?? '', /\(.+\), so it’s using Arcadia\./, 'with the reason');
      assert.equal(await form.getByRole('button', { name: 'Change Theme…' }).count(), 1, 'and the way to another');

      const patches = () => page.evaluate(() => (window as any).requests.splice(0).filter((m: any) => m.type === 'updateSettings').map((m: any) => m.payload.patch));
      await form.locator('.settings-category[data-category="brief"]').click();
      await patches();
      for (const [label, id] of [['Local Brief', 'smartLocal'], ['Morning updates', 'smartMorning'], ['App activity', 'smartApps'], ['Calendar', 'smartCalendar']]) {
        await form.getByLabel(label, { exact: true }).uncheck({ timeout: 2000 });
        assert.deepEqual(await patches(), [{ [id]: false }], label);
      }
      // All of it off from before, by the one switch this page doesn't draw: one turned on comes alone, never the others with it.
      const off = stored(true);
      Object.assign(off.settings, { smartIntelligence: false });
      await page.evaluate((state) => (window as any).send('state', { state }), off);
      const calendar = form.getByLabel('Calendar', { exact: true });
      await eventually(async () => assert.equal(await form.getByLabel('Local Brief', { exact: true }).isChecked() || await calendar.isChecked(), false));
      await calendar.check({ timeout: 2000 });
      assert.deepEqual(await patches(), [{ smartIntelligence: true, smartAsk: false, smartLocal: false, smartMorning: false, smartApps: false, smartCalendar: true }]);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
