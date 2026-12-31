// A theme's own page in the theme store, in that theme's look (docs/THEME-STORE.md "A theme's page";
// ui/theme-store/worn.ts), for every built-in theme and both engines: drawn over a window of another theme it's the very
// page that theme's own window draws, in light and dark; it comes in over the list and goes from over it, never bare, one
// page left; the window round it stays as it is; an option changed there, and its light or dark, are seen on it at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { EXAMPLE, EXAMPLE_THEME, harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { mountStore, openRoots, storePage } from './store-page.ts';
import { mountSpaces, SPACES } from './spaces-fixture.ts';
import { decodePng } from './page-card.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { elapse, scaled } from '../support/wait.ts';
import type { Harness } from './harness.ts';
declare const T: Harness;

const script = harnessScript();
const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const WAIT = { timeout: scaled(5000) };
const store = (page: Page) => page.locator('[data-theme-store]');
const wear = (page: Page, ...ids: string[]) => page.evaluate((all) => T.canWear(all), Object.fromEntries(ids.map((id) => [id, themeForPage(themeDir(id))])));
/** Every picture there and painted, nothing moving, one page. */
const still = (page: Page) => page.waitForFunction(() => {
  const all = [...document.querySelector('m-launcher')!.children].filter((e) => e.shadowRoot), root = all[0]?.shadowRoot;
  return all.length === 1 && root?.querySelector('.one') && !root.querySelector('.comes,.goes')
    && [...root.querySelectorAll('img')].every((i) => i.complete && i.naturalWidth) && !root.getAnimations?.().length;
}, undefined, WAIT);

type Mode = 'light' | 'dark';
/** Theme `id`'s page as a window of theme `win` draws it, at one size whatever room that window's has; `turned`: a window in
 *  the other of light and dark, and the page turned to this one with its own switch. */
async function drawn(browser: Browser, win: string, id: string, mode: Mode, turned = false) {
  const { page, errors } = await storePage(browser, script, { mode: turned ? (mode === 'dark' ? 'light' : 'dark') : mode, width: 1180, height: 860 });
  try {
    await mountStore(page, win, {}, null, id);
    if (win !== id) await wear(page, id);
    await store(page).locator(`.card[data-id=${id}] .cap`).click();
    await still(page);
    if (turned) {
      await store(page).getByRole('group', { name: 'Shown in' }).getByRole('button', { name: mode === 'dark' ? 'Dark' : 'Light' }).click();
      await still(page);
    }
    const clip = await store(page).evaluate((el: HTMLElement, [width, height]) => {
      const set = (p: Record<string, string>) => { for (const [k, v] of Object.entries(p)) el.style.setProperty(k, v, 'important'); };
      set({ width: `${width}px`, height: `${height}px`, right: 'auto', bottom: 'auto', 'border-radius': '0' });
      const r = el.getBoundingClientRect();
      set({ translate: `${Math.ceil(r.left) - r.left}px ${Math.ceil(r.top) - r.top}px` });
      (el.shadowRoot!.activeElement as HTMLElement | null)?.blur();
      // (A picture made smaller falls between pixels as its place in the window does: its frame says enough.)
      for (const i of el.shadowRoot!.querySelectorAll('img')) i.style.visibility = 'hidden';
      return { x: Math.ceil(r.left), y: Math.ceil(r.top), width, height };
    }, SIZE);
    await page.mouse.move(0, 0);
    await still(page);
    await page.evaluate(() => new Promise((f) => { requestAnimationFrame(() => requestAnimationFrame(f)); }));
    const png = await page.screenshot({ animations: 'disabled', caret: 'hide', clip });
    if (process.env.SHOTS) (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/${browser.browserType().name()}-${id}-${mode}-${win === id ? 'own' : 'worn'}.png`, png);
    const shot = decodePng(png);
    assert.deepEqual(errors, []);
    return shot;
  } finally { await page.close(); }
}
const SIZE = [660, 640] as const;
type Shot = Awaited<ReturnType<typeof drawn>>;

for (const [name, engine] of ENGINES) {
  for (const id of themesInScope(PACKAGE_THEMES, (t) => t)) {
    test(`${id}'s page in the store is in its own look over another theme's window, light and dark, ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const over = id === 'arcadia' ? 'luna' : 'arcadia';
        const off = (its: Shot, worn: Shot) => {
          let n = 0, where = '';
          for (let y = 4; y < SIZE[1] - 4; y++) for (let x = 4; x < SIZE[0] - 4; x++) {
            if ((x < 30 || x > SIZE[0] - 30) && (y < 30 || y > SIZE[1] - 30)) continue; // (the window's own card is cut round there)
            const a = its(x, y), b = worn(x, y);
            if ([0, 1, 2].some((c) => Math.abs(a[c] - b[c]) > 6)) { n++; where ||= `${x},${y}: ${a} its own, ${b} over ${over}`; }
          }
          return n < 30 ? null : `${n} pixels, the first ${where}`;
        };
        const [light, dark, inLight, inDark, turned] = await Promise.all([drawn(browser, id, id, 'light'), drawn(browser, id, id, 'dark'),
          drawn(browser, over, id, 'light'), drawn(browser, over, id, 'dark'), drawn(browser, over, id, 'dark', true)]);
        assert.deepEqual({ light: off(light, inLight), dark: off(dark, inDark), 'dark over a light window': off(dark, turned) }, { light: null, dark: null, 'dark over a light window': null });
      } finally { await browser.close(); }
    });
  }
}

