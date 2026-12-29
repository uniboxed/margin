// A space edited, made and deleted, and its icon and a folder's picked, as a person does it, in Arcadia (Create a Space,
// Margin's question) and in the kit's example theme (neither), in WebKit and Chromium. What the icons are:
// tests/icon-picker.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import type { Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { ARCADIA, EXAMPLE, harnessScript, themeForPage } from './package.ts';
import { SPACE_COLORS } from '../../app/shared/ui/behaviors/menu-items.ts';
import type { Harness, HarnessRt } from './harness.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const script = harnessScript();
const FEATURES = { spaceThemes: true, profileNames: { names: { safari: { 's-a': 'Personal', 's-b': 'Office' } }, fallback: { safari: 's-a' } } };

/** A theme's window, the icon picker's closed root opened for the test. */
async function mounted(page: Page, dir: string, id: string, replies: Record<string, unknown> = {}) {
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
  await page.addScriptTag({ content: script });
  assert.equal((await page.evaluate(([p, i]) => T.loadBuiltin(p, i), [themeForPage(dir), id] as const)).ok, true);
  await page.evaluate(([features, answers]) => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, this.localName === 'margin-icon-picker' ? { ...init, mode: 'open' } : init); };
    T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, mode: 'windowed', appWindow: true, settings: { sidebarPinnedOpen: true }, replies: answers, platform: { browser: 'safari', os: 'mac', app: true, features } } as any);
  }, [FEATURES, replies] as const);
  await page.waitForFunction(() => T.rtLayouts().length > 0);
  await page.evaluate(() => T.rtSentClear());
}

