# A space's light or dark is kept with no colour: Light and Dark work before a colour is picked (`fix/theme-appearance-edit`, 2026-12-08)

**The bug.** Tirth, on the build with the new Neubrutalism and Pixel looks: "not able to edit theme to light/dark
mode and it's not reflecting in the theme". Edit Theme Color on a space with no background (every new space, and any
space never given colours) showed Automatic, Light and Dark, and a press on Light or Dark lit the button, but nothing
was saved and nothing changed. The picker saves `backgroundFrom(state)`, read by the model's `backgroundOf`, and that
rule (extension/shared/space-background.ts, and margin-core's twin `library/state.rs background_of`) read a value with
no colour and no picture as none, so `appearance` was dropped before it was sent. Margin.app's web view takes its
light or dark from the stored background (`Library::space_appearance`), so with none stored it stayed the system's.
Every theme had it, Margin's own panel (Arcadia, Liquid Glass) and the themes' own pickers (Material, Neubrutalism,
Pixel) alike; it showed now because Neubrutalism and Pixel became light and dark looks today, and their light and dark
are what a person wants to pick. With a colour picked first it always worked, which is what the picker tests did.

**Decided.** A `light` or `dark` alone is a value: `{ colors: [], …, appearance }` is kept by both readers; with
`auto` it's still none. It means "this space's own appearance, nothing drawn":
- Margin draws no layer for it and sets no `m-background`/`m-appearance` or `--m-*` variables (`drawsBackground`, used
  by ui/background.ts for the window's layer, a space sliding in, and the Library's cards), so the theme keeps its own
  ground and its own look;
- `space_appearance` returns it, so Margin.app's web view takes it and the theme's `prefers-color-scheme` rules draw
  its light or dark look, as for a space with colours;
- the picker opened again shows it; Automatic with no colour clears it; a colour picked later keeps it.

**Not chosen.** Filling in the space's colour as a first colour when Light or Dark is pressed: that draws Margin's
background over the theme's own ground, which isn't what picking light or dark asks for. Setting `m-appearance` without
`m-background`: every theme's `[m-appearance]` rules are written for a drawn background, and in Margin.app
`prefers-color-scheme` already carries it; the extension's overlay and Windows keep the system's appearance, as
before (docs/SPACE-BACKGROUNDS.md §3).

**Changed with it.** The library's vectors (tests/fixtures/library/cases/generated-*.json): 43 step expectations in 10
files where a generated space had a light or dark alone, now kept (`background` added to the expected change,
snapshot or normal read; nothing else differs). docs/SPACE-BACKGROUNDS.md §1 and §3 and the themes README say so.

**Tests.** tests/theme/space-appearance.test.ts (new: each built-in theme, WebKit and Chromium, Light and Dark pressed
with the mouse on a space with no background; failed before, nothing sent), tests/model.test.ts,
tests/ui-picker.test.ts, margin-core `a_space_s_background_as_m_reads_it`, `a_space_s_background_set_cleared_or_kept`,
the object test's `space_appearance`, and the FFI's `margin_library_space_appearance` through `renameSpace`.
