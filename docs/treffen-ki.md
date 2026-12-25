# Zwirn (Treffen): Wie aus Fragebögen Verbindungen werden

Stand: 18. Dezember 2026.

## Woher die Informationen kommen

1. Die Gastgeber legen die Veranstaltung an und fügen die Gästeliste ein: Name und, wer mag, die „Welt“ (Branche, Bereich, Ort). Zwei Spalten aus Excel lassen sich direkt einfügen; Beispiele liegen in `docs/beispiele/treffen-gaestelisten.xlsx`.
2. Jeder Gast bekommt mit der Einladung seinen persönlichen Link (`/g/…`, Knopf „Alle Namen mit Links kopieren“ für den Serienbrief).
3. Dort führt der Gast freiwillig vier Satzanfänge weiter („Ich könnte stundenlang reden über …“) und gibt je Satz frei, ob man ihn darauf ansprechen darf. Voreingestellt ist nichts: Die Freigabe ist eine Einwilligung. Speichern ist die Einwilligung für alles Übrige; löschen kann er jederzeit selbst.
   Ist eine Antwort sehr kurz, fragt das Formular einmal nach. Nach dem Speichern bekommt der Gast in der Betriebsart „KI-Dienst“ sofort eine Kostprobe zurück: eine Frage, die andere ihm stellen könnten, geschrieben nur aus Freigegebenem und nur für ihn (`kostprobeAuftrag` in `lib/treffen-saal.ts`). Sie wird nicht gespeichert. In der Betriebsart „eigener Rechner“ gibt es keine, weil dort niemand sofort antwortet.
4. Sonst fließt nichts ein: kein LinkedIn-Abruf, keine Recherche, keine Angaben Dritter.

## Drei Betriebsarten je Veranstaltung

| Art | Fragebogen | Wer liest | Frage beim Scan |
| --- | --- | --- | --- |
| Ohne KI | nein | niemand | feste Liste |
| KI auf eigenem Rechner (Standard) | ja | Qwen auf dem Mac Studio, vorab | für übernommene Verbindungen geschrieben, sonst feste Liste |
| KI-Dienst (Claude) | ja | Claude von Anthropic (USA): alle Fragebögen auf einmal, ohne Namen | für jede Verbindung geschrieben; für andere Paare beim Scan, ein Drittel aus der Liste |

## Der Motor auf eigenem Rechner (`lib/treffen-wahl.ts`, `lib/treffen-auftrag.ts`)

Ziel: unerwartete, aber anschlussfähige Begegnungen. Wer zu wem passt, entscheiden Regeln, kein Modell. Das Modell liest nur (ohne Namen) und schreibt Fragen.

1. **Lesen (Modell, ohne Namen).** Pro Gast ein Auftrag: Aus den Antworten werden Stichworte in drei Fächern notiert: was jemanden begeistert, was er sucht, was er kann. Jedes Stichwort bekommt einen Bereich aus einer festen Liste. Ob ein Stichwort genannt werden darf, leitet der Server aus der Freigabe der Antwort ab, nicht das Modell.
2. **Bewerten (Regeln).** Jedes Paar bekommt eine Stärke von 0 bis 100. Es zählen: Suche trifft Können (am meisten), gemeinsame Leidenschaft, Leidenschaft trifft Können, schwächer gemeinsame Suche oder gleiches Können, zuletzt nur derselbe Bereich. Seltenes zählt mehr als etwas, das der halbe Saal teilt. Verschiedene Welten geben einen Bonus, dieselbe Welt einen Abschlag. Verschiedenheit allein ergibt null.
3. **Regler (Gastgeber).** „Verbindungen pro Gast“ (1 bis 10) und „Mindeststärke“ (0 bis 100). Eine Vorschau zeigt sofort, wie viele Verbindungen entstünden und wie viele Gäste ohne blieben. Die stärksten Paare zuerst, bis jeder Gast sein Höchstmaß hat.
4. **Fragen (Modell, ohne Namen).** Pro Verbindung drei Fragen, nur aus dem, was beide freigegeben haben, plus dem Anlass (z. B. „Beide: Langlauf“). Nicht freigegebene Antworten wirken nur in der Bewertung mit und erscheinen weder im Anlass noch in der Frage.
5. **Werkstatt (Gastgeber).** Zu jedem Paar: Stärke, Anlass, Frage. Die Frage lässt sich ändern, gegen eine Alternative tauschen, neu schreiben lassen oder selbst tippen. Erst Übernommenes erscheint auf dem Bildschirm, beim Gast und beim Scan.
6. **Freiheit des Gastes.** Auf seiner Seite sieht er die Vorschläge als Angebote mit Anlass und kann jeden streichen. Gestrichenes verschwindet für beide.

