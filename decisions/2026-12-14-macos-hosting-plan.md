# Plan independent window hosting on macOS 27 and later (`feat/arcadia-library`, 2026-12-14)

Target macOS 27.0 and later on Apple silicon for the next Mac packaging change. Cover 27.0 through
27.2 as well as the changed behavior on 27.3. Remove the pre-27 and Intel requirements in the same
change as the build, archive, installer and release checks. Leave the Windows targets alone.

The hosting plan (`docs/MACOS-HOSTING-PLAN.md`, outdated and taken out on 2026-12-31, still in git's
history) gives each Margin window and pane its own presentation while sharing observation and
scheduling. The current session parks another Margin window even for unrelated items. The [tile
route](2026-12-14-native-app-tiles.md) can leave an empty Space. The [ordinary
route](2026-12-14-process-placement.md) can lose height or affect a whole process. Prove ordinary
placement, ordering, input and recovery with disposable windows before changing defaults. Keep the
verified existing path available during the transition.

On macOS 27.3 (26C62) with Xcode 27.2, temporary arm64 builds of the Swift helper and Rust connector
both reported a Mach-O minimum of 27.0. The Rust FFI library also built for arm64. These checks
did not package or launch Margin. The signed app and extension, real OS matrix, simultaneous windows,
Mission Control and CPU, memory and latency comparisons remain to be verified. This planning decision
does not change the installed app, the current release minimum or either placement implementation.
