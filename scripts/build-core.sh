#!/bin/sh
# margin-ffi (app/platforms/macos/ffi/: margin-core's hosting core behind a C interface) as the static library Margin.app's
# Swift links through `import MarginCore` (app/platforms/macos/ffi/include/module.modulemap's `link "margin_ffi"`).
#   sh scripts/build-core.sh            for the Macs Margin.app is built for (mac-target.sh): what scripts/safari.sh links
#   sh scripts/build-core.sh host       as cargo builds here on its own, no second copy: what tools/app-tests/run.sh links
# Prints the folder that holds libmargin_ffi.a.
set -e
cd "$(dirname "$0")/.."
. scripts/mac-target.sh
export MACOSX_DEPLOYMENT_TARGET="$MIN_MACOS"
CARGO="${CARGO:-$(command -v cargo || echo "$HOME/.cargo/bin/cargo")}"
if [ "${1:-}" = host ]; then
  "$CARGO" build -q --release --locked -p margin-ffi
  echo "$PWD/target/release"
  exit 0
fi
"$CARGO" build -q --release --locked -p margin-ffi --target "$MAC_RUST_TARGET"
echo "$PWD/target/$MAC_RUST_TARGET/release"
