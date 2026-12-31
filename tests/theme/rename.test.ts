// A name edited in place stays as it was (behaviors/rename.ts, ui/render.ts): Arc's, seen in a picture of a tab being
// renamed. Every built-in theme and the theme kit's example, for the space's name, a tab, a pin, a folder, and a
// favorite's or a split's part where the theme shows its name: with the pointer over it and while it's edited the text
// starts at the same point in the same letters, nothing beside it moves, and no box, line or colour comes round it.
// The proof is a picture: with nothing selected and the caret hidden, the sidebar being edited is the sidebar that
// isn't, to the pixel; and with the name marked its marking is plain to see. On the left in light, on the right in dark.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import type { Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { EXAMPLE_THEME, harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = themesInScope([...PACKAGE_THEMES, EXAMPLE_THEME], (t) => t);
const script = harnessScript();
const LONG = 'A page whose title is far longer than any row in the sidebar has room for';
type Kind = 'space' | 'tab' | 'pin' | 'folder' | 'favorite';

/** Where the name looked at stands and how it's drawn. */
const seen = (page: Page) => page.evaluate(() => {
  const el = document.querySelector('[data-seen]') as HTMLElement;
  const range = document.createRange(); range.selectNodeContents(el);
  const text = range.getClientRects()[0], cs = getComputedStyle(el);
  const tenth = (v: number) => Math.round(v * 10) / 10;
  return {
    text: { left: tenth(text.left), middle: tenth((text.top + text.bottom) / 2) },
    letters: [cs.fontFamily, cs.fontSize, cs.fontWeight, cs.letterSpacing, cs.textTransform, cs.color].join(' | '),
    around: [cs.backgroundColor, cs.backgroundImage, cs.boxShadow, cs.borderTopWidth, cs.borderBottomWidth, cs.outlineStyle === 'none' || cs.outlineWidth === '0px' ? 'no line' : `${cs.outlineWidth} ${cs.outlineStyle}`].join(' | '),
  };
});
/** The first name of its kind that's drawn, marked to be looked at. */
const look = (page: Page, kind: Kind, within = '') => page.evaluate(([kind, within]) => {
  document.querySelector('[data-seen]')?.removeAttribute('data-seen');
  const el = [...document.querySelectorAll(`${within} [m-rename=${kind}]`)].find((e) => e.getClientRects().length && e.getBoundingClientRect().width > 4);
  el?.setAttribute('data-seen', '');
  el?.scrollIntoView({ block: 'nearest' }); // (all of it: a press doesn't move the list, and half a row shows half its marking)
  return !!el;
}, [kind, within] as const);

/** Linux's Chromium draws with no graphics card, and draws a round corner or an icon's edge a shade another way each time (38 of
 *  255 at most, all over the sidebar): only more than that counts there, but in the name's own box, exact everywhere. */
const SHADE = process.platform === 'linux' ? 40 : 6;
/** How much of a name's box its marking has to change, at least. Linux's own letters stand taller in it, and cover more of it
 *  (0.599 seen there). */
const MARKED = process.platform === 'linux' ? 0.55 : 0.6;
type Box = { x: number, y: number, width: number, height: number };
/** How many points of two pictures differ by more than `over` of 255 (an engine rounds a colour by one or two), in all of
 *  them or in `box`. */
const differs = (page: Page, a: Buffer, b: Buffer, over = 6, box: Box | null = null) => a.equals(b) ? 0 : page.evaluate(async ([over, box, ...urls]) => {
  const [one, two] = await Promise.all(urls.map(async (url) => {
    const img = new Image(); img.src = url; await img.decode();
    const ctx = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return (box ? ctx.getImageData(box.x, box.y, box.width, box.height) : ctx.getImageData(0, 0, img.width, img.height)).data;
  }));
  let points = 0;
  for (let i = 0; i < one.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(one[i + c] - two[i + c]))) > over) points++;
  return points;
}, [over, box, `data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`] as [number, Box | null, string, string]);

