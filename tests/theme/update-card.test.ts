// The card a new version of Margin shows in the sidebar (ui/updates.ts), in every built-in theme: the restart, the "i"
// (that version's notes) and the cross (not now) can be pressed where they're drawn, look it, answer the pointer and a
// press, are reached and seen by the keyboard, and don't run into the card's words.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type BrowserType } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import type { Harness } from './harness.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';

declare const T: Harness;

const script = harnessScript(), viewport = { width: 1360, height: 870 };
const open = new Map<string, Promise<Browser>>();
const browserOf = (name: string, engine: BrowserType) => { if (!open.has(name)) open.set(name, engine.launch({ headless: true })); return open.get(name)!; };
after(async () => { for (const b of open.values()) await (await b).close(); });

// (Each in a page of its own, four at a time.)
describe('a new version’s card', { concurrency: 4 }, () => {
  for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
    for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id] as const))) {
      test(`can be used in ${id} (${name})`, { skip: absent(engine) }, async () => {
        const page = await (await browserOf(name, engine)).newPage({ viewport, reducedMotion: 'reduce' });
        try {
          await page.route('**/*', (route) => route.abort());
          await page.setContent('<!doctype html><body style="margin:0"></body>');
          await page.addScriptTag({ content: script });
          assert.equal((await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const)).ok, true);
          await page.evaluate(async ([size, theme]) => {
            T.mountRuntime({ ...size, container: 'document', closed: false, hosted: true, staysOnScreen: true, settings: { theme } });
            T.rtSetUi({ updateAvailable: true });
            await T.rtFrames(4);
          }, [viewport, id] as const);
          const card = page.locator('.release-card'), buttons = card.locator('button');
          const look = (i: number) => buttons.nth(i).evaluate((b) => [null, '::before', '::after'].map((part) => {
            const s = getComputedStyle(b, part);
            return [s.backgroundColor, s.backgroundImage, s.color, s.boxShadow, s.filter, s.outlineStyle === 'none' ? '' : s.outline, s.borderColor, s.padding].join('|');
          }).join('/'));
          // Nothing but these: how Margin gets its versions is in Settings.
          assert.deepEqual(await buttons.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? b.textContent!.trim().replace(/^Restart$/, 'Restart to Update'))), ['Restart to Update', 'What’s new in this version', 'Not now']);
          // The pointer on the card's words: that opens it, and no button is pointed at yet.
          const words = card.locator('.release-title'), open = async () => {
            await page.mouse.move(viewport.width - 200, 300);
            const at = (await card.boundingBox())!;
            await page.mouse.move(at.x + 14, at.y + at.height / 2);
            const w = (await words.boundingBox())!;
            await page.mouse.move(w.x + 14, w.y + w.height / 2);
          };
          await open();
          const [box, cross] = await page.evaluate(() => {
            const r = document.createRange(), x = document.querySelector('.release-close')!.getBoundingClientRect();
            r.selectNodeContents(document.querySelector('.release-title')!);
            return [Math.max(...[...r.getClientRects()].filter((q) => q.bottom > x.top && q.top < x.bottom).map((q) => q.right), 0), x.left];
          });
          assert.ok(box < cross, `the words end before the cross: ${box}, ${cross}`);
          await page.evaluate(() => { const w = window as any; w.asked = []; w.__rt.host.perform = (name: string, arg: any) => { if (name === 'updates') w.asked.push(arg.do); return true; }; });
          for (const [i, which] of ['restart', 'notes', 'cross'].entries()) {
            await open();
            const button = buttons.nth(i), at = (await button.boundingBox())!, rest = await look(i);
            assert.ok(at.width >= 14 && at.height >= 14, `${which}: large enough to press`);
            assert.deepEqual(await button.evaluate((b) => ({ off: (b as HTMLButtonElement).disabled, opacity: getComputedStyle(b).opacity })), { off: false, opacity: '1' }, `${which}: it looks like one that can be pressed`);
            await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
            assert.equal(await button.evaluate((b) => b.matches(':hover')), true, `${which}: nothing lies over it`);
            const over = await look(i);
            assert.notEqual(over, rest, `${which}: it answers the pointer`);
            const size = () => button.evaluate((b) => [(b as HTMLElement).offsetLeft, (b as HTMLElement).offsetTop, (b as HTMLElement).offsetWidth, (b as HTMLElement).offsetHeight]), place = await size();
            await page.mouse.down();
            assert.notEqual(await look(i), over, `${which}: it answers a press`);
            assert.deepEqual(await size(), place, `${which}: it keeps its size and place under a press`); // (WebKit lets go of one that grows)
            await page.mouse.move(viewport.width - 200, 300); // (let go of elsewhere: nothing is done)
            await page.mouse.up();
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
            // (Option-Tab goes to every control in Safari; Tab alone passes buttons by unless "Keyboard navigation" is on in System Settings.)
            await card.focus();
            for (let k = 0; k <= i; k++) await page.keyboard.press(name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
            assert.equal(await button.evaluate((b) => document.activeElement === b), true, `${which}: the keyboard gets to it`);
            assert.notEqual(await look(i), rest, `${which}: and shows where it is`);
            await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          }
          for (const i of [0, 1, 2]) { await open(); await buttons.nth(i).click(); }
          assert.deepEqual(await page.evaluate(() => (window as any).asked), ['restart', 'notes', 'hide'], 'each asks the app for its own thing');
        } finally { await page.close(); }
      });
    }
  }
});
