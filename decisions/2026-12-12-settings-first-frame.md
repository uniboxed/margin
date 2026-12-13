# Draw the destination Settings form while the sidebar settles (`feat/arcadia-library`, 2026-12-12)

This extends `2026-12-12-settings-space-switch.md` and
`2026-12-12-keep-settings-during-theme-switch.md`. The 22:05 recording shows a website
giving way to Settings in a different theme. There is no previous form to keep. The
address appeared while the page area showed just the new ground for 373–387 ms.
The sidebar held its old Space until its slide ended, delaying the theme that owned
the form. Simply removing the wait let the previous Space supply the theme picker.

After lift, wait for the window's confirmed active Space, its package and a local
Settings page with no hosted window. Use the usual checked theme load. Draw only
the destination launcher and Settings parts in the existing page slot, with their
own styles and the destination's fields. Once the slide ends, use that same load,
compiled parts and controls for the full theme. Preserve focus, selection, scroll
and a draft across the move. A reversal, new package or return to hosting drops
the temporary view. Imported themes can depend on arbitrary layout and data,
so they keep the full mount path.

The sidebar preview omits the local page. The swipe background reads the Space's
colour and background directly. Local Settings needs no per-frame native corner
report. The sidebar still moves at display cadence. During the settle we skip
tiny colour-only updates below both one CSS pixel of motion and 1/255 of the
blend, keeping the midpoint and endpoints. No extra web view, stored page,
screenshot, background worker or polling loop was added.

`tests/theme/settings-switch.test.ts` holds a slide open in the app overlay and
exercises both message orders, edits, reversal and the handoff. The real-screen
check is in TESTING.md.

In five off-screen WebKit replays per build from a website to Pixel Settings,
the median time from the request to the first animation frame with a laid-out
form went from 377 ms on `b4d4f226` to 37 ms. With state and theme delivered
before unhosting, the address and form appeared in the same sample in all five
runs. A late package still takes time to arrive and validate.

In Chromium, 16 measured round trips after warm-up took 3.924 s of renderer
task time before and 3.943 s after. With the other build order a 14-trip run
was 3.301 s before and 3.256 s after. The post-collection JavaScript heap in
the longer run ended at 7.27 and 7.19 MiB respectively. Both stayed at 5,059
nodes and 116 listeners at every return sample. These are off-screen renderer
measurements. Whole-app memory, CPU and live display timing need a Mac check.

The Mac hosting test caught a sheet read before system materials were enabled.
WebKit reported support after handoff but computed the glass effect as `none`.
Calling `replaceSync` on that sheet kept the same result. When support changes
under an early sheet that uses the effect, put the sanitized CSS in a fresh
sheet after the appearance request completes. The package, fonts and form are
reused. Sixteen reversals between two Settings pages across both
engines and both motion preferences kept one visible form and its category
in 1,101 frame samples.
