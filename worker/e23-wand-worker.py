#!/usr/bin/env python3
"""Reads the texts on E23's wall with a local model (Qwen via Ollama).

The wall never calls this computer. This script asks the wall for work
(POST /api/wand/worker, action "take"), has the local model read it, checks
the answer strictly and sends the reading back ("deliver"), or tells the wall
why it could not read ("fail"). launchd starts it every few minutes; see
worker/README.md. Standard library only, so the system Python is enough.

Configuration: ~/Library/Application Support/E23 Wand/config.json
(or the path in E23_WAND_CONFIG). Keep that file readable only by you: it
holds the key for the wall.
"""

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

CONFIG = os.environ.get(
    "E23_WAND_CONFIG",
    os.path.expanduser("~/Library/Application Support/E23 Wand/config.json"),
)
DEFAULTS = {
    "wand_url": "https://e23-mu.vercel.app",
    "ollama_url": "http://127.0.0.1:11434",
    # Ollama's MLX models cannot hold to a JSON schema; the GGUF ones can.
    "model": "qwen3.8:27b-q8_0",
    "think": True,
    # "free": the schema goes into the prompt and the answer is checked here.
    # "schema": Ollama holds the model to the schema while it writes; then a
    # straight quote inside a text ends the string early, so "free" is default.
    "format": "free",
    "num_ctx": 65536,
    "temperature": 0.3,
    "max_chars": 60000,
    "index_chars": 30000,
    "rounds": 5,
    # Must stay below the wall's lease of 45 minutes.
    "model_timeout": 2400,
}
KINDS = {"artikel", "gedanke", "produkt", "service", "grafik"}
REF = re.compile(r"^[na][1-9][0-9]{0,4}$")
GERMAN_QUOTE = re.compile(r'„([^"“\n\\]{0,300})"')
SVG_BAD = re.compile(
    r"<script|<foreignObject|<image|<iframe|javascript:|\son\w+\s*=", re.I
)


def log(*parts):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *parts, flush=True)


def load_config():
    with open(CONFIG, encoding="utf-8") as f:
        cfg = {**DEFAULTS, **json.load(f)}
    if not isinstance(cfg.get("key"), str) or len(cfg["key"]) < 32:
        raise SystemExit("config: key fehlt oder ist zu kurz")
    if not cfg["wand_url"].startswith(("https://", "http://127.0.0.1", "http://localhost")):
        raise SystemExit("config: wand_url muss https sein")
    return cfg


def post(url, body, headers=None, timeout=60):
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "User-Agent": "e23-wand-worker/1",
            **(headers or {}),
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")
        except ValueError:
            return e.code, {}


def wall(cfg, body, timeout=60):
    return post(
        cfg["wand_url"].rstrip("/") + "/api/wand/worker",
        body,
        {"Authorization": "Bearer " + cfg["key"]},
        timeout,
    )


def model_ready(cfg):
    """True when Ollama answers and has the model."""
    try:
        with urllib.request.urlopen(
            cfg["ollama_url"].rstrip("/") + "/api/tags", timeout=10
        ) as r:
            names = {m.get("name") for m in json.load(r).get("models", [])}
    except (OSError, ValueError):
        return False
    return cfg["model"] in names


