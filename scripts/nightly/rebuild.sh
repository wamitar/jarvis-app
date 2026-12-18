#!/bin/bash
# Builds origin/main in a clean worktree whenever fixes are pending, self-tests the built app on a copy of the
# database, and swaps it in only while it is safe (app closed, outside the 21:00 run window). Also runs the build
# health check (health.sh) and carries out its rollback to the known-good app. Never kills, quits or launches the
# installed app (the self-test starts the new build alone, on a throwaway data folder).
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="$HOME/Library/Application Support/internship-hunter"
DB="$DATA/internship-hunter.db"
N="$DATA/nightly"
PENDING="$N/rebuild-pending"
RETRYQ="$N/retry-pending.txt"
NIGHTLOCK="$N/.lock"
LOCK="$N/.rebuild-lock"
BT="$N/build"
LOG="$N/rebuild.log"
BUILT_SHA="$N/built-sha"
BUILT_APP="$N/built-app"
NOTIFIED="$N/notified-sha"
INSTALLED="$N/installed-sha"
BUILD_FAILED="$N/build-failed"
INSTALLED_AT="$N/installed-at"
PAUSED="$N/autoinstall-paused"
ROLLBACK="$N/rollback-pending"
BAD="$N/bad-sha"
LASTGOOD="$N/last-good-sha"

# Judge tonight's run first (cheap; decides once a night).
[ -f "$REPO/scripts/nightly/health.sh" ] && bash "$REPO/scripts/nightly/health.sh"
[ -e "$PENDING" ] || [ -e "$ROLLBACK" ] || exit 0
mkdir -p "$N"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" >> "$LOG"; }
notify() {
  local msg; msg=$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')
  osascript -e "display notification \"$msg\" with title \"J.A.R.V.I.S.\"" >/dev/null 2>&1 || true
}
app_open() { pgrep -f 'J.A.R.V.I.S.app/Contents/MacOS/J.A.R.V.I.S' >/dev/null 2>&1; }
nightly_running() { [ -d "$NIGHTLOCK" ] && [ -z "$(find "$NIGHTLOCK" -maxdepth 0 -mmin +480 2>/dev/null)" ]; }

# Exit quietly while a nightly review is running.
if nightly_running; then exit 0; fi

if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +120 2>/dev/null)" ]; then
    log "removing stale rebuild lock"; rm -rf "$LOCK"; mkdir "$LOCK" 2>/dev/null || exit 0
  else
    exit 0
  fi
fi
trap 'rmdir "$LOCK" 2>/dev/null' EXIT

