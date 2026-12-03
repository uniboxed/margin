#!/bin/bash
# Runs a scenario (scenarios.mts) on the WebKit host against Margin's Safari
# build: ./run.sh <scenario> | ./run.sh all | ./run.sh path/to/scenario.json
# Exits 1 if a check failed. Nothing shows on screen. Run `npm run build` first.
# Several runs can go at once with their own MARGIN_HOST_PORT (default 47811)
# and MARGIN_HOST_BUILD (default build/); MARGIN_HOST_TIMEOUT: seconds per run; MARGIN_HOST_SLOW: every
# check's wait that many times longer (CI's virtual Macs; default 1);
# MARGIN_HOST_DIST: another Safari build to test (default ../../dist/webkit; a relative
# path is from tools/webkit-host).
set -u
cd "$(dirname "$0")"
BUILD="${MARGIN_HOST_BUILD:-$PWD/build}" # absolute: WebKit loads the extension from a file URL
PORT="${MARGIN_HOST_PORT:-47811}"
export MARGIN_HOST_PORT=$PORT
NODE=$(command -v node || echo /opt/homebrew/bin/node)
mkdir -p "$BUILD"

# The host program, rebuilt when host.swift changes.
if [ ! -x "$BUILD/host" ] || [ host.swift -nt "$BUILD/host" ]; then
  swiftc -O host.swift -o "$BUILD/host" || exit 1
fi

# Margin.app's real end of the link (link-server/main.swift with app/platforms/macos/shell's link files, built
# as the app target builds them, over margin-core's link: scripts/build-core.sh host) for the `app*` steps.
LINK_SOURCES=(link-server/main.swift ../../app/platforms/macos/shell/ExtensionLink.swift ../../app/platforms/macos/shell/RelayLink.swift ../../app/platforms/macos/shell/LinkMessage.swift ../../app/platforms/macos/shell/StateMirror.swift ../../app/platforms/macos/shell/Diagnostics.swift)
CORE_LIB=$(sh ../../scripts/build-core.sh host) || exit 1
if [ ! -x "$BUILD/link-server" ] || [ -n "$(find "${LINK_SOURCES[@]}" -newer "$BUILD/link-server" 2>/dev/null)" ] || [ "$CORE_LIB/libmargin_ffi.a" -nt "$BUILD/link-server" ]; then
  swiftc -swift-version 5 -default-isolation MainActor -enable-upcoming-feature InferIsolatedConformances -enable-upcoming-feature NonisolatedNonsendingByDefault -I ../../app/platforms/macos/ffi/include -L "$CORE_LIB" "${LINK_SOURCES[@]}" -o "$BUILD/link-server" || exit 1
fi
export MARGIN_LINK_SERVER="$BUILD/link-server"

# A test copy of dist/webkit whose console output goes to the page server
# (hook.js, prepended to the background and content bundles).
rm -rf "$BUILD/ext" && cp -R "${MARGIN_HOST_DIST:-../../dist/webkit}" "$BUILD/ext" || exit 1
for f in background.bundle.js content/content.bundle.js; do
  sed "s/__PORT__/$PORT/" hook.js | cat - "$BUILD/ext/$f" > "$BUILD/ext/$f.tmp" && mv "$BUILD/ext/$f.tmp" "$BUILD/ext/$f"
done

# An old copy of Margin for the "installOld" step (one still running beside the installed one):
# the Safari build at MARGIN_HOST_OLD_REF (default main), with the same hook, its lines
# marked "old".
OLD_REF="${MARGIN_HOST_OLD_REF:-main}"
# dist/ isn't committed (since 2026-11-06): the old ref's source is built here when it has none.
rm -rf "$BUILD/old" && mkdir -p "$BUILD/old"
# (Its Safari build: dist/webkit, or dist/safari in a ref from before 2026-11-09.)
old_dist() { for d in "$BUILD/old/dist/webkit" "$BUILD/old/dist/safari"; do [ -d "$d" ] && { echo "$d"; return; }; done; }
if git -C ../.. archive "$OLD_REF" 2>/dev/null | tar -x -C "$BUILD/old" 2>/dev/null; then
  if [ -z "$(old_dist)" ]; then
    ln -s "$(cd ../.. && pwd)/node_modules" "$BUILD/old/node_modules"
    (cd "$BUILD/old" && if [ -f scripts/build.ts ]; then node scripts/build.ts; else node scripts/build.js; fi >/dev/null 2>&1) || echo "the old build ($OLD_REF) didn't build: installOld can't run" >&2
  fi
fi
if [ -n "$(old_dist)" ]; then
  export MARGIN_HOST_OLD_EXT="$(old_dist)"
  for f in background.bundle.js content/content.bundle.js; do
    sed "s/__PORT__/$PORT/; s/\"bg\" : \"cs \"/\"old bg\" : \"old cs \"/; s/where === \"bg\"/where.endsWith(\"bg\")/g" hook.js | cat - "$MARGIN_HOST_OLD_EXT/$f" > "$MARGIN_HOST_OLD_EXT/$f.tmp" && mv "$MARGIN_HOST_OLD_EXT/$f.tmp" "$MARGIN_HOST_OLD_EXT/$f"
  done
fi

run_one() {
  local name=$1 status
  if [[ "$name" == *.json ]]; then
    cp "$name" "$BUILD/scenario.json" && name=scenario
  else
    "$NODE" scenarios.mts "$name" > "$BUILD/$name.json" || return 2
  fi
  "$NODE" server.mts > "$BUILD/server.log" 2>&1 &
  local server=$!
  sleep 0.5
  "$BUILD/host" "$BUILD/ext" "http://127.0.0.1:$PORT" "$BUILD/$name.json" > "$BUILD/host.log" 2>&1
  status=$?
  kill "$server" 2>/dev/null
  echo "=== $name"
  cat "$BUILD/host.log"
  echo "--- Margin's console"
  grep -v "server on" "$BUILD/server.log"
  return $status
}

if [ "${1:-}" = all ]; then
  failed=0
  for name in $("$NODE" -e "import('./scenarios.mts').then((m) => console.log(Object.keys(m.SCENARIOS).join(' ')))"); do
    run_one "$name" && continue
    # On CI (MARGIN_TEST_RETRY=1; never locally) a scenario that failed runs once more on its own: a pass then is a
    # flake, told and written to test-results/flaky.json (scripts/flaky.mts), a second failure fails the run.
    if [ "${MARGIN_TEST_RETRY:-}" = 1 ]; then
      echo "=== $name failed: run once more on its own"
      if run_one "$name"; then (cd ../.. && "$NODE" scripts/flaky.mts note "tools/webkit-host $name"); continue; fi
    fi
    failed=1
  done
  exit $failed
fi
run_one "${1:?usage: run.sh <scenario>|all}"