def ask_model(cfg, work, correction=None):
    free = cfg["format"] != "schema"
    system = work["system"]
    if free:
        system += (
            "\n\nAntworte ausschließlich mit einem einzigen JSON-Objekt, ohne Text "
            "davor oder danach, genau nach diesem JSON-Schema. Anführungszeichen "
            "innerhalb von Texten maskierst du nach JSON-Regeln.\n"
            + json.dumps(work["schema"], ensure_ascii=False)
        )
    messages = [
        {"role": "system", "content": system},
        {"role": "user", "content": work["prompt"]},
    ]
    if correction:
        messages += [
            {"role": "assistant", "content": correction[0]},
            {
                "role": "user",
                "content": "Deine Antwort passt nicht zum verlangten Format: "
                + correction[1]
                + " Gib die vollständige Antwort noch einmal, nur als JSON.",
            },
        ]
    status, out = post(
        cfg["ollama_url"].rstrip("/") + "/api/chat",
        {
            "model": cfg["model"],
            "stream": False,
            "think": bool(cfg["think"]),
            **({} if free else {"format": work["schema"]}),
            "options": {
                "num_ctx": int(cfg["num_ctx"]),
                "temperature": float(cfg["temperature"]),
            },
            "messages": messages,
        },
        timeout=int(cfg["model_timeout"]),
    )
    if status != 200:
        raise RuntimeError("Ollama antwortet mit %s: %s" % (status, out.get("error", "")))
    if out.get("done_reason") == "length":
        raise RuntimeError("Antwort des Modells abgeschnitten (Kontext zu klein)")
    return out.get("message", {}).get("content", "")


class Invalid(Exception):
    pass


def _exact(obj, keys, where):
    if not isinstance(obj, dict):
        raise Invalid("%s ist kein Objekt." % where)
    if set(obj) != set(keys):
        raise Invalid("%s braucht genau die Felder %s." % (where, ", ".join(keys)))


def _str(v, where):
    if not isinstance(v, str):
        raise Invalid("%s ist kein Text." % where)
    return v.strip()


def safe_svg(svg):
    """The same check the wall applies (safeSvg in lib/wall-agent.ts)."""
    s = svg.strip()
    if re.match(r"^<svg[\s>]", s, re.I) and len(s) <= 30000 and not SVG_BAD.search(s):
        return s
    return ""


def parse_json(text):
    """json.loads, forgiving one habit of models: straight quotes inside a
    text that should have been escaped. A German quote „… closed with a
    straight " is closed the German way; any other inner quote is escaped
    where the parser stumbles over it."""
    try:
        return json.loads(text)
    except ValueError:
        text = GERMAN_QUOTE.sub("„\\1“", text)
    for _ in range(3000):
        try:
            return json.loads(text)
        except json.JSONDecodeError as e:
            if not e.msg.startswith(("Expecting ',' delimiter", "Expecting ':' delimiter")):
                raise Invalid("Das ist kein gültiges JSON (%s)." % e)
            q = text.rfind('"', 0, e.pos)
            if q <= 0 or text[q - 1] == "\\":
                raise Invalid("Das ist kein gültiges JSON (%s)." % e)
            text = text[:q] + '\\"' + text[q + 1:]
    raise Invalid("Das ist kein gültiges JSON.")


