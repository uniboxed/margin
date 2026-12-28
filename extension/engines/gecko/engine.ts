// Gecko's own modules, as shared code reaches them (`#engine`: scripts/build.ts; unbuilt, extension/shared/any-engine.ts).
// What another engine has is null here, so its code isn't in this build. (new-tabs-page.ts is a content script of its own:
// manifest.json.)
import { forgetClosedWindow } from './closed-windows.ts';

export const engine = { onboarding: null, newTabHint: null, hostedNavigation: null, keepForeground: null, forgetClosedWindow, reachPageOpen: null };
