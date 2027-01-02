// Margin's icon: a tile with a round opening onto an empty sky. Dawn is the logo; the others are for the person to choose
// from (Settings › Appearance › App icon). The pictures are made from this list (`npm run icons`, scripts/make-icons.ts):
// a sky is a CSS gradient's stops from top to bottom, `tile` what's around the opening. An id is saved: never changed.
export type AppIcon = { id: string, name: string, sky: string, tile: string };
export const APP_ICONS: readonly AppIcon[] = [
  { id: 'dawn', name: 'Dawn', sky: '#0a1330,#17306a 22%,#3f72cc 45%,#86b4f7 64%,#cfe1fa 82%,#fbf3e8', tile: '#fbf4e6' },
  { id: 'noon', name: 'Noon', sky: '#2a6fe0,#6ea8fb 45%,#b9d7ff 78%,#eef6ff', tile: '#ffffff' },
  { id: 'sunset', name: 'Sunset', sky: '#2b2a6b,#7a4a9e 32%,#e0708f 60%,#ffb37a 82%,#ffe9b8', tile: '#fff3e4' },
  { id: 'pink-hour', name: 'Pink Hour', sky: '#5a6fc9,#a99be0 38%,#f3b6cf 68%,#ffe6dc', tile: '#fff4f2' },
  { id: 'dusk', name: 'Dusk', sky: '#0b0d24,#2a2560 34%,#6d4a9c 60%,#c98ab8 82%,#f6cfd0', tile: '#f4eefb' },
  { id: 'night', name: 'Night', sky: '#030407,#0a1024 40%,#16244e 72%,#33508f', tile: '#fbf4e6' },
  { id: 'midnight', name: 'Midnight', sky: '#000000,#05060c 55%,#101a33', tile: '#ffffff' },
  { id: 'fog', name: 'Fog', sky: '#a9b6c8,#c9d2de 45%,#e6eaf0 80%,#f8f9fb', tile: '#ffffff' },
  { id: 'snow', name: 'Snow', sky: '#c4d3ea,#dfe8f5 50%,#ffffff', tile: '#ffffff' },
  { id: 'before-rain', name: 'Before Rain', sky: '#262d3a,#566274 42%,#97a3b3 74%,#d6dbe2', tile: '#eef1f5' },
  { id: 'sea-light', name: 'Sea Light', sky: '#052a3a,#0e6379 38%,#4fb5bd 66%,#c6efe6 88%,#f3fbf4', tile: '#eefaf6' },
  { id: 'north', name: 'North', sky: '#03110f,#0a3a34 36%,#1f8f6c 64%,#9ff0bd 86%,#effde9', tile: '#f2fbf3' },
  { id: 'forest', name: 'Forest', sky: '#0b1f18,#24573f 40%,#74a878 70%,#dcecc8', tile: '#f6f7ea' },
  { id: 'desert', name: 'Desert', sky: '#3b5b9a,#9db1cf 40%,#ecd2b0 70%,#e9a86f', tile: '#fdf3e6' },
  { id: 'harvest', name: 'Harvest', sky: '#3a1a1e,#8c3a2c 38%,#e08a3c 68%,#ffe09a', tile: '#fff5df' },
  { id: 'ember', name: 'Ember', sky: '#12060a,#4a1020 42%,#b52f34 72%,#ff9c6b', tile: '#fff0e8' },
  { id: 'lilac', name: 'Lilac', sky: '#4b3f95,#8f7ddb 40%,#cfc0f7 72%,#f7f1ff', tile: '#f7f3ff' },
  { id: 'rose', name: 'Rose', sky: '#7a1f4a,#d6588a 40%,#f8acc4 72%,#fff0f2', tile: '#fff3f5' },
  { id: 'lemon', name: 'Lemon', sky: '#d79a12,#ffd23f 42%,#ffeb95 74%,#fffbe6', tile: '#fffdf0' },
  { id: 'clay', name: 'Clay', sky: '#5b4a3a,#a08a72 42%,#d8c7ae 74%,#f7efe2', tile: '#fbf6ec' },
];
export const APP_ICON = 'dawn';
/** Its picture in the app's UI folder (scripts/build.ts). */
export const appIconPicture = (id: string) => `pictures/app-icon-${id}.webp`;
/** The one chosen: Margin's own for none, or for one this version doesn't have. */
export const appIconOf = (saved: unknown): AppIcon => APP_ICONS.find((i) => i.id === saved) ?? APP_ICONS[0];