Ändert oder löscht ein Gast seine Antworten, verschwinden sein gelesenes Profil und die daraus entstandenen Vorschläge und Fragen.

## Der Weg über den KI-Dienst (`lib/treffen-saal.ts`)

Ziel ist dasselbe, der Weg ein anderer: keine Stichworte, keine Regeln, keine Punkte. Ein starkes Modell (Claude Opus 5.5) liest alle Fragebögen einer Veranstaltung auf einmal, begreift die Menschen dahinter und schlägt vor, zwischen wem ein Gespräch lohnt. Das soll anregen, nicht vollständig sein.

1. **Saal lesen (ein Aufruf).** Hinaus gehen alle Antworten der Gäste, die eingewilligt haben, mit dem Vermerk, ob sie freigegeben sind. Keine Namen: Gäste sind Nummern, ihre „Welt“ wird zu „Gruppe 1, 2, …“. Zurück kommen nur Paare von Nummern mit einer Einschätzung von 1 bis 3. Kein Wort aus einem Fragebogen kann auf diesem Weg jemanden erreichen. Der Server prüft die Nummern, lässt Doppelte und schon vorhandene Paare weg und hält das Höchstmaß je Gast ein (Regler „Höchstens pro Gast“).
2. **Für jedes Paar schreiben (ein Aufruf je Paar, vier gleichzeitig).** Hinaus geht nur, was diese beiden freigegeben haben. Zurück kommen der Anlass (höchstens 80 Zeichen) und drei Fragen. Was nicht freigegeben ist, kann darin nicht vorkommen, weil das Modell es an dieser Stelle nie gesehen hat. Hat einer der beiden nichts freigegeben, bleibt der Anlass leer.
3. **Werkstatt und Gast** wie beim Weg auf eigenem Rechner: Die Gastgeber gehen die Vorschläge durch, ändern Fragen, übernehmen oder verwerfen; der Gast kann jeden Vorschlag streichen.

Der Preis der Trennung in zwei Schritte: Trägt eine Verbindung vor allem über nicht freigegebene Antworten, wird ihre Frage allgemeiner. Dafür gilt das Versprechen an die Gäste ohne Vertrauen auf eine Anweisung.

Die Arbeit läuft im Server selbst, nach dem Knopf „Begegnungen vorschlagen“, und geht nach einem Neustart weiter, sobald die Gastgeber ihre Veranstaltung wieder öffnen. Der Abholer auf dem Mac Studio bekommt von solchen Veranstaltungen nichts. Ein zweites „Begegnungen vorschlagen“ ersetzt, was noch nicht übernommen ist; Übernommenes bleibt und zählt mit. Nötig ist `ANTHROPIC_API_KEY`; fehlt er, meldet der Knopf das.

### Geprüft am 18.12.2026, und was nicht

Mit den 40 erfundenen Gästen des Prüfsatzes (34 gewollte Paare, 11 Fallen wie „Go“ als Brettspiel und als Programmiersprache), höchstens drei Vorschläge je Gast. **Die Schnittstelle von Anthropic war bei diesem ersten Durchlauf nicht im Spiel**, weil kein Schlüssel vorlag (der Lauf mit Schlüssel steht im Nachtrag unten): Für sie stand ein Claude-Opus-Agent ein, der genau die Anweisungen und Eingaben aus `lib/treffen-saal.ts` bekam. Ein Durchlauf.

| | Qwen 4 mit Regeln (Mindeststärke 40) | Claude liest den Saal |
| --- | --- | --- |
| gewollte Paare gefunden | 16 bis 18 von 34 | 26 von 34 |
| Vorschläge, die auf der Liste stehen | 76 bis 80 % | 26 von 26 |
| Fallen | 1 bis 2 von 11 | 0 von 11 |
| über Gruppen hinweg | nicht gezählt | 20 von 26 |