/** What a frame of the page area is: its pages, bottom to top, each with what it shows and how much of it is seen. */
const WATCH = () => {
  const w = window as any, slot = document.querySelector('m-launcher')!;
  w.__frames = [];
  const frame = () => {
    const all = [...slot.children].filter((e) => e.shadowRoot).map((e) => {
      const main = e.shadowRoot!.querySelector('main')!, s = getComputedStyle(main), r = e.getBoundingClientRect(), p = slot.getBoundingClientRect();
      return { what: main.querySelector('.one h1')?.textContent ?? (main.querySelector('.card') ? 'list' : 'nothing'), seen: Number(s.opacity), look: main.dataset.look,
        ground: s.backgroundColor, covers: Math.abs(r.width - p.width) < 2.5 && Math.abs(r.height - p.height) < 2.5 && Math.abs(r.top - p.top) < 1.5 && Math.abs(r.left - p.left) < 1.5, front: e.hasAttribute('data-theme-store') };
    });
    if (JSON.stringify(all) !== JSON.stringify(w.__frames.at(-1))) w.__frames.push(all);
    w.__watch = requestAnimationFrame(frame);
  };
  frame();
};
type Page1 = { what: string, seen: number, look?: string, ground: string, covers: boolean, front: boolean };
const frames = (page: Page) => page.evaluate(() => { const w = window as any, all = w.__frames; w.__frames = []; return all; }) as Promise<Page1[][]>;