# Why we cannot swap right now (prints a reason and returns 1), or returns 0 when it is safe.
CANT=""
can_swap() {
  CANT=""
  if app_open; then CANT="app-open"; return 1; fi
  local hm; hm=$((10#$(date +%H%M)))
  if [ "$hm" -ge 2040 ] && [ "$hm" -le 2210 ]; then CANT="run-window"; return 1; fi
  local busy raw src
  raw=$(sqlite3 -cmd ".timeout 5000" "$DB" "SELECT value FROM kv WHERE key='lastScheduledRun';" 2>/dev/null); src=$?
  if [ "$src" != 0 ]; then CANT="db-read-error"; return 1; fi
  busy=$(printf '%s' "$raw" | python3 -I -c '
import sys, json, datetime
raw = sys.stdin.read().strip()
if not raw: print("no"); sys.exit()
try: d = json.loads(raw)
except Exception: print("yes"); sys.exit()
s = d.get("startedAt")
try:
    t = datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
    if t.tzinfo is None: t = t.astimezone()
    age = (datetime.datetime.now(datetime.timezone.utc) - t).total_seconds()
except Exception: print("yes"); sys.exit()
print("yes" if not d.get("endedAt") and age < 6*3600 else "no")
')
  if [ "$busy" != "no" ]; then CANT="run-in-progress-or-unreadable"; return 1; fi
  if nightly_running; then CANT="nightly-running"; return 1; fi
  return 0
}

run_capped() { # secs log cmd...  (own process group, killed whole on timeout)
  local secs="$1" lg="$2"; shift 2
  perl -e 'setpgrp(0,0); exec @ARGV or exit 127' "$@" < /dev/null > "$lg" 2>&1 &
  local pid=$! rc end=$((SECONDS + secs))
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$SECONDS" -ge "$end" ]; then
      kill -TERM -- -"$pid" 2>/dev/null; sleep 15; kill -KILL -- -"$pid" 2>/dev/null
      wait "$pid" 2>/dev/null; return 124
    fi
    sleep 5
  done
  wait "$pid"; rc=$?
  kill -TERM -- -"$pid" 2>/dev/null
  return "$rc"
}

app_target() { # the installed app's folder (release/mac or release/mac-arm64)
  local d; for d in mac-arm64 mac; do [ -d "$REPO/release/$d" ] && { echo "$REPO/release/$d"; return; }; done
  echo "$REPO/release/mac"
}

# ---- rollback to the known-good app (queued by health.sh) ----
if [ -e "$ROLLBACK" ]; then
  if ! can_swap; then log "rollback waiting ($CANT)"; exit 0; fi
  TARGET=$(app_target)
  SRC=""; SRCSHA=""
  if [ -d "$TARGET.good/J.A.R.V.I.S.app" ] && [ -s "$LASTGOOD" ]; then SRC="$TARGET.good"; SRCSHA=$(cat "$LASTGOOD")
  elif [ -d "$TARGET.old/J.A.R.V.I.S.app" ]; then SRC="$TARGET.old"; SRCSHA="unknown (previous app)"; fi
  if [ -z "$SRC" ]; then
    log "rollback impossible: no known-good or previous app kept; auto-installs stay paused"
    notify "The new build failed and no earlier app is kept. Auto-installs are paused; see nightly/rebuild.log."
    rm -f "$ROLLBACK"; exit 0
  fi
  rm -rf "$TARGET.bad" "$TARGET.restore"
  if ! { cp -cR "$SRC" "$TARGET.restore" 2>>"$LOG" || cp -R "$SRC" "$TARGET.restore" 2>>"$LOG"; }; then
    rm -rf "$TARGET.restore"; log "rollback copy failed; will try again"; exit 0
  fi
  if ! can_swap; then rm -rf "$TARGET.restore"; log "rollback waiting ($CANT)"; exit 0; fi
  [ -d "$TARGET" ] && { mv "$TARGET" "$TARGET.bad" || { rm -rf "$TARGET.restore"; log "could not move the broken app aside"; exit 0; }; }
  if ! mv "$TARGET.restore" "$TARGET"; then
    log "rollback swap failed; putting the broken app back"; [ -d "$TARGET.bad" ] && mv "$TARGET.bad" "$TARGET"; exit 0
  fi
  printf '%s\n' "$SRCSHA" > "$INSTALLED"; date +%s > "$INSTALLED_AT"
  rm -f "$ROLLBACK" "$BUILT_APP"
  log "ROLLED BACK: $(basename "$SRC") put back as the app ($SRCSHA); broken app kept as $TARGET.bad; auto-installs paused"
  notify "J.A.R.V.I.S. rolled back to the last good build. Auto-installs are paused until you look."
  exit 0
fi

# ---- paused after a broken build: build nothing, install nothing ----
if [ -e "$PAUSED" ]; then
  # log at most once an hour
  if [ -z "$(find "$LOG" -mmin -60 -print 2>/dev/null)" ] || ! tail -1 "$LOG" 2>/dev/null | grep -q 'auto-installs paused:'; then
    log "auto-installs paused: $(head -1 "$PAUSED") ($PAUSED)"
  fi
  exit 0
fi

cd "$REPO" || exit 0
run_capped 120 "$N/fetch.log" git fetch origin; FRC=$?
cat "$N/fetch.log" >> "$LOG" 2>/dev/null
[ "$FRC" = 0 ] || { log "git fetch failed or timed out (rc=$FRC); will try later"; exit 0; }
SHA=$(git rev-parse origin/main) || exit 0
SHORT=$(git rev-parse --short origin/main)
if [ -s "$BAD" ] && [ "$(cat "$BAD")" = "$SHA" ]; then log "origin/main $SHORT is the build marked bad; not installing it"; exit 0; fi

# preflight: origin/main must carry the night scripts and every file the test script names
testfiles_py() {
  python3 -I -c 'import sys, json, re
d = json.load(sys.stdin)
print("\n".join(sorted(set(re.findall(r"scripts/[A-Za-z0-9_./-]+[.](?:ts|mjs)", d["scripts"]["test"])))))'
}
preflight() {
  git cat-file -e origin/main:scripts/nightly/classify.ts 2>/dev/null || { echo "scripts/nightly/classify.ts is not on origin/main"; return 1; }
  local files f
  files=$(git show origin/main:package.json 2>/dev/null | testfiles_py) || { echo "cannot read the test script of package.json on origin/main"; return 1; }
  [ -n "$files" ] || { echo "package.json on origin/main names no test files"; return 1; }
  while IFS= read -r f; do
    git cat-file -e "origin/main:$f" 2>/dev/null || { echo "test file $f is missing on origin/main"; return 1; }
  done <<< "$files"
  return 0
}
PF=$(preflight); PFRC=$?
if [ "$PFRC" != 0 ]; then log "preflight failed, not building or installing: ${PF:-preflight error (rc=$PFRC)}"; exit 0; fi

# ---- build (the app being open does not matter for building) ----
NEED_BUILD=0
if [ "$(cat "$BUILT_SHA" 2>/dev/null)" != "$SHA" ]; then NEED_BUILD=1; fi
# built before, but the built app is gone and was never installed (a swap went wrong): build again
if [ "$NEED_BUILD" = 0 ] && [ "$(cat "$INSTALLED" 2>/dev/null)" != "$SHA" ] && { [ ! -f "$BUILT_APP" ] || [ ! -d "$(cat "$BUILT_APP")/J.A.R.V.I.S.app" ]; }; then NEED_BUILD=1; fi
if [ "$NEED_BUILD" = 1 ] && [ -f "$BUILD_FAILED" ]; then
  read -r FSHA FEPOCH < "$BUILD_FAILED"
  if [ "$FSHA" = "$SHA" ] && [ $(( $(date +%s) - ${FEPOCH:-0} )) -lt 21600 ]; then log "build of $SHORT failed recently; not retrying for 6 hours"; exit 0; fi
fi
if [ "$NEED_BUILD" = 1 ]; then
  log "building $SHORT in $BT"
  if [ ! -e "$BT/.git" ] || ! git -C "$BT" rev-parse --git-dir >/dev/null 2>&1; then
    [ -e "$BT" ] && case "$BT" in */nightly/build) rm -rf "$BT" ;; esac
    git worktree prune >>"$LOG" 2>&1
    git worktree add --detach "$BT" origin/main >>"$LOG" 2>&1 || { log "could not create build worktree"; exit 0; }
  else
    { git -C "$BT" checkout --detach -f origin/main && git -C "$BT" reset --hard origin/main \
        && git -C "$BT" clean -fdx -e node_modules; } >>"$LOG" 2>&1 || { log "could not reset build worktree"; exit 0; }
  fi
  # The build needs a real node_modules: electron-builder leaves out every package it cannot resolve through a
  # symlink (a build from a linked folder had 170 of 181 packages missing). Use an APFS clone of the user's copy
  # (instant, no extra space), refreshed whenever the user's packages change; fall back to npm ci if the lock differs.
  [ -L "$BT/node_modules" ] && rm -f "$BT/node_modules"
  if [ ! -d "$BT/node_modules" ] || ! cmp -s "$BT/node_modules/.package-lock.json" "$REPO/node_modules/.package-lock.json"; then
    case "$BT" in */nightly/build) rm -rf "$BT/node_modules" ;; esac
    cp -cR "$REPO/node_modules" "$BT/node_modules" >>"$LOG" 2>&1 || cp -R "$REPO/node_modules" "$BT/node_modules" >>"$LOG" 2>&1 \
      || { log "could not copy node_modules into the build worktree"; exit 0; }
  fi
  if ! cmp -s "$BT/package-lock.json" "$REPO/package-lock.json"; then
    log "package-lock.json on origin/main differs from the local one: running npm ci in the build worktree"
    (cd "$BT" && run_capped 900 "$N/npm-ci.log" npm ci) || { log "npm ci failed; keeping pending"; printf '%s %s\n' "$SHA" "$(date +%s)" > "$BUILD_FAILED"; exit 0; }
  fi
  rm -f "$BUILT_SHA" "$BUILT_APP"
  cd "$BT" || exit 0
  run_capped 1800 "$N/build-out.log" bash -c 'npm run build && npx electron-builder --mac dir --config.directories.output="$1"' _ "$BT/release-next"
  BRC=$?
  cat "$N/build-out.log" >> "$LOG" 2>/dev/null
  if [ "$BRC" -ne 0 ]; then
    log "build failed or timed out (exit $BRC); keeping pending, current app untouched"
    printf '%s %s\n' "$SHA" "$(date +%s)" > "$BUILD_FAILED"; exit 0
  fi
  NEWAPP=""
  for d in mac-arm64 mac; do
    [ -d "$BT/release-next/$d/J.A.R.V.I.S.app" ] && { NEWAPP="$BT/release-next/$d"; break; }
  done
  [ -n "$NEWAPP" ] || { log "no built app found in release-next; keeping pending"; printf '%s %s\n' "$SHA" "$(date +%s)" > "$BUILD_FAILED"; exit 0; }
  # Never keep a build that is missing production packages (it would break Excel export, PDF reading, ...).
  if ! DEPS=$(node "$BT/scripts/nightly/depcheck.cjs" "$BT" "$NEWAPP/J.A.R.V.I.S.app/Contents/Resources/app.asar" 2>&1); then
    log "built app is incomplete, not installing: ${DEPS:-dependency check failed}"
    printf '%s %s\n' "$SHA" "$(date +%s)" > "$BUILD_FAILED"; exit 0
  fi
  log "dependency check: $DEPS"
  # Self-test: start the new build alone on a copy of the database (throwaway data folder) and check that it opens
  # the database, draws its window and answers the page. A build that fails is never installed.
  ST="$N/selftest"; case "$ST" in */nightly/selftest) rm -rf "$ST" ;; esac; mkdir -p "$ST/data"
  if ! sqlite3 -cmd ".timeout 30000" "$DB" ".backup '$ST/data/internship-hunter.db'" >>"$LOG" 2>&1; then
    log "self-test: could not copy the database; not installing"; printf '%s %s\n' "$SHA" "$(date +%s)" > "$BUILD_FAILED"; exit 0
  fi
  run_capped 120 "$N/selftest.log" env IH_USER_DATA="$ST/data" "$NEWAPP/J.A.R.V.I.S.app/Contents/MacOS/J.A.R.V.I.S" --self-test
  SRC_RC=$?
  STLINE=$(grep -m1 '^SELF-TEST ' "$N/selftest.log" 2>/dev/null)
  case "$ST" in */nightly/selftest) rm -rf "$ST" ;; esac
  if [ "$SRC_RC" != 0 ] || [ "${STLINE#SELF-TEST OK}" = "$STLINE" ]; then
    log "self-test FAILED for $SHORT (exit $SRC_RC): ${STLINE:-no result line}; not installing"
    notify "A new J.A.R.V.I.S. build failed its self-test and was not installed."
    printf '%s %s\n' "$SHA" "$(date +%s)" > "$BUILD_FAILED"; exit 0
  fi
  log "self-test: $STLINE"
  rm -f "$BUILD_FAILED"
  printf '%s\n' "$NEWAPP" > "$BUILT_APP"
  printf '%s\n' "$SHA" > "$BUILT_SHA"
  log "built $SHORT: $NEWAPP"
  cd "$REPO" || exit 0
