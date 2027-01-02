# A split's toolbars don't change with the pane that has the keys (`feat/arcadia-details`, 2026-12-27)

The bar of a split's pane shouldn't change as the pointer leaves it. A pane without
the keys had only ← →, the address and ✕, and since the keys follow the pointer the two bars traded their buttons at
each move from pane to pane.

**Decided:**

- **Every pane's bar has all its buttons, all the time.** They are made by the same code for the pane with the keys and for the others
  (`kit`, `pageParts`, `localParts` in `app/shared/ui/behaviors/toolbar.ts`), so they can't drift apart again: pinned extensions, Copy URL, site controls,
  Stop while loading, and an app's own name.
- **A press on another pane's bar** gives that pane the keys, then does what the button does. One press, once.
- **No Developer Mode bar in a split.** It's 40 tall, the ordinary one 32, so every window in the split moved by 8 points as the keys
  moved. Its tools are in the site controls there.


**Checked** in both engines: each bar drawn the same before and after the keys move (pages, a page loading, a developer's site, apps, an app
beside a page, narrow panes), and each button of a pane without the keys pressed once.
