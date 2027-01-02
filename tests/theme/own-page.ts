// What Margin draws itself, opened one after another in a theme's window (ui/own-surfaces.ts), for the test that holds
// every one of them to what it does in every theme (own-surfaces.test.ts) and for looking at them. Their closed roots are
// opened here, before they're made, for the test alone.
import type { Browser, Page } from 'playwright';
import type { Harness, HarnessRt } from './harness.ts';
import type { OwnName } from '../../app/shared/ui/own-surfaces.ts';
import { PACKAGE_THEME_NAMES } from '../../app/shared/ui/themes/packages.ts';
import { themeDir, themeForPage } from './package.ts';
import { scaled } from '../support/wait.ts';

declare const T: Harness;
declare const __rt: HarnessRt;

const HOSTS = '[data-library-content],[data-activity],[data-boosts],[data-easels],[data-theme-store],[data-theme-try],margin-background-picker,margin-icon-picker,margin-app-icon';
const SITE = 'https://www.example.org/reading/a-long-address-that-goes-on';

/** A window to open them in: what the app answers for each played here. */
export async function ownPage(browser: Browser, script: string, { width = 1180, height = 760, mode = 'light' as 'light' | 'dark', scale = 1, serve = null as null | ((path: string) => Buffer | null) } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: mode, reducedMotion: 'reduce', deviceScaleFactor: scale });
  page.setDefaultTimeout(scaled(15000));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>' });
    const body = serve?.(pathname);
    return body ? route.fulfill({ contentType: 'image/webp', body }) : route.abort();
  });
  await page.goto('http://margin.test/');
  await page.addScriptTag({ content: script });
  await page.evaluate((hosts) => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, this.matches(hosts) ? { ...init, mode: 'open' } : init); };
  }, HOSTS);
  return { page, errors };
}

/** Theme `id`'s window, its toolbar over the page, nothing opened yet. The theme store is Margin's own page: no other app's
 *  window is over it (`shown`: what's to be opened). `says`: the theme is one of somebody's own, the theme kit's example
 *  imported, with these rules more, and no colour picker of its own. */
export async function mountOwn(page: Page, id: string, { toolbar = true, settings = {} as Record<string, unknown>, shown = null as OwnView | null, says = null as string | null } = {}) {
  const hosted = !shown || !ON_OWN_PAGE.includes(shown);
  const own = themeForPage();
  const loaded = says == null ? await page.evaluate(([pkg, name]) => T.loadBuiltin(pkg, name), [themeForPage(themeDir(id)), id] as const)
    : await page.evaluate((pkg) => T.loadPackage(pkg), { ...own, html: own.html.replace(/<m-picker\b[^>]*>\s*<\/m-picker>/, ''), css: own.css + says });
  if (!loaded.ok) throw new Error(`${id} didn't load`);
  await page.evaluate(([theme, url, given, toolbar, hosted]) => {
    const now = Date.now();
    T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, mode: 'windowed', hosted, appWindow: true, pictures: true,
      platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, importThemes: true, newSplit: true, appDock: true, appSearch: true } },
      settings: { theme, sidebarPinnedOpen: true, pageToolbar: toolbar, ...given },
      replies: {
        pageTool: [{ id: 'one', name: 'Reader', icon: null }, { id: 'two', name: 'A blocker with a long name', icon: null }],
        'easel.list': [{ id: 'a', title: 'Ideas for the garden', count: 3, updated: now }, { id: 'b', title: 'Reading', count: 1, updated: now - 864e5 }],
        'easel.read': { id: 'a', title: 'Ideas for the garden', revision: 1, cards: [{ id: 'n', kind: 'note', x: -120, y: -60, text: 'Beans by the wall' }] },
        downloads: { folder: 'Downloads', rows: [{ id: 'd1', title: 'Report.pdf', kind: 'file', at: now }, { id: 'd2', title: 'Photo.jpg', kind: 'image', at: now - 1000 }] },
        media: { allowed: true, rows: [{ id: 'm1', kind: 'image', title: 'Beach.png', at: now, size: 10, folder: 'Desktop', local: true }], thumbs: {} },
        'history.activity': { rows: [] },
        workspace: { rows: [] },
      },
      prepare(mock: any) {
        mock.state.tabs[1000].url = url;
        Object.assign(mock.state, { airTraffic: [{ id: 'r1', pattern: 'news.example', spaceId: 'work', enabled: true, order: 0 }, { id: 'r2', pattern: '*.shop.example', spaceId: 'home', enabled: false, order: 1 }] });
        mock.state.settings.siteBoosts = [JSON.stringify({ site: 'news.example.org', tone: 'Mono', font: 'Serif', size: 100, still: false, hideImages: false, enabled: true })];
      },
    } as never);
  }, [id, SITE, settings, toolbar, hosted] as const);
  await page.waitForFunction(() => T.rtLayouts().length > 0);
}

