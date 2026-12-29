// The real app overlay and bundled theme with a local, network-free host.
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { smallState, W } from '../ui/fixtures.ts';
import { toStorage } from '../../extension/shared/stored.ts';
import { CONDITIONS, cleanBuiltin, themePackage } from '../../scripts/build.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { MAC_FEATURES, PAGE_BROWSERS, WINDOWS_FEATURES } from '../support/app-platform.ts';
import type { Feature } from '../../app/shared/ui/platform.ts';

const script = buildSync({
  entryPoints: ['app/shared/host/overlay.ts'], conditions: [CONDITIONS.safari],
  bundle: true, target: 'esnext', format: 'iife', write: false,
}).outputFiles[0].text;
const shortcuts = JSON.parse(readFileSync(new URL('../fixtures/shortcut-defaults.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../../app/shared/host/overlay.html', import.meta.url), 'utf8').replace(/<script.*?<\/script>/g, '');
export const home = themePackage(PACKAGE_THEMES[0]);
export const work = themePackage('pixel');

export function stored(local: boolean, extraSpaces = 0) {
  const s = smallState();
  for (let i = 0; i < extraSpaces; i++) s.spaces.push({ ...s.spaces[0], id: 'extra' + i, name: 'Extra ' + i });
  Object.assign(s.settings, {
    pageToolbar: true, sidebarPinnedOpen: true,
    toolbarPins: ['personal', 'office'].map(profile => JSON.stringify({ profile, name: profile, id: profile })),
  });
  Object.assign(s.spaces[0], { theme: home.id, profile: 'personal' });
  Object.assign(s.spaces[1], { theme: work.id, profile: 'office' });
  s.activeSpaceByWindow[W] = local ? 'work' : 'home';
  s.tabs[13].active = !local;
  Object.assign(s.tabs[21], { active: local, url: 'margin://settings', title: 'Settings' });
  return toStorage(s, ['spaces', 'pins', 'folders', 'archive', 'settings', 'tabs', 'tabSpace', 'activeSpaceByWindow', 'favicons'], s.openTabsBy);
}

/** `more`: features no OS has yet, for what comes with them (support/app-platform.ts LATER_FEATURES). `own`: another
 *  library than the small one, or another theme than Margin's first. A test that plays Margin's core sets the page's
 *  `answer`: each request goes to it, and its result is the answer. */
export async function mountOverlay(page: Page, extraSpaces = 0, os: 'mac' | 'windows' = 'mac', own: { state?: object, theme?: any, more?: readonly Feature[], madeThemes?: readonly object[] } = {}) {
  await page.route('**/*', route => route.abort());
  await page.setContent(html);
  await page.evaluate(({ state, theme, clean, windowId, os, features, browsers, shortcuts, madeThemes }) => {
    const w = window as any;
    w.requests = [];
    w.send = (type: string, data: object) => w.marginApp.receive(JSON.stringify({ type, ...data }));
    w.webkit = { messageHandlers: { margin: { postMessage: async (m: any) => {
      if (m.op === 'hello') return {
        host: 'app-window', windowId, profile: 'P1', browser: 'safari', mode: 'fullscreen',
        platform: { browser: 'safari', os, app: true, features, browsers },
        shortcuts, state, theme, clean, madeThemes, windows: [{ windowId, state: 'fullscreen', focused: true }],
        pageHosted: true, pageState: 'shown', marginPage: null, hostedFrame: [260, 40, 1012, 632],
      };
      if (m.op === 'ready') w.ready = true;
      if (m.op === 'layout') w.laidOut = m.geometry ?? JSON.parse(m.json);
      if (m.op === 'pointerWant') w.wanted = m;
      if (m.op === 'hits') w.hits = m.rects ?? JSON.parse(m.json).rects;
      if (m.op === 'focus') w.keys = m.on ?? JSON.parse(m.json).on;
      if (m.op === 'cover') return true;
      if (m.op === 'themePackage') return w.themePackage?.(m.id) ?? null;
      if (m.op === 'send') { w.requests.push(m); return JSON.stringify({ ok: true, result: await w.answer?.(m) ?? {} }); }
      if (m.op === 'log' && m.level === 'error') throw new Error(m.text);
      return null;
    } } } };
  }, {
    // (Margin's own first theme with what its build made of it, as Margin.app says it; the others the page cleans itself.)
    madeThemes: own.madeThemes, state: own.state ?? stored(false, extraSpaces), theme: own.theme ?? home, clean: cleanBuiltin(own.theme ?? home), windowId: W, os,
    features: [...(os === 'mac' ? MAC_FEATURES : WINDOWS_FEATURES), ...(own.more ?? [])], browsers: PAGE_BROWSERS, shortcuts: shortcuts[os],
  });
  await page.addScriptTag({ content: script });
  await page.waitForFunction(() => (window as any).ready);
}
