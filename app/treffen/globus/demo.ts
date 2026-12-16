import { auswahl } from "@/lib/feier-fragen";
import { einstiege, nachWelt, type Welt } from "@/lib/treffen-fragen";

/** Invented guests for judging the picture; the same every time. Everyone has three suggested meetings. */
export function demo(count = 400): Welt {
  let seed = 23;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const first = ["Clara", "Jonas", "Mira", "Ole", "Hanna", "Timo", "Selin", "Paul", "Greta", "Yusuf", "Ida", "Leon", "Nora", "Emil", "Lena", "Karl", "Aylin", "Moritz", "Frieda", "Anton", "Malia", "Henrik", "Zofia", "Ben"];
  const last = ["Öztürk", "Beispiel", "Muster", "Sommerfeld", "von Hohenstein", "Kowalski", "Brandt", "Lang", "Kurz", "Nguyen", "Petersen", "Yilmaz", "Wagner", "Okafor", "Lindqvist", "Marino", "Schubert"];
  const worlds = ["Logistik", "Musik", "Software", "Verlag", "Handwerk", "Forschung"];
  const hints = ["Beide haben schon einmal ganz von vorn angefangen.", "Ihr habt denselben Ort verlassen, in verschiedene Richtungen.", "Beide bauen etwas, das andere erst später verstehen.", "Ihr arbeitet beide mit Dingen, die pünktlich sein müssen."];
  const taken = new Set<string>();
  const guests = Array.from({ length: count }, (_, i) => {
    let name = "";
    // Two guests with the same name could not find themselves.
    do name = `${first[Math.floor(random() * first.length)]} ${last[Math.floor(random() * last.length)]}`;
    while (taken.has(name) && taken.size < first.length * last.length);
    taken.add(name);
    return { id: `demo-${i}`, name, present: random() < 0.7, welt: worlds[Math.floor(random() * worlds.length)]! };
  });
  const pairs = new Set<string>();
  const links: Welt["links"] = [];
  for (let i = 0; i < count; i++) {
    // Three steps round the list give everyone partners far away from them.
    for (const step of [7, 31, 113]) {
      const j = (i + step + Math.floor(random() * 5)) % count;
      const id = [i, j].sort((x, y) => x - y).join("-");
      if (i === j || pairs.has(id) || pairs.size >= Math.round(count * 1.5)) continue;
      pairs.add(id);
      const done = guests[i]!.present && guests[j]!.present && random() < 0.3;
      links.push({ id: `demo-${id}`, guests: [guests[i]!.id, guests[j]!.id], questions: auswahl(einstiege, id), done, chance: step === 113 && random() < 0.5, hint: step === 7 && random() < 0.6 ? hints[Math.floor(random() * hints.length)]! : "" });
    }
  }
  return { name: `Beispiel mit ${count} Gästen`, guests: nachWelt(guests), links };
}