/** Each surface as it's opened: `[its name in the table, what it's called here]`. */
export const OWN_VIEWS = {
  'site-panel': 'site-panel', 'site-developer': 'site-panel', extensions: 'site-panel', picker: 'picker', icons: 'icon-picker', 'app-icon': 'app-icon',
  routing: 'library-panels', 'library-easels': 'library-panels', 'library-boosts': 'library-panels', downloads: 'activity', media: 'activity',
  easel: 'easels', boost: 'boosts', store: 'theme-store', 'store-theme': 'theme-store', 'try-bar': 'try-bar', tooltip: 'tooltips',
} as const satisfies Record<string, OwnName>;
export type OwnView = keyof typeof OWN_VIEWS;
/** The ones on a page of Margin's own: no other app's window under them. */
export const ON_OWN_PAGE: readonly OwnView[] = ['store', 'store-theme', 'try-bar', 'app-icon'];

/** Opens one of them; the locator of its box. */
export async function openOwn(page: Page, view: OwnView) {
  const go = (name: string, arg?: unknown) => page.evaluate(([n, a]) => { void T.rtDispatch(n as string, a); }, [name, arg] as const);
  const section = async (id: string, at: string) => {
    await go('library.open');
    await go('library.section', id);
    const box = page.locator('[data-library-content]');
    await box.locator(at).first().waitFor();
    return box;
  };
  switch (view) {
    case 'site-panel': case 'site-developer': case 'extensions': {
      if (view === 'site-developer') await page.evaluate(() => T.rtSettings({ developerSites: ['www.example.org'] }));
      await page.locator('m-page-toolbar [data-tool=controls], m-site-tools [data-tool=controls]').first().click();
      const panel = page.locator('m-site-panel');
      await panel.waitFor();
      if (view === 'extensions') { await panel.getByRole('button', { name: 'Manage Extensions', exact: true }).click(); await panel.getByText('Reader').waitFor(); }
      return panel;
    }
    case 'picker': {
      await go('space.editBackground', await page.evaluate(() => __rt.runtime!.vm!.space.id));
      // (Margin's own panel, or the theme's: README "Edit Theme Color drawn by your theme".)
      const panel = page.locator('margin-background-picker .panel, m-picker [role=dialog]').first();
      await panel.waitFor();
      return panel;
    }
    case 'icons': {
      await go('space.icon', await page.evaluate(() => __rt.runtime!.vm!.space.id));
      const panel = page.locator('margin-icon-picker .panel');
      await panel.waitFor();
      return panel;
    }
    case 'app-icon': {
      await page.evaluate(() => T.rtSetUi({ settingsPage: true, settingsCategory: 'appearance' } as never));
      await page.locator('.settings-form').getByRole('button', { name: 'Change Icon…' }).click();
      const panel = page.locator('margin-app-icon .panel');
      await panel.waitFor();
      return panel;
    }
    case 'routing': return section('routing', 'section');
    case 'library-easels': return section('easels', '.item');
    case 'library-boosts': return section('boosts', '.item');
    case 'downloads': return section('downloads', 'section > *');
    case 'media': return section('media', 'section > *');
    case 'easel': await go('easel.new'); await page.locator('[data-easels] main').waitFor(); return page.locator('[data-easels] main');
    case 'boost': await go('boost.open'); await page.locator('[data-boosts] main').waitFor(); return page.locator('[data-boosts] main');
    case 'store': case 'store-theme': case 'try-bar': {
      await page.evaluate(() => { T.rtSetUi({ themesPage: true, settingsPage: false } as never); });
      const store = page.locator('[data-theme-store] .store');
      // (Still at a theme's own page, from the one before: back to the list.)
      if (await store.locator('.head h1').isVisible()) await store.locator('.crumb').click();
      await store.locator('.cap').first().waitFor();
      if (view === 'store') return store;
      // (A theme's own page: Luna's, or another's in Luna, where there's nothing to try.)
      const other = await page.evaluate(() => (__rt.runtime!.view.rootElement()!.classList.contains('luna') ? 'aero' as const : 'luna' as const));
      await store.locator('.card').filter({ hasText: PACKAGE_THEME_NAMES[other] }).first().locator('.cap').click();
      await store.locator('.head h1').waitFor();
      if (view === 'store-theme') return store;
      await store.getByRole('button', { name: /^Try / }).first().click();
      const bar = page.locator('[data-theme-try] .try');
      await bar.waitFor();
      return bar;
    }
    case 'tooltip': {
      await page.locator(':is(m-page-toolbar, m-site-tools) button:enabled').first().hover();
      const tip = page.locator('m-tool-hint');
      await tip.waitFor();
      return tip;
    }
  }
}
/** An opened surface: its controls by name, what of its words can't be read, and what sticks out of the window. */
export const readOwn = (view: OwnView, box: Awaited<ReturnType<typeof openOwn>>) => box.evaluate((el, view) => {
  const shown = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !e.closest('[hidden],[inert]'); };
  // (Not the clock's time, nor the store's mark on the theme in use.)
  const NOT_NAMES = /\b\d{1,2}:\d\d(\s?[AP]M)?|In use(?=.)/g;
  const words = (e: Element) => (e.getAttribute('aria-label') ?? (e as HTMLInputElement).placeholder ?? '').trim() || (e.textContent ?? '').replace(/\s+/g, ' ').replace(NOT_NAMES, '').trim() || e.getAttribute('title') || e.localName;
  // (What's in it, through the roots of its own a panel has.)
  const roots: (Element | ShadowRoot)[] = [];
  const into = (root: Element | ShadowRoot) => { roots.push(root); for (const e of root.querySelectorAll('*')) if (e.shadowRoot) into(e.shadowRoot); };
  into(el);
  if (el.shadowRoot) into(el.shadowRoot);
  const all = <E extends Element>(what: string) => roots.flatMap((root) => [...root.querySelectorAll<E>(what)]);
  // (What's said of it beside its name, in brackets, as Margin's own panel writes it.)
  const named = (e: Element) => { const more = e.getAttribute('aria-description'); return words(e) + (more ? ` (${more})` : ''); };
  const controls = all<HTMLElement>('button,input,select,textarea,[role=slider],[tabindex="0"]').filter(shown).map((e) => `${e.getAttribute('role') === 'slider' ? 'slider' : e.localName} ${named(e).slice(0, 40)}`);
  // (Read as it stays: a panel still coming in, or its words still turning from light to dark, brought to the end.)
  for (const e of [el, ...roots.flatMap((root) => [...root.querySelectorAll('*')])]) for (const a of e.getAnimations({ subtree: true })) if (Number.isFinite(a.effect?.getComputedTiming().endTime as number)) a.finish();
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const over = (list: string[]) => { paint.clearRect(0, 0, 1, 1); for (const c of list) { paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); } return [...paint.getImageData(0, 0, 1, 1).data]; };
  const up = (e: Element): Element | null => e.parentElement ?? (e.getRootNode() as ShadowRoot).host ?? null;
  const lum = (p: number[]) => { const [r, g, b] = p.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const poor = new Set<string>();
  // (Every ground under it, its own and what it lies in: a picture is judged by the colour it's given beside it, a ground that
  // goes from one colour to another by the first, where a title is. One laid over most of it by its ::before counts as its own:
  // Mac OS X's drawer, whose ends are short of the window's. A line of a frame, a few px of a gradient, is no ground. Under a theme's root, the one Margin draws: its middle colour.)
  const laid = (e: Element) => {
    const b = getComputedStyle(e, '::before'), most = (part: string, whole: number) => whole > 0 && parseFloat(part) >= whole * 0.75;
    return b.content !== 'none' && b.position === 'absolute' && Number(b.opacity) > 0.95 && most(b.width, e.clientWidth) && most(b.height, e.clientHeight) ? [b.backgroundColor] : [];
  };
  const judge = (at: Element, says: string, color: string, clear = 1) => {
    const grounds: string[] = [];
    let alpha = clear, picture = false;
    for (let e: Element | null = at; e; e = up(e)) { const c = getComputedStyle(e), line = /(^|\s)[0-4](\.\d+)?px/.test(c.backgroundSize.split(',')[0]); const from = !line && /^linear-gradient\((?:[\w.]+deg|to [a-z ]+)?,?\s*((?:rgba?|color|oklch|oklab)\([^()]*\))/.exec(c.backgroundImage)?.[1]; grounds.unshift(...(e.hasAttribute('m-background') ? [c.getPropertyValue('--m-bg')] : []), c.backgroundColor, ...(from ? [from] : []), ...laid(e)); alpha *= Number(c.opacity); picture ||= c.backgroundImage.includes('url('); }
    if (picture || alpha < 0.05) return;
    const paper = over(grounds), ink = over([...grounds, color]).map((v, i) => paper[i] + (v - paper[i]) * alpha);
    const [a, b] = [lum(ink), lum(paper)], ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.45) poor.add(`“${says.slice(0, 30)}” ${ratio.toFixed(2)}`);
  };
  for (const e of all<HTMLInputElement>('input[placeholder],textarea[placeholder]')) {
    if (!shown(e) || e.value || e.disabled) continue;
    const s = getComputedStyle(e, '::placeholder');
    judge(e, e.placeholder, s.color, Number(s.opacity || 1));
  }
  for (const root of roots) for (const text = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); text.nextNode();) {
    const at = text.currentNode.parentElement, says = text.currentNode.textContent!.trim();
    // (A sign alone, ▧, is a picture.)
    if (!at || !says || /^\p{So}$/u.test(says) || !shown(at) || at.closest('option,style,output:empty,.sr,:disabled,canvas,[data-kind]')) continue;
    const range = document.createRange();
    range.selectNodeContents(text.currentNode);
    const r = range.getBoundingClientRect(), s = getComputedStyle(at);
    if (r.width < 3 || r.height < 3) continue;
    judge(at, says, s.color);
  }
  const r = el.getBoundingClientRect(), out = r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
  return { controls, poor: [...poor].map((p) => `${view}: ${p}`), out: out ? [`${view}: ${[r.left, r.top, r.right, r.bottom].map(Math.round).join(' ')}`] : [] };
}, view);

/** Everything opened shut again, as Escape and the theme's own ways do. */
export async function closeOwn(page: Page) {
  await page.mouse.move(2, 2);
  await page.evaluate(() => { T.rtSetUi({ themesPage: false } as never); void T.rtDispatch('library.close'); });
  await page.keyboard.press('Escape');
}
