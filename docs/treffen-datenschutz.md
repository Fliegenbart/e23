# Treffen: Datenschutz

Stand: 16. Dezember 2026. Anlass: AEB interessiert sich für das Tool und hat Datenschutzbedenken angemeldet.

Das ist eine technische Bestandsaufnahme, keine Rechtsberatung. Vertrag und Datenschutzerklärung sollte jemand vom Fach prüfen.

## Haltung

Nicht pauschal beruhigen. Zuerst nach den konkreten Bedenken fragen und offenlegen, was das Tool heute tut. Ein Teil dessen, was ein Unternehmenskunde erwartet, ist noch nicht gebaut oder nicht vertraglich geregelt.

## Was wir heute wahrheitsgemäß sagen können

- **Datenumfang:** Gespeichert werden Name, freiwillige Antworten auf den Fragebogen, Zeitpunkt der Einwilligung, Check-in, wer wessen Schild gescannt hat, die gestellte Frage und die Bewertung. Keine E-Mail-Adresse, kein LinkedIn, keine Standortdaten.
- **Freiwilligkeit:** Ohne Fragebogen kann man trotzdem teilnehmen und bekommt allgemeine Fragen. Jeder Gast kann seine Antworten jederzeit selbst löschen.
- **Antworten bleiben verborgen:** Gastgeber sehen nur, ob jemand ausgefüllt hat, nicht was. Auf dem großen Bildschirm stehen nur Namen, Verbindungen und allgemeine Fragen.
- **Freigabe je Antwort:** Nur Antworten, die der Gast ausdrücklich freigibt, können in eine Frage auf dem Handy eines anderen einfließen. Live getestet.
- **KI:** Der Fragen-Schreiber bekommt Antworttexte ohne Namen. Fällt er aus, kommen Fragen aus einer festen Liste.
- **Kein Tracking:** Verbindungen entstehen nur durch aktives Scannen des QR-Codes.

## Was wir nicht versprechen können, bevor es erledigt ist

- [x] **Löschung:** Jede Veranstaltung hat ein Ende. 24 Stunden danach werden Gäste, Antworten, Verbindungen und Begegnungen automatisch gelöscht (täglicher Lauf plus Prüfung bei jeder Nutzung). Offen: `CRON_SECRET` auf Vercel prüfen; Veranstaltungen ohne eingetragenes Ende werden nicht gelöscht.
- [ ] **Information der Gäste:** Das Formular sagt nicht, dass der Bildschirm Namen zeigt und wer wen getroffen hat.
- [ ] **KI-Verarbeitung:** Die Antworten gehen an Anthropic. Dafür braucht es einen Auftragsverarbeitungsvertrag und eine Regelung zur Übermittlung in die USA. Ob das vorliegt, ist ungeprüft. Freitext kann außerdem Persönliches enthalten, auch ohne Namen.
- [ ] **Hosting:** Vercel und Neon sind Unterauftragsverarbeiter. Region und Verträge sind ungeprüft.
- [ ] **Zugang:** Die Gastgeberseite hängt an einem gemeinsamen Passwort ohne persönliche Konten und Protokoll. Die Daten liegen in derselben Datenbank wie alles andere von E23.
- [ ] **Fotos:** Nach Stand des Codes wird das Foto fürs Namensschild nur gedruckt und nicht gespeichert. Für den Check-in-Modus nicht nachgeprüft.
- [ ] **Verträge und Dokumente:** Es gibt keinen Auftragsverarbeitungsvertrag zwischen E23 und dem Kunden, keine Liste der technischen und organisatorischen Maßnahmen und keine Datenschutzerklärung für Gäste.

## Vorschlag für die Antwort an AEB

> Danke für den Hinweis, wir nehmen das ernst. Das Tool ist bewusst sparsam gebaut: Es speichert Namen und freiwillige Antworten, zeigt Antworten niemandem und nutzt nur, was ein Gast ausdrücklich freigibt. Schickt uns gern eure konkreten Punkte oder euren Datenschutzbeauftragten. Wir liefern dazu eine Übersicht der Datenflüsse, die Unterauftragsverarbeiter und einen Auftragsverarbeitungsvertrag. Für einen ersten Einsatz bieten wir auch eine Variante ohne KI und ohne Fragebogen an: nur Namen, vorgeschlagene Verbindungen und allgemeine Fragen.

Die Variante ohne KI und Fragebogen ist der stärkste Hebel: Sie nimmt die heikelsten Punkte ganz heraus und funktioniert technisch schon heute.

## Nächste Schritte im Tool

- Satz im Formular über den großen Bildschirm
- Schalter „ohne KI“ pro Veranstaltung
- Einseitige Datenfluss-Übersicht für Kunden

## Wo es im Code steht

- Tabellen und Löschen: `lib/treffen-store.ts`
- Was der Fragen-Schreiber sieht: `lib/treffen-ki.ts`, `material()` in `lib/treffen-fragen.ts`
- Formular und Einwilligung: `app/g/[token]/bogen.tsx`
- Großer Bildschirm: `app/api/treffen/globus/route.ts`

## Welten und Anknüpfungspunkte

- **Welt:** Die Gastgeber können pro Gast eine Welt eintragen (Branche, Bereich, Ort). Sie steht mit dem Namen auf dem großen Bildschirm. Das gehört in die Information an die Gäste.
- **Anknüpfungspunkt:** Ein Satz pro Verbindung, von den Gastgebern geschrieben, für alle sichtbar. Er darf nichts aus den Fragebögen enthalten; das Werkzeug füllt ihn nie automatisch.
