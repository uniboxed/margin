// Exercise the app's real message receiver, theme loader, renderer and Settings
// controls. Hold the end of the slide explicitly so the test needs no timing
// threshold, even on a busy runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { smallState, W } from '../ui/fixtures.ts';
import { toStorage } from '../../extension/shared/stored.ts';
import { CONDITIONS, themePackage } from '../../scripts/build.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { checkImport } from '../../app/shared/ui/theme-import.ts';

const script = buildSync({
  entryPoints: ['app/shared/host/overlay.ts'], conditions: [CONDITIONS.safari],
  bundle: true, target: 'esnext', format: 'iife', write: false,
}).outputFiles[0].text;
const html = readFileSync(new URL('../../app/shared/host/overlay.html', import.meta.url), 'utf8').replace(/<script.*?<\/script>/g, '');
const home = themePackage(PACKAGE_THEMES[0]);
const work = themePackage('pixel');

// One older layout and one with its own strip, a nested page and a
// side-dependent style. Reuse only the required prompt and notice parts.
function imported(id: string, horizontal: boolean) {
  const layout = horizontal ? { sides: ['left', 'right'], tabStrip: 'custom', toolbar: 'compact' } : {};
  const manifest = JSON.stringify({ format: 2, id, name: id, version: '1.0.0', author: 'Test', modes: ['fullscreen'], layout });
  const html = `<div class="sample" m-attr:data-side="{{window.side}}">
    <nav m-swipe="spaces" m-drop="tabs" data-drop-axis="${horizontal ? 'x' : 'y'}">
      <m-for each="space.rows" as="t"><button m-drag="tab" m-action="tab.activate" m-arg="{{t.id}}">{{t.title}}</button></m-for>
    </nav>
    <section m-attr:data-tabs="{{window.tabPosition}}"><m-page></m-page></section>
    <m-launcher></m-launcher><m-prompt></m-prompt><m-notice></m-notice>${work.html.slice(work.html.indexOf('<template m-part="notice">'))}`;
  const css = `.sample {position:absolute;inset:0}
    nav {display:flex;flex-direction:${horizontal ? 'row' : 'column'};position:absolute;inset:0 auto auto 0}
    m-page {position:absolute;inset:${horizontal ? '60px 0 0 0' : '0 0 0 210px'}}
    m-page-toolbar {--m-toolbar-background:#218458;--m-toolbar-color:white}
    .sample[data-side=right] section[data-tabs=top] > m-page > m-page-toolbar {--m-toolbar-background:#7434ae}`;
  const pkg = { id, manifest, html, css, files: {} };
  const checked = checkImport(pkg);
  assert.deepEqual(checked.errors, []);
  assert.deepEqual(checked.removed, []);
  return pkg;
}

