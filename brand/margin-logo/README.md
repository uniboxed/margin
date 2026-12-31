# Margin logo

A cream tile with a round opening onto an empty sky at dawn. The sky is what changes: there are nineteen more to choose from in Margin (Settings › Appearance › App icon), and Dawn is the logo.

Everything here but `wordmark.svg` and this file is made by `npm run icons` (`scripts/make-icons.ts`) from one list, `app/shared/ui/app-icons.ts`: change a sky there, not in a picture.

## Which file to use

| You need | Use |
| --- | --- |
| The app icon with room around it, as a Mac shows it | `png/margin-icon-1024.png` |
| The icon to its own edges (a store, a web page, a list) | `png/margin-icon-full-1024.png` or `svg/margin-icon.svg` |
| The app icon in Xcode | `macos/AppIcon.appiconset` (`scripts/make-xcode.sh` puts it in) |
| The icon in Icon Composer | `macos/Margin.icon` |
| The logo beside the name | on light: `svg/margin-lockup.svg`; on dark: `svg/margin-lockup-white.svg` |
| One colour (a stamp, a print of one ink) | `svg/margin-mark-black.svg`, `svg/margin-mark-white.svg` |
| A website's tab icon and share picture | `web/` |
| The other skies, as the Dock shows them | `choices/` |

## Colours

| Part | Hex |
| --- | --- |
| Tile | the list's `tile` of `dawn` |
| Sky, top to bottom | the list's `sky` of `dawn` |
| The name | `#14274E`, on dark `#FBFAF6` |

## Rules

- **Clear space:** keep a gap at least half as wide as the opening on every side.
- **Smallest size:** 16 px.
- **The name:** "margin" in lowercase beside the logo (in a sentence it's Margin), Alegreya Sans Bold, outlined, so no font is needed. Its small letters stand on the tile's middle.
- The sky stays empty: no sun, cloud, letter or picture in it.
- Don't turn the tile, crop the opening, or put another shadow or glow on it.
- Outside the app's own setting, use Dawn: one logo everywhere it stands for Margin.
