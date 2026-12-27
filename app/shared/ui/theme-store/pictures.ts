// Written by scripts/theme-pictures.ts with the pictures beside it, never by hand: what each built-in theme's pictures
// were drawn from (tests/theme-pictures.test.ts), and its own two colours, for the back of its card in the store.
export type PictureFacts = { hash: string, light: { paper: string, ink: string }, dark: { paper: string, ink: string } };
export const BUILTIN_PICTURES: Readonly<Record<string, PictureFacts>> = Object.freeze({
  arcadia: { hash: 'a21b5db627dd8f83', light: { paper: '#cdd0ee', ink: '#11121f' }, dark: { paper: '#434663', ink: '#ffffff' } },
  neubrutalism: { hash: '75be716a08c01bd6', light: { paper: '#f7dc90', ink: '#1d1b16' }, dark: { paper: '#16151a', ink: '#f2eee3' } },
  pixel: { hash: '907aadaedba52930', light: { paper: '#f3eee2', ink: '#2b2340' }, dark: { paper: '#1d1b36', ink: '#eceaf7' } },
  'liquid-glass': { hash: 'a53151cf55cbb289', light: { paper: '#ecf3f8', ink: '#000000' }, dark: { paper: '#1f252d', ink: '#ffffff' } },
  material: { hash: '9b99a61a481bfe37', light: { paper: '#e5e6e7', ink: '#202322' }, dark: { paper: '#242727', ink: '#dedcdf' } },
  blocks: { hash: 'a8d7e3a477e8d897', light: { paper: '#ffffff', ink: '#0c0c0e' }, dark: { paper: '#0c0c0e', ink: '#ffffff' } },
  crowd: { hash: '7d908cab5823f782', light: { paper: '#f1edec', ink: '#1d2026' }, dark: { paper: '#242123', ink: '#eceef2' } },
  fluent: { hash: '99dc58c790dd24a5', light: { paper: '#dbe4f1', ink: '#1b1b1b' }, dark: { paper: '#212a34', ink: '#ffffff' } },
  adwaita: { hash: '3839df83675a9cfa', light: { paper: '#e6e8ed', ink: '#000006' }, dark: { paper: '#2c2f35', ink: '#ffffff' } },
  carbon: { hash: 'ffab412bcd1a5e07', light: { paper: '#fafcff', ink: '#161616' }, dark: { paper: '#16181b', ink: '#f4f4f4' } },
  shadcn: { hash: '7fe26ad8d052746c', light: { paper: '#f7f7f7', ink: '#0a0a0a' }, dark: { paper: '#101012', ink: '#fafafa' } },
  'one-ui': { hash: '5444761cdd76fe49', light: { paper: '#ffffff', ink: '#0a0a0c' }, dark: { paper: '#1b1c20', ink: '#fafafc' } },
  dots: { hash: '03b3e660252c9f70', light: { paper: '#fbfbfc', ink: '#0b0b0c' }, dark: { paper: '#1b1b1d', ink: '#ededee' } },
  metro: { hash: 'bd2f2f75d4c3484c', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#000000', ink: '#ffffff' } },
  aqua: { hash: '3e6315a97afbef57', light: { paper: '#ffffff', ink: '#111111' }, dark: { paper: '#1d1e21', ink: '#f0f0f2' } },
  aero: { hash: 'f0bfb21ddb70daef', light: { paper: '#d9ecf6', ink: '#0b1a2b' }, dark: { paper: '#385464', ink: '#f2f8ff' } },
  luna: { hash: '64daae9c0931acb4', light: { paper: '#d9e2f8', ink: '#1c3f94' }, dark: { paper: '#262c42', ink: '#c9d8ff' } },
  gray: { hash: 'd900148e3b5db22e', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#1d1d1f', ink: '#ececee' } },
});
