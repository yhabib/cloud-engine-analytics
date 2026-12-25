#!/usr/bin/env bash
set -euo pipefail

# Tests scripts/unchanged.sh in a temp repo. No build here: it must stay fast.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
script="$PWD/scripts/unchanged.sh"
unset GITHUB_ACTIONS GITHUB_EVENT_NAME ICP_CLI_GITHUB_TOKEN
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=ci GIT_AUTHOR_EMAIL=ci@example.com GIT_COMMITTER_NAME=ci GIT_COMMITTER_EMAIL=ci@example.com

expect() {
  local want="$1" what="$2" status=0
  shift 2
  "$@" >/dev/null 2>&1 || status=$?
  [ "$status" -eq "$want" ] || {
    echo "error: $what: expected exit $want, got $status" >&2
    exit 1
  }
}

git init -q -b main "$tmp/main"
cd "$tmp/main"
git config uploadpack.allowAnySHA1InWant true
mkdir -p scripts src docs
cp "$script" scripts/
echo a >src/a
echo a >docs/a
git add .
git commit -qm base

git clone -q "$tmp/main" "$tmp/local"
cd "$tmp/local"
git switch -qc feature
run=(bash scripts/unchanged.sh src)
expect 2 "no path" bash scripts/unchanged.sh
expect 0 "a clean branch" "${run[@]}"
echo b >docs/a
expect 0 "a change in another folder" "${run[@]}"
echo b >src/a
expect 1 "a change that is not committed" "${run[@]}"
git commit -qam "change src"
expect 1 "a committed change" "${run[@]}"
git reset -q --hard origin/main
echo b >src/new
expect 1 "a new file" "${run[@]}"
rm src/new
git rm -q src/a
expect 1 "a deleted file" "${run[@]}"
git reset -q --hard origin/main
git update-ref -d refs/remotes/origin/main
expect 1 "no origin/main" "${run[@]}"

# As in the ci workflow: a checkout of the merge commit without history. The second pull request
# changes only docs.
cd "$tmp/main"
for name in src docs; do
  git switch -qc "pr-$name" main
  echo c >"$name/a"
  git commit -qam "change $name"
  git switch -qc "merge-$name" main
  git merge -q --no-ff -m "parent of nothing" "pr-$name"
  git clone -q --depth 1 --branch "merge-$name" "file://$tmp/main" "$tmp/ci-$name"
done
export GITHUB_ACTIONS=true GITHUB_REPOSITORY=o/r
# A fake curl, which prints the answer of the GitHub API from a file and fails without the file.
mkdir "$tmp/bin"
printf '#!/usr/bin/env bash\ncat "%s"\n' "$tmp/answer" >"$tmp/bin/curl"
chmod +x "$tmp/bin/curl"
export PATH="$tmp/bin:$PATH"
answer() { echo "{\"check_runs\":[$1]}" >"$tmp/answer"; }
run_of() { echo "{\"conclusion\":$1,\"app\":{\"slug\":\"github-actions\"}}"; }
answer "$(run_of '"success"')"
cd "$tmp/ci-src"
expect 1 "a pull request that changes src" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
cd "$tmp/ci-docs"
expect 1 "a push" env GITHUB_EVENT_NAME=push "${run[@]}"
expect 0 "a pull request that changes docs" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
answer "$(run_of '"failure"')"
expect 1 "main failed" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
answer "$(run_of null)"
expect 1 "the deploy of main still runs" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
answer ""
expect 1 "main has no deploy" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
rm "$tmp/answer"
expect 1 "GitHub does not answer" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
answer "$(run_of '"success"')"
git clone -q --depth 1 --branch merge-docs "file://$tmp/main" "$tmp/offline"
cd "$tmp/offline"
git remote set-url origin "$tmp/missing"
expect 1 "main cannot be fetched" env GITHUB_EVENT_NAME=pull_request "${run[@]}"
git clone -q --depth 1 --branch main "file://$tmp/main" "$tmp/no-merge"
cd "$tmp/no-merge"
expect 1 "HEAD is not a merge" env GITHUB_EVENT_NAME=pull_request "${run[@]}"

echo "unchanged: ok"
