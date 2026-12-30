import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, chromium } from 'playwright';
import { Stage } from '../../scripts/theme-surfaces.ts';
import { sanitizeTemplate } from '../../app/shared/ui/sanitize.ts';
import { guide, type Piece } from '../../app/shared/ui/theme-code/piece.ts';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themeForPage } from './package.ts';

function template(id: string, part: string) {
  const tree = sanitizeTemplate(themeForPage(themeDir(id)).html).tree!;
  const description = guide(tree, '', part, '');
  return description.slice(description.indexOf('\n<') + 1);
}
const saved = (p: Piece & { wish?: string }) => ({ marginDrawing1798568701000: JSON.stringify(p) });
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`${name}: wear a made theme with a cut-paper tab, check both lights and leave no trial window`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const shape = '<svg class="ticket" viewBox="0 0 18 24" width="18" height="24" aria-hidden="true"><path fill="currentColor" d="M1 2h16v6l-5 4 5 4v6H1Z"></path></svg>';
      const html = template('blank', 'tab').replace('>', '>' + shape);
      const css = '.tab{border-radius:9px} .ticket{color:light-dark(#a83e14,#ffc892);flex-shrink:0}';
      const values = { marginGround: '#ffecd9', marginAccent: '#9e3707', ...saved({ part: 'tab', html, css }) };
      for (const mode of ['light', 'dark'] as const) {
        const stage = await Stage.open(browser, 'blank', mode, values, 'Cut Paper');
        await stage.mount();
        const { page } = stage;
        const result = await page.evaluate(() => {
          const { theme } = (window as any).__rt;
          const check = (css: string) => theme.draw({ part: 'tab', css, wish: 'Change the tabs' });
          return {
            refused: theme.refusedDrawings,
            hidden: check('.tab{height:1px;min-height:1px;max-height:1px}'),
            gone: check('.tab{display:none}'),
            noSpaces: theme.draw({ part: 'bottom', css: '.spaces{display:none}', remove: ['library.open'], wish: 'Remove that at the bottom' }),
            noLibrary: theme.draw({ part: 'bottom', css: '.archive{visibility:hidden}', remove: ['library.open'], wish: 'I don’t like that at the bottom, remove it' }),
            tinyWords: check('.tab .title{font-size:0}'),
            unreadable: check('.tab .title{background-color:#fff;color:light-dark(#000,#fff)}'),
            covered: check('.ticket{position:absolute;inset:0;width:100%;height:100%}'),
            badArgument: theme.draw({part: 'tab', html: '<button m-action="menu.open" m-arg="missing" aria-label="Menu"></button>', wish: 'Add a menu'}),
            left: document.querySelectorAll('iframe').length,
            tabs: document.querySelectorAll('.tab svg.ticket path').length,
            radius: getComputedStyle(document.querySelector('.tab')!).borderRadius,
            original: theme.outgrown({}),
          };
        });
        assert.deepEqual(result.refused, []);
        assert.ok(result.tabs >= 3);
        assert.equal(result.radius, '9px');
        assert.equal(result.original, true);
        assert.match(result.hidden.fault, /small|covered|cut off|hidden/);
        assert.match(result.gone.fault, /hidden/);
        assert.match(result.noSpaces.fault, /hidden/);
        assert.ok(result.noLibrary.value, result.noLibrary.fault);
        assert.match(result.tinyWords.fault, /too small to read/);
        assert.match(result.unreadable.fault, /dark:.*contrast/);
        assert.match(result.covered.fault, /covered/);
        assert.match(result.badArgument.fault, /argument/);
        assert.equal(result.left, 0);
        await stage.close();
      }
    } finally { await browser.close(); }
  });

  test(`${name}: move tabs to the top in a built-in and press a new sidebar button in place of Forward`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const part = 'window sidebar top rows';
      const original = template('arcadia', part);
      const tabs = '<span data-keep="tabs"></span>';
      assert.ok(original.includes(tabs));
      let html = original.replace(tabs, '').replace(/<section [^>]*m-scroll="tabs"[^>]*>/, (m) => m + tabs)
        .replace(/<button [^>]*m-action="nav.forward"[^>]*>.*?<\/button>/s, '<button class="bar-button new-one" m-action="nav.reload" aria-label="Refresh">↻</button>');
      const area = html.match(/<div class="tab-viewport">.*?<span class="tab-scroller"[^>]*><\/span>\s*<\/div>/s)![0];
      const address = '<span data-keep="address"></span>';
      html = html.replace(area, '').replace(address, area + address);
      const css = '.tab-viewport{flex: 1 1 auto;max-height:480px}.tabs-section{padding-bottom:6px}';
      const wish = 'Move tabs to the top, remove Forward and put a new Refresh button in its place';
      const before = await Stage.open(browser, 'arcadia', 'light');
      await before.mount();
      const fault = await before.page.evaluate((piece) => (window as any).__rt.theme.draw(piece).fault, {
        part, html, css: css + '.new-one{width:20px;height:20px}', remove: ['nav.forward'], wish,
      });
      assert.match(fault, /Refresh.*size.*neighbo/);
      // The tab's hover-only class made an otherwise correctly sized toolbar button blank.
      const invisible = await before.page.evaluate((piece) => (window as any).__rt.theme.draw(piece).fault, {
        part, html: html.replace('↻</button>', '<svg class="icon" viewBox="0 0 16 16"><path d="M2 2L14 14"/></svg></button>'),
        css, remove: ['nav.forward'], wish,
      });
      await before.close();
      assert.match(invisible, /Refresh.*visible icon/);
      const stage = await Stage.open(browser, 'arcadia', 'light', saved({ part, html, css, remove: ['nav.forward'], wish }));
      await stage.mount();
      const { page } = stage;
      const result = await page.evaluate(() => {
        const { theme } = (window as any).__rt;
        return { refused: theme.refusedDrawings, ahead: document.querySelector('.tabs')!.getBoundingClientRect().top < document.querySelector('.address-bar')!.getBoundingClientRect().top,
          forward: !!document.querySelector('.top [aria-label="Forward"]') };
      });
      assert.deepEqual(result, { refused: [], ahead: true, forward: false });
      await page.locator('.new-one').click();
      const actions = await page.evaluate(() => (window as any).T.rtPerformedFull());
      assert.ok(actions.some(([what]: string[]) => what === 'nav.reload'), JSON.stringify(actions));
      await stage.close();
    } finally { await browser.close(); }
  });

  test(`${name}: a design colors all round the page and gives it more room, only while the sidebar is there`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const css = '.arcadia{--ground:light-dark(rgb(255 243 224),rgb(20 30 20));--card-inset:40px;letter-spacing:1px}';
      const before = await Stage.open(browser, 'arcadia', 'light');
      await before.mount();
      const answer = await before.page.evaluate((piece) => (window as any).__rt.theme.draw(piece), { part: 'window', css, wish: 'A warm window' });
      await before.close();
      assert.ok(answer.value, answer.fault);
      assert.match(answer.seen, /^Left out of the css: letter-spacing/);
      assert.match(answer.seen, /THE PAGE \d+,\d+ \d+×\d+, painting all round it rgb\(255, 243, 224\)/);
      const stage = await Stage.open(browser, 'arcadia', 'light', saved({ part: 'window', css }));
      await stage.mount();
      const page = await stage.page.evaluate(() => {
        const e = document.querySelector('m-page')!, r = e.getBoundingClientRect();
        return { below: Math.round(innerHeight - r.bottom), round: getComputedStyle(e).boxShadow };
      });
      assert.equal(page.below, 40);
      assert.match(page.round, /rgb\(255, 243, 224\)/);
      await stage.close();
    } finally { await browser.close(); }
  });
}
