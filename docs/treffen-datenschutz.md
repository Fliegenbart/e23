# Treffen: Datenschutz

Stand: 17. Dezember 2026. Anlass: AEB interessiert sich für das Tool und hat Datenschutzbedenken angemeldet.

Das ist eine technische Bestandsaufnahme, keine Rechtsberatung. Vertrag und Datenschutzerklärung sollte jemand vom Fach prüfen.

## Haltung

Nicht pauschal beruhigen. Zuerst nach den konkreten Bedenken fragen und offenlegen, was das Tool heute tut. Ein Teil dessen, was ein Unternehmenskunde erwartet, ist noch nicht gebaut oder nicht vertraglich geregelt.

## Was wir heute wahrheitsgemäß sagen können

- **Datenumfang:** Gespeichert werden Name, freiwillige Antworten auf den Fragebogen, Zeitpunkt der Einwilligung, Check-in, wer wessen Schild gescannt hat, die gestellte Frage und die Bewertung. Keine E-Mail-Adresse, kein LinkedIn, keine Standortdaten.
- **Freiwilligkeit:** Ohne Fragebogen kann man trotzdem teilnehmen und bekommt allgemeine Fragen. Jeder Gast kann seine Antworten jederzeit selbst löschen.
- **Antworten bleiben verborgen:** Den Wortlaut der Antworten sieht niemand. Gastgeber sehen, ob jemand ausgefüllt hat, und zu vorgeschlagenen Verbindungen den Anlass (z. B. „Beide: Langlauf“) und die Frage; beides stammt nur aus Freigegebenem. Nicht Freigegebenes wirkt nur in der Bewertung mit und wird nirgends genannt. Auf dem großen Bildschirm stehen Namen und Verbindungen und, sobald die Gastgeber einen Vorschlag übernommen haben, dessen Anlass und Frage (seit 18.12.2026; vorher nur allgemeine Fragen). Wer vor dieser Änderung ausgefüllt hat, hat unter der alten Zusage („Deine Antworten stehen dort nicht“) eingewilligt.
- **Freigabe je Antwort:** Nur Antworten, die der Gast ausdrücklich freigibt, können in eine Frage auf dem Handy eines anderen einfließen. Live getestet.
- **KI:** Je Veranstaltung wählbar: ohne, auf eigenem Rechner, oder zusätzlich ein Dienst beim Scan. In jedem Fall ohne Namen. Fällt sie aus, kommen Fragen aus einer festen Liste.
- **Kein Tracking:** Verbindungen entstehen nur durch aktives Scannen des QR-Codes.

## Stand der offenen Punkte (17. Dezember 2026)

- [x] **Löschung:** automatisch 24 Stunden nach dem eingetragenen Ende. `CRON_SECRET` ist auf Vercel gesetzt. Offen: Veranstaltungen ohne Ende werden nicht gelöscht; Sicherungen des Datenbank-Anbieters ungeprüft.
- [x] **Information der Gäste:** Das Formular nennt Bildschirm, KI-Betriebsart und Löschfrist. Datenschutzhinweise unter `/treffen/datenschutz` (Entwurf).
- [x] **Ohne KI:** Schalter je Veranstaltung. Dann gibt es keinen Fragebogen.
- [x] **KI ohne Dienstleister:** Standard ist das Lesen auf dem eigenen Rechner (`docs/treffen-ki.md`). Anthropic nur noch, wenn die Veranstaltung ausdrücklich darauf gestellt wird; dafür fehlen weiter Vertrag und Regelung zur Übermittlung in die USA. Seit dem 18.12.2026 gehen in dieser Betriebsart alle Antworten der Gäste ohne Namen an Anthropic, nicht mehr nur die zweier Gäste beim Scan; Formular und Datenschutzhinweis sagen das (Wortlaut nicht rechtlich geprüft).
- [x] **Zugang:** Kunden bekommen einen eigenen Link je Veranstaltung und brauchen das Passwort der E23-Seite nicht. Offen: kein Zugriffsprotokoll; die Check-in-Station läuft weiter nur mit der E23-Anmeldung.
- [ ] **Eigene Datenbank:** vorbereitet (`TREFFEN_DATABASE_URL`), aber noch nicht angelegt. Bis dahin liegen die Daten in der Datenbank der E23-Seite.
- [ ] **Hosting:** Vercel und Neon sind Unterauftragsverarbeiter. Region der Datenbank und Verträge sind ungeprüft.
- [ ] **Fotos:** Nach Stand des Codes wird das Foto fürs Namensschild nur gedruckt und nicht gespeichert. Für den Check-in-Modus nicht nachgeprüft.
- [ ] **Verträge:** Entwurf für Auftragsverarbeitung, Maßnahmen und Unterauftragsverarbeiter in `docs/treffen-avv-entwurf.md`. Nicht rechtlich geprüft.

## Vorschlag für die Antwort an AEB

> Danke für den Hinweis, wir nehmen das ernst. Das Tool ist bewusst sparsam gebaut: Es speichert Namen und freiwillige Antworten, zeigt den Wortlaut der Antworten niemandem und nennt nur, was ein Gast ausdrücklich freigibt. Schickt uns gern eure konkreten Punkte oder euren Datenschutzbeauftragten. Wir liefern dazu eine Übersicht der Datenflüsse, die Unterauftragsverarbeiter und einen Auftragsverarbeitungsvertrag. Für einen ersten Einsatz bieten wir auch eine Variante ohne KI und ohne Fragebogen an: nur Namen, vorgeschlagene Verbindungen und allgemeine Fragen.

Die Variante ohne KI und Fragebogen ist der stärkste Hebel: Sie nimmt die heikelsten Punkte ganz heraus und funktioniert technisch schon heute.

## Wo es im Code steht

- Tabellen und Löschen: `lib/treffen-store.ts`
- Was der Fragen-Schreiber sieht: `lib/treffen-ki.ts`, `material()` in `lib/treffen-fragen.ts`
- Formular und Einwilligung: `app/g/[token]/bogen.tsx`
- Großer Bildschirm: `app/api/treffen/globus/route.ts`
- Zugang per Veranstalter-Link: `lib/treffen-zugang.ts`, `app/v/[key]/`
- Lesen der Fragebögen: `lib/treffen-wahl.ts`, `lib/treffen-auftrag.ts`, `app/api/treffen/worker/route.ts`, `worker/e23-treffen-worker.py`

## Welten und Anknüpfungspunkte

- **Welt:** Die Gastgeber können pro Gast eine Welt eintragen (Branche, Bereich, Ort). Sie steht mit dem Namen auf dem großen Bildschirm. Das gehört in die Information an die Gäste.
- **Anknüpfungspunkt:** Ein Satz pro Verbindung, von den Gastgebern geschrieben, für alle sichtbar. Das Werkzeug füllt ihn nie automatisch. Davon getrennt ist der **Anlass** einer vorgeschlagenen Verbindung: Er entsteht nur aus Freigegebenem. Ihn sehen die Gastgeber, die beiden Gäste und, nach der Übernahme durch die Gastgeber, alle auf dem großen Bildschirm. Haben die Gastgeber einen Anknüpfungspunkt geschrieben, steht dort dieser statt des Anlasses.
