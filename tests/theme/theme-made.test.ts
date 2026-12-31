// Themes made from ten words (ui/theme-made.ts), drawn on the blank window: far apart as they are, all that's written in
// them is read, nothing is cut off or lies over something else, and each has a window of its own; a change of colors or
// sizes is made in place, one of icons or of the window's shape asks for the window to be drawn anew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { READY_LOOKS, readyTheme } from '../../app/shared/ui/ready-looks.ts';
import { keptValues } from '../../app/shared/ui/theme-made.ts';
import { auditAll } from '../../scripts/theme-audit.ts';
import { Stage, SURFACES } from '../../scripts/theme-surfaces.ts';
import { absent } from './engines.ts';

const LOOKS = ['Sunday Kitchen', 'Matinee', 'Rainy Evening', 'Pinball', 'Tea House', 'Hi-Fi', 'Moss and Stone'];
const values = (name: string) => keptValues(readyTheme(READY_LOOKS.find((l) => l.name === name)!).values);

test('themes made from words: all that\'s in the window is read, and nothing lies over something else', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  try {
    const surfaces = SURFACES.filter((s) => ['window', 'window-empty', 'menu-tab', 'palette-results'].includes(s.id));
    const { found, failed } = await auditAll(browser, LOOKS.map((l) => `blank:${l}`), surfaces, ['light', 'dark'], null, 3);
    assert.deepEqual(failed, []);
    // (The tab a menu was opened on is half under it.)
    const wrong = found.filter((f) => !(f.surface === 'menu-tab' && f.path.includes('tab.active')) && /^(weak words|words over words|past the window|cut off|covered)/.test(f.what));
    assert.deepEqual(wrong.map((f) => `${f.theme} ${f.mode} ${f.surface}: ${f.what}: ${f.path} “${f.words}” ${f.note}`), []);
  } finally { await browser.close(); }
});

test('a toast, a new version, a page put away, a start held up, a space made or edited and what\'s chosen in a panel are read, on a deep wall too', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  try {
    const surfaces = SURFACES.filter((s) => ['toast', 'update', 'page-minimized', 'start-stuck', 'space-editor', 'space-new', 'library-media', 'boost-gallery'].includes(s.id));
    const { found, failed } = await auditAll(browser, ['Matinee', 'Reading Room', 'Denim'].map((l) => `blank:${l}`), surfaces, ['light', 'dark'], null, 3);
    assert.deepEqual(failed, []);
    // (Rows and the space's name lie half under a card on purpose; Create Space waits for a name.)
    const wrong = found.filter((f) => f.what === 'weak words' && !/a\.(tab|pin)|split-row|space-title|strip-title/.test(f.path) && !/switched off/.test(f.note));
    assert.deepEqual(wrong.map((f) => `${f.theme} ${f.surface}: ${f.path} “${f.words}” ${f.note}`), []);
  } finally { await browser.close(); }
});

test('a made theme changed: its colors and sizes in place, its icons and its window\'s shape by drawing it anew', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  try {
    const its = values('Tea House'), stage = await Stage.open(browser, 'blank', 'light', its), { page } = stage;
    await stage.mount();
    const seen = () => page.evaluate(() => {
      const root = (window as any).__rt.runtime.view.rootElement() as HTMLElement;
      return { ground: getComputedStyle(root).getPropertyValue('--b-ground'), row: root.querySelector('.tab')!.getBoundingClientRect().height };
    });
    const give = (changed: Record<string, unknown>) => page.evaluate((own) => {
      const { host } = (window as any).__rt, s = host.getState();
      let anew = 0;
      host.redrawTheme = () => { anew++; };
      host.setState({ ...s, settings: { ...s.settings, themes: { blank: own } } });
      return new Promise<number>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done(anew))); });
    }, { ...its, ...changed });
    const before = await seen();
    assert.equal(await give({ marginGround: 'navy', marginRows: 'tall' }), 0, 'colors and sizes ask for nothing');
    const after = await seen();
    assert.notEqual(after.ground, before.ground, 'the wall is navy now');
    assert.ok(after.row > before.row, `rows ${before.row} to ${after.row}`);
    assert.equal(await give({ marginIcons: 'pixel' }), 1, 'other icons do');
    assert.equal(await give({ marginWindow: 'desktop' }), 1, 'and another shape of window');
    assert.deepEqual(stage.errors, []);
    await stage.close();
  } finally { await browser.close(); }
});

test('a made window with a frame is its own toolbar: shown, its one bar has the buttons and the address; hidden, a row of the sidebar each', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  try {
    const its = { ...values('Tea House'), marginWindow: 'frame' }, stage = await Stage.open(browser, 'blank', 'light', its);
    for (const shown of [true, false]) {
      await stage.mount({ toolbar: shown ? 'shown' : 'hidden' });
      await stage.still();
      const at = await stage.page.evaluate(() => {
        const side = document.querySelector('.margin-sidebar')!, box = (e: Element) => e.getBoundingClientRect(), width = box(document.querySelector('.space-pane')!).right;
        const seen = [...side.querySelectorAll('.nav, .address')].map(box).filter((r) => r.width);
        return { bars: document.querySelectorAll('m-page-toolbar').length, over: seen.map((r) => r.left >= width), tall: Math.max(...seen.map((r) => r.height)), top: box(document.querySelector('m-page')!).top, list: box(document.querySelector('.space-pane')!).height };
      });
      assert.deepEqual([at.bars, at.over], [0, Array(4).fill(shown)], `shown ${shown}: ${JSON.stringify(at)}`);
      assert.ok(at.tall <= 40 && at.list > 300 && (at.top >= 40) === shown, `shown ${shown}: ${JSON.stringify(at)}`);
    }
    assert.deepEqual(stage.errors, []);
    await stage.close();
  } finally { await browser.close(); }
});

test('a made taskbar shows each space by name, with a legible mark in a pulled-out sidebar', { skip: absent(webkit) }, async () => {
  const browser = await webkit.launch({ headless: true });
  try {
    const stage = await Stage.open(browser, 'blank', 'dark', values('Hi-Fi'));
    await stage.mount({ library: { spaces: 3 } });
    const labels = await stage.page.locator('.margin-sidebar .spaces .chip .look-name:visible').allTextContents();
    assert.deepEqual(labels, ['Home', 'Studio', 'Lisbon']);
    await stage.settings({ sidebarPinnedOpen: false, frameWhenHidden: true });
    await stage.host({ sidebarDocked: false });
    await stage.ui({ sidebar: 'peek' });
    await stage.dress();
    const icons = () => stage.page.locator('.margin-sidebar .spaces .chip-icon:visible').allTextContents();
    assert.deepEqual(await icons(), ['◆', '●', '▲']);
    assert.equal(await stage.page.locator('.margin-sidebar .spaces .look-name:visible').count(), 0);
    await stage.mount({ library: { plain: true }, settings: { sidebarPinnedOpen: false, frameWhenHidden: true } });
    await stage.host({ sidebarDocked: false });
    await stage.ui({ sidebar: 'peek' });
    await stage.dress();
    assert.deepEqual(await icons(), ['PE', '✨', '✨', '✨', '✨']);
    assert.deepEqual(stage.errors, []);
    await stage.close();
  } finally { await browser.close(); }
});
