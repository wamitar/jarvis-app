#!/bin/bash
# Nightly review: gather failed applications, run the night lead in its own git worktree,
# gate its commits, push them (or roll everything back) and queue retries.
# Usage: nightly.sh [--dry-run] [--force]
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="$HOME/Library/Application Support/internship-hunter"
DB="$DATA/internship-hunter.db"
N="$DATA/nightly"
DAY=$(date +%F)
WT="$N/work"
LOCK="$N/.lock"

BUDGET="${JARVIS_NIGHTLY_BUDGET:-5}"
MODEL="${JARVIS_NIGHTLY_MODEL:-sonnet}"
MAX_LINES="${JARVIS_NIGHTLY_MAX_LINES:-300}"
MAX_COMMITS="${JARVIS_NIGHTLY_MAX_COMMITS:-2}"
MINUTES="${JARVIS_NIGHTLY_MINUTES:-100}"

DRY=0; FORCE=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --force) FORCE=1 ;;
  esac
done

# Git identity comes from the real config; after that every git call (ours and the night lead's) runs with the
# global/system config disabled, no hooks, no fsmonitor, no prompts. HTTPS pushes still need the keychain helper.
GIT_AUTHOR_NAME=$(git config user.name 2>/dev/null); GIT_AUTHOR_EMAIL=$(git config user.email 2>/dev/null)
export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -o BatchMode=yes'
export GIT_CONFIG_COUNT=3 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=false \
       GIT_CONFIG_KEY_1=core.hooksPath GIT_CONFIG_VALUE_1=/dev/null GIT_CONFIG_KEY_2=credential.helper GIT_CONFIG_VALUE_2=osxkeychain

# Dry runs write only under dryrun-<day> and never lock, fetch, create worktrees or notify.
if [ "$DRY" = 1 ]; then OUT="$N/dryrun-$DAY"; else OUT="$N/$DAY"; fi