for (const [name, engine] of ENGINES) test(`a name edited in place stays where it is, in its own letters, with nothing round it, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());
  for (const id of THEMES) await t.test(id, async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(scaled(5000));
    try {
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(themeDir(id)), id] as const);
      const off: unknown[] = [];
      const same = (what: unknown[], was: unknown, is: unknown) => { if (JSON.stringify(was) !== JSON.stringify(is)) off.push([...what, was, is]); };
      const settled = async () => { await page.evaluate(() => T.rtFrames(2)); await page.waitForFunction(() => T.rtRowsStill()); await page.evaluate(() => T.rtFrames(1)); };
      // (The caret, the list's scroll knob and the × and ••• that go while a name's edited are left out of the pictures.)
      // (Vercel's space name is the first crumb of the bar over the page, beside the sidebar: all of the window then. Its rows' names
      // stand in a box with the page's address: the × is beside that.)
      const picture = (left: boolean, kind: Kind) => page.screenshot({ clip: id === 'vercel' && kind === 'space' ? { x: 0, y: 0, width: 1280, height: 900 } : { x: left ? 0 : 980, y: 0, width: 300, height: 900 }, caret: 'hide', animations: 'disabled',
        style: '[data-seen] ~ *, [data-seen] ~ * *, .title-more, .title-chevron' + (id === 'vercel' ? ', :is(.tab, .pin):has([data-seen]) > .icon' : '') + ' { visibility: hidden !important; } .tab-scroller::before { display: none !important; }' });
      /** One name: at rest, under the pointer, edited, and left again. */
      const check = async (what: string, kind: Kind, left: boolean, within = '') => {
        await page.mouse.move(700, 700);
        await settled();
        if (!await look(page, kind, within)) { if (kind !== 'favorite') off.push([what, 'no name']); return; }
        const title = page.locator('[data-seen]'), spot = { position: { x: 5, y: 6 } };
        const folds = () => page.evaluate(() => T.rtSent().filter(([type]) => type === 'setFolderOpen').length), told = await folds();
        await title.click(spot); // (a tab: in front; a folder: opened or closed, once no second press came; the double-click leaves it so)
        if (kind === 'folder') await page.waitForFunction((n) => T.rtSent().filter(([type]) => type === 'setFolderOpen').length > n, told);
        await page.mouse.move(700, 700);
        await settled();
        const rest = await seen(page);
        await title.hover(spot);
        await settled();
        const before = await seen(page), was = await picture(left, kind);
        same([what, 'under the pointer'], rest.text, before.text);
        await title.dblclick(spot);
        await settled();
        const during = await seen(page);
        const [editing, focused, marked] = await title.evaluate((e) => [e.classList.contains('m-renaming'), document.activeElement === e, getSelection()!.toString()]);
        if (!editing || !focused) { off.push([what, 'not edited', editing, focused]); return; }
        same([what, 'the whole name marked'], (await title.evaluate((e) => e.textContent!)).toLowerCase(), marked.toLowerCase()); // (Metro's are small letters)
        same([what, 'text'], before.text.left, during.text.left);
        if (Math.abs(before.text.middle - during.text.middle) > 0.5) off.push([what, 'text, up or down', before.text.middle, during.text.middle]); // (a line box of whole points)
        for (const part of ['letters', 'around'] as const) same([what, part], before[part], during[part]);
        const cut = await title.evaluate((e) => e.scrollWidth > e.clientWidth);
        const marking = await picture(left, kind);
        await page.evaluate(() => getSelection()!.collapseToStart());
        await settled();
        const is = await picture(left, kind);
        // (A name cut off ends in "…" until it's edited: only one that fits is the same picture.)
        const own = await title.evaluate((e, x) => { const r = e.getBoundingClientRect(); return { x: Math.floor(r.left) - x, y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) }; }, left || (id === 'vercel' && kind === 'space') ? 0 : 980);
        const other = cut ? 0 : Math.max(await differs(page, was, is, SHADE), await differs(page, was, is, 6, own));
        if (other > 8) off.push([what, 'the picture', other]); // (a round corner's edge may be rounded another way; a name moved by one makes hundreds)
        const box = await title.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].reduce((sum, b) => sum + Math.min(b.width, e.clientWidth) * Math.min(b.height, e.clientHeight), 0); });
        const plain = await differs(page, marking, is, 12) / box;
        if (plain < MARKED) off.push([what, 'its marking hardly shows', plain]);
        await page.keyboard.press('Escape');
        await settled();
        const after = await seen(page);
        same([what, 'put back'], before.text, after.text);
        same([what, 'shown from its start'], 0, await title.evaluate((e) => e.scrollLeft));
      };
      for (const side of ['left', 'right'] as const) {
        await page.emulateMedia({ colorScheme: side === 'left' ? 'light' : 'dark', reducedMotion: 'reduce' });
        await page.evaluate(([side, long]) => {
          T.mountRuntime({ container: 'document', closed: false, width: 1280, height: 900, settings: { sidebarSide: side, sidebarPinnedOpen: true, sharedSidebarWidth: 260 } as any });
          T.rtTodayIds(3).forEach((id, i) => T.rtApply('retitle', id, i === 1 ? long : `Page ${i}`));
        }, [side, LONG] as const);
        await settled();
        const left = side === 'left';
        for (const kind of ['space', 'tab', 'pin', 'folder', 'favorite'] as const) await check(`${side} ${kind}`, kind, left);
        // A split's part, where the theme shows its parts' names.
        await page.evaluate(() => { const [front, ...split] = T.rtTodayIds(3); T.rtSplit(split as number[], { front: front as number }); });
        await settled();
        if (await look(page, 'tab', '[data-split-id]')) await check(`${side} a split's part`, 'tab', left, '[data-split-id]');
        await page.evaluate(() => T.rtNoSplit());
        // With the space's pins folded, the arrow at its name to stay: the name where it was.
        const arrow = page.locator('.title-chevron:visible');
        if (await look(page, 'space')) await page.locator('[data-seen]').hover();
        await settled();
        if (await arrow.count()) { // (Ubuntu's header has no room for it in the narrowest list on the right.)
          const open = await seen(page);
          await arrow.click();
          await settled();
          const folded = await seen(page);
          await page.mouse.move(700, 700);
          await settled();
          same([side, 'the pins folded'], [open.text, open.text], [folded.text, (await seen(page)).text]);
          await page.locator('[data-seen]').hover();
          await arrow.click();
          await settled();
        }
        // A title longer than its row, marked whole; left as it was, nothing's saved (it isn't cut to a name's length).
        const long = page.locator('[m-rename=tab]:visible', { hasText: LONG }).first();
        await long.click();
        await page.evaluate(() => T.rtSentClear());
        await long.dblclick();
        await settled();
        same([side, 'a long title, edited'], [LONG, LONG.length, 0, 'clip'], await long.evaluate((e) => [e.textContent, getSelection()!.toString().length, e.scrollLeft, getComputedStyle(e).textOverflow]));
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        await settled();
        same([side, 'a long title, left as it was'], [[], LONG, 0], [(await page.evaluate(() => T.rtSent())).filter(([type]) => /title|name/i.test(type)), ...await long.evaluate((e) => [e.textContent, e.scrollLeft])]);
        // Everything taken out: its row stays as it is.
        for (const kind of ['space', 'tab', 'folder'] as const) {
          assert.ok(await look(page, kind), `${side}: a ${kind}'s name to empty`);
          const title = page.locator('[data-seen]');
          await title.evaluate((e) => e.scrollIntoView({ block: 'center' }));
          const own = await title.evaluateHandle((e) => { let row = e.parentElement!; while (row.getBoundingClientRect().width < 150) row = row.parentElement!; return row; });
          // (A space's name in a line with other things may be as wide as its words, as Transit Map's sign on the right: its height and place down the page stay.)
          const row = () => own.evaluate((row, space) => { const r = row.getBoundingClientRect(); return (space ? [r.top, r.height] : [r.left, r.top, r.width, r.height]).map(Math.round); }, kind === 'space');
          await title.dblclick({ position: { x: 5, y: 6 } });
          await settled();
          const full = await row();
          await page.keyboard.press('Backspace');
          await settled();
          same([side, kind, 'emptied'], ['', true], await title.evaluate((e) => [e.textContent!.trim(), document.activeElement === e]));
          same([side, kind, 'emptied: its row'], full, await row());
          await page.keyboard.press('Escape');
          await settled();
        }
      }
      assert.deepEqual(off, []);
    } finally { await page.close(); }
  });
});
