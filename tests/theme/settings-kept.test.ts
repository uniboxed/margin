// Settings as it's used: what's typed in a field is saved though the page goes away under it, a list of websites says what
// wasn't one, a browser's steps are shown without choosing it, and in a small window each theme's settings still fit:
// nothing goes sideways, no place's name and no choice is cut, the search covers none of the places. In WebKit alone,
// drawn as the sheets are (scripts/theme-surfaces.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { eventually } from '../support/wait.ts';
import type { Harness } from './harness.ts';
declare const T: Harness;

const BROWSERS = { chosen: 'safari', access: 'accessibility', browsers: [
  { id: 'safari', name: 'Safari', short: 'Safari', installed: true },
  { id: 'chrome', name: 'Google Chrome', short: 'Chrome', installed: true, running: true, outside: true, linked: false, extension: 'off', profiles: 0, hostFile: 'missing' },
  { id: 'edge', name: 'Microsoft Edge', short: 'Edge', installed: false },
] };
const settings = (category: string, size?: [number, number]) => ({ library: { full: true }, settings: { browserSetup: BROWSERS }, over: 'own', size, ui: { settingsPage: true, settingsCategory: category } }) as Parameters<Stage['mount']>[0];

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('Settings: what\'s typed is kept, websites that aren\'t one are said, another browser\'s steps shown', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    const stage = await Stage.open(browser, 'arcadia', 'light');
    const { page } = stage;
    const patches = () => page.evaluate(() => T.rtSent().filter(([k]) => k === 'updateSettings').map(([, p]) => p.patch));
    const web = page.getByRole('combobox', { name: 'Open web pages in' });
    const privateWindows = page.getByRole('combobox', { name: 'Open private windows in' });
    const row = (words: string) => page.locator('.setting').filter({ hasText: words });
    try {
      await t.test('typed, and the page gone without the field left: saved', async () => {
        await stage.mount(settings('tabs'));
        await row('Never unload these sites').locator('textarea').fill('mail.example.com');
        assert.deepEqual(await patches(), []);
        await page.evaluate(() => T.rtSetUi({ settingsPage: false } as never));
        await eventually(async () => assert.deepEqual((await patches()).at(-1), { neverSleepSites: ['mail.example.com'] }));
        assert.equal((await patches()).length, 1);
      });
      await t.test('typed, and another place in Settings, or its window\'s page, taken over: saved', async () => {
        await stage.mount(settings('tabs'));
        await row('Never unload these sites').locator('textarea').fill('a.example.com b.example.com');
        await page.evaluate(() => T.rtSetUi({ settingsCategory: 'keyboard' } as never));
        await eventually(async () => assert.deepEqual((await patches()).at(-1), { neverSleepSites: ['a.example.com', 'b.example.com'] }));
        await stage.mount(settings('tabs'));
        await row('Never unload these sites').locator('textarea').fill('c.example.com');
        const sent = await page.evaluate(() => { const { runtime, host } = (window as any).__rt; runtime.destroy(); return host.sent.filter((s: any) => s.type === 'updateSettings').map((s: any) => s.payload.patch); });
        assert.deepEqual(sent, [{ neverSleepSites: ['c.example.com'] }]);
      });
      await t.test('left with something that isn\'t a website: said, the rest kept', async () => {
        await stage.mount(settings('tabs'));
        const field = row('Never unload these sites');
        await field.locator('textarea').fill('mail.example.com, tomorrow');
        await field.locator('textarea').blur();
        assert.deepEqual((await patches()).at(-1), { neverSleepSites: ['mail.example.com'] });
        assert.match((await field.textContent())!, /Left out “tomorrow”: that isn’t a website’s address/);
      });
      await t.test('a browser\'s steps, the one pages open in left as it is; one not here can\'t be chosen', async () => {
        await stage.mount(settings('browser'));
        const form = page.locator('.settings-form');
        assert.deepEqual(await web.locator('option').evaluateAll((all) => all.map((o) => [(o as HTMLOptionElement).value, (o as HTMLOptionElement).disabled])), [['safari', false], ['chrome', false], ['edge', true]]);
        assert.deepEqual(await privateWindows.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value)), ['same', 'safari']);
        assert.deepEqual(await form.locator('.group-label').allTextContents(), ['Other browsers']);
        await form.getByRole('button', { name: /^Show the Steps?$/ }).click();
        assert.equal((await form.locator('.group-label').allTextContents())[0], 'To use Google Chrome');
        assert.deepEqual([await web.inputValue(), await patches()], ['safari', []]);
        // Chosen: what's left is said, never that it's done.
        await web.selectOption('chrome');
        assert.equal((await patches()).length, 1);
        assert.match((await row('Open web pages in').textContent())!, /Google Chrome needs .+ first, below\./);
        assert.ok(!/Done:/.test((await form.textContent())!));
      });
      await t.test('Show the Steps from a search opens Browsers with all steps, including ones the search would hide', async () => {
        await stage.mount(settings('appearance'));
        const search = page.locator('[m-input="settings-search"]');
        await search.fill('steps');
        await page.getByRole('button', { name: 'Show the Steps' }).click();
        assert.equal(await search.inputValue(), '');
        assert.equal(await page.locator('.settings-pane').getAttribute('data-category'), 'browser');
        assert.match((await page.locator('.settings-form').textContent())!, /To use Google Chrome/);
        assert.deepEqual([await web.inputValue(), await privateWindows.inputValue()], ['safari', 'same']);
        assert.deepEqual(await patches(), []);
      });
      await t.test('choosing a browser in a search also shows what it still needs', async () => {
        await stage.mount(settings('appearance'));
        const search = page.locator('[m-input="settings-search"]');
        await search.fill('Open web pages in');
        await web.selectOption('chrome');
        assert.equal(await search.inputValue(), '');
        assert.match((await page.locator('.settings-form').textContent())!, /To use Google Chrome/);
        assert.equal((await patches()).length, 1);
      });
      assert.deepEqual(stage.errors, []);
    } finally { await stage.close(); await browser.close(); }
  });

  test('Settings in a small window, in every theme: nothing sideways, no place and no choice cut, the search over no place', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))) {
        await t.test(id, async () => {
          const stage = await Stage.open(browser, id, 'light');
          try {
            const wrong: string[] = [];
            for (const size of [[640, 420], [760, 520], [900, 620]] as [number, number][]) {
              await stage.mount(settings('appearance', size));
              for (const category of ['appearance', 'tabs', 'keyboard', 'browser', 'apps']) {
                await stage.page.evaluate((c) => T.rtSetUi({ settingsCategory: c } as never), category);
                await stage.still(2);
                const found = await stage.page.evaluate(misfits);
                wrong.push(...found.map((w) => `${size.join('×')} ${category}: ${w}`));
              }
            }
            assert.deepEqual(wrong, []);
          } finally { await stage.close(); }
        });
      }
    } finally { await browser.close(); }
  });
}

