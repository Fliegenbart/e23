#!/bin/sh
# Sets up or updates one customer's Zwirn: own database, own secrets, own port.
#   sh deploy/zwirn/neu.sh <kunde> <port> [ollama-url]
#   sh deploy/zwirn/neu.sh aeb 3101 http://100.64.0.5:11435
# If the reverse proxy runs in a container, prefix the first run with BIND=172.17.0.1 (docker0).
# If Docker reports "all predefined address pools have been fully subnetted", also SUBNET=10.231.1.0/28
# (a free range, a different one per customer).
# Run from the repository root on the server. Running it again keeps the secrets and the data.
set -eu

KUNDE="${1:-}"
PORT="${2:-}"
OLLAMA="${3:-}"
# Only for a new customer; later the .env decides, and compose would prefer the shell.
LLAMA="${LLAMA_URL:-}"
unset LLAMA_URL
case "$KUNDE" in
  "" | *[!a-z0-9-]*) echo "Kunde: nur Kleinbuchstaben, Ziffern und Bindestrich." >&2; exit 1 ;;
esac
case "$PORT" in
  "" | *[!0-9]*) echo "Port fehlt, z. B. 3101." >&2; exit 1 ;;
esac

HOME_DIR="${ZWIRN_HOME:-/opt/zwirn}/$KUNDE"
ENV_FILE="$HOME_DIR/.env"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"

docker build -q -f "$HERE/Dockerfile" -t zwirn-app "$ROOT" >/dev/null
docker build -q -f "$HERE/worker.Dockerfile" -t zwirn-worker "$ROOT" >/dev/null

mkdir -p "$HOME_DIR"
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  {
    echo "PORT=$PORT"
    echo "BIND=${BIND:-127.0.0.1}"
    echo "SUBNET=${SUBNET:-}"
    echo "SITE_PASSWORD=$(openssl rand -base64 18 | tr -d '/+=')"
    echo "SESSION_SECRET=$(openssl rand -hex 32)"
    echo "DB_PASSWORD=$(openssl rand -hex 24)"
    echo "TREFFEN_WORKER_KEY=$(openssl rand -hex 32)"
    echo "CRON_SECRET=$(openssl rand -hex 32)"
    echo "OLLAMA_URL=$OLLAMA"
    echo "OLLAMA_MODEL="
    echo "LLAMA_URL=$LLAMA"
    echo "ANTHROPIC_API_KEY="
  } >"$ENV_FILE"
  echo "Neu angelegt: $ENV_FILE (nur für root lesbar). Das Passwort für die Gastgeber steht dort unter SITE_PASSWORD."
else
  echo "Vorhandene Einstellungen behalten: $ENV_FILE"
  # The first start may have failed for want of a free range; the retry brings one along.
  if [ -n "${SUBNET:-}" ] && ! grep -q '^SUBNET=.' "$ENV_FILE"; then
    echo "SUBNET=$SUBNET" >>"$ENV_FILE"
    echo "Netzbereich eingetragen: $SUBNET"
  fi
fi

# The .env decides from here on; values from the shell would override it in compose.
unset BIND SUBNET ANTHROPIC_API_KEY
set -- -f "$HERE/compose.yml"
if grep -q '^SUBNET=.' "$ENV_FILE"; then set -- "$@" -f "$HERE/netz.yml"; fi
docker compose -p "zwirn-$KUNDE" --env-file "$ENV_FILE" "$@" up -d
ADRESSE="$(grep '^BIND=' "$ENV_FILE" | cut -d= -f2 || true)"
echo "Zwirn für $KUNDE läuft auf ${ADRESSE:-127.0.0.1}:$(grep '^PORT=' "$ENV_FILE" | cut -d= -f2). Jetzt die Adresse im Reverse-Proxy dorthin zeigen lassen."
