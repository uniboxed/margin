// The themes Margin ships as HTML and CSS packages (app/shared/ui/themes/<id>/
// theme.json, theme.html, theme.css: ui/theme-loader.ts loads them). Plain
// data, so the background can check a package theme's id without loading the
// UI code. Arcadia (the default) first.
//
// The looks: themes drawn on Arcadia's own window, not packages of their own. Such a theme's folder holds a style sheet
// (look.css) laid over Arcadia's and the parts of the window it draws its own way (parts/: scripts/look-parts.ts), with its
// theme.json and fonts; its package is put together as it's built (scripts/build.ts: Arcadia's template and rules, then
// looks/base.css, looks/bar.css and looks/across.css for the ones with a bar across the window, and the look's own; its parts
// in place of Arcadia's). So each has all of Arcadia: the Library, Create a Space, its motion, every setting and every later
// fix. What a look can have, each a class on its window (looks/base.css, looks/bar.css, looks/across.css):
// `bar`: Arcadia's top row and the address in a bar across the window; `strip`: a bar of its own there instead, with what
// it likes in it (its parts/sidebar.html); `foot`: the bottom row across the window's bottom, a taskbar; `side`: a column of
// its own down the window's edge across from the sidebar, a dock; `lid`: a strip of its own on the page's box; `title`: the
// space's name over the favorites; `rows`: favorites as rows with their names, up to six; `names`: spaces' names at the
// bottom; `cards`: rows on cards of the look's own colour, whatever the space's background; `sites`: its tabs marked by
// their sites; `lozenge`: with Margin's toolbar over the page, its sidebar button is a Mac's lozenge at the far end of its title bar.
export interface Look { bar?: boolean, strip?: boolean, foot?: boolean, side?: boolean, lid?: boolean, title?: boolean, rows?: boolean, names?: boolean, cards?: boolean, sites?: boolean, lozenge?: boolean }
export const ARCADIA_LOOKS: Readonly<Record<string, Look>> = Object.freeze({
  'liquid-glass': { title: true, cards: true },
  material: { strip: true, cards: true },
  pixel: { cards: true },
  blocks: { lid: true, cards: true },
  crowd: { strip: true, sites: true },
  fluent: { strip: true, foot: true },
  adwaita: { bar: true, title: true, rows: true },
  carbon: { strip: true, cards: true },
  shadcn: { bar: true, title: true, names: true },
  'one-ui': { foot: true, lid: true, cards: true },
  dots: { cards: true },
  metro: { title: true },
  aqua: { strip: true, foot: true, cards: true, lozenge: true },
  aero: { strip: true, foot: true, rows: true, cards: true },
  luna: { strip: true, foot: true, rows: true, cards: true },
  gray: { bar: true, foot: true, rows: true, cards: true },
  omarchy: { strip: true, cards: true },
  ubuntu: { strip: true, lid: true, cards: true },
  plasma: { strip: true, foot: true, cards: true },
  platinum: { foot: true, lid: true, cards: true },
  macintosh: { strip: true, lid: true, cards: true },
  nextstep: { side: true, lid: true, cards: true },
  beos: { cards: true },
  dos: { strip: true, foot: true, lid: true },
  linear: { lid: true },
  vercel: { strip: true },
  airbnb: { strip: true, cards: true },
  duolingo: { lid: true, cards: true },
  'teenage-engineering': { cards: true },
  raycast: { cards: true },
});
export const PACKAGE_THEMES: readonly string[] = Object.freeze(['arcadia', ...Object.keys(ARCADIA_LOOKS)]);
/** The built-ins whose window has the address, Back, Forward and Reload in a bar of its own over the page while the sidebar is
 *  docked, and so start with the toolbar shown (ui/toolbar-shown.ts). Hidden there (`m-bar-away` on the root), the whole bar
 *  goes, its title bar too: what's in it is in the sidebar, as while that's out over the page. The core has it from the
 *  build's table (ui/theme-fields.ts `fieldTable`). */
