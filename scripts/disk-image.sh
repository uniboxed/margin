#!/bin/sh
# Margin's download: a disk image whose window is Margin's own, with the app in its margin and the Applications folder
# on the page (app/platforms/macos/disk-image/, its picture by scripts/disk-picture.ts).
#   sh scripts/disk-image.sh <Margin.app> <out.dmg> [identity]
# With an identity the image is signed too (a release's, before it's notarized). The app goes in as it is: signed, and
# stapled, before this. Its tool (dmgbuild) is fetched once, by its hash, into target/disk-image/.
set -eu
cd "$(dirname "$0")/.."
APP=$1 OUT=$2 IDENTITY=${3:-}
HERE="$PWD/app/platforms/macos/disk-image" TOOLS="$PWD/target/disk-image"
[ "$(basename "$APP")" = Margin.app ] && [ -d "$APP/Contents" ] || { echo "disk-image.sh: $APP isn't a Margin.app" >&2; exit 1; }

WANTS=$(shasum -a 256 "$HERE/requirements.txt" | cut -d' ' -f1)
if [ "$(cat "$TOOLS/.whole" 2>/dev/null || true)" != "$WANTS" ]; then
  rm -rf "${TOOLS:?}"
  python3 -m venv "$TOOLS"
  "$TOOLS/bin/pip" install --quiet --disable-pip-version-check --require-hashes --only-binary :all: -r "$HERE/requirements.txt"
  echo "$WANTS" > "$TOOLS/.whole"
fi

rm -f "$OUT"
"$TOOLS/bin/dmgbuild" -s "$HERE/settings.py" -D here="$HERE" -D app="$APP" Margin "$OUT" >/dev/null
[ -z "$IDENTITY" ] || codesign --sign "$IDENTITY" --timestamp "$OUT"

# What's in it is what went in, and it opens as it should: looked at where nothing else sees it.
AT=$(mktemp -d "${TMPDIR:-/tmp}/margin-image.XXXXXX")
trap 'hdiutil detach -quiet -force "$AT" 2>/dev/null || true; rmdir "$AT" 2>/dev/null || true' EXIT
hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$AT" "$OUT"
wrong() { echo "disk-image.sh: $1" >&2; exit 1; }
diff -r "$APP" "$AT/Margin.app" >/dev/null || wrong "the app in it isn't the one given"
[ "$(readlink "$AT/Applications")" = /Applications ] || wrong "no Applications folder in it"
for part in .DS_Store .background.tiff .VolumeIcon.icns; do [ -s "$AT/$part" ] || wrong "$part isn't in it"; done
if codesign --verify "$APP" 2>/dev/null; then codesign --verify --deep --strict "$AT/Margin.app" || wrong "the app's signature didn't survive it"; fi
echo "$OUT: $(du -h "$OUT" | cut -f1 | tr -d ' ')"
