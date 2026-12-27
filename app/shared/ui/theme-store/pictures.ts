// Written by scripts/theme-pictures.ts with the pictures beside it, never by hand: what each built-in theme's pictures
// were drawn from (tests/theme-pictures.test.ts), and its own two colours, for the back of its card in the store.
export type PictureFacts = { hash: string, light: { paper: string, ink: string }, dark: { paper: string, ink: string } };
export const BUILTIN_PICTURES: Readonly<Record<string, PictureFacts>> = Object.freeze({
  arcadia: { hash: '4db391c59da4899c', light: { paper: '#cdd0ee', ink: '#11121f' }, dark: { paper: '#434663', ink: '#ffffff' } },
  neubrutalism: { hash: '255a1081d1ec1430', light: { paper: '#f7dc90', ink: '#1d1b16' }, dark: { paper: '#16151a', ink: '#f2eee3' } },
  pixel: { hash: 'b39c7d1e9b407b20', light: { paper: '#f3eee2', ink: '#2b2340' }, dark: { paper: '#1d1b36', ink: '#eceaf7' } },
  'liquid-glass': { hash: '7006e6f97789c3cd', light: { paper: '#ecf3f8', ink: '#000000' }, dark: { paper: '#1f252d', ink: '#ffffff' } },
  material: { hash: 'f6f06b8f7a97e929', light: { paper: '#e5e6e7', ink: '#202322' }, dark: { paper: '#242727', ink: '#dedcdf' } },
  blocks: { hash: 'ff1f3b9cee8e7729', light: { paper: '#ffffff', ink: '#0c0c0e' }, dark: { paper: '#0c0c0e', ink: '#ffffff' } },
  crowd: { hash: '87a606f99f14cf08', light: { paper: '#f1edec', ink: '#1d2026' }, dark: { paper: '#242123', ink: '#eceef2' } },
  fluent: { hash: '56b0af9e5ccfe6aa', light: { paper: '#dbe4f1', ink: '#1b1b1b' }, dark: { paper: '#212a34', ink: '#ffffff' } },
  adwaita: { hash: '671c3daabb0d518e', light: { paper: '#e6e8ed', ink: '#000006' }, dark: { paper: '#2c2f35', ink: '#ffffff' } },
  carbon: { hash: 'ac83d1963417b493', light: { paper: '#fafcff', ink: '#161616' }, dark: { paper: '#16181b', ink: '#f4f4f4' } },
  shadcn: { hash: 'fa599341d376cdb5', light: { paper: '#f7f7f7', ink: '#0a0a0a' }, dark: { paper: '#101012', ink: '#fafafa' } },
  'one-ui': { hash: '6136acc36081ba07', light: { paper: '#ffffff', ink: '#0a0a0c' }, dark: { paper: '#1b1c20', ink: '#fafafc' } },
  dots: { hash: '84bc298e7aefb233', light: { paper: '#fbfbfc', ink: '#0b0b0c' }, dark: { paper: '#1b1b1d', ink: '#ededee' } },
  metro: { hash: '81751d52ed3f955a', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#000000', ink: '#ffffff' } },
  aqua: { hash: '896633da71879f7a', light: { paper: '#ffffff', ink: '#111111' }, dark: { paper: '#1d1e21', ink: '#f0f0f2' } },
  aero: { hash: '736e2dfc177cbf76', light: { paper: '#d9ecf6', ink: '#0b1a2b' }, dark: { paper: '#385464', ink: '#f2f8ff' } },
  luna: { hash: 'a83db0dcab7ae01b', light: { paper: '#d9e2f8', ink: '#1c3f94' }, dark: { paper: '#262c42', ink: '#c9d8ff' } },
  gray: { hash: '19c9893beba5fc16', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#1d1d1f', ink: '#ececee' } },
});
