#!/bin/sh
# Installs (or removes) the two LaunchAgents of the nightly review system.
#   sh scripts/nightly/install.sh            install / update both agents and show when they run
#   sh scripts/nightly/install.sh remove     boot out and delete both agents
#   sh scripts/nightly/install.sh now [args] run the nightly review right away, in the foreground (e.g. now --dry-run)
#   sh scripts/nightly/install.sh status     show the agents' state and the latest nightly report
# local.jarvis.nightly  runs nightly.sh every day at 22:15 and again at 23:30 (a no-op if 22:15 already reviewed the run; covers wake-after-sleep).
# local.jarvis.rebuild  runs rebuild.sh at load and every 15 minutes; it builds fixes and swaps in a rebuilt app only while the app is closed.
set -e
NIGHT_LABEL=local.jarvis.nightly
REBUILD_LABEL=local.jarvis.rebuild
AGENTS="$HOME/Library/LaunchAgents"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NIGHTLY="$REPO/scripts/nightly/nightly.sh"
REBUILD="$REPO/scripts/nightly/rebuild.sh"
REPORTS="$HOME/Library/Application Support/internship-hunter/nightly"
LOGS="$REPORTS/logs"
ENV_PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

case "$1" in
  remove)
    for L in $NIGHT_LABEL $REBUILD_LABEL; do
      launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
      rm -f "$AGENTS/$L.plist"; echo "Removed $L"
    done
    exit 0 ;;
  status)
    for L in $NIGHT_LABEL $REBUILD_LABEL; do
      echo "== $L"
      if launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1; then
        launchctl print "gui/$(id -u)/$L" 2>/dev/null | head -5
      else
        echo "not loaded"
      fi
    done
    LATEST=$(ls -1t "$REPORTS"/*/report.md 2>/dev/null | head -1) || true
    if [ -n "$LATEST" ]; then echo "Latest report: $LATEST"; else echo "No nightly report yet."; fi
    exit 0 ;;
  now)
    shift
    [ -f "$NIGHTLY" ] || { echo "Missing $NIGHTLY"; exit 1; }
    exec /bin/bash "$NIGHTLY" --force "$@" ;;
  "")
    ;;
  *)
    echo "Usage: sh scripts/nightly/install.sh [remove | now [--dry-run] | status]"; exit 2 ;;
esac

[ -f "$NIGHTLY" ] || { echo "Missing $NIGHTLY: nothing installed."; exit 1; }
[ -f "$REBUILD" ] || { echo "Missing $REBUILD: nothing installed."; exit 1; }
mkdir -p "$AGENTS" "$LOGS"

NIGHT_PLIST="$AGENTS/$NIGHT_LABEL.plist"
cat > "$NIGHT_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$NIGHT_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string><string>$NIGHTLY</string>
  </array>
  <key>StartCalendarInterval</key>
  <array>
    <dict><key>Hour</key><integer>22</integer><key>Minute</key><integer>15</integer></dict>
    <dict><key>Hour</key><integer>23</integer><key>Minute</key><integer>30</integer></dict>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$ENV_PATH</string>
    <key>HOME</key><string>$HOME</string>
  </dict>
  <key>StandardOutPath</key><string>$LOGS/$NIGHT_LABEL.log</string>
  <key>StandardErrorPath</key><string>$LOGS/$NIGHT_LABEL.log</string>
</dict>
</plist>
EOF

REBUILD_PLIST="$AGENTS/$REBUILD_LABEL.plist"
cat > "$REBUILD_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$REBUILD_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string><string>$REBUILD</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>900</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$ENV_PATH</string>
    <key>HOME</key><string>$HOME</string>
  </dict>
  <key>StandardOutPath</key><string>$LOGS/$REBUILD_LABEL.log</string>
  <key>StandardErrorPath</key><string>$LOGS/$REBUILD_LABEL.log</string>
</dict>
</plist>
EOF

for L in $NIGHT_LABEL $REBUILD_LABEL; do
  launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
  sleep 1
  launchctl bootstrap "gui/$(id -u)" "$AGENTS/$L.plist"
done

echo "Installed $NIGHT_LABEL: runs $NIGHTLY every day at 22:15 and 23:30 (the second is a no-op once the run was reviewed)."
echo "Installed $REBUILD_LABEL: runs $REBUILD at load and every 15 minutes (builds pending fixes; installs them only while the app is closed)."
echo "Logs: $LOGS/$NIGHT_LABEL.log and $LOGS/$REBUILD_LABEL.log. Status: sh scripts/nightly/install.sh status"
