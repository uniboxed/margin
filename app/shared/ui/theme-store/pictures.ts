// Written by scripts/theme-pictures.ts with the pictures beside it, never by hand: what each built-in theme's pictures
// were drawn from (tests/theme-pictures.test.ts), and its own two colours, for the back of its card in the store.
export type PictureFacts = { hash: string, light: { paper: string, ink: string }, dark: { paper: string, ink: string } };
export const BUILTIN_PICTURES: Readonly<Record<string, PictureFacts>> = Object.freeze({
  arcadia: { hash: '5a6ce51e47878274', light: { paper: '#cdd0ee', ink: '#11121f' }, dark: { paper: '#434663', ink: '#ffffff' } },
  neubrutalism: { hash: '2b25c79c6625b226', light: { paper: '#f7dc90', ink: '#1d1b16' }, dark: { paper: '#16151a', ink: '#f2eee3' } },
  pixel: { hash: 'a836d0bdbdcd5e18', light: { paper: '#f3eee2', ink: '#2b2340' }, dark: { paper: '#1d1b36', ink: '#eceaf7' } },
  'liquid-glass': { hash: 'fb986cef9daedeac', light: { paper: '#ecf3f8', ink: '#000000' }, dark: { paper: '#1f252d', ink: '#ffffff' } },
  material: { hash: '49211b514b7cae1f', light: { paper: '#e5e6e7', ink: '#202322' }, dark: { paper: '#242727', ink: '#dedcdf' } },
  blocks: { hash: 'f7529f12eac739b1', light: { paper: '#ffffff', ink: '#0c0c0e' }, dark: { paper: '#0c0c0e', ink: '#ffffff' } },
  crowd: { hash: '0a508b8cd7b6b0a4', light: { paper: '#f1edec', ink: '#1d2026' }, dark: { paper: '#242123', ink: '#eceef2' } },
  fluent: { hash: '7191388609472413', light: { paper: '#dbe4f1', ink: '#1b1b1b' }, dark: { paper: '#212a34', ink: '#ffffff' } },
  adwaita: { hash: '19c65892b88382a4', light: { paper: '#e6e8ed', ink: '#000006' }, dark: { paper: '#2c2f35', ink: '#ffffff' } },
  carbon: { hash: 'a1157f41798d22a3', light: { paper: '#fafcff', ink: '#161616' }, dark: { paper: '#16181b', ink: '#f4f4f4' } },
  shadcn: { hash: '6bed8875ce24846d', light: { paper: '#f7f7f7', ink: '#0a0a0a' }, dark: { paper: '#101012', ink: '#fafafa' } },
  'one-ui': { hash: '115c097e51985c64', light: { paper: '#ffffff', ink: '#0a0a0c' }, dark: { paper: '#1b1c20', ink: '#fafafc' } },
  dots: { hash: 'd408237e06a2e426', light: { paper: '#fbfbfc', ink: '#0b0b0c' }, dark: { paper: '#1b1b1d', ink: '#ededee' } },
  metro: { hash: '6ea43b65a6474779', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#000000', ink: '#ffffff' } },
  aqua: { hash: '3c1445e049f29c5a', light: { paper: '#ffffff', ink: '#111111' }, dark: { paper: '#1d1e21', ink: '#f0f0f2' } },
  aero: { hash: '24c977ebe226e869', light: { paper: '#d9ecf6', ink: '#0b1a2b' }, dark: { paper: '#385464', ink: '#f2f8ff' } },
  luna: { hash: '9b2484a8eceb2817', light: { paper: '#d9e2f8', ink: '#1c3f94' }, dark: { paper: '#262c42', ink: '#c9d8ff' } },
  gray: { hash: 'ba81a25a4e624e41', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#1d1d1f', ink: '#ececee' } },
});
