#!/bin/sh
# Has launchd keep Qwen 4 for Zwirn running on this Mac (llama.cpp, only on 127.0.0.1).
#   sh worker/install-qwen4.sh <llama-server> <modell.gguf>
# Needs about 50 GB of memory while working; after 15 idle minutes the model is unloaded
# and loaded again with the next task. Guests' answers are neither logged nor kept.
# Four requests at once: three for the search, one kept free for guests who are waiting.
# Run again to change paths. Undo: see worker/README.md.
set -eu
[ $# -eq 2 ] || { sed -n '2,7s/^# \{0,1\}//p' "$0" >&2; exit 1; }
abs() { [ -f "$1" ] || { echo "Nicht gefunden: $1" >&2; exit 1; }; echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; }
server=$(abs "$1")
basis=$(abs "$2")
name=zwirn-qwen4

port=${ZWIRN_QWEN4_PORT:-11437}
label=de.e23.zwirn-qwen4
plist="$HOME/Library/LaunchAgents/$label.plist"
log="$HOME/Library/Logs/$label.log"
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
i=0
while /usr/bin/nc -z 127.0.0.1 "$port" 2>/dev/null; do
  i=$((i + 1))
  [ $i -lt 20 ] || { echo "Port $port ist belegt. Anderer: ZWIRN_QWEN4_PORT=… davor setzen." >&2; exit 1; }
  sleep 1
done

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
/usr/bin/python3 - "$plist" "$label" "$log" "$server" \
  --offline -m "$basis" --no-mmproj -a "$name" \
  --host 127.0.0.1 --port "$port" -np 4 -c 131072 -ngl 99 \
  --no-webui --no-slots --cache-ram 0 --sleep-idle-seconds 900 <<'PY'
import plistlib, sys
path, label, log, *command = sys.argv[1:]
with open(path, "wb") as f:
    plistlib.dump({"Label": label, "ProgramArguments": command, "RunAtLoad": True, "KeepAlive": True, "ThrottleInterval": 60, "StandardOutPath": log, "StandardErrorPath": log}, f)
PY
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Gestartet: $name auf http://127.0.0.1:$port. Das Laden kann eine Minute dauern."
echo "Prüfen: curl http://127.0.0.1:$port/v1/models     Protokoll: $log"
