#!/bin/bash
# Run: bash scripts/nightly/tests/test-gate.sh
# Offline test of nightly.sh's strip_trailers, rebase-on-moved-main loop and sync_local, with checks stubbed.
NS="${1:-$(dirname "$0")/../nightly.sh}"
S=$(mktemp -d)/ng
pass=0; fail=0
check() { if eval "$2"; then pass=$((pass+1)); echo "ok   $1"; else fail=$((fail+1)); echo "FAIL $1"; fi; }
export GIT_AUTHOR_NAME=Ahmad GIT_AUTHOR_EMAIL=a@x GIT_COMMITTER_NAME=Ahmad GIT_COMMITTER_EMAIL=a@x GIT_CONFIG_GLOBAL=/dev/null
fn() { sed -n "/^$1() {/,/^}/p" "$NS"; }
eval "$(fn strip_trailers)"; eval "$(fn sync_local)"; eval "$(fn reject_reset)"
GATE_BLOCK=$(sed -n '/^PUSHED=0$/,/^# ---- 7. after a successful push ----$/p' "$NS")
log() { echo "LOG: $*" >> "$S/log"; }
clean_wt() { :; }
run_capped() { local secs="$1" lg="$2" inp="$3"; shift 3; "$@" < "$inp" > "$lg" 2>&1; }

setup() {
  rm -rf "$S"; mkdir -p "$S"; LOG="$S/log"; OUT="$S/out"; mkdir -p "$OUT"; RETRY="$OUT/retry"
  git init -q --bare "$S/origin.git"
  git clone -q "$S/origin.git" "$S/repo" 2>/dev/null
  ( cd "$S/repo" && git checkout -q -b main && printf 'a\nb\nc\nd\ne\n' > f.txt && git add f.txt && git commit -qm base && git push -q origin main )
  REPO="$S/repo"; ORIGIN_URL="$S/origin.git"
  git -C "$REPO" worktree add -q --detach "$S/wt" origin/main 2>/dev/null || git -C "$REPO" worktree add -q --detach "$S/wt" main
  git -C "$REPO" fetch -q origin
  START=$(git -C "$REPO" rev-parse origin/main)
}
night_commit() { # file line message
  ( cd "$S/wt" && sed -i '' "$1s/.*/$2/" f.txt && git commit -qam "$3" )
}
push_elsewhere() { # line text
  rm -rf "$S/other"; git clone -q "$S/origin.git" "$S/other"; ( cd "$S/other" && sed -i '' "$1s/.*/$2/" f.txt && git commit -qam "pushed meanwhile" && git push -q origin HEAD:main )
}
run_gate() {
  ( cd "$S/wt"
    MAX_COMMITS=2; CFG_BEFORE=x; hash_gitcfg() { echo x; }; NCHECKS=0
    checks() { FAIL=""; HEADSHA=$(git rev-parse HEAD); strip_trailers "$BASE" || FAIL="strip"; HEADSHA=$(git rev-parse HEAD); echo "checks base=$BASE" >> "$S/checks"; }
    remote_main() { git ls-remote "$ORIGIN_URL" refs/heads/main | awk '{print $1}'; }
    eval "$GATE_BLOCK"
    echo "PUSHED=$PUSHED REJECT=$REJECT" > "$S/result" )
}

# 1. trailers stripped, authorship and tree unchanged
setup; night_commit 2 B "Fix one

Co-Authored-By: Claude <noreply@anthropic.com>"
TREE=$(git -C "$S/wt" rev-parse 'HEAD^{tree}')
run_gate
check "1 pushed" 'grep -q "PUSHED=1" "$S/result"'
check "1 no co-author line on origin" '! git -C "$REPO" log origin/main --format=%B -1 2>/dev/null | grep -qi co-authored; git -C "$REPO" fetch -q origin; ! git -C "$REPO" log origin/main -1 --format=%B | grep -qi co-authored'
check "1 same tree and author" '[ "$(git -C "$REPO" rev-parse "origin/main^{tree}")" = "$TREE" ] && [ "$(git -C "$REPO" log -1 --format=%an origin/main)" = Ahmad ]'
check "1 message kept" '[ "$(git -C "$REPO" log -1 --format=%s origin/main)" = "Fix one" ]'

