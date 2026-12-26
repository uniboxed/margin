// What a page says of its picture (extension/content/page-still.ts), in a real browser: its glass, and its films, held
// where they were as Safari's toolbar takes some of the page's height.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { buildSync } from 'esbuild';
import { absent, enginesInScope } from './engines.ts';
import type { PageStill } from '../../extension/content/page-still.ts';

const code = buildSync({ entryPoints: ['extension/content/page-still.ts'], bundle: true, write: false, format: 'iife', globalName: 'ps' }).outputFiles[0].text;
const blur = (px: number, more = '') => `backdrop-filter:blur(${px}px)${more};-webkit-backdrop-filter:blur(${px}px)${more};`;
const bar = (style: string, more = '', on = 'bar') => `<style>body{margin:0;height:3000px}nav{position:fixed;left:0;right:0;height:44px;${style}}${more}</style><nav>${on}</nav><p>text`;
const near = (a: number[], b: number[], by = 1) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= by);

for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('a page tells its glass, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
      const says = async (html: string) => { await page.setContent(html); return page.evaluate(code + ';ps.pageStill()') as Promise<PageStill>; };
      for (const [what, html] of [['a plain bar', bar('top:0;background:#fff')], ['one as good as solid', bar(`top:0;background:rgba(255,255,255,.98);${blur(9)}`)],
        ['glass further down', `<style>body{height:3000px}div{position:absolute;top:2000px;width:100%;height:99px;${blur(9)}}</style><div></div>`]]) {
        const s = await says(html);
        assert.deepEqual([s.glass, s.sharp, s.films, s.width], [[], false, [], 1200], what);
      }
      // Its place, its blur, and what lies on it.
      const top = await says(bar(`top:0;background:rgba(255,255,255,.6);${blur(20, ' saturate(180%)')}border-bottom:1px solid #ccc`, 'a{position:absolute;left:300px;top:8px;width:80px;height:28px;background:rgba(0,0,0,.1)}b{position:absolute;left:500px;top:8px;width:80px;height:28px;border-radius:50%;background:#000}nav{color:#123456}',
        'bar<a></a><b>x</b><svg width="40" height="40" style="position:absolute;left:690px;top:2px"><path fill="#fedcba" d="M10 8h20v20h-20z"/></svg><i style="position:absolute;width:1px;height:1px;overflow:hidden">for a reader</i><img width="20" height="20" style="position:absolute;left:800px;top:10px">'));
      assert.equal(top.sharp, false);
      assert.equal(top.glass.length, 1);
      const [g] = top.glass;
      assert.ok(near(g.at, [0, 0, 1200, 45]) && g.blur === 20 && g.saturate === 1.8 && g.brightness === 1, JSON.stringify(g));
      assert.ok(g.parts.length === 1 && near(g.parts[0], [300, 8, 80, 28, 0]), 'a see-through button of its own');
      assert.ok(g.words.length === 2 && g.words.some((w) => near(w, [700, 10, 20, 20, 0xfe, 0xdc, 0xba])) && g.words.some((w) => near(w.slice(4), [0x12, 0x34, 0x56])), 'a word, a drawn sign: ' + JSON.stringify(g.words));
      assert.ok(g.solid.length === 3 && [[0, 44, 1200, 1, 0], [500, 8, 80, 28, 14], [800, 10, 20, 20, 0]].every((b) => g.solid.some((s) => near(s, b))), 'its line, a solid button, a picture');
      // The same page says so each time, on a clock that says otherwise.
      const pages = await page.evaluate(code + `;(() => { const one = ps.pageStill().page; let at = 1000; Object.defineProperty(performance, 'timeOrigin', { configurable: true, get: () => at++ }); const more = [ps.pageStill(true).page, ps.pageStill(true).page]; delete performance.timeOrigin; return [one, ...more]; })()`) as string[];
      assert.equal(new Set(pages).size, 1, pages.join());
      // A part of its element, and a sheet of its own under what lies on it.
      const part = await says(bar('top:0', `nav::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:9px;${blur(9)}}`));
      assert.ok(part.glass.length === 1 && near(part.glass[0].at, [0, 0, 1200, 44]) && part.glass[0].round === 9 && part.glass[0].words.length === 1, JSON.stringify(part));
      const sheet = await says(bar('bottom:0', `i{position:absolute;inset:0;${blur(9)}}span{position:relative}`, '<i></i><span>word</span>'));
      assert.ok(sheet.glass.length === 1 && near(sheet.glass[0].at, [0, 856, 1200, 44]) && sheet.glass[0].words.length === 1, JSON.stringify(sheet));
      // A small one, between the points looked at first; none with something else over it, or hidden.
      const small = (more = '') => says(`<body style="margin:0"><div style="position:fixed;left:310px;top:200px;width:60px;height:30px;border-radius:50%;${blur(9)}${more}"></div>`);
      const dot = (await small()).glass;
      assert.ok(dot.length === 1 && near(dot[0].at, [310, 200, 60, 30]) && dot[0].round === 15, JSON.stringify(dot));
      assert.deepEqual((await small('visibility:hidden')).glass, []);
      assert.deepEqual((await says(`<body style="margin:0"><div style="position:fixed;left:310px;top:200px;width:60px;height:30px;${blur(9)}"></div><p style="position:fixed;inset:0;background:#fff">over it`)).glass, []);
      // What can't be told so: the picture as it is, faded in.
      for (const [what, more] of [['a gradient', 'background:linear-gradient(red,transparent);'], ['a mask', '-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent);'], ['see-through as a whole', 'opacity:.5;']]) {
        const s = await says(bar(`top:0;${more}${blur(9)}`));
        assert.deepEqual([s.sharp, s.glass], [true, []], what);
      }
      const hue = await says(bar('top:0;backdrop-filter:blur(9px) hue-rotate(90deg);-webkit-backdrop-filter:blur(9px) hue-rotate(90deg)'));
      assert.deepEqual([hue.sharp, hue.glass], [true, []], 'a filter not known');
    } finally { await browser.close(); }
  });

  test('a page holds its films where they were, in ' + name, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
      // (Playing, 16 × 9, as the page's script reads it.)
      const open = async (html: string, more = '') => {
        await page.setViewportSize({ width: 1000, height: 800 });
        await page.setContent(html);
        await page.evaluate(`{ for (const v of document.querySelectorAll('video')) for (const [k, x] of Object.entries({ paused: false, ended: false, readyState: 4, videoWidth: 1600, videoHeight: 900${more} })) Object.defineProperty(v, k, { value: x, configurable: true }); }`);
        return page.evaluate(`${code};window.ps = ps;ps.pageStill()`) as Promise<PageStill>;
      };
      const lend = async (p: Page, bar: number) => { await p.setViewportSize({ width: 1000, height: 800 - bar }); await p.waitForTimeout(120); return p.evaluate('ps.pageStill(true)') as Promise<PageStill>; };
      const where = (sel: string) => page.evaluate(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`) as Promise<number[]>;
      const HTML: [string, string, number[]][] = [
        ['in the page', '<body style="margin:0;height:3000px"><video style="position:absolute;left:100px;top:200px;width:480px;height:270px;object-fit:contain"></video>', [100, 200, 480, 270]],
        ['in the middle of the window', '<body style="margin:0"><div style="height:100vh;display:flex;align-items:center"><video style="width:640px;height:360px"></video></div>', [0, 220, 640, 360]],
        ['at its foot, held by its player', '<body style="margin:0"><div id="p" style="position:fixed;right:0;bottom:0;width:320px;height:180px;overflow:hidden"><video style="width:320px;height:180px"></video><b style="position:absolute;left:9px;top:9px">x</b></div>', [680, 620, 320, 180]],
        ['as large as the window, bars beside it', '<body style="margin:0"><video style="position:fixed;inset:0;width:100%;height:100%;object-fit:contain"></video>', [0, 118.75, 1000, 562.5]],
      ];
      for (const [what, html, at] of HTML) {
        const first = await open(html), before = await where('video');
        assert.ok(first.films.length === 1 && near(first.films[0].at, at), `${what}: ${JSON.stringify(first.films)}`);
        for (const bar of [52, 90]) {
          const s = await lend(page, bar);
          assert.ok(s.films.length === 1 && near(s.films[0].at, at), `${what}: where it was on the screen, ${bar} points of toolbar: ${JSON.stringify(s.films)}`);
        }
        assert.equal(await page.evaluate(`document.querySelector('video').getAttribute('style') + (document.querySelector('#p')?.getAttribute('style') ?? '')`), html.match(/<video style="([^"]*)"/)![1] + (/id="p" style="([^"]*)"/.exec(html)?.[1] ?? ''), `${what}: nothing written in the page`);
        const back = await lend(page, 0);
        assert.ok(near(back.films[0].at, at) && near(await where('video'), before), `${what}: as before once the toolbar's gone`);
      }
      // (The words over it went with it.)
      assert.ok((await open(HTML[2][1])).films.length === 1);
      const word = await where('b');
      await lend(page, 52);
      assert.ok(near(await where('b'), [word[0], word[1] - 52, word[2], word[3]]));
      // The app gone: nothing left of it after 2 s.
      await page.waitForTimeout(2300);
      assert.ok(near(await where('video'), [680, 800 - 52 - 180, 320, 180]), 'let go by itself');
      // Part of it above the page now: seen as far as the page is.
      await open('<body style="margin:0;height:3000px"><video style="position:absolute;left:0;top:10px;width:480px;height:270px"></video>');
      assert.ok(near((await lend(page, 52)).films[0].at, [0, 52, 480, 228]));
      // None: paused, something else over it. A protected one is one all the same: its picture is black.
      const one = HTML[0][1], over = one + '<div style="position:fixed;inset:0;background:#0008"></div>';
      assert.deepEqual((await open(one, ', paused: true')).films, []);
      assert.deepEqual((await open(over)).films, []);
      assert.equal((await open(over, ', paused: true, mediaKeys: {}')).films.length, 1);
      const frame = await open('<body style="margin:0"><iframe allow="autoplay; encrypted-media" style="border:0;width:480px;height:270px"></iframe>');
      assert.deepEqual(frame.films.map((f) => f.maybe), [true], 'a frame that may hold one: said so');
    } finally { await browser.close(); }
  });
}
