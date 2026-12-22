#!/usr/bin/env bash
set -euo pipefail

# Tests the selection of scripts/ci.sh in a temp copy with 3 fake checks. No build here: it must stay fast.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/scripts/ci"
cp scripts/ci.sh "$tmp/scripts/"
for name in a b-long c; do
  echo "echo ran $name" >"$tmp/scripts/ci/$name.sh"
done

out=""
# Run the copy and compare its exit code. The output goes to $out.
expect_exit() {
  local want="$1" status=0
  shift
  out="$(bash "$tmp/scripts/ci.sh" "$@" 2>&1)" || status=$?
  [ "$status" -eq "$want" ] || {
    echo "error: ci.sh $*: expected exit $want, got $status: $out" >&2
    exit 1
  }
}

# Compare the checks that ran, in order, and their lines in the time table.
expect_ran() {
  local want="$1" ran table
  ran="$(sed -n 's|^==> scripts/ci/\(.*\)\.sh$|\1|p' <<<"$out" | xargs)"
  table="$(sed -nE 's/^([^ ]+) +[0-9]+ s  (ok|FAILED)$/\1/p' <<<"$out" | xargs)"
  if [ "$ran" != "$want" ] || [ "$table" != "$want" ]; then
    echo "error: expected the checks '$want', ran '$ran', table '$table': $out" >&2
    exit 1
  fi
}

expect_exit 0
expect_ran "a b-long c"
expect_exit 0 --only b-long
expect_ran "b-long"
expect_exit 0 --only c,a
expect_ran "a c"
expect_exit 0 --except b-long
expect_ran "a c"
expect_exit 0 --except a,c
expect_ran "b-long"

# A bad selection exits with 2, runs nothing and prints the valid names.
expect_error() {
  expect_exit 2 "$@"
  expect_ran ""
  grep -qx "valid names: a b-long c" <<<"$out" || {
    echo "error: ci.sh $*: the valid names are missing: $out" >&2
    exit 1
  }
}
expect_error --only nope
expect_error --only a,nope
expect_error --except nope
expect_error --only b
expect_error --only a.sh
expect_error --only '*'
expect_error --only
expect_error --only ""
expect_error --except ""
expect_error --only ,
expect_error --only a,
expect_error --only "a, c"
expect_error --only $'a\nc'
expect_error --only a --except c
expect_error --only a --only c
expect_error --except a,b-long,c
expect_error --onyl a
expect_error --only=a
expect_error a
expect_error ""

# The first failure stops the run and keeps its exit code.
echo "exit 7" >"$tmp/scripts/ci/b-long.sh"
expect_exit 7
expect_ran "a b-long"
if ! grep -Eq '^a +[0-9]+ s  ok$' <<<"$out" || ! grep -Eq '^b-long +[0-9]+ s  FAILED$' <<<"$out"; then
  echo "error: the time table of a failed run is wrong: $out" >&2
  exit 1
fi
expect_exit 0 --except b-long
expect_ran "a c"

echo "ci-select: ok"
