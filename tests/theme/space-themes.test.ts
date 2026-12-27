// A theme per space (2026-11-20, Tirth): every built-in theme's space editor offers the themes (the space's own
// chosen, a click picks one, Save sends it), and a space's menu offers them too (one run sends setSpaceTheme). Real
// engines (WebKit, Chromium), real mouse clicks on the theme's own buttons; nothing of the theme removed by the
// sanitizer (loadBuiltin's ok).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, NEO, PIXEL, GLASS, MATERIAL } from './package.ts';
import type { Harness } from './harness.ts';
import { themeGround } from '../../app/shared/ui/theme-grounds.ts';
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../../app/shared/ui/themes/packages.ts';
declare const T: Harness;
const script = harnessScript();
const themes = [['arcadia', ARCADIA], ['neubrutalism', NEO], ['pixel', PIXEL], ['liquid-glass', GLASS], ['material', MATERIAL]] as const;
const NAMES = PACKAGE_THEMES.map((id) => PACKAGE_THEME_NAMES[id as keyof typeof PACKAGE_THEME_NAMES]);
const CHECKED = (chosen: string) => PACKAGE_THEMES.map((id) => String(id === chosen));

for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  for (const [id, dir] of themesInScope(themes)) {
    test(`a theme per space: ${id}'s editor and a space's menu offer the themes, ${engineName}`, { skip: absent(engine) }, async () => {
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
        await page.evaluate(() => T.mountRuntime({ staysOnScreen: true, platform: { browser: 'safari', os: 'mac', features: { spaceThemes: true } } } as any));
        await page.evaluate(() => T.rtSettings({ sidebarPinnedOpen: true }));

        // The editor: every theme, the space's own (none: the profile's, Arcadia) chosen.
        await page.evaluate(() => T.rtDispatch('space.edit', 'work'));
        assert.deepEqual(await page.evaluate(() => T.rtText('.theme-choice')), NAMES);
        assert.deepEqual(await page.evaluate((all) => all.map((_, n) => T.rtAttr('.theme-choice', 'aria-checked', n)), NAMES), CHECKED('arcadia'));
        assert.equal(await page.evaluate(() => T.rtAttr('.theme-choices', 'aria-label')), 'Space theme');
        // Laid out inside the editor (wrapping, never past its edge).
        const box = (await page.evaluate(() => T.rtRect('.theme-choices')))!;
        const last = (await page.evaluate((n) => T.rtRect('.theme-choice', n), NAMES.length - 1))!;
        assert.ok(box.width > 0 && last.right <= box.right + 1 && last.left >= box.left - 1, `the row fits: ${JSON.stringify({ box, last })}`);
        // A real click on Pixel: picked; Save sends it with the rest.
        const pixel = (await page.evaluate(() => T.rtRect('.theme-choice', 2)))!;
        await page.mouse.click(pixel.x, pixel.y); // (its middle)
        assert.deepEqual(await page.evaluate((all) => all.map((_, n) => T.rtAttr('.theme-choice', 'aria-checked', n)), NAMES), CHECKED('pixel'));
        await page.evaluate(() => T.rtDispatch('editor.save'));
        const saved = (await page.evaluate(() => T.rtSent().filter(([k]) => k === 'renameSpace').at(-1)))!;
        assert.equal(saved[1].spaceId, 'work');
        assert.equal(saved[1].theme, 'pixel', JSON.stringify(saved));
        assert.equal(await page.evaluate(() => T.rtCount('.theme-choice')), 0, 'the editor closed');

        // A space's menu: its Theme items, the one it's drawn with checked; one run asks for it.
        await page.evaluate(() => T.rtSetUi({ menu: { kind: 'space', id: 'work', x: 40, y: 80 } } as any));
        const labels = (await page.evaluate(() => T.rtVmFull().menu)) ?? [];
        assert.deepEqual(labels.filter((l: string) => l.startsWith('Theme:')), NAMES.map((n) => `Theme: ${n}${n === 'Arcadia' ? ' ✓' : ''}`), JSON.stringify(labels));
        // (Its items: Edit Space… i0, Rename Space i1, Remove Icon i2, Edit Theme Color… i3, then the themes from i4:
        // Pixel is i6.)
        assert.equal(labels[7], 'Theme: Pixel');
        await page.evaluate(() => T.rtDispatch('menu.run', 'i6'));
        assert.deepEqual(await page.evaluate(() => T.rtSent().filter(([k]) => k === 'setSpaceTheme').at(-1)), ['setSpaceTheme', { spaceId: 'work', theme: 'pixel' }]);
        assert.deepEqual(await page.evaluate(() => T.rtRefused()), []);
        // Where each space's theme isn't drawn (a browser's overlay): no theme row, the editor as before.
        await page.evaluate(() => T.unmountRuntime());
        await page.evaluate(() => T.mountRuntime({ staysOnScreen: true }));
        await page.evaluate(() => T.rtDispatch('space.edit', 'work'));
        assert.deepEqual(await page.evaluate(() => [T.rtCount('.theme-choice'), T.rtCount('.theme-choices'), T.rtCount('.swatch') > 0]), [0, 0, true]);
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
      assert.equal((await page.evaluate((pkg) => T.loadBuiltin(pkg, 'pixel'), themeForPage(PIXEL))).ok, true);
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
      const live = { same: true, held: false, address: 'margin://settings' };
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
      // The destination ground still fills the area behind the old page.
      const ground = () => page.evaluate(() => {
        const rt = (window as any).__rt.runtime;
        const d = T.rtBackground();
        return { launcher: rt.vm.launcher != null, shown: d.shown, cut: (d.clip.match(/M/g) ?? []).length, colors: JSON.stringify(d.sets) };
      });
      const waiting = await ground();
      assert.equal(waiting.launcher, false, 'no destination form in the outgoing theme');
      assert.equal(waiting.shown, true, 'a ground drawn');
      assert.equal(waiting.cut, 1, `the layer whole, the card not cut out: ${JSON.stringify(waiting)}`);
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
      // Its theme changed in place (Settings' Theme of this space): Settings stays while the new one comes.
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
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
