# Thirteen new themes, each a look on Arcadia's window (`feat/ui-choices`, 2026-12-26)

Tirth picked them from pictures: Blocks, Crowd, Fluent, Adwaita, Carbon, shadcn, One UI, Dots, Metro, Aqua, Aero, Luna and Gray. Asked for:
they work with every setting, are as smooth as Arcadia, and follow the project.

- **A look, not a package of its own.** A theme written whole is a copy of Arcadia's template and rules to keep up by hand (Material was
  one), and thirteen would each miss the next fix. A look is a style sheet laid over Arcadia's, with its own icons and fonts; the build
  puts the package together (`scripts/build.ts`, `app/shared/ui/themes/README.md` "Margin's looks"). Nothing new runs in the window: the
  same HTML, the same motion, the same checks and caps.
- **Icons of its own for each** (Tirth, seeing the first build: the same icons in every theme isn't right). A hundred a theme, from open
  icon sets or drawn for it, no drawing in two of them (`tests/looks.test.ts`). Sources and licences are in each `icons/`.
- **Light and dark from one sheet,** following the Mac as Arcadia does, and a space's own background, in all of them.
- **A bar across the window** in nine. Only while the sidebar is docked: hidden, out over the page, or with the toolbar over the page on,
  it's Arcadia's own layout, so the page never loses room it had. The sidebar's button is at the window's corner in every one.
- **Blocks makes the newest tabs biggest,** by their place in the list: nothing is counted or kept about use.
- **What Margin draws for Arcadia by its id** (compact menus, the bar over the page, the Library's panels) goes by `arcadiaBuilt(id)` now.
- **Found on the way:** a wrapped drag area covered the address in a narrow sidebar on the right (Arcadia too; `ui/host-app.ts` clips
  it now), and the older themes' space menu ran off a small window with eighteen themes in it (it scrolls now).
- **As quick as Arcadia, measured in Safari's engine** (a switch, a swipe, a split, the page's work and the drawing). Three things each made
  a space's switch about twice as long and are out: `letter-spacing` on the lists' words, `:has()` on the sidebar that counts rows (the
  view model counts, `space.crowd`), and a custom property set on every row (it's on the title now, in the looks that use it).
- **The older themes** (Tirth: they felt slower in a swipe): inside one theme they're as quick as Arcadia or quicker. One real cost: the
  dots of Neubrutalism and Pixel were cut out by a mask over the whole window, drawn again in each frame; a `clip-path` gives the same
  pixels and Neubrutalism's drawing in a swipe is about 40% less. A swipe onto a space with another theme still waits for the fingers, then
  draws that theme (`2026-12-11-swipe-like-dia.md`): as it was.
- **Tests:** `tests/theme/looks.test.ts` holds all thirteen in both engines; the tests that loop over the themes take a look by name
  (`MARGIN_TEST_THEMES`), so CI's time doesn't grow by thirteen times. All of them were run once for all thirteen in both engines.

Left open: the names One UI and shadcn are other people's (Samsung's product, a person's handle), to settle before a release.