# ---- F. only at night, unless forced ----
HOUR=$((10#$(date +%H)))
if [ "$DRY" = 0 ] && [ "$FORCE" = 0 ] && [ "$HOUR" -ge 5 ] && [ "$HOUR" -lt 21 ]; then
  echo "$(date '+%F %T') Outside the night window (21:00-05:00); use --force to run now."
  exit 0
fi

mkdir -p "$OUT" "$N" || exit 1
LOG="$OUT/nightly.log"
log() { printf '%s %s\n' "$(date '+%F %T')" "$*" | tee -a "$LOG" >&2; }

# ---- lock ----
if [ "$DRY" = 0 ]; then
  if ! mkdir "$LOCK" 2>/dev/null; then
    if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +480 2>/dev/null)" ]; then
      log "Removing stale lock"
      rm -rf "$LOCK"
      mkdir "$LOCK" 2>/dev/null || { log "Could not take lock"; exit 0; }
    else
      log "Another nightly run holds the lock; exiting"
      exit 0
    fi
  fi
  trap 'rmdir "$LOCK" 2>/dev/null' EXIT
fi

REPORT="$OUT/report.md"
RETRY="$OUT/retry.txt"
REMOVE="$OUT/remove.txt"
EVID="$OUT/evidence.json"
NOMARK=0
CLAUDE_STATUS="not run"
REJECT=""
PUSHED_SUBJECTS=""
RETRY_NOTE="none"
REBUILD_NOTE="not requested"
REMOVE_NOTE="none"
LOCAL_NOTE=""
SCHED_STARTED=""
SIG=0
CAPPID=""

notify() {
  [ "$DRY" = 1 ] && return 0
  local first msg
  first=$(grep -m1 -v '^[[:space:]]*$' "$REPORT" 2>/dev/null | sed 's/^#* *//' | cut -c1-200)
  msg=$(printf '%s' "${first:-Nightly review finished}" | sed 's/\\/\\\\/g; s/"/\\"/g')
  osascript -e "display notification \"$msg\" with title \"J.A.R.V.I.S. nightly\"" >/dev/null 2>&1 || true
}

mark_reviewed() {
  [ "$DRY" = 1 ] && return 0
  [ "$NOMARK" = 1 ] && return 0
  [ -n "$SCHED_STARTED" ] && printf '%s\n' "$SCHED_STARTED" > "$N/last-reviewed"
}

simple_exit() { # $1 = report text, $2 = "reviewed" when this counts as a completed review
  printf '%s\n' "$1" > "$REPORT"
  log "$1"
  [ "${2:-}" = reviewed ] && mark_reviewed
  notify
  exit 0
}

# ---- 2. wait for the scheduled run ----
# prints: <none|running|done> <startedAt|-> <targets|->
sched_info() {
  sqlite3 -cmd ".timeout 5000" "$DB" "SELECT value FROM kv WHERE key='lastScheduledRun';" 2>/dev/null | python3 -I -c '
import sys, json, datetime
raw = sys.stdin.read().strip()
try: d = json.loads(raw)
except Exception: print("none - -"); sys.exit()
s = d.get("startedAt") or ""
try:
    t = datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
    if t.tzinfo is None: t = t.astimezone()
    age = (datetime.datetime.now(datetime.timezone.utc) - t).total_seconds()
except Exception: print("none - -"); sys.exit()
tg = d.get("targets"); tg = "-" if tg is None else str(tg)
if age > 20*3600 or age < -3600: print("none - -")
elif d.get("endedAt"): print("done %s %s" % (s, tg))
else: print("running %s %s" % (s, tg))
'
}

app_open() { pgrep -f 'J.A.R.V.I.S.app/Contents/MacOS/J.A.R.V.I.S' >/dev/null 2>&1; }
WAITED=0
while :; do
  read -r ST SCHED_STARTED TARGETS <<< "$(sched_info)"
  [ "$SCHED_STARTED" = "-" ] && SCHED_STARTED=""
  [ "$ST" = "done" ] && break
  WAITING=0
  [ "$ST" = "running" ] && WAITING=1
  # no run recorded yet, but the app is open and it is not yet 23:59: the run may be about to be written
  [ "$ST" = "none" ] && [ "$DRY" = 0 ] && app_open && [ "$((10#$(date +%H%M)))" -lt 2359 ] && WAITING=1
  if [ "$WAITING" = 1 ] && [ "$WAITED" -lt 10800 ]; then
    log "Scheduled run still going (or app open with no run recorded); waiting"
    [ "$DRY" = 1 ] && break
    sleep 300; WAITED=$((WAITED+300)); continue
  fi
  if [ "$ST" = "running" ]; then simple_exit "Scheduled run did not finish within 3 hours; skipped review."; fi
  SCHED_STARTED=""
  simple_exit "No scheduled run today."
done
log "Scheduled run state: $ST (started $SCHED_STARTED, targets $TARGETS)"

# F. once per run (--force and dry runs ignore this)
if [ "$DRY" = 0 ] && [ "$FORCE" = 0 ] && [ -f "$N/last-reviewed" ] && [ "$(cat "$N/last-reviewed")" = "$SCHED_STARTED" ]; then
  log "This run was already reviewed; exiting"
  exit 0
fi
# Clear last time's files only now: a later slot that exits above must not wipe a report already written tonight.
[ "$DRY" = 0 ] && rm -f "$REPORT" "$RETRY" "$REMOVE" "$OUT/unfinished.patch"
if [ "$TARGETS" = "0" ]; then simple_exit "Nothing was tried tonight." reviewed; fi

# Run a command in its own process group, stdin from $3, output to $2, wall-clock cap $1 seconds.
# Returns the command's status, or 124 on timeout. If the script is signalled, the group is killed,
# the worktree is cleaned and the script exits (nothing is pushed).
run_capped() {
  local secs="$1" lg="$2" inp="$3"; shift 3
  rm -f "$OUT/.timedout"
  perl -e 'setpgrp(0,0); exec @ARGV or exit 127' "$@" < "$inp" > "$lg" 2>&1 &
  CAPPID=$!
  trap 'SIG=1; kill -TERM -- -"$CAPPID" 2>/dev/null' INT TERM HUP
  (
    end=$((SECONDS + secs))
    while kill -0 "$CAPPID" 2>/dev/null; do
      if [ "$SECONDS" -ge "$end" ]; then
        echo "$(date '+%F %T') wall-clock cap hit; killing process group $CAPPID" >> "$LOG"
        touch "$OUT/.timedout"
        kill -TERM -- -"$CAPPID" 2>/dev/null
        sleep 20
        kill -KILL -- -"$CAPPID" 2>/dev/null
        break
      fi
      sleep 5
    done
  ) &
  local wpid=$! rc
  wait "$CAPPID"; rc=$?
  while kill -0 "$CAPPID" 2>/dev/null; do wait "$CAPPID"; rc=$?; done
  kill "$wpid" 2>/dev/null; wait "$wpid" 2>/dev/null
  # catch orphaned grandchildren of the group
  kill -TERM -- -"$CAPPID" 2>/dev/null
  sleep 1
  kill -KILL -- -"$CAPPID" 2>/dev/null
  trap - INT TERM HUP
  unlock_wt
  if [ "$SIG" = 1 ]; then log "Interrupted by a signal; cleaning the worktree and stopping without pushing"; clean_wt; exit 0; fi
  [ -e "$OUT/.timedout" ] && rc=124
  return "$rc"
}

# ---- 3. worktree (the user's checkout is never touched, except the optional fast-forward at the end) ----
git_common_abs() { (cd "$REPO" && cd "$(git rev-parse --git-common-dir)" && pwd); }
hash_gitcfg() {
  local c; c=$(git_common_abs)
  { cat "$c/config" 2>/dev/null
    for f in "$c"/hooks/* "$c"/info/*; do [ -f "$f" ] && { echo "$f"; cat "$f"; }; done
    local wg; wg=$(git -C "$WT" rev-parse --git-dir 2>/dev/null) && [ -f "$wg/config.worktree" ] && cat "$wg/config.worktree"
  } | shasum | awk '{print $1}'
}
unlock_wt() { local d; d=$(git -C "$WT" rev-parse --git-dir 2>/dev/null) && rm -f "$d/index.lock" 2>/dev/null; return 0; }
clean_wt() { # WT is ours: drop everything that is not committed
  [ "$DRY" = 1 ] && return 0
  unlock_wt
  git -C "$WT" reset --hard HEAD >>"$LOG" 2>&1
  git -C "$WT" clean -fd -e node_modules >>"$LOG" 2>&1
}

if [ "$DRY" = 1 ]; then
  START=$(git -C "$REPO" rev-parse origin/main 2>/dev/null) || simple_exit "Dry run: no origin/main ref."
  CLASSDIR="$REPO"
  log "DRY RUN: no fetch, no worktree. START would be $START"
else
  run_capped 120 "$OUT/fetch.log" /dev/null git -C "$REPO" fetch origin; FRC=$?
  cat "$OUT/fetch.log" >> "$LOG" 2>/dev/null
  [ "$FRC" = 0 ] || simple_exit "Skipped: git fetch failed or timed out (rc=$FRC)."
  START=$(git -C "$REPO" rev-parse origin/main) || simple_exit "Skipped: no origin/main."
  if [ ! -e "$WT/.git" ] || ! git -C "$WT" rev-parse --git-dir >/dev/null 2>&1; then
    [ -e "$WT" ] && case "$WT" in */nightly/work) rm -rf "$WT" ;; esac
    git -C "$REPO" worktree prune >>"$LOG" 2>&1
    git -C "$REPO" worktree add --detach "$WT" origin/main >>"$LOG" 2>&1 || simple_exit "Skipped: could not create the night worktree."
  else
    rm -f "$(git -C "$WT" rev-parse --git-dir)/index.lock" 2>/dev/null
    { git -C "$WT" checkout --detach -f origin/main && git -C "$WT" reset --hard origin/main \
        && git -C "$WT" clean -fdx -e node_modules; } >>"$LOG" 2>&1 || simple_exit "Skipped: could not reset the night worktree."
  fi
  [ -e "$WT/node_modules" ] || [ -L "$WT/node_modules" ] || ln -s "$REPO/node_modules" "$WT/node_modules"
  [ "$(git -C "$WT" rev-parse HEAD)" = "$START" ] || simple_exit "Skipped: night worktree is not at origin/main."
  CLASSDIR="$WT"
fi
log "Start commit $START"

# ---- preflight: origin/main must contain the night scripts and every file the test script names ----
testfiles_py() {
  python3 -I -c 'import sys, json, re
d = json.load(sys.stdin)
print("\n".join(sorted(set(re.findall(r"scripts/[A-Za-z0-9_./-]+[.](?:ts|mjs)", d["scripts"]["test"])))))'
}
preflight() {
  git -C "$REPO" cat-file -e origin/main:scripts/nightly/classify.ts 2>/dev/null \
    || { echo "scripts/nightly/classify.ts is not on origin/main (push the nightly scripts first)"; return 1; }
  local files f
  files=$(git -C "$REPO" show origin/main:package.json 2>/dev/null | testfiles_py) || { echo "cannot read the test script of package.json on origin/main"; return 1; }
  [ -n "$files" ] || { echo "package.json on origin/main names no test files"; return 1; }
  while IFS= read -r f; do
    git -C "$REPO" cat-file -e "origin/main:$f" 2>/dev/null || { echo "test file $f is missing on origin/main"; return 1; }
  done <<< "$files"
  return 0
}
PF=$(preflight); PFRC=$?
if [ "$PFRC" != 0 ]; then
  if [ "$DRY" = 1 ]; then log "DRY RUN warning: a real run would refuse: ${PF:-preflight error}"
  else simple_exit "Skipped: preflight failed: ${PF:-preflight error (rc=$PFRC)}"; fi
fi
if [ "$DRY" = 0 ]; then
  GC=$(git_common_abs); mkdir -p "$GC/info"
  grep -qxF node_modules "$GC/info/exclude" 2>/dev/null || echo node_modules >> "$GC/info/exclude"
fi

# ---- 4. evidence ----
rm -f "$EVID"
rm -rf "$OUT/shots"; mkdir -p "$OUT/shots"
python3 -I - "$DB" "$EVID" "$OUT/shots" "$CLASSDIR" <<'PY' >>"$LOG" 2>&1
import sys, json, sqlite3, os, re, shutil, subprocess, datetime
db, out, shots, classdir = sys.argv[1:5]
c = sqlite3.connect(db, timeout=10)  # not read-only: that cannot open the DB once the app has quit (no -wal/-shm files)
def kv(k):
    r = c.execute("SELECT value FROM kv WHERE key=?", (k,)).fetchone()
    try: return json.loads(r[0]) if r else None
    except Exception: return None
def pt(s):
    try:
        t = datetime.datetime.fromisoformat(str(s).replace('Z', '+00:00'))
        return t if t.tzinfo else t.astimezone()
    except Exception: return None
sched = kv('lastScheduledRun') or {}
last = kv('lastRun') or {}
auto = kv('autoApply') or {}
started = pt(sched.get('startedAt'))
ended = pt(sched.get('endedAt'))
if started is None: print('no usable scheduled run start'); sys.exit(2)
items, seen = [], set()
def add(jid, company, title, state, page, reason, steps, outcome):
    if not jid or jid in seen: return
    seen.add(jid)
    a = auto.get(jid) or {}
    shot = a.get('shot') or ''
    html = ''
    if shot:
        base = re.sub(r'[^A-Za-z0-9_.-]', '_', str(jid))[:80]
        src_html = os.path.splitext(shot)[0] + '.html'  # page HTML (all frames) saved next to the screenshot
        if os.path.isfile(shot):
            dst = os.path.join(shots, base + os.path.splitext(shot)[1])
            try: shutil.copy2(shot, dst); shot = dst
            except Exception: shot = ''
        else: shot = ''
        # The HTML counts even when the screenshot is missing or failed to copy (the stored shot path still gives the stem).
        if os.path.isfile(src_html):
            dst_html = os.path.join(shots, base + '.html')
            try: shutil.copy2(src_html, dst_html); html = dst_html
            except Exception: html = ''
    else: shot = ''
    r = c.execute("SELECT company,title,apply_url,url,status,notes FROM jobs WHERE id=?", (jid,)).fetchone()
    items.append({'jobId': jid, 'company': company or (r[0] if r else ''), 'title': title or (r[1] if r else ''),
        'state': state, 'page': page or a.get('page'), 'reason': reason or a.get('reason') or '', 'steps': steps or [],
        'screenshot': shot, 'html': html, 'applyLink': (r[2] or r[3]) if r else '', 'jobStatus': r[4] if r else None, '_notes': (r[5] or '') if r else '',
        '_outcome': outcome or a.get('outcome') or 'flagged'})
lr_start = pt(last.get('startedAt'))
if lr_start and lr_start >= started and (ended is None or lr_start <= ended):
    for j in last.get('jobs') or []:
        if j.get('state') in ('flagged', 'skipped'):
            add(j.get('jobId'), j.get('company'), j.get('title'), j.get('state'), j.get('page'), j.get('reason'), j.get('steps'),
                'flagged' if j.get('state') == 'flagged' else 'skipped')
for jid, a in auto.items():
    if isinstance(a, dict) and a.get('outcome') == 'flagged':
        at = pt(a.get('at'))
        if at and at >= started:
            add(jid, None, None, 'flagged', a.get('page'), a.get('reason'), [], 'flagged')
classes = None
if items:
    try:
        p = subprocess.run(['node', '--no-warnings', '--import', './scripts/resolve-ts.mjs', 'scripts/nightly/classify.ts'],
            input=json.dumps([{'outcome': i['_outcome'], 'reason': i['reason']} for i in items]).encode(),
            cwd=classdir, capture_output=True, timeout=120)
        classes = json.loads(p.stdout.decode()) if p.returncode == 0 else None
        if classes is None: print('classify failed:', p.stderr.decode()[-400:])
    except Exception as ex:
        print('classify error:', ex)
for k, i in enumerate(items):
    i['flagClass'] = classes[k] if classes and len(classes) == len(items) else 'unknown'
    if i['jobStatus'] == 'hidden' and 'Removed automatically' in i['_notes']: i['flagClass'] = 'remove'
    del i['_outcome']; del i['_notes']
json.dump({'scheduledRun': sched, 'failed': items}, open(out, 'w'), indent=2)
dist = {}
for i in items: dist[i['flagClass']] = dist.get(i['flagClass'], 0) + 1
print('evidence: %d failed job(s); flagClass %s' % (len(items), json.dumps(dist, sort_keys=True)))
PY
EV_RC=$?
if [ "$EV_RC" -ne 0 ] || [ ! -s "$EVID" ]; then
  simple_exit "Could not gather the evidence (exit $EV_RC, see nightly.log); no review tonight."
fi
NFAIL=$(python3 -I -c 'import json,sys; print(len(json.load(open(sys.argv[1]))["failed"]))' "$EVID") || simple_exit "Could not read the evidence file."
log "Failed jobs: $NFAIL"
[ "$NFAIL" -gt 0 ] || simple_exit "Nothing failed tonight." reviewed

# ---- 5. night lead ----
PROMPT="$(cat "$REPO/scripts/nightly/PROMPT.md")

---
Evidence file: $EVID
Report path: $REPORT
Retry list path: $RETRY
Remove list path: $REMOVE
Start commit: $START
Today's date: $DAY
"
printf '%s' "$PROMPT" > "$OUT/prompt.txt"

# Rule paths: "/" + absolute $OUT gives the "//abs/path" form. Spaces become "?" (single-character wildcard) so
# no argument ever contains a space that a list parser could split on.
OP="/${OUT// /?}"
# Only Edit(...) rules are matched for file changes (they cover Write too); Write(...) rules are ignored with a warning.
ALLOWED=(Agent "Read(./**)" "Read($OP/**)" "Glob(./**)" "Glob($OP/**)" "Grep(./**)" "Grep($OP/**)"
  "Edit(src/**)" "Edit(scripts/test-*.ts)" "Edit(scripts/try-autoapply.ts)" "Edit(scripts/fixtures/**)" "Edit($OP/**)"
  "Bash(git status)" "Bash(git status *)" "Bash(git diff)" "Bash(git diff *)" "Bash(git log *)" "Bash(git show *)" "Bash(git add *)" "Bash(git commit -m *)" "Bash(git commit -F *)"
  "Bash(npm test)" "Bash(npx tsc --noEmit -p tsconfig.json)"
  "Bash(node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-*.ts)" "Bash(node --no-warnings --import ./scripts/resolve-ts.mjs scripts/try-autoapply.ts)")
DENIED=("Bash(git push*)" "Bash(git reset*)" "Bash(git checkout*)" "Bash(git rebase*)" "Bash(git stash*)" "Bash(git merge*)"
  "Bash(npm run*)" "Bash(npx electron*)" "Bash(kill*)" "Bash(pkill*)" "Bash(killall*)" "Bash(open *)" "Bash(rm *)" "Bash(launchctl*)" WebFetch WebSearch
  "Bash(git commit*--amend*)" "Bash(git commit*--no-verify*)" "Bash(git -c*)" "Bash(git config*)"
  "Edit(.git/**)" "Edit(scripts/nightly/**)" "Edit(package*.json)" "Edit(tsconfig*)"
  "Read(//Users/*/.ssh/**)" # NOTE: a blanket Read(//Users/*/Library/**) deny would also block the night worktree and evidence (they live under
  # Library/Application Support), so the sensitive subtrees are denied one by one.
  "Read(//Users/*/Library/Keychains/**)" "Read(//Users/*/Library/Mail/**)" "Read(//Users/*/Library/Messages/**)" "Read(//Users/*/Library/Safari/**)" "Read(//Users/*/Library/Cookies/**)" "Read(//Users/*/Library/Containers/**)" "Read(//Users/*/Library/Group?Containers/**)" "Read(//Users/*/Library/Application?Support/Google/**)" "Read(//Users/*/Library/Application?Support/Claude/**)" "Read(//Users/*/Library/Application?Support/AddressBook/**)" "Read(//Users/*/Library/Application?Support/com.apple.TCC/**)" "Read(//Users/*/Library/Application?Support/internship-hunter/*.db*)" "Read(//Users/*/Library/Application?Support/internship-hunter/apply-browser/**)" "Read(//Users/*/Library/Application?Support/internship-hunter/autoapply/**)" "Read(//Users/*/Library/Application?Support/internship-hunter/documents/**)" "Read(//Users/*/Library/Application?Support/internship-hunter/resume-pdf/**)" "Read(//Users/*/Library/Application?Support/internship-hunter/Local?Storage/**)" "Read(//Users/*/Library/Application?Support/internship-hunter/Session?Storage/**)" "Read(//Users/*/.claude/**)" "Bash(git * --output*)" "Bash(git diff*--no-index*)")
AGENTS='{"builder":{"description":"Makes one small targeted fix","prompt":"You are a careful engineer. Make exactly the one small fix you are told, nothing else. Do not commit."},"reviewer":{"description":"Read-only code reviewer","prompt":"You are a strict read-only code reviewer. Never edit anything. Answer APPROVE or REJECT with file:line reasons.","tools":["Read","Grep","Glob","Bash(git diff *)","Bash(git show *)","Bash(git log *)"]}}'
# Prompt goes on stdin so the variadic --allowedTools/--disallowedTools/--add-dir can never swallow it.
CMD=(caffeinate -i claude -p --model "$MODEL" --max-budget-usd "$BUDGET" --permission-mode dontAsk --no-session-persistence
     --setting-sources project --strict-mcp-config --agents "$AGENTS"
     --add-dir "$OUT" --allowedTools "${ALLOWED[@]}" --disallowedTools "${DENIED[@]}")

if [ "$DRY" = 1 ]; then
  log "DRY RUN: would run (cwd $WT, stdin = $OUT/prompt.txt):"
  printf '%q ' "${CMD[@]}" >> "$LOG"; echo >> "$LOG"
  printf '%q ' "${CMD[@]}" >&2; echo >&2
  log "Evidence written to $EVID; dry run ends here."
  exit 0
fi

# ---- B. snapshot what the agent must not change ----
ORIGIN_URL=$(git -C "$REPO" remote get-url origin) || simple_exit "Skipped: cannot read the origin URL."
CFG_BEFORE=$(hash_gitcfg)

log "Starting night lead (model $MODEL, budget \$$BUDGET, cap ${MINUTES}m)"
cd "$WT" || exit 1
run_capped $((MINUTES*60)) "$OUT/claude.log" "$OUT/prompt.txt" "${CMD[@]}"
RC=$?
if [ "$RC" = 124 ]; then CLAUDE_STATUS="timed out after ${MINUTES}m"; else CLAUDE_STATUS="exit $RC"; fi
log "Night lead finished: $CLAUDE_STATUS"
# no report at all means it died at the start (auth, budget, crash): do not count the night as reviewed
[ -s "$REPORT" ] || NOMARK=1

# ---- 6. deterministic gate (all inside the worktree) ----
# 6a leftovers
if [ -n "$(git status --porcelain --untracked-files=all)" ]; then
  log "Leftover uncommitted work found; saving to unfinished.patch and cleaning"
  {
    git diff HEAD
    git ls-files --others --exclude-standard | while IFS= read -r f; do
      [ -f "$f" ] && { echo "=== new file: $f"; cat "$f"; echo; }
    done
  } > "$OUT/unfinished.patch" 2>>"$LOG"
  clean_wt
fi

gate_py() {
  python3 -I - "$@" <<'PY'
import sys, subprocess, re
import os, json, sqlite3
start, maxlines, dbpath = sys.argv[1], int(sys.argv[2]), sys.argv[3]
def git(*a):
    p = subprocess.run(['git'] + list(a), capture_output=True)
    if p.returncode != 0:
        print('git %s failed' % a[0]); sys.exit(1)
    return p.stdout
def bad(msg): print(msg); sys.exit(1)
total = 0
for e in git('diff', '--no-renames', '--numstat', '-z', start, 'HEAD').split(b'\0'):
    if not e: continue
    a, d, _ = e.split(b'\t', 2)
    if a == b'-' or d == b'-': bad('binary change: %s' % e.split(b'\t', 2)[2].decode('utf-8', 'replace'))
    total += int(a) + int(d)
if total > maxlines: bad('diff too large (%d > %d lines)' % (total, maxlines))
allow = re.compile(r'^src/|^scripts/test-[^/]*\.ts$|^scripts/try-autoapply\.ts$|^scripts/fixtures/')
forbid = re.compile(r'^scripts/nightly/|^package(-lock)?\.json$|^release|^scripts/schedule\.sh$|\.github/|tsconfig|^electron\.vite\.config|electron-builder')
names = [n.decode('utf-8', 'surrogateescape') for n in git('diff', '--no-renames', '--name-only', '-z', start, 'HEAD').split(b'\0') if n]
if not names: bad('empty change')
for p in names:
    if forbid.search(p): bad('forbidden path changed: %s' % p)
    if not allow.search(p): bad('path outside allow-list: %s' % p)
toks = git('diff', '--no-renames', '--raw', '-z', start, 'HEAD').split(b'\0')
i = 0
while i < len(toks):
    t = toks[i]
    if t.startswith(b':'):
        f = t[1:].split()
        om, nm = f[0], f[1]
        path = toks[i + 1].decode('utf-8', 'replace') if i + 1 < len(toks) else '?'
        if om in (b'120000', b'160000') or nm in (b'120000', b'160000'): bad('symlink/submodule change: %s' % path)
        if om != b'000000' and nm != b'000000' and om != nm: bad('file mode change: %s' % path)
        if nm not in (b'000000', b'100644'): bad('unexpected file mode %s: %s' % (nm.decode(), path))
        i += 2
    else:
        i += 1

# ---- content scan of added lines ----
secret = re.compile(r'BEGIN [A-Z ]*PRIVATE KEY|sk-ant-|ghp_|github_pat_|xox[bp]-|AKIA[0-9A-Z]{16}')
api_all = re.compile(r"child_process|execSync|spawn\(|require\(['\"](?:node:)?net['\"]\)|from ['\"](?:node:)?net['\"]|\.ssh|process\.env\.HOME")
api_scripts = re.compile(r'homedir\(\)')
vals = {}
try:
    c = sqlite3.connect(dbpath, timeout=10)  # see above
    def kv(k):
        r = c.execute("SELECT value FROM kv WHERE key=?", (k,)).fetchone()
        return json.loads(r[0]) if r else None
    prof = kv('profile') or {}
    for k in ('email', 'phone', 'address', 'postalCode'):
        if isinstance(prof.get(k), str): vals[k] = prof[k].strip().lower()
    for k in ('workdayEmail', 'gmailEmail'):
        v = kv(k)
        if isinstance(v, str): vals[k] = v.strip().lower()
except Exception:
    bad('could not read the profile values for the content scan')
vals = {k: v for k, v in vals.items() if len(v) >= 6}
cur = None
for raw in git('diff', '-U0', '--no-renames', start, 'HEAD').split(b'\n'):
    line = raw.decode('utf-8', 'replace')
    if line.startswith('+++ '):
        cur = line[6:] if line.startswith('+++ b/') else None
        continue
    if not line.startswith('+') or cur is None: continue
    text = line[1:]; low = text.lower()
    if secret.search(text): bad('added text looks like a secret or key (%s)' % cur)
    for k, v in vals.items():
        if v in low: bad('added text contains a personal profile value (%s) in %s' % (k, cur))
    if (cur.startswith('scripts/') or cur.startswith('src/')) and api_all.search(text):
        bad('added code uses a forbidden API (%s)' % cur)
    if cur.startswith('scripts/') and api_scripts.search(text):
        bad('added script code uses homedir() (%s)' % cur)
print('OK %d lines' % total)
PY
}

queue_py() {
  python3 -I - "$@" <<'PY'
import sys, re, json
src, dst, evid = sys.argv[1], sys.argv[2], sys.argv[3]
valid = {j['jobId'] for j in json.load(open(evid))['failed'] if j.get('flagClass') != 'applied'}
ok, dropped = [], 0
for line in open(src, errors='replace'):
    s = line.strip()
    if not s: continue
    if len(s) > 300 or re.search(r'[\x00-\x1f\x7f]', s):
        dropped += 1; print('dropped invalid id: %r' % s[:60], file=sys.stderr); continue
    if s not in valid:
        dropped += 1; print('dropped id not in tonight evidence (or already applied): %r' % s[:60], file=sys.stderr); continue
    if s not in ok: ok.append(s)
ok = ok[:30]
with open(dst, 'a') as f:
    for s in ok: f.write(s + '\n')
print('%d queued for a fresh try after the new app is installed%s' % (len(ok), ', %d invalid dropped' % dropped if dropped else ''))
PY
}

reject_reset() {
  mkdir -p "$OUT/rejected"
  git format-patch "$BASE..HEAD" -o "$OUT/rejected" >>"$LOG" 2>&1
  git reset --hard "$START" >>"$LOG" 2>&1
  git clean -fd -e node_modules >>"$LOG" 2>&1
  rm -f "$RETRY"
}

# Drop "Co-Authored-By: Claude/Anthropic" lines from the night's commit messages (commits stay Ahmad's alone).
# Rebuilds the same trees with the same authors and dates; only the messages change.
strip_trailers() { # $1 = base
  local c new="$1" msg any=0
  for c in $(git rev-list --reverse "$1..HEAD"); do
    git log -1 --format=%B "$c" | grep -qiE '^co-authored-by:.*(claude|anthropic)' && any=1
  done
  [ "$any" = 1 ] || return 0
  for c in $(git rev-list --reverse "$1..HEAD"); do
    msg=$(git log -1 --format=%B "$c" | grep -viE '^co-authored-by:.*(claude|anthropic)' | git stripspace)
    new=$(GIT_AUTHOR_DATE=$(git log -1 --format=%aI "$c") GIT_COMMITTER_DATE=$(git log -1 --format=%cI "$c") \
          git commit-tree "$c^{tree}" -p "$new" -m "$msg") || return 1
  done
  [ "$(git rev-parse "$new^{tree}")" = "$(git rev-parse "HEAD^{tree}")" ] || return 1
  git reset -q --hard "$new" >>"$LOG" 2>&1 || return 1
  log "Removed Claude co-author lines from the night's commit messages"
}

# Every check a night's commits must pass, against $BASE. Sets FAIL (empty = passed) and HEADSHA.
checks() {
  FAIL=""
  HEADSHA=$(git rev-parse HEAD)
  if [ "$(hash_gitcfg)" != "$CFG_BEFORE" ]; then FAIL=".git config or hooks changed during the night"; fi
  [ -n "$FAIL" ] || [ "$(git -C "$REPO" remote get-url origin)" = "$ORIGIN_URL" ] || FAIL="origin URL changed during the night"
  [ -n "$FAIL" ] || git merge-base --is-ancestor "$BASE" HEAD || FAIL="HEAD does not descend from the base commit"
  if [ -z "$FAIL" ]; then
    MERGES=$(git rev-list --merges --count "$BASE..HEAD" 2>/dev/null); MRC=$?
    [ "$MRC" = 0 ] || FAIL="merge check error (rc=$MRC)"
    [ -n "$FAIL" ] || [ "$MERGES" = 0 ] || FAIL="merge commit present"
  fi
  NCOMMITS=$(git rev-list --count --no-merges "$BASE..HEAD" 2>/dev/null) || NCOMMITS=999
  [ -n "$FAIL" ] || [ "$NCOMMITS" -le "$MAX_COMMITS" ] || FAIL="too many commits ($NCOMMITS > $MAX_COMMITS)"
  if [ -z "$FAIL" ]; then strip_trailers "$BASE" || FAIL="could not clean the commit messages"; HEADSHA=$(git rev-parse HEAD); fi
  if [ -z "$FAIL" ]; then
    GATE=$(gate_py "$BASE" "$MAX_LINES" "$DB"); GRC=$?
    [ "$GRC" = 0 ] || FAIL="${GATE:-gate check error (rc=$GRC)}"
  fi
  if [ -z "$FAIL" ]; then
    log "Running typecheck (base ${BASE:0:7})"
    mkdir -p "$OUT/home" "$OUT/tmp"
    run_capped 300 "$OUT/tsc.log" /dev/null env -i HOME="$OUT/home" PATH="$PATH" TMPDIR="$OUT/tmp" LANG=en_US.UTF-8 npx tsc --noEmit -p tsconfig.json
    TRC=$?
    [ "$TRC" = 0 ] || FAIL="typecheck failed or timed out (exit $TRC, see tsc.log)"
  fi
  if [ -z "$FAIL" ]; then
    log "Running npm test (base ${BASE:0:7})"
    run_capped 1200 "$OUT/tests.log" /dev/null env -i HOME="$OUT/home" PATH="$PATH" TMPDIR="$OUT/tmp" LANG=en_US.UTF-8 npm test
    TRC=$?
    [ "$TRC" = 0 ] || FAIL="tests failed or timed out (exit $TRC, see tests.log)"
  fi
  if [ -z "$FAIL" ]; then
    # checks must not have changed HEAD or dirtied the tree
    [ "$(git rev-parse HEAD)" = "$HEADSHA" ] || FAIL="HEAD moved during checks"
    clean_wt
  fi
}

remote_main() { # prints origin's main, or nothing
  run_capped 120 "$OUT/lsremote.log" /dev/null git ls-remote "$ORIGIN_URL" refs/heads/main
  grep -E '^[0-9a-f]{40}[[:space:]]' "$OUT/lsremote.log" 2>/dev/null | awk '{print $1}' | head -1
}

PUSHED=0
BASE="$START"
REBASES=0
NCOMMITS=$(git rev-list --count --no-merges "$START..HEAD" 2>/dev/null); CRC=$?
[ "$CRC" = 0 ] || NCOMMITS=0
log "Commits made: $NCOMMITS"
HEADSHA=$(git rev-parse HEAD)
if [ "$CRC" != 0 ] || [ -z "$HEADSHA" ]; then
  REJECT="could not count the night's commits (rc=$CRC); nothing pushed"
  log "$REJECT"
  [ -n "$HEADSHA" ] && [ "$HEADSHA" != "$START" ] && reject_reset
elif [ "$HEADSHA" != "$START" ]; then
  checks
  # Push only onto the exact commit the checks ran against. If main moved during the night (a push from elsewhere),
  # rebase the night's commits onto it and run every check again (at most twice); a conflict rejects the night.
  while [ -z "$FAIL" ]; do
    REMOTE_MAIN=$(remote_main)
    if [ -z "$REMOTE_MAIN" ]; then FAIL="could not check the remote before pushing; nothing pushed"; break; fi
    [ "$REMOTE_MAIN" = "$BASE" ] && break
    if [ "$REMOTE_MAIN" = "$HEADSHA" ]; then FAIL="origin/main already equals the night's final commit"; break; fi
    if [ "$REBASES" -ge 2 ]; then FAIL="main kept moving during the night; the fix is kept as a patch"; break; fi
    REBASES=$((REBASES+1))
    log "main moved during the night (now ${REMOTE_MAIN:0:7}); rebasing the night's commits onto it (try $REBASES)"
    run_capped 120 "$OUT/fetch2.log" /dev/null git -C "$REPO" fetch origin; FRC=$?
    if [ "$FRC" != 0 ] || [ "$(git rev-parse origin/main 2>/dev/null)" != "$REMOTE_MAIN" ]; then FAIL="could not fetch the moved main; nothing pushed"; break; fi
    if ! git rebase --onto "$REMOTE_MAIN" "$BASE" HEAD >>"$LOG" 2>&1; then
      git rebase --abort >>"$LOG" 2>&1
      git reset -q --hard "$HEADSHA" >>"$LOG" 2>&1
      FAIL="the night's fix conflicts with what was pushed to main meanwhile; kept as a patch"; break
    fi
    BASE="$REMOTE_MAIN"
    checks
  done
  if [ -n "$FAIL" ]; then
    log "Gate REJECTED: $FAIL"
    reject_reset
    REJECT="$FAIL"
  else
    SUBJ=$(git log --format='- %h %s' "$BASE..HEAD")
    run_capped 120 "$OUT/push.log" /dev/null git -c core.hooksPath=/dev/null -c credential.helper=osxkeychain push "$ORIGIN_URL" HEAD:refs/heads/main; PRC=$?
    cat "$OUT/push.log" >> "$LOG" 2>/dev/null
    if [ "$PRC" = 0 ]; then
      PUSHED=1; PUSHED_SUBJECTS="$SUBJ"; log "Pushed $NCOMMITS commit(s)$([ "$REBASES" -gt 0 ] && echo " after rebasing onto the moved main")"
    else
      log "Push failed or timed out (rc=$PRC)"
      reject_reset
      REJECT="push failed; commits saved as patches in $OUT/rejected"
    fi
  fi
fi

sync_local() {
  local gd head
  g() { git -C "$REPO" "$@"; }
  [ "$(g rev-parse --abbrev-ref HEAD 2>/dev/null)" = main ] || { echo "Local main not synced: your checkout is not on main."; return; }
  [ -z "$(g status --porcelain --untracked-files=no)" ] || { echo "Local main not synced: your checkout has uncommitted changes."; return; }
  gd=$(g rev-parse --absolute-git-dir 2>/dev/null)
  { [ -d "$gd/rebase-merge" ] || [ -d "$gd/rebase-apply" ] || [ -f "$gd/MERGE_HEAD" ] || [ -f "$gd/CHERRY_PICK_HEAD" ]; } && { echo "Local main not synced: a rebase or merge is in progress there."; return; }
  g fetch origin >>"$LOG" 2>&1 || { echo "Local main not synced: fetch failed."; return; }
  head=$(g rev-parse HEAD)
  if g merge-base --is-ancestor HEAD origin/main; then
    g merge --ff-only origin/main >>"$LOG" 2>&1 && echo "Your local main was fast-forwarded." || echo "Local main not synced: fast-forward failed."
    return
  fi
  [ "$(g rev-list --merges --count origin/main..HEAD)" = 0 ] || { echo "Local main not synced: it has local merge commits (rebase them yourself)."; return; }
  g branch -f "backup-main-$(date +%Y%m%d-%H%M)" "$head" >>"$LOG" 2>&1
  if g rebase origin/main >>"$LOG" 2>&1; then
    echo "Your local main was rebased onto origin/main ($(g rev-list --count origin/main..HEAD) local commit(s) kept on top, not pushed)."
  else
    g rebase --abort >>"$LOG" 2>&1
    [ "$(g rev-parse HEAD)" = "$head" ] || g reset -q --keep "$head" >>"$LOG" 2>&1
    echo "Local main not synced: your local commits conflict with origin/main; left as it was."
  fi
  g for-each-ref --format='%(refname:short)' 'refs/heads/backup-main-2*' | sort -r | tail -n +6 | while IFS= read -r b; do g branch -D "$b" >>"$LOG" 2>&1; done
}

# ---- 7. after a successful push ----
if [ "$PUSHED" = 1 ]; then
  # Bring the user's checkout up to date when that is safe: on main, nothing uncommitted, no rebase/merge going, no
  # merge commits of its own. Fast-forward when possible; otherwise rebase the local commits onto origin/main. Any
  # conflict is aborted and the checkout left exactly as it was (a backup branch is kept for every rebase).
  LOCAL_NOTE=$(sync_local)
  log "$LOCAL_NOTE"
  if [ -s "$RETRY" ]; then
    RETRY_NOTE=$(queue_py "$RETRY" "$N/retry-pending.txt" "$EVID" 2>>"$LOG")
    RETRY_NOTE="${RETRY_NOTE:-failed to queue}"
  fi
  log "Retries: $RETRY_NOTE"
  touch "$N/rebuild-pending"
  REBUILD_NOTE="queued (the rebuild agent installs it when the app is closed)"
fi

# ---- 7b. remove the jobs the night lead judged broken for good (whether or not a fix shipped) ----
remove_py() {
  python3 -I - "$@" <<'PY'
import sys, re, json, sqlite3, datetime
db, src, evid, keepf = sys.argv[1:5]
ev = {j['jobId']: j for j in json.load(open(evid))['failed']}
keep = set()
try: keep = {l.strip() for l in open(keepf, errors='replace') if l.strip()}
except Exception: pass
ids, dropped = [], 0
for line in open(src, errors='replace'):
    s = line.strip()
    if not s: continue
    if len(s) > 300 or re.search(r'[\x00-\x1f\x7f]', s) or s not in ev or ev[s].get('flagClass') == 'applied' or s in keep:
        dropped += 1; print('not removed: %r' % s[:60], file=sys.stderr); continue
    if s not in ids: ids.append(s)
ids = ids[:40]
day = datetime.date.today().isoformat()
c = sqlite3.connect(db, timeout=30, isolation_level=None)
c.execute("PRAGMA busy_timeout=30000")
n = 0
try:
    c.execute("BEGIN IMMEDIATE")
    for i in ids:
        row = c.execute("SELECT status, notes FROM jobs WHERE id=?", (i,)).fetchone()
        if not row or row[0] in ('hidden', 'applied', 'interview', 'offer', 'rejected'): continue
        why = (ev[i].get('reason') or 'could not be applied to')[:160]
        note = ((row[1] + '\n') if row[1] else '') + 'Removed by the nightly review (%s) %s' % (why, day)
        c.execute("UPDATE jobs SET status='hidden', notes=? WHERE id=?", (note, i))
        n += 1
    c.execute("COMMIT")
except Exception as ex:
    try: c.execute("ROLLBACK")
    except Exception: pass
    print('failed: %s' % ex); sys.exit(1)
print('%d broken job(s) removed from the list (kept under Hidden)%s' % (n, ', %d skipped' % dropped if dropped else ''))
PY
}
if [ -s "$REMOVE" ]; then
  KEEPF=/dev/null; [ "$PUSHED" = 1 ] && [ -s "$RETRY" ] && KEEPF="$RETRY"
  BK="$N/db-before-remove-$DAY.db"
  if sqlite3 -cmd ".timeout 30000" "$DB" ".backup '$BK'" >>"$LOG" 2>&1 && [ -s "$BK" ]; then
    REMOVE_NOTE=$(remove_py "$DB" "$REMOVE" "$EVID" "$KEEPF" 2>>"$LOG") || REMOVE_NOTE="removal failed: $REMOVE_NOTE"
    ls -1t "$N"/db-before-remove-*.db 2>/dev/null | tail -n +6 | while IFS= read -r old; do rm -f "$old"; done
  else
    REMOVE_NOTE="DB backup failed; nothing removed"
  fi
  log "Removals: $REMOVE_NOTE"
fi

# ---- 8. report ----
if [ -n "$PUSHED_SUBJECTS" ]; then SUMMARY="Nightly review: $NFAIL application(s) not submitted; $NCOMMITS fix(es) shipped."
elif [ -n "$REJECT" ]; then SUMMARY="Nightly review: $NFAIL application(s) not submitted; fix rejected ($REJECT)."
else SUMMARY="Nightly review: $NFAIL application(s) not submitted; no code change."; fi
if [ ! -s "$REPORT" ]; then
  { echo "$SUMMARY"; echo; echo "No report from the night lead. Evidence: $EVID"; } > "$REPORT"
elif grep -m1 -v '^[[:space:]]*$' "$REPORT" | grep -qi 'in progress'; then
  { echo "$SUMMARY"; awk 'f{print} !f && NF{f=1}' "$REPORT"; } > "$REPORT.tmp" && mv "$REPORT.tmp" "$REPORT"
fi
{
  echo
  echo "## Night system"
  echo "- Night lead: $CLAUDE_STATUS"
  if [ -n "$PUSHED_SUBJECTS" ]; then
    echo "- Commits pushed:"; echo "$PUSHED_SUBJECTS"
  elif [ -n "$REJECT" ]; then
    echo "- Not shipped: $REJECT"
  else
    echo "- Commits pushed: none"
  fi
  [ -s "$OUT/unfinished.patch" ] && echo "- Unfinished work saved to $OUT/unfinished.patch (not applied)"
  [ -n "$LOCAL_NOTE" ] && echo "- $LOCAL_NOTE"
  echo "- Retries: $RETRY_NOTE"
  echo "- Removed: $REMOVE_NOTE"
  echo "- Rebuild: $REBUILD_NOTE"
  [ -s "$N/health-status" ] && echo "- Build health: $(cut -d' ' -f3- "$N/health-status")"
  [ -e "$N/autoinstall-paused" ] && echo "- AUTO-INSTALLS PAUSED: $(head -1 "$N/autoinstall-paused")"
} >> "$REPORT"
mark_reviewed
log "Done"
notify
exit 0
