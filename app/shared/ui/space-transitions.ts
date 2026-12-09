// How the old theme goes as a switch to a space with another theme draws the new one (Settings › Appearance, "Space
// transition"; Tirth, 2026-12-09: "a bunch of creative animations"): the circle growing from the card (2026-12-08's), or
// the old theme's picture taken apart, Margin.app's on the Mac (app/platforms/macos/shell/CoverEffects.swift: snap,
// cloth, shatter, burn, melt, genie, curl, pixels, ripple), or a different one each time (shuffle). Where the app has no
// effects (Margin for Windows: its view transition) or Metal isn't there, the circle. Pure: runs in Node.

export const SPACE_TRANSITIONS = Object.freeze(['circle', 'snap', 'cloth', 'shatter', 'burn', 'melt', 'genie', 'curl', 'pixels', 'ripple'] as const);
export type SpaceTransition = typeof SPACE_TRANSITIONS[number];
export const SHUFFLE = 'shuffle';
export type TransitionSetting = SpaceTransition | typeof SHUFFLE;
export const TRANSITION_SETTINGS: readonly TransitionSetting[] = Object.freeze([...SPACE_TRANSITIONS, SHUFFLE]);

/** Each one's name in Settings. */
export const TRANSITION_NAMES: Readonly<Record<TransitionSetting, string>> = Object.freeze({
  circle: 'Circle',
  snap: 'Snap (turns to dust)',
  cloth: 'Cloth (pulled into the camera)',
  shatter: 'Shatter',
  burn: 'Burn',
  melt: 'Melt',
  genie: 'Genie (into the camera)',
  curl: 'Page curl',
  pixels: 'Pixels',
  ripple: 'Ripple',
  shuffle: 'Shuffle (a different one each time)',
});

/** The setting as saved (`settings.spaceTransition`), one Margin knows; the circle for none or another. */
export function transitionSetting(value: unknown): TransitionSetting {
  return typeof value === 'string' && (TRANSITION_SETTINGS as readonly string[]).includes(value) ? value as TransitionSetting : 'circle';
}

/** The transition for this switch: the one chosen, or with shuffle any but the circle and the one before (`last`). */
export function pickTransition(setting: unknown, last: string | null = null, random: () => number = Math.random): SpaceTransition {
  const chosen = transitionSetting(setting);
  if (chosen !== SHUFFLE) return chosen;
  const pool = SPACE_TRANSITIONS.filter((t) => t !== 'circle' && t !== last);
  const r = random();
  const i = Math.min(pool.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * pool.length)));
  return pool[i];
}
