#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister"

mops install

moc="$(mops toolchain bin moc)"
# shellcheck disable=SC2046
"$moc" --check -Werror src/main.mo $(mops sources)

tmp="$(mktemp -d)"
test_pid=""
bench_pid=""
cleanup() {
  # A negative pid is the process group: mops and the processes that it started.
  # SIGKILL, because the pocket-ic server continues to run after SIGTERM and SIGINT.
  if [ -n "$test_pid" ]; then kill -KILL -- "-$test_pid" 2>/dev/null || true; fi
  if [ -n "$bench_pid" ]; then kill -KILL -- "-$bench_pid" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The tests and the benches run at the same time. `set -m` gives each job its own process group, so
# cleanup can stop all of it. The output goes to files, so that the lines do not mix.
set -m
mops test >"$tmp/test.log" 2>&1 </dev/null &
test_pid=$!
mops bench >"$tmp/bench.log" 2>&1 </dev/null &
bench_pid=$!
set +m

test_status=0
wait "$test_pid" || test_status=$?
test_pid=""
bench_status=0
wait "$bench_pid" || bench_status=$?
bench_pid=""

echo "--> mops test (exit $test_status)"
cat "$tmp/test.log"
echo "--> mops bench (exit $bench_status)"
cat "$tmp/bench.log"
if [ "$test_status" -ne 0 ] || [ "$bench_status" -ne 0 ]; then
  echo "mops test exit code: $test_status, mops bench exit code: $bench_status" >&2
  exit 1
fi

# Compile to WASM with the project's recipe (needs no running network).
(cd .. && icp build analytics)

# One compile gives the Candid (analytics.did) and the stable signature (analytics.most).
# shellcheck disable=SC2046
"$moc" src/main.mo $(mops sources) --idl --stable-types -o "$tmp/analytics.wasm"

# The committed Candid must match what moc generates.
diff -u analytics.did "$tmp/analytics.did" || {
  echo "canister/analytics.did is out of date" >&2
  exit 1
}

# An upgrade of the deployed canister must keep its stable data: the current source must be
# compatible with the baseline, the stable signature of the last release. It is updated at each
# release (see README, Development).
"$moc" --stable-compatible stable/before.most "$tmp/analytics.most" || {
  echo "the canister upgrade is not stable-compatible with canister/stable/before.most" >&2
  exit 1
}

# Two-upgrade check: this build must upgrade from itself. This keeps a later PR from shipping a
# migration that blocks the next upgrade: a `with migration` clause makes the build incompatible with
# its own signature.
"$moc" --stable-compatible "$tmp/analytics.most" "$tmp/analytics.most" || {
  echo "the canister cannot be upgraded to itself (a leftover \`with migration\` clause gives M0263)" >&2
  exit 1
}
