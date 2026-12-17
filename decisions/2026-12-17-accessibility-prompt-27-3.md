# Accessibility on macOS 27.3 can't be asked for (`feat/arcadia-library`, 2026-12-17)

Tirth removed an override that had given Margin Accessibility on 27.3.
After that, neither the prompt nor adding Margin by hand worked for him.

## What 27.3 does

Accessibility is granted per target app on 27.3. The SDK adds
`kAXTrustedCheckOptionTargetBundleIdentifier` and
`kAXTrustedCheckTargetAllApplications`. The system's logs
(`com.apple.accessibility.per-app-access`) show three things:

- A trust check sends only the process's first request, as "don't show",
  even when it asks for the prompt.
- A real request to another app (a disposable test app reading the
  Dock's title) is routed to the prompt, and then stopped as
  `notEntitled`. The prompt is shown only to an app with Apple's
  `com.apple.developer.assistive-technology` entitlement.
- An app refused this way is recorded as recently denied in
  `com.apple.universalaccess` `axAuthWarnRecentlyDeniedApplications`.
  Clearing that record, `tccutil reset`, restarting the agent and asking
  with all applications as the target each left no prompt.

## Decision

Margin asks in one place, `SafariAX.askOnce`, as its shell is made, and
names all applications as the target on 27.3. On earlier macOS that's
the usual prompt. On 27.3 it shows nothing until Margin has the
entitlement, which needs Apple's approval. Until then Margin is added by
hand under Privacy & Security › Accessibility. This replaces the ask
when Margin's window is shown (`ff2558d3`), which couldn't show anything
there either.
