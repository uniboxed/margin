// The menu in Edit Space and Create a Space uses opaque choices. Only a currently offered choice
// is resolved into browser and profile ids when saving. A disconnected selection stays visible.
import { browserList, browserState, type BrowserFacts } from './needs.ts';

export type Place = { id: string, name: string, icon?: string, browser: string, profile: string | null, disconnected?: boolean };
export const SAME = '@settings';
type Space = { browser?: string, profile?: string | null, ownBrowser?: boolean };

export function placesFor(b: BrowserFacts, selected?: string | null): Place[] {
  const short = b.short || b.name, names = b.names ?? [];
  const profile = (p: {id: string, name: string}) => ({ id: b.id + ':' + p.id, name: short + ' · ' + p.name, browser: b.id, profile: p.id, icon: b.icon });
  if (names.length > 1) return names.map(profile);
  return [{ id: b.id, name: short, browser: b.id, profile: selected && names[0]?.id === selected ? selected : null, icon: b.icon }];
}

export function spacePlaces(setup: any, sp?: Space | null, picked?: unknown) {
  const browsers = browserList(setup);
  const chosen = browsers.find(b => b.id === setup?.chosen);
  if (!chosen) return null;
  const ready = browsers.filter(b => browserState(b) === 'ready');
  const options = ready.flatMap(b => placesFor(b, b.id === sp?.browser ? sp.profile : null));
  let stored = options.find(o => o.browser === sp?.browser && o.profile === (sp.profile ?? null));
  if (sp?.ownBrowser && !stored && sp.browser && !sp.profile) stored = options.find(o => o.browser === sp.browser);
  if (sp?.ownBrowser && !stored && sp.browser) {
    const browser = browsers.find(b => b.id === sp.browser);
    stored = { id: '@gone', name: (browser?.short || browser?.name || sp.browser) + ' (not connected)', icon: browser?.icon,
      browser: sp.browser, profile: sp.profile ?? null, disconnected: true };
    options.push(stored);
  }
  const list: Place[] = [{ id: SAME, name: 'Same as Settings (' + (chosen.short || chosen.name) + ')', browser: chosen.id, profile: setup.chosenProfile ?? null, icon: chosen.icon }, ...options];
  const current = list.find(o => o.id === picked) ?? (sp?.ownBrowser && stored || list[0]);
  return { list, id: current.id, name: current.id === SAME ? 'Same as Settings' : current.name, available: options.length > 1 || !!sp?.ownBrowser };
}

export function placePatch(setup: any, sp: Space | null, id: string) {
  const place = spacePlaces(setup, sp)?.list.find(p => p.id === id);
  if (!place || place.disconnected) return null;
  return { browser: place.browser, profile: place.profile, ownBrowser: place.id !== SAME };
}
