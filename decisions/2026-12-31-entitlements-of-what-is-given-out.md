# The Margin.app that's given out is signed with the same entitlements as any other (`fix/release-entitlements`, 2026-12-31)

A release build had none at all: not the extension's sandbox, not the app's calendar. macOS doesn't list a Safari extension without
the sandbox ("plug-ins must be sandboxed"), so Safari would never have shown Margin, and the Brief could never have read a calendar.
0.1.0 went out the same way.

- **Why.** Xcode adds `get-task-allow`, which notarization refuses, so the Developer ID build told it not to
  (`CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO`). For an app or an extension that drops every entitlement that comes from the project's
  settings, and all of Margin's do. (For a plain program it drops only that one. Tried with both on Xcode 27.3.)
- **Now** Xcode signs them in as in every build, and `scripts/safari.sh` signs the extension and then the app once more without
  `get-task-allow`. No list of our own: a permission added in `scripts/make-xcode.sh` is in what's given out too.
- **Why nobody saw it.** Only a build that's given out was signed that way. A copy built on one's own Mac was right, and signing,
  notarizing and Gatekeeper all passed.
- **So the release build looks for itself** (`.github/workflows/release.yml`): the two entitlements have to be there, and the finished
  app is started on the job's Mac, where macOS has to list its extension and Margin has to stay open. A nightly goes through the same.
  Tried on a clean macOS 27.0.1: a 0.2.0 without them and 0.1.0 as it's public are refused; with the sandbox put back, listed.
- **0.1.0 stays as it is.** The notes and README say it's for Chrome and Edge only.
