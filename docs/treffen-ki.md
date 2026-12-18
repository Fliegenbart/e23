# Zwirn (Treffen): Wie aus Fragebögen Verbindungen werden

Stand: 18. Dezember 2026.

## Woher die Informationen kommen

1. Die Gastgeber legen die Veranstaltung an und fügen die Gästeliste ein: Name und, wer mag, die „Welt“ (Branche, Bereich, Ort). Zwei Spalten aus Excel lassen sich direkt einfügen; Beispiele liegen in `docs/beispiele/treffen-gaestelisten.xlsx`.
2. Jeder Gast bekommt mit der Einladung seinen persönlichen Link (`/g/…`, Knopf „Alle Namen mit Links kopieren“ für den Serienbrief).
3. Dort füllt der Gast freiwillig vier Fragen aus und gibt je Antwort frei, ob sie ein Gesprächseinstieg sein darf. Speichern ist die Einwilligung; löschen kann er jederzeit selbst.
4. Sonst fließt nichts ein: kein LinkedIn-Abruf, keine Recherche, keine Angaben Dritter.

## Drei Betriebsarten je Veranstaltung

| Art | Fragebogen | Wer liest | Frage beim Scan |
| --- | --- | --- | --- |
| Ohne KI | nein | niemand | feste Liste |
| KI auf eigenem Rechner (Standard) | ja | Qwen auf dem Mac Studio, vorab | für übernommene Verbindungen geschrieben, sonst feste Liste |
| KI-Dienst beim Scan | ja | wie oben, zusätzlich Anthropic (USA) beim Scan | für jedes Paar geschrieben, ein Drittel aus der Liste |

## Der Motor (`lib/treffen-wahl.ts`, `lib/treffen-auftrag.ts`)

Ziel: unerwartete, aber anschlussfähige Begegnungen. Wer zu wem passt, entscheiden Regeln, kein Modell. Das Modell liest nur (ohne Namen), sagt, welche Stichworte dasselbe meinen, und schreibt Fragen.

1. **Lesen (Modell, ohne Namen).** Pro Gast ein Auftrag: Aus den Antworten werden Stichworte in drei Fächern notiert: was jemanden begeistert, was er sucht, was er kann. Jedes Stichwort bekommt einen Bereich aus einer festen Liste. Ob ein Stichwort genannt werden darf, leitet der Server aus der Freigabe der Antwort ab, nicht das Modell.
2. **Zusammenführen (Modell, ohne Namen und ohne Antworten).** Sind alle Fragebögen gelesen, bekommt das Modell einmal je Veranstaltung die Liste aller Stichworte mit ihrem Bereich und nennt die, die dieselbe Sache meinen („Ahnenforschung“ und „Genealogie“). Der Server nimmt nur Gruppen aus Stichworten an, die er selbst geschickt hat, jedes höchstens einmal, höchstens zehn je Gruppe. Die Gruppen wirken nur in der Bewertung: Jeder Gast behält sein eigenes Wort, und was nicht freigegeben ist, wird weiterhin nicht genannt. Über 300 Stichworte wird die Liste nach Bereichen geteilt. Ändert oder löscht ein gelesener Gast seine Antworten oder wird er entfernt, verfallen die Gruppen sofort und werden neu gebildet. Scheitert der Auftrag, gelten die Regeln allein, wie zuvor.
3. **Bewerten (Regeln).** Jedes Paar bekommt eine Stärke von 0 bis 100. Es zählen: Suche trifft Können (am meisten), gemeinsame Leidenschaft, Leidenschaft trifft Können, schwächer gemeinsame Suche oder gleiches Können, zuletzt nur derselbe Bereich. Seltenes zählt mehr als etwas, das der halbe Saal teilt. Verschiedene Welten geben einen Bonus, dieselbe Welt einen Abschlag. Verschiedenheit allein ergibt null.
4. **Regler (Gastgeber).** „Verbindungen pro Gast“ (1 bis 10) und „Mindeststärke“ (0 bis 100). Eine Vorschau zeigt sofort, wie viele Verbindungen entstünden und wie viele Gäste ohne blieben. Die stärksten Paare zuerst, bis jeder Gast sein Höchstmaß hat.
5. **Fragen (Modell, ohne Namen).** Pro Verbindung drei Fragen, nur aus dem, was beide freigegeben haben, plus dem Anlass (z. B. „Beide: Langlauf“). Nicht freigegebene Antworten wirken nur in der Bewertung mit und erscheinen weder im Anlass noch in der Frage.
6. **Werkstatt (Gastgeber).** Zu jedem Paar: Stärke, Anlass, Frage. Die Frage lässt sich ändern, gegen eine Alternative tauschen, neu schreiben lassen oder selbst tippen. Erst Übernommenes erscheint auf dem Bildschirm, beim Gast und beim Scan.
7. **Freiheit des Gastes.** Auf seiner Seite sieht er die Vorschläge als Angebote mit Anlass und kann jeden streichen. Gestrichenes verschwindet für beide.

Ändert oder löscht ein Gast seine Antworten, verschwinden sein gelesenes Profil und die daraus entstandenen Vorschläge und Fragen.

