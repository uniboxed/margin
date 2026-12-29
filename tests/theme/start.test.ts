// Only made-up replies. Set Up runs in its real launcher with a stand-in for the native file picker and reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { chromium, webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themesInScope } from './package.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

const script = buildSync({ entryPoints: ['app/shared/ui/start/index.ts'], bundle: true, target: 'esnext', format: 'iife', write: false }).outputFiles[0].text;
const pictures = process.env.MARGIN_START_PICTURES;
const rows = [
  { id: 'arc', name: 'Arc', brings: 'sidebar', way: 'file' },
  { id: 'chrome', name: 'Chrome', brings: 'bookmarks', way: 'folder', profiles: true },
  { id: 'safari', name: 'Safari', brings: 'bookmarks', way: 'folder' },
];
const setup = { chosen: 'safari', access: 'off', accessName: 'System & App Protection Override', browsers: [
  { id: 'safari', name: 'Safari', extension: 'on', installed: true, sites: false },
  { id: 'chrome', name: 'Chrome', installed: true },
] };
const sources = { step: 'sources', rows, busy: false, mark: { is: 'open' }, opensIn: 'safari' };
const found = { step: 'found', from: 'arc', look: 'a', opensIn: 'safari', counts: { spaces: 4, pins: 37, favorites: 12, folders: 6, archive: 28 },
  spaces: ['Work', 'Home', 'Trips', 'Reading'].map((name, i) => ({ key: 's' + i, name, color: '#5533cc', links: i + 2 })), profiles: [], other: 0, left: { notWeb: 3 } };
const here = { ...found, step: 'here', run: 'run:1-a', found, spaces: ['home'], waits: {} };
async function open(browser: Browser, id: string, mode: 'light' | 'dark') {
  const stage = await Stage.open(browser, id, mode);
  const page = stage.page;
  await page.route('**/margin-icon.png', route => route.fulfill({ contentType: 'image/png', body: readFileSync('brand/margin-logo/png/margin-icon-256.png') }));
  await page.addScriptTag({ content: script });
  await stage.mount({ size: [1180, 850], over: 'own', features: { importing: true, firstStart: true }, settings: { sidebarPinnedOpen: false, firstStart: { is: 'open' }, browserSetup: setup } });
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
  const name = () => page.locator('[data-start] h1').innerText();
  const capture = async (file: string) => {
    if (pictures) await page.screenshot({ path: join(pictures, file + '-' + mode + '.png'), scale: 'css' });
  };
  await key('row-arc').waitFor({ timeout: 12_000 });
  return { stage, page, key, reply, name, capture };
}

