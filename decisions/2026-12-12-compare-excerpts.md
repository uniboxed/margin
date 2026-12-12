# Compare two excerpts when the person returns to chat (`feat/smart-intelligence`, 2026-12-12)

Continues 2026-12-12-app-activity-and-summaries.md. Comparison needs its own press in the native
panel. The app activity switch never enables text reads. Recheck on keyboard focus or a manual
request to avoid a timer, a background watcher or a request per keystroke. Keep the original and
latest excerpts in the panel for the comparison. Clearing the chat or stopping drops both.

Use the existing hosted window and active tab checks. A native text area must still match its
Accessibility element, window and available document and title attributes. Web comparisons use
a random identifier kept by root in an isolated-world weak map. Comparing a focused web editor
is separate from comparing the page and excludes forms. The browser reply cache skips both.

Ignore whitespace changes. Show a bounded passage from each version around the changed words.
The person can request a short description on this Mac, then explicitly add it to the Brief.
A changed excerpt is evidence of changed text only. The same editor can be reused for different
content and external updates can change a page.

Tests exercise the panel, source switches, stale reads, change previews, review and saving,
and a hosted Chromium page with a focused editor. Live model checks use synthetic excerpts.
Real Safari, third-party native editors and custom-rendered web editors still need manual verification.
