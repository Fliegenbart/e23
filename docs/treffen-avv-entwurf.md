# Treffen: Unterlagen für den Kunden (Entwurf)

Stand: 17. Dezember 2026. **Entwurf, nicht rechtlich geprüft.** Gedacht als Vorlage für die Juristin oder den Datenschutzbeauftragten des Kunden und für unseren eigenen Anwalt. Eckige Klammern sind noch auszufüllen.

## 1. Rollen

- **Verantwortlicher:** der Kunde, der zur Veranstaltung einlädt ([Firma, Anschrift]).
- **Auftragsverarbeiter:** [Rechtsträger von E23, Anschrift], betreibt das Werkzeug.
- **Betroffene:** die eingeladenen Gäste.

## 2. Gegenstand und Dauer

Bereitstellung eines Werkzeugs, das Gäste einer Veranstaltung miteinander ins Gespräch bringt. Die Verarbeitung beginnt mit dem Anlegen der Veranstaltung und endet 24 Stunden nach ihrem eingetragenen Ende mit der automatischen Löschung.

## 3. Daten und Zwecke

| Daten | Zweck | Quelle |
| --- | --- | --- |
| Name, optional „Welt“ (Branche, Bereich, Ort) | Gästeliste, Namensschild, großer Bildschirm | Kunde |
| Antworten auf vier Fragen, Freigabe je Antwort, optional Profil-Link, Zeitpunkt der Einwilligung | Vorschläge und Gesprächseinstiege | Gast, freiwillig |
| Check-in, Scans (wer wessen Schild), gestellte Frage, Bewertung | Ablauf am Abend, Anzeige stattgefundener Gespräche | Nutzung |

Keine E-Mail-Adressen, keine Standortdaten, kein Abruf von Profilen. Besondere Kategorien (Art. 9 DSGVO) werden nicht abgefragt; Freitext kann sie enthalten, darauf weist das Formular nicht hin: [prüfen, ob ein Hinweis nötig ist].

## 4. Unterauftragsverarbeiter

| Anbieter | Leistung | Ort | Vertrag |
| --- | --- | --- | --- |
| Vercel Inc. | Hosting der Anwendung | Funktionen in Frankfurt (fra1); Auslieferung weltweit | [DPA und SCC prüfen] |
| Neon | Datenbank | [Region prüfen] | [DPA prüfen] |
| Anthropic PBC | nur in der Betriebsart „KI-Dienst (Claude)“: Lesen aller Antworten ohne Namen, Vorschlagen von Begegnungen, Schreiben der Fragen | USA | [DPA, SCC, Zero-Retention prüfen] |

In den Betriebsarten „Ohne KI“ und „KI auf eigenem Rechner“ geht nichts an Anthropic. Im zweiten Fall liest ein Sprachmodell auf einem Rechner des Auftragsverarbeiters ([Standort]) die Antworten ohne Namen; sie werden dort nicht gespeichert.

## 5. Technische und organisatorische Maßnahmen

- **Zugang Gastgeber:** je Veranstaltung ein eigener, nicht erratbarer Link (192 Bit). Er öffnet nur diese Veranstaltung. Kein Zugriff auf andere Veranstaltungen oder die übrige Seite.
- **Zugang Gäste:** persönlicher Link je Gast; ein Namensschild-Code verrät ohne diesen Link nichts.
- **Vertraulichkeit der Antworten:** Gastgeber und Betreiberoberfläche zeigen nie den Wortlaut von Antworten. An das Sprachmodell gehen Antworten ohne Namen. Wer zu wem passt, entscheiden feste Regeln, kein Modell. In Anlass und Frage einer Verbindung fließt nur, was der Gast freigegeben hat; beides lesen die Gastgeber vor der Übernahme; danach steht es bei den beiden Gästen und auf dem großen Bildschirm. Jeder Gast kann Vorschläge streichen.
- **Trennung:** eigene Tabellen; eine eigene Datenbank ist vorbereitet (`TREFFEN_DATABASE_URL`). [Vor dem ersten Kundeneinsatz einrichten.]
- **Löschung:** automatisch 24 Stunden nach Ende; jederzeit durch Gast (eigene Antworten) und Gastgeber (ganze Veranstaltung). [Aufbewahrung in Datenbank-Sicherungen des Anbieters prüfen.]
- **Transport:** ausschließlich TLS.
- **Protokolle:** keine Antworten oder Namen in Anwendungsprotokollen.
- **Offen:** kein Protokoll, wer wann als Gastgeber zugegriffen hat; keine getrennte Testumgebung; kein Notfall- und Meldeprozess schriftlich. [Ergänzen.]

## 6. Pflichten des Auftragsverarbeiters (Kurzfassung für den Vertrag)

Verarbeitung nur auf dokumentierte Weisung; Vertraulichkeit; Unterstützung bei Betroffenenrechten und Meldepflichten; Meldung von Verletzungen binnen [24/48] Stunden; neue Unterauftragsverarbeiter nur nach Information mit Widerspruchsrecht; Löschung nach Ende; Nachweise auf Anfrage. [Vertragstext durch Anwalt.]

## 7. Information der Gäste

Der Text unter `/treffen/datenschutz` ist der Entwurf der Datenschutzhinweise. Der Kunde ergänzt in der Einladung seine Kontaktstelle. Rechtsgrundlagen dort: Einwilligung für den Fragebogen, berechtigtes Interesse für Name und Bildschirm. [Prüfen, insbesondere für Beschäftigte des Kunden.]
