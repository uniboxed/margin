#!/bin/sh
# Rust for CI's Mac jobs (.github/workflows/ci.yml): the newest stable, by the runner's own rustup.
#
#   scripts/ci-rust.sh [rustup toolchain install's own options, as --component rustfmt,clippy]
#
# Our Mac's three runners are one user with one ~/.rustup, and their jobs start together: one at a time here, or a day
# with a new Rust has all three updating it at once, each undoing the other's (main's nightly, 2026-12-31: three jobs
# failed so, the toolchain left half updated). An update that fails is done once more from nothing.
set -eu
if [ "${MARGIN_RUST_LOCKED:-}" != 1 ]; then
  MARGIN_RUST_LOCKED=1 exec /usr/bin/lockf -k -t 900 "$HOME/.rustup-install.lock" "$0" "$@"
fi
# (A runner registered again has the PATH of the shell that did it: cargo's folder said to this job's later steps too.)
PATH="$HOME/.cargo/bin:$PATH"
export PATH
if [ -n "${GITHUB_PATH:-}" ]; then echo "$HOME/.cargo/bin" >> "$GITHUB_PATH"; fi
command -v rustup >/dev/null || curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --no-modify-path --default-toolchain none
install() { rustup toolchain install stable --profile minimal --no-self-update "$@" && rustup run stable rustc --version && rustup run stable cargo --version; }
install "$@" || { rustup toolchain uninstall stable; install "$@"; }
rustup default stable
