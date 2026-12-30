// The small things a press or Escape does (app/shared/ui/panel-root.ts dismissBeside, behaviors/hints.ts, folder-card.ts,
// ends.ts), in Arcadia: a panel goes only with a press begun and let go beside it; a button's label doesn't come back over what
// it did until the pointer has left it; Escape closes a folder's card wherever the keys are, and the Library's filter before
// the Library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { Stage, SURFACES } from '../../scripts/theme-surfaces.ts';
import { elapse, scaled } from '../support/wait.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
const HINT = 550; // hints.ts
const still = (page: Page) => page.evaluate(() => T.rtFrames(2));

for (const [name, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test(`a panel goes with a press beside it, not with words marked out past its edge, in ${name}`, { skip: absent(engine) }, async () => {
    const panel = buildSync({ entryPoints: ['app/shared/ui/panel-root.ts'], bundle: true, write: false, format: 'iife', globalName: 'Panel' }).outputFiles[0].text;
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
      await page.setContent('<!doctype html><style>dialog{border:0;padding:0;inset:0;width:100%;height:100%;max-width:none;max-height:none}main{position:absolute;left:200px;top:100px;width:200px;height:200px}input{width:100%}</style><dialog><main><input value="Some words"></main></dialog>');
      await page.addScriptTag({ content: panel });
      await page.evaluate(() => {
        const w = window as any, dialog = document.querySelector('dialog')!;
        w.gone = 0;
        w.Panel.dismissBeside(dialog, () => { w.gone++; });
        dialog.showModal();
      });
      const drag = async (from: [number, number], to: [number, number]) => {
        await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 3 }); await page.mouse.up();
        return page.evaluate(() => (window as any).gone);
      };
      assert.equal(await drag([300, 110], [100, 110]), 0, 'words marked past its edge');
      assert.equal(await drag([100, 110], [300, 200]), 0, 'begun beside it, let go in it');
      assert.equal(await drag([300, 200], [300, 200]), 0, 'a press in it');
      assert.equal(await drag([100, 110], [100, 112]), 1, 'a press beside it');
    } finally { await browser.close(); }
  });

  test(`labels and Escape in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    const stage = await Stage.open(browser, 'arcadia', 'light'), { page } = stage;
    const hints = () => page.locator('m-tool-hint').count();
    const ui = (read: string): Promise<boolean> => page.evaluate((read) => { const u = (window as any).__rt.runtime.ui; return read === 'card' ? !!u.folderCard : read === 'filter' ? !!u.library?.filtering : !!u.library?.open; }, read);
    try {
      await stage.mount({ library: { full: true, archive: true } });
      const at = await stage.at('library.open');
      const rest = async () => { await page.mouse.move(at[0] - 2, at[1]); await page.mouse.move(...at); };
      await rest();
      await page.waitForFunction(() => !!document.querySelector('m-tool-hint'), null, { timeout: scaled(4000) });
      // Pressed: its label goes, and stays away with the pointer still on it. Left and back: there again.
      await page.mouse.down();
      assert.equal(await hints(), 0, 'gone at the press');
      await page.mouse.move(700, 798);
      await page.mouse.up();
      await page.mouse.move(702, 798);
      await rest();
      await page.waitForFunction(() => !!document.querySelector('m-tool-hint'), null, { timeout: scaled(4000) });
      const add = await stage.at('menu.open', 'add');
      await page.mouse.click(...add);
      await page.mouse.click(...add);
      await still(page);
      await page.mouse.move(add[0] + 1, add[1]);
      await elapse(HINT + 150, 'the pointer still on the button just pressed: no label');
      assert.equal(await hints(), 0, 'not over what it did');

      // A folder's card, the keys elsewhere.
      const folder = await stage.at('folder', 'type');
      await page.mouse.move(folder[0] - 1, folder[1]);
      await page.mouse.move(...folder);
      await page.waitForFunction(() => !!(window as any).__rt.runtime.ui.folderCard, null, { timeout: scaled(4000) });
      await page.keyboard.press('Escape');
      assert.equal(await ui('card'), false, 'Escape closes the card');

      // The Library's filter, then the Library.
      await stage.mount({ library: { full: true, archive: true }, ui: { library: { open: true, section: 'archive', filtering: true } } });
      await still(page);
      await page.evaluate(() => (document.querySelector('[m-input^="library"]') as HTMLElement | null)?.focus());
      await page.keyboard.press('Escape');
      assert.deepEqual([await ui('filter'), await ui('library')], [false, true], 'the filter first');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !(window as any).__rt.runtime.ui.library?.open, null, { timeout: scaled(4000) });
      assert.deepEqual(stage.errors, []);
    } finally { await stage.close(); await browser.close(); }
  });

  test(`a panel opened takes the keys to its field, with no ring round the window, in ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    const stage = await Stage.open(browser, 'arcadia', 'light'), { page } = stage;
    const keys = () => page.evaluate(() => {
      let el = document.activeElement as HTMLElement | null;
      for (const root of (window as any).__roots as Set<ShadowRoot>) if (root.host.isConnected && root.activeElement) el = root.activeElement as HTMLElement;
      const s = el && getComputedStyle(el);
      return { tag: el?.localName, type: el?.getAttribute('type') ?? el?.getAttribute('placeholder'), ring: !!s && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 };
    });
    try {
      for (const id of ['boost-gallery', 'easel', 'easel-list']) {
        await SURFACES.find((s) => s.id === id)!.draw(stage);
        await still(page);
        const now = await keys();
        if (id === 'boost-gallery') assert.equal(now.tag, 'input', `${id}: ${JSON.stringify(now)}`);
        assert.ok(now.tag !== 'dialog' || !now.ring, `${id}: ${JSON.stringify(now)}`);
      }
      assert.deepEqual(stage.errors, []);
    } finally { await stage.close(); await browser.close(); }
  });
}
