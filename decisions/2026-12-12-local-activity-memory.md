# Keep and connect local activity by space (`feat/smart-intelligence`, 2026-12-12)

Extends 2026-12-12-app-activity-and-summaries.md and 2026-12-12-compare-excerpts.md. Keep the
default session-only. A separate choice for each space allows the reviewed summaries and any
enabled app activity to survive relaunches. Retain each record for seven days. The app opt-in
lasts across launches only for enrolled spaces. Reuse the existing entry limits and delete on
opt-out, clear or space removal. Write atomically in a private directory. A single timer covers
the next expiry, with pruning on launch and access. Leave an unreadable archive untouched and
show a warning. The archive is local JSON, without additional application-level encryption.

A comparison can draft a changed passage automatically on return or a manual check. It never
starts a watch, runs a model at every keystroke or adds a draft to Brief without a press. Chat
can also attach an inspectable sample of this space’s records, checked again before the
on-device request and when accepting its answer. No calendar, source identifiers or browsing
addresses are added. Derive related activity from the rows already shown in Brief. Shared words
and nearby times are weak signals, so label them explicitly and avoid claims of authorship.

Checks cover retention, failures, source changes, on-device answers with synthetic data, the
Mac shell and web editors in Chromium and WebKit. Real Safari and individual native editors
still need manual verification. A matching title and editor cannot rule out every application
reusing a window for another document.
