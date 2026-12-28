// How a switch to a space with another theme goes (Settings › Appearance, "Space transition"; Tirth, 2026-12-09: "a
// bunch of creative animations"). With the slide, unless another is chosen (2026-12-27): the space comes in already in
// its own theme, in the one slide a switch within a theme is (next-space.ts); saved as `fade`, what it was before, and
// still that where it can't come so (its theme not read yet, no slide). The others play once the slide has landed: the
// circle growing from the card, none (off: the old theme gone at once, the card still moving to its new place), or the old
// theme's picture taken apart, Margin.app's on the Mac (app/platforms/macos/shell/CoverEffects.swift: snap, cloth,
// shatter, burn, ripple), or a different one of those each time (shuffle). Melt, genie, page curl and pixels removed
// 2026-12-10 (Tirth), the fade and off added. Where the app has no cover (Margin for Windows: its view transition) or
// Metal isn't there, the circle. Pure: runs in Node.

export const SPACE_TRANSITIONS = Object.freeze(['fade', 'circle', 'off', 'snap', 'cloth', 'shatter', 'burn', 'ripple'] as const);
export type SpaceTransition = typeof SPACE_TRANSITIONS[number];
export const SHUFFLE = 'shuffle';
export type TransitionSetting = SpaceTransition | typeof SHUFFLE;
export const TRANSITION_SETTINGS: readonly TransitionSetting[] = Object.freeze([...SPACE_TRANSITIONS, SHUFFLE]);

/** Each one's name in Settings. */
export const TRANSITION_NAMES: Readonly<Record<TransitionSetting, string>> = Object.freeze({
  fade: 'With the slide',
  circle: 'Circle',
  off: 'Off',
  snap: 'Snap (turns to dust)',
  cloth: 'Cloth (pulled into the camera)',
  shatter: 'Shatter',
  burn: 'Burn',
  ripple: 'Ripple',
  shuffle: 'Shuffle (a different one each time)',
});

/** The setting as saved (`settings.spaceTransition`), one Margin knows; with the slide for none or another. */
export function transitionSetting(value: unknown): TransitionSetting {
  return typeof value === 'string' && (TRANSITION_SETTINGS as readonly string[]).includes(value) ? value as TransitionSetting : 'fade';
}

/** The app's effects (CoverEffects.swift), Shuffle's pool: the picture taken apart. */
export const COVER_EFFECTS: readonly SpaceTransition[] = Object.freeze(SPACE_TRANSITIONS.filter((t) => t !== 'circle' && t !== 'fade' && t !== 'off'));

/** Whether the setting uses the app's effects (their shaders made ahead: Shuffle, or one of them). */
export const usesEffects = (setting: unknown) => { const t = transitionSetting(setting); return t === SHUFFLE || COVER_EFFECTS.includes(t); };

/** The transition for this switch: the one chosen, or with shuffle one of the effects but the one before (`last`). */
export function pickTransition(setting: unknown, last: string | null = null, random: () => number = Math.random): SpaceTransition {
  const chosen = transitionSetting(setting);
  if (chosen !== SHUFFLE) return chosen;
  const pool = COVER_EFFECTS.filter((t) => t !== last);
  const r = random();
  const i = Math.min(pool.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * pool.length)));
  return pool[i];
}
