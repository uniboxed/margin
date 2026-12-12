# Start Local with a one-time preview of recent tabs (`feat/brief-local`, 2026-12-11)

The first part of step 3 in docs/BRIEF.md checks whether the small model can group real library items and keep
their sources. Settings › Brief offers it where Apple’s on-device model is available. A press asks only that model,
independent of provider settings. The preview is temporary and grants no ongoing access.

- The core takes up to ten distinct web pages used within 72 hours in this window’s space, newest first. It
  skips search results, missing titles and titles containing a URL scheme. Only numbered titles go to the model.
- A topic must come from a title in its group. The core resolves the numbers, rejects duplicate and out-of-range
  citations, and keeps remaining tabs in recency order. A changed snapshot invalidates the result. Only the
  requesting window receives it. Leaving the category or space discards it.
- The off-screen app test uses a temporary library with synthetic tabs and a separate local test server for the
  chosen provider. The live variant asks Apple’s model. The theme tests exercise opening a cited tab.

Full daily Briefs, history and calendar access, scheduling, writing and verification remain open in step 3.

The first live model run echoed each sample title in its own group. The core correctly showed recent tabs.
Adding a worked example to the prompt let Apple’s model combine the related pair, even with their order
changed. The live check puts the pair at different positions from the example and requires the third tab
to stay separate. The core tests cover the single-tab groups the model originally returned.
