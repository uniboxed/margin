# Which built-in themes take another look (`feat/theme-making`, 2026-12-29)

- **Every built-in was looked at, light and dark, with the same look laid over it** (a butter background, cherry buttons, serif letters, roomy rows, rounder corners: `node scripts/theme-marks.ts`), and marked in `ui/theme-fields.ts`.
- **Whole (24):** it takes a background of one's own and still looks made for it.
- **Colors (5):** Windows XP, Omarchy, Mac OS 9, NeXTSTEP and BeOS. Their desktop, bars and panels each have a color of their own, so another background covers half of them. They take warmer, stronger, darker and less of a hue, letters and sizes; a whole look makes a new theme beside them.
- **Own (2):** the 1984 Macintosh (one bit) and MS-DOS (sixteen fixed colors) keep to what they offer by themselves.
- **The steps are one function** (`ui/theme-steps.ts`): a theme's sheet, its ground as Margin draws it and a made theme's two colors take them the same way. The space's color is only known in the page, so the same is said in CSS for it.
- **What a step does:** warmer also takes some of a cold color away, or a strong blue would only be a blue; stronger stops where a screen would show another color; darker takes less from white, so cards stay the light things; words move away from their ground, never with it. Less blue on Windows XP is its silver look.
- **A background of one's own has none of the space's color in it** until more of that is asked for.
- **Presses, not a slider:** each step writes the sheet again (about 30 to 45 ms).