# 2. main moved (no conflict): rebased, checks re-run on the new base, pushed on top
setup; night_commit 2 B "Night fix"; push_elsewhere 5 E
run_gate
git -C "$REPO" fetch -q origin
check "2 pushed after rebase" 'grep -q "PUSHED=1" "$S/result"'
check "2 checks ran twice" '[ "$(wc -l < "$S/checks")" -eq 2 ]'
check "2 both changes on origin" '[ "$(git -C "$REPO" show origin/main:f.txt | tr -d "\n")" = "aBcdE" ]'
check "2 linear history" '[ "$(git -C "$REPO" rev-list --merges --count origin/main)" = 0 ] && [ "$(git -C "$REPO" log -1 --format=%s origin/main~1)" = "pushed meanwhile" ]'

# 3. main moved with a conflict: rejected, origin untouched, patch kept
setup; night_commit 2 B "Night fix"; push_elsewhere 2 Z
BEFORE=$(git ls-remote "$S/origin.git" refs/heads/main | awk '{print $1}')
run_gate
check "3 rejected on conflict" 'grep -q "PUSHED=0" "$S/result" && grep -q "conflicts" "$S/result"'
check "3 origin untouched" '[ "$(git ls-remote "$S/origin.git" refs/heads/main | awk "{print \$1}")" = "$BEFORE" ]'
check "3 patch saved" 'ls "$OUT/rejected/"*.patch >/dev/null 2>&1'
check "3 worktree not mid-rebase" '[ ! -d "$(git -C "$S/wt" rev-parse --git-dir)/rebase-merge" ]'

# 4. sync_local: local unpushed commit + origin moved -> rebased, backup branch kept
setup; ( cd "$REPO" && sed -i '' '1s/.*/LOCAL/' f.txt && git commit -qam "local work" ); push_elsewhere 5 E
OUTMSG=$(sync_local)
check "4 rebased: $OUTMSG" 'echo "$OUTMSG" | grep -q rebased && [ "$(tr -d "\n" < "$REPO/f.txt")" = "LOCALbcdE" ] && git -C "$REPO" for-each-ref refs/heads/ | grep -q backup-main-'

# 5. sync_local: conflict -> left exactly as it was
setup; ( cd "$REPO" && sed -i '' '5s/.*/MINE/' f.txt && git commit -qam "local work" ); push_elsewhere 5 THEIRS
H=$(git -C "$REPO" rev-parse HEAD)
OUTMSG=$(sync_local)
check "5 conflict left as is: $OUTMSG" 'echo "$OUTMSG" | grep -q conflict && [ "$(git -C "$REPO" rev-parse HEAD)" = "$H" ] && [ -z "$(git -C "$REPO" status --porcelain --untracked-files=no)" ]'

# 6. sync_local: uncommitted changes -> untouched
setup; push_elsewhere 5 E; echo dirty >> "$REPO/f.txt"; H=$(git -C "$REPO" rev-parse HEAD)
OUTMSG=$(sync_local)
check "6 dirty untouched: $OUTMSG" 'echo "$OUTMSG" | grep -q uncommitted && [ "$(git -C "$REPO" rev-parse HEAD)" = "$H" ] && grep -q dirty "$REPO/f.txt"'

# 7. sync_local: plain fast-forward
setup; push_elsewhere 5 E
OUTMSG=$(sync_local)
check "7 fast-forward: $OUTMSG" 'echo "$OUTMSG" | grep -q fast-forwarded && [ "$(git -C "$REPO" rev-parse HEAD)" = "$(git -C "$REPO" rev-parse origin/main)" ]'

echo "gate tests: $pass passed, $fail failed"; [ "$fail" = 0 ]
