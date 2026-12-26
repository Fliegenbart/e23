"""Keeps the Zwirn worker running and asks the app to delete expired events.

Everything comes from the environment (see compose.yml). Without LLAMA_URL and
OLLAMA_URL only the tidy-up runs; suggestions then come from the board alone.
"""
import json
import os
import subprocess
import time
import urllib.request

APP = os.environ.get("ZWIRN_APP", "http://app:3000").rstrip("/")
CONFIG = "/tmp/zwirn-worker.json"


def tidy():
    secret = os.environ.get("CRON_SECRET", "")
    if not secret:
        return
    req = urllib.request.Request(APP + "/api/treffen/aufraeumen", headers={"Authorization": "Bearer " + secret})
    try:
        urllib.request.urlopen(req, timeout=30).read()
    except OSError as e:
        print("Aufräumen nicht erreicht:", type(e).__name__, flush=True)


def main():
    ollama = os.environ.get("OLLAMA_URL", "")
    # Goes first when both are set; clearing it goes back to Ollama.
    llama = os.environ.get("LLAMA_URL", "")
    if ollama or llama:
        with open(CONFIG, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "url": APP,
                    "key": os.environ["TREFFEN_WORKER_KEY"],
                    "ollama_url": ollama,
                    "model": os.environ.get("OLLAMA_MODEL") or "qwen3.8:27b-q8_0",
                    "llama_url": llama,
                    "llama_model": os.environ.get("LLAMA_MODEL", ""),
                    "parallel": int(os.environ.get("KI_PARALLEL") or 3),
                },
                f,
            )
    last_tidy = 0.0
    worker = None
    while True:
        # It waits by itself while the Mac is off; it only ends when something is wrong.
        if (ollama or llama) and (worker is None or worker.poll() is not None):
            worker = subprocess.Popen(["python3", "-u", "/opt/worker.py"], env={**os.environ, "E23_TREFFEN_CONFIG": CONFIG})
        if time.time() - last_tidy > 3600:
            last_tidy = time.time()
            tidy()
        time.sleep(30)


if __name__ == "__main__":
    main()
