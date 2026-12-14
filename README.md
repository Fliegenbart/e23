# E23 — Mehr möglich. Miteinander.

Password-protected editorial microsite for the E23 manifesto. Next.js App Router, React, TypeScript. Manifesto content (including the approved updated closing headline) is in `lib/manifest.json`; rendered only on the server after authentication.

## Local development

```sh
npm ci
cp .env.example .env.local
# Set SITE_PASSWORD and a random SESSION_SECRET (at least 32 characters).
npm run dev
```

## Verification

```sh
npm run build
npm run typecheck
npm run start -- --port 3001
# In another terminal:
node --test tests/access.test.mjs
```

Access tests use `.env.local`, and test anonymous HTML/RSC, rejected passwords, cross-origin requests, cookie flags, forged sessions, logout, and absence of manifesto text in browser JavaScript. `TEST_BASE_URL` can select a different local test server.

## Deployment

Vercel project `e23`, team `davids-projects-f2bdba89`. Set `SITE_PASSWORD` and `SESSION_SECRET` as sensitive Vercel variables. Never commit `.env.local` or session secrets. Sessions expire after seven days. Rotate the session secret to invalidate all existing sessions.

The login is a shared-password gate, with signed HttpOnly/Secure/SameSite cookies. It is not an individual identity system; failed requests have a delay, not a distributed rate limit. The gate protects website delivery, not access to the source repository.

No analytics, third-party embeds or external font calls. The image is an AI-generated material study, not a photograph of the actual office. Manrope is self-hosted under the SIL Open Font License (see `public/fonts/OFL.txt`). The manifesto includes the user-requested laboratory framing and an expanded conversation chapter about new understanding emerging between people, with AI freeing time and attention for it. Three inline SVG studies animate once on viewport entry, can be replayed, and respect reduced-motion preferences.

## Shared projects and ideas

`/projekte` uses the same password/session as the manifesto. Everyone with access can create and edit ideas, projects and tasks, assign names and dates, post comments, archive/restore projects, and share a project URL. Names are self-declared, not verified identities. Task completion determines progress; the UI refreshes shared data every 20 seconds and on window focus. Version checks reject stale edits instead of silently overwriting another person's changes.

Data lives in Neon Postgres (resource `e23-projekte`, Frankfurt, free plan), accessed only by authenticated server routes. Add the sensitive `DATABASE_URL` to each deployed environment that needs the workspace. Production and development are connected; preview needs its own configuration. No project content is stored solely in the browser. Only the last comment display name is remembered locally.

Tasks carry a description, checklist, priority, effort points, labels and a sort position; an existing `e23_tasks` table gets these columns added automatically on first use (`ensureTasks` in `lib/workspace/db.ts`, additive only).

Leads and contacts live in `e23_contacts` (`/projekte?ansicht=kontakte`, API `/api/contacts`); the table is created on first use. It holds personal data of third parties, so keep it to what the work needs.

The wall (`/wand`, API `/api/wand`, table `e23_wall`, created on first use) is an endless pannable surface of plain texts about AI. Each text has a position; `#tags` in the text group them. Lists carry only the first 700 characters of a text, the full text is fetched when it is opened, and search runs on the server.

**The wall's AI reader** (`lib/wall-agent.ts`, `/api/wand/worker`, `worker/`): the model runs on David's Mac Studio (Qwen via Ollama), not at an AI provider, and the site never calls that computer. A script there (`worker/e23-wand-worker.py`, started by launchd every ten minutes) asks the wall for work with its own key, `WALL_WORKER_KEY` (at least 32 characters; never the site password). The wall hands out work when texts wait and either someone pressed "KI jetzt lesen lassen" (`/api/wand/agent`, which only records the request) or the waiting texts have rested ten minutes. The work is reserved for 45 minutes (`e23_wall_agent`), holds whole texts up to the size the computer asks for plus a short index of the other texts, the prompt and the JSON Schema of the answer. The computer checks the model's answer strictly and sends it back; the wall checks it again (Zod, `safeSvg`), replaces short references with titles and writes digest and keywords per text, connections (`e23_wall_links`) and hints (`e23_wall_hints`) in one transaction. It never edits a text. Setup on the Mac: `worker/README.md`. The daily feed pull is a Vercel Cron on `/api/wand/feeds` (03:23 UTC) and needs `CRON_SECRET`.

