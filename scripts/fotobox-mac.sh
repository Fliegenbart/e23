#!/bin/bash
# Startet die Fotobox auf dem Mac: baut die App, startet sie lokal und öffnet
# Chrome im Vollbild. Ändert keine Systemeinstellungen und keinen Druckertreiber.
#
#   ./scripts/fotobox-mac.sh                 # Druck über den Browser
#   FOTOBOX_PRINTER=DYMO_LabelWriter_550_Turbo ./scripts/fotobox-mac.sh   # Druck direkt
#
# Den Druckernamen zeigt `lpstat -p`, die Papiernamen `lpoptions -p <Name> -l`.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-3023}"
URL="http://127.0.0.1:${PORT}/fotobox"

[ -d node_modules ] || npm ci
npm run build
npm run start -- --port "$PORT" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT

until curl -fs "$URL" >/dev/null; do sleep 0.5; done

# Eigenes Chrome-Profil: --kiosk-printing druckt ohne Dialog auf den Drucker,
# der in diesem Profil zuletzt gewählt wurde (beim ersten Mal einmal den DYMO wählen).
CHROME_ARGS=(--user-data-dir="$HOME/.e23-fotobox-chrome" --kiosk-printing --new-window)
[ "${KIOSK:-1}" = "1" ] && CHROME_ARGS+=(--kiosk)
open -na "Google Chrome" --args "${CHROME_ARGS[@]}" "$URL"

echo "Fotobox läuft auf $URL. Beenden mit Ctrl+C."
wait $SERVER
