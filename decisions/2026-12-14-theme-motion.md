# Keep theme timing and offer instant highlights (`feat/arcadia-library`, 2026-12-14)

This extends 2026-12-14-window-hover.md and changes how imported titles
work in 2026-12-14-hover-ownership.md. A theme may intentionally delay a
highlight. Keep its timing by default, even on a fast pointer sweep. Give
the person using it an Instant highlights switch in Appearance. The same
preference follows the main window, incoming toolbar and Settings during
a Space change, and Quick Window bars.

When enabled, cancel CSS transitions on controls, their two pseudo-elements
and layers marked with `data-highlight`. Setting duration and delay to zero
left an already scheduled transition running in both engines. Use
`transition: none` on those elements for both entry and exit. This includes
press and focus transitions on the same element. Put animated artwork on a
child to preserve it. Keyframes and popup containers keep their own motion.
The package stays unchanged.

Use the main window’s single hint owner for imported HTML titles as well.
Keep attribute selectors working and guard hint text in Margin’s own parts.
Skip the full hit-area scan when a color or shadow transition finishes or
is cancelled. Keep the scan for movement, visibility and unknown properties.
The existing pointer delivery still follows the display and stops at rest.

Use the same CSS tokenizer for advice during checking, packing, import,
linked saves and local Share confirmation. Read the saved copy selected
for sharing. Check ownership again on upload. Report delays, layout work,
filters, shadows and continuous animation as suggestions. No scan runs on
pointer movement or a normal Space switch. Static advice can flag intentional
effects and miss timing supplied by variables.

In an off-screen 12-button replay with a 55 ms delay and a 140 ms fill,
the marked row followed the latest sample with the setting off, on and
off again. With it on, the computed fill also matched on 99 of 99 WebKit
and 100 of 100 Chromium frame callbacks. Neither engine left a previous
row lit or requested another hit-area scan during the sweep. Turning the
setting off restored the 55 ms delay. These are synthetic DOM measurements.
Physical high-refresh latency and whole-app resource usage remain unmeasured.
