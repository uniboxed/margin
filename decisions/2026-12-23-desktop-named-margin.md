# Margin's Desktop is called "Margin" in Mission Control (`feat/arcadia-library`, 2026-12-23)

Tirth, 2026-12-23: "you create a new desktop but can we like rename that desktop to margin?"

macOS numbers its Desktops and lets nobody name one, no person and no app: Apple's own guide says nothing of it, and the
utilities that offer it lay their own label over Mission Control's. So does Margin (`DesktopName.swift`): while Mission
Control is open, a small window with the name lies over that Desktop's number, in its very place, read through
Accessibility from macOS's own row; the row moves it along, and presses go through it. A row that isn't as known: no
label, and macOS's number stays. No other app's code was used.

**When Mission Control is open** no notice says on 27.3: the Dock's (`AXExposeShowAllWindows`) isn't sent any more, and
Accessibility tells nothing of the row. What does change is that macOS puts transient windows away and says so of each
(its occlusion). So Margin keeps one, two points large and nearly clear. Nothing runs and nothing is asked meanwhile.

It's only ever on the Desktop shown, put there 0.4 s after that one has come. On every Desktop, as at first, it counted as a
window of Margin's on an empty one: macOS then made Margin the active app there and went back to its Desktop by itself, or
brought its panel along (a swipe to an empty Desktop, the last app on one quit or hidden). The label is `.stationary`, which
doesn't count so.

**Seen:** the number for about 0.3 s, then the name; a tiny mark of the label in the row's thumbnail.
