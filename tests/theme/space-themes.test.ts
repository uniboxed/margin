// A theme per space (2026-11-20, Tirth): every built-in theme's space editor says the space's theme on one button, and a
// space's menu has Change Theme…; both open the theme store for that space (docs/THEME-STORE.md; the store itself:
// theme-store.test.ts), what was typed in the editor saved first. Real engines (WebKit, Chromium), real mouse clicks on
// the theme's own button; nothing of the theme removed by the sanitizer (loadBuiltin's ok).
import { test } from 'node:test';
import { scaled } from '../support/wait.ts';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE, themeDir } from './package.ts';
import type { Harness } from './harness.ts';
import { themeGround } from '../../app/shared/ui/theme-grounds.ts';
declare const T: Harness;
const script = harnessScript();
const themes = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;

for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  for (const [id, dir] of themesInScope(themes)) {
    test(`a theme per space: ${id}'s editor and a space's menu open the theme store for it, ${engineName}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><body></body></html>');
        await page.addScriptTag({ content: script });
        assert.equal((await page.evaluate(([pkg, name]) => T.loadBuiltin(pkg, name), [themeForPage(dir), id] as const)).ok, true);
        // (Margin.app's window: each space's theme drawn, `spaceThemes`.)
        await page.evaluate(() => T.mountRuntime({ container: 'document', width: 1440, height: 900, appWindow: true, platform: { browser: 'safari', os: 'mac', features: { spaceThemes: true } } } as any));
        await page.evaluate(() => T.rtSettings({ sidebarPinnedOpen: true }));
        const sent = (type: string) => page.evaluate((t) => T.rtSent().filter(([k]) => k === t).map(([, payload]) => payload), type);
        const forSpace = () => page.evaluate(() => (window as any).__rt.runtime.themeStoreSpace());

        // The editor: the theme the space is drawn with (none of its own: the profile's, Arcadia), on one button.
        await page.evaluate(() => T.rtDispatch('space.edit', 'work'));
        // A sliding sidebar asks the app for the other space as the slide lands.
        await page.waitForFunction(() => T.rtSent().some(([name]) => name === 'setSpace'));
        assert.deepEqual((await sent('setSpace')).map(p => p.spaceId), ['work']);
        await page.evaluate(() => T.rtChange('switchSpace', 'work'));
        await page.locator('.theme-choice').waitFor({ state: 'visible', timeout: scaled(5000) });
        assert.deepEqual(await page.evaluate(() => T.rtText('.theme-choice')), ['Theme: Arcadia…']);
        await page.waitForFunction(() => { // (come to its place)
          const w = window as any, { x, y } = T.rtRect('.theme-choice')!, was = w.__at;
          w.__at = `${x} ${y}`;
          return was === w.__at;
        }, null, { polling: 60 });
        const button = (await page.evaluate(() => T.rtRect('.theme-choice')))!;
        assert.ok(button.width > 0 && button.height >= 20 && button.left >= 0 && button.right <= 1440, JSON.stringify(button));
        // A real click: what's typed there is saved, and the store asked for, for the space just brought forward.
        await page.evaluate(() => { const name = (window as any).__rt.runtime.view.input('space-name'); name.focus(); name.select(); });
        await page.keyboard.type('Deep Work');
        await page.mouse.click(button.x, button.y); // (its middle)
        assert.deepEqual((await sent('renameSpace')).map((p) => [p.spaceId, p.name]), [['work', 'Deep Work']]);
        assert.deepEqual((await sent('openMarginPage')).map((p) => p.page), ['themes']);
        assert.equal(await forSpace(), 'work');
        assert.equal(await page.evaluate(() => T.rtCount('.theme-choice')), 0, 'the editor closed');

        // A space's menu: Change Theme…, no list of them.
        await page.evaluate(() => T.rtSetUi({ menu: { kind: 'space', id: 'personal', x: 40, y: 80 } } as any));
        const labels = (await page.evaluate(() => T.rtVmFull().menu)) ?? [];
        assert.deepEqual(labels.filter((l: string) => /[Tt]heme/.test(l)), ['Edit Theme Color…', 'Change Theme…'], JSON.stringify(labels));
        await page.evaluate((n) => T.rtDispatch('menu.run', `i${n}`), labels.filter(Boolean).indexOf('Change Theme…'));
        assert.equal((await sent('openMarginPage')).length, 2);
        assert.equal(await forSpace(), 'personal');
        assert.deepEqual(await page.evaluate(() => T.rtRefused()), []);
        // Where each space's theme isn't drawn (a browser's overlay): no theme row, the editor as before, no store.
        await page.evaluate(() => T.unmountRuntime());
        await page.evaluate(() => T.mountRuntime({ staysOnScreen: true }));
        await page.evaluate(() => T.rtDispatch('space.edit', 'personal'));
        assert.deepEqual(await page.evaluate(() => [T.rtCount('.theme-choice'), T.rtCount('.swatch') > 0]), [0, true]);
        await page.evaluate(() => T.rtDispatch('themes.open'));
        assert.deepEqual((await page.evaluate(() => T.rtRefused())).map(([name]) => name), ['themes.open']);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}

// The destination's Settings waits for its own theme. When Settings is already visible, keep that page
// in place through the wait without letting the outgoing controls edit the destination.
for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`Settings in a space switched to waits for its own theme, never drawn in the theme before, ${engineName}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><body></body></html>');
      await page.addScriptTag({ content: script });
      assert.equal((await page.evaluate((pkg) => T.loadBuiltin(pkg, 'pixel'), themeForPage(themeDir('pixel')))).ok, true);
      await page.evaluate(() => {
        Object.assign(window, { __appTheme: 'pixel', __drawing: false });
        T.mountRuntime({ container: 'document', width: 1280, height: 800, appWindow: true, themeComing: true, replies: { setSpace: true }, settings: { pageToolbar: true },
          platform: { browser: 'safari', os: 'mac', features: { spaceThemes: true } } as any });
      });
      const setThemes = (themes: Record<string, string>) => page.evaluate((t) => {
        const r = (window as any).__rt;
        r.host.setState({ ...r.host.getState(), spaces: r.host.getState().spaces.map((s: any) => (t[s.id] ? { ...s, theme: t[s.id] } : s)) });
      }, themes);
      await setThemes({ personal: 'pixel', work: 'material', studio: 'pixel' });
      await page.evaluate(() => {
        const r = (window as any).__rt;
        r.host.settingsAsked = true;
        r.runtime.render();
        Object.assign(window, { originalSettings: document.querySelector('.settings-page') });
      });
      const visible = () => page.evaluate(() => {
        const el = document.querySelector('.settings-page');
        return {
          same: !!el && el === (window as any).originalSettings && !!el.getBoundingClientRect().width,
          held: !!el?.closest('[inert]'),
          address: document.querySelector('m-page-toolbar .m-tool-title')?.textContent,
        };
      });
      const live = { same: true, held: false, address: 'Settings' };
      const canFocus = () => page.evaluate(() => {
        const button = document.querySelector<HTMLButtonElement>('.settings-category[data-category="browsing"]')!;
        button.focus();
        return document.activeElement === button;
      });
      assert.deepEqual(await visible(), live);
      assert.equal(await canFocus(), true);
      const settings = () => page.evaluate(() => { const vm = (window as any).__rt.runtime.vm; return { space: vm.space.id, page: vm.launcher?.settingsPage === true, tab: vm.settingsTab != null }; });
      assert.deepEqual(await settings(), { space: 'personal', page: true, tab: true }, 'its own theme drawn');

      // (Margin.app's hole in its ground where the page card is, as it says it (`groundHoles`).)
      await page.evaluate(() => (window as any).__rt.runtime.groundHoles([{ left: 300, top: 8, width: 972, height: 784, radii: [10, 10, 10, 10] }]));
      // Asked for, before the state shows it: the page area's space already.
      const focusedWhileHeld = await page.evaluate(() => {
        const button = document.querySelector<HTMLButtonElement>('.settings-category[data-category="browsing"]')!;
        (window as any).__rt.runtime.dispatch('space.switch', 'work');
        const retained = document.activeElement === button;
        button.focus();
        return [retained, document.activeElement === button];
      });
      assert.deepEqual(focusedWhileHeld, [false, false], 'the outgoing form releases focus before the next paint');
      assert.deepEqual(await settings(), { space: 'work', page: false, tab: false }, 'Material, its own, still to come: not drawn in Pixel, no slide first');
      assert.deepEqual(await visible(), { ...live, held: true }, 'the old form stays visible and inert');
      assert.equal(await canFocus(), false, 'keyboard focus cannot enter the outgoing form');
      // Behind the old page its own theme's ground, till its space's theme comes in over both (ui/next-space.ts): the other
      // theme's there already was a flash of it round the page (2026-12-28).
      const ground = () => page.evaluate(() => {
        const rt = (window as any).__rt.runtime;
        const d = T.rtBackground();
        return { launcher: rt.vm.launcher != null, shown: d.shown, cut: (d.clip.match(/M/g) ?? []).length, colors: JSON.stringify(d.sets) };
      });
      const held = await ground();
      assert.deepEqual([held.launcher, held.shown], [false, false], 'no destination form in the outgoing theme, nor its ground');
      await page.waitForFunction(() => (window as any).__rt.runtime.vm.space.id === 'work');
      assert.deepEqual(await settings(), { space: 'work', page: false, tab: false }, 'shown: still not');
      // The app's word: Material is its theme, being drawn. Then drawn (here: no new runtime, as for a swap given up).
      await page.evaluate(() => { Object.assign(window, { __appTheme: 'material', __drawing: true }); T.rtSetUi({}); });
      assert.equal((await settings()).page, false, 'while it is drawn');
      await page.evaluate(() => T.rtFrames(3));
      assert.deepEqual(await visible(), { ...live, held: true }, 'no empty frame while waiting for the new theme');
      await page.evaluate(() => { Object.assign(window, { __drawing: false }); (window as any).__rt.runtime.render(); });
      assert.deepEqual(await visible(), live, 'if the swap is abandoned, the same form works again');
      assert.equal(await canFocus(), true);
      assert.deepEqual(await settings(), { space: 'work', page: true, tab: true }, 'no theme to come');
      const after = await ground();
      assert.equal(after.launcher, true, 'its card again');
      assert.ok(!after.shown || after.cut === 2, `the ground gone, or the card cut out again: ${JSON.stringify(after)}`);

      // A space with the theme drawn (this runtime's theme is Pixel: its space, as the app says Pixel again): as ever.
      await page.evaluate(() => { Object.assign(window, { __appTheme: 'pixel' }); (window as any).__rt.runtime.dispatch('space.switch', 'studio'); });
      assert.equal((await settings()).page, true, 'the slide in: Settings as ever');
      await page.waitForFunction(() => (window as any).__rt.runtime.vm.space.id === 'studio');
      assert.deepEqual(await settings(), { space: 'studio', page: true, tab: true }, 'the theme drawn is its own');
      // Its theme changed in place: Settings stays while the new one comes.
      await setThemes({ studio: 'material' });
      assert.deepEqual(await settings(), { space: 'studio', page: true, tab: true }, 'the space the theme is drawn for');

      // A browser regains the page before delivery of the new theme.
      await page.evaluate(() => (window as any).__rt.runtime.dispatch('space.switch', 'work'));
      assert.deepEqual(await visible(), { ...live, held: true });
      await page.evaluate(() => {
        (window as any).__rt.host.settingsAsked = false;
        T.rtPageState('shown');
      });
      assert.equal(await page.locator('.settings-page').count(), 0, 'a hosted window takes the page immediately');
      await page.evaluate(() => {
        (window as any).__rt.host.settingsAsked = true;
        T.rtPageState('empty');
      });
      assert.equal(await page.locator('.settings-page').count(), 0, 'no cold Settings page in the outgoing theme');
      // (No page there: its space's own ground fills the card meanwhile.)
      const waiting = await ground();
      assert.deepEqual([waiting.launcher, waiting.shown, waiting.cut], [false, true, 1], `a ground drawn, the layer whole, the card not cut out: ${JSON.stringify(waiting)}`);
      // (Material's own ground for that space (ui/theme-grounds.ts), its colour as the page resolves it.)
      const [color, dark] = await page.evaluate(() => {
        const work = (window as any).__rt.host.getState().spaces.find((sp: any) => sp.id === 'work');
        return [typeof work.color === 'string' ? work.color : null, matchMedia('(prefers-color-scheme: dark)').matches] as const;
      });
      const want = await page.evaluate((css) => {
        const el = document.createElement('i');
        el.style.background = css;
        document.body.append(el);
        const out = getComputedStyle(el).backgroundColor;
        el.remove();
        return out;
      }, themeGround('material', color, dark ? 'dark' : 'light')!.color);
      assert.ok(waiting.colors.includes(`"underlay":"${want}"`), `Material's ground ${want}: ${waiting.colors}`);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