**Feeds on the wall** (`lib/wall-feeds.ts`, `/api/wand/feeds`): RSS and Atom feeds are managed on the wall itself (table `e23_wall_feeds`, at most 20). The daily run pulls them before the AI reads; each new article becomes a text with title, an excerpt of up to 500 characters, the link and `#news`, stacked in the feed's own column. A new feed starts with its three newest articles, later runs add up to five per feed; `e23_wall_feed_items` remembers what was seen. Feed addresses must be public https hosts; private and local addresses are refused, also after redirects.

**Documents on the wall** (`/api/wand/upload`): PDF, Word (.docx) and text files up to 4 MB. The server reads the text out (`unpdf`, `mammoth`) and stores it as a text of up to 100,000 characters; the file itself is not kept. Scanned pages without a text layer cannot be read.

Provision an empty database once with `node scripts/setup-workspace.mjs`. The script creates tables/indexes without seeding content. For integration verification, run `TEST_BASE_URL=http://127.0.0.1:3010 node --test tests/*.test.mjs` against a running production build. The workspace test creates its own record and deletes only that UUID in a finally block. It checks auth, origin restrictions, validation, persistence, task progress, comments, stale-write conflicts and archive/restore.

## Blog (jetzt auf der Wand)

Der Blog ist auf die Wand umgezogen (`/wand`). `/blog` und `/blog/<slug>` leiten dorthin weiter; alte Beitragslinks öffnen denselben Text an der Wand.

Die Markdown-Dateien in `content/blog/<slug>.md` (Front Matter `title`, `dek`, `date`) werden beim ersten Aufruf der Wand einmalig als Texte aufgehängt. Die Tabelle `e23_wall_seeds` merkt sich, was schon hängt. Danach ist die Wand die Quelle: Wer dort bearbeitet oder löscht, ändert nur die Wand, und eine spätere Änderung an der Datei kommt nicht mehr an. Eine neue Datei wird beim nächsten Aufruf nach dem Deployment aufgehängt.

Die Wand stellt `## Zwischenüberschriften`, `> Zitate` und `**fett**` dar; alles andere bleibt reiner Text.

## Weihnachtsfeier

Öffentliche Microsite unter `/weihnachtsfeier` (englisch: `/weihnachtsfeier/en`) – bewusst **ohne Passwort** und ohne Links in den geschützten Bereich. Sie ist auch aus der internen Navigation nicht verlinkt. Datum, Ort und Kalendereintrag (`/weihnachtsfeier/termin.ics`) kommen aus `lib/feier.ts`, die Texte beider Sprachen aus `app/weihnachtsfeier/invitation.tsx`. Ein Ende der Feier ist nicht festgelegt; der Kalendereintrag blockt bis 22:00 Uhr. Die Einladung ist genau ein Bildschirm ohne Scrollen (nur bei sehr niedrigen Fenstern unter 520 px Höhe wird gescrollt); das Anmeldeformular öffnet sich in einem Dialog. Im Hintergrund treibt Schnee, dessen Flocken sich zu einem Netz verbinden (`network.tsx`, Canvas, respektiert `prefers-reduced-motion`).

Eigene Adresse: `e23-weihnachtsfeier.vercel.app`. Dort zeigt `/` die Einladung und `/en` die englische Fassung; die geschützten Bereiche leiten auf dieser Adresse zurück zur Einladung (`next.config.ts`).

Anmeldung: Das Formular auf der Einladung schreibt über `POST /api/anmeldung` in die Tabelle `e23_feier_anmeldungen` (dieselbe Neon-Datenbank wie der Arbeitsbereich, `DATABASE_URL`). Die Tabelle wird beim ersten Zugriff angelegt. Pro E-Mail-Adresse gibt es einen Eintrag; wer sich erneut anmeldet, aktualisiert ihn. Schutz gegen Missbrauch: Honeypot-Feld, Längen- und Formatprüfung, höchstens 400 Einträge. Die Liste der Anmeldungen steht passwortgeschützt unter `/weihnachtsfeier/anmeldungen` und ist in der internen Navigation als „Weihnachtsfeier“ verlinkt. Dort lässt sich pro Anmeldung abhaken, wer wirklich da war (`PATCH /api/anmeldung`), und einzelne Anmeldungen nach Rückfrage endgültig löschen (`DELETE /api/anmeldung`); beides nur mit Sitzung.

