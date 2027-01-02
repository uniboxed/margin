// What the theme store says of each built-in theme (docs/THEME-STORE.md): its words and layout from its own theme.json,
// its name from the one table every list of themes reads (themes/packages.ts), and Margin's own two: the group it's in
// and whose icons and letters it draws. Only what's true of the theme as it ships: no counts, ratings or praise.
import arcadia from '../themes/arcadia/theme.json' with { type: 'json' };
import pixel from '../themes/pixel/theme.json' with { type: 'json' };
import liquidGlass from '../themes/liquid-glass/theme.json' with { type: 'json' };
import material from '../themes/material/theme.json' with { type: 'json' };
import blocks from '../themes/blocks/theme.json' with { type: 'json' };
import crowd from '../themes/crowd/theme.json' with { type: 'json' };
import fluent from '../themes/fluent/theme.json' with { type: 'json' };
import adwaita from '../themes/adwaita/theme.json' with { type: 'json' };
import carbon from '../themes/carbon/theme.json' with { type: 'json' };
import shadcn from '../themes/shadcn/theme.json' with { type: 'json' };
import oneUi from '../themes/one-ui/theme.json' with { type: 'json' };
import dots from '../themes/dots/theme.json' with { type: 'json' };
import metro from '../themes/metro/theme.json' with { type: 'json' };
import aqua from '../themes/aqua/theme.json' with { type: 'json' };
import aero from '../themes/aero/theme.json' with { type: 'json' };
import luna from '../themes/luna/theme.json' with { type: 'json' };
import gray from '../themes/gray/theme.json' with { type: 'json' };
import omarchy from '../themes/omarchy/theme.json' with { type: 'json' };
import ubuntu from '../themes/ubuntu/theme.json' with { type: 'json' };
import plasma from '../themes/plasma/theme.json' with { type: 'json' };
import platinum from '../themes/platinum/theme.json' with { type: 'json' };
import macintosh from '../themes/macintosh/theme.json' with { type: 'json' };
import nextstep from '../themes/nextstep/theme.json' with { type: 'json' };
import beos from '../themes/beos/theme.json' with { type: 'json' };
import dos from '../themes/dos/theme.json' with { type: 'json' };
import linear from '../themes/linear/theme.json' with { type: 'json' };
import vercel from '../themes/vercel/theme.json' with { type: 'json' };
import airbnb from '../themes/airbnb/theme.json' with { type: 'json' };
import duolingo from '../themes/duolingo/theme.json' with { type: 'json' };
import teenageEngineering from '../themes/teenage-engineering/theme.json' with { type: 'json' };
import raycast from '../themes/raycast/theme.json' with { type: 'json' };
import { PACKAGE_THEMES, PACKAGE_THEME_NAMES } from '../themes/packages.ts';
import { themeSides, type Side } from '../sidebar-side.ts';

const MANIFESTS: Record<string, { version: string, author: string, tagline: string, description: string, licence?: string, layout: { reveal?: string, sides?: string[], sidebarMin: number, sidebarMax: number, sidebarDefault: number }, settings: Record<string, unknown> }> = {
  arcadia, 'liquid-glass': liquidGlass, material, pixel, blocks, crowd, fluent, adwaita, carbon, shadcn, 'one-ui': oneUi, dots, metro, aqua, aero, luna, gray,
  omarchy, ubuntu, plasma, platinum, macintosh, nextstep, beos, dos,
  linear, vercel, airbnb, duolingo, 'teenage-engineering': teenageEngineering, raycast,
};

