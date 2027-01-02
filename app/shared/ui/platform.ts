// What Margin's page is told of the app it's in (its hello's `platform`, margin-core page/hello.rs): the features its OS's
// app has, the browsers a page can be of, the OS for its keys and words. Shared code asks a feature or a browser's
// `engine` by name, never "is this the Mac" (docs/EXTENDING.md; tests/one-table.test.ts).

/** What an OS's app can do that not every one does (margin-core page/features.rs, which tests/one-table.test.ts compares). */
export const FEATURES = ['briefAi', 'pageToolbar', 'haptics', 'spaceTransitions', 'liveResize', 'fillsPanes', 'pip', 'appDock',
  'browserChoice', 'saveMemory', 'defaultBrowser', 'quickWindows', 'privateWindows', 'openAtSignIn', 'themeStore', 'windowHover', 'mediaFolders',
  'easelFiles', 'bareCards', 'themeScheme', 'windowLook', 'ask', 'themeChanges', 'updates', 'errorReports', 'importing', 'firstStart', 'addOns'] as const;
export type Feature = typeof FEATURES[number];

/** A browser a page can be of (app/engines/browsers). `tabbed`: a space's pages are tabs of one window of it (Safari). `bundle`: the app whose icon a page of its has while it opens. */
export type PageBrowser = { id: string, name: string, engine: string, tabbed: boolean, bundle?: string };

/** The browser of a space or page that says none (app/engines/browsers `DEFAULT`). */
export const DEFAULT_BROWSER = 'safari';

/** The OS a hello names, as the page's keys and words ask it: `mac`, `win`, another by its own name; the Mac's when it says none. */
export const osName = (v: unknown) => (v === 'windows' ? 'win' : typeof v === 'string' && /^[a-z]{1,20}$/.test(v) ? v : 'mac');

/** The hello's browsers, checked. */
export function browsersOf(v: unknown): PageBrowser[] {
  if (!Array.isArray(v)) return [];
  return v.filter((b) => b && [b.id, b.name, b.engine].every((s) => typeof s === 'string' && s.length > 0 && s.length <= 40))
    .slice(0, 20).map((b) => ({ id: b.id, name: b.name, engine: b.engine, tabbed: b.tabbed === true, ...(typeof b.bundle === 'string' && b.bundle.length <= 255 ? { bundle: b.bundle } : {}) }));
}
