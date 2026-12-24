# Browser windows with square corners, and a black strip at the menu bar (`feat/arcadia-library`, 2026-12-24)

Tirth, 2026-12-24: "i remember that you found a way to make the border square for some apps, we didn't choose it cuz we couldn't
reliably do it for all. but we can atleast do it for browsers configured for margin", and "let's just show black strip on the
menubar until the menubar comes down instead of showing our colored strip".

## The browsers

macOS draws every titled window with round corners and a light line along its edge. Margin has both out of sight under its panel, and
with a page that took some of the page with it: 2 points at each side and 5 to 8 below. AppKit reads the corners' radius from a
default as an app starts. Safari, Chrome and Edge are started by Margin anyway, so they're given one of a hundredth of a point for
that run (`squareArguments`; nothing is written to their settings). Then only the line is left, one point along each edge.

- Whether macOS took it is read from the window itself (`rounded`), once as it's first placed. If it didn't, everything is as before.
- The function that reads the radii had been declared wrongly and never read anything but none; it's right now
  (`docs/PRIVATE-APIS.md` row 51).
- Not with public functions only (`MarginPublicOnly`): the default is undocumented.
- Safari's quick windows for links on the person's own Desktop are Safari's too, so they're square as well; Margin's bar over one
  follows the window's own radius.
- Other apps stay as they are: Margin doesn't start all of them, and some draw their own frame.

## The strip

Black over the menu bar's strip, as beside the camera in any app's own full screen, until the menu bar comes down with the pointer.
Before it Margin's ground went on up to the display's top. The first 8 points under it still have the ground drawn over the window:
the menu bar, out of sight, throws its shadow there. The cover over Margin's opening has the black strip too.
