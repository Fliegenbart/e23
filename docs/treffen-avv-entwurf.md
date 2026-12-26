# Treffen: Unterlagen für den Kunden (Entwurf)

Stand: 26. Dezember 2026. **Entwurf, nicht rechtlich geprüft.** Gedacht als Vorlage für die Juristin oder den Datenschutzbeauftragten des Kunden und für unseren eigenen Anwalt. Eckige Klammern sind noch auszufüllen.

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
| Optional: Namen von Gastgebern, die Gäste persönlich vorstellen | Liste, wer wen vorstellt und ob es geschehen ist | Kunde |
| Angetippte Themen und Vorlieben im Gespräch, bis zu vier Sätze mit Freigabe je Satz, Zeitpunkt der Einwilligung | Vorschläge und Gesprächseinstiege | Gast, freiwillig |
| Check-in, Scans (wer wessen Schild), gestellte Frage, Bewertung | Ablauf am Abend, Anzeige stattgefundener Gespräche | Nutzung |

Keine E-Mail-Adressen, keine Standortdaten, kein Abruf von Profilen. Besondere Kategorien (Art. 9 DSGVO) werden nicht abgefragt; Freitext kann sie enthalten, darauf weist das Formular nicht hin: [prüfen, ob ein Hinweis nötig ist].

## 4. Unterauftragsverarbeiter

| Anbieter | Leistung | Ort | Vertrag |
| --- | --- | --- | --- |
| Hetzner Online GmbH | Server für Anwendung und Datenbank | [Standort des Servers eintragen] | [AVV abschließen] |

Ein KI-Dienst ist nicht beteiligt. In der Betriebsart mit KI liest ein Sprachmodell auf einem Rechner des Auftragsverarbeiters ([Standort]) die Angaben ohne Namen; sie werden dort nicht gespeichert. Der Rechner holt die Aufträge über HTTPS beim Server ab; von außen erreichbar ist er dafür nicht.

## 5. Technische und organisatorische Maßnahmen

- **Zugang Gastgeber:** je Veranstaltung ein eigener, nicht erratbarer Link (192 Bit). Er öffnet nur diese Veranstaltung. Kein Zugriff auf andere Veranstaltungen oder die übrige Seite.
- **Zugang Gäste:** persönlicher Link je Gast; ein Namensschild-Code verrät ohne diesen Link nichts.
- **Vertraulichkeit der Angaben:** Gastgeber und Betreiberoberfläche zeigen nie den Wortlaut von Sätzen. An das Sprachmodell gehen sie ohne Namen. Wer zu wem passt, rechnet eine feste Formel aus; das Modell liefert dafür nur Zahlen. In Anlass und Frage fließt nur, was der Gast angetippt oder freigegeben hat. Bei vorgeschlagenen Begegnungen lesen die Gastgeber beides vor der Freigabe; danach steht es bei den beiden Gästen und auf dem großen Bildschirm. Jeder Gast kann Vorschläge streichen.
- **Trennung:** je Kunde eigene Anwendung, eigene Datenbank, eigene Schlüssel, eigenes Netz.
- **Löschung:** automatisch 24 Stunden nach Ende; jederzeit durch Gast (eigene Angaben) und Gastgeber (ganze Veranstaltung). [Sicherungen des Servers regeln.]
- **Transport:** ausschließlich TLS.
- **Protokolle:** keine Antworten oder Namen in Anwendungsprotokollen.
- **Offen:** kein Protokoll, wer wann als Gastgeber zugegriffen hat; keine getrennte Testumgebung; kein Notfall- und Meldeprozess schriftlich. [Ergänzen.]

## 6. Pflichten des Auftragsverarbeiters (Kurzfassung für den Vertrag)

Verarbeitung nur auf dokumentierte Weisung; Vertraulichkeit; Unterstützung bei Betroffenenrechten und Meldepflichten; Meldung von Verletzungen binnen [24/48] Stunden; neue Unterauftragsverarbeiter nur nach Information mit Widerspruchsrecht; Löschung nach Ende; Nachweise auf Anfrage. [Vertragstext durch Anwalt.]

## 7. Information der Gäste

Der Text unter `/treffen/datenschutz` ist der Entwurf der Datenschutzhinweise. Der Kunde ergänzt in der Einladung seine Kontaktstelle. Rechtsgrundlagen dort: Einwilligung für die eigenen Angaben, berechtigtes Interesse für Name und Bildschirm. [Prüfen, insbesondere für Beschäftigte des Kunden.]
