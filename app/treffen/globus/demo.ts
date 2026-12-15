import type { Welt } from "./globus";

/** Invented guests for judging the picture; the same every time. */
export function demo(count = 400): Welt {
  let seed = 23;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const first = ["Clara", "Jonas", "Mira", "Ole", "Hanna", "Timo", "Selin", "Paul", "Greta", "Yusuf", "Ida", "Leon", "Nora", "Emil", "Lena", "Karl", "Aylin", "Moritz", "Frieda", "Anton", "Malia", "Henrik", "Zofia", "Ben"];
  const last = ["Öztürk", "Beispiel", "Muster", "Sommerfeld", "von Hohenstein", "Kowalski", "Brandt", "Lang", "Kurz", "Nguyen", "Petersen", "Yilmaz", "Wagner", "Okafor", "Lindqvist", "Marino", "Schubert"];
  const guests = Array.from({ length: count }, (_, i) => ({
    id: `demo-${i}`,
    name: `${first[Math.floor(random() * first.length)]} ${last[Math.floor(random() * last.length)]}`,
    present: random() < 0.7,
  }));
  const here = guests.filter((guest) => guest.present);
  const links = Array.from({ length: Math.round(count * 0.6) }, () => {
    const a = here[Math.floor(random() * here.length)]!;
    const b = here[Math.floor(random() * here.length)]!;
    return [a.id, b.id] as [string, string];
  }).filter(([a, b]) => a !== b);
  return { name: "Beispiel mit 400 Gästen", guests, links };
}
