#!/bin/sh
# Puts the add-on Mozilla signed (scripts/sign-firefox.sh) in the place of the unsigned one on a draft release, with its line
# in SHA256SUMS.txt. Mozilla's keys stay on this Mac: GitHub never has them. (docs/DEVELOPMENT.md "Firefox (macOS)")
#
#   scripts/release-firefox.sh v0.2.0 [<signed .xpi>]     (--dry: all but the upload)
#
# The file: the last one of that version in dist/signed/, or the one named. It has to be the release's own add-on, file for
# file: only the version in its manifest and Mozilla's signature may be different.
set -eu
cd "$(dirname "$0")/.."
dry=; [ "${1:-}" != --dry ] || { dry=1; shift; }
tag=${1:?"Which release? Such as v0.2.0"}
version=${tag#v}
name="margin-$version-firefox-extension.xpi"
signed=${2:-$(ls dist/signed/margin-"$version".*-firefox.xpi 2>/dev/null | sort -t. -k4,4n | tail -1)}
[ -s "$signed" ] || { echo "No signed add-on for $version in dist/signed/. First: scripts/sign-firefox.sh $tag" >&2; exit 1; }
work=$(mktemp -d "${TMPDIR:-/tmp}/margin-release.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/draft" "$work/ours" "$work/theirs" "$work/new"
# (MARGIN_DRAFT_DIR: the two files from a folder, for a try without GitHub.)
if [ -n "${MARGIN_DRAFT_DIR:-}" ]; then cp "$MARGIN_DRAFT_DIR/$name" "$MARGIN_DRAFT_DIR/SHA256SUMS.txt" "$work/draft/"
else
  [ "$(gh release view "$tag" --json isDraft --jq .isDraft)" = true ] || { echo "$tag isn't a draft: what people already have stays as it is." >&2; exit 1; }
  gh release download "$tag" --dir "$work/draft" --pattern "$name" --pattern SHA256SUMS.txt
fi
sum() { shasum -a 256 "$1" | cut -d' ' -f1; }
line="$(sum "$work/draft/$name")  $name"
grep -qxF "$line" "$work/draft/SHA256SUMS.txt" || { echo "SHA256SUMS.txt doesn't have the add-on that's on the draft." >&2; exit 1; }
unzip -q "$work/draft/$name" -d "$work/ours"
unzip -q "$signed" -d "$work/theirs"
[ -s "$work/theirs/META-INF/mozilla.rsa" ] || { echo "$signed has no signature of Mozilla's." >&2; exit 1; }
theirs=$(node -p 'require(process.argv[1]).version' "$work/theirs/manifest.json")
case "$theirs" in "$version".*) ;; *) echo "$signed is $theirs, not $version." >&2; exit 1 ;; esac
rm -rf "$work/ours/META-INF" "$work/theirs/META-INF"
node -e 'const f = require("node:fs"); for (const d of process.argv.slice(1)) { const p = d + "/manifest.json", m = JSON.parse(f.readFileSync(p)); delete m.version; f.writeFileSync(p, JSON.stringify(m)); }' "$work/ours" "$work/theirs"
diff -r "$work/ours" "$work/theirs" >&2 || { echo "$signed isn't this release's add-on: sign the release's commit." >&2; exit 1; }
cp "$signed" "$work/new/$name"
new="$(sum "$work/new/$name")  $name"
awk -v old="$line" -v new="$new" '{ print ($0 == old ? new : $0) }' "$work/draft/SHA256SUMS.txt" > "$work/new/SHA256SUMS.txt"
echo "$name: $theirs, signed by Mozilla, the same files as the draft's."
diff "$work/draft/SHA256SUMS.txt" "$work/new/SHA256SUMS.txt" || true
[ -z "$dry" ] || exit 0
gh release upload "$tag" "$work/new/$name" "$work/new/SHA256SUMS.txt" --clobber
echo "On the draft: $name and SHA256SUMS.txt"
