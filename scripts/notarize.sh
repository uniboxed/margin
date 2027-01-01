#!/bin/sh
# Apple's check for malicious software, for what a release gives out (.github/workflows/release.yml):
#   sh scripts/notarize.sh <a zip or a disk image>
# It waits for Apple's answer, and prints Apple's reasons if that isn't "Accepted". The ticket is stapled afterwards, to
# the app or the disk image itself (`xcrun stapler staple`): a zip can't carry one. Wants the App Store Connect key in
# NOTARY_KEY_ID, NOTARY_ISSUER_ID and NOTARY_KEY_P8 (base64).
set -eu
DIR=$(mktemp -d "${TMPDIR:-/tmp}/margin-notary.XXXXXX")
trap 'rm -rf "${DIR:?}"' EXIT
(umask 077 && printf '%s' "$NOTARY_KEY_P8" | base64 --decode > "$DIR/key.p8")
apple() { xcrun notarytool "$@" --key "$DIR/key.p8" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER_ID"; }
apple submit "$1" --wait --output-format json > "$DIR/answer.json"
cat "$DIR/answer.json"; echo
said() { plutil -extract "$1" raw "$DIR/answer.json"; }
[ "$(said status)" = Accepted ] || { apple log "$(said id)"; echo "::error::notarization: $(basename "$1") not accepted (Apple's log above)"; exit 1; }
