# Zwirn auf dem eigenen Server

Stand: 17. Dezember 2026.

Zwirn läuft hier als eigenes Produkt: nur die Seiten des Werkzeugs, nichts von der E23-Seite. Jeder Kunde bekommt eine eigene App, eine eigene Datenbank und eigene Schlüssel. Zwischen Kunden wird nichts geteilt außer dem Programm selbst.

## Aufbau

| Teil | Was | Wo |
| --- | --- | --- |
| `app` | Das Werkzeug (Next.js, gebaut mit `ZWIRN=1`) | Container, nur auf `127.0.0.1:<Port>` (oder `BIND`, siehe unten) |
| `db` | Postgres 17, eigenes Volume | Container, ohne Port nach außen |
| `worker` | Holt Aufträge bei der App ab, fragt Qwen auf dem Mac Studio über Tailscale, löscht stündlich Abgelaufenes | Container |
| Reverse-Proxy | HTTPS und Adresse → Port | auf dem Server (Caddy, nginx, Traefik) |

Die Antworten der Gäste verlassen den Server nur in Richtung Mac Studio, ohne Namen, über Tailscale.

## Voraussetzungen

- Docker mit Compose auf dem Server, `openssl`
- Dieses Repository auf dem Server (`git clone`), z. B. unter `/opt/zwirn/src`
- Tailscale auf dem Server und auf dem Mac Studio
- Auf dem Mac Studio muss Ollama im Tailnet erreichbar sein. Standard ist nur `127.0.0.1`, und das bleibt so; Tailscale reicht einen eigenen Port dorthin durch:
  `tailscale serve --bg --tcp 11435 tcp://127.0.0.1:11434` (rückgängig: `tailscale serve --tcp=11435 off`). `OLLAMA_HOST 0.0.0.0` würde Ollama ohne Passwort auch im WLAN öffnen. Port 11435, weil 11434 im Tailnet schon von einem anderen Dienst belegt sein kann (`tailscale serve status`).
- Ollama hat kein Passwort: In den Tailscale-ACLs Port 11435 nur für den Server freigeben.
- Prüfen vom Server aus: `curl http://<Tailscale-Adresse des Mac>:11435/api/tags` zeigt das Modell.

## Einen Kunden anlegen

```sh
cd /opt/zwirn/src
sh deploy/zwirn/neu.sh e23 3101 http://<Tailscale-Adresse des Mac>:11435
```

Das Skript baut die Images, legt `/opt/zwirn/e23/.env` mit frisch gewürfelten Schlüsseln an (nur für root lesbar) und startet die drei Container als Projekt `zwirn-e23`. Das Passwort für die Gastgeber steht in dieser Datei unter `SITE_PASSWORD`.

Weitere Kunden: anderer Name, anderer Port (`aeb 3102`). Ohne dritte Angabe läuft der Kunde ohne Modell; Gäste bekommen dann Fragen aus der festen Liste.

Meldet Docker `all predefined address pools have been fully subnetted`, sind auf dem Server alle Netzbereiche vergeben. Dann den Aufruf mit `SUBNET=10.231.1.0/28` davor wiederholen; `neu.sh` trägt den Bereich in die `.env` ein, solange dort keiner steht. Je Kunde ein anderer freier Bereich (`10.231.2.0/28`, …). Welche belegt sind, zeigt `docker network inspect $(docker network ls -q) --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}{{.Name}}'`.

## Adresse und HTTPS

Beispiel Caddy (`/etc/caddy/Caddyfile`), ein Block je Kunde:

```
zwirn.labpulse.de {
	reverse_proxy 127.0.0.1:3101
}
aeb.zwirn.labpulse.de {
	reverse_proxy 127.0.0.1:3102
}
```

Für nginx liegt eine Vorlage in `nginx-beispiel.conf`. Sie schreibt kein Zugriffsprotokoll, weil die persönlichen Links der Gäste (`/g/…`) im Pfad stehen.

Läuft der Proxy selbst in einem Container, erreicht er `127.0.0.1` des Servers nicht. Dann den Kunden beim ersten Mal mit `BIND=172.17.0.1 sh deploy/zwirn/neu.sh …` anlegen (Adresse von `docker0`, von außen nicht erreichbar) und den Proxy auf `172.17.0.1:<Port>` zeigen lassen. Bei einem bestehenden Kunden `BIND=172.17.0.1` in die `.env` eintragen und `neu.sh` noch einmal starten.

Für jede Adresse braucht es einen DNS-Eintrag auf den Server. Der Proxy muss den `Host`-Kopf unverändert durchreichen (Caddy tut das; bei nginx `proxy_set_header Host $host;`), sonst lehnt die App Anmeldungen ab.

## Betrieb

