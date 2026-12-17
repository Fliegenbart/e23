#!/bin/sh
# Has launchd keep the trained Qwen 4 for Zwirn running on this Mac (llama.cpp, only on 127.0.0.1).
#   sh worker/install-qwen4.sh <llama-server> <basis.gguf> <adapter.gguf>
# Needs about 50 GB of memory while working; after 15 idle minutes the model is unloaded
# and loaded again with the next task. Guests' answers are neither logged nor kept.
# Run again to change paths. Undo: see worker/README.md.
set -eu
[ $# -eq 3 ] || { sed -n '2,6s/^# \{0,1\}//p' "$0" >&2; exit 1; }
abs() { [ -f "$1" ] || { echo "Nicht gefunden: $1" >&2; exit 1; }; echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; }
server=$(abs "$1")
basis=$(abs "$2")
adapter=$(abs "$3")

# The worker asks for this name. It stands for exactly this adapter, so a new one gets a new name.
name=zwirn-qwen4-v1
soll=2f8fca326fc7d5aca2509b7c1b3ed444f7f976a2f03e8809c005f945dc3e2ed8
ist=$(/usr/bin/shasum -a 256 "$adapter" | cut -d' ' -f1)
[ "$ist" = "$soll" ] || { echo "Das ist nicht der Adapter $name (Prüfsumme $ist)." >&2; exit 1; }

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
  --offline -m "$basis" --no-mmproj --lora "$adapter" -a "$name" \
  --host 127.0.0.1 --port "$port" -np 1 -c 32768 -ngl 99 \
  --no-webui --no-slots --cache-ram 0 --sleep-idle-seconds 900 <<'PY'
import plistlib, sys
path, label, log, *command = sys.argv[1:]
with open(path, "wb") as f:
    plistlib.dump({"Label": label, "ProgramArguments": command, "RunAtLoad": True, "KeepAlive": True, "ThrottleInterval": 60, "StandardOutPath": log, "StandardErrorPath": log}, f)
PY
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Gestartet: $name auf http://127.0.0.1:$port. Das Laden kann eine Minute dauern."
echo "Prüfen: curl http://127.0.0.1:$port/v1/models     Protokoll: $log"
