# The person's Tab Layout is the one Safari saved, not the one its menu marks (`feat/arcadia-library`, 2026-12-31)

Safari's toolbar leaves Margin's page windows when View › Tab Layout is switched to another layout and back. Which one is "back" was read from the mark in Safari's menu.

- **What went wrong:** in a Safari that had just started, the menu still marked Separate, with Compact saved. Margin pressed Compact, then Separate. Separate's toolbar is the one left as the person has it, so both pages kept a 52 pt toolbar, the first page took 8.6 s, and Safari was left on the wrong layout. Pressed back to Compact by hand, both toolbars went at once.
- **Now:** the layout noted while it's switched away, else `TabBarStyle` as the preferences daemon has it (0 Separate, 1 Compact, 2 Vertical; Safari saves it at once from its menu and its Settings), else the mark. With nothing saved Safari shows Separate, which is what the mark says then.
- **Not known:** why the mark was right in every start before. Safari brings its menus up to date by itself, at some moment after it starts.
