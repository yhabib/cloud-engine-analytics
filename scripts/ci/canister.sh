set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister"

mops install
mops test
mops bench

# Compile to WASM with the project's recipe (needs no running network).
(cd .. && icp build analytics)

# The committed Candid must match what moc generates.
moc="$(mops toolchain bin moc)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# shellcheck disable=SC2046
"$moc" src/main.mo $(mops sources) --idl -o "$tmp/analytics.wasm"
diff -u analytics.did "$tmp/analytics.did" || {
  echo "canister/analytics.did is out of date" >&2
  exit 1
}