for (const [name, engine] of ENGINES) {
  test(`a theme's page has the corners of the card it lies in, and what the theme draws under itself under it, ${name}`, { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [win, id] of [['arcadia', 'liquid-glass'], ['liquid-glass', 'liquid-glass'], ['arcadia', 'dots'], ['dots', 'fluent']]) {
        const { page, errors } = await storePage(browser, script, { mode: 'light', width: 1180, height: 860 });
        await mountStore(page, win, {}, null, id);
        if (win !== id) await wear(page, id);
        const look = () => store(page).evaluate((el) => {
          const its = el.shadowRoot!.querySelector<HTMLElement>('.store')!, cs = getComputedStyle(its), r = (c: CSSStyleDeclaration) => [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius].join(' ');
          return { its: r(cs), card: r(getComputedStyle(el)), drawn: /^url\("data:image\/svg/.test(cs.getPropertyValue('--m-drawn').trim()) && cs.backgroundImage.includes('data:image/svg') };
        });
        const list = await look();
        assert.equal(list.its, list.card, `${win}: the list`);
        assert.equal(list.drawn, win === 'liquid-glass', `${win}: the list, on what its theme draws`);
        await store(page).locator(`.card[data-id=${id}] .cap`).click();
        await still(page);
        const one = await look();
        assert.equal(one.its, one.card, `${id} over ${win}`);
        assert.equal(one.drawn, id === 'liquid-glass', `${id} over ${win}: on what that theme draws, and no other`);
        assert.deepEqual(errors, []);
        await page.close();
      }
    } finally { await browser.close(); }
  });
  test(`a theme's page comes in over the list and goes from over it in its own look, the window round it as it was, ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const win of ['arcadia', 'aqua', 'macintosh']) await t.test(win, async () => {
        const { page, errors } = await storePage(browser, script);
        await mountStore(page, win);
        await wear(page, 'luna', 'metro');
        const round = () => page.evaluate(() => { const r = (window as any).__rt.runtime.view.rootElement(), s = getComputedStyle(r); return [s.backgroundColor, s.fontFamily, s.color, ...['--own-main', '--own-font', '--own-ground', '--m-key'].map((v) => s.getPropertyValue(v)), String(document.adoptedStyleSheets.length)]; });
        const before = await round();
        await page.evaluate(WATCH);
        await store(page).locator('.card[data-id=luna] .cap').click();
        await still(page);
        const into = await frames(page);
        // Each frame: something whole at the bottom, over the whole of its place; what comes in over it only ever more seen.
        const whole = (all: Page1[][]) => { for (const f of all) { assert.ok(f.length && f.length < 3 && f.every((p) => p.covers && p.what !== 'nothing'), JSON.stringify(f)); assert.equal(f[0].seen, 1, JSON.stringify(f)); assert.equal(f.filter((p) => p.front).length, 1, JSON.stringify(f)); } };
        whole(into);
        const both = into.filter((f) => f.length === 2);
        assert.ok(both.length >= 3, `${both.length} frames of it`);
        assert.ok(both.every((f) => f[0].what === 'list' && f[1].what === 'Windows XP' && f[1].front), JSON.stringify(both[0]));
        assert.ok(both.every((f, i) => !i || f[1].seen >= both[i - 1][1].seen));
        assert.deepEqual(into.at(-1)!.map((p) => [p.what, p.seen, p.front]), [['Windows XP', 1, true]]);
        assert.equal(await store(page).locator('h1:focus').textContent(), 'Windows XP', 'the keys on it');
        assert.deepEqual(await round(), before);

        await page.keyboard.press('Escape');
        await page.waitForFunction(() => { const all = [...document.querySelector('m-launcher')!.children].filter((e) => e.shadowRoot); return all.length === 1 && all[0].shadowRoot!.querySelector('.card'); }, undefined, WAIT);
        const out = await frames(page);
        whole(out);
        const gone = out.filter((f) => f.length === 2);
        assert.ok(gone.length >= 3 && gone.every((f, i) => f[0].what === 'list' && f[0].front && f[1].what === 'Windows XP' && (!i || f[1].seen <= gone[i - 1][1].seen)), JSON.stringify(gone));
        assert.equal(await store(page).locator('.cap:focus').getAttribute('data-key'), 'cap:luna');
        assert.deepEqual(await page.evaluate(() => (window as any).__worn.at(-1)), null, 'its theme let go of');
        assert.deepEqual(await round(), before);

        // Another opened and left in the middle of it: one page, the list.
        await store(page).locator('.card[data-id=metro] .cap').click();
        await page.waitForFunction(() => [...document.querySelector('m-launcher')!.children].some((e) => e.shadowRoot?.querySelector('.comes')), undefined, { ...WAIT, polling: 'raf' });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => [...document.querySelector('m-launcher')!.children].filter((e) => e.shadowRoot).length === 1 && document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('.card'), undefined, WAIT);
        whole(await frames(page));
        assert.deepEqual(errors, []);
        await page.close();
      });

      await t.test('a theme slow to be read: its page at once in the window\'s look, then its own over it; gone back before: the list', async () => {
        const { page, errors } = await storePage(browser, script);
        await mountStore(page, 'arcadia');
        const look = () => store(page).locator('main').getAttribute('data-look');
        await page.evaluate(([all, ms]) => T.canWear(all, ms), [{ luna: themeForPage(themeDir('luna')), metro: themeForPage(themeDir('metro')) }, scaled(900)] as const);
        const its = await look();
        await store(page).locator('.card[data-id=luna] .cap').click();
        await store(page).locator('.one').waitFor();
        assert.equal(await look(), its);
        await page.waitForFunction((l) => document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!.getAttribute('data-look') !== l, its, WAIT);
        await still(page);
        assert.equal(await store(page).locator('h1:focus').textContent(), 'Windows XP', 'the keys still on it');
        await store(page).locator('[data-key="mode:dark"]').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!).colorScheme === 'dark', undefined, WAIT);
        await still(page);
        assert.equal(await store(page).locator('button:focus').getAttribute('data-key'), 'mode:dark');
        await page.keyboard.press('Escape');
        await store(page).locator('.card').first().waitFor();
        await store(page).locator('.card[data-id=metro] .cap').click();
        await page.keyboard.press('Escape');
        await elapse(1200, 'a theme read after its page was left must not bring it back');
        assert.equal(await store(page).locator('.one').count(), 0);
        assert.equal(await look(), its);
        assert.deepEqual(errors, []);
        await page.close();
      });

      await t.test('a button pressed on its page while its theme is still read keeps the keys', async () => {
        const { page, errors } = await storePage(browser, script);
        await mountStore(page, 'arcadia');
        await page.evaluate(([all, ms]) => T.canWear(all, ms), [{ luna: themeForPage(themeDir('luna')) }, scaled(1500)] as const);
        await store(page).locator('.card[data-id=luna] .cap').click();
        await store(page).locator('.one').waitFor();
        await page.evaluate(() => {
          const w = window as any, at = () => document.querySelector('[data-theme-store]')!.shadowRoot!;
          w.__lost = 0;
          const look = () => { if (!at().activeElement) w.__lost++; w.__looks = requestAnimationFrame(look); };
          (at().querySelector('[data-key="mode:dark"]') as HTMLElement).focus();
          look();
        });
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!.dataset.look === 'luna', undefined, WAIT);
        await still(page);
        assert.equal(await page.evaluate(() => { const w = window as any; cancelAnimationFrame(w.__looks); return w.__lost; }), 0, 'never let go of');
        assert.equal(await store(page).locator('button:focus').getAttribute('data-key'), 'mode:dark');
        assert.deepEqual(errors, []);
        await page.close();
      });

      await t.test('an option changed on it is seen on it, the window as it was; less motion: at once', async () => {
        const { page, errors } = await storePage(browser, script, { reduce: true });
        await mountStore(page, 'arcadia');
        await wear(page, 'dots');
        await page.evaluate(WATCH);
        await store(page).locator('.card[data-id=dots] .cap').click();
        await still(page);
        assert.ok((await frames(page)).every((f) => f.length === 1), 'nothing moves');
        const read = () => page.evaluate(() => { const m = document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!, r = (window as any).__rt.runtime.view.rootElement(); return { key: getComputedStyle(m).getPropertyValue('--m-key').trim(), scheme: getComputedStyle(m).colorScheme, ground: getComputedStyle(m).backgroundColor, window: getComputedStyle(r).backgroundColor }; });
        const before = await read();
        await page.evaluate(() => { const { host } = (window as any).__rt, s = host.getState(); host.setState({ ...s, settings: { ...s.settings, themes: { ...s.settings.themes, dots: { marginAccent: '#cc3366', marginScheme: 'dark' } } } }); });
        await page.waitForFunction((g) => getComputedStyle(document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!).backgroundColor !== g, before.ground, WAIT);
        const after = await read();
        assert.notEqual(after.key, before.key, 'its new accent');
        assert.equal(after.scheme, 'dark');
        assert.equal(after.window, before.window);
        assert.deepEqual(errors, []);
        await page.close();
      });
    } finally { await browser.close(); }
  });
}

/** The store's page as it is drawn: its scheme, ground and words, its keys' place. */
const seen = (page: Page) => store(page).evaluate((el) => {
  const main = el.shadowRoot!.querySelector('main')!, s = getComputedStyle(main), words = getComputedStyle(main.querySelector('h1')!);
  return { look: main.dataset.look, scheme: s.colorScheme, ground: s.backgroundColor, ink: words.color, one: !!main.querySelector('.one'), keys: (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.key ?? el.shadowRoot!.activeElement?.localName ?? null };
});
type Seen = Awaited<ReturnType<typeof seen>>;
const looksLike = (page: Page, want: Partial<Seen>) => page.waitForFunction((want) => {
  const main = document.querySelector('[data-theme-store]')?.shadowRoot?.querySelector('main');
  if (!main) return false;
  const now = { look: main.dataset.look, scheme: getComputedStyle(main).colorScheme, one: !!main.querySelector('.one') } as Record<string, unknown>;
  return Object.entries(want).every(([k, v]) => now[k] === v);
}, want, WAIT);
/** An added theme, as Margin.app's list has it (`savedAt`: when), its colors ones nobody can read together. */
const entry = (savedAt = 1) => ({ id: EXAMPLE_THEME, name: 'My Theme', version: '1.0.0', savedAt });
const added = () => { const pkg = themeForPage(EXAMPLE); return { ...pkg, css: `${pkg.css}\n.my-theme{--own-paper:#6f6f6f;--own-ink:#777777}` }; };
const changed = (page: Page, how: object) => page.evaluate((how: any) => {
  const { host, runtime } = (window as any).__rt, s = host.getState();
  if (how.list) { host.platform.features.userThemes = how.list; runtime.render?.(); }
  host.setState({ ...s, ...(how.themes ? { settings: { ...s.settings, themes: { ...s.settings.themes, ...how.themes } } } : { tick: (s.tick ?? 0) + 1 }) });
}, how);

for (const [name, engine] of ENGINES) test(`a theme's page while things change round it, ${name}`, { skip: absent(engine) }, async (t) => {
  const browser = await engine.launch({ headless: true });
  t.after(() => browser.close());

  await t.test('the Mac turns light or dark: the page with it, its list and a theme\'s own', async () => {
    for (const win of ['arcadia', 'liquid-glass']) {
      // (As one opened in each of them is.)
      const opened = async (mode: Mode) => {
        const { page, errors } = await storePage(browser, script, { mode, reduce: true });
        await mountStore(page, win);
        await wear(page, 'luna');
        const list = await seen(page);
        await store(page).locator('.card[data-id=luna] .cap').click();
        await still(page);
        return { page, errors, list, one: await seen(page) };
      };
      const [light, dark] = await Promise.all([opened('light'), opened('dark')]);
      assert.notEqual(light.list.ink, dark.list.ink);
      const turned = async (page: Page, mode: Mode, want: Seen, what: string) => {
        await page.emulateMedia({ colorScheme: mode });
        await page.waitForFunction((want) => { const s = getComputedStyle(document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!); return s.colorScheme === want.scheme && s.backgroundColor === want.ground; }, want, WAIT)
          .catch(async () => assert.deepEqual(await seen(page), want, `${win}: ${what}`));
        const { scheme, ground, ink } = await seen(page);
        assert.deepEqual({ scheme, ground, ink }, { scheme: want.scheme, ground: want.ground, ink: want.ink }, `${win}: ${what}`);
      };
      await turned(light.page, 'dark', dark.one, 'a theme\'s page, dark');
      await light.page.keyboard.press('Escape');
      await looksLike(light.page, { one: false });
      await turned(light.page, 'dark', dark.list, 'the list');
      await turned(light.page, 'light', light.list, 'the list, light again');
      for (const { page, errors } of [light, dark]) { assert.deepEqual(errors, []); await page.close(); }
    }
  });

  await t.test('an option changed on an added theme\'s page: its colors still ones to be read', async () => {
    const { page, errors } = await storePage(browser, script, { reduce: true });
    await mountStore(page, 'luna', { userThemes: [entry()] });
    await page.evaluate((all) => T.canWear(all), { [EXAMPLE_THEME]: added() });
    const its = (await seen(page)).look;
    await store(page).locator(`.card[data-id=${EXAMPLE_THEME}] .cap`).click();
    await page.waitForFunction((l) => document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!.getAttribute('data-look') !== l, its, WAIT);
    const colors = async () => { const { ground, ink } = await seen(page); return { ground, ink }; };
    const before = await colors();
    await changed(page, { themes: { [EXAMPLE_THEME]: { marginAccent: '#cc3366' } } });
    await still(page);
    assert.deepEqual(await colors(), before);
    assert.deepEqual(errors, []);
    await page.close();
  });

  await t.test('a theme that can\'t be read: its page stays as it stands, the keys on it, and Escape goes back', async () => {
    const { page, errors } = await storePage(browser, script, { reduce: true });
    await mountStore(page, 'arcadia');
    await page.evaluate(() => { const w = window as any; w.asked = 0; w.__rt.host.wearTheme = (id: string | null) => id ? (w.asked++, new Promise((f) => setTimeout(() => f(null), 20))) : null; });
    await store(page).locator('.card[data-id=luna] .cap').click();
    await store(page).locator('.one').waitFor();
    await page.waitForFunction(() => (window as any).asked === 1);
    await store(page).locator('[data-key="mode:dark"]').focus();
    await store(page).locator('.one').evaluate((el) => { (window as any).was = el; });
    for (let n = 0; n < 4; n++) { await changed(page, {}); await elapse(30, 'a negative check: longer than the answer takes, and it isn\'t asked for again'); }
    assert.deepEqual(await page.evaluate(() => [(window as any).asked, (window as any).was.isConnected]), [1, true], 'asked for once, its page the same');
    assert.equal((await seen(page)).keys, 'mode:dark');
    await page.keyboard.press('Escape');
    await looksLike(page, { one: false });
    assert.deepEqual(errors, []);
    await page.close();
  });

  await t.test('a theme removed while its page is open: the list, in the window\'s look, the keys on it', async () => {
    const { page, errors } = await storePage(browser, script, { reduce: true });
    await mountStore(page, 'luna', { userThemes: [entry()] });
    await page.evaluate((all) => T.canWear(all), { [EXAMPLE_THEME]: added() });
    const its = await seen(page);
    await store(page).locator(`.card[data-id=${EXAMPLE_THEME}] .cap`).click();
    await page.waitForFunction((g) => getComputedStyle(document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!).backgroundColor !== g, its.ground, WAIT);
    await changed(page, { list: [] });
    await looksLike(page, { one: false });
    const now = await seen(page);
    assert.deepEqual({ ground: now.ground, ink: now.ink, keys: now.keys }, { ground: its.ground, ink: its.ink, keys: 'h1' });
    assert.equal(await store(page).locator(`.card[data-id=${EXAMPLE_THEME}]`).count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  });
});

for (const [name, engine] of ENGINES) test(`an added theme saved again while its page is open is read again, in Margin's own window, ${name}`, { skip: absent(engine) }, async () => {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(scaled(5000));
    await page.setContent('<!doctype html>');
    await openRoots(page);
    const errors = await mountSpaces(page, { spaces: [{ ...SPACES[0], theme: 'arcadia', page: 'themes' }] });
    const saved = (paper: string) => { const pkg = themeForPage(EXAMPLE); return JSON.stringify({ ...pkg, id: EXAMPLE_THEME, css: `${pkg.css}\n.my-theme{--own-paper:${paper};--own-ink:#222222}` }); };
    await page.evaluate(([one, list]) => { const w = window as any, was = w.themePackage; w.its = one; w.asks = 0; w.themePackage = (id: string) => id === 'my-theme' ? (w.asks++, w.its) : was(id); w.send('themes', { list }); }, [saved('#ffeedd'), [entry(1)]] as const);
    await store(page).locator(`.card[data-id=${EXAMPLE_THEME}] .cap`).click();
    await looksLike(page, { one: true });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!).backgroundColor === 'rgb(255, 238, 221)', undefined, WAIT);
    await page.evaluate(([one, list]) => { const w = window as any; w.its = one; w.send('themes', { list }); }, [saved('#ddeeff'), [entry(2)]] as const);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-theme-store]')!.shadowRoot!.querySelector('main')!).backgroundColor === 'rgb(221, 238, 255)', undefined, WAIT);
    assert.equal(await page.evaluate(() => (window as any).asks), 2, 'read once more');
    assert.equal((await seen(page)).one, true, 'its page still open');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
