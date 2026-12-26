import type { ThemaId } from "./treffen-karte.ts";

/**
 * Written by hand, three and three for every topic of the board. They are
 * all there is where no language model is in use, and they stand in while
 * one is still writing.
 *
 * kenner: for someone who tapped the topic as their own.
 * alle:   for a pair where one knows and the other is curious. Nobody knows
 *         who will ask, so both must be able to answer.
 */
export const VORRAT: Record<ThemaId, { kenner: [string, string, string]; alle: [string, string, string] }> = {
  kueche: {
    kenner: ["Welches Gericht hast du so oft versucht, bis es endlich deins war?", "Wer hat dir das Kochen beigebracht, und was hat er dabei verschwiegen?", "Was hast du mal serviert und gehofft, dass niemand nachfragt?"],
    alle: ["Welches Essen schmeckt für dich nach Kindheit?", "Für wen würdest du dich einen ganzen Tag in die Küche stellen?", "Welches Rezept sollte in deiner Familie nie verloren gehen?"],
  },
  garten: {
    kenner: ["Was wächst bei dir, obwohl es das eigentlich gar nicht dürfte?", "Welche Pflanze hat dich schon richtig Nerven gekostet?", "Wann im Jahr stehst du am liebsten einfach nur da und schaust?"],
    alle: ["Was würdest du anbauen, wenn der Platz keine Rolle spielt?", "An welchen Garten deiner Kindheit erinnerst du dich noch?", "Wobei fällt dir das Warten leicht, und wobei überhaupt nicht?"],
  },
  tiere: {
    kenner: ["Welches Tier hat dich erzogen, statt umgekehrt?", "Was hat ein Tier bei dir schon mal gründlich durcheinandergebracht?", "Was siehst du deinen Tieren an, was sonst keiner merkt?"],
    alle: ["Von welchem Tier hast du schon mal etwas gelernt?", "Welches Tier würdest du gern einen Tag lang begleiten?", "Welches Tier hättest du als Kind unbedingt haben wollen?"],
  },
  natur: {
    kenner: ["Welcher Fund war so schön, dass du ihn sofort jemandem zeigen musstest?", "Wohin gehst du, wenn du sicher etwas entdecken willst?", "Wann bist du zuletzt nur dafür viel zu früh aufgestanden?"],
    alle: ["Wann hast du zuletzt draußen etwas gesehen und bist einfach stehen geblieben?", "Wo ist es nachts am schönsten dunkel?", "Was draußen würdest du gern beim Namen kennen?"],
  },
  berge: {
    kenner: ["Auf welchem Weg wolltest du umkehren und bist froh, dass du es nicht getan hast?", "Was steckt immer in deinem Rucksack, obwohl es niemand vernünftig findet?", "Welche Begegnung unterwegs hast du nie vergessen?"],
    alle: ["Welchen Weg würdest du gern einmal von Anfang bis Ende gehen?", "Mit wem könntest du drei Tage wandern, ohne dass es schwierig wird?", "Worüber denkst du nach, wenn du lange gehst?"],
  },
  wasser: {
    kenner: ["Wann hat dir das Wasser mal gezeigt, wer hier das Sagen hat?", "An welche Stelle am Wasser fährst du immer wieder zurück?", "Was verstehst du auf dem Wasser, was du an Land vergisst?"],
    alle: ["Welches Meer, welcher See oder Fluss gehört ein bisschen dir?", "Wohin würdest du ablegen, wenn morgen ein Boot bereitläge?", "Was am Wasser macht dich ruhig, und was macht dir Respekt?"],
  },
  ausdauer: {
    kenner: ["An welchen Kilometer denkst du heute noch?", "Womit überredest du dich an Tagen, an denen gar nichts geht?", "Auf welcher Strecke würdest du jemanden mitnehmen, der sonst nie mitkommt?"],
    alle: ["Wann hast du zuletzt länger durchgehalten, als du dir zugetraut hättest?", "Was treibt dich an, wenn niemand zusieht?", "Welche Strecke möchtest du einmal aus eigener Kraft schaffen?"],
  },
  mannschaft: {
    kenner: ["Welche Niederlage erzählt ihr euch heute noch?", "Welche Aufgabe im Verein bleibt immer an dir hängen?", "Wer hat dich damals mitgenommen, und warum bist du geblieben?"],
    alle: ["Welche Rolle übernimmst du in einer Gruppe, ohne dass dich jemand fragt?", "Bei welchem Spiel wärst du gern auf dem Platz gewesen?", "Welcher Mensch hat dir beigebracht, wie man anständig verliert?"],
  },
  bauen: {
    kenner: ["Welches Stück hast du gebaut, das du nie hergeben würdest?", "Was hast du selbst gebaut und heimlich noch einmal neu gemacht?", "Bei welchem Handgriff vergisst du die Zeit?"],
    alle: ["Was hast du zuletzt mit den eigenen Händen fertig gemacht?", "Was würdest du bauen, wenn dir jemand eine Werkstatt schenkt?", "Welchen Gegenstand benutzt du jeden Tag und freust dich jedes Mal daran?"],
  },
  reparieren: {
    kenner: ["Was hast du gerettet, das alle anderen längst weggeworfen hätten?", "Welche Reparatur hat dich mehr gekostet als ein neues Stück, und du würdest es wieder tun?", "Woran bist du gescheitert, obwohl nur eine Schraube fehlte?"],
    alle: ["Welches alte Ding darf bei dir auf keinen Fall weg?", "Was würdest du reparieren lassen, wenn es noch jemand könnte?", "Was wurde früher besser gemacht, und was zum Glück nicht?"],
  },
  haus: {
    kenner: ["Was kam hinter der Wand zum Vorschein, womit niemand gerechnet hat?", "An welchem Punkt des Umbaus hättest du am liebsten alles hingeworfen?", "Welche Ecke deines Hauses ist genau so geworden, wie du sie wolltest?"],
    alle: ["In welchem Raum deines Lebens hast du dich am meisten zu Hause gefühlt?", "Welches verlassene Gebäude würdest du gern retten?", "Was müsste ein Haus haben, damit du nie wieder ausziehst?"],
  },
  technik: {
    kenner: ["Was hast du gebaut oder eingerichtet, das außer dir keiner bedienen kann?", "Wann hat dich eine Maschine zuletzt wirklich verblüfft?", "Welche Aufgabe würdest du nie einer Maschine überlassen?"],
    alle: ["Welche Erfindung müsste es längst geben?", "Wobei hat dir Technik mal richtig geholfen, und wobei nur Zeit gestohlen?", "Was soll in deinem Leben für immer von Hand gemacht werden?"],
  },
  musik: {
    kenner: ["Welches Stück spielst du nur, wenn niemand zuhört?", "Wann hätte dein Instrument fast in der Ecke geendet?", "Mit wem hast du den schönsten gemeinsamen Ton erwischt?"],
    alle: ["Welches Lied bringt dich sofort an einen bestimmten Ort zurück?", "Welches Instrument würdest du gern über Nacht können?", "Bei welchem Konzert wärst du am liebsten nie nach Hause gegangen?"],
  },
  buehne: {
    kenner: ["Was ist dir auf einer Bühne mal herrlich schiefgegangen?", "Was machst du in den letzten zwei Minuten, bevor es losgeht?", "Bei welchem Auftritt hast du gemerkt: Jetzt hören sie wirklich zu?"],
    alle: ["Wann hast du zuletzt vor Leuten gestanden und dein Herz klopfen gehört?", "Wer kann so erzählen, dass du alles um dich herum vergisst?", "Worüber könntest du zehn Minuten reden, ganz ohne Vorbereitung?"],
  },
  buecher: {
    kenner: ["Welches Buch verschenkst du immer wieder?", "Welche Figur würdest du gern einmal zum Essen einladen?", "Welchen Satz hast du dir aufgeschrieben und nie vergessen?"],
    alle: ["Welche Geschichte hat dich als Kind nicht schlafen lassen?", "Worüber müsste jemand endlich ein Buch schreiben?", "Wenn dein letztes Jahr ein Buch wäre: Wie hieße es?"],
  },
  fotos: {
    kenner: ["Welches Bild hast du verpasst und siehst es trotzdem noch vor dir?", "Wofür hast du stundenlang auf das richtige Licht gewartet?", "Welches deiner Bilder erzählt eine Geschichte, die man ihm nicht ansieht?"],
    alle: ["Welches Foto würdest du aus einem brennenden Haus retten?", "Welcher Film hat dich länger beschäftigt als einen Abend?", "Welchen Moment hast du mit Absicht nicht fotografiert?"],
  },
  spiele: {
    kenner: ["Bei welchem Spiel kennst du keine Freunde mehr?", "Woran hast du am längsten gerätselt, bevor es klick gemacht hat?", "Welche Hausregel gilt nur bei euch?"],
    alle: ["Welches Spiel hat bei euch zu Hause regelmäßig Streit ausgelöst?", "Wie verlierst du?", "Mit wem hast du schon einmal eine ganze Nacht durchgespielt?"],
  },
  geschichte: {
    kenner: ["Was hast du über früher herausgefunden, das in deiner Familie keiner wusste?", "Welches alte Fundstück würdest du nie hergeben?", "In welchem Archiv oder auf welchem Dachboden hast du die Zeit vergessen?"],
    alle: ["Welche Geschichte wird in deiner Familie immer wieder erzählt?", "Wen von früher würdest du gern eine Stunde lang ausfragen?", "Was von heute sollte in hundert Jahren jemand finden?"],
  },
  reisen: {
    kenner: ["An welchem Ort bist du gelandet, ohne ihn gesucht zu haben?", "Wer hat dir unterwegs mal geholfen, ohne dass ihr eine Sprache geteilt habt?", "Welcher Umweg war besser als das Ziel?"],
    alle: ["Wohin würdest du fahren, wenn du vorher nichts nachschlagen dürftest?", "Welche Reise würdest du genau so noch einmal machen?", "Was packst du immer ein und brauchst es nie?"],
  },
  ausland: {
    kenner: ["Wann hast du zum ersten Mal gemerkt, dass du dort angekommen bist?", "Welche Gewohnheit hast du von dort mitgebracht?", "Welches Missverständnis erzählst du heute noch gern?"],
    alle: ["Wo könntest du dir vorstellen, ein Jahr lang zu leben?", "Was würdest du in der Fremde als Erstes vermissen?", "Wo hast du dich mal fremd gefühlt, und was hat geholfen?"],
  },
  neuanfang: {
    kenner: ["Was war der Moment, ab dem es kein Zurück mehr gab?", "Wem hast du zuerst davon erzählt, und was kam zurück?", "Was aus deinem alten Beruf hilft dir heute noch jeden Tag?"],
    alle: ["Welchen Beruf hättest du in einem zweiten Leben?", "Was wolltest du mit zehn Jahren werden, und wie viel davon steckt noch in dir?", "Wozu brauchst du mehr Mut: zum Anfangen oder zum Aufhören?"],
  },
  gruenden: {
    kenner: ["Was hast du am ersten Tag geglaubt, worüber du heute lachst?", "Welche Entscheidung hast du gegen jeden Rat getroffen?", "Wer hat an dich geglaubt, bevor es einen Grund dafür gab?"],
    alle: ["Welche Idee trägst du schon lange mit dir herum?", "Mit wem würdest du sofort etwas auf die Beine stellen?", "Wofür würdest du ein Risiko eingehen, und wofür nie?"],
  },
  fuehren: {
    kenner: ["Was hat dir mal jemand aus deinem Team gesagt, das du nie vergessen hast?", "Was musstest du dir als Chefin oder Chef mühsam abgewöhnen?", "Wann war es richtig, dich einfach herauszuhalten?"],
    alle: ["Von wem hast du gelernt, wie man mit Menschen umgeht?", "Wem würdest du auch dann folgen, wenn es unbequem wird?", "Was braucht eine Gruppe, damit du gern dazugehörst?"],
  },
  ehrenamt: {
    kenner: ["Wie bist du da hineingeraten, und warum kommst du nicht mehr heraus?", "Welcher kurze Moment hat dir gezeigt, dass es sich lohnt?", "Was würde ohne euch vor Ort fehlen, ohne dass es jemand ahnt?"],
    alle: ["Wofür würdest du sofort einen freien Samstag hergeben?", "Wer hat dir einmal geholfen, ohne etwas dafür zu wollen?", "Was sollte es in deinem Ort unbedingt geben?"],
  },
};
