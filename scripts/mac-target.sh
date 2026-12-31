# The Macs Margin.app is built for, said here only (decisions/2026-12-31-macos-27-on-apple-silicon.md).
# Read with `. scripts/mac-target.sh` by scripts/safari.sh, build-core.sh, make-xcode.sh, .github/workflows/release.yml
# and tools/screen-tests/apps/Chameleon/build.sh. What people read says it in words: README, docs/INSTALL.md,
# docs/store-listing.md and the release's notes.
MIN_MACOS=27.0                        # the oldest macOS it opens on
MAC_ARCH=arm64                        # Apple silicon, as Xcode, swiftc and lipo call it
MAC_RUST_TARGET=aarch64-apple-darwin  # and as Rust does
