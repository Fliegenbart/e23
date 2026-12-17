#!/usr/bin/env python3
"""Reads the questionnaires of E23 events on this computer.

Fetches one task after another from the site, lets the local model answer it
(Ollama, or llama.cpp with the trained Qwen 4) and hands the answer back. A task is either "note what this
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
    # Set to use llama.cpp instead of Ollama: the server install-qwen4.sh sets up.
    # It reads with the adapter trained for Zwirn and writes questions without it.
    "llama_url": "",
    "llama_model": "zwirn-qwen4-v1",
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


def model_name(cfg):
    return cfg["llama_model"] if cfg["llama_url"] else cfg["model"]


def model_ready(cfg):
    # For llama.cpp the name stands for base model plus adapter (see install-qwen4.sh). Asking
    # for the list does not wake a server that unloaded the model while idle.
    url, key, name = (cfg["llama_url"], "data", "id") if cfg["llama_url"] else (cfg["ollama_url"], "models", "name")
    try:
        with urllib.request.urlopen(url.rstrip("/") + ("/v1/models" if cfg["llama_url"] else "/api/tags"), timeout=10) as res:
            names = [m.get(name, "") for m in json.loads(res.read().decode("utf-8")).get(key, [])]
    except (OSError, ValueError):
        return False
    return model_name(cfg) in names


def ask_model(cfg, task, correction=None):
    messages = [{"role": "system", "content": task["system"]}, {"role": "user", "content": task["user"]}]
    if correction:
        previous, problem = correction
        messages += [
            {"role": "assistant", "content": previous},
            {"role": "user", "content": "Das konnte nicht verwendet werden: %s Antworte noch einmal, nur mit dem JSON." % problem},
        ]
    if cfg["llama_url"]:
        return ask_llama(cfg, task.get("kind") == "profil", messages)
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


def ask_llama(cfg, reading, messages):
    """Reading: trained adapter, no thinking. Questions: plain model, thinking. Measured in docs/treffen-ki.md."""
    status, out = post(
        cfg["llama_url"].rstrip("/") + "/v1/chat/completions",
        {
            "model": cfg["llama_model"],
            "messages": messages,
            "temperature": float(cfg["temperature"]),
            "max_tokens": 12000,
            "lora": [{"id": 0, "scale": 1 if reading else 0}],
            # Both are needed: one alone is refused as contradictory.
            "chat_template_kwargs": {"reasoning_effort": "off", "enable_thinking": False} if reading else {},
        },
        timeout=int(cfg["model_timeout"]),
    )
    if status != 200:
        error = out.get("error", "")
        raise RuntimeError("llama.cpp antwortet mit %s: %s" % (status, error.get("message", "") if isinstance(error, dict) else error))
    choice = (out.get("choices") or [{}])[0]
    if choice.get("finish_reason") == "length":
        raise RuntimeError("Antwort des Modells abgeschnitten (Kontext zu klein)")
    return choice.get("message", {}).get("content") or ""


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
        log("Modell %s nicht erreichbar; nichts abgeholt." % model_name(cfg))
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
