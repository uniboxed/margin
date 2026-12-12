# Shared Easels, Boost Gallery and recent activity (`feat/arcadia-workspace`, 2026-12-11)

This updates the local-only scope in 2026-12-11-arcadia-tools.md. The requested optional service lives beside the
theme service. There is no default endpoint, account, library sync or dependency on the AI work. The reference
points were [Arc's Easel sharing and exports](https://resources.arc.net/hc/en-us/articles/25583851606039-How-Do-I-Export-My-Data-from-Arc)
and its [Boosts and Library release notes](https://resources.arc.net/hc/en-us/articles/20498377604887-Arc-for-macOS-2023-Release-Notes).
The same app-owned panels use the current theme, appearance and space tint in all five themes. A theme can
request a panel. Its templates cannot see history rows, file names, invitations or the editable document.

- The Mac client uses the origin in MARGIN_WORKSPACE_URL. Share creates an independent encrypted copy. The
  invitation is an editing capability. Everyone with it can end sharing. The original stays in the local library.
  Keep the invitation to return, or save a local copy. The open editor checks for changes every 2.4 seconds when
  visible and idle. Stable card ids and a common revision allow edits to different properties to merge. A
  collision on one property or an edit racing a deletion offers a separate local copy. No blind overwrite.
  The server stores ciphertext in 96 KiB chunks and replaces them atomically with the revision and expiry.
  See [the server notes](../cloud/workspace/README.md) for retention, operational limits and trust assumptions.
- Boost Gallery ships eight presets. A code or a public Community entry describes the same five appearance
  controls. Hostnames, free text, scripts and CSS are excluded. Try a style in the sample, save to the current
  hostname explicitly, publish separately. A configured server is used only for Community and sharing.
- The browser reports playback and trusted clicks on explicit download links through the existing hosted visit
  route. The core marks the matching visit, preserving old history files. Searches return up to 200 distinct
  source pages by visit time. Keep history and its delete, clear and expiry rules apply. No new browser permission.
  [Safari lacks the WebExtensions downloads API](https://github.com/mdn/browser-compat-data/blob/main/webextensions/api/downloads.json).
  A request cannot establish completion or capture transfers initiated by response headers. On Mac the user can
  independently choose a folder for that window. The app reads at most 500 results on demand, skips hidden,
  partial and linked files, and offers Finder reveal by opaque id. Files and history are never uploaded.

The live Safari check and outstanding hand tests are recorded in TESTING.md. The service was tested on loopback
both with the Node adapter and Wrangler's local runtime, including a document at the size limit and concurrent
writes. No public deployment or change to the installed app. Windows was compile-checked only.