Impressum und Datenschutzhinweis der Einladung liegen unter `/weihnachtsfeier/impressum` und `/weihnachtsfeier/datenschutz` (englisch unter `/weihnachtsfeier/en/…`), verlinkt im Fuß der Einladung und am Formular. Anbieter, Anschrift, Kontakt und Löschfrist stehen in `legal` in `lib/feier.ts`; eine leere Pflichtangabe wird auf der Seite als „Angabe fehlt“ markiert. Die Texte sind ein Entwurf und keine Rechtsberatung.

Oben auf der Einladung steht die Logoleiste der drei Firmen im Büro (practical, Ins Wandeln kommen, TYRN.ON). Die Logos liegen als SVG in `public/feier/` und stammen von den Websites der Firmen; Namen, Links und die Kurzbeschreibungen für den Dialog „Wer ist wir?“ stehen in `app/weihnachtsfeier/logos.tsx`.

Nach erfolgreicher Anmeldung bietet die Bestätigung den Kalendereintrag direkt zum Herunterladen an (`/weihnachtsfeier/termin.ics`, öffnet sich in Apple Kalender, Outlook und Google Kalender).

Die Einladung lehnt sich optisch an „Ins Wandeln kommen“ an: Neongrün (`#00ffa1`) auf Fast-Schwarz und Weiß, breite fette Überschriften, eine gekippte grüne Box und ein runder Umriss-Button. Die Schriften sind freie Stellvertreter (Archivo in der breiten Variante, Sora; beide OFL, selbst gehostet unter `public/fonts/`). Der Stil gilt für die Einladung und ihre Rechtsseiten (`.feier-one` und `.feier-page` in `feier.css`), nicht für den internen Bereich.

## Fotobox

`/fotobox` ist die Fotobox für die Feier: Sie läuft lokal auf dem Laptop, der Fernseher zeigt das Bild, Gäste bedienen mit der Maus (Leertaste geht auch). Ablauf: Look wählen, „Foto machen“ (Countdown), Etikett ansehen, „Drucken“ oder „Nochmal“. Nach dem Druck und nach 90 Sekunden ohne Klick springt sie zurück zur Kamera. Ohne Passwort, weil nichts nach außen geht: Das Bild bleibt auf dem Rechner und geht an den Drucker, und nur wenn der Gast es ankreuzt, in die Galerie.

