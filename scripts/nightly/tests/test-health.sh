#!/bin/bash
# Run: bash scripts/nightly/tests/test-health.sh
# Offline test of scripts/nightly/health.sh: fake HOME, fake repo, fake DB, fake clock.
SRC="${1:-$(dirname "$0")/../health.sh}"   # path to health.sh under test
S=$(mktemp -d)/hc
pass=0; fail=0
T21=$(date -j -f '%F %H:%M:%S' "2026-12-18 21:00:00" +%s)
iso() { date -u -r "$1" +%Y-%m-%dT%H:%M:%S.000Z; }

setup() {
  rm -rf "$S"; mkdir -p "$S/home/.local/bin" "$S/repo/scripts/nightly" "$S/repo/release/mac/J.A.R.V.I.S.app/Contents"
  printf '#!/bin/sh\necho "$@" >> "%s/notified"\n' "$S" > "$S/home/.local/bin/osascript"; chmod +x "$S/home/.local/bin/osascript"
  cp "$SRC" "$S/repo/scripts/nightly/health.sh"
  echo app > "$S/repo/release/mac/J.A.R.V.I.S.app/Contents/marker"
  git -C "$S/repo" init -q && git -C "$S/repo" -c user.name=t -c user.email=t@t commit -q --allow-empty -m one
  D="$S/home/Library/Application Support/internship-hunter"; N="$D/nightly"; mkdir -p "$N"
  sqlite3 "$D/internship-hunter.db" "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT);"
  SHA=$(git -C "$S/repo" rev-parse HEAD)
  echo "$SHA" > "$N/installed-sha"; echo $((T21 - 7200)) > "$N/installed-at"
  echo "goodgoodgood" > "$N/last-good-sha"
}
run_rec() { sqlite3 "$D/internship-hunter.db" "INSERT OR REPLACE INTO kv VALUES ('lastScheduledRun', '$1');"; }
hc() { HOME="$S/home" JARVIS_HEALTH_NOW="$1" JARVIS_HEALTH_BOOT="$2" bash "$S/repo/scripts/nightly/health.sh"; }
check() { # name condition
  if eval "$2"; then pass=$((pass+1)); echo "ok   $1"; else fail=$((fail+1)); echo "FAIL $1"; echo "     status: $(cat "$N/health-status" 2>/dev/null)"; fi
}

# A. healthy run -> known-good
setup; run_rec "{\"startedAt\":\"$(iso $((T21+5)))\",\"targets\":3,\"endedAt\":\"$(iso $((T21+900)))\"}"
hc $((T21+3600)) $((T21-86400))
check "A healthy run marks known-good" '[ "$(cat "$N/last-good-sha")" = "$SHA" ] && [ -f "$S/repo/release/mac.good/J.A.R.V.I.S.app/Contents/marker" ] && [ "$(git -C "$S/repo" rev-parse last-good)" = "$SHA" ] && [ ! -e "$N/rollback-pending" ]'
check "A decided once" '[ "$(cat "$N/health-decided")" = 2026-12-18 ]'

# B. Mac on, no run by 21:30 -> broken
setup; run_rec "{\"startedAt\":\"$(iso $((T21-86400)))\",\"endedAt\":\"$(iso $((T21-86000)))\"}"
hc $((T21+2400)) $((T21-86400))
check "B no run although on -> rollback + pause" '[ -e "$N/rollback-pending" ] && [ -e "$N/autoinstall-paused" ] && [ "$(cat "$N/bad-sha")" = "$SHA" ] && [ -s "$S/notified" ]'

# C. Mac off at 21:00 (booted 21:10) -> not judged, then decided "off" later
setup; hc $((T21+2400)) $((T21+600))
check "C booted after 21:00: no decision yet" '[ ! -e "$N/rollback-pending" ] && [ ! -e "$N/health-decided" ]'
hc $((T21+3*3600+60)) $((T21+600))
check "C later: decided off, no rollback" '[ ! -e "$N/rollback-pending" ] && grep -q "Mac was off" "$N/health-status"'

# D. hung run
setup; run_rec "{\"startedAt\":\"$(iso $((T21+5)))\",\"targets\":3}"
hc $((T21+7200)) $((T21-86400))
check "D running 2h: wait" '[ ! -e "$N/rollback-pending" ] && [ ! -e "$N/health-decided" ]'
hc $((T21+3*3600+600)) $((T21-86400))
check "D running 3h+: rollback" '[ -e "$N/rollback-pending" ] && [ -e "$N/autoinstall-paused" ]'

# E. run ended with errors
setup; run_rec "{\"startedAt\":\"$(iso $((T21+5)))\",\"refreshError\":\"net down\",\"endedAt\":\"$(iso $((T21+60)))\"}"
hc $((T21+3600)) $((T21-86400))
check "E errors: neither good nor rollback" '[ ! -e "$N/rollback-pending" ] && [ "$(cat "$N/last-good-sha")" = goodgoodgood ] && grep -q "errors" "$N/health-status"'

# F. app skipped the run on purpose
setup; echo "$(iso $((T21+2)))  skipped: another run was still going" > "$D/scheduled-runs.log"
hc $((T21+2400)) $((T21-86400))
check "F skipped on purpose: not judged" '[ ! -e "$N/rollback-pending" ] && grep -q skipped "$N/health-status"'

# G. broken, but the installed build is already the known-good one
setup; echo "$SHA" > "$N/last-good-sha"
hc $((T21+2400)) $((T21-86400))
check "G known-good build: no rollback" '[ ! -e "$N/rollback-pending" ] && [ ! -e "$N/autoinstall-paused" ]'

# H. daytime: nothing happens
setup; hc $((T21-5*3600)) $((T21-86400))
check "H daytime: nothing" '[ ! -e "$N/health-decided" ] && [ ! -e "$N/health-status" ]'

# I. installed after 21:00 -> not judged
setup; echo $((T21+300)) > "$N/installed-at"
hc $((T21+2400)) $((T21-86400))
check "I installed after 21:00: no rollback" '[ ! -e "$N/rollback-pending" ]'

# J. after midnight judges the previous evening
setup; run_rec "{\"startedAt\":\"$(iso $((T21+5)))\",\"targets\":1,\"endedAt\":\"$(iso $((T21+900)))\"}"
hc $((T21+4*3600)) $((T21-86400))
check "J 01:00 judges 21:00 run" '[ "$(cat "$N/last-good-sha")" = "$SHA" ]'

echo "health tests: $pass passed, $fail failed"; [ "$fail" = 0 ]
