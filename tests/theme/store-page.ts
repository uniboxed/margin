// The theme store drawn for a test (docs/THEME-STORE.md; ui/theme-store/): a built-in theme's runtime in Margin.app's own
// window with the store in its page area, its pictures served from the repository, nothing else loaded. Its part of the
// page is closed: opened here, before it's made, for the test alone.
import type { Browser, Page } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import type { Harness } from './harness.ts';
import { themeDir, themeForPage } from './package.ts';
import { scaled } from '../support/wait.ts';
declare const T: Harness;

const PICTURES = new URL('../../app/shared/ui/theme-store/', import.meta.url);

/** The store's and the try bar's closed roots opened, from now on. */
export const openRoots = (page: Page) => page.evaluate(() => {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) { return attach.call(this, this.matches('[data-theme-store],[data-theme-try]') ? { ...init, mode: 'open' } : init); };
});

/** A page with the store's pictures at the address Margin.app serves them at, and no other network. */
export async function storePage(browser: Browser, script: string, { width = 1280, height = 800, mode = 'light', reduce = false, scale = 1 }: { width?: number, height?: number, mode?: 'light' | 'dark', reduce?: boolean, scale?: number } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: mode, reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: scale });
  page.setDefaultTimeout(scaled(5000));
  const errors: string[] = [];
  const pictures: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', headers: { 'Content-Security-Policy': "frame-src 'none'" }, body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>' });
    const file = new URL(`.${pathname}`, PICTURES);
    if (!/^\/pictures\/[a-z0-9.-]+$/.test(pathname) || !existsSync(file)) return route.abort();
    pictures.push(pathname);
    return route.fulfill({ contentType: 'image/webp', body: readFileSync(file) });
  });
  await page.goto('http://margin.test/');
  await page.addScriptTag({ content: script });
  await openRoots(page);
  return { page, errors, pictures };
}

/** The store in theme `id`, in the space in front. `features`: what the app offers besides. `kept`: the packages the app
 *  keeps of the themes people added, by id (JSON), as it gives them (`themePackage`). `theme`: the one the library says
 *  the space has, where that isn't the one drawn. */
export async function mountStore(page: Page, id: string, features: Record<string, unknown> = {}, kept: Record<string, string> | null = null, theme = id) {
  const loaded = await page.evaluate(([pkg, name]) => T.loadBuiltin(pkg, name), [themeForPage(themeDir(id)), id] as const);
  if (!loaded.ok) throw new Error(`${id} didn't load`);
  await page.evaluate(([given, theme, packages]) => {
    T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, mode: 'windowed', appWindow: true, settings: { sidebarPinnedOpen: true, theme },
      platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, importThemes: true, ...given } } } as any);
    if (packages) { const w = window as any; w.__asked = []; w.__rt.host.themePackage = async (one: string) => { w.__asked.push(one); return packages[one]; }; }
    T.rtSetUi({ themesPage: true } as any);
  }, [features, theme, kept] as const);
  await page.locator('[data-theme-store] .cap').first().waitFor();
}