export const OWN_TOOLBAR: readonly string[] = Object.freeze(['material', 'blocks', 'crowd', 'fluent', 'adwaita', 'carbon', 'shadcn', 'one-ui',
  'aqua', 'aero', 'luna', 'gray', 'ubuntu', 'plasma', 'platinum', 'macintosh', 'linear', 'vercel', 'airbnb', 'duolingo']);
/** The window a made theme is drawn on (ui/theme-made.ts): put together as the looks are, with nothing of its own, and in no list
 *  of themes. What was asked for is laid over it. */
export const BLANK: readonly string[] = Object.freeze(['blank']);
/** Its sidebar has every shape a window can have (blank/parts/sidebar.html); its root only the classes of the one asked for. */
export const BLANK_SHAPES: Look = Object.freeze({ strip: true, foot: true, side: true, lid: true, title: true, rows: true, names: true });
/** The icon sets a made theme can have, each one a look draws already (`plain`: the ones the blank window comes with). */
export const ICON_SETS: Readonly<Record<string, string>> = Object.freeze({ plain: 'linear', thin: 'ubuntu', round: 'duolingo', square: 'omarchy', solid: 'crowd', etched: 'nextstep', dots: 'dots', pixel: 'pixel', sketch: 'blank' });
/** A made theme's own id: what somebody asked for, drawn on the blank window or on a built-in (its `base`). */
export const MADE_ID = /^made-[a-z0-9]{1,36}$/;
/** Whether Margin's own files have theme `id`: one of the built-ins, or the window under a made one. */
export const isPackaged = (id: unknown): boolean => typeof id === 'string' && (PACKAGE_THEMES.includes(id) || BLANK.includes(id));
/** Whether theme `id` is drawn with Arcadia's template (Arcadia, or a look on it): what Margin draws for that template
 *  (its compact menus, bar over the page, Library panels) it draws for these too. */
export const arcadiaBuilt = (id: unknown): boolean => id === 'arcadia' || (typeof id === 'string' && (Object.hasOwn(ARCADIA_LOOKS, id) || BLANK.includes(id)));
// Their names, as Settings' theme picker shows them (ui/settings-form.ts): what each is like. Ids never change: spaces keep them.
export const PACKAGE_THEME_NAMES = Object.freeze({ arcadia: 'Arcadia', 'liquid-glass': 'Liquid Glass', material: 'Material', pixel: '8-Bit',
  blocks: 'Mondrian', crowd: 'Transit Map', fluent: 'Windows 11', adwaita: 'GNOME', carbon: 'IBM Carbon', shadcn: 'shadcn', 'one-ui': 'One UI',
  dots: 'Nothing OS', metro: 'Windows Phone', aqua: 'Mac OS X', aero: 'Windows 7', luna: 'Windows XP', gray: 'Windows 95',
  omarchy: 'Omarchy', ubuntu: 'Ubuntu', plasma: 'KDE Plasma', platinum: 'Mac OS 9',
  macintosh: 'Macintosh', nextstep: 'NeXTSTEP', beos: 'BeOS', dos: 'MS-DOS',
  linear: 'Linear', vercel: 'Vercel', airbnb: 'Airbnb', duolingo: 'Duolingo', 'teenage-engineering': 'Teenage Engineering', raycast: 'Raycast' });

// Where the index of the user's imported themes is kept (storage.local).
export const USER_THEMES_KEY = 'userThemes';
// An imported theme's id (app/platforms/macos/shell/ThemeStore.swift idOK checks the same).
export const USER_THEME_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

// A theme's own settings, as the background keeps them (settings.themes[id]):
// names as theme.json's (ui/theme-schema.ts), plain values, a few of them.
// The runtime checks each value against the theme's spec again when it
// applies them (ui/theme-loader.ts resolveSettings).
export const SETTING_NAME = /^[a-z][A-Za-z0-9]{0,31}$/;
export const MAX_SETTINGS = 32;
export const plainSetting = (value: any) => typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 100);
