import { DEFAULT_BROWSER, type PageBrowser } from '../platform.ts';
import { browserList } from '../browsers/needs.ts';
import type { Condition } from './table.ts';

export function conditions(s: any, features: any, spaces: any[], browsers: readonly PageBrowser[]): Record<Condition, boolean> {
  const setup = browserList(s.browserSetup);
  const used = spaces.length ? spaces : [{ browser: s.browserSetup?.chosen ?? DEFAULT_BROWSER }];
  const uses = (tabbed: boolean) => used.some(sp => browsers.find(b => b.id === (sp.browser || DEFAULT_BROWSER))?.tabbed === tabbed);
  const usesTabs = uses(true);
  return {
    manyThemes: new Set(used.map(sp => sp.theme || s.theme)).size > 1,
    ticks: !!features.haptics && s.browserSetup?.ticks !== false,
    usesTabs, usesWindows: uses(false),
    manyProfiles: new Set(used.map(sp => [sp.browser || DEFAULT_BROWSER, sp.profile || ''].join(':'))).size > 1,
    takesLinks: usesTabs && s.defaultBrowser === true,
    manyPlaces: spaces.length > 1 && setup.reduce((n, b) => n + (b.installed ? Math.max(1, b.profiles ?? 0, b.names?.length ?? 0) : 0), 0) > 1,
  };
}

export function valueOf(id: string, s: any, fallback: unknown) {
  switch (id) {
    case 'trackpadTicks': return s.swipeFeedback !== 'off' || s.pickerFeedback !== 'off';
    case 'nestTabs': return s.nestWebTabs !== false || s.nestAppTabs !== false;
    case 'favoritesScope': return s.favoritesScope !== 'profile';
    case 'whenQuit': return s.askBeforeQuit !== false ? 'ask' : s.appsAtQuit === 'keep' ? 'keep' : 'quit';
    case 'updateDownloads': return s.updates?.byItself !== false;
    case 'updateChannel': return s.updates?.channel ?? fallback;
    case 'openAtSignIn': return s.openAtSignIn === true && !s.openAtSignInTurnedOff;
    default: return s[id] ?? fallback;
  }
}