```sh
# Stand und Protokolle
docker compose -p zwirn-e23 ps
docker compose -p zwirn-e23 logs -f worker

# Neue Version einspielen (Daten und Schlüssel bleiben)
cd /opt/zwirn/src && git pull && sh deploy/zwirn/neu.sh e23 3101

# Sicherung der Datenbank eines Kunden
docker compose -p zwirn-e23 exec -T db pg_dump -U zwirn zwirn | gzip > /opt/zwirn/e23/sicherung-$(date +%F).sql.gz

# Einen Kunden vollständig löschen, samt Datenbank
docker compose -p zwirn-e23 down -v && rm -r /opt/zwirn/e23
```

Sicherungen enthalten Gästedaten. Veranstaltungen löschen sich 24 Stunden nach Ende selbst; eine ältere Sicherung hebt das auf. Also Sicherungen kurz halten oder ganz weglassen und das im Vertrag so sagen.

## Wenn der Mac Studio aus ist

Nichts geht kaputt. Aufträge bleiben liegen, der Abholer meldet es einmal im Protokoll und versucht es jede Minute neu. Bis dahin bekommen Gäste Fragen aus der festen Liste, und in der Werkstatt steht, wie viele Fragebögen noch warten.

## Qwen 4 statt Qwen 3.8

Warum und wie viel besser: `docs/treffen-ki.md`, Abschnitt „Welches Modell“.

1. Auf dem Mac Studio den Dienst einrichten: `worker/README.md`, Abschnitt „Qwen 4 für Zwirn“.
2. Ihn im Tailnet erreichbar machen, wie bei Ollama auf einem eigenen Port:
   `tailscale serve --bg --tcp 11438 tcp://127.0.0.1:11437` (rückgängig: `tailscale serve --tcp=11438 off`). Er hat kein Passwort, also in den Tailscale-ACLs nur für den Server freigeben.
3. Vom Server aus prüfen: `curl http://<Tailscale-Adresse des Mac>:11438/v1/models` nennt `zwirn-qwen4-v1`.
4. In der `.env` des Kunden `LLAMA_URL=http://<Tailscale-Adresse des Mac>:11438` eintragen und `neu.sh` noch einmal starten. Bei einem neuen Kunden `LLAMA_URL=…` vor den ersten Aufruf setzen.

`LLAMA_URL` geht vor `OLLAMA_URL`. Zurück zu Qwen 3.8: den Wert leeren und `neu.sh` noch einmal starten. Schon gelesene Profile bleiben, bis die Gastgeber neu lesen lassen. Ist Qwen 4 nicht erreichbar, bleiben die Aufträge liegen; auf Qwen 3.8 weicht der Abholer nicht von selbst aus.

## KI-Dienst (Claude) statt eigenem Rechner

Je Veranstaltung wählbar: Claude liest alle Fragebögen ohne Namen, schlägt Begegnungen vor und schreibt die Fragen (`docs/treffen-ki.md`, Abschnitt „Der Weg über den KI-Dienst“). Der Mac Studio wird dafür nicht gebraucht.

1. In der Anthropic-Konsole einen Schlüssel für diesen Kunden anlegen.
2. In der `.env` des Kunden `ANTHROPIC_API_KEY=…` eintragen (die Datei ist nur für root lesbar; den Schlüssel nirgends sonst ablegen) und `neu.sh` noch einmal starten.

Ohne Schlüssel lässt sich die Betriebsart wählen, aber „Begegnungen vorschlagen“ meldet, dass er fehlt. Vor dem ersten Einsatz mit echten Gästen: Vertrag zur Auftragsverarbeitung mit Anthropic und die Hinweise für Gäste prüfen (`docs/treffen-datenschutz.md`).

## Was dieses Paket nicht enthält

- Die Check-in-Station mit Foto. Sie hängt an der Fotobox der E23-Seite und ist im Produkt ausgeblendet.
- Eine Verwaltung über alle Kunden. Jeder Kunde ist ein eigener Stapel; die Übersicht ist `docker compose ls`.

## Geprüft und nicht geprüft

Geprüft am 17.12.2026 auf einem echten Server (nginx im Container, Modell `qwen3.8:27b-q8_0` über Tailscale): beide Images, `neu.sh`, Anmeldung über HTTPS, Anlegen, Gäste, zwei Fragebögen über die persönlichen Links, Lesen, Verbindung bilden, Fragen. Keine Antwort des Modells wurde abgelehnt.

Zuvor ohne Container gegen Postgres 16 mit einem Platzhalter-Modell geprüft: Scan, Streichen, automatisches Löschen; fremde Seiten der E23-Seite antworten mit 404.

Nicht geprüft: Scan und automatisches Löschen auf dem Server, eine größere Gästezahl, ein zweiter Kunde, das Zurückspielen einer Sicherung.
