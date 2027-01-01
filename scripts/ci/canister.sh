#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister"

mops install

moc="$(mops toolchain bin moc)"
# shellcheck disable=SC2046
"$moc" --check -Werror src/main.mo $(mops sources)

# `${x[@]+"${x[@]}"}` below: bash 3.2 (macOS) stops at an empty array without it.
tmp="$(mktemp -d)"
names=()
pids=()
cleanup() {
  # A negative pid is the process group: mops and the processes that it started.
  # SIGKILL, because the pocket-ic server continues to run after SIGTERM and SIGINT.
  for pid in ${pids[@]+"${pids[@]}"}; do
    if [ -n "$pid" ]; then kill -KILL -- "-$pid" 2>/dev/null || true; fi
  done
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The benches give the same instruction counts for the same input, so they run only when a file that they
# read is not the same as on main. The mops version is pinned here, because the global one can change.
bench_mops="ic-mops@3.9.0"
benches=()
if bash ../scripts/unchanged.sh canister/src canister/bench canister/mops.toml canister/mops.lock \
  scripts/ci/canister.sh scripts/unchanged.sh; then
  echo "--> mops bench: skipped, its input is the same as on main"
else
  shopt -s nullglob
  benches=(bench/*.bench.mo)
  shopt -u nullglob
  [ "${#benches[@]}" -gt 0 ] || { echo "no bench files in canister/bench" >&2; exit 1; }
  # npx in the jobs below then finds the package in its cache.
  npx --yes "$bench_mops" --version
fi

# Two `mops bench` in one folder delete the build files of each other. So each bench file runs in its
# own copy of the canister, and the copy has only this bench file.
for file in ${benches[@]+"${benches[@]}"}; do
  copy="$tmp/$(basename "$file" .bench.mo)"
  mkdir -p "$copy/bench"
  cp -r mops.toml mops.lock src "$copy/"
  cp "$file" "$copy/bench/"
done

# The tests and the benches run at the same time. `set -m` gives each job its own process group, so
# cleanup can stop all of it. The output goes to files, so that the lines do not mix.
set -m
names+=("mops test")
mops test >"$tmp/0.log" 2>&1 </dev/null &
pids+=("$!")
for file in ${benches[@]+"${benches[@]}"}; do
  name="$(basename "$file" .bench.mo)"
  (cd "$tmp/$name" && exec npx --yes "$bench_mops" bench) >"$tmp/${#names[@]}.log" 2>&1 </dev/null &
  pids+=("$!")
  names+=("mops bench $name")
done
set +m

failed=""
for i in "${!names[@]}"; do
  status=0
  wait "${pids[$i]}" || status=$?
  pids[i]=""
  echo "--> ${names[$i]} (exit $status)"
  cat "$tmp/$i.log"
  [ "$status" -eq 0 ] || failed="$failed, ${names[$i]} (exit $status)"
done
if [ -n "$failed" ]; then
  echo "failed: ${failed#, }" >&2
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
# release (see docs/development.md, Development).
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
