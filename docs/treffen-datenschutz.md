# Treffen: Datenschutz

Stand: 26. Dezember 2026. Anlass: AEB interessiert sich für das Tool und hat Datenschutzbedenken angemeldet.

Das ist eine technische Bestandsaufnahme, keine Rechtsberatung. Vertrag und Datenschutzhinweise sollte jemand vom Fach prüfen.

## In drei Sätzen

Angaben von Gästen gehen an keinen KI-Dienst; im Programm gibt es dafür keinen Weg mehr. Gelesen werden sie, wenn der Veranstalter das will, von einem Sprachmodell auf einem eigenen Rechner, ohne Namen. Wer wem vorgeschlagen wird, rechnet eine feste, nachlesbare Formel aus, und die Gastgeber geben jeden Vorschlag frei.

## Was wir heute wahrheitsgemäß sagen können

- **Datenumfang:** Name, wahlweise woher jemand kommt, angetippte Themen, freiwillige Sätze mit Freigabe je Satz, Zeitpunkt der Einwilligung, Check-in, wer wessen Schild gescannt hat, die gestellte Frage und ihre Bewertung. Keine E-Mail-Adresse, kein LinkedIn, keine Standortdaten.
- **Freiwilligkeit:** Ohne Angaben kann man genauso teilnehmen. Jeder Gast kann alles Angegebene jederzeit selbst löschen.
- **Sätze bleiben verborgen:** Den Wortlaut zeigt das Programm niemandem, auch nicht auf der Seite des Gastes: Gastgeber verteilen die persönlichen Links und könnten sie öffnen. Wer den Server verwaltet, kann technisch an die Datenbank; das gehört in den Vertrag. Gastgeber sehen, ob jemand geantwortet hat, und zu vorgeschlagenen Begegnungen Anlass, Frage und die Art der Verbindung (vier farbige Fäden mit Stärke).
- **Freigabe:** Was ein Gast antippt, darf genannt werden; das steht direkt vor dem Speichern. Sätze nur mit ausdrücklicher Freigabe je Satz, voreingestellt ist keine. Nicht freigegebene Sätze zählen beim Rechnen mit. An dieser Stelle verlassen nur Zahlen den Rechner mit dem Modell; schreiben darf es ausschließlich aus Freigegebenem, das andere bekommt es dabei nicht zu sehen.
- **Rückschluss:** Passt ein Paar nur wegen eines nicht freigegebenen Satzes, bleibt der Anlass leer. Dass ein Vorschlag da ist, kann trotzdem etwas andeuten. Gegen diesen Rest hilft nur, solche Sätze gar nicht mitzuzählen; das wäre eine Entscheidung zulasten der Trefferzahl.
- **Spontane Scans:** Scannt jemand ein Schild ohne Vorschlag, kann das eigene Modell die Frage in dem Moment schreiben, nur aus Freigegebenem. Diese Frage liest vorher niemand. So steht es auch auf der Gästeseite.
- **Rückblick:** Die Gastgeber sehen Summen, keine Bewertung einzelner Gäste. Bei sehr wenigen Bewertungen lässt sich trotzdem raten, von wem sie stammen.
- **Ohne KI:** Schalter je Veranstaltung. Dann gibt es keine Sätze, nur das Antippen von Themen; die Formel arbeitet damit allein.
- **Kein Tracking:** Begegnungen werden nur durch aktives Scannen erfasst.

## Stand der offenen Punkte

- [x] **Löschung:** automatisch 24 Stunden nach dem eingetragenen Ende. Offen: Sicherungen.
- [x] **Information der Gäste:** auf der Gästeseite vor dem Speichern und unter `/treffen/datenschutz` (Entwurf).
- [x] **KI ohne Dienstleister:** einzige Betriebsart mit KI.
- [x] **Eigene Datenbank je Kunde:** auf dem eigenen Server (`deploy/zwirn/`).
- [x] **Zugang:** eigener Link je Veranstaltung für Mitgastgeber. Offen: kein Zugriffsprotokoll.
- [ ] **Bestehende Einwilligungen:** Wer vor dieser Fassung ausgefüllt hat, hat unter einem anderen Text eingewilligt. Vor einem echten Einsatz neu einladen.
- [ ] **Hosting:** Server bei Hetzner. Vertrag zur Auftragsverarbeitung abschließen beziehungsweise prüfen.
- [ ] **Verträge:** Entwurf in `docs/treffen-avv-entwurf.md`, nicht rechtlich geprüft.
- [ ] **Beschäftigte:** Lädt ein Arbeitgeber eigene Leute ein, ist die Freiwilligkeit der Einwilligung genauer zu prüfen, ebenso die Beteiligung des Betriebsrats.

## Vorschlag für die Antwort an AEB

> Danke für den Hinweis, wir nehmen das ernst und haben das Werkzeug danach gebaut. Angaben eurer Gäste gehen an keinen KI-Dienst. Wer mag, erzählt etwas von sich; gelesen wird es von einem Sprachmodell auf unserem eigenen Rechner, ohne Namen. Wer wem vorgeschlagen wird, rechnet eine feste Formel aus, die wir euch gern zeigen, und ihr gebt jeden Vorschlag frei. Einen Tag nach der Veranstaltung ist alles gelöscht. Auf Wunsch läuft es ganz ohne KI. Schickt uns gern eure konkreten Punkte oder euren Datenschutzbeauftragten; wir liefern Datenflüsse, Unterauftragsverarbeiter und einen Vertragsentwurf.

## Wo es im Code steht

- Tabellen und Löschen: `lib/treffen-store.ts`
- Was das Modell zu sehen bekommt: `lib/treffen-lesen.ts` (zählt, gibt Zahlen zurück), `lib/treffen-schreiben.ts` (schreibt, sieht nur Freigegebenes)
- Die Formel: `lib/treffen-faden.ts`
- Gästeseite und Einwilligung: `app/g/[token]/bogen.tsx`
- Großer Bildschirm: `app/api/treffen/globus/route.ts`
- Zugang per Link: `lib/treffen-zugang.ts`, `app/v/[key]/`
- Abholer: `app/api/treffen/worker/route.ts`, `worker/e23-treffen-worker.py`
