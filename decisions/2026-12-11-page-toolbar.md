# A page toolbar for every theme and Developer Mode by site (`feat/page-toolbar`, 2026-12-11)

Tirth chose one toolbar preference for all themes, initially off, and explicit Developer Mode per site.
The Mac app keeps `pageToolbar` in Appearance. The site controls in the sidebar and top bar share one menu.
Developer Mode remembers the exact HTTP(S) hostname in `developerSites`, including subdomains separately.
It shows the full address without credentials and shortcuts for Web Inspector and the JavaScript Console.
Leaving that host restores the global choice. Local development addresses follow the same opt-in rule.

The bar lives inside the card, as measured in docs/ARC-SIDEBAR.md. Its 40 points count toward the page's
top inset so a split's panes and the host agree on the available height. The outer border stays with the
theme. Margin supplies the controls, keyboard handling and actions. A theme can change their appearance.
There is no toolbar polling or background capture.

The screenshot button asks the profile's existing `hostPicture` path for the current viewport at capture
resolution. The copy checks the tagged tab, window, active status and URL around capture. The shell checks
the current item again before writing the image to the pasteboard. The returned image stays out of the
theme. A copy without the new response marker, a capture over 16 MiB encoded, or an unavailable page fails
closed. The ordinary card thumbnail still uses its old path.

Website permissions stay in Safari. The existing Accessibility bridge can press a matching command in the
focused Safari window. A developer command is available only when Safari exposes it. No Safari preference,
permission, browser manifest or system grant changes. Listing all extensions would need additional access.
On demand Margin looks only at Safari's toolbar for identifiable extension buttons. Pins in `toolbarPins`
store the profile, identifier and label. Each press looks up the button again and rejects ambiguous matches.
Missing buttons can still be unpinned. A hidden toolbar or unfamiliar identifiers may leave the list empty.

The five built-ins were exercised in headless WebKit and Chromium with a stand-in app. The native suite
uses simulated hosts. Check the installed Safari version's menu titles, button identifiers, popover placement
and screenshot handoff on screen before treating those integrations as verified.
