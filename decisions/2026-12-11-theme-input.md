# Faster sidebar feedback and swipe previews (`perf/theme-input`, 2026-12-11)

The existing Dia measurements in 2026-12-11-swipe-like-dia.md already informed the travel and spring. Keep both.
Change how the sidebar follows the pointer and how much work happens while a swipe is moving. This supersedes
the preparation timing in that decision and 2026-12-11-swipe-neighbours-ahead.md.

- On Mac, send the first eligible hover immediately. While WebKit is busy remember just the last point or leave.
  Send at most once per display frame, with one call outstanding. In the page update only the changed branches of
  the hover path. A hover mixed with an ordinary space slide no longer triggers a fresh layout report.
- Give rows in Liquid Glass, Material, Neubrutalism and Pixel immediate fills like Arcadia. Leave press motion in
  place. Imported themes get the same input handling and can still choose their own CSS timings.
- Reuse the live view's compiled template and parts with fresh bindings and DOM. A disposable preview needs no
  input listeners, action scopes or resize observers. Take its panes directly, cloning when panes are nested.
  Prepare at most the two neighbours, one per frame at rest, including after the brief post-switch hold. Invalidate
  on model or state changes. A touch can still prepare missing sides.
- Catching a moving space mounts only the neighbour in view. The other side can be made on a reversal or a lift
  reported first by the app. When changing spaces, measuring the new panes ends the old animation without an
  extra style read on the old rows. Keep that read when the same panes stay in use.
- A touch delivered during a theme change can be timestamped before the new tracker was installed. Counting the
  mount time as a previous wheel event made the first move continue a nonexistent gesture. Start with no previous
  event. The nested theme check now sends that earlier timestamp deliberately in both engines.

## Measurements on this Mac

Headless Playwright against d51d154b, using the theme harness (Personal has 30 pins and 170 tabs). Timings in ms.

| Median | Main | This change |
| --- | ---: | ---: |
| Arcadia, WebKit, catching a swipe | 31.5 | 23 |
| Arcadia, Chromium, catching a swipe | 20.1 | 14.1 |
| Arcadia, WebKit, building one large preview | 7.5 | 3 |
| Liquid Glass, WebKit, same | 5.5 | 3.5 |
| Material, WebKit, same | 5.5 | 3.5 |
| Neubrutalism, WebKit, same | 5.5 | 4 |
| Pixel, WebKit, same | 7.5 | 4 |

For the catch, use the Arcadia test's moving settle past halfway from Personal toward Work. Measure from the
transform read just before `mayBegin` until the transform is read again after the handler (`rtPhaseReadWhen`).
Two batches of ten per build, reversing order for the second pair. All 20 catches per engine mounted one copy
instead of two. For the preview alone, time the swipe renderer in isolation, two warmup batches then the median
of nine batches of two. These are page timings. The display, native event delivery and hosted browser add time.

Chromium, two runs of 200 large Arcadia previews per build after warmup. Renderer task time per preview fell from
5.21–5.40 ms to 2.62–2.78 ms. After collection at 0, 100 and 200 previews, DOM nodes (7,052) and listeners (91)
held steady. Final JS heap was 4,824–4,825 KiB on main and 4,716–4,727 KiB here. Whole-app CPU and RAM remain
unmeasured. The isolated hover handler already took under 0.4 ms at the median. The visible gains to check are
the immediate fill and skipping queued moves.

## Checks and limits

The Mac motion check first reported 1,089 ms with its off-screen polling timer. Time the moving frame's removal
with a MutationObserver, still require the completed swap and dismissed cover, and keep the 300 ms limit (205 and
207 ms on reruns). The WebKit catch can still exceed a 60 Hz frame. Check pointer tracking, rapid reversals and actual
display pacing in the installed app (TESTING.md). No direct comparison with a running Dia was made.
