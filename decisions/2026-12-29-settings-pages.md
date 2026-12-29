# One page for browsers and browsing (`feat/settings-anew`, 2026-12-29)

The window's Settings and the build's facts read the rows in `app/shared/ui/settings/table.ts`. The six page ids keep working for links and themes. The old `browser` link goes to `browsing`. A browser's own overlay still uses its smaller form.

A joined control reads the old values and writes the old keys together, only when used. A retired setting still works and appears under From before until restored. The build includes those rows so existing choices can still be explained. Everything in Clear History also clears what the command bar learned.
