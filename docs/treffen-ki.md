# Zwirn: Wie Begegnungen gefunden werden

Stand: 26. Dezember 2026. Ersetzt die beiden früheren Wege (Stichworte mit Regeln; Claude liest den Saal).

## Kurz

Zwirn sagt nicht voraus, wer sich mögen wird. Es sucht Paare, bei denen einer etwas zu erzählen hat, das der andere hören will, oder die etwas Echtes teilen. Eine feste Formel rechnet das aus. Sie bekommt ihre Zahlen aus zwei Quellen: aus dem, was Gäste antippen (ohne KI), und aus einem Formular, das ein Sprachmodell auf einem eigenen Rechner ausfüllt. Welches Modell das ist, ist austauschbar. An einen KI-Dienst geht nichts; einen Weg dorthin gibt es im Programm nicht.

## Was wir von Partnerbörsen übernehmen, und was nicht

Parship lässt rund 80 meist indirekte Fragen beantworten, bildet daraus ein Persönlichkeitsprofil und vergleicht je zwei Profile nach festen Regeln zu „Matchingpunkten“ ([Beschreibung von Parship](https://www.parship.de/wp-content/uploads/2021/07/PBG_Parship_Das-Parship-Prinzip_020721.pdf)). Die Formel ist nicht öffentlich.

- **Übernommen:** ein fester, wiederholbarer Vergleich statt eines Urteils aus dem Bauch einer KI; mehrere Merkmale statt einer Zahl; Gemeinsames und Verschiedenes zählen beide.
- **Nicht übernommen:** der Persönlichkeitstest. Auch mit über hundert Selbstauskünften ließ sich in einer [Studie von 2017](https://journals.sagepub.com/doi/abs/10.1177/0956797617714580) nicht vorhersagen, wer sich zu wem besonders hingezogen fühlt. Für einen Abend ist die Frage ohnehin eine andere: nicht „Passen die zusammen?“, sondern „Haben die sich etwas zu sagen?“

## Woher die Angaben kommen

Der persönliche Link aus der Einladung führt den Gast durch wenige kurze Schritte:

1. **Themen antippen**, von denen er erzählen könnte (bis zu 6 aus 24).
2. **Themen antippen**, auf die er neugierig ist (bis zu 6).
3. **Sätze weiterführen** („Ich könnte stundenlang reden über …“), freiwillig, mit Freigabe je Satz.
4. **Wie er gern redet:** vier Entweder-oder.

Nach dem Speichern bekommt er sofort etwas zurück: wie viele im Raum seine Neugier teilen oder stillen könnten, und eine Frage, die ihm jemand stellen könnte.

## Das Verfahren

### Vier Fäden

| Faden | Bedeutung | Gewicht |
| --- | --- | --- |
| Neugier | Einer will wissen, was der andere kennt. In beide Richtungen gezählt; die zweite zählt zu 60 % dazu. | 0,85 |
| Funke | Beide lieben dieselbe Sache. | 0,80 |
| Weg | Beide haben Ähnliches hinter sich oder vor sich. | 0,55 |
| Antrieb | Beide gehen auf dieselbe Art an verschiedene Dinge heran. | 0,40 |

Jeder Faden hat einen Wert von 0 bis 1. Mehrere Fäden zusammen halten mehr als einer: `1 − (1 − w₁)(1 − w₂)…`. Danach verschieben drei Umstände das Ergebnis um wenige Prozent: ob die beiden ähnlich gern reden, ob sie aus verschiedenen Ecken kommen, und ob jemand lieber Ähnliche oder ganz andere trifft. Heraus kommt eine Stärke von 0 bis 100. Gleiche Angaben ergeben immer dieselbe Zahl. Der ganze Rechenweg steht in `lib/treffen-faden.ts` und braucht kein Modell.

### Woher die Werte kommen

**Vom Brett (ohne KI).** Tippt einer „Garten“ als Erzählthema an und eine andere als Neugier, ist das ein Neugier-Faden. Seltenes zählt mehr als etwas, das der halbe Raum angetippt hat.

**Vom Modell (aus den Sätzen, ohne Namen).** In zwei Schritten, weil ein mittelgroßes Modell einen vollen Raum nicht in einem Zug überblickt:

1. **Stimmen.** Für jeden Gast liest das Modell den Raum und nennt höchstens sechs Gäste, mit denen sich ein Gespräch lohnt, dazu Faden und Stufe (1 bis 3). Jeder Gast ist zweimal dran, beim zweiten Mal in umgekehrter Reihenfolge, damit nicht zählt, wer oben steht.
2. **Probe.** Die aussichtsreichsten Paare (bis zu sechs je Gast) legt Zwirn dem Modell einzeln vor. Es füllt für jedes ein Formular mit fünf Stufen von 0 bis 3 aus.

Den Rechner verlassen nur Nummern und Stufen, nie Text; die Überlegung, die das Modell beim genauen Blick notiert, streicht der Abholer vorher. So kann ein nicht freigegebener Satz mitzählen, ohne dass etwas daraus nach außen gelangt. Was das Modell antwortet, prüft der Server auf Form und Bereich; Unbrauchbares wird noch einmal gefragt und danach übergangen.

Aus beiden Quellen zählt je Paar die stärkere. Räume mit mehr als 100 Gästen liest das Modell in Teilen zu 100; jeder Gast ist dann für jeden Teil zweimal dran.

### Auswahl für den ganzen Raum

Nur die stärksten Paare zu nehmen, versorgt die Beliebten und lässt andere leer ausgehen. Deshalb zwei Durchgänge: erst die stärksten Paare bis zum Höchstmaß je Gast, dann bekommt, wer niemanden hat, den Platz einer schwächeren Verbindung zwischen zweien, die beide noch andere haben. Für diese Gäste darf der Faden bis zu 20 Punkte loser sein.

Die Gastgeber stellen zwei Dinge ein: wie viele Begegnungen je Gast und wie sicher es passen soll (Sicher 70, Ausgewogen 50, Mutig 30).

### Fragen

Erst wenn die Auswahl steht, schreibt das Modell je Paar einen Anlass und drei Fragen. Es sieht dabei nur Freigegebenes. Bis dahin, und wo kein Modell da ist, stehen Fragen aus einem von Hand geschriebenen Vorrat: sechs je Thema, 144 insgesamt (`lib/treffen-vorrat.ts`). Die Gastgeber lesen alles gegen, bevor es jemand sieht.

Tragen die Gastgeber unter „Einstellungen“ Namen ein (freiwillig), bekommt jeder von ihnen für den Abend bis zu drei freigegebene Begegnungen, die er persönlich zusammenbringt. Verteilt wird nach fester Regel, gleichmäßig und auf verschiedene Gäste (`lib/treffen-vorstellen.ts`). Den Satz dafür schreibt das Modell aus Freigegebenem und ohne Namen; die setzt die Seite ein. Ohne Modell steht dort der Anlass. Ist niemand eingetragen, geschieht nichts davon.

Freigeben können die Gastgeber nur, was auf ihrem Bildschirm steht: Kommt in dem Moment eine neue Frage, bleibt der Vorschlag zum Lesen liegen. Freigegebenes überschreibt das Modell nicht mehr. Wer neue Fragen für eine freigegebene Begegnung will, zieht sie damit zurück.

Was verworfen oder von einem Gast gestrichen wurde, schlägt keine spätere Suche und kein Los wieder vor. Ergänzt ein Gast etwas, bleiben seine Begegnungen; ändert er einen freigegebenen Satz oder nimmt ein Thema weg, verschwinden sie, weil Anlass oder Frage darauf beruhen können.

Beim Scannen gilt der Reihe nach: die vorbereitete Frage; eine, die das eigene Modell in dem Moment schreibt (höchstens 5 Sekunden); eine aus dem Vorrat zum Thema; eine allgemeine.

## Welche KI, und wie man sie austauscht

Das Modell muss ein kurzes JSON-Formular auf Deutsch ausfüllen und Fragen schreiben können. Der Abholer (`worker/e23-treffen-worker.py`) spricht das Chat-Format von OpenAI (llama.cpp, vLLM, LM Studio) und Ollama. Ein anderes Modell ist eine andere Adresse in der Konfiguration; Formel, Gewichte und Auswahl bleiben gleich. Die Trefferquote hängt trotzdem am Modell: neu messen, bevor man wechselt.

Der frühere, für Zwirn nachtrainierte Adapter wird nicht mehr gebraucht.

## Gemessen am 26.12.2026

Qwen 4 (35B-A3B, Q8_0) über llama.cpp auf dem Mac Studio, höchstens drei Begegnungen je Gast. Alle Gäste erfunden. „Gewollt“: Paare, die vorher als lohnend festgelegt wurden. „Fallen“: Paare, die nur dem Wort nach passen (Go als Brettspiel und als Programmiersprache).

**Alter Raum**, 40 Gäste, nur Sätze, 34 gewollte Paare, 11 Fallen:

| | Vorschläge | gewollte gefunden | Fallen | ohne Begegnung |
| --- | --- | --- | --- | --- |
| früher: Stichworte, Regeln, Adapter | – | 16 bis 21 | 1 bis 2 | – |
| früher: Claude liest den Saal | 26 bis 27 | 25 bis 26 | 0 | 2 |
| **jetzt, Ausgewogen** | 41 | 26 | 0 | 1 |
| jetzt, Sicher | 31 | 24 | 0 | 2 |

**Neuer Raum**, 48 Gäste mit Brett und Sätzen, 45 gewollte Paare (26 davon eindeutig), 11 Fallen, Ausgewogen:

| | Vorschläge | gewollte gefunden (eindeutige) | Fallen | ohne Begegnung |
| --- | --- | --- | --- | --- |
| nur Brett, ganz ohne KI | 41 | 16 (9) | 0 | 6 |
| nur Sätze | 37 | 23 (16) | 2 | 2 |
| **beides** | 48 | 26 (17) | 2 | 1 |

Dauer: Suche für 40 Gäste rund fünf Minuten, für 24 Gäste rund drei. Die Fragen kommen danach, je nach Auslastung des Rechners 15 bis 100 Sekunden je Paar bei drei gleichzeitig.

Was diese Zahlen nicht sagen:

- Am alten Raum wurde entwickelt. Den neuen haben wir beim Suchen nach Fehlern angesehen; ganz unberührt ist er also auch nicht.
- Die Listen gewollter Paare hat eine KI aufgestellt. Ein Vorschlag außerhalb der Liste ist nicht automatisch falsch, einer auf der Liste nicht automatisch ein gutes Gespräch.
- Es sind einzelne Läufe. Wie stark die Ergebnisse schwanken, ist nicht gemessen.
- Kein echter Gast hat bisher so einen Vorschlag bekommen. Der Rückblick nach dem Abend (wie viele Fragen gut ankamen, je Faden) ist dafür da, die Gewichte später an echten Abenden zu prüfen.

Ausprobiert und verworfen: das Modell bei der Probe nachdenken lassen. Sechsmal so langsam, nicht besser.

## Was noch offen ist

- Räume mit mehreren hundert Gästen sind nicht mit einem Modell gelaufen. Hochgerechnet aus den Messungen oben brauchen 400 Gäste mehrere Stunden; die Suche dann am Vortag starten.
- Die Gewichte sind gesetzt und an erfundenen Räumen geprüft, nicht an echten.
- Einrichten: `worker/README.md` und `deploy/zwirn/README.md`.
