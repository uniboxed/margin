# A browser comes out of hiding on the Desktop you're on (`feat/margin-0-2-1`, 2027-01-01)

Margin starts Safari hidden and brings it out once nothing of it can be seen. With a second Margin window opened in the first seconds (⌘N), it came out on the first one's Desktop, over the app shown there, and had the keys as you came back. The app stayed behind it until it was picked again.

- **Put on the Desktop in use first, then brought out.** There Margin's own window is the active one, and macOS brings a hidden app's windows in under that.
- **The same for Chrome, Edge, Brave and Firefox,** and for a private window's browser: they were brought out the same way.
- **Turned down:** waiting until the first Desktop is shown again. Every page's first show in the second window would have been slow until then.
- **Seen in the stand-in only** (`app/platforms/macos/shell/tests/desks-engine-tests.swift`, a check of its own), never on a real Mac.
