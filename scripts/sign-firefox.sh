#!/bin/sh
# Mozilla's signature on Margin's add-on for Firefox, which everyday Firefox asks for. Unlisted: Mozilla checks and signs the
# file and gives it back, and it isn't in their store. (docs/DEVELOPMENT.md "Firefox (macOS)")
#
#   scripts/sign-firefox.sh [<commit>]     (--dry: all but the sending)
#
# The keys of https://addons.mozilla.org/developers/addon/api/key/ come from the Mac's Keychain (service `margin-mozilla-addon`,
# accounts `issuer` and `secret`), or from two files, one each: AMO_ISSUER_FILE and AMO_SECRET_FILE. They're read here only, and
# never shown, nor on a command line. What's sent: the add-on as built from <commit> (HEAD), and the sources it's built from,
# which Mozilla asks for with bundled code. Nothing that isn't committed. The signed file comes to dist/signed/.
# Mozilla signs a version once, so each has the commit's count as a fourth number (0.1.1.1234).
set -eu
cd "$(dirname "$0")/.."
WEB_EXT=web-ext@10.10.0
SOURCES="extension app/platforms/macos/updates/updates.json app/shared/core/websites/NOTICE.txt app/shared/host app/shared/ui scripts types package.json package-lock.json tsconfig.json LICENSE"
dry=; [ "${1:-}" != --dry ] || { dry=1; shift; }
commit=$(git rev-parse --verify "${1:-HEAD}^{commit}")
key() { if [ -n "$2" ]; then cat "$2"; else security find-generic-password -s margin-mozilla-addon -a "$1" -w 2>/dev/null; fi; }
if [ -z "$dry" ]; then
  [ -n "$(key issuer "${AMO_ISSUER_FILE:-}")" ] && [ -n "$(key secret "${AMO_SECRET_FILE:-}")" ] || { echo "No keys: neither in the Keychain nor in the files named." >&2; exit 1; }
fi
work=$(mktemp -d "${TMPDIR:-/tmp}/margin-firefox.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/src" "$work/out"
# shellcheck disable=SC2086
git archive "$commit" -- $SOURCES | tar -x -C "$work/src"
version=$(node -p "require('$work/src/extension/manifest.json').version").$(git rev-list --count "$commit")
cat > "$work/src/BUILD.md" <<END
Margin's add-on for Firefox, from https://github.com/uniboxed/margin ($commit).

Node 26, macOS or Linux:

    npm ci --ignore-scripts
    node scripts/build.ts firefox

The add-on is dist/gecko/, bundled by esbuild (package-lock.json has its version). Its manifest's version is then set to $version.
END
(cd "$work/src" && COPYFILE_DISABLE=1 zip -qr "$work/source.zip" .)
(cd "$work/src" && npm ci --ignore-scripts --no-audit --no-fund --silent && node scripts/build.ts firefox)
node -e 'const f = require("node:fs"), [p, v] = process.argv.slice(1), m = JSON.parse(f.readFileSync(p)); m.version = v; f.writeFileSync(p, JSON.stringify(m, null, 2) + "\n")' "$work/src/dist/gecko/manifest.json" "$version"
npx --yes "$WEB_EXT" lint --source-dir="$work/src/dist/gecko" --self-hosted --no-config-discovery
echo "Margin for Firefox $version, $(du -h "$work/source.zip" | cut -f1 | tr -d ' ') of sources with it"
[ -z "$dry" ] || exit 0
WEB_EXT_API_KEY=$(key issuer "${AMO_ISSUER_FILE:-}") WEB_EXT_API_SECRET=$(key secret "${AMO_SECRET_FILE:-}") npx --yes "$WEB_EXT" sign --channel=unlisted --no-input --no-config-discovery \
  --source-dir="$work/src/dist/gecko" --artifacts-dir="$work/out" --upload-source-code="$work/source.zip" --approval-timeout="${AMO_WAIT_MS:-900000}"
mkdir -p dist/signed
for xpi in "$work"/out/*.xpi; do
  [ -s "$xpi" ] || { echo "Nothing signed came back." >&2; exit 1; }
  # (Where Firefox looks for the next one: without it this one would stay for ever.)
  unzip -p "$xpi" manifest.json | node -e 'const f = require("node:fs"), at = (p) => JSON.parse(f.readFileSync(p, "utf8")).browser_specific_settings.gecko.update_url, ours = at(process.argv[1]); process.exit(ours && at(0) === ours ? 0 : 1)' "$work/src/dist/gecko/manifest.json" ||
    { echo "What came back signed doesn't look for updates where Margin's add-on does." >&2; exit 1; }
  mv "$xpi" "dist/signed/margin-$version-firefox.xpi"
done
echo "Signed: $PWD/dist/signed/margin-$version-firefox.xpi"
