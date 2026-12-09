# A theme drawn anew has the space's background from its first look; another theme's ground for a light or dark alone (`fix/theme-swap-background`, 2026-12-09)

2026-12-09. Tirth: after a swipe from Arcadia to a Neubrutalism space with a background, the ground showed solid first
and the texture only some time later; and from Pixel to a Material space, nothing changed as it slid in.

**The late texture.** A theme drawn anew (a theme swap, app/shared/host/overlay.ts mount) is told the space's
background by `followBackground` (app/shared/ui/runtime.ts), which marked the root `m-background` only after measuring
the page card for the layer. That measurement resolved the theme's styles first without the mark. So the first look
the engine had was the theme's own ground, and every transition on what `[m-background]` changes then ran from it:
Neubrutalism's ground round the page card fading out over 0.3 s, and Pixel's, Material's and Liquid Glass's (dark)
rows and keys too. Arcadia's rules have no such transitions, so it never showed. Under the swap's cover, WebKit holds
Margin's hidden window's transitions at their start, so the ground stayed solid over the background until the window
showed again, and then jumped to its end: the texture appeared all at once (the recording: about 0.8 s after the
cloth). Now the root is marked before anything reads the layout. A theme drawn on a space with a background starts no
transition, in every built-in theme and both engines (tests/theme/theme-grounds.test.ts). With the old order there
were 2 to 294 transitions per theme.

**The slide to a light or dark alone.** #185 drew another theme's ground under a slide only for a space with *no*
background. A space with a light or dark picked and no colour or picture has a background object that draws nothing
(Tirth's Material space: no colours, grain at 0, light), so nothing was drawn: nothing changed until the swap. Now
another theme's ground is drawn whenever the space's background draws nothing (`drawsBackground`), in that
background's light or dark. Tested from every built-in theme to a space of each other one, with no background, dark
alone and light alone.
