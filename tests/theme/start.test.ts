// Only made-up replies. Set Up runs in its real launcher with a stand-in for the native file picker and reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { chromium, webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { readOwn, type OwnView } from './own-page.ts';
import { themesInScope } from './package.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

const script = buildSync({ entryPoints: ['app/shared/ui/start/index.ts'], bundle: true, target: 'esnext', format: 'iife', write: false }).outputFiles[0].text;
const pictures = process.env.MARGIN_START_PICTURES;
const rows = [
  { id: 'arc', name: 'Arc', brings: 'sidebar', way: 'file', icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' },
  { id: 'chrome', name: 'Chrome', brings: 'bookmarks', way: 'folder', profiles: true },
  { id: 'safari', name: 'Safari', brings: 'bookmarks', way: 'folder' },
];
const setup = { chosen: 'safari', access: 'off', accessName: 'System & App Protection Override', browsers: [
  { id: 'safari', name: 'Safari', extension: 'on', installed: true, sites: false },
  { id: 'chrome', name: 'Chrome', installed: true },
] };
const others = [{ id: 'one', name: 'First Other' }, { id: 'two', name: 'Second Other' }];
const sources = { step: 'sources', rows, others, busy: false, mark: { is: 'open' }, opensIn: 'safari' };
const found = { step: 'found', from: 'arc', look: 'a', opensIn: 'safari', counts: { spaces: 4, pins: 37, favorites: 12, folders: 6, archive: 28 },
  spaces: ['Work', 'Home', 'Trips', 'Reading'].map((name, i) => ({ key: 's' + i, name, color: '#5533cc', links: i + 2 })), profiles: [], other: 0, left: { notWeb: 3 } };
const here = { ...found, step: 'here', run: 'run:1-a', found, spaces: ['home'], waits: {} };
async function open(browser: Browser, id: string, mode: 'light' | 'dark', reducedMotion: 'reduce' | 'no-preference' = 'no-preference') {
  const stage = await Stage.open(browser, id, mode);
  const page = stage.page;
  await page.emulateMedia({ reducedMotion });
  await page.route('**/margin-icon.png', route => route.fulfill({ contentType: 'image/png', body: readFileSync('brand/margin-logo/png/margin-icon-256.png') }));
  await page.addScriptTag({ content: script });
  await stage.mount({ size: [1180, 850], over: 'own', features: { importing: true, firstStart: true, ask: true, defaultBrowser: true, quickWindows: true }, settings: { defaultBrowser: false, sidebarPinnedOpen: false, firstStart: { is: 'open' }, browserSetup: setup } });
  await page.evaluate(({ sources, setup }) => {
    const w = window as any, { host, runtime, mock } = w.__rt;
    w.requests = [];
    w.showImport = () => { runtime.dispatch('import.open', undefined, 'behavior'); };
    w.facts = (facts: any) => {
      const settings = { ...mock.state.settings, ...facts };
      mock.state = { ...mock.state, settings };
      host.setState(mock.state);
    };
    Object.assign(host, { startScript: async () => w.marginStart, startAsked: true, onImport(take: any) { w.reply = take; },
      perform(name: string, arg: any) {
        w.requests.push([name, arg]);
        if (name === 'import.sources' && !w.initial) { w.initial = true; w.reply(sources); }
        return true;
      } });
    w.facts({ firstStart: sources.mark, browserSetup: setup, sidebarPinnedOpen: false });
    runtime.setUi({});
  }, { sources, setup });
  const key = (k: string) => page.locator(`[data-start] [data-key="${k}"]`);
  const reply = (msg: object) => page.evaluate(m => (window as any).reply(m), msg);
  const name = () => page.locator('[data-start] .stage h1').innerText();
  const capture = async (file: string) => {
    if (pictures) await page.screenshot({ path: join(pictures, file + '-' + mode + '.png'), scale: 'css' });
  };
  const active = () => page.evaluate(() => document.querySelector('[data-start]')!.shadowRoot!.activeElement?.getAttribute('data-key'));
  await key('begin').waitFor({ timeout: 12_000 });
  return { stage, page, key, reply, name, capture, active };
}

for (const [engine, api] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Set Up by keyboard, import, undo, choosing a look and finishing, ${engine}`, { skip: absent(api) }, async () => {
    const browser = await api.launch({ headless: true });
    try {
      const { page, stage, key, reply, name, capture, active } = await open(browser, 'arcadia', 'light');
      const last = () => page.evaluate(() => (window as any).requests.at(-1));
      const press = (key: string) => page.keyboard.press(key);
      const sheet = () => page.locator('[data-start] .stage .sheet').innerText();
      assert.equal(await name(), 'Welcome to Margin');
      await capture('hello');
      await press('Enter');
      await key('row-arc').waitFor();
      assert.equal(await name(), 'Where are your tabs now?');
      assert.equal(await active(), 'row-arc', 'through the opening, onto the first browser');
      await capture('where');
      const tiles = page.locator('[data-start] .stage .tile');
      assert.deepEqual(await tiles.evaluateAll(all => all.map(t => t.querySelector('bdi')!.textContent)), ['Arc', 'Chrome', 'Safari', 'Any other']);
      assert.equal(await key('row-arc').locator('img.icon').count(), 1, 'a browser has its own icon');
      assert.equal(await key('row-chrome').locator('.icon').innerText(), 'C', 'and its letter where the Mac has none');
      // (Another window's read, and a press before it's told: nothing is opened over it.)
      const asked = await page.evaluate(sources => {
        const w = window as any, before = w.requests.length;
        w.reply({ ...sources, busy: true, reading: 'arc' });
        document.querySelector('[data-start]')!.shadowRoot!.querySelector<HTMLElement>('[data-key="row-chrome"]')!.click();
        return w.requests.length - before;
      }, sources);
      assert.equal(asked, 0, 'another window already started a read');
      await page.locator('[data-start] .stage h1', { hasText: 'Looking in Arc…' }).waitFor();
      await reply({ step: 'stopped' });
      assert.equal(await active(), 'row-arc');
      await press('ArrowRight');
      await press('Enter');
      assert.equal(await name(), 'Bring your bookmarks from Chrome');
      assert.match(await sheet(), /Press Allow/);
      assert.equal((await last())[0], 'import.sources', 'the tile was only opened');
      await capture('folder');
      for (const way of ['browser', 'none', 'folder']) {
        await reply({ ...sources, rows: rows.map(s => s.id === 'chrome' ? { ...s, way } : s) });
        const line = await sheet();
        assert.match(line, way === 'browser' ? /Add Margin/ : way === 'none' ? /Export Bookmarks/ : /Press Allow/);
        await capture('chrome-' + way);
      }
      await press('Escape');
      assert.equal(await active(), 'row-chrome', 'back where it was opened');
      // (A bookmarks file: told where it comes from before a window asks for it.)
      await key('row-file').press('Enter');
      assert.equal(await name(), 'Use a bookmarks file');
      assert.match(await sheet(), /Export Bookmarks[^]*First Other, Second Other and any other browser/);
      await capture('file');
      await press('Enter');
      assert.deepEqual(await last(), ['import.pick', { from: 'file', first: true, file: true }]);
      await reply({ step: 'stopped' });
      await press('Escape');
      assert.equal(await active(), 'row-file');
      await key('row-chrome').focus();
      await press('ArrowLeft');
      await press('Enter');
      assert.deepEqual(await last(), ['import.first', { from: 'arc' }]);
      await key('stop').waitFor({ timeout: 5000 });
      await capture('looking');
      await reply({ step: 'failed', from: 'arc', why: 'broken' });
      await capture('failure');
      await press('Enter');
      await reply(here);
      await page.evaluate(() => (window as any).facts({ sidebarPinnedOpen: true }));
      await key('continue').waitFor();
      await capture('here');
      await page.evaluate(() => (window as any).facts({ sidebarSide: 'right' }));
      await capture('right');
      await page.setViewportSize({ width: 640, height: 500 });
      await capture('small');
      await page.setViewportSize({ width: 1180, height: 850 });
      assert.match(await name(), /from Arc/);
      assert.match((await page.locator('[data-start] .stage .tally').innerText()).replace(/\s+/g, ' '), /4 spaces 37 pinned tabs 6 folders 12 favorites 28 open tabs/);
      await key('choose').press('Enter');
      await capture('choose');
      await press('Escape');
      assert.equal(await active(), 'choose');
      await key('continue').press('Enter');
      assert.equal(await name(), 'Pick a look');
      assert.equal(await page.locator('[data-start] .stage .look').count(), PACKAGE_THEMES.length, 'every look');
      await capture('looks');
      await key('look-arcadia').press('ArrowRight');
      assert.equal(await key('look-liquid-glass').getAttribute('aria-checked'), 'true');
      await key('back').press('Enter');
      await press('Meta+z');
      assert.equal((await last())[0], 'import.undo');
      await reply({ step: 'undone', run: here.run, stayed: { n: 0, spaces: [] } });
      assert.equal(await name(), 'Where are your tabs now?', 'the welcome was read already');
      assert.match(await sheet(), /Taken out\./);
      await key('back').press('Enter');
      assert.equal(await name(), 'Welcome to Margin');
      await key('begin').press('Enter');
      await key('empty').press('Enter');
      assert.equal((await last())[0], 'start.empty');
      const started = { ...sources, mark: { is: 'open', picked: 'empty' } };
      await reply({ ...started, just: {} });
      assert.equal(await name(), 'Pick a look');
      await press('Enter');
      assert.equal((await last())[0], 'start.on');
      // (The page that's left stays under the next until it's covered, out of reach, and is gone then.)
      await reply({ ...started, just: { goneOn: true } });
      assert.deepEqual(await page.evaluate(() => {
        const root = document.querySelector('[data-start]')!.shadowRoot!, under = root.querySelector<HTMLElement>('.under')!;
        return [under.querySelector('h1')?.textContent, under.inert, under.querySelectorAll('[data-key]').length, root.querySelectorAll('.stage .sheet').length];
      }), ['Pick a look', true, 0, 1]);
      await page.waitForFunction(() => !document.querySelector('[data-start]')!.shadowRoot!.querySelector('.under')!.childElementCount);
      await capture('steps');
      await press('Enter');
      assert.equal((await last())[0], 'browser.fix');
      await capture('waiting');
      // What isn't needed for pages comes after what is, on the same page: one press each, or none.
      const safari = (more: object) => page.evaluate(s => (window as any).facts({ browserSetup: s }), { ...setup, access: 'on', browsers: [{ ...setup.browsers[0], sites: true, ...more }] });
      await safari({ compact: false, newTabs: false });
      assert.equal(await name(), 'Pages open here now');
      assert.equal((await last())[0], 'start.ready', 'pages wait for none of it');
      await capture('extras');
      await press('Enter');
      assert.deepEqual(await last(), ['browser.fix', { browser: 'safari', action: 'compact' }]);
      assert.match(await sheet(), /Setting it in Safari/);
      await safari({ compact: false, newTabs: false, stage: 'byHand' });
      assert.match(await sheet(), /open Tabs and choose Compact/);
      await safari({ compact: true, newTabs: false });
      assert.match(await sheet(), /One more thing/);
      await capture('extras-second');
      await key('pass').press('Enter');
      assert.equal(await name(), 'You’re all set');
      assert.match(await page.locator('[data-start] .stage .caps').innerText(), /Open a page or an app/);
      await capture('ready');
      // Margin as the default browser: asked in a row of its own, never in the way of Start Browsing.
      const option = () => page.locator('[data-start] .stage .option', { hasText: 'Open links from other apps' }).innerText();
      const patches = () => page.evaluate(() => (window as any).T.rtSent().filter(([key]: string[]) => key === 'updateSettings').map(([, arg]: any[]) => arg.patch).filter((p: any) => 'defaultBrowserAsked' in p));
      assert.match(await option(), /small window first\. macOS asks you to confirm\./);
      assert.equal(await active(), 'title', 'the row waits: nothing of it is chosen for the person');
      assert.deepEqual(await patches(), []);
      await key('links').press('Enter');
      assert.deepEqual(await patches(), [{ defaultBrowser: true, defaultBrowserAsked: true }]);
      await page.evaluate(() => (window as any).facts({ defaultBrowserPending: true }));
      assert.match(await option(), /Waiting for your answer to macOS/);
      assert.equal(await key('links').count(), 0);
      await page.evaluate(() => (window as any).facts({ defaultBrowserPending: undefined }));
      assert.match(await option(), /Use Margin/, 'macOS was told no: asked for again only by the person');
      await page.evaluate(() => (window as any).facts({ defaultBrowser: true }));
      assert.match(await option(), /They do now\./);
      await capture('links');
      await page.evaluate(() => (window as any).facts({ defaultBrowser: false }));
      await page.evaluate(() => (window as any).showImport());
      await reply({ ...sources, mark: { is: 'done' }, just: undefined });
      await key('row-arc').press('Enter');
      assert.equal((await last())[0], 'import.look');
      await reply(found);
      await capture('preview');
      await key('bring').press('Enter');
      assert.equal((await last())[0], 'import.run');
      await reply({ ...here, found });
      await capture('brought');
      await page.evaluate(() => (window as any).showImport());
      await key('row-arc').press('Enter');
      await reply({ ...found, since: { run: here.run, at: 1798550000000, counts: here.counts }, counts: { pins: 5, folders: 1 }, removed: 4 });
      await capture('again');
      await key('take-out').press('Enter');
      await capture('take-out');
      await key('keep').press('Enter');
      assert.equal((await last())[0], 'import.look', 'an old import needs a confirmation');
      await page.evaluate(s => {
        const w = window as any;
        w.facts({ browserSetup: { ...s, browsers: [{ ...s.browsers[0], sites: true }] } });
        w.__rt.host.startAsked = false;
        w.T.rtPageState('failed', 'Safari', 'com.apple.Safari', null, false, 'protection');
      }, setup);
      const step = page.locator('[data-start=steps] [data-key=fix]');
      await step.waitFor();
      await capture('blocked');
      await step.press('Enter');
      await capture('permission');
      await page.evaluate(s => (window as any).facts({ browserSetup: { ...s, access: 'on', browsers: [{ ...s.browsers[0], sites: true }] } }), setup);
      assert.equal((await last())[0], 'failed.retry');
      const opened = await page.evaluate(() => {
        const w = window as any;
        w.facts({ firstStart: { is: 'done' } });
        w.T.rtSentClear();
        w.__rt.runtime.dispatch('setup.open', undefined, 'behavior');
        return w.T.rtSent().filter(([key]: string[]) => key === 'openLauncher' || key === 'openMarginPage');
      });
      assert.equal(opened.length, 1);
      assert.equal(opened[0][0], 'openLauncher');
      assert.equal(opened[0][1].settings, true);
      assert.deepEqual(stage.errors, []);
    } finally { await browser.close(); }
  });
  test(`Set Up in every look, narrow and wide, light and dark, every word readable, ${engine}`, { skip: absent(api) }, async () => {
    const browser = await api.launch({ headless: true });
    try {
      const left = themesInScope(PACKAGE_THEMES.map(id => [id] as const)).map(([id]) => id);
      const wrong: string[] = [];
      const every = async (id: string) => {
        const { page, stage, key, reply, active } = await open(browser, id, 'dark', 'reduce');
        const facts = (facts: object) => page.evaluate(f => (window as any).facts(f), facts);
        async function check(what: string) {
          for (const colorScheme of ['dark', 'light'] as const) {
            await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
            await page.setViewportSize({ width: colorScheme === 'dark' ? 1180 : 524, height: colorScheme === 'dark' ? 760 : 600 });
            await page.evaluate(mode => {
              const w = window as any;
              w.__systemDark = mode === 'dark';
              w.__rt.runtime.setUi({});
              return w.T.rtFrames(2);
            }, colorScheme);
            const problems = await page.locator('[data-start] .start').evaluate(el => {
              const bad: string[] = [], r = el.getBoundingClientRect();
              if (el.scrollWidth > el.clientWidth + 1) bad.push('too wide');
              for (const b of el.querySelectorAll<HTMLElement>('button,select')) if (b.offsetHeight < 24 || !(b.innerText || b.getAttribute('aria-label'))) bad.push('button ' + b.dataset.key);
              // (The words themselves: a theme's ring round its main button may stand outside it.)
              for (const t of el.querySelectorAll<HTMLElement>('h1,.tile bdi,.tile small,.cap span,.look span,.button')) {
                const words = document.createRange(), at = t.getBoundingClientRect();
                words.selectNodeContents(t);
                const is = words.getBoundingClientRect();
                if (is.left < at.left - 1 || is.right > at.right + 1) bad.push('cut: ' + t.innerText);
              }
              const sheet = el.querySelector('.sheet')?.getBoundingClientRect(), dots = el.querySelector('.dots')?.getBoundingClientRect();
              if (sheet && (sheet.left < r.left - 1 || sheet.right > r.right + 1 || sheet.top < r.top - 1 || sheet.bottom > r.bottom + 1)) bad.push('its window leaves the page');
              // (The place in Set Up stands at the bar's end, in every bar.)
              if (sheet && dots?.width && (dots.right > sheet.right || dots.left < sheet.left + sheet.width / 2 || dots.bottom > sheet.top + 70)) bad.push('the dots are off the bar');
              return bad;
            });
            const read = await readOwn(what as OwnView, page.locator('[data-start] .stage :is(.sheet,.hello)') as any);
            wrong.push(...[...problems, ...read.poor].map(p => `${id} ${colorScheme} ${what}: ${p}`));
            if (pictures) await page.screenshot({ path: join(pictures, `looks-${id}-${what}-${colorScheme}.png`), scale: 'css' });
          }
        }
        await check('hello');
        await key('begin').click();
        assert.equal(await active(), 'row-arc', 'no way through with less motion: it is simply there');
        await reply({ ...sources, rows: [...rows, ...['Other', 'More', 'Another', 'A longer browser name'].map(name => ({ ...rows[1], id: name, name }))] });
        await check('where');
        await key('row-file').click();
        await check('file');
        await key('back').click();
        await key('row-chrome').click();
        await check('folder');
        await reply({ step: 'failed', from: 'chrome', why: 'blocked' });
        await check('failed');
        await reply(here);
        await facts({ sidebarPinnedOpen: true });
        await check('here');
        assert.equal(await page.locator('[data-start] .foot .acts').first().evaluate(el => {
          const [undo, choose] = el.querySelectorAll('button');
          return undo.offsetTop === choose.offsetTop;
        }), true, id + ' keeps Undo and Choose together');
        await key('choose').click();
        await check('choose');
        await key('cancel').click();
        await key('continue').click();
        await check('looks');
        await reply({ ...sources, mark: { is: 'open', picked: 'arc' }, just: { goneOn: true } });
        await check('steps');
        // (Another browser's step at its longest: the Chrome Web Store's, for one that went quiet.)
        await facts({ browserSetup: { ...setup, chosen: 'edge', browsers: [...setup.browsers, { id: 'edge', name: 'Microsoft Edge', short: 'Edge', installed: true, state: 'silent', extension: 'missing', linked: false, way: 'store',
          press: 'Press Get, then Add extension. If Edge asks about other stores first, allow them.' }] } });
        assert.equal(await key('fix').first().textContent(), 'Open Chrome Web Store', id);
        await check('store');
        await facts({ browserSetup: { ...setup, access: 'on', browsers: [{ ...setup.browsers[0], sites: true, compact: false, newTabs: false }] } });
        await check('extras');
        await key('step-newTabs').click();
        await check('extras-second');
        await facts({ browserSetup: { ...setup, access: 'on', browsers: [{ ...setup.browsers[0], sites: true, compact: true, newTabs: true }] } });
        await check('ready');
        assert.deepEqual(stage.errors, [], id);
        await stage.close();
      };
      // (Two at once: each its own page.)
      const one = async () => { for (let id = left.shift(); id; id = left.shift()) await every(id); };
      await Promise.all([one(), one()]);
      assert.deepEqual(wrong, []);
    } finally { await browser.close(); }
  });
}