for (const [engine, api] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Set Up by keyboard, import, undo, choosing a look and finishing, ${engine}`, { skip: absent(api) }, async () => {
    const browser = await api.launch({ headless: true });
    try {
      const { page, stage, key, reply, name, capture } = await open(browser, 'arcadia', 'light');
      await capture('where');
      await reply({ ...sources, busy: true, reading: 'arc' });
      await key('row-chrome').press('Enter');
      assert.equal(await page.locator('[data-start] .inside').count(), 0, 'another window already started a read');
      await reply({ step: 'stopped' });
      await key('row-arc').focus();
      const last = () => page.evaluate(() => (window as any).requests.at(-1));
      const press = (key: string) => page.keyboard.press(key);
      await press('ArrowDown');
      await press('Enter');
      assert.match(await page.locator('[data-start] .inside').innerText(), /Press Allow/);
      assert.equal((await last())[0], 'import.sources', 'the row was only opened');
      await capture('folder');
      for (const way of ['browser', 'none', 'folder']) {
        await reply({ ...sources, rows: rows.map(s => s.id === 'chrome' ? { ...s, way } : s) });
        const line = await page.locator('[data-start] .inside').innerText();
        assert.match(line, way === 'browser' ? /Add Margin/ : way === 'none' ? /Export Bookmarks/ : /Press Allow/);
        await capture('chrome-' + way);
      }
      await press('Escape');
      await press('ArrowUp');
      await press('Enter');
      assert.deepEqual(await last(), ['import.first', { from: 'arc' }]);
      await key('stop').waitFor({ timeout: 5000 });
      await capture('looking');
      await reply({ step: 'failed', from: 'arc', why: 'broken' });
      await capture('failure');
      await press('Enter');
      await reply(here);
      await page.evaluate(() => (window as any).facts({ sidebarPinnedOpen: true }));
      await key('look-arcadia').waitFor();
      await capture('here');
      await page.evaluate(() => (window as any).facts({ sidebarSide: 'right' }));
      await capture('right');
      await page.setViewportSize({ width: 640, height: 500 });
      await capture('small');
      await page.setViewportSize({ width: 1180, height: 850 });
      assert.match(await name(), /from Arc/);
      await key('choose').press('Enter');
      await capture('choose');
      await press('Escape');
      await key('look-arcadia').press('ArrowRight');
      assert.equal(await key('look-liquid-glass').getAttribute('aria-checked'), 'true');
      await press('Meta+z');
      assert.equal((await last())[0], 'import.undo');
      await reply({ step: 'undone', run: here.run, stayed: { n: 0, spaces: [] } });
      assert.equal(await name(), 'Welcome to Margin');
      await key('empty').press('Enter');
      assert.equal((await last())[0], 'start.empty');
      const started = { ...sources, mark: { is: 'open', picked: 'empty' } };
      await reply({ ...started, just: {} });
      await press('Enter');
      assert.equal((await last())[0], 'start.on');
      await reply({ ...started, just: { goneOn: true } });
      await capture('steps');
      await press('Enter');
      assert.equal((await last())[0], 'browser.fix');
      await capture('waiting');
      await page.evaluate(s => (window as any).facts({ browserSetup: s }), { ...setup, access: 'on', browsers: [{ ...setup.browsers[0], sites: true }] });
      assert.equal(await name(), 'Pages open here now');
      await capture('ready');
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
  test(`Set Up in every look, narrow and wide, ${engine}`, { skip: absent(api) }, async () => {
    const browser = await api.launch({ headless: true });
    try {
      for (const [id] of themesInScope(PACKAGE_THEMES.map(id => [id] as const))) {
        const { page, stage, reply, capture } = await open(browser, id, 'dark');
        if (id === 'arcadia') {
          await reply({ ...sources, rows: [...rows, ...['Other', 'More', 'Another'].map(name => ({ ...rows[0], id: name, name }))] });
          await capture('many');
          await page.locator('[data-start] [data-key="another"]').press('Enter');
          await capture('expanded');
        }
        await reply(here);
        for (const colorScheme of ['dark', 'light'] as const) {
          await page.emulateMedia({ colorScheme });
          await page.evaluate(mode => {
            const w = window as any;
            w.__systemDark = mode === 'dark';
            w.__rt.runtime.setUi({});
          }, colorScheme);
          await page.setViewportSize({ width: colorScheme === 'dark' ? 1180 : 524, height: 600 });
          const problems = await page.locator('[data-start] .start').evaluate(el => {
            if (el.scrollWidth > el.clientWidth + 1) return ['too wide'];
            return [...el.querySelectorAll<HTMLElement>('button,select')].filter(b => b.offsetHeight < 24 || !(b.innerText || b.getAttribute('aria-label'))).map(b => b.dataset.key);
          });
          if (pictures) await page.screenshot({ path: join(pictures, 'looks-' + id + '-' + colorScheme + '.png'), scale: 'css' });
          assert.deepEqual(problems, [], id + ' ' + colorScheme);
          assert.equal(await page.locator('[data-start] .line .acts').evaluate(el => {
            const [undo, choose] = el.querySelectorAll('button');
            return undo.offsetTop === choose.offsetTop;
          }), true, id + ' keeps Undo and Choose together');
        }
        assert.deepEqual(stage.errors, [], id);
        await stage.close();
      }
    } finally { await browser.close(); }
  });
}
