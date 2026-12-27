// The pictures the theme store has of each built-in theme (scripts/theme-pictures.ts draws them, scripts/build.ts puts
// them in Margin.app's `pictures/`): the store's card, then the ones of the theme's own page.
export const PICTURE_MODES = ['light', 'dark'] as const;
export type PictureMode = typeof PICTURE_MODES[number];
export const PICTURE_SHOTS = ['card', 'window', 'sidebar', 'palette', 'split', 'settings'] as const;
export type PictureShot = typeof PICTURE_SHOTS[number];

export const pictureName = (id: string, shot: PictureShot, mode: PictureMode) => `${id}.${shot}.${mode}.webp`;
