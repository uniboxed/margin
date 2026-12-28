// Safari's own modules, as shared code reaches them (`#engine`: scripts/build.ts; unbuilt,
// extension/shared/any-engine.ts). What another engine has is null here, so its code isn't in this build.
import * as onboarding from './onboarding.ts';
import * as newTabHint from './newtab-hint.ts';
import { keepForeground } from './foreground.ts';

// Safari can turn the service worker's HTML response after this redirect into a
// download. Open the homepage directly. Leave paths, queries and other hosts alone.
function hostedNavigation<T extends { url?: string }>(request: T): T {
  return typeof request.url === 'string' && /^https?:\/\/youtube\.com\/?$/i.test(request.url)
    ? { ...request, url: 'https://www.youtube.com/' }
    : request;
}

export const engine = { onboarding, newTabHint, hostedNavigation, keepForeground, forgetClosedWindow: null, reachPageOpen: null };
