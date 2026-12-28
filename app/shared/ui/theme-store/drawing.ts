// A theme somebody else made, drawn for the theme store on this computer (decisions/2026-12-27-theme-drawings.md): Margin
// has no pictures of it, and one its author sent could show anything. The theme itself, checked and sanitized as at
// every load, over the same invented library Margin's own pictures are drawn from (./sample.ts), in a frame of its own
// so that its window's size, its fonts and its light or dark are the picture's and not this window's.
//
// Drawn once and still: no pointer or keys reach it, nothing in it moves, and nothing it asks goes anywhere.
import type { Host } from '../host.ts';
import { createPageHistory } from '../page-history.ts';
import { createRuntime } from '../runtime.ts';
import { loadTheme } from '../theme-loader.ts';
import { createToolbarTints } from '../toolbar-tint.ts';
import { PAGE_CSS, PAGES, sampleState } from './sample.ts';
import { SHOT_VIEW, type PictureMode } from './shots.ts';

/** The pictures of it there are: of its window, its sidebar near to, and its command bar. */
export const DRAWN_SHOTS = ['card', 'window', 'sidebar', 'palette'] as const;
export type DrawnShot = typeof DRAWN_SHOTS[number];
/** A theme's package as the app keeps it (its texts, and its files as base64). */
export type StoredPackage = { id: string, manifest: string, html: string, css: string, files: Record<string, string> };
export type Drawing = {
  /** Fills the box it's put in. Taken out of the page it's gone: a frame moved is a frame emptied (`whole`). */
  readonly el: HTMLElement,
  readonly whole: boolean,
  mode(mode: PictureMode): void,
  remove(): void,
};

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
/** What the app gave, as a package; null: not one. */
export function readPackage(text: unknown): StoredPackage | null {
  try {
    const p = typeof text === 'string' ? JSON.parse(text) : text;
    const ok = p && typeof p === 'object' && ['id', 'manifest', 'html', 'css'].every((k) => typeof p[k] === 'string') && p.files && typeof p.files === 'object';
    return ok && Object.values(p.files).every((f) => typeof f === 'string') ? p : null;
  } catch { return null; }
}

/** The host of a still drawing on this computer (`on`): the sample, its page showing, and nobody to ask. */
function sampleHost(id: string, small: boolean, on: Host['platform']): Host {
  const state = sampleState(id, {}, { small });
  return {
    platform: { ...on, features: { spaceThemes: true, nestedTabs: true, sleepTabs: 'close' } },
    windowId: 1, tabId: null, mode: 'windowed', inNewTab: false, launcher: false,
    appWindow: true, pageHosted: true, pageOutside: false, sidebarDocked: true, pageState: 'shown', pageOpening: null,
    toolbarTints: createToolbarTints(), pageHistory: createPageHistory(),
    getState: () => state, onState: () => () => {}, send: async () => undefined, perform: () => false, reportLayout: () => {},
  } as unknown as Host;
}

/** Theme `pkg` drawn as `shot` into `box`, which is in the page of `platform`'s Margin; null: it can't be (refused by the checks, or `box` left
 *  meanwhile). */
export async function drawTheme(box: HTMLElement, pkg: StoredPackage, shot: DrawnShot, mode: PictureMode, platform: Host['platform']): Promise<Drawing | null> {
  const doc = box.ownerDocument;
  const { size: [width, height], clip = { x: 0, y: 0, width, height } } = SHOT_VIEW[shot];
  const el = doc.createElement('div');
  el.style.cssText = 'position:absolute;inset:0;overflow:hidden;border-radius:inherit;visibility:hidden';
  const frame = doc.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('inert', '');
  frame.tabIndex = -1;
  frame.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;border:0;pointer-events:none;transform-origin:0 0`;
  el.append(frame);
  box.append(el);
  const inner = frame.contentDocument, win = frame.contentWindow as (Window & typeof globalThis) | null;
  if (!inner || !win) { el.remove(); return null; }

  const fit = () => {
    const k = Math.max(el.clientWidth / clip.width, el.clientHeight / clip.height);
    if (k) frame.style.transform = `scale(${k}) translate(${-clip.x}px,${-clip.y}px)`;
  };
  const sized = new (doc.defaultView as Window & typeof globalThis).ResizeObserver(fit);
  sized.observe(el);

  const style = inner.createElement('style');
  const page = inner.createElement('div');
  function dress(now: PictureMode) {
    // (Its frame's, for what a theme asks of the system (`prefers-color-scheme`), and every element's, for `light-dark()`.)
    frame.style.colorScheme = now;
    style.textContent = `:root,:root *{color-scheme:${now}!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}html,body{margin:0;height:100%;background:none}${PAGE_CSS}`;
    page.className = `sample-page${now === 'dark' ? ' dark' : ''}`;
  }
  dress(mode);
  inner.head.append(style);

  let undo = () => { sized.disconnect(); el.remove(); };
  try {
    const theme = await loadTheme({ manifest: pkg.manifest, html: pkg.html, css: pkg.css, files: Object.fromEntries(Object.entries(pkg.files).map(([path, data]) => [path, bytes(data)])) }, { document: inner });
    if (!theme.ok) { undo(); return null; }
    if (frame.contentDocument !== inner || !el.isConnected) { undo(); return null; }
    const runtime = createRuntime({ host: sampleHost(theme.id, shot === 'card', platform), theme, container: inner, onWarn: () => {} });
    const before = undo;
    undo = () => { runtime.destroy(); theme.unload(); before(); };
    page.innerHTML = PAGES.article;
    inner.querySelector('m-page')?.append(page);
    // (Where the theme says the window's own buttons go, as the app places them: ui/host-app.ts chromeRects.)
    const at = [...inner.querySelectorAll('m-window-controls')].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0 && r.height > 0);
    if (at) {
      const lights = inner.createElement('div');
      lights.className = 'sample-lights';
      lights.append(...[1, 2, 3].map(() => inner.createElement('i')));
      lights.style.cssText = `left:${at.left + Math.max(0, (at.width - 52) / 2)}px;top:${at.top + (at.height - 12) / 2}px`;
      inner.body.append(lights);
    }
    if (shot === 'palette') runtime.openPalette({ newTab: false });
  } catch {
    undo();
    return null;
  }
  fit();
  el.style.visibility = '';
  return {
    el,
    get whole() { return el.isConnected && frame.contentDocument === inner; },
    mode: dress,
    remove() { undo(); },
  };
}