/** The store's groups, in its order. Margin's own table: a theme.json can't put its theme in one. */
export const THEME_GROUPS = Object.freeze([
  { id: 'windows', name: 'Windows and DOS', themes: ['fluent', 'aero', 'luna', 'gray', 'metro', 'dos'] },
  { id: 'mac', name: 'Mac', themes: ['liquid-glass', 'aqua', 'platinum', 'macintosh', 'nextstep'] },
  { id: 'linux', name: 'Linux and others', themes: ['omarchy', 'ubuntu', 'adwaita', 'plasma', 'beos'] },
  { id: 'apps', name: 'Today’s apps', themes: ['linear', 'raycast', 'airbnb', 'duolingo'] },
  { id: 'design', name: 'Phones and design systems', themes: ['material', 'one-ui', 'dots', 'vercel', 'shadcn', 'carbon'] },
  { id: 'art', name: 'Games, gadgets and art', themes: ['pixel', 'teenage-engineering', 'blocks', 'crowd'] },
  { id: 'margin', name: 'Margin’s own', themes: ['arcadia'] },
] as const);
export type ThemeGroup = typeof THEME_GROUPS[number]['id'];

// Whose icons a licence file in a theme's icons/ is for, by its name; a theme with none has icons drawn for it.
const ICON_SETS: Record<string, string> = {
  GnomeIcons: 'GNOME', FluentIcons: 'Fluent UI', Phosphor: 'Phosphor', Ionicons: 'Ionicons', CarbonIcons: 'Carbon',
  Margin: 'Drawn for it', Pixelarticons: 'Pixelarticons', Iconoir: 'Iconoir', MaterialDesignIcons: 'Pictogrammers', MaterialSymbols: 'Material Symbols', Lucide: 'Lucide',
};
const FONT_NAMES: Record<string, string> = {
  Inter: 'Inter', Selawik: 'Selawik', FamiljenGrotesk: 'Familjen Grotesk', IBMPlexSans: 'IBM Plex Sans', Barlow: 'Barlow',
  Geist: 'Geist', Go: 'Go', HankenGrotesk: 'Hanken Grotesk', MarginDots: 'Margin Dots', GoogleSansFlex: 'Google Sans Flex',
  Figtree: 'Figtree', PressStart2P: 'Press Start 2P', ArkPixel: 'Ark Pixel', Platinum: 'Platinum System, Platinum Views',
  UbuntuSans: 'Ubuntu Sans',
  NotoSans: 'Noto Sans',
  WorkspaceSans: 'Workspace Sans',
  BlockZone: 'BlockZone', JetBrainsMono: 'JetBrains Mono', Aileron: 'Aileron', Nacelle: 'Nacelle', Carouge: 'Carouge',
  InterTight: 'Inter Tight', Jura: 'Jura', DSEG: 'DSEG7 Classic',
};
const listed = (licence: string, file: RegExp, names: Record<string, string>) => [...licence.matchAll(file)].map(([, name]) => names[name] ?? name);

export type ThemeFacts = {
  id: string, name: string, tagline: string, description: string, author: string, version: string,
  group: ThemeGroup, icons: string, letters: string, licence: string, sides: readonly Side[], widths: readonly [number, number], width: number,
};

/** A built-in theme's facts; null for any other. */
export function builtinFacts(id: string): ThemeFacts | null {
  const m = Object.hasOwn(MANIFESTS, id) ? MANIFESTS[id] : null;
  if (!m) return null;
  const licence = m.licence ?? '';
  return {
    id, name: (PACKAGE_THEME_NAMES as Record<string, string>)[id] ?? id, tagline: m.tagline, description: m.description, author: m.author, version: m.version,
    group: THEME_GROUPS.find((g) => (g.themes as readonly string[]).includes(id))!.id,
    icons: listed(licence, /icons\/LICENSE-(\w+)\.txt/g, ICON_SETS)[0] ?? 'Drawn for it',
    letters: listed(licence, /fonts\/(?:OFL|LICENSE)-(\w+)\.txt/g, FONT_NAMES).join(', ') || 'Your system’s',
    licence,
    sides: themeSides(m.layout), widths: [m.layout.sidebarMin, m.layout.sidebarMax], width: m.layout.sidebarDefault,
  };
}

export const BUILTIN_FACTS: readonly ThemeFacts[] = PACKAGE_THEMES.map((id) => builtinFacts(id)!);
