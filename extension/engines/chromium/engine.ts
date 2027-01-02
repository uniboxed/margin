// Chromium's own modules, as shared code reaches them (`#engine`: scripts/build.ts; unbuilt,
// extension/shared/any-engine.ts). What another engine has is null here, so its code isn't in this build.
// (Its "Margin full screen" (fullscreen.ts) went with the hosted design: Margin.app places the windows it hosts, and the
// person's own windows are the browser's: decisions/2026-12-18-chromium-old-fullscreen-removed.md.)
import { reachPageOpen } from './new-tabs.ts';

export const engine = { onboarding: null, newTabHint: null, hostedNavigation: null, keepForeground: null, forgetClosedWindow: null, reachPageOpen };