## Welches Modell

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

### Gleiche Themen zusammenführen

Seit dem 18.12.2026 führt das Modell nach dem Lesen Stichworte zusammen, die dasselbe meinen (Schritt 2 oben). Es arbeitet dabei wie beim Fragenschreiben: ohne Adapter, mit Nachdenken. Gemessen am selben Prüfsatz mit den drei Leseläufen vom Vortag, jeder zweimal zusammengeführt, und einem vierten Durchlauf über Datenbank und Abholer:

| | nur Regeln | mit Zusammenführen |
| --- | --- | --- |
| gewollte Paare gefunden, drei Leseläufe | 16 bis 18 von 34 | 19 bis 21 von 34 |
| richtige unter den Vorschlägen | 76 bis 80 % | 78 bis 83 % |
| Fallen (gleiches Wort, andere Sache) | 1 bis 2 von 11 | unverändert |
| vierter Durchlauf, neu gelesen | 15 von 34 | 17 von 34 |
| Dauer je Veranstaltung (rund 105 Stichworte) | | 49 bis 139 s |

Ein Paar kam hinzu, das nicht als gewollt geführt ist: einer kann Förderanträge, einer sucht Fördermittel. An 424 Stichworten aus den Trainingsdaten fand das Modell in drei Läufen 20 bis 25 von 38 bekannten Doppelnamen und fasste drei bis vier weitere Paare zusammen, alle vertretbar („Friseurhandwerk“ und „Haareschneiden“); das dauerte zwei Minuten.

Einschränkungen: Die Anweisung wurde an den Trainingsdaten entwickelt, der Prüfsatz war aber vom Vortag bekannt, und nach der ersten Messung daran wurde eine Regel berichtigt (eine Gruppe verbindet nur genau ihre Wörter, nicht was ihnen ähnelt; das nahm ein falsches Paar weg). Das Modell ist vorsichtig: Lockere Entsprechungen („Bücher“ und „Lesen“, „Wohnmobil“ und „Camping“) lässt es getrennt, und in langen Listen übersieht es auch Offensichtliches („Bahnreisen“ und „Zugreisen“). Welche Gruppen entstehen, schwankt von Lauf zu Lauf. Ein Wort, das Gäste in verschiedenen Bereichen genannt haben („Bank“), zeigt die Liste mit allen Bereichen; fasst das Modell es trotzdem mit einem anderen zusammen, gilt das für alle, die es geschrieben haben. Der vierte Durchlauf lief vor dieser letzten Änderung an der Anweisung. Mit Qwen 3.8 ist der Schritt nicht gemessen.

Trainiert wurde mit 553 erfundenen Beispielen. Adapter, Daten und Messwerte liegen auf dem Mac Studio unter `~/Zwirn-Qwen4/v1`, nicht in diesem Repository. Ändern sich die Anweisungen fürs Lesen in `lib/treffen-wahl.ts`, passt der Adapter nicht mehr sicher dazu: neu messen.

## Einrichten auf dem Mac Studio

Siehe `worker/README.md`, Abschnitt „Fragebögen der Treffen“. Kurz: `sh worker/install-treffen.sh`. Läuft dort schon der Leser der Wand, wird dessen Schlüssel übernommen und auf Vercel ist nichts zu tun.

Zeitbedarf grob: ein Auftrag pro Gast, einer je Veranstaltung fürs Zusammenführen und einer pro Verbindung. Gemessen am 17.12.2026 mit `qwen3.8:27b-q8_0` und Nachdenken, auf einem Mac Studio, der nebenher anderes rechnete: 26 bis 203 Sekunden je Auftrag, im Schnitt knapp zwei Minuten. 50 Gäste mit bis zu drei Verbindungen sind rund 125 Aufträge, also etwa vier Stunden. 400 Gäste sind rund 1000 Aufträge, also mehr als ein Tag. Große Veranstaltungen mehrere Tage vorher lesen lassen.

## Was noch offen ist

- Das echte Modell ist nur mit acht erfundenen Fragebögen geprüft. Die Stichworte waren brauchbar, die Fragen gemischt: einzelne klangen schief oder passten nur in eine Richtung. Ohne Nachdenken geht es viel schneller, aber die Fragen wurden deutlich schlechter.
- Wörter unter fünf Buchstaben gelten nur bei genauer Gleichheit als dasselbe Thema: „Chor“ und „Kirchenchor“ zählen nur über den Bereich (Stärke 28, unter der Voreinstellung 40).
- Gleiche Themen erkennt der Motor über Wortgleichheit und Wortanfänge („Langlauf“ und „Skilanglauf“) und über das Zusammenführen durch das Modell. Die Gastgeber sehen die Gruppen bisher nicht und können sie nicht ändern. Nach „Verbindungen bilden“ wirkt ein späteres Zusammenführen erst beim nächsten Bilden.
- Die Gewichte der Regeln sind gesetzt, nicht gemessen. Nach den ersten echten Veranstaltungen nachstellen.
- Die Gastgeber lesen jetzt Anlass und Frage und damit mittelbar, was beide freigegeben haben. Das steht so auf der Gästeseite und im Datenschutzhinweis.