- **Kamera:** nimmt eine Logitech-Kamera, wenn eine angeschlossen ist, sonst die erste. In den Einstellungen wählbar.
- **Effekte** (`app/fotobox/effects.ts`): Klassik (Fehlerdiffusion), Zeitung (Punktraster), Comic, Kupferstich, 8-Bit, Schneeflocken, Spirale, Strichcode, Glitch, Höhenlinien, Dürer (Schraffur entlang der Formen), Kubismus (Scherben, auch aus den Bildern des Countdowns), Verwischt (gleichmäßige Linien im Wellenspiegel), Kreise (ein Haufen Glaskugeln vor der Kamera). Alle enden in reinem Schwarzweiß in 300 dpi, der Auflösung des DYMO LabelWriter 550 Turbo, damit der Treiber nicht noch einmal rastert. Die Live-Vorschau zeigt dasselbe Muster.
- **KI-Looks** (`app/api/fotobox/ki/route.ts`, `app/fotobox/ki.ts`): KI: Dürer, KI: Picasso, KI: Arcimboldo. Nach dem Foto zeichnet ComfyUI auf diesem Mac das Bild neu (Z-Image-Turbo, Bild zu Bild, Stärke 0,62, etwa 5 Sekunden). Die Fotobox schickt dafür die Comic-Fassung des Fotos, so zeichnet das Modell und das Gesicht bleibt erkennbar; die Vorschau zeigt diese Fassung. Nur an, wenn `FOTOBOX_COMFYUI` gesetzt ist (auf dem Studio `http://127.0.0.1:8188`) und ComfyUI antwortet, sonst fehlen die drei Knöpfe. Das Foto landet im temp-Ordner von ComfyUI, den ComfyUI beim Neustart leert; nichts geht ins Internet.
- **Zoom:** schneidet die Bildmitte aus, damit Gesichter das Foto füllen. Standard 2×, in den Einstellungen 1–3×; gilt für Vorschau, TV-Fenster und Etikett.
- **Etikett** (`app/fotobox/label.ts`): E23-Schriftzug, Anlass und Datum, Foto, Botschaft, QR-Code (Standard: aus) und Logos (practical, Ins Wandeln kommen, TYRN.ON in einer Reihe; einzeln abschaltbar). Größen: 51 × 89 mm (Standard), 54 × 101 mm, 54 × 70 mm, 36 × 89 mm. Experiment „Kunst-Layout“ (Standard, in den Einstellungen abschaltbar): Bild ohne Rahmen bis zu den Logos, E23. und Anlass auf einem weißen Feld oben links im Bild, ohne Botschaft und QR-Code; nur für hochkante Etiketten.
- **Einstellungen:** Zahnrad unten rechts oder Taste „E“. Texte, QR-Ziel, Logos, Etikettgröße, Helligkeit, Zoom, Countdown, Spiegelbild. Gelten nur in diesem Browser (localStorage).
- **Galerie** (`app/api/fotobox/galerie/route.ts`, `app/fotobox/gallery.tsx`): Beim Drucken kann der Gast „Auch in die Galerie“ ankreuzen (Standard: aus); dann wird das Etikett als PNG in dem Ordner gespeichert, den `FOTOBOX_GALLERY` nennt (z. B. `~/Fotobox-Galerie`, außerhalb des Repos). „Galerie ansehen“ zeigt alle Etiketten, ein Klick vergrößert, dort lässt sich eins auch wieder herausnehmen; der Fernseher zeigt sie als Diashow, solange niemand fotografiert. Nur auf diesem Rechner (`127.0.0.1`/`localhost`), ohne `FOTOBOX_GALLERY` ist sie aus. In den Einstellungen: „Galerie leeren“, nach der Feier bitte machen.
- **Fernseher:** Wird der Bildschirm gespiegelt, reicht `/fotobox`. Ist er ein eigener Bildschirm, in den Einstellungen „Fenster für den Fernseher öffnen“ (`/fotobox/tv`), dorthin ziehen und doppelklicken (Vollbild). Es folgt dem Laptop-Fenster über einen BroadcastChannel.
- **Drucken:** Ohne weitere Einrichtung über den Druckdialog des Browsers; `@page` hat die Etikettgröße und als Rand den Bereich, den der DYMO nicht bedrucken kann (aus dem Treiber, `printArea` in `config.ts`). Das Etikett wird genau in der Größe des bedruckbaren Bereichs gerechnet und landet so 1:1, nichts wird abgeschnitten oder skaliert. Chrome mit `--kiosk-printing` druckt ohne Dialog auf den zuletzt gewählten Drucker. Oder direkt über das Drucksystem des Mac: `FOTOBOX_PRINTER` (Name aus `lpstat -p`), optional `FOTOBOX_MEDIA` (Papiername aus `lpoptions -p <Name> -l`) und `FOTOBOX_LP_OPTIONS`. Dann schickt `POST /api/fotobox/print` das PNG an `lp`. Die Route antwortet nur auf `127.0.0.1`/`localhost` und ist ohne `FOTOBOX_PRINTER` aus.
- **Start auf dem Mac:** `scripts/fotobox-mac.sh` baut, startet auf Port 3023 und öffnet Chrome im Kiosk-Modus mit eigenem Profil. Es ändert keine System- oder Druckereinstellungen.
- **Test der Effekte:** `node --experimental-strip-types --test tests/fotobox-effects.test.mts`.
