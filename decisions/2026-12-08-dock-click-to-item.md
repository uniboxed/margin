# A Dock click on an app Margin hosts takes the person to its item, whatever Margin shows (`fix/dock-click-to-item`, 2026-12-08)

Asked for on 2026-12-07: an app opened through Margin shows in the Dock. With its tab shown, a click on its Dock icon
brings Margin in front showing it. With another tab, space or profile shown instead, the click did nothing in
Margin: it should take the person to that app's tab, in its space and profile.

**What happened (the real Mac, 23:46).** Each such click reached `lookBroughtForward` (the hosted window parked, the app
made the front one by the person), which asks the core's `to_margin`. The click was left to macOS every time, with
"a window of it outside Margin". That check counted any window of the app Margin doesn't host and that passes the
hostable size rules (layer 0, seen, at least 100 by 100). Notes had one (500 by 500, off-screen) and so did Music
(1254 by 933, off-screen). The window server listed neither in any Space: they're helper windows nobody can see, not
windows the person uses outside Margin. With the tab shown, the click was taken anyway, because a shown window isn't
asked about.

**Decision.** A window counts as outside Margin only if the window server lists it in a Space that is neither Margin's
nor a hosted window's own full-screen Space, or if its Spaces can't be read. This is a new core rule,
`gone::outside_window`, reached through the `outsideWindow` request. A window in no Space no longer counts, and
neither does one in Margin's own Space (it's in front with Margin anyway). The platform only reads the windows and
their Spaces. A real window of the app on a Desktop, another display's Desktop, or a full-screen Space of its own
still leaves the click to macOS, which takes the person there as before.

The session side already did the rest. `bring_forward` picks the app's item used last. It shows that item in the
Margin window showing its space, else the hosting window. Showing it there makes its space (and so its profile) the
window's own, then brings that window in front.

**Checks.** Core: `only_a_window_in_a_space_that_isnt_margins_is_outside`, plus the JSON door in api.rs. The redirect
behaviour test in host-tests.swift now adds windows in no Space and in Margin's Space, each still brought in front,
before the one on a Desktop that is left to macOS. The two new checks failed before the change.
