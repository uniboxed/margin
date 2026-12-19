# A drifted pin's icon is its way back, and ⌘ separates it, as Arc's (`feat/arcadia-library`, 2026-12-18)

## What was asked

Tirth compared Arcadia's pinned tab away from its pinned address with Arc's, in a picture and a recording.

- **Ours:** a ↻ glyph in the slash's place under the pointer, its own small square. Its tooltip, "Reset to pinned URL", was a light capsule. The row's close button stayed.
- **Arc's (the recording):**
  - The slash between the icon and the title goes under the pointer. The icon stays.
  - The room before the title shades, with the row's left corners.
  - The title rises and "Back to Pinned URL" shows under it, small and muted.
  - While a key is held, the line reads "Separate From Pinned Tab".
  - The row's close button hides.
  - The tooltip is the tab's title, in a dark pill.

## Decision

- **Arcadia's row:**
  - The icon is the way back. A button lies under it, from the row's left edge to the title's start, 44 pt wide; the icon passes the pointer through to it.
  - Under the pointer, that room shades (`--press`), the slash hides, the title rises 6 pt, and an 11 pt muted line shows under it at the title's start: "Back to Pinned URL".
  - The close button hides meanwhile.
  - The tooltip is the tab's title, drawn as Arcadia's dark pill over a space dot (`data-help-kind="row"`).
- **⌘ separates.** The key Arc holds isn't documented anywhere we found (Arc's help: clicking the icon resets the pin; nothing on separating). We chose ⌘ because ⌘-click means "in a new tab" on the Mac.
  - The rule is one line in `runtime.ts` `themeClick`, so a different key is a one-line change.
  - While ⌘ is held, the theme's root has `m-command`, from the keys while the window has them and from each pointer move's own modifiers (a sidebar over another app's window gets no keys), and the line reads "Separate From Pinned Tab".
  - A ⌘-click runs `pin.separate`.
  - The pin's menu offers it too, under Reset to Pinned URL.
- **`separatePin`, margin-core's library action:**
  - The pin's item, where it went, is no longer the pin's. It becomes a tab of today's, the newest (the last place + 1), and is shown (`activateTab`).
  - The pin is closed at its own address, as pinned.
  - It is refused when the pin has no item ("not open") or its item is at the pin's address ("not drifted").
  - Its case file: `tests/fixtures/library/cases/separate-pin.json`, written by hand.
- **For every theme:**
  - a control's `data-help-kind` is put on its tooltip as `m-kind`;
  - `m-command` is a runtime root attribute;
  - `pin.separate` is a theme action (themes README).
