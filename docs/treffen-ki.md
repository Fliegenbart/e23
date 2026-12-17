# Treffen: Wie aus Fragebögen Verbindungen werden

Stand: 17. Dezember 2026.

## Woher die Informationen kommen

1. Die Gastgeber legen die Veranstaltung an und fügen die Gästeliste ein: Name und, wer mag, die „Welt“ (Branche, Bereich, Ort). Zwei Spalten aus Excel lassen sich direkt einfügen; Beispiele liegen in `docs/beispiele/treffen-gaestelisten.xlsx`.
2. Jeder Gast bekommt mit der Einladung seinen persönlichen Link (`/g/…`, Knopf „Alle Namen mit Links kopieren“ für den Serienbrief).
3. Dort füllt der Gast freiwillig vier Fragen aus und gibt je Antwort frei, ob sie ein Gesprächseinstieg sein darf. Speichern ist die Einwilligung; löschen kann er jederzeit selbst.
4. Sonst fließt nichts ein: kein LinkedIn-Abruf, keine Recherche, keine Angaben Dritter.

## Drei Betriebsarten je Veranstaltung

| Art | Fragebogen | Wer liest | Frage beim Scan |
| --- | --- | --- | --- |
| Ohne KI | nein | niemand | feste Liste |
| KI auf eigenem Rechner (Standard) | ja | Qwen auf dem Mac Studio, vorab | für vorgeschlagene Paare geschrieben, sonst feste Liste |
| KI-Dienst beim Scan | ja | wie oben, zusätzlich Anthropic (USA) beim Scan | für jedes Paar geschrieben, ein Drittel aus der Liste |

## Der Algorithmus (`lib/treffen-wahl.ts`, `lib/treffen-auftrag.ts`)

Ziel: unerwartete, aber anschlussfähige Begegnungen. Das Modell entscheidet nur zwei kleine Dinge, alles andere ist prüfbarer Code.

1. **Vorauswahl ohne KI.** Für jeden Gast mit Fragebogen werden bis zu 30 andere zusammengestellt: ein Drittel, deren Antworten seltene Wörter mit seinen teilen, der Rest gelost, überwiegend aus anderen Welten. So bleibt Raum für Zufall, und bei 400 Gästen muss das Modell nicht 80 000 Paare lesen.
2. **Wahl durch das Modell.** Es liest die Antworten des Gastes und der 30 anderen, ohne Namen, und wählt höchstens vier, mit Stärke 1 bis 5 und einer von drei Arten: Suche trifft Erfahrung, gemeinsames Thema, Brücke zwischen zwei Welten. Verschiedenheit allein reicht nicht.
3. **Paare ohne KI.** Die Wahlen aller Gäste werden zusammengezählt. Gegenseitige Wahl und verschiedene Welten zählen mehr, eine einzelne schwache Wahl reicht nicht. Die stärksten Paare zuerst, höchstens zwei pro Gast; der dritte Platz bleibt für Zufall oder die Gastgeber.
4. **Frage durch das Modell.** Für jedes gewählte Paar schreibt es eine Frage, nur aus dem, was beide freigegeben haben.
5. **Freigabe durch die Gastgeber.** Sie sehen Paar, Art und Stärke, nie Antworten oder die Frage, und übernehmen oder verwerfen. Erst dann erscheint die Verbindung auf dem Bildschirm und die Frage beim Scan.

Zieht ein Gast seine Antworten zurück, verschwinden die daraus gelesenen Vorschläge und Fragen.

## Einrichten auf dem Mac Studio

Siehe `worker/README.md`, Abschnitt „Fragebögen der Treffen“. Kurz: `sh worker/install-treffen.sh`. Läuft dort schon der Leser der Wand, wird dessen Schlüssel übernommen und auf Vercel ist nichts zu tun.

Zeitbedarf grob: ein Auftrag pro Gast plus einer pro Paar. Bei 400 Gästen sind das rund 800 Aufträge; mit Nachdenken des Modells mehrere Stunden. Also am Vortag lesen lassen.

## Was noch offen ist

- Mit dem echten Modell ist der Ablauf noch nicht gelaufen, nur mit einem Platzhalter-Modell. Die Qualität der Vorschläge ist deshalb unbewiesen.
- Die Vorauswahl über gemeinsame Wörter ist grob. Besser wären Embeddings auf dem Mac.
- Die Gastgeber können die geschriebenen Fragen nicht gegenlesen, weil sie aus Antworten stammen. Das schützt die Gäste, nimmt aber eine Kontrolle weg.