fi

apply_py() {
  python3 -I - "$@" <<'PY'
import sys, json, sqlite3, datetime
db, qf = sys.argv[1], sys.argv[2]
ids = []
for l in open(qf, errors='replace'):
    s = l.strip()
    if s and s not in ids: ids.append(s)
day = datetime.date.today().isoformat()
c = sqlite3.connect(db, timeout=30, isolation_level=None)
c.execute("PRAGMA busy_timeout=30000")
marks = back = 0
try:
    c.execute("BEGIN IMMEDIATE")
    r = c.execute("SELECT value FROM kv WHERE key='autoApply'").fetchone()
    if r:
        d = json.loads(r[0])
        for i in ids:
            e = d.get(i)
            if isinstance(e, dict) and e.get('outcome') != 'applied':
                del d[i]; marks += 1
        c.execute("UPDATE kv SET value=? WHERE key='autoApply'", (json.dumps(d),))
    for i in ids:
        row = c.execute("SELECT status, notes FROM jobs WHERE id=?", (i,)).fetchone()
        if row and row[0] == 'hidden' and 'Removed automatically' in (row[1] or ''):
            has = c.execute("SELECT 1 FROM tailored WHERE job_id=?", (i,)).fetchone()
            note = ((row[1] + '\n') if row[1] else '') + 'Back in the list after a fix (%s)' % day
            c.execute("UPDATE jobs SET status=?, notes=? WHERE id=?", ('tailored' if has else 'new', note, i))
            back += 1
    c.execute("COMMIT")
except Exception as ex:
    try: c.execute("ROLLBACK")
    except Exception: pass
    print('failed: %s' % ex); sys.exit(1)
print('%d marks cleared, %d jobs back in the list' % (marks, back))
PY
}

