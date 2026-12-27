// Written by scripts/theme-pictures.ts with the pictures beside it, never by hand: what each built-in theme's pictures
// were drawn from (tests/theme-pictures.test.ts), and its own two colours, for the back of its card in the store.
export type PictureFacts = { hash: string, light: { paper: string, ink: string }, dark: { paper: string, ink: string } };
export const BUILTIN_PICTURES: Readonly<Record<string, PictureFacts>> = Object.freeze({
  arcadia: { hash: '1b319e6f4ed07116', light: { paper: '#cdd0ee', ink: '#11121f' }, dark: { paper: '#434663', ink: '#ffffff' } },
  neubrutalism: { hash: '514220b08281d5dd', light: { paper: '#f7dc90', ink: '#1d1b16' }, dark: { paper: '#16151a', ink: '#f2eee3' } },
  pixel: { hash: '7af1d3ca4b371b0a', light: { paper: '#f3eee2', ink: '#2b2340' }, dark: { paper: '#1d1b36', ink: '#eceaf7' } },
  'liquid-glass': { hash: '2663a9e110be17dd', light: { paper: '#ecf3f8', ink: '#000000' }, dark: { paper: '#1f252d', ink: '#ffffff' } },
  material: { hash: '6b22ad5746e8e8b9', light: { paper: '#e5e6e7', ink: '#202322' }, dark: { paper: '#242727', ink: '#dedcdf' } },
  blocks: { hash: 'e81b433d9d9f8755', light: { paper: '#ffffff', ink: '#0c0c0e' }, dark: { paper: '#0c0c0e', ink: '#ffffff' } },
  crowd: { hash: '5ade1188aa7d252b', light: { paper: '#f1edec', ink: '#1d2026' }, dark: { paper: '#242123', ink: '#eceef2' } },
  fluent: { hash: 'd7fedb4e7c0ed032', light: { paper: '#dbe4f1', ink: '#1b1b1b' }, dark: { paper: '#212a34', ink: '#ffffff' } },
  adwaita: { hash: '4788dea8415b3c3b', light: { paper: '#e6e8ed', ink: '#000006' }, dark: { paper: '#2c2f35', ink: '#ffffff' } },
  carbon: { hash: '7af2fae6da0f8353', light: { paper: '#fafcff', ink: '#161616' }, dark: { paper: '#16181b', ink: '#f4f4f4' } },
  shadcn: { hash: '49a6fcae0a921729', light: { paper: '#f7f7f7', ink: '#0a0a0a' }, dark: { paper: '#101012', ink: '#fafafa' } },
  'one-ui': { hash: '56a9609a64000fed', light: { paper: '#ffffff', ink: '#0a0a0c' }, dark: { paper: '#1b1c20', ink: '#fafafc' } },
  dots: { hash: '6cbdda7b36e68062', light: { paper: '#fbfbfc', ink: '#0b0b0c' }, dark: { paper: '#1b1b1d', ink: '#ededee' } },
  metro: { hash: 'd079b9626a02c4d6', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#000000', ink: '#ffffff' } },
  aqua: { hash: '128ba0f6272a84d1', light: { paper: '#ffffff', ink: '#111111' }, dark: { paper: '#1d1e21', ink: '#f0f0f2' } },
  aero: { hash: '0322235a964f0e1e', light: { paper: '#d9ecf6', ink: '#0b1a2b' }, dark: { paper: '#385464', ink: '#f2f8ff' } },
  luna: { hash: 'ec311b1d8d16bd97', light: { paper: '#d9e2f8', ink: '#1c3f94' }, dark: { paper: '#262c42', ink: '#c9d8ff' } },
  gray: { hash: '0f1ce9d9278e3bf6', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#1d1d1f', ink: '#ececee' } },
});
