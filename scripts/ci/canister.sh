#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister"

mops install

moc="$(mops toolchain bin moc)"
# shellcheck disable=SC2046
"$moc" --check -Werror src/main.mo $(mops sources)

mops test
mops bench

# Compile to WASM with the project's recipe (needs no running network).
(cd .. && icp build analytics)

# The committed Candid must match what moc generates.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# shellcheck disable=SC2046
"$moc" src/main.mo $(mops sources) --idl -o "$tmp/analytics.wasm"
diff -u analytics.did "$tmp/analytics.did" || {
  echo "canister/analytics.did is out of date" >&2
  exit 1
}

# An upgrade of the deployed canister must keep its stable data: the current source must be
# compatible with the baseline, the stable signature of the last release. It is updated at each
# release (see README, Development).
# shellcheck disable=SC2046
"$moc" src/main.mo $(mops sources) --stable-types -o "$tmp/new.wasm"
"$moc" --stable-compatible stable/before.most "$tmp/new.most" || {
  echo "the canister upgrade is not stable-compatible with canister/stable/before.most" >&2
  exit 1
}

# Two-upgrade check: this build must upgrade from itself. This keeps a later PR from shipping a
# migration that blocks the next upgrade: a `with migration` clause makes the build incompatible with
# its own signature.
"$moc" --stable-compatible "$tmp/new.most" "$tmp/new.most" || {
  echo "the canister cannot be upgraded to itself (a leftover \`with migration\` clause gives M0263)" >&2
  exit 1
}
