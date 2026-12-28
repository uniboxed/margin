// Written by scripts/theme-pictures.ts with the pictures beside it, never by hand: what each built-in theme's pictures
// were drawn from (tests/theme-pictures.test.ts), and its own two colours, for the back of its card in the store.
export type PictureFacts = { hash: string, light: { paper: string, ink: string }, dark: { paper: string, ink: string } };
export const BUILTIN_PICTURES: Readonly<Record<string, PictureFacts>> = Object.freeze({
  arcadia: { hash: '158db181ce9765b1', light: { paper: '#cdd0ee', ink: '#11121f' }, dark: { paper: '#434663', ink: '#ffffff' } },
  'liquid-glass': { hash: '0334d127afceac15', light: { paper: '#ecf3f9', ink: '#000000' }, dark: { paper: '#1f242d', ink: '#ffffff' } },
  material: { hash: '667876ebc8b08bbc', light: { paper: '#e5e6e7', ink: '#202322' }, dark: { paper: '#242727', ink: '#dedcdf' } },
  pixel: { hash: 'ec240686d5f63eed', light: { paper: '#f3eee2', ink: '#2b2340' }, dark: { paper: '#1d1b36', ink: '#eceaf7' } },
  blocks: { hash: '1ad2c6c05cf55357', light: { paper: '#ffffff', ink: '#0c0c0e' }, dark: { paper: '#0c0c0e', ink: '#ffffff' } },
  crowd: { hash: '554b2ed4326e65c5', light: { paper: '#f1edec', ink: '#1d2026' }, dark: { paper: '#242123', ink: '#eceef2' } },
  fluent: { hash: 'e8285c67a77ce944', light: { paper: '#dbe4f1', ink: '#1b1b1b' }, dark: { paper: '#212a34', ink: '#ffffff' } },
  adwaita: { hash: '2b1281e3f0c2327c', light: { paper: '#e6e8ed', ink: '#000006' }, dark: { paper: '#2c2f35', ink: '#ffffff' } },
  carbon: { hash: 'b1382dc00a025e00', light: { paper: '#fafcff', ink: '#161616' }, dark: { paper: '#16181b', ink: '#f4f4f4' } },
  shadcn: { hash: '2ec15e1e109d68eb', light: { paper: '#f7f7f7', ink: '#0a0a0a' }, dark: { paper: '#101012', ink: '#fafafa' } },
  'one-ui': { hash: 'df0fcf776d11709f', light: { paper: '#ffffff', ink: '#0a0a0c' }, dark: { paper: '#1b1c20', ink: '#fafafc' } },
  dots: { hash: '6338eab7cc27d5e9', light: { paper: '#fbfbfc', ink: '#0b0b0c' }, dark: { paper: '#1b1b1d', ink: '#ededee' } },
  metro: { hash: '82dd3f53f35aebd7', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#000000', ink: '#ffffff' } },
  aqua: { hash: 'f29ad87256b3d4d7', light: { paper: '#ffffff', ink: '#111111' }, dark: { paper: '#1d1e21', ink: '#f0f0f2' } },
  aero: { hash: 'e7ff77578756b9b2', light: { paper: '#d9ecf6', ink: '#0b1a2b' }, dark: { paper: '#385464', ink: '#f2f8ff' } },
  luna: { hash: '3054019dc4021f24', light: { paper: '#d9e2f8', ink: '#1c3f94' }, dark: { paper: '#262c42', ink: '#c9d8ff' } },
  gray: { hash: 'b59c57a4acdc77ba', light: { paper: '#ffffff', ink: '#000000' }, dark: { paper: '#1d1d1f', ink: '#ececee' } },
});
