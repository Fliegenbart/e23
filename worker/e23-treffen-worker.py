#!/usr/bin/env python3
"""Reads the questionnaires of E23 events on this computer.

Fetches one task after another from the site, lets the local model (Ollama)
answer it and hands the answer back. A task is either "note what this
guest loves, looks for and can do" or "write questions for this pair". The site
decides everything else and checks every answer; this script only carries
text back and forth. Answers of guests pass through here without names and
are not written to disk or to the log.

Uses only the Python that ships with macOS. Set up with install-treffen.sh.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

CONFIG = os.environ.get("E23_TREFFEN_CONFIG") or os.path.expanduser("~/Library/Application Support/E23 Treffen/config.json")
DEFAULTS = {
    "url": "https://e23-mu.vercel.app",
    "key": "",
    "ollama_url": "http://127.0.0.1:11434",
    "model": "qwen3.8:27b-q8_0",
    "think": True,
    "num_ctx": 32768,
    "temperature": 0.4,
    "model_timeout": 900,
    # Stop fetching after this long; launchd starts the next run.
    "max_minutes": 55,
}


def log(*parts):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *parts, flush=True)


def load_config():
    cfg = dict(DEFAULTS)
    try:
        with open(CONFIG, encoding="utf-8") as f:
            cfg.update(json.load(f))
    except FileNotFoundError:
        sys.exit("Keine Konfiguration unter %s. Erst worker/install-treffen.sh ausführen." % CONFIG)
    if len(cfg["key"]) < 32:
        sys.exit("In %s fehlt der Schlüssel." % CONFIG)
    return cfg


def post(url, body, headers=None, timeout=60):
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")
        except ValueError:
            return e.code, {}


def site(cfg, body):
    return post(cfg["url"].rstrip("/") + "/api/treffen/worker", body, {"Authorization": "Bearer " + cfg["key"]})


def model_ready(cfg):
    try:
        with urllib.request.urlopen(cfg["ollama_url"].rstrip("/") + "/api/tags", timeout=10) as res:
            names = [m.get("name", "") for m in json.loads(res.read().decode("utf-8")).get("models", [])]
    except (OSError, ValueError):
        return False
    return cfg["model"] in names


def ask_model(cfg, task, correction=None):
    messages = [{"role": "system", "content": task["system"]}, {"role": "user", "content": task["user"]}]
    if correction:
        previous, problem = correction
        messages += [
            {"role": "assistant", "content": previous},
            {"role": "user", "content": "Das konnte nicht verwendet werden: %s Antworte noch einmal, nur mit dem JSON." % problem},
        ]
    status, out = post(
        cfg["ollama_url"].rstrip("/") + "/api/chat",
        {
            "model": cfg["model"],
            "stream": False,
            "think": bool(cfg["think"]),
            "options": {"num_ctx": int(cfg["num_ctx"]), "temperature": float(cfg["temperature"])},
            "messages": messages,
        },
        timeout=int(cfg["model_timeout"]),
    )
    if status != 200:
        raise RuntimeError("Ollama antwortet mit %s: %s" % (status, out.get("error", "")))
    if out.get("done_reason") == "length":
        raise RuntimeError("Antwort des Modells abgeschnitten (Kontext zu klein)")
    return out.get("message", {}).get("content", "")


def work(cfg, task):
    """True when the site accepted an answer."""
    text = ask_model(cfg, task)
    for attempt in (1, 2):
        status, out = site(cfg, {"action": "deliver", "job": task["job"], "text": text[:20000]})
        if status == 200:
            return True
        if status != 422 or attempt == 2:
            log("Nicht angenommen:", status, out.get("error", ""))
            return False
        log("Antwort ungültig, zweiter Versuch:", out.get("error", ""))
        text = ask_model(cfg, task, (text[:8000], out.get("error", "")))
    return False


def main():
    cfg = load_config()
    if not model_ready(cfg):
        log("Ollama oder Modell %s nicht erreichbar; nichts abgeholt." % cfg["model"])
        return 1
    started = time.time()
    done = 0
    while time.time() - started < float(cfg["max_minutes"]) * 60:
        status, task = site(cfg, {"action": "take"})
        if status != 200:
            log("Seite antwortet beim Abholen mit", status, task.get("error", ""))
            return 1
        if not task.get("job"):
            break
        began = time.time()
        try:
            ok = work(cfg, task)
        except Exception as e:  # never let one task stop the run without telling the site
            log("Fehlgeschlagen:", str(e) if isinstance(e, RuntimeError) else type(e).__name__)
            ok = False
        if not ok:
            site(cfg, {"action": "fail", "job": task["job"]})
        done += 1
        log("%s %s nach %ds (%d warten)" % (task.get("kind", "?"), "erledigt" if ok else "gescheitert", time.time() - began, task.get("waiting", 0)))
    if done:
        log("Lauf beendet: %d Aufträge." % done)
    return 0


if __name__ == "__main__":
    sys.exit(main())
