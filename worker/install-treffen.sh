#!/bin/sh
# Sets up the reader for event questionnaires on this Mac: copies the script,
# writes a config (once) and has launchd start it every ten minutes.
# Run again after changing the script; the config and its key stay.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dir="$HOME/Library/Application Support/E23 Treffen"
wand="$HOME/Library/Application Support/E23 Wand/config.json"
label=de.e23.treffen-worker
plist="$HOME/Library/LaunchAgents/$label.plist"
interval=${E23_TREFFEN_INTERVAL:-600}

mkdir -p "$dir" "$HOME/Library/Logs" "$HOME/Library/LaunchAgents"
cp "$here/e23-treffen-worker.py" "$dir/e23-treffen-worker.py"
if [ ! -f "$dir/config.json" ]; then
  umask 077
  if [ -f "$wand" ]; then
    # The wall's reader runs here already: the site accepts its key for this door too.
    /usr/bin/python3 - "$wand" "$dir/config.json" <<'PY'
import json, sys
wand = json.load(open(sys.argv[1]))
json.dump({"url": wand.get("wand_url", "https://e23-mu.vercel.app"), "key": wand["key"], "ollama_url": wand.get("ollama_url", "http://127.0.0.1:11434"), "model": wand.get("model", "qwen3.8:27b-q8_0"), "think": True}, open(sys.argv[2], "w"), indent=2)
PY
    echo "Schlüssel und Modell vom Wand-Leser übernommen: $dir/config.json"
  else
    key=$(/usr/bin/openssl rand -hex 32)
    cat > "$dir/config.json" <<JSON
{
  "url": "https://e23-mu.vercel.app",
  "key": "$key",
  "ollama_url": "http://127.0.0.1:11434",
  "model": "qwen3.8:27b-q8_0",
  "think": true
}
JSON
    echo "Neuer Schlüssel in: $dir/config.json"
    echo "Bei Vercel als TREFFEN_WORKER_KEY (Production) eintragen. In die Zwischenablage:"
    echo "  /usr/bin/python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))[\"key\"],end=\"\")' \"$dir/config.json\" | pbcopy"
  fi
fi
chmod 600 "$dir/config.json"

cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/python3</string>
    <string>$dir/e23-treffen-worker.py</string>
  </array>
  <key>StartInterval</key><integer>$interval</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/e23-treffen-worker.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/e23-treffen-worker.log</string>
</dict>
</plist>
PLIST
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Läuft alle $interval Sekunden. Protokoll: ~/Library/Logs/e23-treffen-worker.log"