Es kamen 26 Vorschläge. Zwei Gäste blieben ohne, kein Gast bekam mehr als zwei. Für die 26 Paare kamen 78 Fragen; die Prüfung nahm alle an, keine war länger als 160 Zeichen, zwei Paare blieben ohne Anlass. Beispiele: „Beide: Go – schwarze und weiße Steine, 361 Schnittpunkte“ mit „Was ist für dich anders, wenn jemand echt dir gegenüber am Brett sitzt statt online?“; „Früh, spät, nachts: Schichtpläne, die sich gerecht anfühlen sollen“ mit „Wie entscheidet sich bei euch, wer an Heiligabend arbeitet?“.

Der Ablauf lief danach in der gebauten App mit echter Datenbank gegen einen lokalen Platzhalter, der die Schnittstelle nachstellt und diese Antworten abspielt: Knopf in der Werkstatt, ein Aufruf für den Saal (40 Gäste, kein Name in der Anfrage), 26 Aufrufe für Paare (in jedem nur Freigegebenes), 26 Vorschläge mit Anlass und Fragen auf der Seite, „Neue Fragen schreiben lassen“ für ein Paar, Weiterarbeiten nach einem abgebrochenen Server.

**Nachtrag, 18.12.2026 abends: ein Lauf über die echte Schnittstelle.** Auf dem Server von E23, mit Schlüssel, dieselben 40 erfundenen Gäste, höchstens drei je Gast. Anthropic nahm die Anfrage so an (`claude-opus-5-5`, gestreamt, Ausweichmodell, Denkaufwand). Der Saal war nach weniger als einer Minute gelesen, alle Fragen standen nach weniger als zwei Minuten; kein Auftrag brauchte einen zweiten Versuch.

| | Platzhalter (oben) | echte Schnittstelle |
| --- | --- | --- |
| Vorschläge | 26 | 27 |
| davon auf der Liste | 26 | 25 |
| gewollte Paare gefunden | 26 von 34 | 25 von 34 |
| Fallen | 0 von 11 | 0 von 11 |
| über Gruppen hinweg | 20 | 21 |
| Gäste ohne Vorschlag | 2 | 2 |

Die zwei Vorschläge außerhalb der Liste sind keine Fallen und vertretbar („Ein Fachwerkhaus von 1740 und einer, der Holztechnik unterrichtet“; „Einrad und Zirkuswagen – und beide ein großes Ziel bis zum Frühjahr“). 81 Fragen, keine über 160 Zeichen, jedes Paar mit Anlass; der längste Anlass hatte 84 Zeichen statt der verlangten 80. Beispiele: „Gerechte Schichtpläne: in Halle 2 nach vier Anläufen, im Pflegeheim noch offen“ mit „Welcher Dienst ist bei euch der, um den sich keiner reißt, und wie kommt trotzdem jemand dazu?“; „Ein Welpe, der Fußleisten frisst, und jemand, der Hunde und ihre Leute kennt“ mit „Wer erzieht im ersten Jahr eigentlich wen, der Mensch den Hund oder der Hund den Menschen?“.

Nicht geprüft:

- Die Liste gewollter Paare stammt von Claude, die Vorschläge auch. Dass beide übereinstimmen, heißt weniger, als die Zahlen nahelegen. Ob die Fragen gut sind, hat kein Mensch beurteilt.
- Kosten. Geschätzt nach Listenpreis (Opus 5.5: 4 $ je Million Token hinein, 20 $ heraus): wenige Dollar für 40 Gäste, bei 400 Gästen grob das Zehnfache. Der Verbrauch des Laufs steht in der Konsole von Anthropic; Zwirn zeichnet ihn nicht auf.
- Ein Lauf ist ein Lauf. Wie stark die Vorschläge von Mal zu Mal schwanken, ist nicht gemessen.
- Säle mit mehreren hundert Gästen. Die Eingabe passt in ein Fenster; ob die Auswahl dann noch trägt, ist offen.

## Welches Modell auf eigenem Rechner

