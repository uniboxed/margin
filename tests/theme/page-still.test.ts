// What a picture of a page can't show, as the page says it (extension/content/page-still.ts), in a real browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { buildSync } from 'esbuild';
import { absent, enginesInScope } from './engines.ts';

const code = buildSync({ entryPoints: ['extension/content/page-still.ts'], bundle: true, write: false, format: 'iife', globalName: 'ps' }).outputFiles[0].text;
const bar = (style: string, more = '') => `<style>body{margin:0;height:3000px}nav{position:fixed;left:0;right:0;height:44px;${style}}${more}</style><nav>bar</nav><p>text`;
const CASES: [string, string, boolean][] = [
  ['a plain bar', bar('top:0;background:#fff'), false],
  ['a glass bar at the top', bar('top:0;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)'), true],
  ['a glass bar at the foot', bar('bottom:0;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)'), true],
  ['its glass a part of it', bar('top:0', 'nav::before{content:"";position:absolute;inset:0;backdrop-filter:blur(9px);-webkit-backdrop-filter:blur(9px)}'), true],
  ['glass further down', '<style>body{height:3000px}div{position:absolute;top:2000px;width:100%;height:99px;backdrop-filter:blur(9px)}</style><div></div>', false],
];

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('a page says what its picture lacks, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
      for (const [what, html, glass] of CASES) {
        await page.setContent(html);
        assert.deepEqual(await page.evaluate(code + ';ps.stillLimits()'), { glass, locked: false }, what);
      }
      // A film with keys, in view or not (keys themselves can't be had here).
      await page.setContent('<style>body{margin:0}</style><video style="width:300px;height:200px"></video><div style="height:4000px"></div>');
      const says = (keys: boolean, y: number) => page.evaluate(`${code};for (const name of ['mediaKeys', 'webkitKeys']) Object.defineProperty(document.querySelector('video'), name, { value: ${keys ? '{}' : 'null'}, configurable: true });
        scrollTo(0, ${y}); ps.stillLimits().locked`);
      assert.deepEqual([await says(false, 0), await says(true, 0), await says(true, 2000)], [false, true, false]);
    } finally { await browser.close(); }
  });
}