def check(raw, texts):
    """Parses and checks the model's answer. Wrong shape raises Invalid; single
    items that point nowhere or break the rules are dropped."""
    text = raw.strip()
    # A model writing freely may wrap the object in a code fence.
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.S)
    if fence:
        text = fence.group(1)
    dump = os.environ.get("E23_WAND_DUMP")
    if dump:  # for troubleshooting only: keeps the model's raw answer
        with open(dump, "a", encoding="utf-8") as f:
            f.write(raw + "\n\n=====\n\n")
    data = parse_json(text)
    _exact(data, ["texts", "links", "hints"], "Die Antwort")
    for k in ("texts", "links", "hints"):
        if not isinstance(data[k], list):
            raise Invalid("%s ist keine Liste." % k)
    fresh = {"n%d" % i for i in range(1, texts + 1)}

    out_texts, seen = [], set()
    for i, t in enumerate(data["texts"]):
        _exact(t, ["ref", "digest", "keywords"], "texts[%d]" % i)
        ref = _str(t["ref"], "texts[%d].ref" % i)
        digest = _str(t["digest"], "texts[%d].digest" % i)
        if not isinstance(t["keywords"], list):
            raise Invalid("texts[%d].keywords ist keine Liste." % i)
        words = []
        for w in t["keywords"]:
            w = _str(w, "texts[%d].keywords" % i).lower().lstrip("#")[:40]
            if w and w not in words:
                words.append(w)
        if ref not in fresh or ref in seen or not digest:
            continue
        seen.add(ref)
        out_texts.append({"ref": ref, "digest": digest[:600], "keywords": words[:8]})
    if fresh and not out_texts:
        raise Invalid("Zu keinem der neuen Texte (n1 bis n%d) steht etwas da." % texts)

    out_links, per_text = [], {}
    for i, l in enumerate(data["links"]):
        _exact(l, ["from", "to", "reason"], "links[%d]" % i)
        a = _str(l["from"], "links[%d].from" % i)
        b = _str(l["to"], "links[%d].to" % i)
        reason = _str(l["reason"], "links[%d].reason" % i)
        if not (REF.match(a) and REF.match(b)) or a == b or not reason:
            continue
        if a not in fresh and b not in fresh:
            continue
        key = a if a in fresh else b
        if per_text.get(key, 0) >= 3:
            continue
        per_text[key] = per_text.get(key, 0) + 1
        out_links.append({"from": a, "to": b, "reason": reason[:400]})

    out_hints, sketch = [], False
    for i, h in enumerate(data["hints"]):
        _exact(h, ["kind", "title", "body", "sources", "svg"], "hints[%d]" % i)
        kind = _str(h["kind"], "hints[%d].kind" % i)
        title = _str(h["title"], "hints[%d].title" % i)
        body = _str(h["body"], "hints[%d].body" % i)
        svg = _str(h["svg"], "hints[%d].svg" % i)
        if not isinstance(h["sources"], list):
            raise Invalid("hints[%d].sources ist keine Liste." % i)
        sources = []
        for s in h["sources"]:
            s = _str(s, "hints[%d].sources" % i)
            if REF.match(s) and s not in sources:
                sources.append(s)
        if kind not in KINDS or not title or not body:
            continue
        if kind == "grafik":
            svg = safe_svg(svg)
            if not svg or sketch:
                continue
            sketch = True
        else:
            svg = ""
        out_hints.append(
            {"kind": kind, "title": title[:200], "body": body[:4000], "sources": sources[:20], "svg": svg}
        )
        if len(out_hints) == 5:
            break
    return {"texts": out_texts, "links": out_links, "hints": out_hints}


def read(cfg, work):
    raw = ask_model(cfg, work)
    try:
        return check(raw, work["texts"])
    except Invalid as e:
        log("Antwort ungültig, zweiter Versuch:", e)
        return check(ask_model(cfg, work, (raw[:20000], str(e))), work["texts"])


def main():
    cfg = load_config()
    if not model_ready(cfg):
        log("Ollama oder Modell %s nicht erreichbar; nichts abgeholt." % cfg["model"])
        return 1
    for _ in range(int(cfg["rounds"])):
        status, work = wall(
            cfg,
            {"action": "take", "maxChars": int(cfg["max_chars"]), "indexChars": int(cfg["index_chars"])},
        )
        if status != 200:
            log("Wand antwortet beim Abholen mit", status, work.get("error", ""))
            return 1
        if not work.get("job"):
            return 0
        job = work["job"]
        log("Auftrag %s: %d Texte (%d warten)" % (job, work["texts"], work["waiting"]))
        started = time.time()
        try:
            reading = read(cfg, work)
        except Exception as e:  # report every failure, then stop this run
            reason = str(e) if isinstance(e, (Invalid, RuntimeError)) else type(e).__name__
            log("Lesen fehlgeschlagen:", reason)
            wall(cfg, {"action": "fail", "job": job, "reason": reason[:400]})
            return 1
        status, done = wall(cfg, {"action": "deliver", "job": job, "reading": reading}, timeout=120)
        if status != 200:
            log("Wand nimmt das Ergebnis nicht an:", status, json.dumps(done, ensure_ascii=False)[:500])
            if status == 400:
                wall(cfg, {"action": "fail", "job": job, "reason": "Die Wand hat das Ergebnis abgelehnt."})
            return 1
        log("Abgeliefert nach %ds: %s" % (time.time() - started, done.get("note", "")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