/** What of the settings page shown doesn't fit it. */
function misfits(): string[] {
  const out: string[] = [], page = document.querySelector<HTMLElement>('.settings-page')!;
  const seen = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.clipPath !== 'inset(50%)'; };
  const list = (page.querySelector('.settings-categories') ?? page.querySelector('.settings-nav')) as HTMLElement;
  // (Two themes' places are a strip that goes sideways by its nature: `list` itself.)
  for (const e of [page, ...page.querySelectorAll<HTMLElement>('*')]) {
    if (e !== list && /auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && !/INPUT|TEXTAREA|SELECT/.test(e.tagName)) out.push(`${e.className} goes sideways`);
  }
  for (const e of page.querySelectorAll('.category-label')) if (seen(e) && e.scrollWidth > e.clientWidth + 1) out.push(`“${e.textContent}” is cut`);
  for (const e of page.querySelectorAll<HTMLElement>('.setting:not(.info) .words')) if (seen(e) && e.offsetWidth < 80) out.push(`${e.offsetWidth} px for “${e.textContent!.trim().slice(0, 24)}”`);
  const ink = document.createElement('canvas').getContext('2d')!;
  for (const e of page.querySelectorAll('select')) {
    const s = getComputedStyle(e), words = e.selectedOptions[0]?.textContent ?? '';
    ink.font = s.font;
    if (ink.measureText(words).width > e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1) out.push(`the choice “${words}” is cut`);
  }
  // (What of a place is seen: the list goes by under its own edge.)
  const search = [...page.querySelectorAll('.settings-search')].find(seen)?.getBoundingClientRect(), clip = list.getBoundingClientRect(), clips = getComputedStyle(list).overflow !== 'visible';
  for (const e of search ? page.querySelectorAll('.settings-category') : []) {
    const r = e.getBoundingClientRect(), [left, top, right, bottom] = clips ? [Math.max(r.left, clip.left), Math.max(r.top, clip.top), Math.min(r.right, clip.right), Math.min(r.bottom, clip.bottom)] : [r.left, r.top, r.right, r.bottom];
    if (seen(e) && bottom > top && right > left && bottom > search!.top + 2 && top < search!.bottom - 2 && right > search!.left + 2 && left < search!.right - 2) out.push(`the search lies over “${e.textContent!.trim()}”`);
  }
  return out;
}
