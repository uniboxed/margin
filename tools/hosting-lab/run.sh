#!/bin/bash
# Disposable processes only. No installed copy, library, defaults, or browser.
set -euo pipefail
cd "$(dirname "$0")"
case "${1:---dry-run}" in
  --group|--group-side|--group-drag|--group-interface|--group-abrupt|--group-recover|--group-overview|--group-return|--group-interrupted|--dry-run|--self-check|--desktop|--full-screen|--joined|--joined-release|--joined-return|--exchange|--early|--size-first|--regular|--regular-early|--active-host|--local|--inset-control) ;;
  *) echo "Use $0 --dry-run to list supported tests." >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || exit 2
out="$(mktemp -d "${TMPDIR:-/tmp}/margin-placement.XXXXXXXX")"
trap 'rm -rf "$out"' EXIT
export CLANG_MODULE_CACHE_PATH="${CLANG_MODULE_CACHE_PATH:-$out/modules}"
case "${1:---dry-run}" in
  --dry-run|--self-check)
    xcrun clang -fobjc-arc -fmodules -Wall -Wextra -fsyntax-only -I../../app/platforms/macos/ffi/include Group.m
    echo "--group, --group-abrupt, --group-interrupted, --group-return, --group-overview, --group-interface, --group-drag and --group-recover check five native documents on an idle Mac"
    ;;
  --group|--group-side|--group-drag|--group-interface|--group-abrupt|--group-overview|--group-return|--group-interrupted|--group-recover)
    if [ "$(uname -m)" != arm64 ] || [ "$(sw_vers -buildVersion)" != 26C62 ]; then
      echo "Group test requires the verified build (arm64, 26C62)." >&2
      exit 2
    fi
    cargo build --quiet --locked --release -p margin-ffi
    xcrun clang -fobjc-arc -fmodules -Wall -Wextra -framework Cocoa -framework Security -framework WebKit -framework QuartzCore \
      -I../../app/platforms/macos/ffi/include Group.m "${CARGO_TARGET_DIR:-../../target}/release/libmargin_ffi.a" -o "$out/lab"
    unset MARGIN_LAB_DRAG MARGIN_LAB_INTERFACE MARGIN_LAB_ABRUPT MARGIN_LAB_OWNER MARGIN_LAB_INTERRUPTED MARGIN_LAB_RETURN MARGIN_LAB_OVERVIEW MARGIN_LAB_SIDE
    case "$1" in
      --group-interface|--group-drag)
        if [ "$1" = --group-drag ]; then export MARGIN_LAB_DRAG=1; fi
        mkdir "$out/interface"
        (cd ../.. && node scripts/build.ts && node tools/hosting-lab/group-interface.mts "$out/interface")
        export MARGIN_LAB_INTERFACE="$out/interface"
        "$out/lab" --check-interface
        ;;
      --group-recover) export MARGIN_LAB_OWNER=1 ;;
      --group-side) export MARGIN_LAB_SIDE=1 ;;
      --group-overview) export MARGIN_LAB_OVERVIEW=1 ;;
      --group-return) export MARGIN_LAB_RETURN=1 ;;
      --group-interrupted) export MARGIN_LAB_INTERRUPTED=1 MARGIN_LAB_ABRUPT=1 ;;
      --group-abrupt) export MARGIN_LAB_ABRUPT=1 ;;
    esac
    "$out/lab" --session-state >"$out/before"
    result=0
    MARGIN_LAB_RUN=1 "$out/lab" --run || result=$?
    # The last ordered window can change the active display on process exit.
    sleep 1
    if ! "$out/lab" --session-state >"$out/after" || ! cmp -s "$out/before" "$out/after"; then
      echo "Display or Space selection changed after the test process exited." >&2
      exit 49
    fi
    exit "$result"
    ;;
esac
testApp="../screen-tests/apps/Chameleon"
swiftc -swift-version 5 -O -target arm64-apple-macos27.0 -D MARGIN_HOSTING_LAB "$testApp/Switches.swift" "$testApp/main.swift" -o "$out/Chameleon"
mkdir -p "$out/Guest.app/Contents/MacOS"
cp "$out/Chameleon" "$out/Guest.app/Contents/MacOS/Chameleon"
cat > "$out/Guest.app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>test.margin.placement.chameleon</string>
<key>CFBundleExecutable</key><string>Chameleon</string>
<key>CFBundleName</key><string>Test document</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
<key>LSMinimumSystemVersion</key><string>27.0</string>
</dict></plist>
PLIST
if [ "${1:-}" = --regular ] || [ "${1:-}" = --regular-early ]; then
  plutil -replace LSUIElement -bool NO "$out/Guest.app/Contents/Info.plist"
fi
codesign --force --sign - "$out/Guest.app"
if [ "${1:-}" = --exchange ]; then
  cp -R "$out/Guest.app" "$out/Other.app"
  plutil -replace CFBundleIdentifier -string test.margin.placement.other "$out/Other.app/Contents/Info.plist"
  codesign --force --sign - "$out/Other.app"
fi
swiftc -swift-version 5 -O -target arm64-apple-macos27.0 ../screen-tests/suite/WindowServer.swift Joined.swift main.swift -o "$out/probe"
"$out/Chameleon" --describe -ChameleonRestore 3:normal:code
"$out/probe" "${1:---dry-run}"