for (const [engineName, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test(`spaces edited, made and deleted, and icons picked, ${engineName}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(scaled(5000));
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const ev = <A, R>(fn: (a: A) => R, a?: A) => page.evaluate(fn as any, a) as Promise<Awaited<R>>;
      const sent = (...types: string[]) => ev((want) => T.rtSent().filter(([k]) => want.includes(k)), types) as Promise<[string, any][]>;
      const clear = () => ev(() => T.rtSentClear());
      const run = (name: string, arg?: unknown) => ev(([n, a]) => T.rtDispatch(n as string, a), [name, arg] as const);
      const picker = page.locator('margin-icon-picker');
      const icon = page.locator('[m-input="space-emoji"]');
      const spaces = () => ev(() => (__rt.mock.state.spaces as { id: string, name: string, emoji: string, color: string }[]).map((s) => ({ ...s })));

      await mounted(page, ARCADIA, 'arcadia');

      await t.test('the icon\'s field: a press opens the picker under it, in the window, the keys in its search; another press closes it', async () => {
        await run('space.edit', 'personal');
        await icon.click();
        const box = (await picker.locator('.panel').boundingBox())!, under = (await icon.boundingBox())!;
        assert.ok(box.y >= under.y + under.height && box.x >= 0 && box.y + box.height <= 700, JSON.stringify([box, under]));
        assert.equal(await picker.getByRole('combobox').evaluate((e) => (e.getRootNode() as ShadowRoot).activeElement === e), true);
        assert.deepEqual((await ev(() => T.rtPanel())).rect?.map(Math.round), [box.x, box.y, box.width, box.height].map(Math.round), 'the app is told where it takes the pointer');
        assert.deepEqual([await icon.getAttribute('aria-haspopup'), await icon.getAttribute('aria-expanded')], ['dialog', 'true']);
        await icon.click();
        assert.equal(await picker.count(), 0);
      });

      await t.test('an icon found by a word and taken with the keys goes in the field, and is saved with the space', async () => {
        await icon.focus();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.type('palm tree');
        await page.keyboard.press('Enter');
        assert.deepEqual([await picker.count(), await icon.inputValue(), (await ev(() => T.rtFocus()))?.input], [0, '🌴', 'space-emoji']);
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent('renameSpace')).map(([, p]) => [p.spaceId, p.emoji]), [['personal', '🌴']]);
        await clear();
      });

      await t.test('the arrow keys go as the icons lie, from group to group; Escape clears what\'s typed, then closes; only the picker', async () => {
        await run('space.edit', 'personal');
        await icon.click();
        const on = () => picker.locator('.icon.on').getAttribute('aria-label');
        const lie = await picker.locator('section').evaluateAll((all) => all.map((s) => [...s.querySelectorAll('.icon')].map((i) => i.getAttribute('aria-label'))));
        for (const [key, want] of [['ArrowDown', lie[0][0]], ['ArrowRight', lie[0][1]], ['ArrowDown', lie[0][9]], ['ArrowDown', lie[0][17]], ['ArrowDown', lie[1][1]], ['ArrowUp', lie[0][17]], ['ArrowLeft', lie[0][16]]] as const) {
          await page.keyboard.press(key);
          assert.equal(await on(), want, key);
        }
        await page.keyboard.type('zzzz');
        assert.match((await picker.locator('.say').textContent())!, /^No icon for “zzzz”/);
        await page.keyboard.press('Escape');
        assert.equal(await picker.locator('section').count(), lie.length, 'every group again');
        await picker.getByRole('button', { name: 'Flags' }).click();
        assert.equal(await picker.getByRole('button', { name: 'Flags' }).getAttribute('aria-pressed'), 'true');
        assert.equal(await picker.getByRole('option', { name: 'Afghanistan' }).evaluate((e) => { const l = e.closest('.list')!.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top >= l.top && r.bottom <= l.bottom; }), true, 'the group in sight');
        await page.keyboard.press('Escape');
        assert.deepEqual([await picker.count(), await page.locator('.editor').count()], [0, 1]);
      });

      await t.test('typed in the field itself: one whole character, in place of the one there', async () => {
        await icon.focus();
        await page.keyboard.insertText('👨‍👩‍👧‍👦');
        assert.equal(await icon.inputValue(), '👨‍👩‍👧‍👦');
        await page.keyboard.press('End');
        await page.keyboard.insertText('🚀');
        assert.equal(await icon.inputValue(), '🚀');
        await icon.click();
        await picker.getByRole('combobox').fill('🏴󠁧󠁢󠁥󠁮󠁧󠁿');
        assert.deepEqual([await picker.count(), await icon.inputValue()], [0, '🏴󠁧󠁢󠁥󠁮󠁧󠁿'], 'an emoji pasted in the search: taken at once');
        await icon.click();
        await picker.getByRole('combobox').fill('Q');
        await page.keyboard.press('Enter');
        assert.equal(await icon.inputValue(), 'Q', 'a letter');
        await run('editor.cancel');
      });

      await t.test('"Change Icon…" in a space\'s menu and a folder\'s: saved as it\'s picked; No Icon', async () => {
        await clear();
        const before = (await spaces())[1];
        await run('space.icon', 'work');
        await picker.getByRole('option', { name: 'Launch', exact: true }).click();
        await run('space.icon', 'work');
        await picker.getByRole('button', { name: 'No Icon' }).click();
        assert.deepEqual((await sent('renameSpace')).map(([, p]) => [p.spaceId, p.name, p.color, p.emoji]), [['work', before.name, before.color, '🚀'], ['work', before.name, before.color, null]]);
        await run('folder.icon', 'personal-f0');
        assert.equal(await picker.getByRole('button', { name: 'No Icon' }).count(), 0, 'it has none');
        await picker.getByRole('option', { name: 'Star, important'.split(',')[0], exact: true }).first().click();
        assert.deepEqual((await sent('setFolderIcon')).map(([, p]) => p), [{ folderId: 'personal-f0', emoji: '⭐' }]);
        await run('folder.icon', 'personal-f0');
        await page.mouse.click(900, 300);
        assert.equal(await picker.count(), 0, 'a press outside closes it');
      });

      await t.test('a swatch pressed: drawn at once, put back on Cancel, saved over the space\'s own colours with what else they had', async () => {
        await ev(() => T.rtChange('setBackground', 'personal', { colors: ['#112233', '#445566'], wheel: 'analogous', intensity: 0.8, texture: 'dots', amount: 0.5, appearance: 'dark' }));
        const drawn = () => ev(() => T.rtBackground().sets[0].colors);
        const before = await drawn();
        await clear();
        await run('space.edit', 'personal');
        await page.locator('.editor .swatch').nth(4).click();
        await page.waitForFunction((b) => T.rtBackground().sets[0].colors !== b, before);
        await run('editor.cancel');
        assert.deepEqual([await drawn(), await sent('renameSpace')], [before, []], 'cancelled: as it was, nothing saved');
        await run('space.edit', 'personal');
        await page.locator('.editor .swatch').nth(4).click();
        await run('editor.save');
        const [[, space], [, background]] = await sent('renameSpace');
        assert.deepEqual([space.color, background.color, space.painted], [SPACE_COLORS[4], SPACE_COLORS[4], false], 'the space\'s own color now, whatever it was picked for before');
        const { colors, ...rest } = background.background;
        assert.deepEqual([colors.length, colors[0], rest], [2, SPACE_COLORS[4], { wheel: 'analogous', intensity: 0.8, texture: 'dots', amount: 0.5, appearance: 'dark' }]);
        await clear();
        await run('space.edit', 'personal');
        await run('editor.save');
        assert.deepEqual((await sent('renameSpace')).map(([, p]) => ['background' in p, 'painted' in p]), [[false, false]], 'no swatch pressed: its colours left alone');
        // (With another theme picked as well: the background on screen stays the one before's.)
        await clear();
        await run('space.edit', 'personal');
        await page.locator('.editor .swatch').nth(4).click();
        await ev(() => T.rtSetUi({ editor: { ...(window as any).__rt.runtime.ui.editor, theme: 'pixel' } } as any));
        await run('editor.save');
        assert.deepEqual((await sent('renameSpace')).map(([, p]) => [p.theme, p.color, p.painted, 'background' in p]), [['pixel', SPACE_COLORS[4], false, false]]);
        await ev(() => T.rtChange('setBackground', 'personal', null));
      });

      await t.test('Save can be read on every one of the eight colours', async () => {
        await run('space.edit', 'personal');
        for (let i = 0; i < SPACE_COLORS.length; i++) {
          await page.locator('.editor .swatch').nth(i).click();
          const ratio = await page.locator('.editor .primary').evaluate((b) => {
            const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, s = getComputedStyle(b);
            const light = (color: string) => { c.fillStyle = color; c.fillRect(0, 0, 1, 1); const [r, g, bl] = [...c.getImageData(0, 0, 1, 1).data].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
            const [a, d] = [light(s.color), light(s.backgroundColor)].sort((x, y) => y - x);
            return (a + 0.05) / (d + 0.05);
          });
          assert.ok(ratio >= 3, `${SPACE_COLORS[i]}: ${ratio.toFixed(2)}`);
        }
        await run('editor.cancel');
      });

      await t.test('its browser profile: picked from the menu, saved with the space, said', async () => {
        await clear();
        await run('space.edit', 'work');
        await page.getByRole('button', { name: 'Profile: Personal' }).click();
        assert.deepEqual((await ev(() => T.rtVmFull())).menu, ['Personal  ✓', 'Office']);
        await page.locator('m-menu').getByText('Office').click();
        assert.equal(await page.getByRole('button', { name: 'Profile: Office' }).count(), 1);
        assert.deepEqual(await sent('setSpaceProfile'), [], 'nothing until it\'s saved');
        await run('editor.save');
        assert.deepEqual((await sent('setSpaceProfile')).map(([, p]) => [p.spaceId, p.profile]), [['work', 's-b']]);
        assert.match((await page.locator('m-toast').textContent())!, /^\s*New tabs in Work open in Office\s*$/);
      });

      await t.test('deleting asks in Margin\'s question, from the menu and the editor: what becomes of its tabs; Cancel keeps it', async () => {
        await clear();
        const question = page.getByRole('alertdialog');
        for (const open of [() => run('space.askDelete', 'work'), async () => { await run('space.edit', 'work'); await page.locator('.editor .delete').click(); }]) {
          await open();
          assert.equal(await question.locator('.prompt-title').textContent(), 'Delete Work?');
          assert.match((await question.locator('.prompt-text').textContent())!, /^Its \d+ tabs? and \d+ pins? move to Personal\. Its colors( and \d+ link rules?)? are deleted\.$/);
          assert.equal(await question.locator('button:focus').textContent(), 'Cancel', 'a second press on the same spot deletes nothing');
          await question.getByRole('button', { name: 'Cancel' }).click();
          assert.deepEqual([await question.count(), await sent('deleteSpace')], [0, []]);
        }
        await page.locator('.editor .delete').click();
        await question.getByRole('button', { name: 'Delete Space' }).click();
        assert.deepEqual([(await sent('deleteSpace')).map(([, p]) => p.spaceId), await page.locator('.editor').count()], [['work'], 0]);
        await run('space.askDelete', 'personal');
        assert.match((await question.locator('.prompt-text').textContent())!, /moves? to Work\./, 'the first one left');
        await page.keyboard.press('Escape');
      });

      await t.test('New Space in a space\'s menu: Create a Space, its colour picked there, nothing made until it\'s asked for; no icon, none', async () => {
        await clear();
        await run('menu.open', 'space');
        await page.locator('m-menu').getByText('New Space').click();
        assert.deepEqual(await sent('createSpace'), []);
        await page.getByRole('radio', { name: 'Orange' }).click();
        assert.equal(await page.locator('.arcadia').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--space-color')), SPACE_COLORS[4], 'the page drawn in it');
        await run('newSpace.create');
        assert.deepEqual([await sent('createSpace'), (await ev(() => T.rtFocus()))?.input], [[], 'new-space-name'], 'no name yet: asked for');
        await page.keyboard.type('Trips');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent('createSpace')).map(([, p]) => [p.name, p.emoji, p.color]), [['Trips', null, SPACE_COLORS[4]]]);
        // Opened again: nothing left of what was typed the last time, and Return makes nothing of it.
        await clear();
        await run('newSpace.open');
        await page.keyboard.type('Left behind');
        await page.locator('.ns-emoji').fill('🚀');
        await run('newSpace.cancel');
        await run('newSpace.open');
        assert.deepEqual([await page.locator('.ns-input').inputValue(), await page.locator('.ns-emoji').inputValue()], ['', '']);
        await page.keyboard.press('Enter');
        assert.deepEqual(await sent('createSpace'), []);
        await run('newSpace.cancel');
      });

      await t.test('from the narrowest sidebar to the widest: nothing of the editor or Create a Space runs over its edge, the colours in one row', async () => {
        for (const width of [160, 190, 260, 500]) {
          await ev((w) => { const { mock, host } = __rt as any; mock.state = { ...mock.state, settings: { ...mock.state.settings, themes: { arcadia: { sidebarWidth: w } } } }; host.setState(mock.state); return T.rtFrames(2); }, width);
          for (const [open, close, box] of [['space.edit', 'editor.cancel', '.editor'], ['newSpace.open', 'newSpace.cancel', '.new-space']] as const) {
            await run(open, open === 'space.edit' ? 'personal' : undefined);
            const { sidebar, over, rows } = await ev((within) => {
              const edge = document.querySelector(within)!.getBoundingClientRect();
              const all = [...document.querySelectorAll<HTMLElement>(`${within} :is(button, input, svg)`)].map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width);
              return {
                sidebar: Math.round(document.querySelector('.margin-sidebar')!.getBoundingClientRect().width),
                over: all.filter(({ r }) => r.left < edge.left - 0.5 || r.right > edge.right + 0.5).map(({ e, r }) => `${e.className} ${r.left}-${r.right} of ${edge.left}-${edge.right}`),
                rows: new Set(all.filter(({ e }) => e.matches('.swatch')).map(({ r }) => Math.round(r.top + r.height / 2))).size,
              };
            }, box);
            assert.deepEqual([sidebar, over, rows], [width, [], 1], `${box} at ${width}`);
            if (box === '.new-space') assert.ok(await page.locator('.ns-chip-name').evaluate((e) => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth), `the profile's name read at ${width}`);
            await run(close);
          }
        }
      });

      await t.test('a theme with no Create a Space: the space made at once, gone again on Cancel, the one before shown; kept once saved', async () => {
        await mounted(page, EXAMPLE, 'my-theme', { createSpace: { spaceId: 'made' } });
        const there = () => ev(() => { const { mock, host } = __rt as any; mock.state = { ...mock.state, spaces: [...mock.state.spaces.filter((s: any) => s.id !== 'made'), { id: 'made', name: 'New space', emoji: '✨', color: '#00b894' }] }; host.setState(mock.state); });
        for (const saved of [false, true]) {
          await clear();
          await run('space.new');
          await there();
          await icon.waitFor();
          if (saved) await run('editor.save'); else await page.keyboard.press('Escape');
          assert.deepEqual((await sent('setSpace', 'deleteSpace')).map(([k, p]) => [k, p.spaceId]), saved ? [['setSpace', 'made']] : [['setSpace', 'personal'], ['deleteSpace', 'made']]);
        }
        // (Its icon's field is the picker's too, its own `maxlength` or not.)
        await run('space.edit', 'personal');
        await icon.click();
        await picker.getByRole('option', { name: 'Work', exact: true }).first().click();
        assert.equal(await icon.inputValue(), '💼');
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
