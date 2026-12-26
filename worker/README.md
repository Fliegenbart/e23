# Die KI der Wand auf dem Mac Studio

Das Skript `e23-wand-worker.py` lässt die Texte der Wand von einem lokalen
Qwen-Modell (Ollama) lesen. Die Wand ruft den Mac nie auf. Der Mac fragt alle
zehn Minuten selbst nach, deshalb muss er von außen nicht erreichbar sein.

## Einrichten

1. Ollama läuft, und das Modell ist geladen: `ollama pull qwen3.8:27b-q8_0`.
   Die MLX-Varianten können sich nicht an ein JSON-Schema halten. Das Skript
   braucht das zwar nicht unbedingt, die GGUF-Variante (`-q8_0`) ist aber
   erprobt.
2. `sh worker/install.sh` ausführen. Das Skript kopiert sich nach
   `~/Library/Application Support/E23 Wand/`, legt dort einmalig eine
   `config.json` mit einem neuen Schlüssel an und meldet sich bei launchd an
   (`de.e23.wand-worker`).
3. Den Schlüssel bei Vercel als `WALL_WORKER_KEY` (Production) eintragen und
   neu deployen. Den passenden Befehl, der den Schlüssel in die Zwischenablage
   legt, gibt `install.sh` aus.

## Konfiguration (`config.json`)

| Feld | Standard | Bedeutung |
| --- | --- | --- |
| `wand_url` | `https://e23-mu.vercel.app` | Adresse der Wand |
| `key` | – | Schlüssel, gleich `WALL_WORKER_KEY` bei Vercel |
| `ollama_url` | `http://127.0.0.1:11434` | Ollama auf diesem Mac |
| `model` | `qwen3.8:27b-q8_0` | Modellname wie in `ollama list` |
| `think` | `true` | Das Modell denkt vor der Antwort nach (langsamer, besser) |
| `format` | `free` | `free`: Schema im Prompt, Antwort wird hier geprüft. `schema`: Ollama erzwingt das Schema; dabei brechen Texte an geraden Anführungszeichen ab. |
| `num_ctx` | `65536` | Kontextlänge |
| `max_chars` / `index_chars` | `60000` / `30000` | Wie viel Text und Verzeichnis ein Durchgang höchstens holt |
| `rounds` | `5` | Durchgänge pro Start, solange Arbeit wartet |

Der Abstand zwischen zwei Starts steht in der launchd-Datei. Ändern lässt er
sich mit `E23_WAND_INTERVAL=300 sh worker/install.sh`.

## Was es tut

Pro Durchgang holt das Skript einen Auftrag, schickt ihn an Ollama, prüft die
Antwort streng (Form, Kürzel, Längen, höchstens fünf Hinweise, SVG nach
derselben Regel wie die Wand) und schickt das Ergebnis zurück. Ist die Antwort
unbrauchbar, fragt es das Modell ein zweites Mal. Scheitert auch das, meldet es
der Wand den Grund, und die Arbeit wird wieder frei. Die Texte selbst speichert
das Skript nicht, und es schreibt sie auch nicht ins Protokoll.

Protokoll: `~/Library/Logs/e23-wand-worker.log`. Sofort starten:
`launchctl kickstart gui/$(id -u)/de.e23.wand-worker`. Abschalten:
`launchctl bootout gui/$(id -u)/de.e23.wand-worker`.

## Zwirn: Suchen und Fragen schreiben

`e23-treffen-worker.py` lässt ein Sprachmodell auf diesem Rechner für Zwirn
arbeiten. Es holt Auftrag um Auftrag ab, legt ihn dem Modell vor und gibt die
Antwort zurück. Was das Modell gefragt wird und was mit der Antwort geschieht,
entscheidet die Seite (`docs/treffen-ki.md`). Angaben von Gästen kommen ohne
Namen an und werden hier weder gespeichert noch protokolliert.

Welches Modell das ist, ist gleichgültig, solange es ein kurzes JSON-Formular
auf Deutsch ausfüllen kann. Unterstützt werden jeder Dienst im
Chat-Format von OpenAI (llama.cpp, vLLM, LM Studio) und Ollama.

1. `sh worker/install-treffen.sh` ausführen. Läuft der Leser der Wand schon,
   übernimmt das Skript dessen Schlüssel und Modell. Sonst legt es einen neuen
   Schlüssel an, der auf der Seite als `TREFFEN_WORKER_KEY` einzutragen ist.
2. In der Veranstaltung „Begegnungen finden“ klicken. Der Abholer läuft
   ständig und fragt alle zwei Sekunden nach.

Für Zwirn auf dem eigenen Server zuerst die `config.json` anlegen, dann das
Skript starten, sonst übernimmt es Adresse und Schlüssel der Wand
(`deploy/zwirn/README.md`, Abschnitt „Das Modell“).

Konfiguration in `~/Library/Application Support/E23 Treffen/config.json`:

| Feld | Standard | Bedeutung |
| --- | --- | --- |
| `url`, `key` | – | Adresse der Seite und Schlüssel |
| `llama_url` | leer | Dienst im Chat-Format von OpenAI; geht vor Ollama |
| `llama_model` | leer | leer heißt: das Modell, das der Dienst anbietet |
| `ollama_url`, `model` | `http://127.0.0.1:11434`, `qwen3.8:27b-q8_0` | Ollama |
| `parallel` | `3` | Aufträge gleichzeitig; eine weitere Leitung bleibt für wartende Gäste frei |
| `effort` | `low` | wie gründlich das Modell beim Schreiben nachdenkt; `off`, wenn es das nicht kann |

Protokoll: `~/Library/Logs/e23-treffen-worker.log`. Neu starten:
`launchctl kickstart -k gui/$(id -u)/de.e23.treffen-worker`.

### Qwen 4 für Zwirn

Gemessen und empfohlen ist Qwen4-35B-A3B in Q8_0 über llama.cpp, ohne Adapter:

```sh
sh worker/install-qwen4.sh <llama-server> <modell.gguf>
```

Bei mehreren Teilen den ersten angeben. Der Dienst hört nur auf
`127.0.0.1:11437` (anderer Port: `ZWIRN_QWEN4_PORT=…` davor), bearbeitet vier
Anfragen gleichzeitig, belegt dabei rund 50 GB Speicher und entlädt das Modell
nach 15 Minuten ohne Auftrag. Danach `"llama_url": "http://127.0.0.1:11437"`
in die `config.json` eintragen oder die Adresse in die `.env` des Servers.

Ein früher eingerichteter Dienst mit dem Adapter `zwirn-lora-v1` funktioniert
weiter: Der Abholer schaltet den Adapter je Anfrage ab. Er bearbeitet aber nur
eine Anfrage zur Zeit, die Suche dauert entsprechend länger. Das Skript noch
einmal auszuführen stellt um.

Protokoll: `~/Library/Logs/de.e23.zwirn-qwen4.log`, ohne Angaben der Gäste.
Abschalten: `launchctl bootout gui/$(id -u)/de.e23.zwirn-qwen4` und
`~/Library/LaunchAgents/de.e23.zwirn-qwen4.plist` löschen, sonst startet er
nach der nächsten Anmeldung wieder.
