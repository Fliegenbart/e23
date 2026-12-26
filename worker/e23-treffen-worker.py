#!/usr/bin/env python3
"""Lets a language model on this computer work for Zwirn.

Asks the site for work every other second, puts the form it gets to the local
model and hands back what the model wrote. The site decides everything else
and checks every answer; this script only carries text back and forth.
Answers of guests pass through here without names and are not written to disk
or to the log.

Any model will do that can fill in a short JSON form in German. Two kinds of
server are understood: everything that speaks the OpenAI chat format
(llama.cpp, vLLM, LM Studio), and Ollama. Uses only the Python that ships
with macOS.
"""
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request

CONFIG = os.environ.get("E23_TREFFEN_CONFIG") or os.path.expanduser("~/Library/Application Support/E23 Treffen/config.json")
DEFAULTS = {
    "url": "https://zwirn.labpulse.de",
    "key": "",
    # One of the two. llama_url goes first when both are set.
    "llama_url": "",
    # Empty: whatever model the server at llama_url offers.
    "llama_model": "",
    "ollama_url": "",
    "model": "qwen3.8:27b-q8_0",
    # How many forms at once. One more line is kept free for guests who are waiting.
    "parallel": 3,
    # Thought helps with writing questions, not with comparing; the site says for which work. "off" where the model cannot.
    "effort": "low",
    "num_ctx": 32768,
    "temperature": 0.3,
    "model_timeout": 600,
    "pause": 2,
    # 0: keep running. Otherwise stop fetching after this long, for a scheduler that starts it again.
    "max_minutes": 0,
}
say = threading.Lock()


def log(*parts):
    with say:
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
    if not cfg["llama_url"] and not cfg["ollama_url"]:
        cfg["ollama_url"] = "http://127.0.0.1:11434"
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


def get(url):
    with urllib.request.urlopen(url, timeout=10) as res:
        return json.loads(res.read().decode("utf-8"))


def site(cfg, body):
    return post(cfg["url"].rstrip("/") + "/api/treffen/worker", body, {"Authorization": "Bearer " + cfg["key"]})


def model_ready(cfg):
    """The model's name when it can be asked, else "". Asking for the list does not wake a server that unloaded the model while idle."""
    try:
        if cfg["llama_url"]:
            names, wanted = [m.get("id") for m in get(cfg["llama_url"].rstrip("/") + "/v1/models").get("data", [])], cfg["llama_model"]
        else:
            names, wanted = [m.get("name") for m in get(cfg["ollama_url"].rstrip("/") + "/api/tags").get("models", [])], cfg["model"]
    except (OSError, ValueError):
        return ""
    return wanted if wanted in names else names[0] if names and not wanted else ""


def adapters(cfg):
    """Adapters trained for the earlier version may still be loaded in llama.cpp; they are switched off per request."""
    try:
        return [{"id": a["id"], "scale": 0} for a in get(cfg["llama_url"].rstrip("/") + "/lora-adapters")]
    except (OSError, ValueError, KeyError, TypeError):
        return []


def ask_model(cfg, task, correction=None):
    messages = [{"role": "system", "content": task["system"]}, {"role": "user", "content": task["user"]}]
    if correction:
        previous, problem = correction
        messages += [{"role": "assistant", "content": previous}, {"role": "user", "content": "Das konnte nicht verwendet werden: %s Antworte noch einmal in der verlangten Form." % problem}]
    think = bool(task.get("denken")) and cfg["effort"] != "off"
    if not cfg["llama_url"]:
        options = {"num_ctx": int(cfg["num_ctx"]), "temperature": float(cfg["temperature"])}
        status, out = post(cfg["ollama_url"].rstrip("/") + "/api/chat", {"model": cfg["name"], "stream": False, "think": think, "options": options, "messages": messages}, timeout=int(cfg["model_timeout"]))
        if status != 200:
            raise RuntimeError("Ollama antwortet mit %s" % status)
        if out.get("done_reason") == "length":
            raise RuntimeError("Antwort des Modells abgeschnitten (Kontext zu klein)")
        return out.get("message", {}).get("content", "")
    body = {
        "model": cfg["name"],
        "messages": messages,
        "temperature": float(cfg["temperature"]),
        "max_tokens": 8000 if think else 1500,
        # Both are needed: one alone is refused as contradictory.
        "chat_template_kwargs": {"reasoning_effort": cfg["effort"] if think else "off", "enable_thinking": think},
    }
    if cfg["adapters"]:
        body["lora"] = cfg["adapters"]
    status, out = post(cfg["llama_url"].rstrip("/") + "/v1/chat/completions", body, timeout=int(cfg["model_timeout"]))
    if status != 200:
        raise RuntimeError("Das Modell antwortet mit %s" % status)
    choice = (out.get("choices") or [{}])[0]
    if choice.get("finish_reason") == "length":
        raise RuntimeError("Antwort des Modells abgeschnitten")
    return choice.get("message", {}).get("content") or ""


