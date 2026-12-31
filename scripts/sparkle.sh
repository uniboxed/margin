#!/bin/sh
# The framework that puts a new version of Margin in place (Sparkle, app/platforms/macos/updates/SparkleEngine.swift):
# one version, fetched once and checked by its hash, kept in target/sparkle/. Never in the repo.
#   sh scripts/sparkle.sh                         prints the folder it's in (Sparkle.framework, its license)
#   sh scripts/sparkle.sh embed <Margin.app> <identity> <--timestamp|--timestamp=none>
#                                                 puts it in the app and signs it (the app is signed after it)
# A newer version: its number and the hash of its .tar.xz here, then tools/update-tests/run.sh.
set -eu
cd "$(dirname "$0")/.."
VERSION=2.11.2
SHA256=5bf1bedbee125ed4de7fa2499969976ba5bd8e2a5bd0c2e3a6ad8757178ac528
FOLDER="$PWD/target/sparkle/$VERSION"

if [ ! -f "$FOLDER/.whole" ]; then
  mkdir -p target/sparkle
  NEW=$(mktemp -d "$PWD/target/sparkle/new.XXXXXX")
  trap 'rm -rf "$NEW"' EXIT
  curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 --max-time 300 -o "$NEW/archive" \
    "https://github.com/sparkle-project/Sparkle/releases/download/$VERSION/Sparkle-$VERSION.tar.xz"
  [ "$(shasum -a 256 "$NEW/archive" | cut -d' ' -f1)" = "$SHA256" ] || { echo "sparkle.sh: what came isn't Sparkle $VERSION (its hash differs)" >&2; exit 1; }
  mkdir "$NEW/x"
  tar -xJf "$NEW/archive" -C "$NEW/x" ./Sparkle.framework ./LICENSE ./bin/sign_update
  touch "$NEW/x/.whole"
  rm -rf "$FOLDER"
  mv "$NEW/x" "$FOLDER"
fi
[ "${1:-}" = embed ] || { echo "$FOLDER"; exit 0; }

APP=$2 IDENTITY=$3 TIMESTAMP=$4
IN="$APP/Contents/Frameworks/Sparkle.framework"
rm -rf "$IN"
mkdir -p "$APP/Contents/Frameworks"
ditto "$FOLDER/Sparkle.framework" "$IN"
# Its XPC services are for apps in the sandbox, which Margin isn't; the headers are for building only.
for part in XPCServices Headers PrivateHeaders Modules; do rm -rf "${IN:?}/$part" "$IN/Versions/B/$part"; done
cp "$FOLDER/LICENSE" "$IN/Versions/B/Resources/LICENSE"
# For the Macs Margin.app is for alone: Sparkle builds its three programs for Intel too.
. scripts/mac-target.sh
for bin in Sparkle Autoupdate Updater.app/Contents/MacOS/Updater; do
  lipo "$IN/Versions/B/$bin" -thin "$MAC_ARCH" -output "$IN/Versions/B/$bin.thin"
  chmod 755 "$IN/Versions/B/$bin.thin"
  mv "$IN/Versions/B/$bin.thin" "$IN/Versions/B/$bin"
done
# From the inside out, each with the app's identity. (Autoupdate's one entitlement names its maker's own app id: left out.)
sign() { codesign --force --sign "$IDENTITY" --options runtime "$TIMESTAMP" "$1"; }
sign "$IN/Versions/B/Autoupdate"
sign "$IN/Versions/B/Updater.app"
sign "$IN"
codesign --verify --strict --deep "$IN"
