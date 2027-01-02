# Prioritize native full-screen hosting and recover a refused placement (`feat/arcadia-library`, 2026-12-14)

Keep the full-height route from [native app tiles](2026-12-14-native-app-tiles.md)
for eligible full-screen hosts. The current windowed destination remains available.
This change leaves the deployment target and Safari's request budget alone.

An acknowledged request could consume six seconds even when the app did nothing.
After the existing 1.5 second refusal interval, check once for an explicit off
state, unchanged membership and no full-screen Space owned by the process.
Keep the longer wait if any evidence is missing or the transition has begun.
Run this check only for an app Margin launched.

Once a failed request or a rolled-back layout leaves a window in ordinary mode,
allow one more native attempt when that parked window is selected again. Verify
the launch, sole window, active destination, layout, focus guards and absence of
a question. Skip a user placement, an outside open, a borrowed window or another
document. Preserve the original desktop frame through recovery. No background
retry, new polling, Dock policy change or relaunch is part of the retry.

On display 1 with 27.3 (26C62), the [joined prototype](../tools/hosting-lab/README.md#joining-a-native-full-screen-document)
filled four layouts in one Space and switched to a local surface and back
three times. The document returned to its original frame on release, but
macOS made the desktop current even when the shell held focus. Both displays
regained their original Spaces after cleanup. Keep the join methods in the lab
until native guest replacement, prompts and release preserve the active Space.
The current production return path can still leave an empty Space visible.