def without_reasoning(task, text):
    """For the side-by-side look the model first notes its reasoning, which may quote what a guest did not release. Only the numbers leave this computer."""
    if task.get("kind") != "probe":
        return text
    text = text.rsplit("</think>", 1)[-1]
    start, end = text.find("{"), text.rfind("}")
    try:
        found = json.loads(text[start:end + 1])
        return json.dumps({k: v for k, v in found.items() if str(v).strip().isdigit()})
    except (ValueError, AttributeError):
        return "{}"


def hand_in(cfg, body):
    """Hands something in; a site that restarts or a short gap in the network must not cost finished work."""
    for pause in (2, 5, 10, 20, 40, 0):
        try:
            status, out = site(cfg, body)
        except OSError:
            status, out = 0, {}
        if status and status < 500 or not pause:
            return status, out
        time.sleep(pause)


def work(cfg, task):
    """True when the site accepted an answer."""
    text = ask_model(cfg, task)
    for attempt in (1, 2):
        status, out = hand_in(cfg, {"action": "deliver", "job": task["job"], "text": without_reasoning(task, text)[:20000]})
        # 404: asked for anew in between, or a guest who did not want to wait any longer.
        if status in (200, 404):
            return True
        if status != 422 or attempt == 2:
            return False
        text = ask_model(cfg, task, (text[:4000], out.get("error", "")))
    return False


def line(cfg, stop, live):
    """One line of work. `live`: only questions for guests who are waiting."""
    while not stop.is_set():
        try:
            status, task = site(cfg, {"action": "take", "live": live})
        except OSError:
            status, task = 0, {}
        if status != 200:
            log("Seite nicht erreichbar" if not status else "Seite antwortet beim Abholen mit %s %s" % (status, task.get("error", "")))
            stop.wait(30)
            continue
        if not task.get("job"):
            stop.wait(0.7 if live else float(cfg["pause"]))
            continue
        began = time.time()
        try:
            ok = work(cfg, task)
        except Exception as e:  # never let one task stop the line without telling the site
            log("Fehlgeschlagen:", str(e) if isinstance(e, RuntimeError) else type(e).__name__)
            ok = False
        if not ok:
            hand_in(cfg, {"action": "fail", "job": task["job"]})
        log("%s %s nach %.1fs (%d warten)" % (task.get("kind", "?"), "erledigt" if ok else "gescheitert", time.time() - began, task.get("waiting", 0)))


def main():
    cfg = load_config()
    until = time.time() + float(cfg["max_minutes"]) * 60 if cfg["max_minutes"] else None
    was = None
    while not until or time.time() < until:
        ready = model_ready(cfg)
        if ready != was:
            log("Modell bereit: %s" % ready if ready else "Das Modell ist nicht erreichbar; es wird nichts abgeholt.")
            was = ready
        if not ready:
            if until:
                return 1
            time.sleep(20)
            continue
        cfg["name"] = ready
        cfg["adapters"] = adapters(cfg) if cfg["llama_url"] else []
        stop = threading.Event()
        lines = [threading.Thread(target=line, args=(cfg, stop, i == 0), daemon=True) for i in range(1 + max(1, int(cfg["parallel"])))]
        for t in lines:
            t.start()
        # While the model is away nothing may be fetched, or the site would believe someone is there.
        while model_ready(cfg) and (not until or time.time() < until):
            time.sleep(20)
        stop.set()
        for t in lines:
            t.join(timeout=60)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
