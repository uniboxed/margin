#!/bin/bash
# Disposable processes only. No installed copy, library, defaults, or browser.
set -euo pipefail
cd "$(dirname "$0")"
case "${1:---dry-run}" in
  --dry-run|--self-check|--desktop|--full-screen|--joined|--joined-release|--joined-return|--exchange|--early|--size-first|--regular|--regular-early|--active-host|--local|--inset-control) ;;
  *) echo "Use $0 --dry-run to list supported tests." >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || exit 2
out="$(mktemp -d "${TMPDIR:-/tmp}/margin-placement.XXXXXXXX")"
trap 'rm -rf "$out"' EXIT
export CLANG_MODULE_CACHE_PATH="${CLANG_MODULE_CACHE_PATH:-$out/modules}"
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
