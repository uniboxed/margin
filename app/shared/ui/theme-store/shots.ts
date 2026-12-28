// The pictures the theme store has of each built-in theme (scripts/theme-pictures.ts draws them, scripts/build.ts puts
// them in Margin.app's `pictures/`): the store's card, then the ones of the theme's own page.
export const PICTURE_MODES = ['light', 'dark'] as const;
export type PictureMode = typeof PICTURE_MODES[number];
export const PICTURE_SHOTS = ['card', 'window', 'sidebar', 'palette', 'split', 'settings'] as const;
export type PictureShot = typeof PICTURE_SHOTS[number];

type Box = { x: number, y: number, width: number, height: number };
/** Each shot: the window it's drawn in, and the part of it that's shown (all of it with none). `card`: a small window, so
 *  that the theme fills the store's small picture. */
export const SHOT_VIEW: Readonly<Record<PictureShot, { size: readonly [number, number], clip?: Box }>> = Object.freeze({
  card: { size: [768, 480] },
  window: { size: [1280, 800] },
  sidebar: { size: [1280, 800], clip: { x: 0, y: 0, width: 640, height: 400 } },
  palette: { size: [1280, 800], clip: { x: 224, y: 60, width: 832, height: 520 } },
  split: { size: [1280, 800] },
  settings: { size: [1280, 800] },
});

export const pictureName = (id: string, shot: PictureShot, mode: PictureMode) => `${id}.${shot}.${mode}.webp`;
