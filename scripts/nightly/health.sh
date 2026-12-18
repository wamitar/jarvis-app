#!/bin/bash
# Build health after the 21:00 scheduled run. Run by rebuild.sh every 15 minutes (and read by nightly.sh for the report).
#   Healthy run (it ended, with no error recorded) on a build installed before it started: that build becomes the
#     known-good one: a clone of the app is kept as release/<dir>.good, its commit in nightly/last-good-sha and as the
#     local git tag last-good.
#   Broken run (the PC was on at 21:00 but no run started by 21:30, or a run still not ended after 3 hours) on a build
#     that is not the known-good one: the build is marked bad, auto-installs are paused and a rollback is queued
#     (rebuild.sh puts the known-good app back as soon as the app is closed).
# Never kills, quits or launches the app. Every decision is made once per night (nightly/health-decided).
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="$HOME/Library/Application Support/internship-hunter"
DB="$DATA/internship-hunter.db"
N="$DATA/nightly"
INSTALLED="$N/installed-sha"
INSTALLED_AT="$N/installed-at"
LASTGOOD="$N/last-good-sha"
PAUSED="$N/autoinstall-paused"
ROLLBACK="$N/rollback-pending"
BAD="$N/bad-sha"
DECIDED="$N/health-decided"
STATUS="$N/health-status"
LOG="$N/health.log"
mkdir -p "$N"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" >> "$LOG"; }
notify() {
  local msg; msg=$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')
  osascript -e "display notification \"$msg\" with title \"J.A.R.V.I.S.\"" >/dev/null 2>&1 || true
}
status() { printf '%s %s\n' "$(date '+%F %T')" "$1" > "$STATUS"; log "$1"; }

