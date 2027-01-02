# Keep Settings visible through a change of Space theme (`feat/arcadia-library`, 2026-12-12)

The recording at 20:50 showed Settings in both Spaces. The form disappeared at 1.017 s
and returned at 1.633 s. Selection took 4 ms in the log. No hosted window had to park in
this case. The outgoing theme removed its launcher while the next theme waited for the
swipe and its momentum. This complements `2026-12-12-settings-space-switch.md`.

- Leave the existing Settings form in its slot while the local page keeps ownership.
  Make it inert so a control bound to the previous Space cannot change the destination.
  Keep the toolbar address, and carry the open category to the new theme. A reversal
  can reuse the same form. Hosting another window releases it immediately.
- Keep building the new form only in its own theme, including when entering Settings
  from a different page. There is no cached copy, additional web view or polling loop.
- For local Settings only, supersede the momentum hold in `2026-12-11-swipe-transition.md`
  once the sidebar lands. A slide, a new touch and a follow-up swipe still defer the
  theme. The chosen transition and the wait for hosted windows stay as before.

In a six-switch off-screen WebKit replay with opposite sidebar sides, the old build
showed a blank page for 570–592 ms per switch. The updated build showed the form on
all 312 sampled frames. The median time from lift to the new controls being laid out
and enabled fell from 604 to 388 ms. In WebKit and Chromium, all 16 reversals at
120–415 ms with standard and reduced motion returned to the original category.

Two six-switch Chromium runs per build kept Appearance open and reversed the order
of the builds. Renderer task time was 1,219–1,234 ms before and 1,145–1,213 ms after.
Both ended with 5,534 DOM nodes and 125 listeners. After releasing the test driver's
element references and collecting garbage, the JavaScript heap measured 7.02–7.06 MiB
before and 7.06 MiB after. These are overlay measurements with simulated host messages.
Hardware timing and whole-app resource use need the check in `TESTING.md`.