Voreingestellt ist Qwen 3.8 über Ollama. Wahlweise arbeitet der Abholer mit Qwen 4 (35B-A3B) über llama.cpp. Dann liest das Modell mit einem für Zwirn nachtrainierten Adapter und ohne Nachdenken; die Fragen schreibt es ohne Adapter und mit Nachdenken.

Verglichen am 17.12.2026 an 40 erfundenen Gästen mit 34 gewollten Paaren (Mindeststärke 40) und 24 Paaren mit je drei Fragen. „Brauchbar“: Zwei Prüfer, die die Modelle nicht kannten, würden die Frage beide ohne Änderung freigeben.

| | Qwen 3.8 | Qwen 4, wie eingebaut |
| --- | --- | --- |
| gewollte Paare gefunden | 7 von 34 | 16 bis 18 von 34 |
| richtige unter den Vorschlägen | 50 % | 76 bis 80 % |
| Lesen je Gast | 107 s | 2 s |
| Fragen je Paar | 109 s | 20 s |
| brauchbare Fragen | 19 von 72 | 20 von 72 |
| Paare mit mindestens einer brauchbaren Frage | 13 von 24 | 18 von 24 |

Einschränkungen: Qwen 3.8 lief einmal, das Lesen mit Qwen 4 dreimal. Trainingsdaten und Prüfsatz folgen denselben Wortregeln, mit echten Gästen kann der Vorsprung kleiner sein. Bei der Zahl brauchbarer Fragen ist der Unterschied Zufall. Mit perfekten Stichworten fänden die Regeln 31 der 34 Paare; was fehlt, sind meist verschiedene Wörter für dasselbe („Ahnenforschung“ und „Genealogie“).

Trainiert wurde mit 553 erfundenen Beispielen. Adapter, Daten und Messwerte liegen auf dem Mac Studio unter `~/Zwirn-Qwen4/v1`, nicht in diesem Repository. Ändern sich die Anweisungen fürs Lesen in `lib/treffen-wahl.ts`, passt der Adapter nicht mehr sicher dazu: neu messen.

## Einrichten auf dem Mac Studio

Siehe `worker/README.md`, Abschnitt „Fragebögen der Treffen“. Kurz: `sh worker/install-treffen.sh`. Läuft dort schon der Leser der Wand, wird dessen Schlüssel übernommen und auf Vercel ist nichts zu tun.

Zeitbedarf grob: ein Auftrag pro Gast plus einer pro Verbindung. Gemessen am 17.12.2026 mit `qwen3.8:27b-q8_0` und Nachdenken, auf einem Mac Studio, der nebenher anderes rechnete: 26 bis 203 Sekunden je Auftrag, im Schnitt knapp zwei Minuten. 50 Gäste mit bis zu drei Verbindungen sind rund 125 Aufträge, also etwa vier Stunden. 400 Gäste sind rund 1000 Aufträge, also mehr als ein Tag. Große Veranstaltungen mehrere Tage vorher lesen lassen.

## Was noch offen ist

- Das echte Modell ist nur mit acht erfundenen Fragebögen geprüft. Die Stichworte waren brauchbar, die Fragen gemischt: einzelne klangen schief oder passten nur in eine Richtung. Ohne Nachdenken geht es viel schneller, aber die Fragen wurden deutlich schlechter.
- Wörter unter fünf Buchstaben gelten nur bei genauer Gleichheit als dasselbe Thema: „Chor“ und „Kirchenchor“ zählen nur über den Bereich (Stärke 28, unter der Voreinstellung 40).
- Gleiche Themen erkennt der Motor über Wortgleichheit und Wortanfänge („Langlauf“ und „Skilanglauf“ ja, „Angeln“ und „Fliegenfischen“ nur über den Bereich). Besser wären Embeddings auf dem Mac.
- Die Gewichte der Regeln sind gesetzt, nicht gemessen. Nach den ersten echten Veranstaltungen nachstellen.
- Die Gastgeber lesen jetzt Anlass und Frage und damit mittelbar, was beide freigegeben haben. Das steht so auf der Gästeseite und im Datenschutzhinweis.
- Seit 18.12.2026 stehen Anlass und Frage eines übernommenen Vorschlags auch auf dem großen Bildschirm (vorher dort nur allgemeine Fragen). Die Zusage an die Gäste ist entsprechend geändert.
