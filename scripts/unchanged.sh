#!/usr/bin/env bash
# Exits with 0 when the given files and folders are the same as on main, else with 1. A check can then
# skip a slow step, because the step passed on main with the same input. If the script cannot find out,
# it exits with 1, so that the step runs. A local run does not ask GitHub if main passed: `ci` does.
#
#   bash scripts/unchanged.sh canister/src canister/bench
#
# The step must read nothing but these paths: also pin the version of each tool in one of them.
set -euo pipefail

# True if the `deploy` job passed on this commit of main. It deploys only a tree on which the checks
# passed. A merge without `ci` can put a commit on main that fails them.
main_passed() {
  local url="${GITHUB_API_URL:-https://api.github.com}/repos/$GITHUB_REPOSITORY/commits/$1/check-runs?check_name=deploy&filter=latest"
  local passed='[.check_runs[] | select(.app.slug == "github-actions")] | length > 0 and all(.conclusion == "success")'
  local get=(curl --fail --silent --max-time 20 "$url")
  # The token of the job can lack the permission for checks. The repo is public, so try without it too.
  { [ -n "${ICP_CLI_GITHUB_TOKEN:-}" ] && "${get[@]}" --header "Authorization: Bearer $ICP_CLI_GITHUB_TOKEN" | jq -e "$passed" >/dev/null; } ||
    "${get[@]}" | jq -e "$passed" >/dev/null
}

cd "$(dirname "${BASH_SOURCE[0]}")/.."

[ "$#" -gt 0 ] || { echo "usage: bash scripts/unchanged.sh <path>..." >&2; exit 2; }

if [ -n "${GITHUB_ACTIONS:-}" ]; then
  # Only a pull request can skip: a push to main runs each step, also after a merge without `ci`.
  [ "${GITHUB_EVENT_NAME:-}" = pull_request ] || exit 1
  # HEAD is the merge of main (the first parent) and the pull request. The checkout has no history, but
  # the commit names its parents.
  mapfile -t parents < <(git cat-file commit HEAD | sed -n '/^$/q; s/^parent //p')
  [ "${#parents[@]}" -eq 2 ] || exit 1
  base="${parents[0]}"
  git cat-file -e "$base^{commit}" 2>/dev/null || git fetch --quiet --depth=1 origin "$base" || exit 1
else
  base="$(git merge-base HEAD origin/main)" || exit 1
fi

# This also sees changes that are not committed. A git error counts as a change.
git diff --quiet "$base" -- "$@" || exit 1
new="$(git ls-files --others --exclude-standard -- "$@")" || exit 1
[ -z "$new" ] || exit 1
[ -z "${GITHUB_ACTIONS:-}" ] || main_passed "$base" || {
  echo "main did not pass, or GitHub did not answer: ${base:0:7}" >&2
  exit 1
}