function stored(local: boolean) {
  const s = smallState();
  Object.assign(s.settings, {
    pageToolbar: true, sidebarPinnedOpen: true,
    toolbarPins: ['personal', 'office'].map(profile => JSON.stringify({ profile, name: profile, id: profile })),
  });
  Object.assign(s.spaces[0], { theme: home.id, profile: 'personal' });
  Object.assign(s.spaces[1], { theme: work.id, profile: 'office' });
  s.activeSpaceByWindow[W] = local ? 'work' : 'home';
  s.tabs[13].active = !local;
  Object.assign(s.tabs[21], { active: local, url: 'margin://settings', title: 'Settings' });
  return toStorage(s, ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], s.openTabsBy);
}

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`imported layouts keep their own tabs and incoming toolbar across a Space switch, ${name}`, { skip: absent(engine) }, async () => {
    const a = imported('test-column', false), b = imported('test-row', true);
    const state = (next: boolean) => {
      const s = smallState();
      Object.assign(s.settings, { pageToolbar: true, tabPosition: 'top', sidebarSides: { [b.id]: 'right' } });
      Object.assign(s.spaces[0], { theme: a.id });
      Object.assign(s.spaces[1], { theme: b.id });
      s.tabs[13].active = !next;
      s.tabs[21].active = next;
      s.activeSpaceByWindow[W] = next ? 'work' : 'home';
      return toStorage(s, ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], s.openTabsBy);
    };
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.route('**/*', r => r.abort());
      await page.setContent(html);
      await page.evaluate(hello => {
        const w = window as any;
        w.webkit = { messageHandlers: { margin: { postMessage: async (m: any) => {
          if (m.op === 'hello') return hello;
          if (m.op === 'ready') w.ready = true;
          if (m.op === 'cover') return true;
          if (m.op === 'send') return JSON.stringify({ ok: true, result: {} });
          return null;
        } } } };
      }, {
        host: 'app-window', windowId: W, profile: 'P1', browser: 'safari', mode: 'fullscreen',
        platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true } },
        state: state(false), theme: a, themes: [a, b].map(pkg => JSON.parse(pkg.manifest)),
        windows: [{ windowId: W, state: 'fullscreen', focused: true }], pageHosted: true,
        pageState: 'shown', marginPage: null, hostedFrame: [210, 40, 1070, 680],
      });
      await page.addScriptTag({ content: script });
      await page.waitForFunction(() => (window as any).ready);
      const bar = page.getByRole('toolbar', { name: 'Page toolbar' });
      const look = () => bar.evaluate(el => ({
        color: getComputedStyle(el).backgroundColor, height: el.getBoundingClientRect().height,
        label: el.querySelector('.m-tool-url')?.textContent, controls: [...el.querySelectorAll('button')].map(b => b.ariaLabel),
      }));
      assert.equal((await look()).color, 'rgb(33, 132, 88)');
      assert.equal(await page.locator('nav [m-drag=tab]').count(), 4);
      await page.evaluate(({ state, theme }) => {
        const app = (window as any).marginApp;
        app.setMotion(false);
        document.querySelector('nav')!.classList.add('m-settling');
        app.devDispatch('space.switch', 'work');
        app.receive(JSON.stringify({ type: 'state', state }));
        app.receive(JSON.stringify({ type: 'theme', theme }));
      }, { state: state(true), theme: b });
      await page.waitForFunction(() => !!document.querySelector('m-page-toolbar')?.shadowRoot, null, { timeout: 3000 });
      const during = await look();
      assert.equal(during.color, 'rgb(116, 52, 174)');
      assert.equal(during.height, 32);
      assert.equal(during.label, 'work.example');
      assert.equal(during.controls.at(-1), 'Toggle sidebar');
      assert.equal(await bar.evaluate(el => {
        const button = el.querySelector('[data-tool=sidebar]')!;
        const r = button.getBoundingClientRect();
        const app = (window as any).marginApp;
        app.receive(JSON.stringify({ type: 'hoverAt', x: r.left + r.width / 2, y: r.top + r.height / 2 }));
        const hit = button.hasAttribute('m-hover');
        app.receive(JSON.stringify({ type: 'hoverAt' }));
        return hit && !button.hasAttribute('m-hover');
      }), true, 'the pointer bridge reaches the staged toolbar');
      await page.evaluate(() => document.querySelector('nav')!.classList.remove('m-settling'));
      await page.waitForFunction(() => !(window as any).marginApp.stats().swapsPending);
      assert.deepEqual(await look(), during);
      assert.equal(await page.locator('m-tab-strip').count(), 0);
      assert.equal(await page.locator('nav [m-drag=tab]').count(), 1);
      assert.equal(await page.locator('m-page').evaluate(el => el.getBoundingClientRect().top), 60);
    } finally { await browser.close(); }
  });

  test(`Settings from a hosted site during a theme change, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent(html);
      await page.evaluate(({ state, theme, windowId }) => {
        const w = window as any;
        w.requests = [];
        w.send = (type: string, data: object) => w.marginApp.receive(JSON.stringify({ type, ...data }));
        w.webkit = { messageHandlers: { margin: { postMessage: async (m: any) => {
          if (m.op === 'hello') return {
            host: 'app-window', windowId, profile: 'P1', browser: 'safari', mode: 'fullscreen',
            platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, nestedTabs: true, sleepTabs: 'close' } },
            state, theme, windows: [{ windowId, state: 'fullscreen', focused: true }],
            pageHosted: true, pageState: 'shown', marginPage: null, hostedFrame: [260, 40, 1012, 632],
          };
          if (m.op === 'ready') w.ready = true;
          if (m.op === 'cover') return true;
          if (m.op === 'send') { w.requests.push(m); return JSON.stringify({ ok: true, result: {} }); }
          if (m.op === 'log' && m.level === 'error') throw new Error(m.text);
          return null;
        } } } };
      }, { state: stored(false), theme: home, windowId: W });
      await page.addScriptTag({ content: script });
      await page.waitForFunction(() => (window as any).ready);
      const bar = page.getByRole('toolbar', { name: 'Page toolbar' });
      const appearance = () => bar.evaluate(el => {
        const address = el.querySelector('.m-tool-url')!;
        const style = getComputedStyle(el);
        return {
          address: address.textContent, border: getComputedStyle(address).borderLeftWidth,
          height: el.getBoundingClientRect().height, color: style.color, background: style.backgroundColor,
          buttons: [...el.querySelectorAll('button')].map(b => b.getAttribute('aria-label')),
        };
      }, undefined, { timeout: 2000 });
      await page.evaluate(() => (window as any).send('toolbarTint', { tabId: 13, url: 'https://docs.example/x', color: '#182030' }));
      const website = await appearance();
      assert.equal(website.address, 'docs.example');
      assert.equal(website.background, 'rgb(24, 32, 48)');
      assert.ok(website.buttons.includes('personal') && !website.buttons.includes('office'));
      const begin = (late: boolean) => page.evaluate(({ state, theme, late }) => {
        const w = window as any;
        w.marginApp.setMotion(false);
        w.sidebar = document.querySelector('m-launcher')!.parentElement!;
        w.sidebar.classList.add('m-settling');
        w.marginApp.devDispatch('space.switch', 'work');
        const select = () => { w.send('state', { state }); w.send('theme', { theme }); };
        if (!late) select();
        w.send('marginPage', { page: 'settings' });
        w.send('pageHosted', { on: false });
        w.send('hostedFrame', { rect: null });
        w.send('pageState', { state: 'empty' });
        if (late) {
          if (document.querySelector('.settings-page')) throw new Error('Settings appeared with the outgoing theme');
          if (document.querySelector('m-page-toolbar:not([inert])')) throw new Error('Old controls stayed active while awaiting the package');
          select();
        }
      }, { state: stored(true), theme: work, late });
      const finish = async () => {
        await page.evaluate(() => (window as any).sidebar.classList.remove('m-settling'));
        await page.waitForFunction(() => !(window as any).marginApp.stats().swapsPending);
      };
      const form = page.locator('.pixel .settings-page');
      await begin(false);
      await form.waitFor({ timeout: 3000 });
      const settings = await appearance();
      assert.equal(settings.address, 'margin://settings');
      assert.equal(settings.border, '2px');
      assert.equal(settings.height, 40);
      assert.equal(await form.locator('select').first().inputValue(), work.id);
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeAfterSwipe), work.id);
      // A real edit during the slide belongs to the target, even if its
      // theme and website are superseded before the sidebar lands.
      await form.locator('select').first().selectOption('material', { timeout: 2000 });
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'setSpaceTheme').map((m: any) => m.payload)),
        [{ spaceId: 'work', theme: 'material' }]);
      await page.evaluate(({ state, theme }) => {
        const w = window as any;
        w.send('pageHosted', { on: true });
        w.send('marginPage', { page: null });
        w.send('pageState', { state: 'shown' });
        w.send('state', { state });
        w.send('theme', { theme });
      }, { state: stored(false), theme: home });
      assert.equal(await page.locator('.settings-page').count(), 0);
      await finish();
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeDrawn), home.id);
      assert.deepEqual(await appearance(), website, 'reversing the switch restores the original toolbar');

      await begin(true);
      await form.waitFor({ timeout: 3000 });
      await form.locator('[data-category="tabs"].settings-category').click({ timeout: 2000 });
      await form.locator('.settings-pane[data-category="tabs"]').waitFor({ timeout: 2000 });
      await form.evaluate(el => {
        const w = window as any;
        w.form = el;
        w.focused = el.querySelector('textarea');
        w.focused.focus();
        w.focused.value = 'draft.example';
        w.focused.setSelectionRange(2, 6);
        el.querySelector('.settings-pane')!.scrollTop = 42;
        w.scrollYBefore = el.querySelector('.settings-pane')!.scrollTop;
      });
      await finish();
      assert.deepEqual(await appearance(), settings, 'landing must not restyle or resize the Settings toolbar');
      assert.deepEqual(await page.evaluate(() => {
        const w = window as any;
        const pane = document.querySelector('.settings-pane')!;
        return {
          same: w.form === document.querySelector('.settings-page'), category: pane.getAttribute('data-category'),
          focused: document.activeElement === w.focused, scroll: w.scrollYBefore > 0 && pane.scrollTop === w.scrollYBefore,
          draft: w.focused.value, selection: [w.focused.selectionStart, w.focused.selectionEnd],
          count: document.querySelectorAll('.settings-page').length, theme: w.marginApp.stats().themeDrawn,
        };
      }), { same: true, category: 'tabs', draft: 'draft.example', selection: [2, 6], focused: true, scroll: true, count: 1, theme: work.id });
      await form.locator('textarea').fill('test.example');
      await form.locator('textarea').blur();
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'updateSettings').map((m: any) => m.payload.patch)),
        [{ neverSleepSites: ['test.example'] }], 'only the new listener saves the field, once');

      // The return to a hosted site can wait longer than the slide. Hold the
      // sidebar in its old theme and compare the live controls across handoff.
      await page.evaluate(({ state, theme }) => {
        const w = window as any;
        w.sidebar = document.querySelector('m-launcher')!.parentElement!;
        w.sidebar.classList.add('m-settling');
        w.marginApp.devDispatch('space.switch', 'home');
        w.send('state', { state });
        w.send('theme', { theme });
        w.send('pageHosted', { on: true });
        w.send('marginPage', { page: null });
        w.send('pageState', { state: 'shown' });
        w.send('hostedFrame', { rect: [260, 40, 1012, 632] });
      }, { state: stored(false), theme: home });
      await bar.locator('.m-tool-url').filter({ hasText: 'docs.example' }).waitFor({ timeout: 2000 });
      assert.equal(await page.evaluate(() => (window as any).marginApp.stats().themeDrawn), work.id);
      assert.deepEqual(await appearance(), website, 'use the destination layout, profile and cached tint during the slide');
      await page.evaluate(() => {
        const w = window as any;
        w.send('toolbarTint', { tabId: 13, url: 'https://docs.example/x', color: '#103060' });
        w.send('toolbarTint', { tabId: 21, url: 'https://work.example/', color: '#ffffff' });
      });
      const updated = await appearance();
      assert.equal(updated.background, 'rgb(16, 48, 96)', 'a late tint follows only the current website');
      assert.notEqual(updated.color, website.color, 'foreground contrast follows the new tint');
      await bar.getByRole('button', { name: 'personal' }).click({ timeout: 2000 });
      assert.deepEqual(await page.evaluate(() => (window as any).requests.filter((m: any) => m.type === 'pageTool')
        .map(({ payload: { action, id, tabId, url } }: any) => ({ action, id, tabId, url }))),
        [{ action: 'extension', id: 'personal', tabId: 13, url: 'https://docs.example/x' }]);
      await finish();
      assert.deepEqual(await appearance(), updated);
      assert.equal(await bar.count(), 1);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