NOW=${JARVIS_HEALTH_NOW:-$(date +%s)}   # the override is for the offline test only
BOOT=${JARVIS_HEALTH_BOOT:-$(sysctl -n kern.boottime 2>/dev/null | sed -E 's/.*sec = ([0-9]+).*/\1/')}; BOOT=${BOOT:-$NOW}
HM=$((10#$(date -r "$NOW" +%H%M)))
# The night being judged: tonight's 21:00, or last night's when it is before 21:00.
if [ "$HM" -ge 2100 ]; then NIGHT=$(date -r "$NOW" +%F); else NIGHT=$(date -r $((NOW - 86400)) +%F); fi
T21=$(date -j -f '%F %H:%M:%S' "$NIGHT 21:00:00" +%s) || exit 0
[ "$(cat "$DECIDED" 2>/dev/null)" = "$NIGHT" ] && exit 0
# Only judge between 21:30 and 08:00 the next morning; later than that the evidence is stale.
[ "$NOW" -ge $((T21 + 1800)) ] && [ "$NOW" -le $((T21 + 11*3600)) ] || exit 0

INST=$(cat "$INSTALLED" 2>/dev/null); INST_AT=$(cat "$INSTALLED_AT" 2>/dev/null || echo 0)
GOOD=$(cat "$LASTGOOD" 2>/dev/null)

# prints: <none|running|ok|errors> <start epoch|0> <error text>
read -r ST START ERRS <<< "$(sqlite3 -cmd ".timeout 5000" "$DB" "SELECT value FROM kv WHERE key='lastScheduledRun';" 2>/dev/null | python3 -I -c '
import sys, json, datetime
raw = sys.stdin.read().strip()
try: d = json.loads(raw)
except Exception: print("none 0 -"); sys.exit()
def ep(s):
    try:
        t = datetime.datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        return int((t if t.tzinfo else t.astimezone()).timestamp())
    except Exception: return 0
s = ep(d.get("startedAt"))
errs = [k for k in ("error", "refreshError", "scoreError", "applyError") if d.get(k)]
if not s: print("none 0 -")
elif not d.get("endedAt"): print("running %d -" % s)
elif errs: print("errors %d %s" % (s, ",".join(errs)))
else: print("ok %d -" % s)
')"
ST=${ST:-none}; START=${START:-0}

# Runs that started before tonight's window are last night's: tonight has no run yet.
if [ "$START" -lt $((T21 - 1800)) ]; then ST=none; fi

bad_build() { # $1 = why
  echo "$NIGHT" > "$DECIDED"
  if [ -z "$INST" ]; then status "run problem ($1), but the installed build is unknown; nothing rolled back"; return; fi
  if [ "$INST" = "$GOOD" ]; then
    status "run problem ($1) on the known-good build ${INST:0:7}; not rolling back (the cause is likely not the code)"
    notify "Tonight's run had a problem: $1. The app is already the known-good build."
    return
  fi
  if [ "$INST_AT" -ge "$T21" ]; then status "run problem ($1), but ${INST:0:7} was installed after 21:00; not judged"; return; fi
  echo "$INST" > "$BAD"
  printf '%s: build %s, %s. Delete this file to allow auto-installs again.\n' "$(date '+%F %T')" "${INST:0:7}" "$1" > "$PAUSED"
  touch "$ROLLBACK"
  status "BROKEN: $1 on build ${INST:0:7}; auto-installs paused, rollback to ${GOOD:0:7} queued"
  notify "Tonight's run failed ($1). Putting the last good app back and pausing auto-installs."
}

case "$ST" in
  ok|errors)
    if [ "$ST" = errors ]; then
      echo "$NIGHT" > "$DECIDED"
      status "run ended with errors ($ERRS) on ${INST:0:7}; not marked known-good, not rolled back"
      exit 0
    fi
    echo "$NIGHT" > "$DECIDED"
    if [ -z "$INST" ] || [ "$INST_AT" -ge "$START" ]; then status "run ok, but the build changed during it; not marked known-good"; exit 0; fi
    # Keep a clone of the app that just ran cleanly (APFS clone: instant, no extra space).
    TARGET=""
    for d in mac-arm64 mac; do [ -d "$REPO/release/$d/J.A.R.V.I.S.app" ] && { TARGET="$REPO/release/$d"; break; }; done
    if [ -z "$TARGET" ]; then status "run ok on ${INST:0:7}, but no installed app found to keep"; exit 0; fi
    if [ "$INST" != "$GOOD" ] || [ ! -d "$TARGET.good/J.A.R.V.I.S.app" ]; then
      rm -rf "$TARGET.good.tmp"
      if cp -cR "$TARGET" "$TARGET.good.tmp" 2>>"$LOG" || cp -R "$TARGET" "$TARGET.good.tmp" 2>>"$LOG"; then
        rm -rf "$TARGET.good" && mv "$TARGET.good.tmp" "$TARGET.good" && echo "$INST" > "$LASTGOOD"
        git -C "$REPO" -c core.hooksPath=/dev/null tag -f last-good "$INST" >>"$LOG" 2>&1 || log "could not move the last-good tag"
        status "run ok: ${INST:0:7} is now the known-good build (kept as $(basename "$TARGET").good, tag last-good)"
      else
        rm -rf "$TARGET.good.tmp"; status "run ok on ${INST:0:7}, but copying the app failed; known-good unchanged"
      fi
    else
      status "run ok on the known-good build ${INST:0:7}"
    fi
    ;;
  running)
    if [ $((NOW - START)) -ge $((3*3600)) ]; then bad_build "the run started but did not finish within 3 hours"; fi
    ;;
  none)
    # The app skips the scheduled run on purpose when something else is going (it logs "skipped"): not a broken build.
    SKIPPED=$(python3 -I - "$DATA/scheduled-runs.log" "$T21" <<'PY' 2>/dev/null
import sys, datetime
path, t21 = sys.argv[1], int(sys.argv[2])
hit = 'no'
try:
    for line in open(path, errors='replace'):
        ts, _, rest = line.partition('  ')
        try: t = datetime.datetime.fromisoformat(ts.strip().replace('Z', '+00:00')).timestamp()
        except Exception: continue
        if t >= t21 - 1800 and 'skipped' in rest: hit = 'yes'
except Exception: pass
print(hit)
PY
)
    if [ "$SKIPPED" = yes ]; then echo "$NIGHT" > "$DECIDED"; status "the app skipped tonight's run because something else was going; not judged"; exit 0; fi
    # The PC must have been on at 21:00 (booted before 20:55) for a missing run to mean anything.
    if [ "$BOOT" -lt $((T21 - 300)) ]; then bad_build "no scheduled run started by 21:30 although the Mac was on"
    elif [ "$NOW" -ge $((T21 + 3*3600)) ]; then echo "$NIGHT" > "$DECIDED"; status "no run tonight (the Mac was off at 21:00)"; fi
    ;;
esac
exit 0