finalize() { # apply the queued fresh-try ids to the DB, then clear pending
  if [ -s "$RETRYQ" ]; then
    if ! can_swap; then log "retries stay queued until the app is closed and no run is going ($CANT)"; return 1; fi
    local bk="$N/db-before-retry-$(date +%s).db"
    if sqlite3 -cmd ".timeout 30000" "$DB" ".backup '$bk'" >>"$LOG" 2>&1 && [ -s "$bk" ]; then
      RES=$(apply_py "$DB" "$RETRYQ" 2>>"$LOG")
      if [ $? -ne 0 ]; then log "retry apply failed: $RES; will retry next time"; return 1; fi
      log "retries applied: $RES"
      ls -1t "$N"/db-before-retry-*.db 2>/dev/null | tail -n +6 | while IFS= read -r old; do rm -f "$old"; done
    else
      log "DB backup failed; not applying retries yet"; return 1
    fi
  fi
  : > "$RETRYQ" 2>/dev/null; rm -f "$RETRYQ"
  rm -f "$PENDING"
  return 0
}

# ---- swap ----
if [ -f "$BUILT_APP" ] && [ -d "$(cat "$BUILT_APP")/J.A.R.V.I.S.app" ]; then
  NEW=$(cat "$BUILT_APP")
  if ! can_swap; then
    log "built $SHORT but cannot install now ($CANT)"
    if [ "$CANT" = "app-open" ] && [ "$(cat "$NOTIFIED" 2>/dev/null)" != "$SHA" ]; then
      notify "Fixes are ready: quit and reopen J.A.R.V.I.S. to use them."
      printf '%s\n' "$SHA" > "$NOTIFIED"
    fi
    exit 0
  fi
  TARGET=""
  for d in mac-arm64 mac; do [ -d "$REPO/release/$d" ] && { TARGET="$REPO/release/$d"; break; }; done
  [ -n "$TARGET" ] || TARGET="$REPO/release/$(basename "$NEW")"
  mkdir -p "$REPO/release"
  # re-check immediately before the moves
  if ! can_swap; then log "conditions changed ($CANT); not installing now"; exit 0; fi
  rm -rf "$TARGET.old" "$REPO"/release/mac.old-* "$REPO"/release/mac-arm64.old-*   # never .good or .bad
  if [ -d "$TARGET" ] && ! mv "$TARGET" "$TARGET.old"; then log "could not move the old app aside; not installing"; exit 0; fi
  if ! mv "$NEW" "$TARGET"; then
    log "swap failed; restoring the old app"
    [ -d "$TARGET.old" ] && mv "$TARGET.old" "$TARGET"
    exit 0
  fi
  rm -f "$BUILT_APP"
  printf '%s\n' "$SHA" > "$INSTALLED"; date +%s > "$INSTALLED_AT"
  rm -rf "$BT/release-next"
  log "installed $SHORT into $TARGET (previous app kept as $TARGET.old)"
  if finalize; then notify "J.A.R.V.I.S. updated to $SHORT"; fi
elif [ "$(cat "$INSTALLED" 2>/dev/null)" = "$SHA" ]; then
  # already installed earlier: only the queued retries (if any) are left to apply (guarded inside finalize)
  finalize || true
fi
exit 0
