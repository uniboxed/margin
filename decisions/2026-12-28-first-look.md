# A new person's first start has the sidebar docked, and a hidden sidebar comes out for what opens in it (`fix/shell`, 2026-12-28)

The sidebar starts hidden (SPEC.md), so at a new person's first start the card for naming their space opened out of sight: an empty dark
window. The same went for the command bar's New Space, Library, Rename Tab and New Folder with the sidebar hidden.

**Decided:**

- **At the very first start alone** (a library with no space, so nobody's present choice changes) Margin keeps the sidebar open, as Arc
  does, through the setting itself: it stays as the person leaves it. The page does it as it's told to open the card (`overlay.ts`
  `edit-space`), so Windows has it too. This is the one exception to SPEC.md's "hidden by default". Tirth to say if it should be otherwise.
- **What opens in the sidebar brings a hidden one out** (`behaviors/peek.ts` `bringOut`): for Create a Space until it
  closes, for a name or a space's card until it's done. For the Library it's docked as long as that's open (`view-model.ts`), as the
  Library takes the window's other columns; hiding the sidebar then closes the Library.
