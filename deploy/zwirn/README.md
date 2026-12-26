# Zwirn auf dem eigenen Server

Stand: 26. Dezember 2026.

Zwirn läuft hier als eigenes Produkt: nur die Seiten des Werkzeugs, nichts von der E23-Seite. Jeder Kunde bekommt eine eigene App, eine eigene Datenbank und eigene Schlüssel. Zwischen Kunden wird nichts geteilt außer dem Programm selbst.

## Aufbau

| Teil | Was | Wo |
| --- | --- | --- |
| `app` | Das Werkzeug (Next.js, gebaut mit `ZWIRN=1`) | Container, nur auf `127.0.0.1:<Port>` (oder `BIND`, siehe unten) |
| `db` | Postgres 17, eigenes Volume | Container, ohne Port nach außen |
| `worker` | Löscht stündlich Abgelaufenes. Holt außerdem Aufträge ab, wenn er selbst ein Modell erreicht (siehe „Das Modell“) | Container |
| Abholer und Modell | Der Abholer holt Aufträge über HTTPS bei der App ab und legt sie dem Modell auf demselben Rechner vor | Mac Studio, zwei Dienste von launchd |
| Reverse-Proxy | HTTPS und Adresse → Port | auf dem Server (Caddy, nginx, Traefik) |

Die Angaben der Gäste verlassen den Server nur in Richtung Mac Studio, ohne Namen, über HTTPS. Der Mac fragt nach; von außen erreichbar ist er dafür nicht. Einen Weg zu einem KI-Dienst gibt es im Programm nicht.

## Voraussetzungen

- Docker mit Compose auf dem Server, `openssl`
- Dieses Repository auf dem Server (`git clone`), z. B. unter `/opt/zwirn/src`
- Für die KI ein eigener Rechner, der den Server über HTTPS erreicht (siehe „Das Modell“). Ohne ihn geht es auch.

## Einen Kunden anlegen

```sh
cd /opt/zwirn/src
sh deploy/zwirn/neu.sh e23 3101
```

Das Skript baut die Images, legt `/opt/zwirn/e23/.env` mit frisch gewürfelten Schlüsseln an (nur für root lesbar) und startet die drei Container als Projekt `zwirn-e23`. Das Passwort für die Gastgeber steht in dieser Datei unter `SITE_PASSWORD`.

Weitere Kunden: anderer Name, anderer Port (`aeb 3102`). Solange kein Rechner mit Modell Aufträge abholt, läuft der Kunde ohne; Begegnungen entstehen dann aus den angetippten Themen, Fragen kommen aus dem geschriebenen Vorrat.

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

Nichts geht kaputt. Eine begonnene Suche läuft weiter, sobald er wieder da ist. Die Gastgeber sehen auf ihrer Seite, dass er fehlt, und können sofort aus den angetippten Themen auswählen lassen. Beim Scannen bekommen Gäste die vorbereitete Frage oder eine aus dem Vorrat.

## Das Modell

Gemessen und empfohlen ist Qwen 4 über llama.cpp (`docs/treffen-ki.md`).

1. Auf dem Mac Studio den Dienst mit dem Modell einrichten: `worker/README.md`, Abschnitt „Qwen 4 für Zwirn“.
2. Dort die Konfiguration des Abholers anlegen, **bevor** `install-treffen.sh` läuft: `~/Library/Application Support/E23 Treffen/config.json` (nur für den eigenen Benutzer lesbar, `chmod 600`) mit
   `url` (Adresse des Kunden, etwa `https://zwirn.labpulse.de`), `key` (`TREFFEN_WORKER_KEY` aus der `.env` des Kunden) und `llama_url` (`http://127.0.0.1:11437`). Fehlt die Datei, legt das Skript selbst eine an und übernimmt dabei Adresse und Schlüssel des Wand-Lesers, falls es ihn auf dem Rechner gibt. Der Abholer fragt dann bei der falschen Seite nach.
3. `sh worker/install-treffen.sh`. Auf der Seite der Gastgeber steht danach unter „Begegnungen“, dass der Rechner da ist.

Ein Abholer bedient eine Adresse. Für einen zweiten Kunden braucht es einen zweiten mit eigener Konfiguration; das Skript richtet bisher nur einen ein.

Der Container `worker` läuft weiter, weil er das Löschen anstößt. Ohne erreichbares Modell steht in seinem Protokoll „Das Modell ist nicht erreichbar“; das ist dann richtig so.

Der andere Weg: Steht das Modell in einem Netz, das der Server selbst erreicht, kann der Container die Aufträge übernehmen. Dann in der `.env` des Kunden `LLAMA_URL` (oder `OLLAMA_URL`) eintragen und `neu.sh` noch einmal starten; bei einem neuen Kunden `LLAMA_URL=…` vor den ersten Aufruf setzen. Solche Dienste haben kein Passwort, also den Zugang im Netz auf den Server beschränken. `LLAMA_URL` geht vor `OLLAMA_URL`. `LLAMA_MODEL` kann leer bleiben; gefragt wird dann das Modell, das der Dienst anbietet. Steht dort noch ein alter Name, den der Dienst nicht mehr führt, wird nichts abgeholt: leeren. `KI_PARALLEL` sagt, wie viele Aufträge gleichzeitig laufen (voreingestellt 3).

## Was dieses Paket nicht enthält

- Die Check-in-Station mit Foto. Sie hängt an der Fotobox der E23-Seite und ist im Produkt ausgeblendet.
- Eine Verwaltung über alle Kunden. Jeder Kunde ist ein eigener Stapel; die Übersicht ist `docker compose ls`.

## Geprüft und nicht geprüft

Auf dem echten Server liefen am 17. und 18.12.2026 frühere Fassungen: Images, `neu.sh`, Anmeldung über HTTPS, Gäste, Antworten, Vorschläge, Fragen.

Die Fassung vom 26.12.2026 ist auf einem Mac geprüft: Produktbau, Postgres 16, Abholer, Qwen 4 auf dem Mac Studio, ein ganzer Abend mit 24 erfundenen Gästen. Auf dem Server ist sie eingespielt, die Container laufen, und der Abholer auf dem Mac Studio meldet sich dort. Eine ganze Suche über den Server ist noch nicht geprüft. Nicht geprüft sind außerdem eine große Gästezahl, ein zweiter Kunde und das Zurückspielen einer Sicherung.
