#!/bin/sh
# The stand-in's program (main.swift with Margin.app's own code and Sparkle), for this Mac: prints where it is.
set -eu
cd "$(dirname "$0")/../.."
OUT="${MARGIN_UPDATE_TESTS_BUILD:-$PWD/target/update-tests}"
mkdir -p "$OUT"
SPARKLE=$(sh scripts/sparkle.sh)
LIB=$(sh scripts/build-core.sh host)
set -- tools/update-tests/main.swift
for folder in $(grep -v '^#' app/platforms/macos/swift-sources.txt); do set -- "$@" "$folder"/*.swift; done
if [ ! -x "$OUT/stand-in" ] || [ -n "$(find "$@" "$LIB/libmargin_ffi.a" -newer "$OUT/stand-in" 2>/dev/null)" ]; then
  swiftc -swift-version 5 -default-isolation MainActor -enable-upcoming-feature InferIsolatedConformances -enable-upcoming-feature NonisolatedNonsendingByDefault \
    -I app/platforms/macos/ffi/include -L "$LIB" -F "$SPARKLE" -Xlinker -rpath -Xlinker @executable_path/../Frameworks \
    -j"$(sysctl -n hw.ncpu)" "$@" -o "$OUT/stand-in.new" >&2
  mv "$OUT/stand-in.new" "$OUT/stand-in"
fi
echo "$OUT/stand-in"
